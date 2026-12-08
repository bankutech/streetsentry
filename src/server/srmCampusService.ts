/**
 * StreetSentry — SRM KTR Smart Campus Authoritative Backend Service
 *
 * Manages:
 * - Authorized campus camera registry (with credential masking & privacy controls)
 * - Real-time detection ingestion (from Python YOLO+ByteTrack microservice or authorized test video)
 * - Strict provenance isolation between REAL LIVE / DEMO / OFFLINE / STALE and SIMULATION
 * - Controlled synthetic campus traffic simulation (ONLY emitted on simulation channel)
 * - Security & camera governance audit logs
 */

import {
  calibrateCameraHomography,
  CalibrationControlPoint,
  CameraConnectionStatus,
  CameraStreamProtocol,
  CampusCameraRecord,
  CampusTrafficMetricsSnapshot,
  CampusVehicleSyncStore,
  CampusVehicleType,
  createDefaultSrmCampusCameras,
  LineCrossingRecord,
  PublicCampusCameraRecord,
  RawCameraDetectionInput,
  SynchronizedVehicleState,
  toPublicCameraRecord,
  VirtualCountingLine,
} from '../datascience/campusTrafficEngine.ts';
import {
  samplePointOnRoad,
  SRM_KTR_BUILDINGS,
  SRM_KTR_INTERSECTIONS,
  SRM_KTR_ORIGIN,
  SRM_KTR_ROADS,
} from '../datascience/srmCampusData.ts';
import { sanitizeText } from '../lib/validation.ts';

export interface CampusAuditLog {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  targetId: string;
  details: string;
}

export interface CampusSimulationState {
  running: boolean;
  scenarioName: string;
  trafficDensity: 'light' | 'moderate' | 'peak_class_change';
  weatherPreset: 'day' | 'sunrise' | 'sunset' | 'night' | 'cloudy' | 'rain' | 'heavy_rain';
  activeSimVehicles: number;
  startedAt: string | null;
}

interface SimAgent {
  trackId: number;
  roadId: string;
  fraction: number;
  direction: 1 | -1;
  laneNumber: 1 | 2;
  vehicleType: CampusVehicleType;
  speedKmh: number;
  cameraId: string;
}

export interface CampusEventListeners {
  onRealVehicleUpdate?: (payload: {
    source: 'real';
    vehicles: SynchronizedVehicleState[];
    crossings: LineCrossingRecord[];
    timestamp: string;
  }) => void;
  onRealTrafficMetrics?: (metrics: CampusTrafficMetricsSnapshot) => void;
  onCameraListUpdate?: (cameras: PublicCampusCameraRecord[]) => void;
  onSimulationTick?: (payload: {
    source: 'simulation';
    provenance_state: 'SIMULATION';
    simulation: CampusSimulationState;
    vehicles: SynchronizedVehicleState[];
    metrics: CampusTrafficMetricsSnapshot;
    timestamp: string;
  }) => void;
  onTelemetryTick?: (payload: Record<string, unknown>) => void;
}

export class SrmCampusService {
  private cameras = new Map<string, CampusCameraRecord>();
  private syncStore = new CampusVehicleSyncStore(5000, 12000);
  private auditLogs: CampusAuditLog[] = [];
  private listeners: CampusEventListeners = {};

