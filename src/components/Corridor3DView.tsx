import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Activity,
  ArrowLeft,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CloudRain,
  Eye,
  EyeOff,
  Gauge,
  Layers,
  Maximize2,
  Minimize2,
  Navigation,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sun,
  Sunset,
  Moon,
  Zap,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  GitCompare,
  FileText,
  Sliders,
  Car,
  X,
  Download,
  Copy,
  Check,
  Wrench,
} from './icons';
import { useStreetSentry } from '../context/StreetSentryContext';
import { IncidentRecord } from '../types/streetsentry';
import { createProceduralTextures } from './three/textures';
import {
  createIncidentMarkerGroup,
  createInspectionVehicle,
  createStreetlightStandard,
  createTrafficVehicle,
  createCrashEffectsGroup,
  createTrafficCone,
  IncidentMarkerHandles,
  TrafficVehicleHandles,
  CrashEffectsHandles,
} from './three/models';
import {
  DrivingStrategy,
  WeatherCondition,
  TrafficDensity,
  computeStoppingDistance,
  simulateHazardEncounter,
  runComparativeScenarioAnalysis,
  ScenarioComparisonMatrix,
  SimulationOutcome,
  WEATHER_FRICTION_COEFFICIENTS,
} from '../datascience/vehicleDynamics';
import { HazardSimulatorModal } from './HazardSimulatorModal';

type CameraPreset =
  | 'overview'
  | 'street'
  | 'elevated'
  | 'drone'
  | 'dashcam'
  | 'vehicle'
  | 'incident'
  | 'cutaway';
type LightingPreset = 'dawn' | 'noon' | 'evening' | 'night' | 'monsoon';

// Module-scope scratch math helpers to avoid per-frame GC allocations
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _dummyObj = new THREE.Object3D();
const _scratchColor = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) || '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

const LIGHTING_THEMES: Record<
  LightingPreset,
  {
    label: string;
    skyHex: number;
    fogDensity: number;
    keyHex: number;
    keyInt: number;
    hemiSky: number;
    hemiGround: number;
    hemiInt: number;
    headlightsInt: number;
    streetlampInt: number;
    exposure: number;
  }
> = {
  dawn: {
    label: 'Morning Dawn',
    skyHex: 0xfef08a,
    fogDensity: 0.0075,
    keyHex: 0xffedd5,
    keyInt: 2.4,
    hemiSky: 0x93c5fd,
    hemiGround: 0x78350f,
    hemiInt: 0.85,
    headlightsInt: 0.4,
    streetlampInt: 0.3,
    exposure: 1.08,
  },
  noon: {
    label: 'High Noon',
    skyHex: 0xdbeafe,
    fogDensity: 0.0055,
    keyHex: 0xffffff,
    keyInt: 2.8,
    hemiSky: 0xbae6fd,
    hemiGround: 0x57534e,
    hemiInt: 1.05,
    headlightsInt: 0.1,
    streetlampInt: 0.05,
    exposure: 1.04,
  },
  evening: {
    label: 'Sunset Golden',
    skyHex: 0xf97316,
    fogDensity: 0.0085,
    keyHex: 0xfdba74,
    keyInt: 2.2,
    hemiSky: 0xfed7aa,
    hemiGround: 0x451a03,
    hemiInt: 0.9,
    headlightsInt: 1.2,
    streetlampInt: 1.4,
    exposure: 1.12,
  },
  night: {
    label: 'Night Inspection',
    skyHex: 0x090d16,
    fogDensity: 0.012,
    keyHex: 0x60a5fa,
    keyInt: 0.65,
    hemiSky: 0x1e293b,
    hemiGround: 0x090d16,
    hemiInt: 0.45,
    headlightsInt: 2.8,
    streetlampInt: 2.2,
    exposure: 1.22,
  },
  monsoon: {
    label: 'Monsoon Rain',
    skyHex: 0x334155,
    fogDensity: 0.014,
    keyHex: 0x94a3b8,
    keyInt: 1.4,
    hemiSky: 0x475569,
    hemiGround: 0x1e293b,
    hemiInt: 0.8,
    headlightsInt: 2.4,
    streetlampInt: 1.8,
    exposure: 1.15,
  },
};

export interface SelectedVehicleInfo {
  id: string;
  name: string;
  role: string;
  speedKmh: number;
  status: string;
  sensors?: Record<string, string>;
}

