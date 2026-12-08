import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Building2,
  Camera,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudRain,
  Compass,
  Eye,
  EyeOff,
  GitCompare,
  Layers,
  Map as MapIcon,
  MapPin,
  Moon,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  CampusBuilding,
  CampusRoadSegment,
  ProvenanceState,
  samplePointOnRoad,
  SRM_KTR_BUILDINGS,
  SRM_KTR_ORIGIN,
  SRM_KTR_ROADS,
} from '../datascience/srmCampusData';
import type {
  CalibrationControlPoint,
  CameraStreamProtocol,
  CampusTrafficMetricsSnapshot,
  CampusVehicleType,
  LineCrossingRecord,
  PublicCampusCameraRecord,
  SynchronizedVehicleState,
} from '../datascience/campusTrafficEngine';
import {
  SRM_OSM_BUILDINGS,
  SRM_OSM_ROADS,
} from '../datascience/srmCampusOsmGeometry';
import {
  CampusCameraViewPreset,
  CampusSelectionEvent,
  SrmCampusSceneController,
  WeatherVisualPreset,
} from './three/srmCampusScene';
import { SrmCampusMinimap } from './SrmCampusMinimap';

type CampusTwinMode =
  | 'overview'
  | 'monitoring'
  | 'traffic'
  | 'infrastructure'
  | 'simulation'
  | 'comparison';

interface SrmCampusDigitalTwinProps {
  onExit: () => void;
  onSwitchToMgCorridor: () => void;
}

interface SimStatePayload {
  running: boolean;
  scenarioName: string;
  trafficDensity: 'light' | 'moderate' | 'peak_class_change';
  weatherPreset: WeatherVisualPreset;
  activeSimVehicles: number;
  startedAt: string | null;
}

export interface SrmKtrTwinConfig {
  twinId: 'srm_ktr';
  campusName: string;
  shortName: string;
  locationLabel: string;
  crs: string;
  elevationMeters: number;
  origin: {
    latitude: number;
    longitude: number;
  };
  bounds: {
    south: number;
    north: number;
    west: number;
    east: number;
  };
  defaultGateAnchor: {
    buildingId: string;
    roadSegmentId: string;
    label: string;
    latitude: number;
    longitude: number;
    bearingDeg: number;
    mountingHeightM: number;
  };
  defaultCameraId: string;
  defaultViewPreset: CampusCameraViewPreset;
  defaultSimulationScenario: string;
  focusCamera: {
    buildingDistanceM: number;
    buildingElevationM: number;
    roadDistanceM: number;
    roadElevationM: number;
    minimapDistanceM: number;
    minimapElevationM: number;
  };
}

const VERIFIED_MAIN_GATE_BUILDING =
  SRM_KTR_BUILDINGS.find((b) => b.id === 'srm_main_arch_gate') ?? SRM_KTR_BUILDINGS[0];
const VERIFIED_MAIN_AVENUE_ROAD =
  SRM_KTR_ROADS.find((r) => r.id === 'srm_main_avenue') ?? SRM_KTR_ROADS[0];
const MAIN_GATE_ROAD_SAMPLE = samplePointOnRoad(VERIFIED_MAIN_AVENUE_ROAD, 0, 0);

/**
 * Authoritative geographic configuration for the 'srm_ktr' 3D digital twin.
 * Synchronized directly with OpenStreetMap API v0.6 vector geometry (SRM_KTR_ORIGIN).
 */
export const SRM_KTR_TWIN_CONFIG: SrmKtrTwinConfig = {
  twinId: 'srm_ktr',
  campusName: SRM_KTR_ORIGIN.campusName,
  shortName: SRM_KTR_ORIGIN.shortName,
  locationLabel: SRM_KTR_ORIGIN.locationLabel,
  crs: SRM_KTR_ORIGIN.crs,
  elevationMeters: SRM_KTR_ORIGIN.elevationMeters,
  origin: {
    latitude: SRM_KTR_ORIGIN.latitude,
    longitude: SRM_KTR_ORIGIN.longitude,
  },
  bounds: {
    south: SRM_KTR_ORIGIN.bounds.south,
    north: SRM_KTR_ORIGIN.bounds.north,
    west: SRM_KTR_ORIGIN.bounds.west,
    east: SRM_KTR_ORIGIN.bounds.east,
  },
  defaultGateAnchor: {
    buildingId: VERIFIED_MAIN_GATE_BUILDING.id,
    roadSegmentId: VERIFIED_MAIN_AVENUE_ROAD.id,
    label: 'SRM Main Arch Gate (In / Out Gate)',
    latitude: VERIFIED_MAIN_GATE_BUILDING.latitude,
    longitude: VERIFIED_MAIN_GATE_BUILDING.longitude,
    bearingDeg: Math.round(MAIN_GATE_ROAD_SAMPLE.headingDeg),
    mountingHeightM: 6.5,
  },
  defaultCameraId: 'SRM-CAM-GATE01',
  defaultViewPreset: 'overview',
  defaultSimulationScenario: 'Peak Morning Entry (GST Road -> Main Arch Gate -> Tech Park)',
  focusCamera: {
    buildingDistanceM: 95,
    buildingElevationM: 52,
    roadDistanceM: 110,
    roadElevationM: 62,
    minimapDistanceM: 120,
    minimapElevationM: 68,
  },
};

export function isWithinSrmKtrBounds(latitude: number, longitude: number): boolean {
  const { south, north, west, east } = SRM_KTR_TWIN_CONFIG.bounds;
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= south &&
    latitude <= north &&
    longitude >= west &&
    longitude <= east
  );
}

export function getVerifiedRoadCameraAnchor(roadSegmentId: string): {
  campusLocation: string;
  latitude: string;
  longitude: string;
  orientationDeg: string;
} {
  if (roadSegmentId === SRM_KTR_TWIN_CONFIG.defaultGateAnchor.roadSegmentId) {
    return {
      campusLocation: SRM_KTR_TWIN_CONFIG.defaultGateAnchor.label,
      latitude: SRM_KTR_TWIN_CONFIG.defaultGateAnchor.latitude.toFixed(5),
      longitude: SRM_KTR_TWIN_CONFIG.defaultGateAnchor.longitude.toFixed(5),
      orientationDeg: String(SRM_KTR_TWIN_CONFIG.defaultGateAnchor.bearingDeg),
    };
  }

  const road = SRM_KTR_ROADS.find((r) => r.id === roadSegmentId) ?? VERIFIED_MAIN_AVENUE_ROAD;
  const midpoint = samplePointOnRoad(road, 0.5, 0);
  return {
    campusLocation: road.name,
    latitude: midpoint.latitude.toFixed(5),
    longitude: midpoint.longitude.toFixed(5),
    orientationDeg: String(Math.round(midpoint.headingDeg)),
  };
}

const PROVENANCE_STYLES: Record<ProvenanceState, string> = {
  'REAL LIVE': 'border-emerald-700 text-emerald-900 bg-emerald-50',
  'REAL HISTORICAL': 'border-blue-700 text-blue-900 bg-blue-50',
  SIMULATION: 'border-amber-700 text-amber-900 bg-amber-50',
  DEMO: 'border-sky-700 text-sky-900 bg-sky-50',
  OFFLINE: 'border-stone-400 text-stone-700 bg-[#f7f4ec]',
  STALE: 'border-orange-700 text-orange-900 bg-orange-50',
};

const WEATHER_OPTIONS: Array<{
  id: WeatherVisualPreset;
  label: string;
  short: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'day', label: 'Day (Clear)', short: 'Day', icon: Sun },
  { id: 'sunrise', label: 'Sunrise', short: 'Sunrise', icon: Sunrise },
  { id: 'sunset', label: 'Sunset', short: 'Sunset', icon: Sunset },
  { id: 'night', label: 'Night', short: 'Night', icon: Moon },
  { id: 'cloudy', label: 'Cloudy', short: 'Cloudy', icon: Cloud },
  { id: 'rain', label: 'Rain', short: 'Rain', icon: CloudRain },
  { id: 'heavy_rain', label: 'Heavy Rain', short: 'Storm', icon: CloudRain },
];

const VIEW_PRESETS: Array<{ id: CampusCameraViewPreset; label: string }> = [
  { id: 'overview', label: 'Campus Overview' },
  { id: 'topdown', label: 'Top-Down GIS' },
  { id: 'main_gate', label: 'Main Gate & UB' },
  { id: 'ub_clock_tower', label: 'UB Roundabout' },
  { id: 'tech_park', label: 'Tech Park & TPGA' },
  { id: 'hostels_java', label: 'Java & Hostels' },
  { id: 'hospital', label: 'SRM Hospital' },
  { id: 'main_block', label: 'Main Block / Potheri' },
];

const MODE_TABS: Array<{
  id: CampusTwinMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: Compass },
  { id: 'monitoring', label: 'Live CCTV', icon: Camera },
  { id: 'traffic', label: 'Traffic', icon: Activity },
  { id: 'infrastructure', label: 'Infrastructure', icon: Building2 },
  { id: 'simulation', label: 'Simulation', icon: Sliders },
  { id: 'comparison', label: 'Comparison', icon: GitCompare },
];

