/**
 * SRM KTR Smart Campus — Real-Time Vehicle Tracking, Camera Calibration,
 * Virtual Line-Crossing Counter, & 3D Synchronization Engine
 *
 * Pure, deterministic TypeScript module (unit-tested with node:test):
 * 1. Credential-safe Camera Registry serialization (never exposes RTSP passwords).
 * 2. Planar DLT Homography (image pixel -> calibrated road-plane meters -> WGS84 & 3D campus XZ).
 * 3. Virtual Detection Line Crossing Counter with per-track deduplication (zero duplicate counts).
 * 4. Strict Data Provenance Isolation (`REAL LIVE` vs `SIMULATION` vs `OFFLINE` vs `STALE`).
 * 5. Track expiration & immediate camera-disconnect invalidation.
 */

import { applyHomography, computeHomography } from './trackingEngine.ts';
import {
  campusXZToLatLng,
  latLngToCampusXZ,
  ProvenanceState,
  snapCampusPointToRoad,
  SRM_KTR_ROADS,
} from './srmCampusData.ts';

export type CampusVehicleType = 'car' | 'motorcycle' | 'bus' | 'truck' | 'bicycle';
export type CameraStreamProtocol = 'RTSP' | 'HLS' | 'WEBRTC' | 'TEST_VIDEO';
export type CameraConnectionStatus = 'ONLINE' | 'OFFLINE' | 'CONNECTING' | 'STALE' | 'ERROR';

export interface CalibrationControlPoint {
  pixelX: number;
  pixelY: number;
  roadForwardM: number;
  roadLateralM: number;
}

export interface VirtualCountingLine {
  lineId: string;
  label: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  positiveDirection: 'entering_campus' | 'leaving_campus' | 'eastbound' | 'westbound' | 'northbound' | 'southbound';
  negativeDirection: 'entering_campus' | 'leaving_campus' | 'eastbound' | 'westbound' | 'northbound' | 'southbound';
}

export interface CampusCameraRecord {
  cameraId: string;
  name: string;
  campusLocation: string;
  latitude: number;
  longitude: number;
  mountingHeightM: number;
  orientationDeg: number; // Compass bearing camera looks toward (0 = North, 90 = East)
  resolutionWidth: number;
  resolutionHeight: number;
  fps: number;
  roadSegmentId: string;
  protocol: CameraStreamProtocol;
  /** Stored securely server-side only; NEVER returned verbatim by public serializer */
  streamUrlRef: string;
  authorized: boolean;
  isTestVideo: boolean;
  calibrationPoints: CalibrationControlPoint[];
  homographyMatrix: number[][] | null;
  detectionLines: VirtualCountingLine[];
  status: CameraConnectionStatus;
  lastObservationAt: string | null;
  lastHeartbeatAt: string | null;
  privacyPolicy: {
    faceRecognitionDisabled: true;
    anprPlateRecognitionDisabled: true;
    retentionHours: number;
  };
}

export interface PublicCampusCameraRecord extends Omit<CampusCameraRecord, 'streamUrlRef'> {
  streamEndpointMasked: string;
  hasCredentialsBound: boolean;
  isCalibrated: boolean;
  provenanceState: ProvenanceState;
  observationAgeSec: number | null;
}

export interface SynchronizedVehicleState {
  vehicle_id: string;
  track_id: number;
  source: 'real' | 'simulation';
  provenance_state: ProvenanceState;
  camera_id: string;
  vehicle_type: CampusVehicleType;
  road_segment_id: string;
  lane_number: number;
  latitude: number;
  longitude: number;
  campus_x: number;
  campus_z: number;
  speed_kmh: number;
  heading: number;
  confidence: number;
  observed_at: string;
  ingested_at: string;
  is_stale: boolean;
}

export interface RawCameraDetectionInput {
  event_id?: string;
  camera_id: string;
  track_id: number;
  vehicle_type: CampusVehicleType;
  confidence: number;
  /** Pixel bounding box in camera frame [x1, y1, x2, y2] */
  bbox: [number, number, number, number];
  observed_at: string;
  source?: 'real' | 'simulation';
}

export interface LineCrossingRecord {
  crossingId: string;
  cameraId: string;
  roadSegmentId: string;
  lineId: string;
  trackId: number;
  vehicleType: CampusVehicleType;
  direction: string;
  speedKmh: number;
  source: 'real' | 'simulation';
  observedAt: string;
}