const LiveProfilometerGraph: React.FC<{
  driving: boolean;
  roughnessIri: number;
  severity: number;
}> = ({ driving, roughnessIri, severity }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let phase = 0;
    const history: number[] = Array.from({ length: 48 }, () => 0);

    const render = () => {
      phase += driving ? 0.16 : 0.02;
      const baseAmp = driving ? roughnessIri * 3.2 : 0.6;
      const spike = severity >= 4 && driving ? Math.sin(phase * 4) * 5.5 : 0;
      const noise = (Math.random() - 0.5) * (driving ? 3.5 : 0.8);
      const val = Math.sin(phase) * baseAmp + spike + noise;

      history.push(val);
      if (history.length > 48) history.shift();

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Center reference datum line
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, canvas.height / 2);
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();

      // Rolling Waveform line
      ctx.beginPath();
      ctx.strokeStyle =
        severity >= 5
          ? '#ef4444'
          : severity === 4
          ? '#f97316'
          : severity === 3
          ? '#f59e0b'
          : '#10b981';
      ctx.lineWidth = 1.8;

      const step = canvas.width / (history.length - 1);
      history.forEach((v, i) => {
        const x = i * step;
        const y = Math.max(2, Math.min(canvas.height - 2, canvas.height / 2 - v));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [driving, roughnessIri, severity]);

  return (
    <div className="bg-slate-950 p-2 rounded-none border border-slate-800 space-y-1">
      <div className="flex justify-between items-center text-[9px] font-mono text-slate-400">
        <span className="text-slate-300 font-semibold tracking-wider">LIVE PROFILOMETER (Z-ACCEL)</span>
        <span className={`font-bold ${driving ? 'text-emerald-400' : 'text-slate-500'}`}>
          {driving ? '1000 Hz ACTIVE' : 'STANDBY'}
        </span>
      </div>
      <canvas ref={canvasRef} width={260} height={42} className="w-full h-10 block" />
      <div className="flex justify-between text-[9px] font-mono text-slate-400">
        <span>PEAK: {(roughnessIri * 0.17 + (driving ? 0.11 : 0)).toFixed(2)} g</span>
        <span className="text-amber-400 font-bold">IRI {roughnessIri.toFixed(2)} m/km</span>
      </div>
    </div>
  );
};

export const Corridor3DView: React.FC<{
  onExit: () => void;
  onSelectIncident: (inc: IncidentRecord) => void;
  onSwitchToSrmCampus?: () => void;
}> = ({ onExit, onSelectIncident, onSwitchToSrmCampus }) => {
  const { incidents } = useStreetSentry();

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('dawn');
  const [explodePct, setExplodePct] = useState<number>(0);
  const [driving, setDriving] = useState<boolean>(true);
  const [lidarMode, setLidarMode] = useState<boolean>(false);
  const [showOverlays, setShowOverlays] = useState<boolean>(true);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [selectedVehicle, setSelectedVehicle] = useState<SelectedVehicleInfo | null>(null);
  const [selectedDistress, setSelectedDistress] = useState<IncidentRecord | null>(null);
  const [showReportModal, setShowReportModal] = useState<boolean>(false);
  const [csvDownloaded, setCsvDownloaded] = useState<boolean>(false);
  const [liveTelemetry, setLiveTelemetry] = useState<{
    roughnessIri: number;
    profilometerZg: number;
    frictionMu: number;
    lidarPoints: number;
    sensorId: string;
  }>({
    roughnessIri: 2.38,
    profilometerZg: 0.36,
    frictionMu: 0.82,
    lidarPoints: 1200000,
    sensorId: 'sensor_survey_van_01',
  });

  const visibleIncidents = useMemo(() => incidents.slice(0, 14), [incidents]);
  const activeIncident = visibleIncidents[selectedIdx] || visibleIncidents[0] || null;

  // Interactive Vehicle-Road Hazard Simulation State
  const [simMode, setSimMode] = useState<boolean>(false);
  const [simStrategy, setSimStrategy] = useState<DrivingStrategy>('brake');
  const [simSpeedKmh, setSimSpeedKmh] = useState<number>(50);
  const [simReactionTime, setSimReactionTime] = useState<number>(0.7);
  const [simWeather, setSimWeather] = useState<WeatherCondition>('dry');
  const [simTraffic, setSimTraffic] = useState<TrafficDensity>('light');
  const [standingCarsActive, setStandingCarsActive] = useState<boolean>(true);
  const [accidentData, setAccidentData] = useState<{
    impactSpeedKmh: number;
    decelerationG: number;
    kineticEnergyKj: number;
    collisionTarget: string;
    damageSeverity: string;
  } | null>(null);
  const [simRunning, setSimRunning] = useState<boolean>(false);
  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [wsLive, setWsLive] = useState<boolean>(false);
  const [simStatus, setSimStatus] = useState<'safe' | 'warning' | 'critical' | 'collision'>('safe');
  const [simTelemetry, setSimTelemetry] = useState<{
    speedKmh: number;
    distToHazard: number;
    lateralG: number;
    steerDeg: number;
    stoppingDist: number;
    reactionDist: number;
    brakingDist: number;
    phase: string;
  }>({
    speedKmh: 50,
    distToHazard: 30,
    lateralG: 0,
    steerDeg: 0,
    stoppingDist: 22.4,
    reactionDist: 9.7,
    brakingDist: 12.7,
    phase: 'approaching',
  });
  const [simOutcome, setSimOutcome] = useState<SimulationOutcome | null>(null);
  const [comparisonMatrix, setComparisonMatrix] = useState<ScenarioComparisonMatrix | null>(null);
  const [showModal, setShowModal] = useState<boolean>(false);

  // Live mutable refs so the single WebGL lifecycle reads updated controls without re-mounting
  const controlStateRef = useRef({
    cameraPreset: 'overview' as CameraPreset,
    lightingPreset: 'dawn' as LightingPreset,
    explodePct: 0,
    driving: true,
    lidarMode: false,
    showOverlays: true,
    selectedIncidentId: activeIncident?.id || '',
    camTransitionActive: false,
    // Simulation parameters
    simMode: false,
    simRunning: false,
    simPaused: false,
    simStrategy: 'brake' as DrivingStrategy,
    simSpeedKmh: 50,
    simReactionTime: 0.7,
    simWeather: 'dry' as WeatherCondition,
    simTraffic: 'light' as TrafficDensity,
    standingCarsActive: true,
    simResetRequested: false,
    onTelemetryUpdate: null as ((data: any) => void) | null,
    onSimulationComplete: null as ((outcome: SimulationOutcome) => void) | null,
    onAccidentEvent: null as ((data: any) => void) | null,
  });

  useEffect(() => {
    controlStateRef.current.simMode = simMode;
    if (simMode) {
      setDriving(false);
      controlStateRef.current.driving = false;
    }
  }, [simMode]);

  useEffect(() => {
    controlStateRef.current.simStrategy = simStrategy;
  }, [simStrategy]);

  useEffect(() => {
    controlStateRef.current.simSpeedKmh = simSpeedKmh;
  }, [simSpeedKmh]);

  useEffect(() => {
    controlStateRef.current.simReactionTime = simReactionTime;
  }, [simReactionTime]);

  useEffect(() => {
    controlStateRef.current.simWeather = simWeather;
    if (simWeather === 'heavy_rain') {
      setLightingPreset('monsoon');
    } else if (simWeather === 'wet') {
      setLightingPreset('monsoon');
    } else {
      setLightingPreset('noon');
    }
  }, [simWeather]);

  useEffect(() => {
    controlStateRef.current.simTraffic = simTraffic;
  }, [simTraffic]);

  useEffect(() => {
    controlStateRef.current.standingCarsActive = standingCarsActive;
  }, [standingCarsActive]);

  useEffect(() => {
    controlStateRef.current.simRunning = simRunning;
  }, [simRunning]);

  useEffect(() => {
    controlStateRef.current.simPaused = simPaused;
  }, [simPaused]);

  useEffect(() => {
    controlStateRef.current.onTelemetryUpdate = (data) => {
      setSimTelemetry(data);
      if (data.status) setSimStatus(data.status);
    };
    controlStateRef.current.onSimulationComplete = (outcome) => {
      setSimOutcome(outcome);
      setSimRunning(false);
    };
    controlStateRef.current.onAccidentEvent = (data) => {
      setAccidentData(data);
      setSimStatus('collision');
    };
  }, []);

  // Real-Time Municipal Telemetry Stream Gateway (/ws/v1/telemetry)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimeout: any = null;
    let pingInterval: any = null;
    let isDisposed = false;
    let reconnectDelay = 2000;

    const connect = () => {
      if (isDisposed || typeof window === 'undefined') return;
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws/v1/telemetry`;
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          if (!isDisposed) {
            setWsLive(true);
            reconnectDelay = 2000; // Reset backoff on successful handshake
          }
        };

        ws.onmessage = (event) => {
          if (isDisposed) return;
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'connection_ack') {
              setWsLive(true);
            } else if (data.event_type === 'telemetry.stream' && data.payload) {
              setWsLive(true);
              setLiveTelemetry({
                roughnessIri: Number(data.payload.roughness_iri_m_per_km || 2.38),
                profilometerZg: Number(data.payload.profilometer_z_g || 0.36),
                frictionMu: Number(data.payload.surface_friction_mu || 0.82),
                lidarPoints: Number(data.payload.lidar_point_count || 1200000),
                sensorId: String(data.payload.sensor_id || 'sensor_survey_van_01'),
              });
            } else if (data.event_type === 'road.defect' && data.payload) {
              setWsLive(true);
            }
          } catch {
            // Ignore non-json frames
          }
        };

        ws.onclose = () => {
          if (!isDisposed) {
            setWsLive(false);
            const jitter = Math.random() * 500;
            reconnectTimeout = setTimeout(connect, reconnectDelay + jitter);
            reconnectDelay = Math.min(30000, reconnectDelay * 1.5);
          }
        };

        ws.onerror = () => {
          if (!isDisposed) {
            setWsLive(false);
            try { ws?.close(); } catch {}
          }
        };
      } catch {
        if (!isDisposed) {
          reconnectTimeout = setTimeout(connect, reconnectDelay);
          reconnectDelay = Math.min(30000, reconnectDelay * 1.5);
        }
      }
    };

    connect();

    // Client-side keepalive heartbeat ping every 25s
    pingInterval = setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ action: 'ping' }));
        } catch {}
      }
    }, 25000);

    return () => {
      isDisposed = true;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (pingInterval) clearInterval(pingInterval);
      if (ws) {
        try { ws.close(); } catch {}
      }
    };
  }, []);

  useEffect(() => {
    controlStateRef.current.lightingPreset = lightingPreset;
  }, [lightingPreset]);

  useEffect(() => {
    controlStateRef.current.explodePct = explodePct;
  }, [explodePct]);

  useEffect(() => {
    controlStateRef.current.driving = driving;
  }, [driving]);

  useEffect(() => {
    controlStateRef.current.lidarMode = lidarMode;
  }, [lidarMode]);

  useEffect(() => {
    controlStateRef.current.showOverlays = showOverlays;
  }, [showOverlays]);

  useEffect(() => {
    controlStateRef.current.selectedIncidentId = activeIncident?.id || '';
  }, [activeIncident?.id]);

  // Keyboard shortcut 'H' to toggle Cinema / Zen Mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        setDockCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Keyboard shortcut 'Escape' to dismiss modals / inspected overlays
  useEffect(() => {
    if (!showReportModal && !selectedVehicle && !selectedDistress) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showReportModal) setShowReportModal(false);
        if (selectedVehicle) setSelectedVehicle(null);
        if (selectedDistress) setSelectedDistress(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showReportModal, selectedVehicle, selectedDistress]);

  const triggerPreset = (preset: CameraPreset) => {
    setCameraPreset(preset);
    controlStateRef.current.cameraPreset = preset;
    controlStateRef.current.camTransitionActive = true;
  };

  const resetCamera = () => {
    triggerPreset('overview');
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const stepIncident = (delta: number) => {
    if (visibleIncidents.length === 0) return;
    const next = (selectedIdx + delta + visibleIncidents.length) % visibleIncidents.length;
    setSelectedIdx(next);
    controlStateRef.current.selectedIncidentId = visibleIncidents[next].id;
    controlStateRef.current.cameraPreset = 'incident';
    controlStateRef.current.camTransitionActive = true;
    setCameraPreset('incident');
  };

  const handleStartSimulation = () => {
    if (!activeIncident) return;
    setSimRunning(true);
    setSimPaused(false);
    controlStateRef.current.simRunning = true;
    controlStateRef.current.simPaused = false;
    controlStateRef.current.simResetRequested = true;
    if (cameraPreset === 'overview') {
      triggerPreset('vehicle');
    }
  };

  const handlePauseSimulation = () => {
    setSimPaused((p) => {
      controlStateRef.current.simPaused = !p;
      return !p;
    });
  };

  const handleResetSimulation = () => {
    setSimRunning(false);
    setSimPaused(false);
    controlStateRef.current.simRunning = false;
    controlStateRef.current.simPaused = false;
    controlStateRef.current.simResetRequested = true;
    setSimStatus('safe');
    setAccidentData(null);
  };

  const handleLaunchCrashScenario = (speedKmh: number = 105, strat: DrivingStrategy = 'brake') => {
    setSimMode(true);
    setStandingCarsActive(true);
    setSimSpeedKmh(speedKmh);
    setSimStrategy(strat);
    setSimRunning(true);
    setSimPaused(false);
    setAccidentData(null);
    controlStateRef.current.simMode = true;
    controlStateRef.current.standingCarsActive = true;
    controlStateRef.current.simSpeedKmh = speedKmh;
    controlStateRef.current.simStrategy = strat;
    controlStateRef.current.simRunning = true;
    controlStateRef.current.simPaused = false;
    controlStateRef.current.simResetRequested = true;
    triggerPreset('dashcam');
  };

  const handleCompareScenarios = () => {
    if (!activeIncident) return;
    const matrix = runComparativeScenarioAnalysis({
      initialSpeedKmh: simSpeedKmh,
      driverReactionTimeSec: simReactionTime,
      weather: simWeather,
      targetHazard: activeIncident,
      initialDistanceM: 28.0,
      trafficDensity: simTraffic,
    });
    setComparisonMatrix(matrix);
    setShowModal(true);
  };

  // Single mount WebGL lifecycle
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = mount.clientWidth || window.innerWidth;
    const height = mount.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = LIGHTING_THEMES.dawn.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.tabIndex = -1;
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', '3D Corridor Digital Twin simulation');
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initTheme = LIGHTING_THEMES.dawn;
    scene.background = new THREE.Color(initTheme.skyHex);
    scene.fog = new THREE.FogExp2(initTheme.skyHex, initTheme.fogDensity);

    // Studio Environment Map (PMREM + RoomEnvironment) on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.25, 220);
    camera.position.set(16, 11, 20);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 4.5;
    controls.maxDistance = 68;
    controls.target.set(0, 0.9, 0);

    // Cancel scripted camera glide as soon as user starts manual orbit/zoom
    const onControlStart = () => {
      controlStateRef.current.camTransitionActive = false;
    };
    controls.addEventListener('start', onControlStart);

    // Warm Key Light + Cool Hemisphere Fill + Soft Rim
    const keyLight = new THREE.DirectionalLight(initTheme.keyHex, initTheme.keyInt);
    keyLight.position.set(18, 26, 14);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 75;
    keyLight.shadow.camera.left = -26;
    keyLight.shadow.camera.right = 26;
    keyLight.shadow.camera.top = 26;
    keyLight.shadow.camera.bottom = -26;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(
      initTheme.hemiSky,
      initTheme.hemiGround,
      initTheme.hemiInt
    );
    hemiLight.position.set(0, 30, 0);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0xc7d2fe, 0.45);
    rimLight.position.set(-16, 10, -22);
    scene.add(rimLight);

    // Procedural Textures
    const textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());
    const extraDisposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T) => {
      extraDisposables.push(item);
      return item;
    };

    // Extended Horizon Terrain (never floats inside an empty rectangular wall box)
    const terrainGeo = track(new THREE.PlaneGeometry(240, 240));
    terrainGeo.rotateX(-Math.PI / 2);
    const terrainMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xc9c3b6,
        roughness: 0.96,
        metalness: 0.02,
      })
    );
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.position.y = -0.92;
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    // Multi-Layer Civil Engineering Cutaway Roadway Corridor (length 64m along Z, width 9.2m along X)
    const corridorLen = 64;

    // Layer 1 (Bottom): Compacted Subgrade Soil
    const subgradeGeo = track(new THREE.BoxGeometry(11.6, 0.44, corridorLen));
    const subgradeMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.subgradeAlbedo,
        roughness: 0.95,
        metalness: 0.02,
      })
    );
    const subgradeMesh = new THREE.Mesh(subgradeGeo, subgradeMat);
    subgradeMesh.position.y = -0.7;
    subgradeMesh.receiveShadow = true;
    scene.add(subgradeMesh);

    // Layer 2: Crushed Granular Aggregate Base
    const baseGeo = track(new THREE.BoxGeometry(10.6, 0.24, corridorLen));
    const baseMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x78716c,
        roughness: 0.92,
        metalness: 0.04,
      })
    );
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.36;
    baseMesh.receiveShadow = true;
    scene.add(baseMesh);

    // Layer 3: Bituminous Binder Course
    const binderGeo = track(new THREE.BoxGeometry(9.6, 0.14, corridorLen));
    const binderMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3f3f46,
        roughness: 0.85,
        metalness: 0.05,
      })
    );
    const binderMesh = new THREE.Mesh(binderGeo, binderMat);
    binderMesh.position.y = -0.17;
    binderMesh.receiveShadow = true;
    scene.add(binderMesh);

    // Layer 4 (Top): Wearing Course Group (holds asphalt, sidewalks, vehicle & defect markers so exploding lifts them cleanly)
    const surfaceGroup = new THREE.Group();
    scene.add(surfaceGroup);

    const asphaltGeo = track(new THREE.BoxGeometry(9.2, 0.1, corridorLen));
    const asphaltMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.asphaltAlbedo,
        normalMap: textures.asphaltNormal,
        normalScale: new THREE.Vector2(0.38, 0.38),
        roughnessMap: textures.asphaltRoughness,
        roughness: 0.88,
        metalness: 0.04,
      })
    );
    const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
    asphaltMesh.position.y = -0.05;
    asphaltMesh.receiveShadow = true;
    surfaceGroup.add(asphaltMesh);

    // Thermoplastic Pedestrian Zebra Crossing (7 stripes across the two roadway lanes)
    const zebraGeo = track(new THREE.BoxGeometry(0.54, 0.008, 3.2));
    const zebraMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xedebe6,
        roughness: 0.72,
        metalness: 0.02,
      })
    );
    for (let s = 0; s < 7; s++) {
      const sx = -3.6 + s * 1.2;
      const zebraStripe = new THREE.Mesh(zebraGeo, zebraMat);
      zebraStripe.position.set(sx, 0.004, 14);
      zebraStripe.receiveShadow = true;
      surfaceGroup.add(zebraStripe);
    }

    // Raised Sidewalks & Granite Curbs (left & right, offset vertically without Z-fighting)
    const sidewalkGeo = track(new THREE.BoxGeometry(2.6, 0.22, corridorLen));
    const sidewalkMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.concreteAlbedo,
        normalMap: textures.concreteNormal,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.82,
        metalness: 0.04,
      })
    );
    for (const sx of [-5.9, 5.9]) {
      const sw = new THREE.Mesh(sidewalkGeo, sidewalkMat);
      sw.position.set(sx, 0.06, 0);
      sw.receiveShadow = true;
      surfaceGroup.add(sw);
    }

    // Roadside Municipal Signage (Speed 40 & Road Work Caution on galvanized posts)
    // Both signs are assembled with the sign plate mounted strictly on the FRONT of the post,
    // with galvanized mounting brackets behind the sign plate so the post never penetrates or obscures the sign face.
    const signPostMat = track(
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 })
    );
    const bracketMat = track(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.8 })
    );
    const bracketGeo = track(new THREE.BoxGeometry(0.14, 0.035, 0.04));

    // 1. "Speed 40" Regulatory Sign (East sidewalk at Z = -14)
    const speedSignGroup = new THREE.Group();
    speedSignGroup.position.set(5.4, 0, -14);
    speedSignGroup.rotation.y = -Math.PI / 10;

    // Galvanized Post: height 2.6m, bottom at Y=0, top at Y=2.6 behind the sign
    const speedPostGeo = track(new THREE.CylinderGeometry(0.034, 0.034, 2.6, 12));
    const speedPost = new THREE.Mesh(speedPostGeo, signPostMat);
    // Post positioned at local Z = -0.048 (strictly BEHIND the sign plate)
    speedPost.position.set(0, 1.3, -0.048);
    speedPost.castShadow = !isSoftwareGl;
    speedSignGroup.add(speedPost);

    // Rear Mounting Clamp Brackets (bolted to back of sign plate)
    const spBracket1 = new THREE.Mesh(bracketGeo, bracketMat);
    spBracket1.position.set(0, 2.15, -0.025);
    const spBracket2 = new THREE.Mesh(bracketGeo, bracketMat);
    spBracket2.position.set(0, 2.45, -0.025);
    speedSignGroup.add(spBracket1, spBracket2);

    // Speed Disc Plate: mounted on the FRONT facing the road, centered at local Z = 0
    const speedDiscGeo = track(new THREE.CylinderGeometry(0.42, 0.42, 0.02, 28));
    speedDiscGeo.rotateX(Math.PI / 2);
    const speedDiscMat = track(
      new THREE.MeshStandardMaterial({ map: textures.speedSignTex, roughness: 0.3 })
    );
    const speedDisc = new THREE.Mesh(speedDiscGeo, speedDiscMat);
    speedDisc.position.set(0, 2.3, 0); // Front face is at Z = +0.01, completely free of any post!
    speedDisc.castShadow = !isSoftwareGl;
    speedSignGroup.add(speedDisc);
    surfaceGroup.add(speedSignGroup);

    // 2. "ROAD WORK" Warning Diamond Sign (West sidewalk at Z = 6)
    const hazSignGroup = new THREE.Group();
    hazSignGroup.position.set(-5.4, 0, 6);
    hazSignGroup.rotation.y = Math.PI / 10;

    // Galvanized Post: height 2.6m, bottom at Y=0, top at Y=2.6 behind the diamond
    const hazPostGeo = track(new THREE.CylinderGeometry(0.034, 0.034, 2.6, 12));
    const hazPost = new THREE.Mesh(hazPostGeo, signPostMat);
    // Post positioned at local Z = -0.048 (strictly BEHIND the sign plate)
    hazPost.position.set(0, 1.3, -0.048);
    hazPost.castShadow = !isSoftwareGl;
    hazSignGroup.add(hazPost);

    // Rear Mounting Clamp Brackets
    const hzBracket1 = new THREE.Mesh(bracketGeo, bracketMat);
    hzBracket1.position.set(0, 2.1, -0.025);
    const hzBracket2 = new THREE.Mesh(bracketGeo, bracketMat);
    hzBracket2.position.set(0, 2.5, -0.025);
    hazSignGroup.add(hzBracket1, hzBracket2);

    // Warning Diamond Plate: mounted on the FRONT facing the road
    const hazDiamondGeo = track(new THREE.BoxGeometry(0.64, 0.64, 0.02));
    hazDiamondGeo.rotateZ(Math.PI / 4);
    const hazDiamondMat = track(
      new THREE.MeshStandardMaterial({ map: textures.hazardSignTex, roughness: 0.35 })
    );
    const hazDiamond = new THREE.Mesh(hazDiamondGeo, hazDiamondMat);
    hazDiamond.position.set(0, 2.3, 0); // Front face at Z = +0.01, completely free of any post!
    hazDiamond.castShadow = !isSoftwareGl;
    hazSignGroup.add(hazDiamond);
    surfaceGroup.add(hazSignGroup);

    // Instanced Roadside Realistic Canopy Trees (32 trees with organic multi-lobe foliage and leaf textures)
    const treeCount = 32;
    const trunkGeo = track(new THREE.CylinderGeometry(0.12, 0.22, 2.2, 8));
    trunkGeo.translate(0, 1.1, 0);
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x3d2f25, roughness: 0.94 }));

    const createOrganicCrownGeo = (radius: number, offsetX: number, offsetY: number, offsetZ: number, seed: number) => {
      const geo = track(new THREE.DodecahedronGeometry(radius, 2));
      const pos = geo.attributes.position;
      let s = seed >>> 0;
      const rnd = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const vy = pos.getY(v);
        const vz = pos.getZ(v);
        const len = Math.hypot(vx, vy, vz);
        if (len > 0.001) {
          const jitter = 1 + (rnd() - 0.5) * 0.24;
          pos.setXYZ(
            v,
            (vx / len) * radius * jitter + offsetX,
            (vy / len) * radius * jitter + offsetY,
            (vz / len) * radius * jitter + offsetZ
          );
        }
      }
      geo.computeVertexNormals();
      return geo;
    };

    const crown0Geo = createOrganicCrownGeo(1.35, 0, 2.85, 0, 781293);
    const crown1Geo = createOrganicCrownGeo(0.95, -0.42, 2.3, 0.35, 192834);
    const crown2Geo = createOrganicCrownGeo(1.0, 0.38, 3.45, -0.22, 638192);

    const crownMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.foliageAlbedo,
        normalMap: textures.foliageNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: 0.82,
        metalness: 0.04,
      })
    );

    const trunksInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crown0Inst = new THREE.InstancedMesh(crown0Geo, crownMat, treeCount);
    const crown1Inst = new THREE.InstancedMesh(crown1Geo, crownMat, treeCount);
    const crown2Inst = new THREE.InstancedMesh(crown2Geo, crownMat, treeCount);

    trunksInst.castShadow = !isSoftwareGl;
    crown0Inst.castShadow = !isSoftwareGl;
    crown1Inst.castShadow = !isSoftwareGl;
    crown2Inst.castShadow = !isSoftwareGl;

    const foliageMainPalette = [0x2e5927, 0x36682f, 0x274e22, 0x3d7034];
    const foliageLowerPalette = [0x264920, 0x2e5627, 0x1f3e1a, 0x345e2c];
    const foliageUpperPalette = [0x437c39, 0x4f8e43, 0x396c31, 0x5a9a4e];

    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      const zPos = -28 + row * 3.8 + (side > 0 ? 1.2 : 0);
      const xPos = side * (8.4 + ((i * 7) % 3) * 0.45);
      const scaleVar = 0.85 + ((i * 13) % 10) * 0.03;

      _dummyObj.position.set(xPos, -0.92, zPos);
      _dummyObj.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0);
      _dummyObj.scale.set(scaleVar, 0.9 + scaleVar * 0.18, scaleVar);
      _dummyObj.updateMatrix();

      trunksInst.setMatrixAt(i, _dummyObj.matrix);
      crown0Inst.setMatrixAt(i, _dummyObj.matrix);
      crown1Inst.setMatrixAt(i, _dummyObj.matrix);
      crown2Inst.setMatrixAt(i, _dummyObj.matrix);

      _scratchColor.setHex(foliageMainPalette[i % foliageMainPalette.length]);
      crown0Inst.setColorAt(i, _scratchColor);

      _scratchColor.setHex(foliageLowerPalette[i % foliageLowerPalette.length]);
      crown1Inst.setColorAt(i, _scratchColor);

      _scratchColor.setHex(foliageUpperPalette[i % foliageUpperPalette.length]);
      crown2Inst.setColorAt(i, _scratchColor);
    }
    trunksInst.instanceMatrix.needsUpdate = true;
    crown0Inst.instanceMatrix.needsUpdate = true;
    crown1Inst.instanceMatrix.needsUpdate = true;
    crown2Inst.instanceMatrix.needsUpdate = true;
    if (crown0Inst.instanceColor) crown0Inst.instanceColor.needsUpdate = true;
    if (crown1Inst.instanceColor) crown1Inst.instanceColor.needsUpdate = true;
    if (crown2Inst.instanceColor) crown2Inst.instanceColor.needsUpdate = true;
    trunksInst.computeBoundingSphere();
    crown0Inst.computeBoundingSphere();
    crown1Inst.computeBoundingSphere();
    crown2Inst.computeBoundingSphere();
    scene.add(trunksInst, crown0Inst, crown1Inst, crown2Inst);

    // Instanced Roadside Architectural Context Massing with Rooftop Parapets & HVAC Penthouses
    const bldgCount = 24;
    const bldgGeo = track(new THREE.BoxGeometry(1, 1, 1));
    bldgGeo.translate(0, 0.5, 0);
    const bldgMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.buildingFacade,
        roughness: 0.76,
        metalness: 0.12,
      })
    );
    const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);
    bldgInst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(bldgCount * 3), 3);

    const parapetGeo = track(new THREE.BoxGeometry(1.02, 0.08, 1.02));
    parapetGeo.translate(0, 1.04, 0);
    const parapetMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.3 }));
    const parapetInst = new THREE.InstancedMesh(parapetGeo, parapetMat, bldgCount);

    const hvacGeo = track(new THREE.BoxGeometry(0.35, 0.22, 0.35));
    hvacGeo.translate(0, 1.15, 0);
    const hvacMat = track(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.8 }));
    const hvacInst = new THREE.InstancedMesh(hvacGeo, hvacMat, bldgCount);

    // 5 distinct urban building palettes (Glazed tech tower, Travertine civic, Charcoal steel, Warm terracotta, Pale concrete)
    const bldgPalettes = [
      new THREE.Color(0xa5b4fc),
      new THREE.Color(0xfde68a),
      new THREE.Color(0x94a3b8),
      new THREE.Color(0xfbcfe8),
      new THREE.Color(0xe2e8f0),
    ];

    for (let i = 0; i < bldgCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const idx = Math.floor(i / 2);
      const bx = side * (16 + ((i * 5) % 4) * 2.2);
      const bz = -36 + idx * 6.5;
      const w = 4.2 + ((i * 3) % 3) * 1.5;
      const h = 5.2 + ((i * 7) % 6) * 2.6; // Varied heights from 5.2m to 18.2m
      const d = 5.2 + ((i * 2) % 3) * 1.2;

      _dummyObj.position.set(bx, -0.92, bz);
      _dummyObj.rotation.set(0, 0, 0);
      _dummyObj.scale.set(w, h, d);
      _dummyObj.updateMatrix();
      bldgInst.setMatrixAt(i, _dummyObj.matrix);
      parapetInst.setMatrixAt(i, _dummyObj.matrix);
      hvacInst.setMatrixAt(i, _dummyObj.matrix);
      bldgInst.setColorAt(i, bldgPalettes[i % bldgPalettes.length]);
    }
    bldgInst.instanceMatrix.needsUpdate = true;
    parapetInst.instanceMatrix.needsUpdate = true;
    hvacInst.instanceMatrix.needsUpdate = true;
    if (bldgInst.instanceColor) bldgInst.instanceColor.needsUpdate = true;
    bldgInst.computeBoundingSphere();
    parapetInst.computeBoundingSphere();
    hvacInst.computeBoundingSphere();
    scene.add(bldgInst, parapetInst, hvacInst);

    // Composite 5-Part Streetlight Standards (6 units staggered along both curbs)
    const streetlights: Array<{ bulbMat: THREE.MeshStandardMaterial; dispose: () => void }> = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zPos = -22 + Math.floor(i / 2) * 20;
      const lamp = createStreetlightStandard(isSoftwareGl);
      lamp.group.position.set(side * 5.2, 0.17, zPos);
      if (side === 1) lamp.group.rotation.y = Math.PI;
      surfaceGroup.add(lamp.group);
      streetlights.push(lamp);
    }

    // 11-Part Autonomous Road Inspection Survey Van
    const vehicle = createInspectionVehicle(textures.contactShadow, isSoftwareGl);
    vehicle.group.position.set(-2.15, 0.0, -18);
    surfaceGroup.add(vehicle.group);

    // Photorealistic Crash & Collision Effects System (Sparks, Radiator Steam, Skid Marks)
    const crashEffects = createCrashEffectsGroup();
    surfaceGroup.add(crashEffects.group);

    // 2 Standing / Stationary Hazard Vehicles (Traffic Car 1 stalled in lane, Traffic Car 2 queued ahead in West lane)
    const standingCar1 = createTrafficVehicle(0x1e3a8a, textures.contactShadow, isSoftwareGl);
    standingCar1.group.position.set(-1.95, 0.0, 6.5);
    standingCar1.setHazardBlinkers(true);
    surfaceGroup.add(standingCar1.group);

    const standingCar2 = createTrafficVehicle(0x475569, textures.contactShadow, isSoftwareGl);
    standingCar2.group.position.set(-1.95, 0.0, 14.5);
    standingCar2.setHazardBlinkers(true);
    surfaceGroup.add(standingCar2.group);

    // Roadside Breakdown Safety Warning Cone
    const safetyCone = createTrafficCone(isSoftwareGl);
    safetyCone.group.position.set(-1.95, 0.0, 2.8);
    surfaceGroup.add(safetyCone.group);

    // Ambient Surrounding Traffic
    const oncomingVehicle = createTrafficVehicle(0x64748b, textures.contactShadow, isSoftwareGl);
    oncomingVehicle.group.position.set(2.15, 0.0, 22);
    oncomingVehicle.group.rotation.y = Math.PI; // heading South (-Z)
    surfaceGroup.add(oncomingVehicle.group);

    const followerVehicle = createTrafficVehicle(0x334155, textures.contactShadow, isSoftwareGl);
    followerVehicle.group.position.set(-2.15, 0.0, -32);
    surfaceGroup.add(followerVehicle.group);

    // Configure Vehicle Raycast Hit Proxy UserData for Direct Click Telemetry
    vehicle.hitProxy.userData = {
      type: 'vehicle',
      id: 'survey_van',
      name: 'Inspection Survey Patrol Van (Ford Transit-350 AWD)',
      role: 'Mobile Mapping & Surface Profilometry',
      speedKmh: 13.8,
      status: 'ACTIVE_PATROL',
      sensors: {
        lidar: '64-Beam LiDAR (1.2M pts/s, 10Hz)',
        camera: 'Dual 4K Stereo Pavement Scanner (60 FPS)',
        gnss: 'RTK-GNSS (±1.2 cm positioning lock)',
        imu: '6-Axis IMU (1000 Hz accelerometer/gyro)',
        tpms: 'FL: 34 PSI | FR: 34 PSI | RL: 36 PSI | RR: 36 PSI',
      },
    };
    standingCar1.hitProxy.userData = {
      type: 'vehicle',
      id: 'standing_1',
      name: 'Disabled Blue Sedan (Stalled Hazard)',
      role: 'Stationary Roadway Hazard',
      speedKmh: 0,
      status: 'HAZARD_BLINKERS_ACTIVE',
      sensors: {
        hazardStatus: 'Flashing Amber Blinkers (2 Hz)',
        roadLane: 'Westbound Lane 1 (Direct Obstacle)',
        alert: 'Stalled Vehicle Ahead · Immediate Avoidance Required',
        tpms: 'All Tires Static (0 km/h)',
      },
    };
    standingCar2.hitProxy.userData = {
      type: 'vehicle',
      id: 'standing_2',
      name: 'Disabled Slate Sedan (Queue Hazard)',
      role: 'Stationary Roadway Hazard',
      speedKmh: 0,
      status: 'HAZARD_BLINKERS_ACTIVE',
      sensors: {
        hazardStatus: 'Emergency Flasher Strobe',
        roadLane: 'Westbound Lane 1 (Secondary Obstacle)',
        alert: 'Multi-Vehicle Stalled Incident Queue',
      },
    };
    oncomingVehicle.hitProxy.userData = {
      type: 'vehicle',
      id: 'oncoming',
      name: 'Arterial Passenger Car (Silver Sedan)',
      role: 'Opposing Traffic (Northbound)',
      speedKmh: 46.5,
      status: 'CRUISING',
      sensors: {
        heading: 'Northbound (Opposing Travel Direction)',
        radar: 'Forward Collision Detection Armed',
        headlights: 'Low-Beam LED Headlamps Active',
      },
    };
    followerVehicle.hitProxy.userData = {
      type: 'vehicle',
      id: 'follower',
      name: 'Following Traffic Sedan (Slate)',
      role: 'Rear Corridor Traffic',
      speedKmh: 34.0,
      status: 'FOLLOWING',
      sensors: {
        followingDist: 'Safe Distance 15.2m Maintained',
        accStatus: 'Adaptive Cruise Active',
      },
    };

    // Incident Distress Markers mapped from StreetSentry incidents
    const markersMap = new Map<
      string,
      { handle: IncidentMarkerHandles; pos: THREE.Vector3; severity: number; damageClass: string }
    >();
    const clickableProxies: THREE.Mesh[] = [
      vehicle.hitProxy,
      standingCar1.hitProxy,
      standingCar2.hitProxy,
      oncomingVehicle.hitProxy,
      followerVehicle.hitProxy,
    ];
    const incidentsSnapshot = visibleIncidents;

    incidentsSnapshot.forEach((inc, idx) => {
      const handle = createIncidentMarkerGroup(inc, textures.contactShadow, isSoftwareGl);
      // Deterministically align defects with vehicle wheel tracks & lane center for direct tire contact
      const sideLane = idx % 2 === 0 ? 2.15 : -2.15;
      const wheelSlot = idx % 3 === 0 ? -0.82 : idx % 3 === 1 ? 0.82 : 0.0;
      const jitterX = (((idx * 31) % 7) - 3) * 0.04;
      const laneX = sideLane + wheelSlot + jitterX;
      const zPos = -24 + idx * (48 / Math.max(1, incidentsSnapshot.length - 1));
      handle.group.position.set(laneX, 0.0, zPos);
      surfaceGroup.add(handle.group);
      clickableProxies.push(handle.hitProxy);
      markersMap.set(inc.id, {
        handle,
        pos: handle.group.position.clone(),
        severity: inc.severity,
        damageClass: inc.damageClass,
      });
    });

    // 3D Cast Iron Storm Drain Gully Grates along road gutters
    const grateGeo = track(new THREE.BoxGeometry(0.72, 0.02, 1.15));
    const grateMat = track(
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.82, metalness: 0.88 })
    );
    for (const gz of [-24, -8, 8, 24]) {
      for (const gx of [-4.25, 4.25]) {
        const grate = new THREE.Mesh(grateGeo, grateMat);
        grate.position.set(gx, 0.008, gz);
        surfaceGroup.add(grate);
      }
    }

    // LiDAR Surface Elevation Point Cloud Grid (color-coded by roughness IRI profile)
    const lidarCount = 4800;
    const lidarPos = new Float32Array(lidarCount * 3);
    const lidarColors = new Float32Array(lidarCount * 3);
    let lpIdx = 0;
    for (let z = -28; z <= 28; z += 0.85) {
      for (let x = -4.1; x <= 4.1; x += 0.38) {
        if (lpIdx >= lidarCount) break;
        let elev = 0.015;
        let cr = 0.1, cg = 0.82, cb = 0.45; // Smooth asphalt (green)
        for (const inc of incidentsSnapshot) {
          const m = markersMap.get(inc.id);
          if (m) {
            const d = Math.hypot(x - m.pos.x, z - m.pos.z);
            if (d < 1.3) {
              if (inc.damageClass === 'D40') {
                elev = -0.045 * (1 - d / 1.3);
                cr = 0.95; cg = 0.15; cb = 0.25; // Pothole cavity (red)
              } else {
                elev = 0.02 * Math.sin(d * 14);
                cr = 0.95; cg = 0.72; cb = 0.12; // Cracking roughness (amber)
              }
            }
          }
        }
        lidarPos[lpIdx * 3] = x;
        lidarPos[lpIdx * 3 + 1] = elev;
        lidarPos[lpIdx * 3 + 2] = z;
        lidarColors[lpIdx * 3] = cr;
        lidarColors[lpIdx * 3 + 1] = cg;
        lidarColors[lpIdx * 3 + 2] = cb;
        lpIdx++;
      }
    }
    const lidarPtsGeo = track(new THREE.BufferGeometry());
    lidarPtsGeo.setAttribute('position', new THREE.BufferAttribute(lidarPos.subarray(0, lpIdx * 3), 3));
    lidarPtsGeo.setAttribute('color', new THREE.BufferAttribute(lidarColors.subarray(0, lpIdx * 3), 3));
    const lidarPtsMat = track(
      new THREE.PointsMaterial({ size: 0.08, vertexColors: true, transparent: true, opacity: 0.85 })
    );
    const lidarMesh = new THREE.Points(lidarPtsGeo, lidarPtsMat);
    lidarMesh.position.y = 0.03;
    lidarMesh.visible = false;
    surfaceGroup.add(lidarMesh);

    // 360-degree Sweeping LiDAR Laser Curtain on Inspection Van
    const lidarCurtainGeo = track(new THREE.CylinderGeometry(8.2, 9.6, 2.4, 32, 1, true));
    const lidarCurtainMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const lidarCurtain = new THREE.Mesh(lidarCurtainGeo, lidarCurtainMat);
    lidarCurtain.position.set(0, 1.4, 0);
    lidarCurtain.visible = false;
    vehicle.group.add(lidarCurtain);

    // Pre-warm shaders when hardware WebGL is active
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer click raycasting on Layer 1
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      _raycaster.layers.set(1);
      _raycaster.setFromCamera(_rayMouse, camera);
      const hits = _raycaster.intersectObjects(clickableProxies, false);
      if (hits.length > 0) {
        const hitData = hits[0].object.userData;
        if (hitData.type === 'vehicle') {
          setSelectedVehicle({
            id: hitData.id,
            name: hitData.name,
            role: hitData.role,
            speedKmh:
              hitData.speedKmh ??
              (hitData.id === 'survey_van' ? (controlStateRef.current.driving ? 13.8 : 0) : 0),
            status: hitData.status,
            sensors: hitData.sensors,
          });
          setSelectedDistress(null);
        } else if (hitData.incidentId) {
          const hitId = hitData.incidentId as string;
          const idx = incidentsSnapshot.findIndex((x) => x.id === hitId);
          if (idx >= 0) {
            setSelectedIdx(idx);
            setSelectedVehicle(null);
            setSelectedDistress(incidentsSnapshot[idx]);
            controlStateRef.current.selectedIncidentId = hitId;
            controlStateRef.current.cameraPreset = 'incident';
            controlStateRef.current.camTransitionActive = true;
            setCameraPreset('incident');
          }
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize listener
    const onResize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Frame-rate independent animation & software-WebGL pacing loop
    const timer = new THREE.Timer();
    let frameId = 0;
    let disposed = false;
    let currentExplode = 0;
    let appliedLightTheme: LightingPreset = 'dawn';

    // Autonomous Municipal Patrol Vehicle Physics & Kinematic State
    const laneOffset = 2.15;
    const lStraight = 48.0; // from z = -24 to z = +24
    const turnRadius = 2.15;
    const lTurn = Math.PI * turnRadius; // ~6.754m
    const totalTrackLen = 2 * lStraight + 2 * lTurn; // ~109.51m

    let vehicleDist = 0; // meters traveled along track circuit
    let currentSpeed = 4.2;
    let currentSteer = 0;
    let currentPitch = 0;
    let currentRoll = 0;

    // 4-Wheel Dynamic Road Distress Suspension (Heave, Pitch Tilt Up/Down, Roll Tilt Left/Right)
    let suspHeaveDisp = 0;
    let suspHeaveVel = 0;
    let suspPitchDisp = 0;
    let suspPitchVel = 0;
    let suspRollDisp = 0;
    let suspRollVel = 0;

    // Interactive Vehicle–Road Hazard Simulation Tracking
    let simSpeedMs = 50 / 3.6;
    let simTime = 0;
    let simImpactOccurred = false;
    let simTrafficConflict = false;
    let simLaneViolation = false;
    let simFinished = false;
    let telemetryTimer = 0;
    let accidentOccurred = false;
    let standingCar1Velocity = 0;
    let standingCar1YawRate = 0;
    let impactShake = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 4);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = requestAnimationFrame(cb);
        }
      };
      frameId = window.setTimeout(poll, 4);
    }

    function tick(timestamp = performance.now()) {
      if (disposed) return;
      timer.update(timestamp);
      const dt = Math.min(0.05, timer.getDelta());
      const st = controlStateRef.current;

      // 1. Lighting preset synchronization
      if (st.lightingPreset !== appliedLightTheme) {
        appliedLightTheme = st.lightingPreset;
        const t = LIGHTING_THEMES[appliedLightTheme];
        (scene.background as THREE.Color).setHex(t.skyHex);
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.setHex(t.skyHex);
          scene.fog.density = t.fogDensity;
        }
        keyLight.color.setHex(t.keyHex);
        keyLight.intensity = t.keyInt;
        hemiLight.color.setHex(t.hemiSky);
        hemiLight.groundColor.setHex(t.hemiGround);
        hemiLight.intensity = t.hemiInt;
        renderer.toneMappingExposure = t.exposure;
        vehicle.headlights.emissiveIntensity = t.headlightsInt;
        streetlights.forEach((s) => {
          s.bulbMat.emissiveIntensity = t.streetlampInt;
        });

        // Monsoon rain-slicked asphalt specular response
        if (appliedLightTheme === 'monsoon') {
          asphaltMat.roughness = 0.22;
          asphaltMat.metalness = 0.16;
        } else {
          asphaltMat.roughness = 0.88;
          asphaltMat.metalness = 0.04;
        }
      }

      // 2. Smoothly damp exploded civil engineering pavement layers
      const targetExplode = (st.explodePct / 100) * 1.4;
      currentExplode = THREE.MathUtils.damp(currentExplode, targetExplode, 7, dt);
      subgradeMesh.position.y = -0.7 - currentExplode * 0.8;
      baseMesh.position.y = -0.36 - currentExplode * 0.2;
      binderMesh.position.y = -0.17 + currentExplode * 0.45;
      surfaceGroup.position.y = currentExplode * 1.15;

      // 3. Autonomous vehicle kinematics (Patrol Circuit vs Vehicle Hazard Simulation)
      if (st.simMode) {
        // =========================================================================
        // VEHICLE–ROAD HAZARD DECISION SIMULATOR (AASHTO & ISO 21994 KINEMATICS)
        // =========================================================================
        const targetEntry = markersMap.get(st.selectedIncidentId) || Array.from(markersMap.values())[0];
        const targetHazardRecord = visibleIncidents.find((i) => i.id === st.selectedIncidentId) || visibleIncidents[0];
        const targetZ = targetEntry ? targetEntry.pos.z : 12.0;

        if (st.simResetRequested) {
          simSpeedMs = st.simSpeedKmh / 3.6;
          simTime = 0;
          simImpactOccurred = false;
          simTrafficConflict = false;
          simLaneViolation = false;
          simFinished = false;
          accidentOccurred = false;
          standingCar1Velocity = 0;
          standingCar1YawRate = 0;
          impactShake = 0;
          vehicle.group.position.set(-2.15, 0.0, targetZ - 28.0);
          vehicle.group.rotation.y = 0;
          vehicle.wheels[0].rotation.y = 0;
          vehicle.wheels[1].rotation.y = 0;
          vehicle.chassisGroup.position.set(0, 0, 0);
          vehicle.chassisGroup.rotation.set(0, 0, 0);

          standingCar1.group.position.set(-1.95, 0.0, targetZ - 6.5);
          standingCar1.group.rotation.set(0, 0, 0);
          standingCar2.group.position.set(-1.95, 0.0, targetZ + 1.5);
          standingCar2.group.rotation.set(0, 0, 0);
          safetyCone.group.position.set(-1.95, 0.0, targetZ - 10.5);
          crashEffects.reset();
          st.simResetRequested = false;
        }

        // Standing Hazard Vehicles Display & Hazard Lights Management
        standingCar1.group.visible = Boolean(st.standingCarsActive);
        standingCar2.group.visible = Boolean(st.standingCarsActive);
        safetyCone.group.visible = Boolean(st.standingCarsActive);
        if (st.standingCarsActive) {
          standingCar1.updateBlinkers(timer.getElapsed());
          standingCar2.updateBlinkers(timer.getElapsed());
        }

        // Surrounding traffic dynamics with active collision prevention
        if (st.simTraffic !== 'none') {
          oncomingVehicle.group.visible = true;
          followerVehicle.group.visible = true;

          // Check if lane ahead is obstructed by swerving or standing vehicles
          const oncomingSpeed = 11.5;
          let safeToAdvance = true;
          const checkEastObstacle = (mesh: THREE.Object3D) => {
            if (!mesh.visible) return false;
            const dx = Math.abs(mesh.position.x - oncomingVehicle.group.position.x);
            const dz = oncomingVehicle.group.position.z - mesh.position.z;
            return dx < 1.85 && dz > 0 && dz < 7.5;
          };
          if (
            checkEastObstacle(standingCar1.group) ||
            checkEastObstacle(standingCar2.group) ||
            checkEastObstacle(vehicle.group)
          ) {
            safeToAdvance = false;
          }

          if (safeToAdvance) {
            oncomingVehicle.group.position.z -= dt * oncomingSpeed;
            if (oncomingVehicle.group.position.z < -28) oncomingVehicle.group.position.z = 28;
            for (const w of oncomingVehicle.wheels) {
              w.rotation.x -= (dt * oncomingSpeed) / 0.32;
            }
            oncomingVehicle.tailLightsMat.emissiveIntensity = 0.45;
          } else {
            oncomingVehicle.tailLightsMat.emissiveIntensity = 1.8;
          }

          followerVehicle.group.position.z = vehicle.group.position.z - 15.0;
          const followerStep = simSpeedMs * dt;
          for (const w of followerVehicle.wheels) {
            w.rotation.x += followerStep / 0.32;
          }
        } else {
          oncomingVehicle.group.visible = false;
          followerVehicle.group.visible = false;
        }

        const distToHazard = Math.max(0, targetZ - vehicle.group.position.z);
        const stoppingCalc = computeStoppingDistance(st.simSpeedKmh, st.simReactionTime, st.simWeather);

        if (st.simRunning && !st.simPaused && !simFinished) {
          simTime += dt;
          const isReacting = simTime < st.simReactionTime;

          // Longitudinal control
          if (st.simStrategy === 'brake') {
            if (!isReacting) {
              const mu = WEATHER_FRICTION_COEFFICIENTS[st.simWeather].mu;
              const decel = mu * 9.80665 * 0.95;
              simSpeedMs = Math.max(0, simSpeedMs - decel * dt);
              vehicle.tailLightsMat.emissiveIntensity = 2.8;
              currentPitch = -0.024;

              // Paint realistic asphalt skid marks under emergency tire lockup
              if (simSpeedMs > 1.2) {
                const leftTire = new THREE.Vector3(
                  vehicle.group.position.x - 0.72,
                  0.015,
                  vehicle.group.position.z - 1.25
                );
                const rightTire = new THREE.Vector3(
                  vehicle.group.position.x + 0.72,
                  0.015,
                  vehicle.group.position.z - 1.25
                );
                crashEffects.addSkidSegment(leftTire, rightTire);
              }
            } else {
              simSpeedMs = st.simSpeedKmh / 3.6;
              vehicle.tailLightsMat.emissiveIntensity = 0.55;
            }
          } else if (st.simStrategy === 'swerve_left' || st.simStrategy === 'swerve_right') {
            if (!isReacting) {
              simSpeedMs = Math.max(0, simSpeedMs - 0.15 * 9.80665 * dt);
            } else {
              simSpeedMs = st.simSpeedKmh / 3.6;
            }
          } else {
            // Continue mode
            simSpeedMs = st.simSpeedKmh / 3.6;
          }

          // Lateral swerve control (Bicycle kinematic model with quintic polynomial)
          if ((st.simStrategy === 'swerve_left' || st.simStrategy === 'swerve_right') && !isReacting) {
            const swerveSign = st.simStrategy === 'swerve_right' ? 1 : -1;
            const targetShift = swerveSign * 1.65;
            const tau = Math.min(1.0, (simTime - st.simReactionTime) / 1.4);
            const quintic = 10 * Math.pow(tau, 3) - 15 * Math.pow(tau, 4) + 6 * Math.pow(tau, 5);
            const targetX = -2.15 + targetShift * quintic;
            const dX = targetX - vehicle.group.position.x;
            const steerAngle = Math.max(-0.52, Math.min(0.52, Math.atan2(dX * 2.5, Math.max(1.0, simSpeedMs))));
            vehicle.wheels[0].rotation.y = steerAngle;
            vehicle.wheels[1].rotation.y = steerAngle;
            vehicle.group.position.x += dX * Math.min(1.0, dt * 7.5);
            const latAccelG = (simSpeedMs * simSpeedMs * Math.abs(Math.tan(steerAngle)) / 2.64) / 9.80665;
            currentRoll = -swerveSign * Math.min(0.065, latAccelG * 0.08);
            vehicle.chassisGroup.rotation.z = currentRoll;
          } else {
            vehicle.wheels[0].rotation.y = 0;
            vehicle.wheels[1].rotation.y = 0;
            vehicle.chassisGroup.rotation.z = 0;
          }

          // Advance vehicle forward
          const step = simSpeedMs * dt;
          vehicle.group.position.z += step;
          for (const w of vehicle.wheels) {
            w.rotation.x += step / 0.36;
          }

          // -------------------------------------------------------------------------
          // HIGH-SPEED STANDING CARS ACCIDENT COLLISION SIMULATION
          // -------------------------------------------------------------------------
          if (st.standingCarsActive && !accidentOccurred) {
            const vehFrontZ = vehicle.group.position.z + 2.05;
            const carRearZ = standingCar1.group.position.z - 2.0;
            const dX = Math.abs(vehicle.group.position.x - standingCar1.group.position.x);

            if (vehFrontZ >= carRearZ && dX < 1.65 && vehicle.group.position.z < standingCar1.group.position.z + 1.2) {
              accidentOccurred = true;
              const impactSpeed = simSpeedMs * 3.6;
              const decelG = (impactSpeed * impactSpeed) / (2 * 9.80665 * 1.5 * 9.80665);
              const keKj = (0.5 * 1650 * Math.pow(simSpeedMs, 2)) / 1000;

              // Photorealistic crash sparks & radiator vapor emission
              crashEffects.triggerImpact(
                new THREE.Vector3(vehicle.group.position.x, 0.65, vehFrontZ),
                impactSpeed
              );

              // Cinematic crash impact camera shake
              impactShake = Math.min(1.6, Math.max(0.5, impactSpeed / 40.0));

              // Impulse momentum transfer to standing car 1 (knocked forward + angular spin)
              standingCar1Velocity = simSpeedMs * 0.62;
              standingCar1YawRate = (Math.random() > 0.5 ? 1 : -1) * 2.8;

              // High-speed moving vehicle violent halt, rebound, nose dive & fishtail
              simSpeedMs = 0;
              vehicle.group.position.z -= 0.35;
              vehicle.chassisGroup.rotation.x = -0.16; // heavy nose dive
              vehicle.chassisGroup.rotation.z = 0.12;  // roll tilt
              vehicle.group.rotation.y = -0.38;       // fishtail spin

              if (st.onAccidentEvent) {
                st.onAccidentEvent({
                  impactSpeedKmh: Number(impactSpeed.toFixed(1)),
                  decelerationG: Number(decelG.toFixed(1)),
                  kineticEnergyKj: Number(keKj.toFixed(1)),
                  collisionTarget: 'Stationary Traffic (Standing Vehicle #1 - Blue Sedan)',
                  damageSeverity:
                    impactSpeed > 75
                      ? 'Catastrophic Front-End Crumple, Axle Shear & Radiator Rupture'
                      : impactSpeed > 45
                      ? 'Severe Bumper Intrusion & Steering Linkage Damage'
                      : 'Moderate Frontal Impact & Bodywork Distortion',
                });
              }
            }
          }

          // Boundary & Traffic Conflict checks
          if (vehicle.group.position.x < -3.6 || vehicle.group.position.x > -0.6) {
            simLaneViolation = true;
          }
          if (
            st.simTraffic !== 'none' &&
            vehicle.group.position.x > -0.3 &&
            Math.abs(vehicle.group.position.z - oncomingVehicle.group.position.z) < 4.8
          ) {
            simTrafficConflict = true;
          }

          // Defect impact check
          const dx = vehicle.group.position.x - (targetEntry ? targetEntry.pos.x : -2.15);
          const dz = vehicle.group.position.z - targetZ;
          if (Math.hypot(dx, dz) < 1.35 && Math.abs(dz) < 1.0) {
            if (!simImpactOccurred) {
              simImpactOccurred = true;
              suspPitchDisp = 0.06;
              suspHeaveDisp = -0.07;
            }
          }

          // Suspension bump response over the pothole
          if (simImpactOccurred && Math.abs(dz) < 2.5) {
            const time = timer.getElapsed();
            vehicle.chassisGroup.position.y = -0.035 * Math.sin(time * 30);
            vehicle.chassisGroup.rotation.x = 0.045 * Math.cos(time * 26);
          } else {
            vehicle.chassisGroup.position.y = suspHeaveDisp;
            vehicle.chassisGroup.rotation.x = currentPitch + suspPitchDisp;
          }

          // Resolution / completion check
          if ((simSpeedMs < 0.05 && !isReacting) || vehicle.group.position.z > targetZ + 6.0) {
            simFinished = true;
            if (st.onSimulationComplete && targetHazardRecord) {
              const fullOutcome = simulateHazardEncounter({
                initialSpeedKmh: st.simSpeedKmh,
                driverReactionTimeSec: st.simReactionTime,
                weather: st.simWeather,
                strategy: st.simStrategy,
                targetHazard: targetHazardRecord,
                initialDistanceM: 28.0,
                trafficDensity: st.simTraffic,
              });
              st.onSimulationComplete(fullOutcome);
            }
          }
        }

        // Standing car 1 dynamic momentum decay
        if (standingCar1Velocity > 0.05) {
          standingCar1.group.position.z += standingCar1Velocity * dt;
          standingCar1.group.rotation.y += standingCar1YawRate * dt;
          standingCar1Velocity = Math.max(0, standingCar1Velocity - 9.80665 * 0.65 * dt);
          standingCar1YawRate *= 0.94;
        }

        // Crash particles integration (sparks & radiator steam)
        crashEffects.update(dt);

        // Real-time telemetry broadcast (throttled every ~80ms)
        telemetryTimer += dt;
        if (telemetryTimer > 0.08) {
          telemetryTimer = 0;
          if (st.onTelemetryUpdate) {
            let status: 'safe' | 'warning' | 'critical' | 'collision' = 'safe';
            if (accidentOccurred || simImpactOccurred || simTrafficConflict) status = 'collision';
            else if (distToHazard < 6.0 || simLaneViolation) status = 'critical';
            else if (distToHazard < 20.0) status = 'warning';

            const phase = !st.simRunning
              ? 'Standby'
              : simTime < st.simReactionTime
              ? 'Perception-Reaction Delay'
              : simFinished
              ? 'Simulation Complete'
              : 'Executing Avoidance Maneuver';

            st.onTelemetryUpdate({
              speedKmh: Number((simSpeedMs * 3.6).toFixed(1)),
              distToHazard: Number(distToHazard.toFixed(1)),
              lateralG: Number((vehicle.chassisGroup.rotation.z * 12.0).toFixed(2)),
              steerDeg: Number((vehicle.wheels[0].rotation.y * (180 / Math.PI)).toFixed(1)),
              stoppingDist: Number(stoppingCalc.totalStoppingDistanceM.toFixed(1)),
              reactionDist: Number(stoppingCalc.reactionDistanceM.toFixed(1)),
              brakingDist: Number(stoppingCalc.brakingDistanceM.toFixed(1)),
              phase,
              status,
            });
          }
        }
      } else if (st.driving) {
        // Continuous, smooth closed patrol circuit across both road lanes
        // Segment 1: West lane heading North +Z (0 <= s < 48)
        // Segment 2: Smooth North U-turn from West to East lane (48 <= s < 48 + lTurn)
        // Segment 3: East lane heading South -Z (48 + lTurn <= s < 96 + lTurn)
        // Segment 4: Smooth South U-turn from East to West lane (96 + lTurn <= s < totalTrackLen)
        let tx = -laneOffset;
        let tz = -24 + vehicleDist;
        let targetHeading = 0;
        let targetSteer = 0;
        let isTurning = false;

        const s2Start = lStraight;
        const s3Start = lStraight + lTurn;
        const s4Start = 2 * lStraight + lTurn;

        if (vehicleDist < s2Start) {
          // Segment 1: West lane driving straight +Z
          tx = -laneOffset;
          tz = -24 + vehicleDist;
          targetHeading = 0;
          targetSteer = 0;
          isTurning = false;
        } else if (vehicleDist < s3Start) {
          // Segment 2: Smooth North U-turn
          const u = (vehicleDist - s2Start) / turnRadius; // 0 to PI
          tx = -laneOffset * Math.cos(u);
          tz = 24 + laneOffset * Math.sin(u);
          targetHeading = u;
          targetSteer = -0.38; // front wheels steer right into curve
          isTurning = true;
        } else if (vehicleDist < s4Start) {
          // Segment 3: East lane driving straight -Z
          const s3 = vehicleDist - s3Start;
          tx = laneOffset;
          tz = 24 - s3;
          targetHeading = Math.PI;
          targetSteer = 0;
          isTurning = false;
        } else {
          // Segment 4: Smooth South U-turn
          const u = (vehicleDist - s4Start) / turnRadius; // 0 to PI
          tx = laneOffset * Math.cos(u);
          tz = -24 - laneOffset * Math.sin(u);
          targetHeading = Math.PI + u;
          targetSteer = -0.38; // front wheels steer right into curve
          isTurning = true;
        }

        // Active sensor detection: look ahead for road defects in current lane
        let hazardAhead = false;
        let closestDistToDefect = 999;
        markersMap.forEach((entry) => {
          const dx = tx - entry.pos.x;
          const dz = tz - entry.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist < closestDistToDefect) closestDistToDefect = dist;

          // Check if defect is 1m to 6.5m ahead along vehicle heading vector
          const forwardDist =
            targetHeading < Math.PI * 0.5 || targetHeading > Math.PI * 1.5
              ? entry.pos.z - tz
              : tz - entry.pos.z;
          if (Math.abs(dx) < 1.4 && forwardDist > 0.8 && forwardDist < 6.5) {
            hazardAhead = true;
          }
        });

        // Adaptive inspection speed: slows down to scan potholes or navigate U-turns
        const targetSpeed = hazardAhead ? 2.2 : isTurning ? 2.8 : 4.8;
        currentSpeed = THREE.MathUtils.damp(currentSpeed, targetSpeed, 3.2, dt);
        const step = currentSpeed * dt;
        vehicleDist = (vehicleDist + step) % totalTrackLen;

        // Position & smooth heading yaw
        vehicle.group.position.x = tx;
        vehicle.group.position.z = tz;
        vehicle.group.rotation.y = targetHeading;

        // Front-wheel steering geometry with smooth dampening
        currentSteer = THREE.MathUtils.damp(currentSteer, targetSteer, 5.0, dt);
        if (vehicle.wheels.length >= 2) {
          vehicle.wheels[0].rotation.y = currentSteer;
          vehicle.wheels[1].rotation.y = currentSteer;
        }

        // Wheel rolling proportional to actual ground velocity
        const wheelRoll = step / 0.36;
        for (const w of vehicle.wheels) {
          w.rotation.x += wheelRoll;
        }

        // 4-Wheel Independent Road Distress Contact Simulation (Potholes D40 & Cracks D00/D10/D20)
        // Local wheel coordinates: FL:[-0.86, 1.32], FR:[0.86, 1.32], RL:[-0.86, -1.32], RR:[0.86, -1.32]
        const sinH = Math.sin(targetHeading);
        const cosH = Math.cos(targetHeading);
        const wheelOffsets: Array<[number, number]> = [
          [-0.86, 1.32],
          [0.86, 1.32],
          [-0.86, -1.32],
          [0.86, -1.32],
        ];

        const wheelDepressions = [0, 0, 0, 0];
        for (let wi = 0; wi < 4; wi++) {
          const [lx, lz] = wheelOffsets[wi];
          // World contact coordinate of tire on asphalt
          const wx = tx + lx * cosH + lz * sinH;
          const wz = tz - lx * sinH + lz * cosH;

          markersMap.forEach((entry) => {
            const dx = wx - entry.pos.x;
            const dz = wz - entry.pos.z;
            const dist = Math.hypot(dx, dz);
            const isPothole = entry.damageClass === 'D40';
            const sev = entry.severity || 3;

            // Physical distress influence bowl
            const rImpact = (isPothole ? 0.72 : 0.58) + sev * 0.12;
            if (dist < rImpact) {
              const penetration = 1 - dist / rImpact; // 0 to 1
              // Max vertical drop into cavity/crack: 6cm to 15cm
              const maxDepth = isPothole ? 0.05 + sev * 0.022 : 0.035 + sev * 0.015;
              const depth = maxDepth * Math.sin(penetration * Math.PI);
              if (depth > wheelDepressions[wi]) {
                wheelDepressions[wi] = depth;
              }
            }
          });
        }

        const [hFL, hFR, hRL, hRR] = wheelDepressions;

        // Kinematic Geometric Deflections:
        // 1. Target Heave: vertical depression of all 4 tires into holes/cracks
        const targetHeave = -((hFL + hFR + hRL + hRR) / 4.0);

        // 2. Target Pitch (Tilt Up and Down along vehicle longitudinal axis):
        // Front drops into hole -> nose dips DOWN (positive road pitch)
        // Rear drops into hole -> rear dips DOWN, nose tilts UP (negative road pitch)
        const frontAvg = (hFL + hFR) / 2.0;
        const rearAvg = (hRL + hRR) / 2.0;
        const targetRoadPitch = ((frontAvg - rearAvg) / 2.64) * 2.1; // amplified for vivid automotive feel

        // 3. Target Roll (Tilt Left and Right along lateral axis):
        // Left wheels drop -> chassis tilts/rocks to the left
        // Right wheels drop -> chassis tilts/rocks to the right
        const leftAvg = (hFL + hRL) / 2.0;
        const rightAvg = (hFR + hRR) / 2.0;
        const targetRoadRoll = ((leftAvg - rightAvg) / 1.72) * 1.8;

        // Dynamic Spring-Damper Shock Physics Simulation (resonance ~16 rad/s, damping ~0.65)
        const springK = 210.0;
        const damperC = 17.5;

        // Heave spring
        const heaveForce = (targetHeave - suspHeaveDisp) * springK - suspHeaveVel * damperC;
        suspHeaveVel += heaveForce * dt;
        suspHeaveDisp += suspHeaveVel * dt;

        // Pitch spring (Articulates sharp tilt up and down with damped oscillation)
        const pitchForce =
          (targetRoadPitch - suspPitchDisp) * (springK * 1.3) - suspPitchVel * (damperC * 1.15);
        suspPitchVel += pitchForce * dt;
        suspPitchDisp += suspPitchVel * dt;

        // Roll spring (Articulates sideways rocking over one-sided bumps)
        const rollForce = (targetRoadRoll - suspRollDisp) * springK - suspRollVel * damperC;
        suspRollVel += rollForce * dt;
        suspRollDisp += suspRollVel * dt;

        // Apply dynamic chassis height (heave + subtle engine road texture vibration)
        const time = timer.getElapsed();
        const roadVibe = Math.sin(time * 26) * 0.001;
        vehicle.chassisGroup.position.y = suspHeaveDisp + roadVibe;

        // Apply dynamic longitudinal pitch (road bump tilt up/down + acceleration dive)
        const accelBrakePitch =
          currentSpeed < targetSpeed - 0.2
            ? 0.012
            : currentSpeed > targetSpeed + 0.3
            ? -0.016
            : 0;
        currentPitch = THREE.MathUtils.damp(currentPitch, accelBrakePitch, 4.0, dt);
        vehicle.chassisGroup.rotation.x = currentPitch + suspPitchDisp;

        // Apply dynamic lateral roll (road bump roll + centrifugal turn roll)
        const turnRoll = isTurning ? -0.038 : 0;
        currentRoll = THREE.MathUtils.damp(currentRoll, turnRoll, 3.8, dt);
        vehicle.chassisGroup.rotation.z = currentRoll + suspRollDisp;

        // Articulate individual wheel strut vertical travel into the pothole/crack
        for (let wi = 0; wi < 4; wi++) {
          const defaultY = 0.36;
          const drop = wheelDepressions[wi] * 0.7;
          vehicle.wheels[wi].position.y = defaultY - drop;
        }

        // Amber rooftop municipal safety lightbar strobe
        const strobe = Math.sin(time * 16) > 0.25 || Math.sin(time * 16 + 1.2) > 0.5;
        vehicle.beaconMat.emissiveIntensity = strobe ? 2.6 : 0.25;

        // Brake lights: bright when decelerating for a pothole or turn
        vehicle.tailLightsMat.emissiveIntensity =
          currentSpeed > targetSpeed + 0.25 ? 2.4 : 0.55;

        // LiDAR scanner: spins faster and laser fan intensifies when actively inspecting a defect
        vehicle.lidarHead.rotation.y += dt * (hazardAhead ? 11.2 : 5.8);
        vehicle.laserMat.opacity = hazardAhead ? 0.38 : 0.16;
      }

      if (!st.simMode) {
        // Digital Twin ambient traffic & stationary vehicles
        standingCar1.group.visible = Boolean(st.standingCarsActive);
        standingCar2.group.visible = Boolean(st.standingCarsActive);
        safetyCone.group.visible = Boolean(st.standingCarsActive);
        if (st.standingCarsActive) {
          standingCar1.updateBlinkers(timer.getElapsed());
          standingCar2.updateBlinkers(timer.getElapsed());
        }
        // Realistic oncoming traffic cruising in East lane with forward collision prevention
        oncomingVehicle.group.visible = true;
        const oncomingSpeed = 7.5;
        let safeToCruise = true;
        const checkEastObstacle = (mesh: THREE.Object3D) => {
          if (!mesh.visible) return false;
          const dx = Math.abs(mesh.position.x - oncomingVehicle.group.position.x);
          const dz = oncomingVehicle.group.position.z - mesh.position.z;
          return dx < 1.85 && dz > 0 && dz < 7.5;
        };
        if (
          checkEastObstacle(standingCar1.group) ||
          checkEastObstacle(standingCar2.group) ||
          checkEastObstacle(vehicle.group)
        ) {
          safeToCruise = false;
        }

        if (safeToCruise) {
          oncomingVehicle.group.position.z -= dt * oncomingSpeed;
          if (oncomingVehicle.group.position.z < -28) oncomingVehicle.group.position.z = 28;
          for (const w of oncomingVehicle.wheels) {
            w.rotation.x -= (dt * oncomingSpeed) / 0.32;
          }
          oncomingVehicle.tailLightsMat.emissiveIntensity = 0.45;
        } else {
          oncomingVehicle.tailLightsMat.emissiveIntensity = 1.8;
        }
      }

      vehicle.lidarFan.visible = Boolean(
        st.lidarMode || st.cameraPreset === 'vehicle' || st.cameraPreset === 'dashcam'
      );
      lidarMesh.visible = Boolean(st.lidarMode);
      if (st.lidarMode) {
        lidarCurtain.visible = true;
        lidarCurtain.rotation.y += dt * 3.6;
        const pulse = 1.0 + Math.sin(timer.getElapsed() * 5.0) * 0.08;
        lidarCurtain.scale.set(pulse, 1.0, pulse);
      } else {
        lidarCurtain.visible = false;
      }

      // 4. Highlight ring feedback, 3D measurement calipers, and overlay badges visibility
      markersMap.forEach((entry, id) => {
        const isSel = id === st.selectedIncidentId;
        if (entry.handle.overlayBadge) {
          entry.handle.overlayBadge.visible = Boolean(st.showOverlays);
        }
        entry.handle.beaconRingMat.emissiveIntensity = isSel ? 1.6 : 0.35;
        if (entry.handle.dimensionCallout) {
          entry.handle.dimensionCallout.visible = isSel;
        }
        if (entry.handle.waterPuddle) {
          entry.handle.waterPuddle.visible = (st.lightingPreset === 'monsoon' || isSel);
        }
      });

      // 5. Damped scripted camera presets (never fights manual OrbitControls)
      if (st.camTransitionActive || st.cameraPreset === 'vehicle' || st.cameraPreset === 'dashcam') {
        const vPos = vehicle.group.position;
        const vRotY = vehicle.group.rotation.y;
        const sinY = Math.sin(vRotY);
        const cosY = Math.cos(vRotY);

        if (st.cameraPreset === 'overview') {
          _camGoalPos.set(16, 11, 20);
          _camGoalTarget.set(0, 0.8 + surfaceGroup.position.y * 0.5, 0);
        } else if (st.cameraPreset === 'street') {
          _camGoalPos.set(0, 1.65 + surfaceGroup.position.y, -26);
          _camGoalTarget.set(0, 1.35 + surfaceGroup.position.y, 18);
        } else if (st.cameraPreset === 'elevated') {
          _camGoalPos.set(14, 12 + surfaceGroup.position.y, 6);
          _camGoalTarget.set(0, 0.2 + surfaceGroup.position.y, 0);
        } else if (st.cameraPreset === 'drone') {
          _camGoalPos.set(0.2, 28 + surfaceGroup.position.y, 0.5);
          _camGoalTarget.set(0, 0.0 + surfaceGroup.position.y, 0);
        } else if (st.cameraPreset === 'cutaway') {
          _camGoalPos.set(13.5, 3.6, 7.5);
          _camGoalTarget.set(0, 0.25 + surfaceGroup.position.y * 0.35, 0);
        } else if (st.cameraPreset === 'dashcam') {
          // Inside driver cab looking forward through windshield with dynamic road bump tilt
          _camGoalPos.set(
            vPos.x + 0.45 * sinY,
            vPos.y + 1.38 + surfaceGroup.position.y + suspHeaveDisp * 0.75,
            vPos.z + 0.45 * cosY
          );
          _camGoalTarget.set(
            vPos.x + 18.0 * sinY,
            vPos.y + 1.15 + surfaceGroup.position.y + suspHeaveDisp * 0.35 - suspPitchDisp * 5.0,
            vPos.z + 18.0 * cosY
          );
        } else if (st.cameraPreset === 'vehicle') {
          // Third-person chase cam tracking behind and above the vehicle with suspension heave tracking
          _camGoalPos.set(
            vPos.x - 7.2 * sinY,
            vPos.y + 3.2 + surfaceGroup.position.y + suspHeaveDisp * 0.4,
            vPos.z - 7.2 * cosY
          );
          _camGoalTarget.set(
            vPos.x + 3.5 * sinY,
            vPos.y + 1.2 + surfaceGroup.position.y + suspHeaveDisp * 0.8,
            vPos.z + 3.5 * cosY
          );
        } else if (st.cameraPreset === 'incident') {
          const hit = markersMap.get(st.selectedIncidentId);
          if (hit) {
            _camGoalPos.set(
              hit.pos.x + 1.8,
              1.35 + surfaceGroup.position.y,
              hit.pos.z + 1.9
            );
            _camGoalTarget.set(hit.pos.x, 0.08 + surfaceGroup.position.y, hit.pos.z);
          }
        }

        const alpha = 1 - Math.exp(-6.0 * dt);
        camera.position.lerp(_camGoalPos, alpha);
        controls.target.lerp(_camGoalTarget, alpha);

        // Impact collision impulse camera shake
        if (impactShake > 0.01) {
          camera.position.x += (Math.random() - 0.5) * impactShake * 0.45;
          camera.position.y += (Math.random() - 0.5) * impactShake * 0.35;
          impactShake *= Math.exp(-dt * 5.5);
        }

        if (
          st.cameraPreset !== 'vehicle' &&
          st.cameraPreset !== 'dashcam' &&
          camera.position.distanceTo(_camGoalPos) < 0.08
        ) {
          st.camTransitionActive = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      vehicle.dispose();
      standingCar1.dispose();
      standingCar2.dispose();
      safetyCone.dispose();
      crashEffects.dispose();
      oncomingVehicle.dispose();
      followerVehicle.dispose();
      streetlights.forEach((s) => s.dispose());
      markersMap.forEach((m) => m.handle.dispose());
      textures.dispose();
      extraDisposables.forEach((d) => d.dispose());
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [visibleIncidents]);

  return (
    <div className="fixed inset-0 z-[45] bg-[#0f172a] overflow-hidden select-none">
      {/* Isolated WebGL Mount Container */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {/* Top-Left Scene Identity & Navigation Bar */}
      <div
        className="fixed top-4 left-4 z-10 flex flex-wrap items-center gap-3 px-4 py-2.5 rounded-none border border-slate-700 bg-slate-900 text-slate-100 shadow-none"
      >
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-amber-400 transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to StreetSentry
        </button>
        {onSwitchToSrmCampus && (
          <>
            <span className="h-4 w-px bg-slate-700" aria-hidden="true" />
            <button
              type="button"
              onClick={onSwitchToSrmCampus}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-blue-700 text-white hover:bg-blue-600 transition-colors whitespace-nowrap"
            >
              SRM KTR Campus Twin
            </button>
          </>
        )}
        <span className="h-4 w-px bg-slate-700" aria-hidden="true" />
        
        {/* Digital Twin vs Hazard Simulator Mode Switcher */}
        <div className="flex items-center gap-1 rounded-none bg-slate-950 p-0.5 border border-slate-700">
          <button
            type="button"
            onClick={() => {
              setSimMode(false);
              setDriving(true);
              triggerPreset('overview');
            }}
            className={`px-2.5 py-1 rounded-none text-xs font-semibold transition-colors ${
              !simMode ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500' : 'text-slate-300 hover:text-white'
            }`}
          >
            Digital Twin
          </button>
          <button
            type="button"
            onClick={() => {
              setSimMode(true);
              setDriving(false);
              triggerPreset('vehicle');
            }}
            className={`px-2.5 py-1 rounded-none text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              simMode && simSpeedKmh < 100 ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500' : 'text-amber-400 hover:text-amber-300'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Hazard Simulator
          </button>
          <button
            type="button"
            onClick={() => handleLaunchCrashScenario(105, 'brake')}
            className={`px-2.5 py-1 rounded-none text-xs font-semibold flex items-center gap-1.5 transition-colors border ${
              simMode && simSpeedKmh >= 100
                ? 'bg-rose-700 text-white font-bold border-rose-500 shadow-none'
                : 'bg-rose-950/70 text-rose-300 hover:bg-rose-900 border-rose-800'
            }`}
            title="Launch high-speed vehicle into 2 standing cars (accident crash simulation)"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
            💥 High-Speed Crash
          </button>
        </div>

        <div className="text-xs flex items-center gap-2">
          <span className="font-semibold text-slate-100 font-mono">
            MG Road Corridor &middot; 64m Arterial
          </span>
          <span className="text-slate-400 font-mono tabular-nums hidden sm:inline">
            ({visibleIncidents.length} Mapped Defects &middot; 2.0% Camber)
          </span>
        </div>
      </div>

      {/* Road Hazard Warning Alert Card (Section 3) */}
      {simMode && activeIncident && simTelemetry.distToHazard < 32 && !accidentData && (
        <div className="fixed top-18 left-1/2 -translate-x-1/2 z-20 w-[min(720px,94vw)] p-3.5 rounded-none border border-amber-500 bg-slate-950 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-none bg-amber-500/20 text-amber-400 border border-amber-500/40">
              <AlertTriangle className="w-5 h-5 animate-pulse" />
            </div>
            <div className="space-y-0.5">
              <div className="font-bold text-amber-300 tracking-wide flex items-center gap-2">
                <span>ROAD HAZARD DETECTED:</span>
                <span className="font-mono text-white bg-slate-800 px-1.5 py-0.2 rounded-none border border-slate-700">
                  {activeIncident.damageClass === 'D40'
                    ? 'Pothole'
                    : activeIncident.damageClass === 'D20'
                    ? 'Alligator Fatigue Cracking'
                    : activeIncident.damageClass === 'D00'
                    ? 'Longitudinal Crack'
                    : activeIncident.damageClass === 'D10'
                    ? 'Transverse Crack'
                    : 'Pavement Distress'}
                </span>
                <span className="px-1.5 py-0.2 rounded-none text-[10px] font-mono bg-rose-950 text-rose-300 border border-rose-800 font-bold">
                  Severity {activeIncident.severity}/5
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                Distance: <span className="font-mono font-bold text-white">{simTelemetry.distToHazard.toFixed(1)}m</span> &middot; Recommended action: <span className="text-amber-300 font-medium">Reduce speed and assess safe avoidance</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="px-2.5 py-1 rounded-none bg-slate-900 border border-slate-700 text-slate-300">
              Stop Req: <strong className="text-emerald-400">{simTelemetry.stoppingDist.toFixed(1)}m</strong>
            </span>
          </div>
        </div>
      )}

      {/* Critical High-Speed Collision & Accident Report HUD */}
      {accidentData && (
        <div className="fixed top-18 left-1/2 -translate-x-1/2 z-30 w-[min(780px,96vw)] p-4 rounded-none border-2 border-rose-600 bg-slate-950 text-slate-100 shadow-none">
          <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-rose-950 border border-rose-600 text-rose-400 rounded-none shrink-0">
                <AlertTriangle className="w-6 h-6 animate-pulse" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-xs uppercase px-2 py-0.5 bg-rose-600 text-white">
                    CRITICAL ACCIDENT OCCURRED
                  </span>
                  <span className="font-mono text-xs text-rose-300 font-bold">
                    {accidentData.collisionTarget}
                  </span>
                </div>
                <div className="text-xs text-slate-300 font-mono">
                  {accidentData.damageSeverity}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-[11px] font-mono text-slate-300 border-t border-slate-800">
                  <div>
                    <span className="text-slate-400 block text-[10px]">IMPACT SPEED</span>
                    <span className="font-bold text-rose-400 text-sm">{accidentData.impactSpeedKmh} km/h</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">PEAK DECELERATION</span>
                    <span className="font-bold text-amber-400 text-sm">{accidentData.decelerationG} g</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">KINETIC ENERGY</span>
                    <span className="font-bold text-slate-100 text-sm">{accidentData.kineticEnergyKj} kJ</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">AIRBAG STATUS</span>
                    <span className="font-bold text-rose-300 text-sm">Deployed (Stage 2)</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleLaunchCrashScenario(simSpeedKmh, simStrategy)}
                className="px-3 py-1.5 bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold rounded-none border border-rose-500 transition-colors whitespace-nowrap"
              >
                Replay Crash
              </button>
              <button
                type="button"
                onClick={handleResetSimulation}
                className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-none border border-slate-700 transition-colors whitespace-nowrap"
              >
                Reset Vehicle
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top-Right Real-Time Engineering Telemetry & Incident Inspection HUD (Section 8) */}
      <div
        className="fixed top-4 right-4 z-10 hidden md:flex flex-col gap-2 p-3.5 rounded-none border border-slate-700 bg-slate-900 max-w-sm text-xs font-sans text-slate-200 shadow-none"
      >
        <div className="flex items-center justify-between border-b border-slate-700/80 pb-2">
          <div className="flex items-center gap-1.5 font-bold text-slate-100 font-mono">
            <Radio className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            <span>{simMode ? 'Hazard Simulation Telemetry' : 'Digital Twin Telemetry & Inspection'}</span>
            {wsLive && (
              <span className="text-[9px] font-mono text-emerald-400 bg-emerald-950/80 border border-emerald-600 px-1 py-0.2 tracking-wider ml-1">
                LIVE WS
              </span>
            )}
          </div>
          {simMode ? (
            <span
              className={`px-2 py-0.5 rounded-none text-[10px] font-mono font-bold uppercase tracking-wider ${
                simStatus === 'collision'
                  ? 'bg-rose-950 text-rose-300 border border-rose-700 animate-pulse'
                  : simStatus === 'critical'
                  ? 'bg-rose-950/80 text-rose-300 border border-rose-800'
                  : simStatus === 'warning'
                  ? 'bg-amber-950 text-amber-300 border border-amber-800'
                  : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
              }`}
            >
              {simStatus}
            </span>
          ) : (
            <span
              className={`px-2 py-0.5 rounded-none text-[10px] font-mono font-bold ${
                lidarMode
                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-700'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              {lidarMode ? 'LiDAR POINT CLOUD' : 'PBR PHOTOREALISTIC'}
            </span>
          )}
        </div>

        {simMode ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="p-2 rounded-none bg-slate-950 border border-slate-800">
                <span className="text-slate-400 block text-[10px]">CURRENT SPEED</span>
                <span className="text-base font-bold text-white">
                  {simTelemetry.speedKmh.toFixed(1)} <span className="text-[10px] font-normal text-slate-400">km/h</span>
                </span>
                <div className="text-[10px] text-slate-500 font-mono">{(simTelemetry.speedKmh / 3.6).toFixed(1)} m/s</div>
              </div>
              <div className="p-2 rounded-none bg-slate-950 border border-slate-800">
                <span className="text-slate-400 block text-[10px]">DIST TO HAZARD</span>
                <span className={`text-base font-bold ${simTelemetry.distToHazard < 6 ? 'text-rose-400' : simTelemetry.distToHazard < 18 ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {simTelemetry.distToHazard.toFixed(1)} <span className="text-[10px] font-normal text-slate-400">m</span>
                </span>
                <div className="text-[10px] text-slate-500 font-mono truncate">Phase: {simTelemetry.phase}</div>
              </div>
            </div>

            <div className="p-2 rounded-none bg-slate-950 border border-slate-800 text-[11px] font-mono space-y-1">
              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-400 text-[10px]">AASHTO STOPPING DIST</span>
                <span className="font-bold text-emerald-400">{simTelemetry.stoppingDist.toFixed(1)} m</span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>Reaction ({simReactionTime}s): {simTelemetry.reactionDist.toFixed(1)}m</span>
                <span>Braking (μ={WEATHER_FRICTION_COEFFICIENTS[simWeather].mu}): {simTelemetry.brakingDist.toFixed(1)}m</span>
              </div>
              <div className="w-full bg-slate-800 h-1.5 rounded-none overflow-hidden mt-1">
                <div
                  className="bg-emerald-500 h-full transition-all duration-150"
                  style={{ width: `${Math.min(100, (simTelemetry.stoppingDist / 45) * 100)}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-slate-300">
              <div>
                <span className="text-slate-400 block">STEERING ANGLE</span>
                <span className="font-bold text-slate-100">{simTelemetry.steerDeg.toFixed(1)}°</span>
              </div>
              <div>
                <span className="text-slate-400 block">LATERAL ACCEL</span>
                <span className={`font-bold ${simTelemetry.lateralG > 0.6 ? 'text-rose-400' : 'text-slate-100'}`}>
                  {simTelemetry.lateralG.toFixed(2)} g
                </span>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-300">
              <div>
                <span className="text-slate-400 block text-[10px]">SURVEY PATROL</span>
                <span className="font-bold text-slate-100">{driving ? '13.8 km/h' : '0.0 km/h (Paused)'}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">ROUGHNESS (IRI)</span>
                <span className="font-bold text-amber-400">
                  {liveTelemetry.roughnessIri.toFixed(2)} m/km ({liveTelemetry.roughnessIri < 2.0 ? 'Good' : liveTelemetry.roughnessIri < 3.5 ? 'Moderate' : 'Poor'})
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">SURFACE FRICTION (&mu;)</span>
                <span className="font-bold text-slate-100">
                  {liveTelemetry.frictionMu.toFixed(2)} ({lightingPreset === 'monsoon' ? 'Wet Slick' : 'Dry Bitumen'})
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">SURVEY OVERLAYS</span>
                <span className={`font-bold ${showOverlays ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {showOverlays ? 'Active Targets' : 'Raw Road Surface'}
                </span>
              </div>
            </div>

            {/* Live Profilometer Waveform Graph */}
            <LiveProfilometerGraph
              driving={driving}
              roughnessIri={liveTelemetry.roughnessIri}
              severity={activeIncident?.severity || 2}
            />

            {activeIncident && (
              <div className="mt-1 pt-2 border-t border-slate-700/80 space-y-1.5">
                <div className="flex items-center justify-between font-semibold">
                  <span className="font-mono text-amber-400 font-bold text-xs">
                    {activeIncident.id} &middot; {activeIncident.damageClass}{' '}
                    {activeIncident.damageClass === 'D40'
                      ? 'Pothole'
                      : activeIncident.damageClass === 'D20'
                      ? 'Alligator Fatigue'
                      : activeIncident.damageClass === 'D00'
                      ? 'Longitudinal Crack'
                      : activeIncident.damageClass === 'D10'
                      ? 'Transverse Crack'
                      : 'Surface Distress'}
                  </span>
                  <span
                    className={`px-1.5 py-0.2 rounded-none text-[10px] font-mono font-bold ${
                      activeIncident.severity >= 5
                        ? 'bg-rose-950 text-rose-300 border border-rose-800'
                        : activeIncident.severity === 4
                        ? 'bg-orange-950 text-orange-300 border border-orange-800'
                        : activeIncident.severity === 3
                        ? 'bg-amber-950 text-amber-300 border border-amber-800'
                        : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                    }`}
                  >
                    Grade {activeIncident.severity}/5
                  </span>
                </div>

                <div className="text-[11px] text-slate-300 flex justify-between">
                  <span>{activeIncident.roadName}</span>
                  <span className="font-mono text-slate-400">
                    {activeIncident.latitude.toFixed(5)}°N, {activeIncident.longitude.toFixed(5)}°E
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono bg-slate-950 p-2 rounded-none border border-slate-800">
                  <div>
                    <span className="text-slate-400 block">EST. DIAMETER</span>
                    <span className="font-bold text-slate-100">{activeIncident.severity * 95 + 130} mm</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">DEPTH PEN.</span>
                    <span className="font-bold text-slate-100">{activeIncident.severity * 12 + 6} mm</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">BITUMEN INFILL</span>
                    <span className="font-bold text-slate-100">
                      {(activeIncident.severity * 5.4 + 3.2).toFixed(1)} kg
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                  <span>Confidence: {Math.round((activeIncident.confidence || 0.94) * 100)}% ML Verified</span>
                  <span className="font-mono font-bold text-amber-400">P = {activeIncident.priorityScore.toFixed(1)} / 100</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Floating Geological Cross-Section Labels (active when exploded) */}
      {explodePct > 15 && (
        <div className="fixed top-24 left-4 z-10 p-3.5 rounded-sm border border-slate-700 space-y-1.5 text-[11px] font-mono bg-slate-900 max-w-xs text-slate-200">
          <div className="font-bold text-slate-100 flex items-center gap-1.5 border-b border-slate-700 pb-1.5">
            <Layers className="w-3.5 h-3.5 text-blue-400" />
            <span>Pavement Structural Cross-Section</span>
          </div>
          <div className="text-blue-300 font-semibold pt-1">
            &bull; Wearing Course: 40mm Bituminous Concrete (E=3500 MPa)
          </div>
          <div className="text-slate-300 font-medium">
            &bull; Binder Course: 60mm Dense Bituminous Macadam (E=2800 MPa)
          </div>
          <div className="text-slate-400">
            &bull; Base Course: 150mm Crushed Wet-Mix Stone Aggregate (E=350 MPa)
          </div>
          <div className="text-amber-400">
            &bull; Subgrade Soil: Compacted Earth Layer (CBR &ge; 8%)
          </div>
        </div>
      )}

      {/* Sleek Floating Municipal Digital Twin Control Toolbar (Section 11) */}
      <div
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-300 w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] max-w-6xl"
        style={{
          transform: dockCollapsed ? 'translate(-50%, calc(100% - 28px))' : 'translate(-50%, 0)',
        }}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1 text-[11px] font-mono tracking-wider uppercase text-slate-300 border border-b-0 border-slate-700 rounded-none bg-slate-900 hover:text-amber-400 hover:bg-slate-800 transition-colors"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" /> Show Controls (H)
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" /> Hide Controls (H)
            </>
          )}
        </button>

        <div className="w-full rounded-none border border-slate-700 bg-slate-900 p-3 space-y-2.5 text-slate-200 shadow-none">
          {simMode ? (
            /* HAZARD SIMULATION VEHICLE DYNAMICS CONTROL DOCK */
            <div className="space-y-2.5">
              {/* Row 1: Driving Strategy Selector + Execution Controls */}
              <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5 border-b border-slate-700/80 pb-2.5 text-xs">
                {/* Driving Strategy Selector */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-amber-400 font-semibold text-[11px] uppercase tracking-wider shrink-0 flex items-center gap-1 font-mono">
                    <ShieldAlert className="w-3.5 h-3.5" /> Strategy:
                  </span>
                  <div className="inline-flex items-center rounded-none bg-slate-950 p-0.5 border border-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setSimStrategy('brake');
                        handleStartSimulation();
                      }}
                      className={`px-3 py-1 rounded-none text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                        simStrategy === 'brake'
                          ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                      title="Strategy A: Decelerate with AASHTO / ISO 21994 tire-road braking physics"
                    >
                      <span>A: Brake</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSimStrategy('swerve_left');
                        handleStartSimulation();
                      }}
                      className={`px-3 py-1 rounded-none text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                        simStrategy === 'swerve_left'
                          ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                      title="Strategy B1: Bicycle-model lateral evasion to the left"
                    >
                      <span>B: Swerve Left</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSimStrategy('swerve_right');
                        handleStartSimulation();
                      }}
                      className={`px-3 py-1 rounded-none text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                        simStrategy === 'swerve_right'
                          ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                      title="Strategy B2: Bicycle-model lateral evasion to the right"
                    >
                      <span>B: Swerve Right</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSimStrategy('continue');
                        handleStartSimulation();
                      }}
                      className={`px-3 py-1 rounded-none text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                        simStrategy === 'continue'
                          ? 'bg-rose-700 text-white font-bold border border-rose-500'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                      title="Strategy C: Maintain speed directly through defect and test mechanical suspension impact"
                    >
                      <span>C: Continue</span>
                    </button>
                  </div>
                </div>

                {/* Simulation Execution Controls */}
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  {simRunning && !simPaused ? (
                    <button
                      type="button"
                      onClick={handlePauseSimulation}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
                    >
                      <Pause className="w-3.5 h-3.5 text-amber-400" /> Pause
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartSimulation}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-none bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold border border-emerald-600 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> {simPaused ? 'Resume' : 'Run Simulation'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleResetSimulation}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors"
                    title="Reset vehicle back to starting line"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset
                  </button>

                  <button
                    type="button"
                    onClick={handleCompareScenarios}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-none bg-amber-600 hover:bg-amber-500 text-stone-950 text-xs font-bold border border-amber-500 transition-colors"
                    title="Compare all 4 driving decisions (Brake vs Swerve Left vs Swerve Right vs Continue) under identical road conditions"
                  >
                    <GitCompare className="w-3.5 h-3.5" /> Compare All 4 Scenarios
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!comparisonMatrix) handleCompareScenarios();
                      setShowModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-medium transition-colors"
                    title="Open Engineering Audit & Physics Trajectory Logs"
                  >
                    <FileText className="w-3.5 h-3.5" /> Audit Report
                  </button>

                  <button
                    type="button"
                    onClick={() => handleLaunchCrashScenario(105, 'brake')}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-none bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold border border-rose-500 transition-colors shadow-none"
                    title="Launch 105 km/h high-speed crash into the standing cars"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-300 animate-pulse" /> Crash Test (105 km/h)
                  </button>
                </div>
              </div>

              {/* Row 2: Sliders (Speed, Reaction) + Selectors (Weather, Traffic) + Standing Cars Toggle */}
              <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-3 text-xs pt-0.5">
                {/* Speed Slider & Quick Presets */}
                <div className="flex items-center gap-2 shrink-0">
                  <label htmlFor="sim-speed" className="text-slate-400 font-semibold text-[11px] uppercase tracking-wider font-mono">
                    Speed:
                  </label>
                  <input
                    id="sim-speed"
                    type="range"
                    min={20}
                    max={135}
                    step={5}
                    value={simSpeedKmh}
                    onChange={(e) => {
                      const spd = Number(e.target.value);
                      setSimSpeedKmh(spd);
                      handleStartSimulation();
                    }}
                    className="w-20 sm:w-24 accent-amber-500 cursor-pointer"
                  />
                  <span className="font-mono font-bold tabular-nums text-white text-xs w-16 text-right">
                    {simSpeedKmh} km/h
                  </span>
                  <div className="hidden sm:inline-flex items-center gap-1 ml-1">
                    {[50, 80, 105, 130].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => {
                          setSimSpeedKmh(spd);
                          handleStartSimulation();
                        }}
                        className={`px-1.5 py-0.2 rounded-none font-mono text-[10px] border ${
                          simSpeedKmh === spd
                            ? 'bg-amber-600 text-stone-950 font-bold border-amber-500'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                        }`}
                      >
                        {spd}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2 Standing Cars Obstacle Toggle */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setStandingCarsActive((s) => !s)}
                    className={`px-2 py-0.5 rounded-none text-[11px] font-semibold flex items-center gap-1.5 transition-colors border ${
                      standingCarsActive
                        ? 'bg-amber-950/80 text-amber-300 border-amber-600'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                    title="Toggle 2 standing stationary hazard cars on the roadway"
                  >
                    <Car className="w-3.5 h-3.5" />
                    2 Standing Cars: {standingCarsActive ? 'ON' : 'OFF'}
                  </button>
                </div>

                {/* Reaction Time Slider */}
                <div className="flex items-center gap-2 shrink-0">
                  <label htmlFor="sim-reaction" className="text-slate-400 font-semibold text-[11px] uppercase tracking-wider font-mono">
                    Reaction:
                  </label>
                  <input
                    id="sim-reaction"
                    type="range"
                    min={0.3}
                    max={1.8}
                    step={0.1}
                    value={simReactionTime}
                    onChange={(e) => {
                      const r = Number(e.target.value);
                      setSimReactionTime(r);
                      handleStartSimulation();
                    }}
                    className="w-16 sm:w-20 accent-amber-500 cursor-pointer"
                  />
                  <span className="font-mono font-bold tabular-nums text-amber-300 text-xs w-10 text-right">
                    {simReactionTime.toFixed(1)}s
                  </span>
                </div>

                {/* Weather Friction Preset */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-slate-400 font-semibold text-[11px] uppercase tracking-wider font-mono">
                    Weather:
                  </span>
                  <div className="inline-flex items-center rounded-none bg-slate-950 p-0.5 border border-slate-700">
                    {(
                      [
                        { id: 'dry' as const, label: 'Dry (0.82μ)' },
                        { id: 'wet' as const, label: 'Wet (0.55μ)' },
                        { id: 'heavy_rain' as const, label: 'Rain (0.35μ)' },
                      ] as const
                    ).map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => {
                          setSimWeather(w.id);
                          if (w.id === 'heavy_rain') setLightingPreset('monsoon');
                          else setLightingPreset('noon');
                          handleStartSimulation();
                        }}
                        className={`px-2 py-0.5 rounded-none font-medium transition-colors text-[11px] ${
                          simWeather === w.id
                            ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Surrounding Traffic */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-slate-400 font-semibold text-[11px] uppercase tracking-wider font-mono">
                    Traffic:
                  </span>
                  <div className="inline-flex items-center rounded-none bg-slate-950 p-0.5 border border-slate-700">
                    {(
                      [
                        { id: 'none', label: 'None' },
                        { id: 'light', label: 'Light' },
                        { id: 'dense', label: 'Dense' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSimTraffic(t.id);
                          handleStartSimulation();
                        }}
                        className={`px-2 py-0.5 rounded-none font-medium transition-colors text-[11px] ${
                          simTraffic === t.id
                            ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Camera View Switcher */}
                <div className="flex items-center gap-1.5 shrink-0 ml-auto xl:ml-0">
                  <span className="text-slate-400 font-semibold text-[11px] uppercase tracking-wider font-mono">
                    View:
                  </span>
                  <div className="inline-flex items-center rounded-none bg-slate-950 p-0.5 border border-slate-700">
                    {(
                      [
                        { id: 'vehicle', label: 'Chase' },
                        { id: 'dashcam', label: 'Dashcam' },
                        { id: 'street', label: 'Street' },
                        { id: 'incident', label: 'Defect' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => triggerPreset(c.id)}
                        className={`px-2 py-0.5 rounded-none font-medium transition-colors text-[11px] ${
                          cameraPreset === c.id
                            ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="p-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                    title="Toggle Fullscreen"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* STANDARD DIGITAL TWIN MUNICIPAL CONTROLS */
            <div className="space-y-2">
              {/* Row 1: Defect Navigation & Primary Simulation Controls (Balanced 3-Zone Layout, Zero Gaps) */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center border-b border-slate-700/80 pb-2 text-xs">
                {/* Zone 1 (Left 5 Cols): Defect Stepper & Target Metadata */}
                <div className="md:col-span-5 flex items-center gap-2 min-w-0">
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => stepIncident(-1)}
                      className="p-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-amber-400 transition-colors"
                      aria-label="Previous incident"
                      title="Previous defect marker"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepIncident(1)}
                      className="p-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-amber-400 transition-colors"
                      aria-label="Next incident"
                      title="Next defect marker"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {activeIncident ? (
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-mono font-bold text-amber-400 bg-amber-950/70 border border-amber-800/80 px-1.5 py-0.5 rounded-none text-[11px] shrink-0">
                        {activeIncident.damageClass}
                      </span>
                      <span className="text-slate-100 font-medium truncate text-xs" title={activeIncident.roadName}>
                        {activeIncident.roadName}
                      </span>
                      <span className="shrink-0 text-amber-300 bg-amber-950/60 border border-amber-800/70 px-1.5 py-0.5 rounded-none text-[11px] font-mono tabular-nums">
                        Sev {activeIncident.severity}/5
                      </span>
                      <span className="shrink-0 text-slate-400 font-mono tabular-nums text-[11px] hidden sm:inline">
                        Priority {activeIncident.priorityScore.toFixed(1)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-400 text-xs font-mono">Corridor Patrol Active</span>
                  )}
                </div>

                {/* Zone 2 (Center 4 Cols): Survey Controls */}
                <div className="md:col-span-4 flex items-center justify-start md:justify-center gap-1.5 flex-wrap">
                  {/* Defect Overlays Toggle */}
                  <button
                    type="button"
                    onClick={() => setShowOverlays((o) => !o)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none border text-xs font-medium whitespace-nowrap transition-colors ${
                      showOverlays
                        ? 'bg-amber-950/60 text-amber-300 border-amber-600 hover:bg-amber-900/80'
                        : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700 hover:text-slate-200'
                    }`}
                    title="Toggle visual survey target badges to inspect pure raw asphalt and potholes"
                  >
                    {showOverlays ? <Eye className="w-3.5 h-3.5 text-amber-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {showOverlays ? 'Overlays: ON' : 'Overlays: OFF'}
                  </button>

                  {/* LiDAR Mode Toggle */}
                  <button
                    type="button"
                    onClick={() => setLidarMode((m) => !m)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none border text-xs font-medium whitespace-nowrap transition-colors ${
                      lidarMode
                        ? 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                    }`}
                    title="Toggle real-time LiDAR point cloud elevation returns and roughness profile"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    {lidarMode ? 'LiDAR Active' : 'LiDAR Scan'}
                  </button>

                  {/* Patrol Van Play/Pause */}
                  <button
                    type="button"
                    onClick={() => setDriving((d) => !d)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium whitespace-nowrap transition-colors"
                    title="Pause or resume autonomous survey vehicle patrol"
                  >
                    {driving ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {driving ? 'Pause Van' : 'Drive Van'}
                  </button>

                  {/* High-Speed Accident Crash Test Button */}
                  <button
                    type="button"
                    onClick={() => handleLaunchCrashScenario(105, 'brake')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none border border-rose-600 bg-rose-950/80 hover:bg-rose-900 text-rose-300 text-xs font-semibold whitespace-nowrap transition-colors"
                    title="Simulate high-speed accident with 2 stationary standing cars"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
                    💥 Crash Test
                  </button>

                  {/* Toggle 2 Standing Cars */}
                  <button
                    type="button"
                    onClick={() => setStandingCarsActive((s) => !s)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-none border text-xs font-medium whitespace-nowrap transition-colors ${
                      standingCarsActive
                        ? 'bg-amber-950/70 text-amber-300 border-amber-600'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                    title="Toggle standing hazard cars on/off"
                  >
                    <Car className="w-3.5 h-3.5" />
                    2 Cars: {standingCarsActive ? 'Standing' : 'Moving'}
                  </button>
                </div>

                {/* Zone 3 (Right 3 Cols): Targeted Actions & Docket Link */}
                <div className="md:col-span-3 flex items-center justify-start md:justify-end gap-1.5 shrink-0 flex-wrap">
                  {/* Fly to Active Defect or Corridor Overview */}
                  <button
                    type="button"
                    onClick={() => triggerPreset(cameraPreset === 'incident' ? 'overview' : 'incident')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-medium whitespace-nowrap transition-colors"
                    title={cameraPreset === 'incident' ? "Reset camera to corridor overview" : "Glide camera directly to active road defect"}
                  >
                    <Navigation className="w-3.5 h-3.5" /> Macro View
                  </button>

                  {/* Inspect Corridor Audit Report */}
                  <button
                    type="button"
                    onClick={() => setShowReportModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-none bg-amber-600 hover:bg-amber-500 text-stone-950 text-xs font-bold whitespace-nowrap border border-amber-500 transition-colors shadow-none"
                    title="Open Comprehensive Corridor Pavement Inspection & Remediation Audit"
                  >
                    <Eye className="w-3.5 h-3.5" /> Inspect Report
                  </button>
                </div>
              </div>

              {/* Row 2: Camera Presets + Atmosphere + Structural Explode & Utilities */}
              <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 text-xs pt-0.5">
                {/* Segment 1: Camera Presets */}
                <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto">
                  <span className="text-slate-400 font-semibold text-[11px] uppercase tracking-wider shrink-0 font-mono">
                    Camera:
                  </span>
                  <div className="inline-flex items-center rounded-none bg-slate-950 p-0.5 border border-slate-700 overflow-x-auto max-w-full">
                    {(
                      [
                        { id: 'overview', label: 'Overview' },
                        { id: 'street', label: 'Street' },
                        { id: 'elevated', label: 'Elevated (45°)' },
                        { id: 'drone', label: 'Drone' },
                        { id: 'dashcam', label: 'Dashcam' },
                        { id: 'vehicle', label: 'Chase' },
                        { id: 'incident', label: 'Defect' },
                        { id: 'cutaway', label: 'Layers' },
                      ] as const
                    ).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => triggerPreset(cam.id)}
                        className={`px-2 py-0.5 rounded-none font-medium transition-colors whitespace-nowrap text-[11px] ${
                          cameraPreset === cam.id
                            ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Segment 2: Contiguous Lighting Modes */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-slate-400 font-semibold text-[11px] uppercase tracking-wider shrink-0 font-mono">
                    Lighting:
                  </span>
                  <div className="inline-flex items-center rounded-none bg-slate-950 p-0.5 border border-slate-700">
                    {(
                      [
                        { key: 'dawn', label: 'Morning' },
                        { key: 'noon', label: 'High' },
                        { key: 'evening', label: 'Sunset' },
                        { key: 'night', label: 'Night' },
                        { key: 'monsoon', label: 'Monsoon' },
                      ] as const
                    ).map(({ key, label }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setLightingPreset(key as LightingPreset)}
                        className={`px-2.5 py-0.5 rounded-none font-medium transition-colors whitespace-nowrap text-[11px] ${
                          lightingPreset === key
                            ? 'bg-amber-600 text-stone-950 font-bold border border-amber-500'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Segment 3: Pavement Cutaway Layers Slider + Utilities */}
                <div className="flex items-center gap-2 shrink-0 ml-auto xl:ml-0">
                  <div className="flex items-center gap-1.5 min-w-[130px]">
                    <label
                      htmlFor="pavement-explode"
                      className="text-slate-400 font-semibold text-[11px] uppercase tracking-wider whitespace-nowrap font-mono"
                      title="Exploded view of subgrade, aggregate base, binder, and asphalt wearing course"
                    >
                      Layers:
                    </label>
                    <input
                      id="pavement-explode"
                      type="range"
                      min={0}
                      max={100}
                      value={explodePct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setExplodePct(val);
                        if (val > 10 && cameraPreset === 'overview') {
                          triggerPreset('cutaway');
                        }
                      }}
                      className="w-18 sm:w-24 accent-amber-500 cursor-pointer"
                    />
                    <span className="font-mono tabular-nums text-amber-400 text-[11px] w-7 text-right">
                      {explodePct}%
                    </span>
                  </div>

                  {/* Reset Camera */}
                  <button
                    type="button"
                    onClick={resetCamera}
                    className="p-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                    title="Reset Camera View to Default Overview"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>

                  {/* Fullscreen Toggle */}
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="p-1 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                    title="Toggle Fullscreen"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Interactive Clicked Vehicle Telemetry HUD Card */}
      {selectedVehicle && (
        <div className="fixed top-18 right-4 z-30 w-[min(400px,94vw)] p-4 bg-slate-950 border-2 border-sky-500 text-xs text-slate-200 shadow-none">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Car className="w-4 h-4 text-sky-400" />
              <span className="font-mono font-bold text-sky-300 text-xs">{selectedVehicle.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedVehicle(null)}
              className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded-none"
              title="Close Vehicle HUD"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-2.5 space-y-2 text-[11px] font-mono">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">ASSIGNED ROLE:</span>
              <span className="text-slate-200 font-semibold">{selectedVehicle.role}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">CURRENT SPEED:</span>
              <span className="text-amber-400 font-bold text-sm">
                {selectedVehicle.id === 'survey_van'
                  ? (driving ? '13.8 km/h' : '0.0 km/h (Paused)')
                  : `${selectedVehicle.speedKmh.toFixed(1)} km/h`}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">SYSTEM STATUS:</span>
              <span className="text-emerald-400 font-bold bg-emerald-950 px-2 py-0.5 border border-emerald-800">
                {selectedVehicle.status}
              </span>
            </div>
            {selectedVehicle.sensors && (
              <div className="pt-2 border-t border-slate-800 space-y-1.5">
                <div className="text-[10px] text-slate-400 font-bold tracking-wider">
                  TELEMETRY & SENSOR SUITE DIAGNOSTICS:
                </div>
                {Object.entries(selectedVehicle.sensors).map(([k, v]) => (
                  <div key={k} className="text-[10px] bg-slate-900 p-1.5 border border-slate-800 text-slate-300">
                    <span className="text-sky-400 uppercase font-bold mr-1">{k}:</span> {v}
                  </div>
                ))}
              </div>
            )}
            <div className="pt-2 flex gap-2">
              {selectedVehicle.id === 'survey_van' ? (
                <button
                  type="button"
                  onClick={() => {
                    setCameraPreset('vehicle');
                    triggerPreset('vehicle');
                  }}
                  className="flex-1 py-1.5 bg-sky-700 hover:bg-sky-600 text-white font-bold text-center border border-sky-500 rounded-none transition-colors"
                >
                  Follow Chase View
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleLaunchCrashScenario(80, 'brake')}
                  className="flex-1 py-1.5 bg-rose-700 hover:bg-rose-600 text-white font-bold text-center border border-rose-500 rounded-none transition-colors"
                >
                  Simulate Crash Test
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedVehicle(null)}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-none transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Direct Click Defect Inspection Card */}
      {selectedDistress && (
        <div className="fixed bottom-24 left-4 z-30 w-[min(440px,94vw)] p-4 bg-slate-950 border-2 border-amber-500 text-xs text-slate-200 shadow-none">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span className="font-mono font-bold text-amber-300 text-xs">
                {selectedDistress.id} &middot; {selectedDistress.damageClass}{' '}
                {selectedDistress.damageClass === 'D40'
                  ? 'Pothole'
                  : selectedDistress.damageClass === 'D20'
                  ? 'Alligator Fatigue'
                  : selectedDistress.damageClass === 'D00'
                  ? 'Longitudinal Crack'
                  : selectedDistress.damageClass === 'D10'
                  ? 'Transverse Crack'
                  : 'Surface Distress'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDistress(null)}
              className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded-none"
              title="Close Defect Card"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-2.5 space-y-2 text-[11px] font-mono">
            <div className="grid grid-cols-3 gap-2 text-center bg-slate-900 p-2 border border-slate-800">
              <div>
                <span className="text-slate-400 block text-[9px]">EST. DIAMETER</span>
                <span className="font-bold text-white text-xs">{selectedDistress.severity * 95 + 130} mm</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px]">DEPTH PEN.</span>
                <span className="font-bold text-rose-400 text-xs">{selectedDistress.severity * 12 + 6} mm</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px]">BITUMEN REQ.</span>
                <span className="font-bold text-amber-400 text-xs">{(selectedDistress.severity * 5.4 + 3.2).toFixed(1)} kg</span>
              </div>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="text-slate-400">GPS COORDINATES:</span>
              <span className="font-mono text-slate-100 font-bold">
                {selectedDistress.latitude.toFixed(5)}°N, {selectedDistress.longitude.toFixed(5)}°E
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="text-slate-400">SEVERITY RATING:</span>
              <span
                className={`px-2 py-0.5 font-bold ${
                  selectedDistress.severity >= 5
                    ? 'bg-rose-950 text-rose-300 border border-rose-800'
                    : selectedDistress.severity === 4
                    ? 'bg-orange-950 text-orange-300 border border-orange-800'
                    : selectedDistress.severity === 3
                    ? 'bg-amber-950 text-amber-300 border border-amber-800'
                    : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                }`}
              >
                Grade {selectedDistress.severity}/5
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="text-slate-400">PRIORITY SCORE:</span>
              <span className="font-mono font-bold text-amber-400 text-sm">
                P = {selectedDistress.priorityScore.toFixed(1)} / 100
              </span>
            </div>
            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => onSelectIncident(selectedDistress)}
                className="flex-1 py-1.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold border border-amber-500 rounded-none transition-colors"
              >
                View Full Spec
              </button>
              <button
                type="button"
                onClick={() => handleLaunchCrashScenario(50, 'brake')}
                className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold border border-slate-700 rounded-none transition-colors"
              >
                Simulate Avoidance
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Comprehensive Corridor Road Inspection & Remediation Audit Report Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85">
          <div className="w-full max-w-3xl bg-slate-900 border-2 border-slate-700 text-slate-100 max-h-[90vh] overflow-y-auto rounded-none">
            {/* Header */}
            <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-none">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-mono font-bold text-sm text-slate-100 uppercase tracking-wide">
                    MG Road Arterial Corridor · Pavement Condition & Maintenance Audit
                  </h3>
                  <p className="text-[11px] font-mono text-slate-400">
                    Chainage 0+000 to 0+064 · 64m Bituminous Arterial Course · 2.0% Transverse Camber
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-none transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 text-xs font-mono">
              {/* Executive Overview KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950 p-3 border border-slate-800">
                <div>
                  <span className="text-[10px] text-slate-400 block">PAVEMENT CONDITION (PCI)</span>
                  <span className="text-amber-400 font-bold text-base">68 / 100</span>
                  <span className="text-[10px] text-slate-400 block">Rating: Fair / Degraded</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">ROUGHNESS (IRI)</span>
                  <span className="text-amber-400 font-bold text-base">2.38 m/km</span>
                  <span className="text-[10px] text-slate-400 block">Class: Moderate Vibr.</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">TOTAL DEFECTS</span>
                  <span className="text-slate-100 font-bold text-base">{visibleIncidents.length} Mapped</span>
                  <span className="text-[10px] text-rose-400 block">4 Critical Priority</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">EST. REMEDIATION COST</span>
                  <span className="text-emerald-400 font-bold text-base">₹42,500</span>
                  <span className="text-[10px] text-slate-400 block">~186.4 kg Cold-Mix</span>
                </div>
              </div>

              {/* Defect Inventory Table */}
              <div>
                <div className="font-bold text-slate-200 uppercase tracking-wider mb-2 text-xs">
                  Classified Surface Distress Inventory (RDD2022 Standards)
                </div>
                <div className="overflow-x-auto border border-slate-800">
                  <table className="w-full text-left">
                    <thead className="bg-slate-950 text-slate-400 text-[10px]">
                      <tr>
                        <th className="p-2 border-b border-slate-800">ID</th>
                        <th className="p-2 border-b border-slate-800">Classification</th>
                        <th className="p-2 border-b border-slate-800">Severity</th>
                        <th className="p-2 border-b border-slate-800">Dimensions (Dia × Depth)</th>
                        <th className="p-2 border-b border-slate-800">Infill</th>
                        <th className="p-2 border-b border-slate-800">Priority</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 text-[11px]">
                      {visibleIncidents.map((inc) => (
                        <tr key={inc.id} className="hover:bg-slate-800/50">
                          <td className="p-2 text-slate-300 font-bold">{inc.id}</td>
                          <td className="p-2 text-amber-300">
                            {inc.damageClass === 'D40'
                              ? 'D40 Pothole Cavity'
                              : inc.damageClass === 'D20'
                              ? 'D20 Alligator Fatigue'
                              : inc.damageClass === 'D00'
                              ? 'D00 Longitudinal Crack'
                              : inc.damageClass === 'D10'
                              ? 'D10 Transverse Crack'
                              : 'D44 Surface Distress'}
                          </td>
                          <td className="p-2">
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-bold ${
                                inc.severity >= 5
                                  ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                  : inc.severity === 4
                                  ? 'bg-orange-950 text-orange-300 border border-orange-800'
                                  : inc.severity === 3
                                  ? 'bg-amber-950 text-amber-300 border border-amber-800'
                                  : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                              }`}
                            >
                              Grade {inc.severity}/5
                            </span>
                          </td>
                          <td className="p-2 text-slate-300">
                            {inc.severity * 95 + 130}mm × {inc.severity * 12 + 6}mm
                          </td>
                          <td className="p-2 text-slate-300">{(inc.severity * 5.4 + 3.2).toFixed(1)} kg</td>
                          <td className="p-2 text-amber-400 font-bold">{inc.priorityScore.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Maintenance Procedure Notes */}
              <div className="p-3 bg-slate-950 border border-slate-800 space-y-1 text-[11px] text-slate-300">
                <div className="font-bold text-amber-400 uppercase">Recommended Municipal Remediation Sequence:</div>
                <ul className="list-disc list-inside space-y-0.5 text-slate-400">
                  <li>Deploy temporary lane closure arrow boards at Chainage 0+000 (Northbound lane).</li>
                  <li>Perform mechanical compressed-air cleaning of pothole cavities to remove loose aggregate debris.</li>
                  <li>Apply cationic rapid-setting bitumen emulsion tack coat at 0.35 L/m².</li>
                  <li>Infill cavities with polymer-modified cold asphalt mixture and compact to 96% Marshall density.</li>
                  <li>Routing and hot-pour sealant injection for longitudinal crack fissures (D00/D10).</li>
                </ul>
              </div>

              {/* Export and Action Buttons */}
              <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob(
                        [
                          JSON.stringify(
                            {
                              corridor: 'MG Road Corridor',
                              pci: 68,
                              iri: 2.38,
                              camber: '2.0%',
                              lengthMeters: 64,
                              defects: visibleIncidents,
                            },
                            null,
                            2
                          ),
                        ],
                        { type: 'application/json' }
                      );
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'streetsentry_corridor_audit_MG_Road.json';
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold border border-slate-700 rounded-none transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" /> Export JSON Audit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const csvHeader =
                        'id,damageClass,severity,estDiameterMm,estDepthMm,bitumenInfillKg,priorityScore\n';
                      const csvRows = visibleIncidents
                        .map(
                          (i) =>
                            `${i.id},${i.damageClass},${i.severity},${i.severity * 95 + 130},${
                              i.severity * 12 + 6
                            },${(i.severity * 5.4 + 3.2).toFixed(1)},${i.priorityScore.toFixed(1)}`
                        )
                        .join('\n');
                      try {
                        const blob = new Blob([csvHeader + csvRows], { type: 'text/csv;charset=utf-8;' });
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = `corridor_defect_audit_${Date.now()}.csv`;
                        link.click();
                        URL.revokeObjectURL(url);
                      } catch {
                        // Blob download fallback
                      }
                      if (navigator?.clipboard?.writeText) {
                        navigator.clipboard.writeText(csvHeader + csvRows).catch(() => {});
                      }
                      setCsvDownloaded(true);
                      setTimeout(() => setCsvDownloaded(false), 2500);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-none transition-colors"
                  >
                    {csvDownloaded ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400 font-semibold">Exported & Copied!</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Export CSV</span>
                      </>
                    )}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold border border-amber-500 rounded-none transition-colors"
                >
                  Close Audit Report
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Comprehensive Hazard Simulation Comparison & Engineering Audit Modal */}
      <HazardSimulatorModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        comparisonMatrix={comparisonMatrix}
        activeOutcome={simOutcome}
        onSelectStrategy={(strat) => {
          setSimStrategy(strat);
          setSimMode(true);
          handleStartSimulation();
        }}
      />
    </div>
  );
};