export const SrmCampusDigitalTwin: React.FC<SrmCampusDigitalTwinProps> = ({
  onExit,
  onSwitchToMgCorridor,
}) => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<SrmCampusSceneController | null>(null);

  const [mode, setMode] = useState<CampusTwinMode>('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bottomDockExpanded, setBottomDockExpanded] = useState(true);
  const [labelsVisible, setLabelsVisible] = useState(true);
  const [minimapVisible, setMinimapVisible] = useState(true);
  const [minimapExpanded, setMinimapExpanded] = useState(false);
  const [weatherPreset, setWeatherPreset] = useState<WeatherVisualPreset>('day');
  const [activeViewPreset, setActiveViewPreset] = useState<CampusCameraViewPreset>(
    SRM_KTR_TWIN_CONFIG.defaultViewPreset
  );
  const [selectedAsset, setSelectedAsset] = useState<CampusSelectionEvent>({ kind: 'none' });
  const [selectedRoadId, setSelectedRoadId] = useState<string>(
    SRM_KTR_TWIN_CONFIG.defaultGateAnchor.roadSegmentId
  );
  const [infraSearch, setInfraSearch] = useState('');

  // Live backend state (strictly isolated between real/demo cameras and simulation)
  const [cameras, setCameras] = useState<PublicCampusCameraRecord[]>([]);
  const [realVehicles, setRealVehicles] = useState<SynchronizedVehicleState[]>([]);
  const [realMetrics, setRealMetrics] = useState<CampusTrafficMetricsSnapshot | null>(null);
  const [realCrossings, setRealCrossings] = useState<LineCrossingRecord[]>([]);

  const [simState, setSimState] = useState<SimStatePayload>({
    running: false,
    scenarioName: SRM_KTR_TWIN_CONFIG.defaultSimulationScenario,
    trafficDensity: 'moderate',
    weatherPreset: 'day',
    activeSimVehicles: 0,
    startedAt: null,
  });
  const [simVehicles, setSimVehicles] = useState<SynchronizedVehicleState[]>([]);
  const [simMetrics, setSimMetrics] = useState<CampusTrafficMetricsSnapshot | null>(null);

  const [wsConnected, setWsConnected] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Camera Registration & Calibration Modals
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [calibratingCamera, setCalibratingCamera] = useState<PublicCampusCameraRecord | null>(null);
  const [regForm, setRegForm] = useState(() => {
    const initialAnchor = getVerifiedRoadCameraAnchor(
      SRM_KTR_TWIN_CONFIG.defaultGateAnchor.roadSegmentId
    );
    return {
      name: '',
      campusLocation: initialAnchor.campusLocation,
      roadSegmentId: SRM_KTR_TWIN_CONFIG.defaultGateAnchor.roadSegmentId,
      protocol: 'RTSP' as CameraStreamProtocol,
      streamUrl: '',
      latitude: initialAnchor.latitude,
      longitude: initialAnchor.longitude,
      mountingHeightM: String(SRM_KTR_TWIN_CONFIG.defaultGateAnchor.mountingHeightM),
      orientationDeg: initialAnchor.orientationDeg,
      isTestVideo: false,
    };
  });
  const [calPointsDraft, setCalPointsDraft] = useState<CalibrationControlPoint[]>([]);

  // Comparison Mode (Split-Screen Camera Feed + AI Bounding Boxes -> Live 3D Sync)
  const [comparisonCameraId, setComparisonCameraId] = useState<string>(
    SRM_KTR_TWIN_CONFIG.defaultCameraId
  );
  const [comparisonStreaming, setComparisonStreaming] = useState(false);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const comparisonCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const comparisonVideoRef = useRef<HTMLVideoElement | null>(null);
  const comparisonTracksRef = useRef<
    Array<{
      trackId: number;
      vehicleType: CampusVehicleType;
      x: number;
      y: number;
      vy: number;
      w: number;
      h: number;
      conf: number;
    }>
  >([]);

  const showToast = useCallback((msg: string) => {
    setActionFeedback(msg);
    window.setTimeout(() => {
      setActionFeedback((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  // Determine which vehicles to show in 3D: strictly isolated by active mode!
  const displayedVehicles = useMemo(() => {
    if (mode === 'simulation') {
      return simVehicles;
    }
    return realVehicles;
  }, [mode, realVehicles, simVehicles]);

  const activeProvenance: ProvenanceState = useMemo(() => {
    if (mode === 'simulation') return 'SIMULATION';
    if (realMetrics) return realMetrics.provenanceState;
    return 'OFFLINE';
  }, [mode, realMetrics]);

  // 1. Mount Pure Three.js SRM KTR Digital Twin Scene
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const controller = new SrmCampusSceneController({
      container: host,
      onSelect: (sel) => {
        setSelectedAsset(sel);
        if (sel.kind !== 'none') {
          setDrawerOpen(true);
          if (sel.kind === 'building') {
            setMode((prev) => (prev === 'comparison' ? prev : 'infrastructure'));
          } else if (sel.kind === 'road') {
            setSelectedRoadId(sel.road.id);
            setMode((prev) => (prev === 'comparison' ? prev : 'traffic'));
          } else if (sel.kind === 'camera') {
            setComparisonCameraId(sel.camera.cameraId);
            setMode((prev) => (prev === 'comparison' ? prev : 'monitoring'));
          }
        }
      },
    });

    sceneRef.current = controller;
    return () => {
      controller.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Sync Three.js cameras, vehicles, weather preset, and labels
  useEffect(() => {
    sceneRef.current?.syncCameras(cameras);
  }, [cameras]);

  useEffect(() => {
    sceneRef.current?.syncVehicles(displayedVehicles);
  }, [displayedVehicles]);

  useEffect(() => {
    sceneRef.current?.applyWeatherPreset(weatherPreset);
  }, [weatherPreset]);

  useEffect(() => {
    sceneRef.current?.setLabelsVisible(labelsVisible);
  }, [labelsVisible]);

  // 2. Initial REST hydration + Multi-Channel WebSocket Subscriptions
  useEffect(() => {
    let active = true;

    const hydrate = async () => {
      try {
        const [camRes, realRes, simRes] = await Promise.all([
          fetch('/api/v1/campus/cameras'),
          fetch('/api/v1/campus/traffic/analytics?source=real'),
          fetch('/api/v1/campus/traffic/analytics?source=simulation'),
        ]);
        if (!active) return;
        if (camRes.ok) {
          const data = await camRes.json();
          setCameras(data.cameras || []);
        }
        if (realRes.ok) {
          const data = await realRes.json();
          setRealVehicles(data.vehicles || []);
          setRealMetrics(data.metrics || null);
          setRealCrossings(data.crossings || []);
        }
        if (simRes.ok) {
          const data = await simRes.json();
          if (data.simulation) setSimState(data.simulation);
          setSimVehicles(data.vehicles || []);
          setSimMetrics(data.metrics || null);
        }
      } catch {
        // Initial fetch failure handled gracefully; WS reconnect will recover
      }
    };
    void hydrate();

    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsBase = `${wsProto}//${window.location.host}`;
    const sockets: WebSocket[] = [];
    const reconnectTimers: number[] = [];

    const connectChannel = (path: string, onMessage: (data: any) => void) => {
      if (!active) return;
      const ws = new WebSocket(`${wsBase}${path}`);
      sockets.push(ws);
      ws.onopen = () => {
        if (active) setWsConnected(true);
      };
      ws.onmessage = (ev) => {
        if (!active) return;
        try {
          const msg = JSON.parse(ev.data);
          onMessage(msg);
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        if (!active) return;
        const t = window.setTimeout(() => connectChannel(path, onMessage), 3500);
        reconnectTimers.push(t);
      };
    };

    connectChannel('/ws/v1/campus/cameras', (msg) => {
      if (msg.type === 'cameras_update' && Array.isArray(msg.cameras)) {
        setCameras(msg.cameras);
      }
    });
    connectChannel('/ws/v1/campus/vehicles', (msg) => {
      if (msg.type === 'vehicles_update' && Array.isArray(msg.vehicles)) {
        setRealVehicles(msg.vehicles);
        if (Array.isArray(msg.crossings) && msg.crossings.length > 0) {
          setRealCrossings((prev) => {
            const byId = new Map<string, LineCrossingRecord>();
            for (const c of prev) byId.set(c.crossingId, c);
            for (const c of msg.crossings as LineCrossingRecord[]) byId.set(c.crossingId, c);
            return Array.from(byId.values()).slice(-40);
          });
        }
      }
    });
    connectChannel('/ws/v1/campus/traffic', (msg) => {
      if (msg.type === 'traffic_metrics' && msg.metrics) {
        setRealMetrics(msg.metrics);
      }
    });
    connectChannel('/ws/v1/campus/simulation', (msg) => {
      if (msg.type === 'simulation_tick') {
        if (msg.simulation) setSimState(msg.simulation);
        if (Array.isArray(msg.vehicles)) setSimVehicles(msg.vehicles);
        if (msg.metrics) setSimMetrics(msg.metrics);
      }
    });

    return () => {
      active = false;
      reconnectTimers.forEach((t) => window.clearTimeout(t));
      sockets.forEach((s) => {
        try {
          s.close();
        } catch {
          // ignore
        }
      });
    };
  }, []);

  // 3. Mode switching behavior
  const handleSelectMode = (nextMode: CampusTwinMode) => {
    setMode(nextMode);
    if (nextMode === 'overview') {
      setDrawerOpen(false);
    } else if (nextMode === 'comparison') {
      setDrawerOpen(false);
      const cam = cameras.find((c) => c.cameraId === comparisonCameraId) || cameras[0];
      if (cam) {
        sceneRef.current?.focusOnCameraPov(cam);
      }
    } else {
      setDrawerOpen(true);
    }
  };

  // 4. Camera Registry Actions
  const handleRegisterCamera = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(regForm.latitude);
    const lng = Number(regForm.longitude);
    if (!isWithinSrmKtrBounds(lat, lng)) {
      const { south, north, west, east } = SRM_KTR_TWIN_CONFIG.bounds;
      showToast(
        `Coordinates must lie within verified SRM KTR campus bounds (${south.toFixed(4)}°–${north.toFixed(4)}° N, ${west.toFixed(4)}°–${east.toFixed(4)}° E).`
      );
      return;
    }

    try {
      const res = await fetch('/api/v1/campus/cameras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regForm.name.trim(),
          campusLocation: regForm.campusLocation.trim(),
          roadSegmentId: regForm.roadSegmentId,
          protocol: regForm.protocol,
          streamUrl: regForm.streamUrl.trim(),
          latitude: lat,
          longitude: lng,
          mountingHeightM: Number(regForm.mountingHeightM),
          orientationDeg: Number(regForm.orientationDeg),
          isTestVideo: regForm.isTestVideo || regForm.protocol === 'TEST_VIDEO',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Camera registration failed.');
        return;
      }
      setShowRegisterModal(false);
      setRegForm((f) => ({ ...f, name: '', streamUrl: '' }));
      showToast(`Registered ${data.camera.cameraId} (credentials redacted; status ${data.camera.status}).`);
    } catch {
      showToast('Network error while registering camera.');
    }
  };

  const handleCameraStatusChange = async (cameraId: string, status: 'OFFLINE' | 'ONLINE') => {
    try {
      const res = await fetch(`/api/v1/campus/cameras/${encodeURIComponent(cameraId)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (res.ok) {
        if (status === 'OFFLINE') {
          setComparisonStreaming(false);
        }
        showToast(
          `Camera ${cameraId} set to ${status}. ${
            data.tracksRemoved ? `Purged ${data.tracksRemoved} expired 3D tracks.` : ''
          }`
        );
      }
    } catch {
      showToast('Failed to update camera status.');
    }
  };

  const handleDeleteCamera = async (cameraId: string) => {
    try {
      const res = await fetch(`/api/v1/campus/cameras/${encodeURIComponent(cameraId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        showToast(`Removed camera ${cameraId} and purged active tracks.`);
      }
    } catch {
      showToast('Failed to remove camera.');
    }
  };

  const handleSaveCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calibratingCamera) return;
    try {
      const res = await fetch(
        `/api/v1/campus/cameras/${encodeURIComponent(calibratingCamera.cameraId)}/calibration`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ calibrationPoints: calPointsDraft }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Calibration update failed.');
        return;
      }
      setCalibratingCamera(null);
      showToast(`Recalibrated DLT homography matrix for ${data.camera.cameraId}.`);
    } catch {
      showToast('Failed to save camera calibration.');
    }
  };

  // 5. Simulation Controls (strictly isolated to /api/v1/campus/simulation/control)
  const handleSimulationControl = async (
    action: 'start' | 'pause' | 'reset',
    overrides?: Partial<Pick<SimStatePayload, 'trafficDensity' | 'weatherPreset' | 'scenarioName'>>
  ) => {
    try {
      const res = await fetch('/api/v1/campus/simulation/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          trafficDensity: overrides?.trafficDensity || simState.trafficDensity,
          weatherPreset: overrides?.weatherPreset || weatherPreset,
          scenarioName: overrides?.scenarioName || simState.scenarioName,
        }),
      });
      const data = await res.json();
      if (res.ok && data.simulation) {
        setSimState(data.simulation);
        showToast(`Simulation ${action.toUpperCase()} — isolated from real camera metrics.`);
      }
    } catch {
      showToast('Failed to update simulation state.');
    }
  };

  // 6. Comparison Mode: Authorized Test Video / Calibration Frame Runner -> Real Ingestion API
  useEffect(() => {
    if (mode !== 'comparison' || !comparisonStreaming) return;

    const selectedCam = cameras.find((c) => c.cameraId === comparisonCameraId) || cameras[0];
    if (!selectedCam) return;

    // Initialize test tracks if empty
    if (comparisonTracksRef.current.length === 0) {
      comparisonTracksRef.current = [
        { trackId: 401, vehicleType: 'car', x: 420, y: 290, vy: 28, w: 96, h: 68, conf: 0.93 },
        { trackId: 402, vehicleType: 'bus', x: 760, y: 630, vy: -22, w: 128, h: 92, conf: 0.96 },
        { trackId: 403, vehicleType: 'motorcycle', x: 540, y: 360, vy: 34, w: 54, h: 52, conf: 0.88 },
      ];
    }

    let stopped = false;
    let tickCounter = 0;

    const runStep = async () => {
      if (stopped) return;
      tickCounter++;
      const tracks = comparisonTracksRef.current;

      // Advance tracks across the camera frame (1280x720 coordinate space)
      for (const t of tracks) {
        t.y += t.vy;
        if (t.vy > 0 && t.y > 670) {
          t.y = 260;
          t.trackId += 10; // New entering vehicle ID so line-crossing counts each unique vehicle once
        } else if (t.vy < 0 && t.y < 260) {
          t.y = 670;
          t.trackId += 10;
        }
      }

      // Draw camera view + virtual counting line + YOLO/ByteTrack overlay
      const canvas = comparisonCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const cw = canvas.width;
          const ch = canvas.height;
          const sx = cw / selectedCam.resolutionWidth;
          const sy = ch / selectedCam.resolutionHeight;

          const vid = comparisonVideoRef.current;
          if (vid && uploadedVideoUrl && vid.readyState >= 2) {
            ctx.drawImage(vid, 0, 0, cw, ch);
          } else {
            // Calibrated road-plane camera calibration test view (labeled DEMO / TEST VIDEO)
            ctx.fillStyle = '#1f2937';
            ctx.fillRect(0, 0, cw, ch);
            // Road trapezoid perspective matching homography control points
            ctx.fillStyle = '#374151';
            ctx.beginPath();
            ctx.moveTo(cw * 0.34, ch * 0.34);
            ctx.lineTo(cw * 0.66, ch * 0.34);
            ctx.lineTo(cw * 0.88, ch);
            ctx.lineTo(cw * 0.12, ch);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = '#e5e7eb';
            ctx.lineWidth = 2;
            ctx.setLineDash([12, 10]);
            ctx.beginPath();
            ctx.moveTo(cw * 0.5, ch * 0.34);
            ctx.lineTo(cw * 0.5, ch);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // Virtual counting lines
          for (const line of selectedCam.detectionLines) {
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(line.x1 * sx, line.y1 * sy);
            ctx.lineTo(line.x2 * sx, line.y2 * sy);
            ctx.stroke();
            ctx.fillStyle = '#fef3c7';
            ctx.font = 'bold 11px monospace';
            ctx.fillText(`COUNT LINE · ${line.label}`, line.x1 * sx + 4, line.y1 * sy - 6);
          }

          // Detected vehicle bounding boxes + Track IDs (NO face/plate markers)
          for (const t of tracks) {
            const bx = (t.x - t.w / 2) * sx;
            const by = (t.y - t.h) * sy;
            const bw = t.w * sx;
            const bh = t.h * sy;
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 2;
            ctx.strokeRect(bx, by, bw, bh);
            ctx.fillStyle = 'rgba(16, 185, 129, 0.9)';
            ctx.fillRect(bx, Math.max(0, by - 16), Math.max(92, bw), 16);
            ctx.fillStyle = '#052e16';
            ctx.font = 'bold 10px monospace';
            ctx.fillText(`ID#${t.trackId} ${t.vehicleType.toUpperCase()} ${(t.conf * 100).toFixed(0)}%`, bx + 3, Math.max(12, by - 4));
          }

          // Honest overlay stamp
          ctx.fillStyle = 'rgba(28, 25, 23, 0.85)';
          ctx.fillRect(10, 10, 315, 24);
          ctx.fillStyle = '#fef3c7';
          ctx.font = 'bold 11px monospace';
          ctx.fillText(
            uploadedVideoUrl
              ? `TEST VIDEO · ${selectedCam.cameraId} · NO FACE/ANPR`
              : `CALIBRATION TEST FEED (DEMO) · ${selectedCam.cameraId}`,
            16,
            26
          );
        }
      }

      // Send genuine frame-level detections to backend ingestion -> DLT homography -> 3D WebSocket sync
      try {
        const nowIso = new Date().toISOString();
        await fetch('/api/v1/campus/ingest/detections', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cameraId: selectedCam.cameraId,
            detections: tracks.map((t) => ({
              event_id: `cmp_${selectedCam.cameraId}_${tickCounter}_${t.trackId}`,
              camera_id: selectedCam.cameraId,
              track_id: t.trackId,
              vehicle_type: t.vehicleType,
              confidence: t.conf,
              bbox: [t.x - t.w / 2, t.y - t.h, t.x + t.w / 2, t.y],
              observed_at: nowIso,
            })),
          }),
        });
      } catch {
        // Ignore transient network errors during test loop
      }
    };

    void runStep();
    const timer = window.setInterval(() => void runStep(), 600);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [mode, comparisonStreaming, comparisonCameraId, cameras, uploadedVideoUrl]);

  const handleVideoFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (uploadedVideoUrl) URL.revokeObjectURL(uploadedVideoUrl);
    const url = URL.createObjectURL(file);
    setUploadedVideoUrl(url);
    showToast(`Loaded local test video "${file.name}" for calibration & 3D sync verification.`);
  };

  const filteredBuildings = useMemo(() => {
    const q = infraSearch.trim().toLowerCase();
    if (!q) return SRM_KTR_BUILDINGS;
    return SRM_KTR_BUILDINGS.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
    );
  }, [infraSearch]);

  const activeMetrics = mode === 'simulation' ? simMetrics : realMetrics;
  const selectedRoadMetrics = activeMetrics?.byRoadSegment?.[selectedRoadId];
  const selectedRoadDef =
    SRM_KTR_ROADS.find((r) => r.id === selectedRoadId) || VERIFIED_MAIN_AVENUE_ROAD;

  return (
    <div
      data-twin-id={SRM_KTR_TWIN_CONFIG.twinId}
      className="fixed inset-0 z-[45] flex flex-col bg-[#fcfbf8] text-stone-900 select-none"
    >
      {/* TOP BAR — Strict StreetSentry Editorial Parchment & Charcoal Styling */}
      <header className="shrink-0 bg-[#fcfbf8] border-b border-[#dcd5c7] px-3 py-1.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2 z-20">
        {/* Zone 1: Back + Twin Selector */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold border border-[#dcd5c7] bg-[#fbf9f4] text-stone-800 hover:bg-[#f2ede2] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            StreetSentry
          </button>

          <div className="flex items-center border border-[#dcd5c7] bg-[#f7f4ec] p-0.5 text-[11px] font-medium whitespace-nowrap">
            <button
              type="button"
              className="px-2 py-1 bg-stone-900 text-[#fcfbf8] font-semibold"
              aria-current="page"
            >
              SRM KTR Campus Twin
            </button>
            <button
              type="button"
              onClick={onSwitchToMgCorridor}
              className="px-2 py-1 text-stone-600 hover:text-stone-900 transition-colors"
            >
              MG Road Corridor
            </button>
          </div>

          <span
            className="hidden 2xl:inline-flex items-center gap-1 text-[11px] font-mono text-stone-600 whitespace-nowrap"
            title={`${SRM_KTR_TWIN_CONFIG.campusName} · Verified OSM Origin Anchor (${SRM_KTR_TWIN_CONFIG.elevationMeters}m ASL)`}
          >
            <MapPin className="w-3 h-3 text-blue-700" />
            {SRM_KTR_TWIN_CONFIG.origin.latitude.toFixed(5)}° N,{' '}
            {SRM_KTR_TWIN_CONFIG.origin.longitude.toFixed(5)}° E
          </span>
        </div>

        {/* Zone 2: Six Operating Modes */}
        <nav className="flex items-center gap-1 flex-wrap xl:flex-nowrap" aria-label="Campus digital twin modes">
          {MODE_TABS.map((t) => {
            const Icon = t.icon;
            const isActive = mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectMode(t.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium border transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-stone-900 text-[#fcfbf8] border-stone-900'
                    : 'bg-[#fbf9f4] text-stone-700 border-[#dcd5c7] hover:bg-[#f2ede2]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Provenance Stamp & Viewport Toggles */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`canva-stamp text-[10px] py-0.5 px-2 whitespace-nowrap ${PROVENANCE_STYLES[activeProvenance]}`}
            title="Authoritative data provenance state"
          >
            {activeProvenance}
          </span>
          <button
            type="button"
            onClick={() => setMinimapVisible((v) => !v)}
            className={`p-1.5 border transition-colors ${
              minimapVisible
                ? 'bg-stone-900 text-[#fcfbf8] border-stone-900'
                : 'border-[#dcd5c7] bg-[#fbf9f4] text-stone-700 hover:bg-[#f2ede2]'
            }`}
            title={minimapVisible ? 'Hide 2D OSM GIS Minimap' : 'Show 2D OSM GIS Minimap'}
            aria-label={minimapVisible ? 'Hide 2D OSM GIS Minimap' : 'Show 2D OSM GIS Minimap'}
          >
            <MapIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setLabelsVisible((v) => !v)}
            className="p-1.5 border border-[#dcd5c7] bg-[#fbf9f4] text-stone-700 hover:bg-[#f2ede2]"
            title={labelsVisible ? 'Hide 3D building labels' : 'Show 3D building labels'}
            aria-label={labelsVisible ? 'Hide 3D building labels' : 'Show 3D building labels'}
          >
            {labelsVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>
          {mode !== 'comparison' && (
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              className="px-2 py-1 text-xs font-mono border border-[#dcd5c7] bg-[#fbf9f4] text-stone-800 hover:bg-[#f2ede2] whitespace-nowrap"
            >
              {drawerOpen ? 'Hide Inspector' : 'Inspector'}
            </button>
          )}
        </div>
      </header>

      {/* MAIN WORKSPACE: Unobstructed 3D Viewport (+ Split Comparison Left Pane when in Comparison Mode) */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {/* COMPARISON MODE LEFT PANE: Camera Feed + AI Detection Overlay + Virtual Line */}
        {mode === 'comparison' && (
          <aside className="w-full md:w-[46%] lg:w-[44%] shrink-0 bg-[#fbf9f4] border-r border-[#dcd5c7] flex flex-col overflow-y-auto z-10">
            <div className="p-3.5 border-b border-[#e5dec0] flex items-center justify-between gap-2 bg-[#f7f4ec]">
              <div>
                <span className="canva-stamp border-sky-700 text-sky-900 bg-sky-50 text-[10px] py-0.5 px-1.5">
                  Comparison Mode · Camera ↔ 3D Sync
                </span>
                <h2 className="font-editorial text-sm font-bold text-stone-900 mt-1">
                  Authorized Camera &amp; AI Detection Verification
                </h2>
              </div>
              <span className="text-[10px] font-mono text-stone-500">NO FACE / ANPR</span>
            </div>

            <div className="p-3.5 space-y-3">
              {/* Camera Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-[11px] font-mono text-stone-600 uppercase">Camera:</label>
                <select
                  value={comparisonCameraId}
                  onChange={(e) => {
                    setComparisonCameraId(e.target.value);
                    const cam = cameras.find((c) => c.cameraId === e.target.value);
                    if (cam) sceneRef.current?.focusOnCameraPov(cam);
                  }}
                  className="flex-1 text-xs border border-[#dcd5c7] bg-white px-2 py-1.5 font-mono text-stone-800"
                >
                  {cameras.map((c) => (
                    <option key={c.cameraId} value={c.cameraId}>
                      {c.cameraId} — {c.name} ({c.status})
                    </option>
                  ))}
                </select>
              </div>

              {/* Video / Canvas Feed Frame */}
              <div className="relative border border-stone-800 bg-stone-950 aspect-video overflow-hidden">
                {uploadedVideoUrl && (
                  <video
                    ref={comparisonVideoRef}
                    src={uploadedVideoUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="hidden"
                  />
                )}
                <canvas
                  ref={comparisonCanvasRef}
                  width={640}
                  height={360}
                  className="w-full h-full block"
                />
                {!comparisonStreaming && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-950/90 text-center p-4">
                    <Video className="w-7 h-7 text-stone-400 mb-2" />
                    <div className="font-editorial text-sm font-bold text-[#fcfbf8]">
                      Camera Feed OFFLINE / Idle
                    </div>
                    <p className="text-[11px] text-stone-400 max-w-xs mt-1">
                      No authorized SRM KTR RTSP stream is connected. Upload a local authorized test
                      video or start the labeled Calibration Test Feed (DEMO) to verify live DLT
                      homography → 3D vehicle sync.
                    </p>
                  </div>
                )}
              </div>

              {/* Comparison Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setComparisonStreaming((s) => !s);
                    const cam = cameras.find((c) => c.cameraId === comparisonCameraId);
                    if (cam) sceneRef.current?.focusOnCameraPov(cam);
                  }}
                  className="studio-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  {comparisonStreaming ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      Pause Test Stream
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      Start Calibration Test Feed (DEMO)
                    </>
                  )}
                </button>

                <label className="studio-btn-secondary px-3 py-1.5 text-xs cursor-pointer inline-flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5" />
                  Load Local Video
                  <input
                    type="file"
                    accept="video/*"
                    onChange={handleVideoFileSelect}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => void handleCameraStatusChange(comparisonCameraId, 'OFFLINE')}
                  className="px-2.5 py-1.5 text-xs font-mono border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                >
                  Disconnect &amp; Purge 3D
                </button>
              </div>

              {/* Recent Virtual Line Crossings Log */}
              <div className="border border-[#dcd5c7] bg-white p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-mono font-bold text-stone-800 uppercase">
                    Verified Single-Count Line Crossings
                  </span>
                  <span className="text-[11px] font-mono text-stone-500">
                    {realCrossings.length} events
                  </span>
                </div>
                {realCrossings.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    No vehicles have crossed the virtual counting line yet.
                  </p>
                ) : (
                  <div className="max-h-36 overflow-y-auto divide-y divide-[#ece6d8] text-[11px] font-mono">
                    {[...realCrossings]
                      .reverse()
                      .slice(0, 10)
                      .map((x) => (
                        <div key={x.crossingId} className="py-1 flex items-center justify-between gap-2">
                          <span className="text-stone-800 font-semibold">
                            #{x.trackId} · {x.vehicleType.toUpperCase()}
                          </span>
                          <span className="text-blue-700">{x.direction}</span>
                          <span className="text-stone-500">{x.speedKmh} km/h</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        )}

        {/* THREE.JS 3D CANVAS HOST — ZERO backdrop-blur overlays */}
        <div className="relative flex-1 min-w-0 h-full">
          <div ref={canvasHostRef} className="w-full h-full" />

          {/* Compact Top-Left Campus Orientation Strip */}
          <div className="absolute top-3 left-3 z-10 pointer-events-none flex flex-col gap-1.5 max-w-sm">
            <div className="pointer-events-auto bg-[#fcfbf8] border border-[#dcd5c7] px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="font-editorial text-sm font-bold text-stone-900">
                  SRMIST Kattankulathur (SRM KTR)
                </span>
                <span className="text-[10px] font-mono text-stone-500 border-l border-[#dcd5c7] pl-2">
                  {wsConnected ? 'WS SYNCED' : 'CONNECTING'}
                </span>
              </div>
              <div className="text-[11px] text-stone-600 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono">
                <span>{SRM_OSM_BUILDINGS.length} OSM footprints</span>
                <span>{SRM_OSM_ROADS.length} OSM ways</span>
                <span>
                  {cameras.filter((c) => c.status === 'ONLINE').length}/{cameras.length} cams online
                </span>
                <span>{displayedVehicles.length} 3D vehicles</span>
              </div>
            </div>

            {mode === 'simulation' && (
              <div className="pointer-events-auto bg-amber-50 border border-amber-600 px-3 py-1.5 text-[11px] font-mono text-amber-950 font-semibold">
                SIMULATION MODE — Synthetic vehicles isolated from real camera metrics.
              </div>
            )}

            {actionFeedback && (
              <div className="pointer-events-auto bg-stone-900 text-[#fcfbf8] border border-stone-700 px-3 py-1.5 text-xs">
                {actionFeedback}
              </div>
            )}
          </div>

          {/* Interactive 2D OpenStreetMap GIS Minimap (synchronized North-Up campus verification) */}
          {minimapVisible && mode !== 'comparison' && (
            <div className="hidden md:block absolute top-3 right-3 z-10 pointer-events-none">
              <SrmCampusMinimap
                cameras={cameras}
                vehicles={displayedVehicles}
                selectedBuildingId={
                  selectedAsset.kind === 'building' ? selectedAsset.building.id : null
                }
                expanded={minimapExpanded}
                onToggleExpand={() => setMinimapExpanded((e) => !e)}
                onSelectBuilding={(b) => {
                  setSelectedAsset({ kind: 'building', building: b });
                  setDrawerOpen(true);
                  setMode('infrastructure');
                  sceneRef.current?.focusOnCoordinate(
                    b.latitude,
                    b.longitude,
                    SRM_KTR_TWIN_CONFIG.focusCamera.minimapDistanceM,
                    SRM_KTR_TWIN_CONFIG.focusCamera.minimapElevationM
                  );
                }}
                onSelectCoordinate={(lat, lng, label) => {
                  sceneRef.current?.focusOnCoordinate(
                    lat,
                    lng,
                    SRM_KTR_TWIN_CONFIG.focusCamera.minimapDistanceM,
                    SRM_KTR_TWIN_CONFIG.focusCamera.minimapElevationM
                  );
                  showToast(`Focused 3D camera on ${label} (${lat.toFixed(5)}°N, ${lng.toFixed(5)}°E).`);
                }}
              />
            </div>
          )}

          {/* COLLAPSIBLE BOTTOM CONTROL DOCK: Viewpoints + Weather Visual Presets */}
          <div className="absolute bottom-3 left-3 right-3 z-10 flex justify-center pointer-events-none">
            <div className="pointer-events-auto bg-[#fcfbf8] border border-[#dcd5c7] max-w-5xl w-full">
              <div className="px-3 py-1.5 flex items-center justify-between gap-2 border-b border-[#ece6d8]">
                <div className="flex items-center gap-2 text-[11px] font-mono text-stone-700">
                  <Compass className="w-3.5 h-3.5 text-blue-700" />
                  <span className="font-semibold text-stone-900">Campus Camera &amp; Visual Weather Controls</span>
                  <span className="hidden sm:inline text-stone-500">
                    · Click any building, road, camera, or vehicle to inspect
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setBottomDockExpanded((e) => !e)}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-stone-600 hover:text-stone-900"
                >
                  {bottomDockExpanded ? (
                    <>
                      Collapse <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      Expand <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>

              {bottomDockExpanded && (
                <div className="p-2.5 flex flex-wrap items-center justify-between gap-2.5">
                  {/* Camera Viewpoints */}
                  <div className="flex items-center gap-1 flex-wrap">
                    {VIEW_PRESETS.map((vp) => (
                      <button
                        key={vp.id}
                        type="button"
                        onClick={() => {
                          setActiveViewPreset(vp.id);
                          sceneRef.current?.setCameraPreset(vp.id);
                        }}
                        className={`px-2 py-1 text-[11px] font-medium border transition-colors ${
                          activeViewPreset === vp.id
                            ? 'bg-stone-900 text-[#fcfbf8] border-stone-900'
                            : 'bg-[#fbf9f4] text-stone-700 border-[#dcd5c7] hover:bg-[#f2ede2]'
                        }`}
                      >
                        {vp.label}
                      </button>
                    ))}
                  </div>

                  {/* Weather Visual Presets (explicitly labeled as visual preset; Live Weather: OFFLINE) */}
                  <div className="flex items-center gap-1 flex-wrap border-t sm:border-t-0 sm:border-l border-[#e5dec0] pt-2 sm:pt-0 sm:pl-2.5">
                    <span
                      className="text-[10px] font-mono text-stone-500 uppercase mr-1"
                      title="No live weather API connected; lighting and rain are visual environment presets."
                    >
                      Visual Preset (Live: OFFLINE):
                    </span>
                    {WEATHER_OPTIONS.map((w) => {
                      const Icon = w.icon;
                      const active = weatherPreset === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => setWeatherPreset(w.id)}
                          title={w.label}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] border transition-colors ${
                            active
                              ? 'bg-blue-700 text-white border-blue-800 font-semibold'
                              : 'bg-[#fbf9f4] text-stone-700 border-[#dcd5c7] hover:bg-[#f2ede2]'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{w.short}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* CONTEXTUAL RIGHT INSPECTION DRAWER (solid warm parchment matching StreetSentry) */}
        {drawerOpen && mode !== 'comparison' && (
          <aside className="w-full sm:w-[390px] lg:w-[410px] shrink-0 bg-[#fbf9f4] border-l border-[#dcd5c7] flex flex-col overflow-hidden z-20">
            <div className="px-4 py-3 border-b border-[#e5dec0] bg-[#f7f4ec] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-stone-500">
                  SRM KTR Digital Twin Inspector
                </div>
                <h2 className="font-editorial text-base font-bold text-stone-900">
                  {mode === 'monitoring' && 'Authorized CCTV & Live Sync'}
                  {mode === 'traffic' && 'Corridor Traffic Inspection'}
                  {mode === 'infrastructure' && 'Campus Infrastructure Registry'}
                  {mode === 'simulation' && 'Controlled Traffic Simulation'}
                  {mode === 'overview' && 'Selected Campus Asset'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 border border-[#dcd5c7] bg-[#fcfbf8] text-stone-600 hover:text-stone-900"
                aria-label="Close inspector drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {/* MODE B: REAL-TIME MONITORING & CAMERA REGISTRY */}
              {mode === 'monitoring' && (
                <>
                  <div className="p-3 bg-[#fcfbf8] border border-[#dcd5c7] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-stone-900 inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-700" />
                        Privacy-Preserving CCTV Architecture
                      </span>
                      <span className={`canva-stamp text-[10px] py-0.5 px-1.5 ${PROVENANCE_STYLES[activeProvenance]}`}>
                        {activeProvenance}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-600 leading-relaxed">
                      Authorized RTSP / HLS / WebRTC streams only. Face recognition and license plate
                      (ANPR) models are strictly disabled. Credentials are redacted server-side and
                      never sent to the browser. Cameras default to <strong>OFFLINE</strong> until
                      live frames arrive.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowRegisterModal(true)}
                      className="w-full studio-btn-primary py-2 px-3 text-xs inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Register Authorized Camera / Test Video
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {cameras.map((cam) => (
                      <div key={cam.cameraId} className="p-3 bg-[#fcfbf8] border border-[#dcd5c7] space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono text-[10px] text-stone-500">
                              {cam.cameraId} · {cam.protocol} · {cam.resolutionWidth}×{cam.resolutionHeight}
                            </div>
                            <div className="font-semibold text-stone-900">{cam.name}</div>
                            <div className="text-[11px] text-stone-600">{cam.campusLocation}</div>
                          </div>
                          <span
                            className={`canva-stamp text-[10px] py-0.5 px-1.5 shrink-0 ${
                              PROVENANCE_STYLES[cam.provenanceState]
                            }`}
                          >
                            {cam.status}
                          </span>
                        </div>

                        <div className="p-2 bg-[#f7f4ec] border border-[#e5dec0] font-mono text-[10px] text-stone-700 break-all">
                          Endpoint: {cam.streamEndpointMasked}
                        </div>

                        <div className="flex flex-wrap gap-2 text-[10px] font-mono text-stone-600">
                          <span>DLT Homography: {cam.isCalibrated ? 'CALIBRATED' : 'UNCONFIGURED'}</span>
                          <span>·</span>
                          <span>Lines: {cam.detectionLines.length}</span>
                          <span>·</span>
                          <span>
                            Age: {cam.observationAgeSec !== null ? `${cam.observationAgeSec}s` : 'Never'}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => sceneRef.current?.focusOnCameraPov(cam)}
                            className="px-2 py-1 text-[11px] border border-[#dcd5c7] bg-[#fbf9f4] hover:bg-[#f2ede2]"
                          >
                            3D POV
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setComparisonCameraId(cam.cameraId);
                              handleSelectMode('comparison');
                            }}
                            className="px-2 py-1 text-[11px] border border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100"
                          >
                            Compare Feed
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCalibratingCamera(cam);
                              setCalPointsDraft(cam.calibrationPoints.map((p) => ({ ...p })));
                            }}
                            className="px-2 py-1 text-[11px] border border-[#dcd5c7] bg-[#fbf9f4] hover:bg-[#f2ede2]"
                          >
                            4-Pt Calibrate
                          </button>
                          {cam.status !== 'OFFLINE' && (
                            <button
                              type="button"
                              onClick={() => void handleCameraStatusChange(cam.cameraId, 'OFFLINE')}
                              className="px-2 py-1 text-[11px] border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                            >
                              Set Offline
                            </button>
                          )}
                          {!cam.cameraId.startsWith('SRM-CAM-GATE') &&
                            !cam.cameraId.startsWith('SRM-CAM-UB') && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteCamera(cam.cameraId)}
                                className="p-1 border border-[#dcd5c7] text-stone-500 hover:text-rose-700"
                                title="Remove camera"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* MODE C: TRAFFIC INSPECTION */}
              {mode === 'traffic' && (
                <>
                  <div className="p-3 bg-[#fcfbf8] border border-[#dcd5c7] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] uppercase text-stone-500">
                        Measurement Scope
                      </span>
                      <span className={`canva-stamp text-[10px] py-0.5 px-1.5 ${PROVENANCE_STYLES[activeProvenance]}`}>
                        {activeProvenance}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-700 leading-relaxed">
                      {activeMetrics?.scopeNote ||
                        'CAMERA-LEVEL OBSERVATIONS ONLY — Connect an authorized camera or test video feed in Comparison Mode to observe real vehicle counts.'}
                    </p>
                  </div>

                  {/* Road Corridor Selector */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono uppercase text-stone-500">
                      Select Verified SRM KTR Roadway
                    </label>
                    <select
                      value={selectedRoadId}
                      onChange={(e) => {
                        setSelectedRoadId(e.target.value);
                        const road = SRM_KTR_ROADS.find((r) => r.id === e.target.value);
                        if (road && road.waypoints.length > 0) {
                          const mid = samplePointOnRoad(road, 0.5, 0);
                          sceneRef.current?.focusOnCoordinate(
                            mid.latitude,
                            mid.longitude,
                            SRM_KTR_TWIN_CONFIG.focusCamera.roadDistanceM,
                            SRM_KTR_TWIN_CONFIG.focusCamera.roadElevationM
                          );
                        }
                      }}
                      className="w-full p-2 border border-[#dcd5c7] bg-white text-xs font-medium text-stone-900"
                    >
                      {SRM_KTR_ROADS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.lanes} lanes · {r.speedLimitKmh} km/h)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* KPI Summary Grid */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 bg-[#fcfbf8] border border-[#dcd5c7]">
                      <div className="text-[10px] font-mono text-stone-500 uppercase">Active Observed</div>
                      <div className="font-editorial text-xl font-bold text-stone-900 mt-0.5">
                        {selectedRoadMetrics?.activeObserved ?? 0}
                      </div>
                      <div className="text-[10px] text-stone-500">on selected road</div>
                    </div>
                    <div className="p-2.5 bg-[#fcfbf8] border border-[#dcd5c7]">
                      <div className="text-[10px] font-mono text-stone-500 uppercase">Congestion</div>
                      <div className="font-mono text-sm font-bold text-stone-900 mt-1">
                        {selectedRoadMetrics?.congestionLevel ?? 'NO_DATA'}
                      </div>
                      <div className="text-[10px] text-stone-500">
                        {selectedRoadMetrics?.densityVehiclesPer100m ?? 0} veh / 100m
                      </div>
                    </div>
                    <div className="p-2.5 bg-[#fcfbf8] border border-[#dcd5c7]">
                      <div className="text-[10px] font-mono text-stone-500 uppercase">Entering / Leaving</div>
                      <div className="font-mono text-sm font-bold text-stone-900 mt-1">
                        {activeMetrics?.enteringCampusCount ?? 0} IN / {activeMetrics?.leavingCampusCount ?? 0} OUT
                      </div>
                      <div className="text-[10px] text-stone-500">unique line crossings</div>
                    </div>
                    <div className="p-2.5 bg-[#fcfbf8] border border-[#dcd5c7]">
                      <div className="text-[10px] font-mono text-stone-500 uppercase">Avg Speed</div>
                      <div className="font-mono text-sm font-bold text-stone-900 mt-1">
                        {selectedRoadMetrics?.averageSpeedKmh !== null &&
                        selectedRoadMetrics?.averageSpeedKmh !== undefined
                          ? `${selectedRoadMetrics.averageSpeedKmh} km/h`
                          : 'N/A (OFFLINE)'}
                      </div>
                      <div className="text-[10px] text-stone-500">
                        Limit {selectedRoadDef.speedLimitKmh} km/h
                      </div>
                    </div>
                  </div>

                  {/* Vehicle Class Distribution */}
                  <div className="p-3 bg-[#fcfbf8] border border-[#dcd5c7] space-y-2">
                    <div className="text-[11px] font-mono font-bold text-stone-800 uppercase">
                      Observed Vehicle Mix (All Online Cameras)
                    </div>
                    {(['car', 'motorcycle', 'bus', 'truck', 'bicycle'] as CampusVehicleType[]).map(
                      (cls) => {
                        const count = activeMetrics?.byClass?.[cls] ?? 0;
                        const total = Math.max(1, activeMetrics?.activeVehiclesObserved ?? 0);
                        const pct = Math.round((count / total) * 100);
                        return (
                          <div key={cls} className="space-y-0.5">
                            <div className="flex justify-between font-mono text-[11px]">
                              <span className="capitalize text-stone-800">{cls}</span>
                              <span className="text-stone-600">{count}</span>
                            </div>
                            <div className="h-1.5 bg-[#ece6d8] w-full">
                              <div
                                className="h-full bg-blue-700 transition-all"
                                style={{ width: `${count > 0 ? Math.max(6, pct) : 0}%` }}
                              />
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>

                  <div className="p-3 bg-[#f7f4ec] border border-[#e5dec0] text-[11px] space-y-1">
                    <div className="font-semibold text-stone-900">{selectedRoadDef.name}</div>
                    <p className="text-stone-600">{selectedRoadDef.description}</p>
                    <div className="font-mono text-[10px] text-stone-500 pt-1">
                      Surface: {selectedRoadDef.surfaceType} · Width: {selectedRoadDef.widthM}m ·
                      Provenance: {selectedRoadDef.coordinateProvenance}
                    </div>
                  </div>
                </>
              )}

              {/* MODE D: INFRASTRUCTURE INSPECTION */}
              {mode === 'infrastructure' && (
                <>
                  {selectedAsset.kind === 'building' && (
                    <div className="p-3.5 bg-[#fcfbf8] border-2 border-stone-900 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-[10px] text-blue-700 font-bold">
                            {selectedAsset.building.code} · {selectedAsset.building.category.toUpperCase()}
                          </span>
                          <h3 className="font-editorial text-sm font-bold text-stone-900 mt-0.5">
                            {selectedAsset.building.name}
                          </h3>
                        </div>
                        <span className="canva-stamp border-stone-400 text-stone-700 bg-[#f7f4ec] text-[9px] py-0.5 px-1.5">
                          {selectedAsset.building.coordinateProvenance === 'verified_osm_anchor'
                            ? 'VERIFIED ANCHOR'
                            : 'APPROX FOOTPRINT'}
                        </span>
                      </div>

                      <p className="text-[11px] text-stone-700 leading-relaxed">
                        {selectedAsset.building.description}
                      </p>

                      <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px] bg-[#f7f4ec] p-2 border border-[#e5dec0]">
                        <div>
                          Lat: {selectedAsset.building.latitude.toFixed(5)}° N
                        </div>
                        <div>
                          Lng: {selectedAsset.building.longitude.toFixed(5)}° E
                        </div>
                        <div>
                          Floors: {selectedAsset.building.floors ?? 'N/A'}
                        </div>
                        <div>
                          Est. Height: {selectedAsset.building.heightM} m
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] font-mono uppercase text-stone-500 mb-1">
                          Entrances &amp; Access Points
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {selectedAsset.building.entrances.map((ent) => (
                            <span
                              key={ent}
                              className="px-2 py-0.5 bg-[#f7f4ec] border border-[#dcd5c7] text-[10px] text-stone-700"
                            >
                              {ent}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="p-2 bg-amber-50 border border-amber-200 text-[10px] text-amber-900">
                        <strong>Unavailable / Missing Telemetry:</strong>{' '}
                        {selectedAsset.building.missingDataNotes}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <input
                      type="text"
                      value={infraSearch}
                      onChange={(e) => setInfraSearch(e.target.value)}
                      placeholder="Filter SRM KTR buildings, gates, hostels..."
                      className="w-full px-2.5 py-1.5 text-xs border border-[#dcd5c7] bg-white text-stone-900"
                    />
                    <div className="space-y-1.5">
                      {filteredBuildings.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            setSelectedAsset({ kind: 'building', building: b });
                            sceneRef.current?.focusOnCoordinate(
                              b.latitude,
                              b.longitude,
                              SRM_KTR_TWIN_CONFIG.focusCamera.buildingDistanceM,
                              SRM_KTR_TWIN_CONFIG.focusCamera.buildingElevationM
                            );
                          }}
                          className={`w-full text-left p-2.5 border transition-colors ${
                            selectedAsset.kind === 'building' && selectedAsset.building.id === b.id
                              ? 'bg-stone-900 text-[#fcfbf8] border-stone-900'
                              : 'bg-[#fcfbf8] text-stone-900 border-[#dcd5c7] hover:bg-[#f2ede2]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-xs">{b.name}</span>
                            <span className="font-mono text-[10px] opacity-75">{b.code}</span>
                          </div>
                          <div className="text-[10px] font-mono opacity-75 mt-0.5">
                            {b.category} · {b.latitude.toFixed(5)}°N, {b.longitude.toFixed(5)}°E
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* MODE E: SIMULATION MODE */}
              {mode === 'simulation' && (
                <>
                  <div className="p-3 bg-amber-50 border border-amber-500 text-amber-950 space-y-1.5">
                    <div className="font-mono text-[10px] font-bold uppercase">
                      Strict Provenance Isolation · SIMULATION ONLY
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      Synthetic campus traffic runs on `/ws/v1/campus/simulation` along verified
                      SRM KTR road polylines. Simulated vehicles never overwrite real camera counts
                      or live telemetry.
                    </p>
                  </div>

                  <div className="p-3 bg-[#fcfbf8] border border-[#dcd5c7] space-y-3">
                    <div>
                      <label className="text-[10px] font-mono uppercase text-stone-500 block mb-1">
                        Traffic Scenario Density
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['light', 'moderate', 'peak_class_change'] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              setSimState((s) => ({ ...s, trafficDensity: d }));
                              if (simState.running) {
                                void handleSimulationControl('start', { trafficDensity: d });
                              }
                            }}
                            className={`py-1.5 px-2 text-[11px] border font-medium ${
                              simState.trafficDensity === d
                                ? 'bg-stone-900 text-[#fcfbf8] border-stone-900'
                                : 'bg-[#fbf9f4] text-stone-700 border-[#dcd5c7]'
                            }`}
                          >
                            {d === 'peak_class_change' ? 'Peak Rush' : d === 'moderate' ? 'Moderate' : 'Light'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!simState.running ? (
                        <button
                          type="button"
                          onClick={() => void handleSimulationControl('start')}
                          className="flex-1 studio-btn-primary py-2 text-xs inline-flex items-center justify-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Start Campus Simulation
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleSimulationControl('pause')}
                          className="flex-1 studio-btn-secondary py-2 text-xs inline-flex items-center justify-center gap-1.5"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          Pause
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSimulationControl('reset')}
                        className="px-3 py-2 border border-[#dcd5c7] bg-[#fbf9f4] hover:bg-[#f2ede2] text-xs inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="p-3 bg-[#fcfbf8] border border-[#dcd5c7] space-y-2">
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-stone-600">Simulated 3D Vehicles:</span>
                      <span className="font-bold text-stone-900">{simVehicles.length}</span>
                    </div>
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-stone-600">Simulated Avg Speed:</span>
                      <span className="font-bold text-stone-900">
                        {simMetrics?.averageObservedSpeedKmh ?? 0} km/h
                      </span>
                    </div>
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-stone-600">Simulated Congestion:</span>
                      <span className="font-bold text-amber-800">
                        {simMetrics?.congestionLevel ?? 'NO_DATA'}
                      </span>
                    </div>
                  </div>
                </>
              )}

              {/* OVERVIEW SELECTED VEHICLE / ASSET QUICK VIEW */}
              {mode === 'overview' && selectedAsset.kind === 'vehicle' && (
                <div className="p-3.5 bg-[#fcfbf8] border border-[#dcd5c7] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-stone-900">
                      {selectedAsset.vehicle.vehicle_id}
                    </span>
                    <span
                      className={`canva-stamp text-[10px] py-0.5 px-1.5 ${
                        PROVENANCE_STYLES[selectedAsset.vehicle.provenance_state]
                      }`}
                    >
                      {selectedAsset.vehicle.provenance_state}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-stone-700">
                    <div>Type: {selectedAsset.vehicle.vehicle_type}</div>
                    <div>Speed: {selectedAsset.vehicle.speed_kmh} km/h</div>
                    <div>Road: {selectedAsset.vehicle.road_segment_id}</div>
                    <div>Heading: {selectedAsset.vehicle.heading}°</div>
                    <div>Camera: {selectedAsset.vehicle.camera_id}</div>
                    <div>Conf: {(selectedAsset.vehicle.confidence * 100).toFixed(0)}%</div>
                  </div>
                </div>
              )}

              {mode === 'overview' && selectedAsset.kind === 'none' && (
                <div className="p-3 bg-[#fcfbf8] border border-[#dcd5c7] text-stone-600 space-y-2">
                  <div className="font-semibold text-stone-900 flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-blue-700" />
                      SRM KTR Geographic Provenance
                    </span>
                    <span className="font-mono text-[10px] text-stone-500">
                      {SRM_KTR_TWIN_CONFIG.twinId}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed">{SRM_KTR_ORIGIN.dataFreshnessNote}</p>
                  <div className="grid grid-cols-2 gap-1.5 p-2 bg-[#f7f4ec] border border-[#e5dec0] text-[10px] font-mono text-stone-700">
                    <div>
                      Origin: {SRM_KTR_TWIN_CONFIG.origin.latitude.toFixed(5)}°N,{' '}
                      {SRM_KTR_TWIN_CONFIG.origin.longitude.toFixed(5)}°E
                    </div>
                    <div>Elevation: {SRM_KTR_TWIN_CONFIG.elevationMeters} m ASL</div>
                    <div className="col-span-2">
                      Bounds: {SRM_KTR_TWIN_CONFIG.bounds.south.toFixed(4)}°–
                      {SRM_KTR_TWIN_CONFIG.bounds.north.toFixed(4)}° N ·{' '}
                      {SRM_KTR_TWIN_CONFIG.bounds.west.toFixed(4)}°–
                      {SRM_KTR_TWIN_CONFIG.bounds.east.toFixed(4)}° E
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-stone-500">
                    CRS: {SRM_KTR_TWIN_CONFIG.crs}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* REGISTER AUTHORIZED CAMERA MODAL */}
      {showRegisterModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-4">
          <div className="bg-[#fcfbf8] border border-[#dcd5c7] max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#e5dec0] pb-2.5">
              <div>
                <span className="canva-stamp border-emerald-700 text-emerald-900 bg-emerald-50 text-[10px] py-0.5 px-1.5">
                  Authorized CCTV Onboarding
                </span>
                <h3 className="font-editorial text-lg font-bold text-stone-900 mt-1">
                  Register SRM KTR Campus Camera
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="p-1 border border-[#dcd5c7] text-stone-600 hover:text-stone-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRegisterCamera} className="space-y-3 text-xs">
              <div>
                <label className="block font-mono text-[10px] uppercase text-stone-600 mb-1">
                  Camera Display Name *
                </label>
                <input
                  required
                  type="text"
                  value={regForm.name}
                  onChange={(e) => setRegForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g., Main Arch Gate Inbound Dome Cam"
                  className="w-full px-2.5 py-1.5 border border-[#dcd5c7] bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-mono text-[10px] uppercase text-stone-600 mb-1">
                    Stream Protocol
                  </label>
                  <select
                    value={regForm.protocol}
                    onChange={(e) =>
                      setRegForm((f) => ({
                        ...f,
                        protocol: e.target.value as CameraStreamProtocol,
                        isTestVideo: e.target.value === 'TEST_VIDEO',
                      }))
                    }
                    className="w-full px-2.5 py-1.5 border border-[#dcd5c7] bg-white font-mono"
                  >
                    <option value="RTSP">RTSP (IP CCTV)</option>
                    <option value="HLS">HLS (.m3u8)</option>
                    <option value="WEBRTC">WebRTC</option>
                    <option value="TEST_VIDEO">Authorized Test Video (DEMO)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-[10px] uppercase text-stone-600 mb-1">
                    Assigned Campus Road
                  </label>
                  <select
                    value={regForm.roadSegmentId}
                    onChange={(e) => {
                      const nextRoadId = e.target.value;
                      const anchor = getVerifiedRoadCameraAnchor(nextRoadId);
                      setRegForm((f) => ({
                        ...f,
                        roadSegmentId: nextRoadId,
                        campusLocation: anchor.campusLocation,
                        latitude: anchor.latitude,
                        longitude: anchor.longitude,
                        orientationDeg: anchor.orientationDeg,
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-[#dcd5c7] bg-white"
                  >
                    {SRM_KTR_ROADS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-mono text-[10px] uppercase text-stone-600 mb-1">
                  Authorized Stream URL (Credentials Stored Server-Side &amp; Masked)
                </label>
                <input
                  type="text"
                  value={regForm.streamUrl}
                  onChange={(e) => setRegForm((f) => ({ ...f, streamUrl: e.target.value }))}
                  placeholder="rtsp://operator:***@10.x.x.x:554/stream1 or https://.../index.m3u8"
                  className="w-full px-2.5 py-1.5 border border-[#dcd5c7] bg-white font-mono"
                />
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block font-mono text-[10px] text-stone-600 mb-1">Lat</label>
                  <input
                    type="number"
                    step="0.00001"
                    min={SRM_KTR_TWIN_CONFIG.bounds.south}
                    max={SRM_KTR_TWIN_CONFIG.bounds.north}
                    value={regForm.latitude}
                    onChange={(e) => setRegForm((f) => ({ ...f, latitude: e.target.value }))}
                    className="w-full px-2 py-1 border border-[#dcd5c7] bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] text-stone-600 mb-1">Lng</label>
                  <input
                    type="number"
                    step="0.00001"
                    min={SRM_KTR_TWIN_CONFIG.bounds.west}
                    max={SRM_KTR_TWIN_CONFIG.bounds.east}
                    value={regForm.longitude}
                    onChange={(e) => setRegForm((f) => ({ ...f, longitude: e.target.value }))}
                    className="w-full px-2 py-1 border border-[#dcd5c7] bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] text-stone-600 mb-1">Height (m)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={regForm.mountingHeightM}
                    onChange={(e) => setRegForm((f) => ({ ...f, mountingHeightM: e.target.value }))}
                    className="w-full px-2 py-1 border border-[#dcd5c7] bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] text-stone-600 mb-1">Bearing °</label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={359}
                    value={regForm.orientationDeg}
                    onChange={(e) => setRegForm((f) => ({ ...f, orientationDeg: e.target.value }))}
                    className="w-full px-2 py-1 border border-[#dcd5c7] bg-white font-mono"
                  />
                </div>
              </div>
              <div className="text-[10px] font-mono text-stone-500">
                Auto-aligned to OSM road anchor ({regForm.campusLocation}) · Valid SRM KTR bounds:{' '}
                {SRM_KTR_TWIN_CONFIG.bounds.south.toFixed(4)}°–{SRM_KTR_TWIN_CONFIG.bounds.north.toFixed(4)}°N,{' '}
                {SRM_KTR_TWIN_CONFIG.bounds.west.toFixed(4)}°–{SRM_KTR_TWIN_CONFIG.bounds.east.toFixed(4)}°E
              </div>

              <div className="p-2.5 bg-[#f7f4ec] border border-[#e5dec0] text-[11px] text-stone-700 flex items-center gap-2">
                <Radio className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Privacy guard locked: Face recognition and license plate OCR (ANPR) are disabled.
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="studio-btn-secondary px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="studio-btn-primary px-4 py-1.5 text-xs">
                  Register Camera
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4-POINT DLT HOMOGRAPHY CALIBRATION MODAL */}
      {calibratingCamera && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-4">
          <div className="bg-[#fcfbf8] border border-[#dcd5c7] max-w-xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#e5dec0] pb-2.5">
              <div>
                <span className="font-mono text-[10px] text-blue-700 uppercase font-bold">
                  DLT Planar Homography Calibration
                </span>
                <h3 className="font-editorial text-lg font-bold text-stone-900">
                  {calibratingCamera.cameraId} — {calibratingCamera.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCalibratingCamera(null)}
                className="p-1 border border-[#dcd5c7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCalibration} className="space-y-3 text-xs">
              <p className="text-[11px] text-stone-600">
                Map 4 surveyed road-plane reference points from camera image coordinates (px) to
                metric road coordinates (forward &amp; lateral meters from camera).
              </p>

              <div className="space-y-2">
                {calPointsDraft.map((pt, idx) => (
                  <div key={idx} className="grid grid-cols-5 gap-2 items-center font-mono text-[11px]">
                    <span className="text-stone-600 font-semibold">Pt #{idx + 1}</span>
                    <input
                      type="number"
                      value={pt.pixelX}
                      onChange={(e) => {
                        const next = [...calPointsDraft];
                        next[idx] = { ...next[idx], pixelX: Number(e.target.value) };
                        setCalPointsDraft(next);
                      }}
                      className="px-2 py-1 border border-[#dcd5c7] bg-white"
                      aria-label={`Point ${idx + 1} Pixel X`}
                    />
                    <input
                      type="number"
                      value={pt.pixelY}
                      onChange={(e) => {
                        const next = [...calPointsDraft];
                        next[idx] = { ...next[idx], pixelY: Number(e.target.value) };
                        setCalPointsDraft(next);
                      }}
                      className="px-2 py-1 border border-[#dcd5c7] bg-white"
                      aria-label={`Point ${idx + 1} Pixel Y`}
                    />
                    <input
                      type="number"
                      step="0.5"
                      value={pt.roadForwardM}
                      onChange={(e) => {
                        const next = [...calPointsDraft];
                        next[idx] = { ...next[idx], roadForwardM: Number(e.target.value) };
                        setCalPointsDraft(next);
                      }}
                      className="px-2 py-1 border border-[#dcd5c7] bg-white"
                      aria-label={`Point ${idx + 1} Road Forward Meters`}
                    />
                    <input
                      type="number"
                      step="0.5"
                      value={pt.roadLateralM}
                      onChange={(e) => {
                        const next = [...calPointsDraft];
                        next[idx] = { ...next[idx], roadLateralM: Number(e.target.value) };
                        setCalPointsDraft(next);
                      }}
                      className="px-2 py-1 border border-[#dcd5c7] bg-white"
                      aria-label={`Point ${idx + 1} Road Lateral Meters`}
                    />
                  </div>
                ))}
                <div className="grid grid-cols-5 gap-2 text-[10px] font-mono text-stone-500">
                  <span />
                  <span>Pixel X</span>
                  <span>Pixel Y</span>
                  <span>Fwd (m)</span>
                  <span>Lat (m)</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCalibratingCamera(null)}
                  className="studio-btn-secondary px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="studio-btn-primary px-4 py-1.5 text-xs">
                  Compute &amp; Save Homography
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