export interface CampusTrafficMetricsSnapshot {
  scopeNote: string;
  provenanceState: ProvenanceState;
  sourceType: 'real' | 'simulation';
  activeVehiclesObserved: number;
  staleTracksCount: number;
  byClass: Record<CampusVehicleType, number>;
  enteringCampusCount: number;
  leavingCampusCount: number;
  vehiclesPerMinute: number;
  vehiclesPerHour: number;
  averageObservedSpeedKmh: number | null;
  congestionLevel: 'FREE_FLOW' | 'MODERATE' | 'HEAVY' | 'NO_DATA';
  onlineCamerasCount: number;
  totalCamerasCount: number;
  latestObservationAt: string | null;
  byRoadSegment: Record<
    string,
    {
      roadSegmentId: string;
      roadName: string;
      activeObserved: number;
      totalCounted: number;
      enteringCount: number;
      leavingCount: number;
      averageSpeedKmh: number | null;
      densityVehiclesPer100m: number;
      congestionLevel: 'FREE_FLOW' | 'MODERATE' | 'HEAVY' | 'NO_DATA';
      cameraIds: string[];
      latestObservationAt: string | null;
    }
  >;
}

/**
 * Redact embedded credentials (e.g., rtsp://admin:secret@10.0.0.5/stream) before sending to frontend.
 */
export function maskStreamCredentials(rawUrl: string): {
  masked: string;
  hasCredentials: boolean;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { masked: 'UNCONFIGURED — Authorized stream URL required', hasCredentials: false };
  }
  const hasCreds = /:\/\/[^/@\s]+:[^/@\s]+@/.test(trimmed);
  const masked = trimmed.replace(/:\/\/([^/@\s]+):([^/@\s]+)@/, '://***:***@');
  return { masked, hasCredentials: hasCreds };
}

/**
 * Serialize a CampusCameraRecord safely for frontend clients.
 */
export function toPublicCameraRecord(
  cam: CampusCameraRecord,
  nowMs = Date.now(),
  staleThresholdSec = 10
): PublicCampusCameraRecord {
  const { masked, hasCredentials } = maskStreamCredentials(cam.streamUrlRef);
  const ageSec =
    cam.lastObservationAt !== null
      ? Math.max(0, Number(((nowMs - new Date(cam.lastObservationAt).getTime()) / 1000).toFixed(1)))
      : null;

  let provenanceState: ProvenanceState = 'OFFLINE';
  if (cam.status === 'ONLINE') {
    if (cam.isTestVideo) {
      provenanceState = ageSec !== null && ageSec > staleThresholdSec ? 'STALE' : 'DEMO';
    } else if (ageSec !== null && ageSec > staleThresholdSec) {
      provenanceState = 'STALE';
    } else {
      provenanceState = 'REAL LIVE';
    }
  } else if (cam.status === 'STALE') {
    provenanceState = 'STALE';
  }

  const { streamUrlRef: _redacted, ...rest } = cam;
  return {
    ...rest,
    streamEndpointMasked: masked,
    hasCredentialsBound: hasCredentials,
    isCalibrated: Array.isArray(cam.homographyMatrix) && cam.homographyMatrix.length === 3,
    provenanceState,
    observationAgeSec: ageSec,
  };
}

/**
 * Compute a 3x3 planar homography matrix from at least 4 calibration reference points
 * mapping camera image pixels (pixelX, pixelY) -> local road-plane meters (roadForwardM, roadLateralM).
 */
export function calibrateCameraHomography(
  points: CalibrationControlPoint[]
): number[][] | null {
  if (!Array.isArray(points) || points.length < 4) return null;
  const imgPts: Array<[number, number]> = points.slice(0, 4).map((p) => [p.pixelX, p.pixelY]);
  const groundPts: Array<[number, number]> = points
    .slice(0, 4)
    .map((p) => [p.roadForwardM, p.roadLateralM]);
  try {
    return computeHomography(imgPts, groundPts);
  } catch {
    return null;
  }
}

/**
 * Project a detected vehicle's bottom-center image pixel into SRM KTR campus coordinates
 * and snap to the camera's verified campus road segment.
 */