  private simState: CampusSimulationState = {
    running: false,
    scenarioName: 'Peak Morning Entry (GST Road -> Main Arch Gate -> Tech Park)',
    trafficDensity: 'moderate',
    weatherPreset: 'day',
    activeSimVehicles: 0,
    startedAt: null,
  };
  private simAgents: SimAgent[] = [];
  private simTimer: ReturnType<typeof setInterval> | null = null;
  private staleSweepTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    for (const cam of createDefaultSrmCampusCameras()) {
      this.cameras.set(cam.cameraId, cam);
    }
    this.appendAudit(
      'system',
      'CAMPUS_TWIN_INITIALIZED',
      'srm_ktr',
      'Initialized SRMIST Kattankulathur geographic registry (5 default camera slots set OFFLINE pending authorized RTSP/HLS/WebRTC credentials).'
    );
  }

  public setListeners(listeners: CampusEventListeners): void {
    this.listeners = listeners;
  }

  public startBackgroundMonitors(): void {
    if (!this.staleSweepTimer) {
      this.staleSweepTimer = setInterval(() => {
        const now = Date.now();
        let cameraStatusChanged = false;
        for (const cam of this.cameras.values()) {
          if (cam.status === 'ONLINE' && cam.lastObservationAt) {
            const ageMs = now - new Date(cam.lastObservationAt).getTime();
            if (ageMs > 12_000) {
              cam.status = 'STALE';
              cameraStatusChanged = true;
            }
          }
        }
        const swept = this.syncStore.sweepStaleTracks(now);
        if (cameraStatusChanged) {
          this.listeners.onCameraListUpdate?.(this.listPublicCameras(now));
        }
        if (swept.realExpired > 0) {
          this.emitRealUpdates(now, []);
        }
      }, 2000);
      this.staleSweepTimer.unref();
    }
  }

  public close(): void {
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
    if (this.staleSweepTimer) {
      clearInterval(this.staleSweepTimer);
      this.staleSweepTimer = null;
    }
  }

  public getGeographyPayload() {
    return {
      origin: SRM_KTR_ORIGIN,
      buildings: SRM_KTR_BUILDINGS,
      roads: SRM_KTR_ROADS,
      intersections: SRM_KTR_INTERSECTIONS,
      cameras: this.listPublicCameras(),
      privacyCompliance: {
        faceRecognitionEnabled: false,
        licensePlateRecognitionEnabled: false,
        authorizedAccessOnly: true,
        policyNote:
          'Privacy-preserving computer vision: only vehicle bounding classes and road-plane trajectories are processed. No student/staff identity or plate recognition.',
      },
      weatherSourceStatus: {
        liveSensorConnected: false,
        provenanceState: 'OFFLINE',
        note: 'No live weather API key or Raman Research Park meteorological feed connected; 3D weather controls operate strictly as visual environment presets.',
      },
    };
  }

  public listPublicCameras(nowMs = Date.now()): PublicCampusCameraRecord[] {
    return Array.from(this.cameras.values()).map((c) => toPublicCameraRecord(c, nowMs));
  }

  public getCameraRaw(cameraId: string): CampusCameraRecord | undefined {
    return this.cameras.get(cameraId);
  }

  public registerCamera(input: {
    cameraId?: string;
    name: string;
    campusLocation: string;
    latitude: number;
    longitude: number;
    mountingHeightM?: number;
    orientationDeg?: number;
    resolutionWidth?: number;
    resolutionHeight?: number;
    fps?: number;
    roadSegmentId: string;
    protocol: CameraStreamProtocol;
    streamUrl: string;
    isTestVideo?: boolean;
    calibrationPoints?: CalibrationControlPoint[];
    detectionLines?: VirtualCountingLine[];
    actor?: string;
  }): PublicCampusCameraRecord {
    const id =
      input.cameraId && /^[A-Za-z0-9_-]{3,48}$/.test(input.cameraId)
        ? input.cameraId
        : `SRM-CAM-${Date.now().toString(36).toUpperCase().slice(-5)}`;

    const roadExists = SRM_KTR_ROADS.some((r) => r.id === input.roadSegmentId);
    const roadSegmentId = roadExists ? input.roadSegmentId : SRM_KTR_ROADS[1].id;

    const calPts =
      Array.isArray(input.calibrationPoints) && input.calibrationPoints.length >= 4
        ? input.calibrationPoints
        : [
            { pixelX: 240, pixelY: 640, roadForwardM: 8, roadLateralM: -4.5 },
            { pixelX: 1040, pixelY: 640, roadForwardM: 8, roadLateralM: 4.5 },
            { pixelX: 460, pixelY: 320, roadForwardM: 38, roadLateralM: -4.5 },
            { pixelX: 820, pixelY: 320, roadForwardM: 38, roadLateralM: 4.5 },
          ];

    const hMatrix = calibrateCameraHomography(calPts);
    const isTestVideo = Boolean(input.isTestVideo || input.protocol === 'TEST_VIDEO');
    const cleanStream = String(input.streamUrl || '').trim();

    const record: CampusCameraRecord = {
      cameraId: id,
      name: sanitizeText(input.name || 'Authorized Campus Camera', 120),
      campusLocation: sanitizeText(input.campusLocation || 'SRM KTR Corridor', 160),
      latitude: Number(input.latitude) || SRM_KTR_ORIGIN.latitude,
      longitude: Number(input.longitude) || SRM_KTR_ORIGIN.longitude,
      mountingHeightM: Math.max(2, Math.min(35, Number(input.mountingHeightM) || 6.5)),
      orientationDeg: ((Number(input.orientationDeg) || 0) % 360 + 360) % 360,
      resolutionWidth: Math.max(320, Math.min(3840, Number(input.resolutionWidth) || 1280)),
      resolutionHeight: Math.max(240, Math.min(2160, Number(input.resolutionHeight) || 720)),
      fps: Math.max(1, Math.min(60, Number(input.fps) || 25)),
      roadSegmentId,
      protocol: input.protocol || 'RTSP',
      streamUrlRef: cleanStream,
      authorized: cleanStream.length > 0,
      isTestVideo,
      calibrationPoints: calPts,
      homographyMatrix: hMatrix,
      detectionLines:
        Array.isArray(input.detectionLines) && input.detectionLines.length > 0
          ? input.detectionLines
          : [
              {
                lineId: `LINE-${id}-01`,
                label: `${sanitizeText(input.name, 32)} Counting Line`,
                x1: 200,
                y1: 480,
                x2: 1080,
                y2: 480,
                positiveDirection: 'entering_campus',
                negativeDirection: 'leaving_campus',
              },
            ],
      // Never mark a newly registered camera ONLINE until frames/observations actually arrive
      status: cleanStream.length > 0 ? 'CONNECTING' : 'OFFLINE',
      lastObservationAt: null,
      lastHeartbeatAt: null,
      privacyPolicy: {
        faceRecognitionDisabled: true,
        anprPlateRecognitionDisabled: true,
        retentionHours: 24,
      },
    };

    this.cameras.set(id, record);
    this.appendAudit(
      input.actor || 'operator',
      'CAMERA_REGISTERED',
      id,
      `Registered ${record.protocol} camera "${record.name}" on ${roadSegmentId} (credentials redacted; face/ANPR disabled).`
    );

    const pub = this.listPublicCameras();
    this.listeners.onCameraListUpdate?.(pub);
    return toPublicCameraRecord(record);
  }

  public updateCameraCalibration(
    cameraId: string,
    points: CalibrationControlPoint[],
    detectionLines?: VirtualCountingLine[],
    actor = 'operator'
  ): PublicCampusCameraRecord | null {
    const cam = this.cameras.get(cameraId);
    if (!cam) return null;

    const matrix = calibrateCameraHomography(points);
    if (!matrix) {
      throw new Error('Calibration requires at least 4 non-collinear image-to-road control points.');
    }

    cam.calibrationPoints = points.slice(0, 8);
    cam.homographyMatrix = matrix;
    if (Array.isArray(detectionLines) && detectionLines.length > 0) {
      cam.detectionLines = detectionLines;
    }

    this.appendAudit(
      actor,
      'CAMERA_CALIBRATED',
      cameraId,
      `Updated DLT homography matrix using ${points.length} surveyed ground-plane reference points.`
    );
    this.listeners.onCameraListUpdate?.(this.listPublicCameras());
    return toPublicCameraRecord(cam);
  }

  public updateCameraStatus(
    cameraId: string,
    status: CameraConnectionStatus,
    actor = 'operator'
  ): { camera: PublicCampusCameraRecord; tracksRemoved: number } | null {
    const cam = this.cameras.get(cameraId);
    if (!cam) return null;

    const prevStatus = cam.status;
    cam.status = status;
    let tracksRemoved = 0;

    if (status === 'OFFLINE' || status === 'ERROR') {
      tracksRemoved = this.syncStore.handleCameraDisconnect(cameraId);
      this.emitRealUpdates(Date.now(), []);
    } else if (status === 'ONLINE') {
      cam.lastHeartbeatAt = new Date().toISOString();
    }

    this.appendAudit(
      actor,
      'CAMERA_STATUS_CHANGED',
      cameraId,
      `Camera ${cameraId} transitioned ${prevStatus} -> ${status}. Purged ${tracksRemoved} outdated tracks.`
    );

    const pub = this.listPublicCameras();
    this.listeners.onCameraListUpdate?.(pub);
    return { camera: toPublicCameraRecord(cam), tracksRemoved };
  }

  public deleteCamera(cameraId: string, actor = 'operator'): boolean {
    if (!this.cameras.has(cameraId)) return false;
    this.syncStore.handleCameraDisconnect(cameraId);
    this.cameras.delete(cameraId);
    this.appendAudit(actor, 'CAMERA_REMOVED', cameraId, `Removed camera ${cameraId} and purged active tracks.`);
    this.listeners.onCameraListUpdate?.(this.listPublicCameras());
    this.emitRealUpdates(Date.now(), []);
    return true;
  }

  /**
   * Ingest genuine vehicle detections from Python YOLO+ByteTrack microservice or authorized test video.
   */
  public ingestCameraDetections(
    cameraId: string,
    detections: RawCameraDetectionInput[]
  ): {
    acceptedCount: number;
    duplicateCount: number;
    newCrossings: LineCrossingRecord[];
    activeVehicles: SynchronizedVehicleState[];
  } {
    const cam = this.cameras.get(cameraId);
    if (!cam) {
      throw new Error(`Camera '${cameraId}' is not registered.`);
    }

    const nowMs = Date.now();
    cam.status = 'ONLINE';
    cam.lastHeartbeatAt = new Date(nowMs).toISOString();
    cam.lastObservationAt = new Date(nowMs).toISOString();

    let acceptedCount = 0;
    let duplicateCount = 0;
    const newCrossings: LineCrossingRecord[] = [];

    for (const det of detections) {
      const res = this.syncStore.ingestDetection(
        cam,
        {
          ...det,
          camera_id: cameraId,
          source: 'real',
          observed_at: det.observed_at || new Date(nowMs).toISOString(),
        },
        nowMs
      );
      if (res.accepted) acceptedCount++;
      if (res.duplicate) duplicateCount++;
      if (res.crossings.length > 0) newCrossings.push(...res.crossings);
    }

    this.listeners.onCameraListUpdate?.(this.listPublicCameras(nowMs));
    this.emitRealUpdates(nowMs, newCrossings);

    return {
      acceptedCount,
      duplicateCount,
      newCrossings,
      activeVehicles: this.syncStore.getActiveVehicles('real', nowMs),
    };
  }

  private emitRealUpdates(nowMs: number, crossings: LineCrossingRecord[]): void {
    const vehicles = this.syncStore.getActiveVehicles('real', nowMs);
    const metrics = this.syncStore.computeMetrics('real', Array.from(this.cameras.values()), nowMs);
    this.listeners.onRealVehicleUpdate?.({
      source: 'real',
      vehicles,
      crossings,
      timestamp: new Date(nowMs).toISOString(),
    });
    this.listeners.onRealTrafficMetrics?.(metrics);
  }

  public getRealSnapshot(nowMs = Date.now()) {
    return {
      vehicles: this.syncStore.getActiveVehicles('real', nowMs),
      metrics: this.syncStore.computeMetrics('real', Array.from(this.cameras.values()), nowMs),
      crossings: this.syncStore.getLineCrossings('real').slice(-50),
      cameras: this.listPublicCameras(nowMs),
    };
  }

  public getSimulationSnapshot(nowMs = Date.now()) {
    return {
      simulation: this.simState,
      vehicles: this.syncStore.getActiveVehicles('simulation', nowMs),
      metrics: this.syncStore.computeMetrics('simulation', Array.from(this.cameras.values()), nowMs),
    };
  }

  /**
   * Controlled synthetic simulation engine — STRICTLY isolated to `SIMULATION` provenance
   * and `/ws/v1/campus/simulation`. Never mutates real camera metrics.
   */
  public controlSimulation(params: {
    action: 'start' | 'pause' | 'reset';
    trafficDensity?: 'light' | 'moderate' | 'peak_class_change';
    weatherPreset?: CampusSimulationState['weatherPreset'];
    scenarioName?: string;
    actor?: string;
  }): CampusSimulationState {
    if (params.trafficDensity) this.simState.trafficDensity = params.trafficDensity;
    if (params.weatherPreset) this.simState.weatherPreset = params.weatherPreset;
    if (params.scenarioName) this.simState.scenarioName = sanitizeText(params.scenarioName, 140);

    if (params.action === 'reset') {
      if (this.simTimer) {
        clearInterval(this.simTimer);
        this.simTimer = null;
      }
      this.simState.running = false;
      this.simState.startedAt = null;
      this.simState.activeSimVehicles = 0;
      this.simAgents = [];
      this.syncStore.clearSimulationTracks();
      this.emitSimulationTick();
      this.appendAudit(params.actor || 'operator', 'SIMULATION_RESET', 'srm_ktr_sim', 'Reset synthetic campus simulation.');
      return { ...this.simState };
    }

    if (params.action === 'pause') {
      if (this.simTimer) {
        clearInterval(this.simTimer);
        this.simTimer = null;
      }
      this.simState.running = false;
      this.emitSimulationTick();
      return { ...this.simState };
    }

    // Start synthetic scenario
    this.seedSimulationAgents(this.simState.trafficDensity);
    this.simState.running = true;
    this.simState.startedAt = new Date().toISOString();
    this.simState.activeSimVehicles = this.simAgents.length;

    if (this.simTimer) clearInterval(this.simTimer);
    this.stepSimulation(0.2);
    this.simTimer = setInterval(() => this.stepSimulation(0.45), 450);
    this.simTimer.unref();

    this.appendAudit(
      params.actor || 'operator',
      'SIMULATION_STARTED',
      'srm_ktr_sim',
      `Started synthetic scenario "${this.simState.scenarioName}" (${this.simAgents.length} simulated vehicles, isolated from real telemetry).`
    );
    return { ...this.simState };
  }

  private seedSimulationAgents(density: 'light' | 'moderate' | 'peak_class_change'): void {
    this.syncStore.clearSimulationTracks();
    const countPerRoad = density === 'light' ? 2 : density === 'moderate' ? 3 : 5;
    const vehiclePool: CampusVehicleType[] = ['car', 'motorcycle', 'bus', 'car', 'motorcycle', 'truck', 'bicycle'];

    const agents: SimAgent[] = [];
    let trackId = 9001;
    for (const road of SRM_KTR_ROADS) {
      for (let i = 0; i < countPerRoad; i++) {
        const vType = vehiclePool[(trackId + i) % vehiclePool.length];
        const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
        const speedBase =
          road.id === 'srm_gst_nh32'
            ? 44
            : vType === 'bus'
            ? 18
            : vType === 'bicycle'
            ? 12
            : 24;
        agents.push({
          trackId: trackId++,
          roadId: road.id,
          fraction: (i + 0.35) / countPerRoad,
          direction: dir,
          laneNumber: dir === 1 ? 1 : 2,
          vehicleType: vType,
          speedKmh: speedBase + (i % 3) * 3,
          cameraId: road.associatedCameraIds[0] || 'SIM-CAMPUS-GRID',
        });
      }
    }
    this.simAgents = agents;
  }

  private stepSimulation(dtSec: number): void {
    const nowIso = new Date().toISOString();
    const weatherSpeedFactor =
      this.simState.weatherPreset === 'heavy_rain'
        ? 0.65
        : this.simState.weatherPreset === 'rain'
        ? 0.8
        : 1.0;

    for (const agent of this.simAgents) {
      const road = SRM_KTR_ROADS.find((r) => r.id === agent.roadId);
      if (!road) continue;

      const effectiveSpeedKmh = agent.speedKmh * weatherSpeedFactor;
      const sampleBefore = samplePointOnRoad(road, agent.fraction, agent.laneNumber === 1 ? 1.8 : -1.8);
      const distMeters = (effectiveSpeedKmh / 3.6) * dtSec;
      const dFrac = distMeters / Math.max(30, sampleBefore.totalLengthM);

      agent.fraction += dFrac * agent.direction;
      if (agent.fraction > 0.99) {
        agent.fraction = 0.01;
      } else if (agent.fraction < 0.01) {
        agent.fraction = 0.99;
      }

      const laneOffsetM = agent.laneNumber === 1 ? Math.min(2.2, road.widthM * 0.22) : -Math.min(2.2, road.widthM * 0.22);
      const pt = samplePointOnRoad(road, agent.fraction, laneOffsetM);
      const heading = agent.direction === 1 ? pt.headingDeg : (pt.headingDeg + 180) % 360;

      this.syncStore.upsertSimulatedVehicle({
        vehicle_id: `SIM-${agent.trackId}`,
        track_id: agent.trackId,
        source: 'simulation',
        provenance_state: 'SIMULATION',
        camera_id: agent.cameraId,
        vehicle_type: agent.vehicleType,
        road_segment_id: road.id,
        lane_number: agent.laneNumber,
        latitude: pt.latitude,
        longitude: pt.longitude,
        campus_x: pt.x,
        campus_z: pt.z,
        speed_kmh: Number(effectiveSpeedKmh.toFixed(1)),
        heading: Number(heading.toFixed(1)),
        confidence: 1.0,
        observed_at: nowIso,
        ingested_at: nowIso,
        is_stale: false,
      });
    }

    this.simState.activeSimVehicles = this.simAgents.length;
    this.emitSimulationTick();
  }

  private emitSimulationTick(): void {
    const nowMs = Date.now();
    const vehicles = this.syncStore.getActiveVehicles('simulation', nowMs);
    const metrics = this.syncStore.computeMetrics('simulation', Array.from(this.cameras.values()), nowMs);
    this.listeners.onSimulationTick?.({
      source: 'simulation',
      provenance_state: 'SIMULATION',
      simulation: { ...this.simState },
      vehicles,
      metrics,
      timestamp: new Date(nowMs).toISOString(),
    });
  }

  public getAuditLogs(): CampusAuditLog[] {
    return [...this.auditLogs].reverse();
  }

  private appendAudit(actor: string, action: string, targetId: string, details: string): void {
    this.auditLogs.push({
      id: `AUD-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      timestamp: new Date().toISOString(),
      actor: sanitizeText(actor, 64),
      action,
      targetId,
      details,
    });
    if (this.auditLogs.length > 250) this.auditLogs.shift();
  }
}

export const srmCampusService = new SrmCampusService();