export function projectDetectionToCampusRoad(
  camera: CampusCameraRecord,
  bbox: [number, number, number, number]
): {
  campusX: number;
  campusZ: number;
  latitude: number;
  longitude: number;
  roadSegmentId: string;
  laneNumber: number;
  headingDeg: number;
  distanceFromCameraM: number;
} {
  const footX = (bbox[0] + bbox[2]) / 2;
  const footY = bbox[3];

  let forwardM = 12;
  let lateralM = 0;

  if (camera.homographyMatrix && camera.homographyMatrix.length === 3) {
    const [fM, lM] = applyHomography(camera.homographyMatrix, [footX, footY]);
    if (Number.isFinite(fM) && Number.isFinite(lM)) {
      forwardM = Math.max(-80, Math.min(120, fM));
      lateralM = Math.max(-30, Math.min(30, lM));
    }
  } else {
    // Uncalibrated coarse pinhole approximation (flagged by isCalibrated = false)
    const normX = (footX - camera.resolutionWidth / 2) / Math.max(1, camera.resolutionWidth);
    const normY = Math.max(0.05, footY / Math.max(1, camera.resolutionHeight));
    forwardM = Math.min(80, (camera.mountingHeightM * 2.4) / normY);
    lateralM = normX * forwardM * 0.65;
  }

  // Transform camera-local (forwardM, lateralM) into campus XZ using camera GPS & orientationDeg
  const camXZ = latLngToCampusXZ(camera.latitude, camera.longitude);
  const rad = (camera.orientationDeg * Math.PI) / 180;
  // Compass bearing: 0° = North (-Z), 90° = East (+X)
  const fwdX = Math.sin(rad);
  const fwdZ = -Math.cos(rad);
  // Right vector in XZ plane: (+cos, +sin)
  const rightX = Math.cos(rad);
  const rightZ = Math.sin(rad);

  const worldX = camXZ.x + fwdX * forwardM + rightX * lateralM;
  const worldZ = camXZ.z + fwdZ * forwardM + rightZ * lateralM;

  const snapped = snapCampusPointToRoad(worldX, worldZ, camera.roadSegmentId || undefined);

  return {
    campusX: snapped.snappedX,
    campusZ: snapped.snappedZ,
    latitude: snapped.latitude,
    longitude: snapped.longitude,
    roadSegmentId: snapped.roadSegmentId,
    laneNumber: snapped.laneNumber,
    headingDeg: snapped.headingDeg,
    distanceFromCameraM: Number(Math.hypot(forwardM, lateralM).toFixed(2)),
  };
}

/**
 * Signed side of a point (px, py) relative to directed line segment (x1,y1)->(x2,y2).
 */
function lineSignedSide(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  return (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
}

/**
 * Exact 2D segment intersection test between trajectory (ax,ay)->(bx,by) and line (cx,cy)->(dx,dy).
 */
function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const s1 = lineSignedSide(ax, ay, cx, cy, dx, dy);
  const s2 = lineSignedSide(bx, by, cx, cy, dx, dy);
  const s3 = lineSignedSide(cx, cy, ax, ay, bx, by);
  const s4 = lineSignedSide(dx, dy, ax, ay, bx, by);
  if (((s1 > 0 && s2 < 0) || (s1 < 0 && s2 > 0)) && ((s3 > 0 && s4 < 0) || (s3 < 0 && s4 > 0))) {
    return true;
  }
  return false;
}

/**
 * Virtual Line-Crossing Vehicle Counter with per-track deduplication.
 * Guarantees a vehicle remaining visible across many frames is NEVER counted more than once per line.
 */
export class CampusLineCrossingCounter {
  private prevFootPoints = new Map<string, { x: number; y: number }>();
  private countedTrackLines = new Set<string>();
  private crossings: LineCrossingRecord[] = [];

  public evaluate(
    camera: CampusCameraRecord,
    trackId: number,
    vehicleType: CampusVehicleType,
    footX: number,
    footY: number,
    speedKmh: number,
    source: 'real' | 'simulation',
    observedAt: string
  ): LineCrossingRecord[] {
    const trackKey = `${camera.cameraId}:${trackId}`;
    const prev = this.prevFootPoints.get(trackKey);
    this.prevFootPoints.set(trackKey, { x: footX, y: footY });

    if (!prev) return [];

    const newlyCounted: LineCrossingRecord[] = [];
    for (const line of camera.detectionLines) {
      const dedupKey = `${trackKey}:${line.lineId}`;
      if (this.countedTrackLines.has(dedupKey)) continue;

      if (segmentsIntersect(prev.x, prev.y, footX, footY, line.x1, line.y1, line.x2, line.y2)) {
        const prevSide = lineSignedSide(prev.x, prev.y, line.x1, line.y1, line.x2, line.y2);
        const direction = prevSide < 0 ? line.positiveDirection : line.negativeDirection;

        this.countedTrackLines.add(dedupKey);
        const record: LineCrossingRecord = {
          crossingId: `XING-${camera.cameraId}-${line.lineId}-${trackId}`,
          cameraId: camera.cameraId,
          roadSegmentId: camera.roadSegmentId,
          lineId: line.lineId,
          trackId,
          vehicleType,
          direction,
          speedKmh: Number(speedKmh.toFixed(1)),
          source,
          observedAt,
        };
        this.crossings.push(record);
        if (this.crossings.length > 5000) this.crossings.shift();
        newlyCounted.push(record);
      }
    }

    return newlyCounted;
  }

  public getCrossings(source?: 'real' | 'simulation'): LineCrossingRecord[] {
    if (!source) return [...this.crossings];
    return this.crossings.filter((c) => c.source === source);
  }

  public clearCamera(cameraId: string): void {
    for (const key of Array.from(this.prevFootPoints.keys())) {
      if (key.startsWith(`${cameraId}:`)) this.prevFootPoints.delete(key);
    }
    for (const key of Array.from(this.countedTrackLines.values())) {
      if (key.startsWith(`${cameraId}:`)) this.countedTrackLines.delete(key);
    }
  }

  public resetSource(source: 'real' | 'simulation'): void {
    this.crossings = this.crossings.filter((c) => c.source !== source);
  }
}

/**
 * Authoritative Campus Vehicle Synchronization & Stale-Data Engine.
 * Strictly separates `real` camera-tracked vehicles from `simulation` vehicles.
 */
export class CampusVehicleSyncStore {
  private realTracks = new Map<string, SynchronizedVehicleState>();
  private simTracks = new Map<string, SynchronizedVehicleState>();
  private seenEventIds = new Set<string>();
  private counter = new CampusLineCrossingCounter();
  private staleAfterMs: number;
  private expireAfterMs: number;

  constructor(staleAfterMs = 5000, expireAfterMs = 12000) {
    this.staleAfterMs = staleAfterMs;
    this.expireAfterMs = expireAfterMs;
  }

  public ingestDetection(
    camera: CampusCameraRecord,
    det: RawCameraDetectionInput,
    nowMs = Date.now()
  ): {
    accepted: boolean;
    duplicate: boolean;
    vehicle?: SynchronizedVehicleState;
    crossings: LineCrossingRecord[];
  } {
    const source: 'real' | 'simulation' = det.source === 'simulation' ? 'simulation' : 'real';

    if (det.event_id) {
      if (this.seenEventIds.has(det.event_id)) {
        return { accepted: false, duplicate: true, crossings: [] };
      }
      this.seenEventIds.add(det.event_id);
      if (this.seenEventIds.size > 10000) {
        const first = this.seenEventIds.values().next().value;
        if (first) this.seenEventIds.delete(first);
      }
    }

    const projected = projectDetectionToCampusRoad(camera, det.bbox);
    const key = `${camera.cameraId}:${det.track_id}`;
    const store = source === 'real' ? this.realTracks : this.simTracks;
    const prev = store.get(key);

    let speedKmh = 0;
    let heading = projected.headingDeg;
    const observedMs = new Date(det.observed_at).getTime() || nowMs;

    if (prev) {
      const dtSec = (observedMs - new Date(prev.observed_at).getTime()) / 1000;
      const dx = projected.campusX - prev.campus_x;
      const dz = projected.campusZ - prev.campus_z;
      const distM = Math.hypot(dx, dz);
      if (dtSec > 0.05 && distM > 0.05) {
        speedKmh = Math.min(120, (distM / dtSec) * 3.6);
        heading = ((Math.atan2(dx, -dz) * (180 / Math.PI)) % 360 + 360) % 360;
      } else {
        speedKmh = prev.speed_kmh;
        heading = prev.heading;
      }
    }

    const provenanceState: ProvenanceState =
      source === 'simulation'
        ? 'SIMULATION'
        : camera.isTestVideo
        ? 'DEMO'
        : 'REAL LIVE';

    const vehicle: SynchronizedVehicleState = {
      vehicle_id: `${source === 'real' ? 'VEH' : 'SIM'}-${camera.cameraId}-${det.track_id}`,
      track_id: det.track_id,
      source,
      provenance_state: provenanceState,
      camera_id: camera.cameraId,
      vehicle_type: det.vehicle_type,
      road_segment_id: projected.roadSegmentId,
      lane_number: projected.laneNumber,
      latitude: projected.latitude,
      longitude: projected.longitude,
      campus_x: projected.campusX,
      campus_z: projected.campusZ,
      speed_kmh: Number(speedKmh.toFixed(1)),
      heading: Number(heading.toFixed(1)),
      confidence: Number(Math.max(0, Math.min(1, det.confidence)).toFixed(3)),
      observed_at: det.observed_at,
      ingested_at: new Date(nowMs).toISOString(),
      is_stale: false,
    };

    store.set(key, vehicle);

    const footX = (det.bbox[0] + det.bbox[2]) / 2;
    const footY = det.bbox[3];
    const crossings = this.counter.evaluate(
      camera,
      det.track_id,
      det.vehicle_type,
      footX,
      footY,
      vehicle.speed_kmh,
      source,
      det.observed_at
    );

    return { accepted: true, duplicate: false, vehicle, crossings };
  }

  /**
   * Upsert a synthetic simulation vehicle directly (strictly isolated in `simTracks`).
   */
  public upsertSimulatedVehicle(vehicle: SynchronizedVehicleState): void {
    const enforced: SynchronizedVehicleState = {
      ...vehicle,
      source: 'simulation',
      provenance_state: 'SIMULATION',
      is_stale: false,
    };
    this.simTracks.set(`${enforced.camera_id}:${enforced.track_id}`, enforced);
  }

  /**
   * Immediately expire all tracks belonging to a disconnected or offline camera so outdated
   * positions are NEVER shown as live.
   */
  public handleCameraDisconnect(cameraId: string): number {
    let removed = 0;
    for (const [key, track] of this.realTracks.entries()) {
      if (track.camera_id === cameraId) {
        this.realTracks.delete(key);
        removed++;
      }
    }
    this.counter.clearCamera(cameraId);
    return removed;
  }

  /**
   * Prune expired tracks and flag stale tracks based on current wall-clock time.
   */
  public sweepStaleTracks(nowMs = Date.now()): {
    realExpired: number;
    simExpired: number;
  } {
    const sweepMap = (map: Map<string, SynchronizedVehicleState>) => {
      let expired = 0;
      for (const [key, v] of map.entries()) {
        const ageMs = nowMs - new Date(v.observed_at).getTime();
        if (ageMs > this.expireAfterMs) {
          map.delete(key);
          expired++;
        } else if (ageMs > this.staleAfterMs) {
          v.is_stale = true;
          v.provenance_state = 'STALE';
        }
      }
      return expired;
    };

    return {
      realExpired: sweepMap(this.realTracks),
      simExpired: sweepMap(this.simTracks),
    };
  }

  public getActiveVehicles(source: 'real' | 'simulation', nowMs = Date.now()): SynchronizedVehicleState[] {
    this.sweepStaleTracks(nowMs);
    const map = source === 'real' ? this.realTracks : this.simTracks;
    return Array.from(map.values());
  }

  public clearSimulationTracks(): void {
    this.simTracks.clear();
    this.counter.resetSource('simulation');
  }

  public getLineCrossings(source: 'real' | 'simulation'): LineCrossingRecord[] {
    return this.counter.getCrossings(source);
  }

  /**
   * Compute honest, provenance-tagged campus traffic analytics strictly separated by source.
   */
  public computeMetrics(
    source: 'real' | 'simulation',
    cameras: CampusCameraRecord[],
    nowMs = Date.now()
  ): CampusTrafficMetricsSnapshot {
    const vehicles = this.getActiveVehicles(source, nowMs);
    const crossings = this.getLineCrossings(source);

    const byClass: Record<CampusVehicleType, number> = {
      car: 0,
      motorcycle: 0,
      bus: 0,
      truck: 0,
      bicycle: 0,
    };
    let staleTracksCount = 0;
    let speedSum = 0;
    let speedCount = 0;
    let latestObsMs = 0;

    for (const v of vehicles) {
      byClass[v.vehicle_type] = (byClass[v.vehicle_type] || 0) + 1;
      if (v.is_stale) staleTracksCount++;
      if (v.speed_kmh > 0) {
        speedSum += v.speed_kmh;
        speedCount++;
      }
      const t = new Date(v.observed_at).getTime();
      if (t > latestObsMs) latestObsMs = t;
    }

    const oneMinuteAgo = nowMs - 60_000;
    const oneHourAgo = nowMs - 3_600_000;
    let enteringCampusCount = 0;
    let leavingCampusCount = 0;
    let lastMinCount = 0;
    let lastHourCount = 0;

    for (const c of crossings) {
      if (c.direction === 'entering_campus') enteringCampusCount++;
      if (c.direction === 'leaving_campus') leavingCampusCount++;
      const ts = new Date(c.observedAt).getTime();
      if (ts >= oneMinuteAgo) lastMinCount++;
      if (ts >= oneHourAgo) lastHourCount++;
      if (ts > latestObsMs) latestObsMs = ts;
    }

    const onlineCameras = cameras.filter((c) => c.status === 'ONLINE');
    const byRoadSegment: CampusTrafficMetricsSnapshot['byRoadSegment'] = {};

    for (const road of SRM_KTR_ROADS) {
      const segVehicles = vehicles.filter((v) => v.road_segment_id === road.id);
      const segCrossings = crossings.filter((c) => c.roadSegmentId === road.id);
      const segSpeeds = segVehicles.filter((v) => v.speed_kmh > 0).map((v) => v.speed_kmh);
      const avgSpeed =
        segSpeeds.length > 0
          ? Number((segSpeeds.reduce((a, b) => a + b, 0) / segSpeeds.length).toFixed(1))
          : null;

      // Approximate segment length in 100m units
      let lenM = 100;
      if (road.waypoints.length >= 2) {
        let sum = 0;
        for (let i = 1; i < road.waypoints.length; i++) {
          const a = latLngToCampusXZ(road.waypoints[i - 1][0], road.waypoints[i - 1][1]);
          const b = latLngToCampusXZ(road.waypoints[i][0], road.waypoints[i][1]);
          sum += Math.hypot(b.x - a.x, b.z - a.z);
        }
        lenM = Math.max(40, sum);
      }
      const density = Number(((segVehicles.length / lenM) * 100).toFixed(2));
      const congestionLevel: 'FREE_FLOW' | 'MODERATE' | 'HEAVY' | 'NO_DATA' =
        segVehicles.length === 0
          ? 'NO_DATA'
          : density >= 4.5 || (avgSpeed !== null && avgSpeed < 12)
          ? 'HEAVY'
          : density >= 2.0 || (avgSpeed !== null && avgSpeed < 22)
          ? 'MODERATE'
          : 'FREE_FLOW';

      const segLatestMs = segVehicles.reduce(
        (max, v) => Math.max(max, new Date(v.observed_at).getTime()),
        0
      );

      byRoadSegment[road.id] = {
        roadSegmentId: road.id,
        roadName: road.name,
        activeObserved: segVehicles.length,
        totalCounted: segCrossings.length,
        enteringCount: segCrossings.filter((c) => c.direction === 'entering_campus').length,
        leavingCount: segCrossings.filter((c) => c.direction === 'leaving_campus').length,
        averageSpeedKmh: avgSpeed,
        densityVehiclesPer100m: density,
        congestionLevel,
        cameraIds: road.associatedCameraIds,
        latestObservationAt: segLatestMs > 0 ? new Date(segLatestMs).toISOString() : null,
      };
    }

    const avgObservedSpeed =
      speedCount > 0 ? Number((speedSum / speedCount).toFixed(1)) : null;

    const overallCongestion: 'FREE_FLOW' | 'MODERATE' | 'HEAVY' | 'NO_DATA' =
      vehicles.length === 0
        ? 'NO_DATA'
        : vehicles.length >= 16 || (avgObservedSpeed !== null && avgObservedSpeed < 14)
        ? 'HEAVY'
        : vehicles.length >= 7 || (avgObservedSpeed !== null && avgObservedSpeed < 24)
        ? 'MODERATE'
        : 'FREE_FLOW';

    let provenanceState: ProvenanceState = 'OFFLINE';
    if (source === 'simulation') {
      provenanceState = 'SIMULATION';
    } else if (onlineCameras.length > 0) {
      const anyReal = onlineCameras.some((c) => !c.isTestVideo);
      if (vehicles.length > 0 && staleTracksCount === vehicles.length) {
        provenanceState = 'STALE';
      } else {
        provenanceState = anyReal ? 'REAL LIVE' : 'DEMO';
      }
    }

    return {
      scopeNote:
        source === 'simulation'
          ? 'SIMULATION ONLY — Synthetic vehicle flow generated for controlled corridor testing; isolated from real camera telemetry.'
          : 'CAMERA-LEVEL OBSERVATIONS ONLY — Counts reflect authorized cameras currently online, not total unmonitored SRM KTR campus vehicle population.',
      provenanceState,
      sourceType: source,
      activeVehiclesObserved: vehicles.length,
      staleTracksCount,
      byClass,
      enteringCampusCount,
      leavingCampusCount,
      vehiclesPerMinute: lastMinCount,
      vehiclesPerHour: lastHourCount,
      averageObservedSpeedKmh: avgObservedSpeed,
      congestionLevel: overallCongestion,
      onlineCamerasCount: onlineCameras.length,
      totalCamerasCount: cameras.length,
      latestObservationAt: latestObsMs > 0 ? new Date(latestObsMs).toISOString() : null,
      byRoadSegment,
    };
  }
}

/**
 * Default SRM KTR Camera Mount Registry — honestly initialized as OFFLINE until an authorized
 * RTSP/HLS/WebRTC stream or explicitly labeled test video is connected by an operator.
 */
export function createDefaultSrmCampusCameras(): CampusCameraRecord[] {
  const defaultCalibration: CalibrationControlPoint[] = [
    { pixelX: 240, pixelY: 640, roadForwardM: 8, roadLateralM: -4.5 },
    { pixelX: 1040, pixelY: 640, roadForwardM: 8, roadLateralM: 4.5 },
    { pixelX: 460, pixelY: 320, roadForwardM: 38, roadLateralM: -4.5 },
    { pixelX: 820, pixelY: 320, roadForwardM: 38, roadLateralM: 4.5 },
  ];
  const defaultH = calibrateCameraHomography(defaultCalibration);

  return [
    {
      cameraId: 'SRM-CAM-GATE01',
      name: 'SRM Main Arch Gate (In / Out Gate)',
      campusLocation: 'Main Arch Gate — University Building Boulevard Entry',
      latitude: 12.82312,
      longitude: 80.04105,
      mountingHeightM: 6.5,
      orientationDeg: 92,
      resolutionWidth: 1280,
      resolutionHeight: 720,
      fps: 25,
      roadSegmentId: 'srm_main_avenue',
      protocol: 'RTSP',
      streamUrlRef: '',
      authorized: false,
      isTestVideo: false,
      calibrationPoints: defaultCalibration,
      homographyMatrix: defaultH,
      detectionLines: [
        {
          lineId: 'LINE-GATE01-IO',
          label: 'Main Gate Entry/Exit Screenline',
          x1: 220,
          y1: 480,
          x2: 1060,
          y2: 480,
          positiveDirection: 'entering_campus',
          negativeDirection: 'leaving_campus',
        },
      ],
      status: 'OFFLINE',
      lastObservationAt: null,
      lastHeartbeatAt: null,
      privacyPolicy: {
        faceRecognitionDisabled: true,
        anprPlateRecognitionDisabled: true,
        retentionHours: 24,
      },
    },
    {
      cameraId: 'SRM-CAM-UB01',
      name: 'University Building Roundabout Cam',
      campusLocation: 'UB Roundabout & Clock Tower Plaza',
      latitude: 12.82297,
      longitude: 80.04278,
      mountingHeightM: 7.2,
      orientationDeg: 90,
      resolutionWidth: 1280,
      resolutionHeight: 720,
      fps: 25,
      roadSegmentId: 'srm_main_avenue',
      protocol: 'RTSP',
      streamUrlRef: '',
      authorized: false,
      isTestVideo: false,
      calibrationPoints: defaultCalibration,
      homographyMatrix: defaultH,
      detectionLines: [
        {
          lineId: 'LINE-UB01-BLVD',
          label: 'UB -> Java Boulevard Screenline',
          x1: 260,
          y1: 500,
          x2: 1020,
          y2: 500,
          positiveDirection: 'eastbound',
          negativeDirection: 'westbound',
        },
      ],
      status: 'OFFLINE',
      lastObservationAt: null,
      lastHeartbeatAt: null,
      privacyPolicy: {
        faceRecognitionDisabled: true,
        anprPlateRecognitionDisabled: true,
        retentionHours: 24,
      },
    },
    {
      cameraId: 'SRM-CAM-JAVA01',
      name: 'Java Green & Tech Park Roundabout Cam',
      campusLocation: 'Java Food Court / SRM Java Bus Stop',
      latitude: 12.82294,
      longitude: 80.04481,
      mountingHeightM: 6.8,
      orientationDeg: 0,
      resolutionWidth: 1280,
      resolutionHeight: 720,
      fps: 25,
      roadSegmentId: 'srm_auditorium_rd',
      protocol: 'HLS',
      streamUrlRef: '',
      authorized: false,
      isTestVideo: false,
      calibrationPoints: defaultCalibration,
      homographyMatrix: defaultH,
      detectionLines: [
        {
          lineId: 'LINE-JAVA01-TP',
          label: 'Java -> Tech Park Screenline',
          x1: 240,
          y1: 490,
          x2: 1040,
          y2: 490,
          positiveDirection: 'northbound',
          negativeDirection: 'southbound',
        },
      ],
      status: 'OFFLINE',
      lastObservationAt: null,
      lastHeartbeatAt: null,
      privacyPolicy: {
        faceRecognitionDisabled: true,
        anprPlateRecognitionDisabled: true,
        retentionHours: 24,
      },
    },
    {
      cameraId: 'SRM-CAM-TP01',
      name: 'Tech Park & T.P. Ganesan Auditorium Road Cam',
      campusLocation: 'SRM Auditorium Road (Tech Park / TP2 Frontage)',
      latitude: 12.82445,
      longitude: 80.04489,
      mountingHeightM: 6.8,
      orientationDeg: 90,
      resolutionWidth: 1280,
      resolutionHeight: 720,
      fps: 25,
      roadSegmentId: 'srm_auditorium_rd',
      protocol: 'WEBRTC',
      streamUrlRef: '',
      authorized: false,
      isTestVideo: false,
      calibrationPoints: defaultCalibration,
      homographyMatrix: defaultH,
      detectionLines: [
        {
          lineId: 'LINE-TP01-AUDI',
          label: 'SRM Auditorium Road Screenline',
          x1: 220,
          y1: 490,
          x2: 1060,
          y2: 490,
          positiveDirection: 'eastbound',
          negativeDirection: 'westbound',
        },
      ],
      status: 'OFFLINE',
      lastObservationAt: null,
      lastHeartbeatAt: null,
      privacyPolicy: {
        faceRecognitionDisabled: true,
        anprPlateRecognitionDisabled: true,
        retentionHours: 24,
      },
    },
    {
      cameraId: 'SRM-CAM-HOSP01',
      name: 'SRM General Hospital & PF Hostel Road Cam',
      campusLocation: 'PF Hostel Road — SRM General Hospital West Portico',
      latitude: 12.82306,
      longitude: 80.04729,
      mountingHeightM: 6.4,
      orientationDeg: 180,
      resolutionWidth: 1280,
      resolutionHeight: 720,
      fps: 25,
      roadSegmentId: 'srm_pf_hostel_rd',
      protocol: 'RTSP',
      streamUrlRef: '',
      authorized: false,
      isTestVideo: false,
      calibrationPoints: defaultCalibration,
      homographyMatrix: defaultH,
      detectionLines: [
        {
          lineId: 'LINE-HOSP01-PF',
          label: 'Hospital & PF Hostel Screenline',
          x1: 220,
          y1: 485,
          x2: 1060,
          y2: 485,
          positiveDirection: 'southbound',
          negativeDirection: 'northbound',
        },
      ],
      status: 'OFFLINE',
      lastObservationAt: null,
      lastHeartbeatAt: null,
      privacyPolicy: {
        faceRecognitionDisabled: true,
        anprPlateRecognitionDisabled: true,
        retentionHours: 24,
      },
    },
  ];
}
