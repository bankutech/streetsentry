/**
 * SRMIST Kattankulathur (SRM KTR) — Pure Three.js 3D Smart Campus Digital Twin Engine
 *
 * Geographically exact 3D campus built directly from OpenStreetMap API v0.6 vector data
 * (© OpenStreetMap contributors, ODbL):
 * - 76 extruded OSM building footprints (exact polygons via THREE.ExtrudeGeometry)
 * - Exact SRMIST campus boundary polygon (way/35460706)
 * - All 142 verified OSM roadways (merged by road class for crisp GPU & SwiftShader performance)
 * - 4 verified water bodies including Potheri Lake (Potheri Eri) & Campus Ponds
 * - 17 verified sports courts (tennis/basketball) and campus parks
 * - Chennai Suburban Railway alignment & Potheri Railway Station
 * - Sculptural landmarks (SRM Main Arch Gate, UB Clock Tower, TPGA Dome, Hospital Cross)
 * - 3D CCTV mount points with directional FOV cones, visual weather presets, and synchronized vehicles.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  CampusBuilding,
  CampusBuildingCategory,
  CampusRoadSegment,
  getRoadPolylineMeters,
  latLngToCampusXZ,
  SRM_KTR_BUILDINGS,
  SRM_KTR_INTERSECTIONS,
  SRM_KTR_ROADS,
} from '../../datascience/srmCampusData';
import {
  OsmBuildingFootprint,
  SRM_CAMPUS_BOUNDARY_POLYGON,
  SRM_OSM_BUILDINGS,
  SRM_OSM_LEISURE,
  SRM_OSM_RAILWAY_LINE,
  SRM_OSM_ROADS,
  SRM_OSM_WATER,
} from '../../datascience/srmCampusOsmGeometry';
import type {
  CampusVehicleType,
  PublicCampusCameraRecord,
  SynchronizedVehicleState,
} from '../../datascience/campusTrafficEngine';

export type WeatherVisualPreset =
  | 'day'
  | 'sunrise'
  | 'sunset'
  | 'night'
  | 'cloudy'
  | 'rain'
  | 'heavy_rain';

export type CampusCameraViewPreset =
  | 'overview'
  | 'topdown'
  | 'main_gate'
  | 'ub_clock_tower'
  | 'tech_park'
  | 'hostels_java'
  | 'hospital'
  | 'main_block';

export type CampusSelectionEvent =
  | { kind: 'building'; building: CampusBuilding }
  | { kind: 'road'; road: CampusRoadSegment }
  | { kind: 'camera'; camera: PublicCampusCameraRecord }
  | { kind: 'vehicle'; vehicle: SynchronizedVehicleState }
  | { kind: 'none' };

export interface SrmCampusSceneOptions {
  container: HTMLElement;
  onSelect: (selection: CampusSelectionEvent) => void;
  onReady?: (info: { isSoftwareWebGL: boolean; buildingCount: number; roadCount: number }) => void;
}

interface WeatherTheme {
  label: string;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  sunHex: number;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  roadRoughness: number;
  roadMetalness: number;
  lampEmissiveIntensity: number;
  rainIntensity: number;
}

const WEATHER_THEMES: Record<WeatherVisualPreset, WeatherTheme> = {
  day: {
    label: 'Day (Clear)',
    skyHex: 0xcbe0f2,
    fogHex: 0xd4e2ee,
    fogDensity: 0.00032,
    sunHex: 0xfff3de,
    sunIntensity: 1.9,
    sunPosition: [260, 380, 180],
    hemiSky: 0xd6ecff,
    hemiGround: 0x6b6754,
    hemiIntensity: 0.86,
    exposure: 0.98,
    roadRoughness: 0.86,
    roadMetalness: 0.04,
    lampEmissiveIntensity: 0.05,
    rainIntensity: 0,
  },
  sunrise: {
    label: 'Sunrise (Golden)',
    skyHex: 0xf4cfb0,
    fogHex: 0xf1d6be,
    fogDensity: 0.00052,
    sunHex: 0xffb36b,
    sunIntensity: 2.05,
    sunPosition: [420, 130, 110],
    hemiSky: 0xfed7aa,
    hemiGround: 0x6b5a49,
    hemiIntensity: 0.9,
    exposure: 1.06,
    roadRoughness: 0.82,
    roadMetalness: 0.06,
    lampEmissiveIntensity: 0.35,
    rainIntensity: 0,
  },
  sunset: {
    label: 'Sunset (Dusk)',
    skyHex: 0xd6967a,
    fogHex: 0xc98d76,
    fogDensity: 0.0006,
    sunHex: 0xfb923c,
    sunIntensity: 1.85,
    sunPosition: [-420, 110, 120],
    hemiSky: 0xfdba74,
    hemiGround: 0x45342b,
    hemiIntensity: 0.8,
    exposure: 1.08,
    roadRoughness: 0.78,
    roadMetalness: 0.08,
    lampEmissiveIntensity: 1.25,
    rainIntensity: 0,
  },
  night: {
    label: 'Night (Campus Lighting)',
    skyHex: 0x0f172a,
    fogHex: 0x111a2e,
    fogDensity: 0.00072,
    sunHex: 0x93c5fd,
    sunIntensity: 0.58,
    sunPosition: [-180, 260, -180],
    hemiSky: 0x26344d,
    hemiGround: 0x121620,
    hemiIntensity: 0.55,
    exposure: 1.18,
    roadRoughness: 0.72,
    roadMetalness: 0.1,
    lampEmissiveIntensity: 2.6,
    rainIntensity: 0,
  },
  cloudy: {
    label: 'Cloudy / Overcast',
    skyHex: 0xc6cfd8,
    fogHex: 0xc8d0d8,
    fogDensity: 0.00058,
    sunHex: 0xe2e8f0,
    sunIntensity: 1.38,
    sunPosition: [180, 300, 120],
    hemiSky: 0xcbd5e1,
    hemiGround: 0x646056,
    hemiIntensity: 1.15,
    exposure: 1.0,
    roadRoughness: 0.84,
    roadMetalness: 0.05,
    lampEmissiveIntensity: 0.2,
    rainIntensity: 0,
  },
  rain: {
    label: 'Rain (Wet Asphalt)',
    skyHex: 0x8ea0b2,
    fogHex: 0x8b9dad,
    fogDensity: 0.0008,
    sunHex: 0xcbd5e1,
    sunIntensity: 1.08,
    sunPosition: [140, 260, 90],
    hemiSky: 0x94a3b8,
    hemiGround: 0x475569,
    hemiIntensity: 0.92,
    exposure: 1.04,
    roadRoughness: 0.24,
    roadMetalness: 0.28,
    lampEmissiveIntensity: 1.4,
    rainIntensity: 0.55,
  },
  heavy_rain: {
    label: 'Heavy Rain (Monsoon)',
    skyHex: 0x5c6e80,
    fogHex: 0x58697a,
    fogDensity: 0.00105,
    sunHex: 0x94a3b8,
    sunIntensity: 0.78,
    sunPosition: [90, 220, 60],
    hemiSky: 0x64748b,
    hemiGround: 0x334155,
    hemiIntensity: 0.82,
    exposure: 1.08,
    roadRoughness: 0.14,
    roadMetalness: 0.36,
    lampEmissiveIntensity: 2.1,
    rainIntensity: 1.0,
  },
};

/**
 * Geographically calibrated camera presets matching true OpenStreetMap SRM KTR coordinates
 * (+X = East, +Z = South, -Z = North, Origin = 12.8232° N, 80.0442° E).
 */
const CAMERA_PRESETS: Record<
  CampusCameraViewPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [20, 520, 720], target: [20, 15, 20] },
  topdown: { pos: [-35, 1340, 145], target: [-35, 0, 55] },
  main_gate: { pos: [-440, 36, 18], target: [-330, 8, 9] },
  ub_clock_tower: { pos: [-154, 75, 145], target: [-160, 18, 20] },
  tech_park: { pos: [120, 110, -50], target: [120, 26, -160] },
  hostels_java: { pos: [-210, 155, 360], target: [55, 12, 185] },
  hospital: { pos: [440, 130, 160], target: [440, 20, 0] },
  main_block: { pos: [-820, 130, 470], target: [-545, 14, 290] },
};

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

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Split multi-ring OSM polygon arrays whenever a vertex closes back on the ring's start vertex.
 * Prevents diagonal self-intersections on OSM multipolygons (e.g. SRM General Hospital rel/1330031).
 */
function splitClosedRings(poly: Array<[number, number]>): Array<Array<[number, number]>> {
  const rings: Array<Array<[number, number]>> = [];
  let current: Array<[number, number]> = [];
  for (const pt of poly) {
    if (
      current.length >= 3 &&
      Math.abs(pt[0] - current[0][0]) < 1e-6 &&
      Math.abs(pt[1] - current[0][1]) < 1e-6
    ) {
      rings.push(current);
      current = [];
    } else {
      current.push(pt);
    }
  }
  if (current.length >= 3) rings.push(current);
  return rings;
}

/**
 * Build a THREE.Shape from WGS84 lat/lng ring so that rotating the resulting geometry by
 * `rotateX(-Math.PI / 2)` places every vertex at exact world (x, y, z) without N/S mirroring.
 */
function ringToThreeShape(ring: Array<[number, number]>): THREE.Shape | null {
  if (ring.length < 3) return null;
  const shape = new THREE.Shape();
  for (let i = 0; i < ring.length; i++) {
    const { x, z } = latLngToCampusXZ(ring[i][0], ring[i][1]);
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }
  shape.closePath();
  return shape;
}

function pointInRingXZ(x: number, z: number, ringXZ: Array<{ x: number; z: number }>): boolean {
  let inside = false;
  for (let i = 0, j = ringXZ.length - 1; i < ringXZ.length; j = i++) {
    const xi = ringXZ[i].x;
    const zi = ringXZ[i].z;
    const xj = ringXZ[j].x;
    const zj = ringXZ[j].z;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function createCampusGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c9c4b4';
  ctx.fillRect(0, 0, 512, 512);

  const rand = mulberry32(4219);
  for (let i = 0; i < 800; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 5 + rand() * 22;
    const shade = rand();
    ctx.fillStyle =
      shade < 0.45
        ? 'rgba(136, 152, 118, 0.18)'
        : shade < 0.78
        ? 'rgba(176, 168, 148, 0.16)'
        : 'rgba(116, 134, 98, 0.16)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle cadastral grid lines
  ctx.strokeStyle = 'rgba(100, 102, 92, 0.1)';
  ctx.lineWidth = 1;
  for (let p = 0; p < 512; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createAsphaltRoadTexture(lanes: number, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#333840';
  ctx.fillRect(0, 0, 256, 512);

  const rand = mulberry32(lanes * 913 + 7);
  for (let i = 0; i < 1400; i++) {
    const x = rand() * 256;
    const y = rand() * 512;
    const v = 42 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = 'rgba(20, 24, 30, 0.24)';
  ctx.fillRect(46, 0, 26, 512);
  ctx.fillRect(184, 0, 26, 512);

  ctx.fillStyle = '#e7e2d4';
  ctx.fillRect(10, 0, 5, 512);
  ctx.fillRect(241, 0, 5, 512);

  if (lanes >= 4) {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(123, 0, 4, 512);
    ctx.fillRect(129, 0, 4, 512);
    ctx.fillStyle = '#f1f5f9';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(66, y, 3, 30);
      ctx.fillRect(187, y, 3, 30);
    }
  } else {
    ctx.fillStyle = '#f8fafc';
    for (let y = 12; y < 512; y += 56) {
      ctx.fillRect(126, y, 4, 28);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Create a world-meter tiling architectural facade texture for THREE.ExtrudeGeometry side walls.
 * Because ExtrudeGeometry generates UVs directly in world meters, repeating at (1/14, 1/12)
 * yields realistic 3.0m–3.5m floor heights and crisp curtain-wall/masonry window bays on any polygon.
 */
function createWorldScaleFacadeTexture(
  baseHex: number,
  accentHex: number,
  isGlassTower: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const baseColor = new THREE.Color(baseHex);
  const accentColor = new THREE.Color(accentHex);

  ctx.fillStyle = `#${baseColor.getHexString()}`;
  ctx.fillRect(0, 0, 256, 256);

  const rows = 4; // 4 floors per 14m tile (~3.5m/floor)
  const cols = isGlassTower ? 6 : 5;
  const rowH = 256 / rows;
  const colW = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Floor slab spandrel line
    ctx.fillStyle = isGlassTower ? `#${accentColor.getHexString()}` : 'rgba(41, 37, 36, 0.16)';
    ctx.globalAlpha = isGlassTower ? 0.35 : 1;
    ctx.fillRect(0, y, 256, isGlassTower ? 10 : 6);
    ctx.globalAlpha = 1;

    for (let c = 0; c < cols; c++) {
      const pad = isGlassTower ? 3 : 7;
      const x = c * colW + pad;
      const w = colW - pad * 2;
      const h = rowH * (isGlassTower ? 0.62 : 0.48);
      const wy = y + rowH * 0.25;

      const grad = ctx.createLinearGradient(x, wy, x, wy + h);
      if (isGlassTower) {
        grad.addColorStop(0, '#2c5282');
        grad.addColorStop(0.5, '#426b94');
        grad.addColorStop(1, '#1e3a5f');
      } else {
        grad.addColorStop(0, '#334155');
        grad.addColorStop(0.55, '#475569');
        grad.addColorStop(1, '#1e293b');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, wy, w, h);

      // Sun-breaker horizontal louver
      ctx.fillStyle = `#${accentColor.getHexString()}`;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(x - 1, wy - 2, w + 2, 2.5);
      ctx.globalAlpha = 1;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 16, 1 / 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createLandmarkLabelSprite(code: string, name: string, accentBg = '#1d4ed8'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  // Rounded container badge
  const radius = 24;
  const x = 6;
  const y = 8;
  const w = 708;
  const h = 144;

  ctx.fillStyle = 'rgba(24, 24, 27, 0.94)';
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fill();

  // Distinct border
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Category badge on left
  const badgeW = 160;
  const badgeH = 104;
  const badgeX = 22;
  const badgeY = 28;
  ctx.fillStyle = accentBg;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 16);
  } else {
    ctx.rect(badgeX, badgeY, badgeW, badgeH);
  }
  ctx.fill();

  // Category code text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 36px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code.slice(0, 7), badgeX + badgeW / 2, badgeY + badgeH / 2);

  // Landmark name text
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 36px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const cleanName = name
    .replace(/^SRM\s+(Kattankulathur\s+|College of\s+|Institute of\s+)?/i, (m, g1) => (g1?.toLowerCase().includes('college') ? 'College of ' : ''))
    .replace(/^SRM\s+/i, '')
    .replace(/,\s*(Chennai|Chengalpattu)/i, '')
    .replace(/\s*\([^)]*\)/g, (match) => (match.includes('UB') || match.includes('G+15') || match.includes('Campus Lake') ? match : ''))
    .trim();
  const displayName = cleanName.length > 26 ? `${cleanName.slice(0, 25)}…` : cleanName;
  ctx.fillText(displayName, badgeX + badgeW + 28, y + h / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(30, 6.7, 1);
  return sprite;
}

function createVehicleMesh(type: CampusVehicleType, provenanceColorHex: number): {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85, metalness: 0.1 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.65 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfef08a,
    emissiveIntensity: 0.8,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.7,
  });

  if (type === 'bus') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 2.35, 9.2),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.2 })
    );
    body.position.y = 1.65;
    group.add(body);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.45, 9.25),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    stripe.position.y = 1.15;
    group.add(stripe);

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(2.59, 0.85, 8.5), glassMat);
    glassBand.position.y = 2.08;
    group.add(glassBand);

    const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.32, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-1.25, -2.9],
      [1.25, -2.9],
      [-1.25, 2.9],
      [1.25, 2.9],
    ]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.48, wz);
      group.add(w);
    }
  } else if (type === 'truck') {
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 2.0, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.25 })
    );
    cab.position.set(0, 1.45, -2.1);
    group.add(cab);

    const cargo = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 2.3, 4.9),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6, metalness: 0.15 })
    );
    cargo.position.set(0, 1.65, 1.4);
    group.add(cargo);

    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.32, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-1.18, -2.1],
      [1.18, -2.1],
      [-1.18, 2.2],
      [1.18, 2.2],
    ]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.45, wz);
      group.add(w);
    }
  } else if (type === 'motorcycle' || type === 'bicycle') {
    const isMoto = type === 'motorcycle';
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(isMoto ? 0.52 : 0.3, isMoto ? 0.65 : 0.55, isMoto ? 1.8 : 1.55),
      new THREE.MeshStandardMaterial({
        color: isMoto ? 0xb91c1c : 0x0f766e,
        roughness: 0.35,
        metalness: 0.45,
      })
    );
    frame.position.y = 0.65;
    group.add(frame);

    const rider = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.72, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
    );
    rider.position.set(0, 1.28, 0.1);
    group.add(rider);

    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.14, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const wz of [-0.65, 0.65]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(0, 0.32, wz);
      group.add(w);
    }
  } else {
    const palette = [0xe2e8f0, 0x2563eb, 0x475569, 0x0f766e, 0xd97706];
    const bodyColor = palette[Math.floor(Math.random() * palette.length)];
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.68, 4.25),
      new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.32, metalness: 0.38 })
    );
    chassis.position.y = 0.66;
    group.add(chassis);

    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.58, 2.2),
      new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.32, metalness: 0.35 })
    );
    cabin.position.set(0, 1.24, 0.15);
    group.add(cabin);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.45, 2.02), glassMat);
    windshield.position.set(0, 1.24, 0.15);
    group.add(windshield);

    const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-0.92, -1.3],
      [0.92, -1.3],
      [-0.92, 1.3],
      [0.92, 1.3],
    ]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.33, wz);
      group.add(w);
    }

    for (const hx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), headlightMat);
      hl.position.set(hx, 0.68, -2.14);
      group.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), tailMat);
      tl.position.set(hx, 0.68, 2.14);
      group.add(tl);
    }
  }

  const ringRadius = type === 'bus' ? 4.9 : type === 'truck' ? 4.1 : type === 'car' ? 2.5 : 1.3;
  const ringGeo = new THREE.RingGeometry(ringRadius - 0.18, ringRadius, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: provenanceColorHex,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = 0.12;
  group.add(ringMesh);

  return { group, ringMesh };
}

function buildMetadataForOsmBuilding(osm: OsmBuildingFootprint): CampusBuilding {
  const cat = (osm.category || 'academic') as CampusBuildingCategory;
  return {
    id: `osm_${osm.osmId.replace('/', '_')}`,
    osmId: osm.osmId,
    code: osm.osmId.split('/')[1]?.slice(-4) || 'OSM',
    name: osm.name,
    category: cat,
    latitude: osm.latitude,
    longitude: osm.longitude,
    widthM: 32,
    depthM: 24,
    rotationDeg: 0,
    floors: osm.floors,
    heightM: osm.heightM,
    massingStyle: cat === 'hostel' ? 'hostel_block' : 'academic_courtyard',
    facadeColorHex: 0xe6dfd2,
    accentColorHex: 0x475569,
    coordinateProvenance: 'verified_osm_anchor',
    description: `Verified OpenStreetMap campus building footprint (${osm.osmId}) located inside SRMIST Kattankulathur.`,
    associatedRoadIds: [],
    entrances: ['Campus Access Path'],
    authorizedCameraIds: [],
    missingDataNotes: 'Building footprint extracted from OpenStreetMap; live indoor telemetry is not connected.',
  };
}

interface VehicleRenderHandle {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  vehicle: SynchronizedVehicleState;
  targetPos: THREE.Vector3;
  targetYaw: number;
}

export class SrmCampusSceneController {
  private container: HTMLElement;
  private onSelect: (selection: CampusSelectionEvent) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;

  private roadMaterials: THREE.MeshStandardMaterial[] = [];
  private lampBulbMaterial: THREE.MeshStandardMaterial;
  private rainMesh: THREE.InstancedMesh | null = null;
  private rainDrops: Array<{ x: number; y: number; z: number; speed: number }> = [];
  private rainIntensity = 0;

  private interactables: THREE.Object3D[] = [];
  private labelSprites: THREE.Sprite[] = [];
  private labelsExplicitlyVisible = true;
  private buildingHighlightMesh: THREE.Mesh;
  private cameraActorsGroup = new THREE.Group();
  private vehiclesGroup = new THREE.Group();
  private vehicleHandles = new Map<string, VehicleRenderHandle>();

  private activeCameraTransition: {
    goalPos: THREE.Vector3;
    goalTarget: THREE.Vector3;
  } | null = null;

  private disposed = false;
  private pendingTimer: number | null = null;
  private pendingRaf: number | null = null;
  private lastTickMs = performance.now();
  private resizeObserver: ResizeObserver;
  private pointerDownPos = { x: 0, y: 0 };

  private scratchRaycaster = new THREE.Raycaster();
  private scratchMouse = new THREE.Vector2();
  private scratchDummy = new THREE.Object3D();

  constructor(options: SrmCampusSceneOptions) {
    this.container = options.container;
    this.onSelect = options.onSelect;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0xd4e2ee, 0.00032);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0xcbe0f2);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;

    this.camera = new THREE.PerspectiveCamera(44, width / height, 3.0, 4200);
    this.camera.position.set(...CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...CAMERA_PRESETS.overview.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.minDistance = 26;
    this.controls.maxDistance = 1650;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.activeCameraTransition = null;
    });

    this.hemiLight = new THREE.HemisphereLight(0xd6ecff, 0x7b725e, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 2.1);
    this.sunLight.position.set(260, 380, 180);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 20;
      this.sunLight.shadow.camera.far = 1600;
      const d = 760;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0004;
    }
    this.scene.add(this.sunLight);

    this.lampBulbMaterial = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfde68a,
      emissiveIntensity: 0.05,
      roughness: 0.2,
    });

    const hiGeo = new THREE.RingGeometry(1, 1.16, 32);
    hiGeo.rotateX(-Math.PI / 2);
    this.buildingHighlightMesh = new THREE.Mesh(
      hiGeo,
      new THREE.MeshBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.buildingHighlightMesh.visible = false;
    this.scene.add(this.buildingHighlightMesh);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Build geographically exact OpenStreetMap SRM KTR campus layers
    this.buildTerrainWaterLeisureAndRail(maxAniso);
    this.buildOsmRoadNetwork(maxAniso);
    this.buildOsmCampusBuildings(maxAniso);
    this.buildInstancedVegetationAndStreetlights();
    this.buildRainSystem();

    this.scene.add(this.cameraActorsGroup);
    this.scene.add(this.vehiclesGroup);

    this.applyWeatherPreset('day');

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    options.onReady?.({
      isSoftwareWebGL: this.isSoftwareGl,
      buildingCount: SRM_OSM_BUILDINGS.length,
      roadCount: SRM_OSM_ROADS.length,
    });

    this.startLoop();
  }

  private buildTerrainWaterLeisureAndRail(maxAniso: number): void {
    // 1. Extended Kattankulathur / Potheri base ground plane
    const groundTex = createCampusGroundTexture(maxAniso);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(3600, 3600),
      new THREE.MeshStandardMaterial({
        map: groundTex,
        roughness: 0.95,
        metalness: 0.0,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.6;
    ground.receiveShadow = !this.isSoftwareGl;
    this.scene.add(ground);

    // 2. Exact OpenStreetMap SRMIST Campus Boundary Polygon (way/35460706)
    const boundaryShape = ringToThreeShape(SRM_CAMPUS_BOUNDARY_POLYGON);
    if (boundaryShape) {
      const boundaryGeo = new THREE.ShapeGeometry(boundaryShape);
      boundaryGeo.rotateX(-Math.PI / 2);
      const campusTurf = new THREE.Mesh(
        boundaryGeo,
        new THREE.MeshStandardMaterial({
          color: 0xa4b891,
          roughness: 0.93,
          metalness: 0.0,
        })
      );
      campusTurf.position.y = -0.32;
      campusTurf.receiveShadow = !this.isSoftwareGl;
      this.scene.add(campusTurf);

      // Subtle campus boundary perimeter line
      const borderPts = SRM_CAMPUS_BOUNDARY_POLYGON.map(([lat, lng]) => {
        const { x, z } = latLngToCampusXZ(lat, lng);
        return new THREE.Vector3(x, -0.15, z);
      });
      const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
      const borderLine = new THREE.Line(
        borderGeo,
        new THREE.LineBasicMaterial({ color: 0x4b6340, transparent: true, opacity: 0.72 })
      );
      this.scene.add(borderLine);
    }

    // 3. Verified OSM Water Bodies (West Lake, Potheri Lake & East Reservoir) — clean elevation separation (zero Z-fighting)
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x468cc8,
      roughness: 0.16,
      metalness: 0.24,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const shorelineLineMat = new THREE.LineBasicMaterial({ color: 0x7c725e });

    for (const w of SRM_OSM_WATER) {
      for (const ring of splitClosedRings(w.polygon)) {
        const shape = ringToThreeShape(ring);
        if (!shape) continue;
        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, waterMat);
        mesh.position.y = -0.02;
        this.scene.add(mesh);

        const edgePts = ring.map(([lat, lng]) => {
          const { x, z } = latLngToCampusXZ(lat, lng);
          return new THREE.Vector3(x, 0.01, z);
        });
        if (edgePts.length > 0) edgePts.push(edgePts[0].clone());
        this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(edgePts), shorelineLineMat));
      }
    }

    const potheriLakeXZ = latLngToCampusXZ(12.8178, 80.0456);
    const lakeLabel = createLandmarkLabelSprite('LAKE', 'Potheri Lake (Potheri Eri)', '#0369a1');
    lakeLabel.position.set(potheriLakeXZ.x, 18, potheriLakeXZ.z);
    lakeLabel.userData = { isPrimary: true };
    this.scene.add(lakeLabel);
    this.labelSprites.push(lakeLabel);

    const westLakeXZ = latLngToCampusXZ(12.8222, 80.0398);
    const westLakeLabel = createLandmarkLabelSprite('LAKE', 'West Lake (Campus Lake)', '#0284c7');
    westLakeLabel.position.set(westLakeXZ.x, 16, westLakeXZ.z);
    westLakeLabel.userData = { isPrimary: true };
    this.scene.add(westLakeLabel);
    this.labelSprites.push(westLakeLabel);

    const eastResXZ = latLngToCampusXZ(12.8235, 80.0528);
    const eastResLabel = createLandmarkLabelSprite('LAKE', 'East Campus Reservoir', '#0284c7');
    eastResLabel.position.set(eastResXZ.x, 16, eastResXZ.z);
    eastResLabel.userData = { isPrimary: false };
    this.scene.add(eastResLabel);
    this.labelSprites.push(eastResLabel);

    // 4. Verified OSM Parks, Tennis Courts & Basketball Courts (17 polygons)
    const parkMat = new THREE.MeshStandardMaterial({ color: 0x86a873, roughness: 0.94 });
    const tennisMat = new THREE.MeshStandardMaterial({ color: 0x2c6e91, roughness: 0.76 });
    const basketMat = new THREE.MeshStandardMaterial({ color: 0xb85d3b, roughness: 0.78 });
    const playgroundMat = new THREE.MeshStandardMaterial({ color: 0x99b277, roughness: 0.9 });

    for (const leisure of SRM_OSM_LEISURE) {
      for (const ring of splitClosedRings(leisure.polygon)) {
        const shape = ringToThreeShape(ring);
        if (!shape) continue;
        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2);
        const mat =
          leisure.kind === 'tennis'
            ? tennisMat
            : leisure.kind === 'basketball'
            ? basketMat
            : leisure.kind === 'playground'
            ? playgroundMat
            : parkMat;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = leisure.kind === 'park' ? -0.16 : 0.02;
        this.scene.add(mesh);
      }
    }

    // 5. Verified Chennai Suburban Railway South Line & Potheri Railway Station (12.82076, 80.03687)
    const railPts = SRM_OSM_RAILWAY_LINE.map(([lat, lng]) => latLngToCampusXZ(lat, lng));
    const ballastGeos: THREE.BufferGeometry[] = [];
    const steelGeos: THREE.BufferGeometry[] = [];

    for (let i = 0; i < railPts.length - 1; i++) {
      const a = railPts[i];
      const b = railPts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1) continue;
      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2;
      const yaw = Math.atan2(dx, dz);

      const bed = new THREE.BoxGeometry(11.5, 0.24, len + 1);
      bed.rotateY(yaw);
      bed.translate(midX, 0.06, midZ);
      ballastGeos.push(bed);

      for (const trackOffset of [-3.4, 0, 3.4]) {
        const rail = new THREE.BoxGeometry(0.42, 0.34, len + 0.5);
        rail.translate(trackOffset, 0.16, 0);
        rail.rotateY(yaw);
        rail.translate(midX, 0, midZ);
        steelGeos.push(rail);
      }
    }

    if (ballastGeos.length > 0) {
      const mergedBallast = mergeGeometries(ballastGeos, false);
      if (mergedBallast) {
        this.scene.add(
          new THREE.Mesh(
            mergedBallast,
            new THREE.MeshStandardMaterial({ color: 0x7c756c, roughness: 0.94 })
          )
        );
      }
      ballastGeos.forEach((g) => g.dispose());
    }
    if (steelGeos.length > 0) {
      const mergedSteel = mergeGeometries(steelGeos, false);
      if (mergedSteel) {
        this.scene.add(
          new THREE.Mesh(
            mergedSteel,
            new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.65 })
          )
        );
      }
      steelGeos.forEach((g) => g.dispose());
    }

    // Potheri Railway Station platform & canopy at exact OSM coordinate
    const stnXZ = latLngToCampusXZ(12.82076, 80.03687);
    const stnAngle = Math.atan2(
      railPts[railPts.length - 1].x - railPts[0].x,
      railPts[railPts.length - 1].z - railPts[0].z
    );
    const stnGroup = new THREE.Group();
    stnGroup.position.set(stnXZ.x, 0, stnXZ.z);
    stnGroup.rotation.y = stnAngle;

    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(16, 1.35, 130),
      new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.85 })
    );
    platform.position.y = 0.68;
    stnGroup.add(platform);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.38, 86),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.58 })
    );
    canopy.position.y = 4.6;
    stnGroup.add(canopy);
    this.scene.add(stnGroup);

    const stnLabel = createLandmarkLabelSprite('RAIL', 'Potheri Railway Station', '#475569');
    stnLabel.position.set(stnXZ.x, 16, stnXZ.z);
    stnLabel.userData = { isPrimary: true };
    this.scene.add(stnLabel);
    this.labelSprites.push(stnLabel);
  }

  private buildOsmRoadNetwork(maxAniso: number): void {
    // 1. Batch-merge all 142 verified OpenStreetMap roadways by road class for ultra-fast rendering
    const trunkGeos: THREE.BufferGeometry[] = [];
    const campusRoadGeos: THREE.BufferGeometry[] = [];
    const footwayGeos: THREE.BufferGeometry[] = [];

    for (const way of SRM_OSM_ROADS) {
      const pts = way.waypoints.map(([lat, lng]) => latLngToCampusXZ(lat, lng));
      const isTrunk = way.highway === 'trunk';
      const isFoot = way.highway === 'footway';
      const w = isTrunk ? 13.5 : isFoot ? 2.6 : Math.max(5.5, way.widthM);
      const yPos = isTrunk ? 0.06 : isFoot ? 0.04 : 0.05;

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.8) continue;

        const midX = (a.x + b.x) / 2;
        const midZ = (a.z + b.z) / 2;
        const yaw = Math.atan2(dx, dz);

        const slab = new THREE.BoxGeometry(w, 0.14, segLen + w * 0.42);
        slab.rotateY(yaw);
        slab.translate(midX, yPos, midZ);

        if (isTrunk) trunkGeos.push(slab);
        else if (isFoot) footwayGeos.push(slab);
        else campusRoadGeos.push(slab);
      }
    }

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.84, metalness: 0.05 });
    const baseRoadMat = new THREE.MeshStandardMaterial({ color: 0x424852, roughness: 0.86, metalness: 0.04 });
    const footMat = new THREE.MeshStandardMaterial({ color: 0xd1c8b6, roughness: 0.9 });
    this.roadMaterials.push(trunkMat, baseRoadMat);

    const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      if (merged) {
        const mesh = new THREE.Mesh(merged, mat);
        mesh.receiveShadow = !this.isSoftwareGl;
        this.scene.add(mesh);
      }
      geos.forEach((g) => g.dispose());
    };

    addMerged(trunkGeos, trunkMat);
    addMerged(campusRoadGeos, baseRoadMat);
    addMerged(footwayGeos, footMat);

    // 2. Overlay the 8 traffic-monitored SRM KTR corridors with crisp lane markings & click inspection
    const crosswalkMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.78 });
    const highwayTex = createAsphaltRoadTexture(4, maxAniso);
    const boulevardTex = createAsphaltRoadTexture(2, maxAniso);

    for (const road of SRM_KTR_ROADS) {
      const { points } = getRoadPolylineMeters(road);
      const baseTex = road.lanes >= 4 ? highwayTex : boulevardTex;
      const roadGroup = new THREE.Group();
      roadGroup.userData = { selectKind: 'road', road };

      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 1) continue;

        const midX = (a.x + b.x) / 2;
        const midZ = (a.z + b.z) / 2;
        const yaw = Math.atan2(dx, dz);

        const segTex = baseTex.clone();
        segTex.needsUpdate = true;
        segTex.repeat.set(1, Math.max(1, segLen / 20));
        const segMat = new THREE.MeshStandardMaterial({
          map: segTex,
          roughness: 0.85,
          metalness: 0.04,
        });
        this.roadMaterials.push(segMat);

        const slab = new THREE.Mesh(new THREE.BoxGeometry(road.widthM, 0.14, segLen + 1.0), segMat);
        slab.position.set(midX, 0.09, midZ);
        slab.rotation.y = yaw;
        slab.receiveShadow = !this.isSoftwareGl;
        slab.userData = { selectKind: 'road', road };
        roadGroup.add(slab);
        this.interactables.push(slab);

        if (road.hasCrosswalks && segLen > 24 && i === 0) {
          const cwDist = Math.min(12, segLen * 0.25);
          const cwX = a.x + (dx / segLen) * cwDist;
          const cwZ = a.z + (dz / segLen) * cwDist;
          for (let s = -road.widthM * 0.36; s <= road.widthM * 0.36; s += 1.35) {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 3.0), crosswalkMat);
            stripe.position.set(cwX + Math.cos(yaw) * s, 0.17, cwZ - Math.sin(yaw) * s);
            stripe.rotation.y = yaw;
            roadGroup.add(stripe);
          }
        }
      }

      this.scene.add(roadGroup);
    }

    // 3. Verified OSM Roundabouts (UB Roundabout & Java Roundabout) + Junction Aprons
    const junctionMat = new THREE.MeshStandardMaterial({ color: 0x353b44, roughness: 0.85 });
    this.roadMaterials.push(junctionMat);

    for (const inter of SRM_KTR_INTERSECTIONS) {
      const { x, z } = latLngToCampusXZ(inter.latitude, inter.longitude);
      const radius = inter.controlType === 'roundabout' ? 14.2 : 9.5;
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.4, 0.16, 24), junctionMat);
      pad.position.set(x, 0.09, z);
      pad.receiveShadow = !this.isSoftwareGl;
      this.scene.add(pad);

      if (inter.controlType === 'roundabout') {
        const curbRing = new THREE.Mesh(
          new THREE.CylinderGeometry(7.0, 7.4, 0.46, 24),
          new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.8 })
        );
        curbRing.position.set(x, 0.28, z);
        this.scene.add(curbRing);

        const planter = new THREE.Mesh(
          new THREE.CylinderGeometry(6.0, 6.0, 0.54, 24),
          new THREE.MeshStandardMaterial({ color: 0x5c804d, roughness: 0.9 })
        );
        planter.position.set(x, 0.32, z);
        this.scene.add(planter);
      }
    }
  }

  private buildOsmCampusBuildings(maxAniso: number): void {
    // Shared world-scale facade materials by architectural role (keeps GPU/SwiftShader fast & cohesive)
    const roofWarmMat = new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.86 });
    const roofTowerMat = new THREE.MeshStandardMaterial({ color: 0xc2c8d0, roughness: 0.76 });
    const roofMedicalMat = new THREE.MeshStandardMaterial({ color: 0xc9c5bc, roughness: 0.82 });

    const towerUbMat = new THREE.MeshStandardMaterial({
      map: createWorldScaleFacadeTexture(0xe8e2d5, 0x1e40af, true, maxAniso),
      roughness: 0.42,
      metalness: 0.22,
    });
    const towerTpMat = new THREE.MeshStandardMaterial({
      map: createWorldScaleFacadeTexture(0xdbe3eb, 0x0f766e, true, maxAniso),
      roughness: 0.4,
      metalness: 0.24,
    });
    const academicMat = new THREE.MeshStandardMaterial({
      map: createWorldScaleFacadeTexture(0xe6dfd0, 0x334155, false, maxAniso),
      roughness: 0.58,
      metalness: 0.1,
    });
    const researchMat = new THREE.MeshStandardMaterial({
      map: createWorldScaleFacadeTexture(0xdde4e8, 0x0369a1, false, maxAniso),
      roughness: 0.54,
      metalness: 0.14,
    });
    const hostelMat = new THREE.MeshStandardMaterial({
      map: createWorldScaleFacadeTexture(0xe8dcd0, 0x9a3412, false, maxAniso),
      roughness: 0.62,
      metalness: 0.08,
    });
    const medicalMat = new THREE.MeshStandardMaterial({
      map: createWorldScaleFacadeTexture(0xf2f0eb, 0xb91c1c, false, maxAniso),
      roughness: 0.5,
      metalness: 0.1,
    });
    const pavilionMat = new THREE.MeshStandardMaterial({
      map: createWorldScaleFacadeTexture(0xede6d8, 0x15803d, false, maxAniso),
      roughness: 0.68,
      metalness: 0.06,
    });

    const landmarkByOsmId = new Map<string, CampusBuilding>();
    for (const lm of SRM_KTR_BUILDINGS) {
      if (lm.osmId) landmarkByOsmId.set(lm.osmId, lm);
    }

    // Track extruded centroids to skip duplicate stacked OSM ways (e.g. BEL Lab / SIIC overlap)
    const seenCentroids: Array<{ x: number; z: number }> = [];

    for (const osm of SRM_OSM_BUILDINGS) {
      const cXZ = latLngToCampusXZ(osm.latitude, osm.longitude);
      const isDuplicate = seenCentroids.some(
        (prev) => Math.hypot(prev.x - cXZ.x, prev.z - cXZ.z) < 2.0
      );
      if (isDuplicate) continue;
      seenCentroids.push(cXZ);

      const metadata = landmarkByOsmId.get(osm.osmId) || buildMetadataForOsmBuilding(osm);
      const isTallTower = osm.heightM >= 40;
      const wallMat = isTallTower
        ? osm.osmId === 'way/718914045'
          ? towerUbMat
          : towerTpMat
        : osm.category === 'medical'
        ? medicalMat
        : osm.category === 'hostel'
        ? hostelMat
        : osm.category === 'research'
        ? researchMat
        : osm.category === 'cafeteria' || osm.category === 'landmark'
        ? pavilionMat
        : academicMat;

      const roofMat = isTallTower
        ? roofTowerMat
        : osm.category === 'medical'
        ? roofMedicalMat
        : roofWarmMat;

      const rings = splitClosedRings(osm.polygon);
      for (const ring of rings) {
        const shape = ringToThreeShape(ring);
        if (!shape) continue;

        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: Math.max(4, osm.heightM),
          bevelEnabled: false,
        });
        // Rotate -90° around X so (sx=x, sy=-z, sz=0..h) maps cleanly to world (x, 0..h, z)
        geo.rotateX(-Math.PI / 2);

        const mesh = new THREE.Mesh(geo, [roofMat, wallMat]);
        mesh.position.y = 0.02;
        if (!this.isSoftwareGl) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
        mesh.userData = { selectKind: 'building', building: metadata };
        this.scene.add(mesh);
        this.interactables.push(mesh);

        // Realistic architectural rooftop mechanical penthouse & parapet outline on tall G+15 towers
        if (isTallTower) {
          const edgePts = ring.map(([lat, lng]) => {
            const { x, z } = latLngToCampusXZ(lat, lng);
            return new THREE.Vector3(x, osm.heightM + 0.35, z);
          });
          if (edgePts.length > 0) edgePts.push(edgePts[0].clone());
          this.scene.add(
            new THREE.Line(
              new THREE.BufferGeometry().setFromPoints(edgePts),
              new THREE.LineBasicMaterial({
                color: osm.osmId === 'way/718914045' ? 0x1e40af : 0x0f766e,
              })
            )
          );

          const penthouse = new THREE.Mesh(
            new THREE.BoxGeometry(22, 4.2, 14),
            new THREE.MeshStandardMaterial({ color: 0xd8dee4, roughness: 0.65 })
          );
          penthouse.position.set(cXZ.x, osm.heightM + 2.1, cXZ.z);
          this.scene.add(penthouse);
        }
      }

      // Signature architectural details on iconic OSM footprints
      if (osm.osmId === 'way/64399878') {
        // Dr. T.P. Ganesan Auditorium signature terracotta ribbed dome
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(22, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
          new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.55, metalness: 0.12 })
        );
        dome.scale.set(1.25, 0.72, 0.92);
        dome.position.set(cXZ.x, osm.heightM - 0.5, cXZ.z);
        dome.userData = { selectKind: 'building', building: metadata };
        this.scene.add(dome);
        this.interactables.push(dome);
      } else if (osm.osmId === 'way/64400353' || osm.osmId === 'rel/1330031') {
        // SRM General Hospital illuminated clinical cross beacon on roof
        const crossMat = new THREE.MeshStandardMaterial({
          color: 0xb91c1c,
          emissive: 0x991b1b,
          emissiveIntensity: 0.45,
          roughness: 0.4,
        });
        const crossH = new THREE.Mesh(new THREE.BoxGeometry(10, 2.6, 1.2), crossMat);
        crossH.position.set(cXZ.x, osm.heightM + 4.5, cXZ.z);
        const crossV = new THREE.Mesh(new THREE.BoxGeometry(2.6, 10, 1.2), crossMat);
        crossV.position.set(cXZ.x, osm.heightM + 4.5, cXZ.z);
        this.scene.add(crossH, crossV);
      }
    }

    // Build sculptural point landmarks: SRM Main Arch Gate & UB Clock Tower Monument
    this.buildSculpturalLandmarks();

    // Crisp floating labels on major verified SRM KTR campus landmarks (non-overlapping)
    const labelSpecs: Array<{ id: string; accent: string; yOffset?: number; isPrimary?: boolean }> = [
      { id: 'srm_main_arch_gate', accent: '#1d4ed8', yOffset: 16, isPrimary: true },
      { id: 'srm_hotel', accent: '#c2410c', yOffset: 14, isPrimary: true },
      { id: 'srm_central_library', accent: '#1e40af', yOffset: 12, isPrimary: false },
      { id: 'srm_university_building', accent: '#1e3a8a', yOffset: 10, isPrimary: true },
      { id: 'srm_royal_inn_ladies_pg', accent: '#d946ef', yOffset: 12, isPrimary: false },
      { id: 'srm_tech_park', accent: '#0f766e', yOffset: 12, isPrimary: true },
      { id: 'srm_tech_park_2', accent: '#0369a1', yOffset: 22, isPrimary: false },
      { id: 'srm_tp_ganesan_auditorium', accent: '#9a3412', yOffset: 16, isPrimary: true },
      { id: 'srm_pharmacy_college', accent: '#16a34a', yOffset: 14, isPrimary: false },
      { id: 'srm_dental_college', accent: '#0891b2', yOffset: 14, isPrimary: false },
      { id: 'srm_nursing_college', accent: '#0284c7', yOffset: 14, isPrimary: false },
      { id: 'srm_java_green', accent: '#15803d', yOffset: 16, isPrimary: true },
      { id: 'srm_medical_hospital', accent: '#b91c1c', yOffset: 16, isPrimary: true },
      { id: 'srm_medical_college', accent: '#0e7490', yOffset: 14, isPrimary: false },
      { id: 'srm_aerospace_hangar', accent: '#2563eb', yOffset: 10, isPrimary: false },
      { id: 'srm_main_block', accent: '#1e3a8a', yOffset: 14, isPrimary: true },
      { id: 'srm_mens_hostel_enclave', accent: '#7c2d12', yOffset: 14, isPrimary: false },
      { id: 'srm_womens_hostel_enclave', accent: '#6d28d9', yOffset: 14, isPrimary: false },
      { id: 'srm_sports_ground', accent: '#15803d', yOffset: 14, isPrimary: false },
    ];

    const byId = new Map(SRM_KTR_BUILDINGS.map((b) => [b.id, b]));
    for (const spec of labelSpecs) {
      const b = byId.get(spec.id);
      if (!b) continue;
      const { x, z } = latLngToCampusXZ(b.latitude, b.longitude);
      const label = createLandmarkLabelSprite(b.code, b.name, spec.accent);
      label.position.set(x, Math.max(12, b.heightM + (spec.yOffset ?? 10)), z);
      label.userData = { isPrimary: spec.isPrimary ?? false };
      this.scene.add(label);
      this.labelSprites.push(label);
    }
  }

  private buildSculpturalLandmarks(): void {
    const byId = new Map(SRM_KTR_BUILDINGS.map((b) => [b.id, b]));

    // 1. SRM Main Arch Gate (spanning N-S across the E-W Main Boulevard at 12.82306, 80.04105)
    const gate = byId.get('srm_main_arch_gate');
    if (gate) {
      const { x, z } = latLngToCampusXZ(gate.latitude, gate.longitude);
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.rotation.y = Math.PI / 2;

      const stoneMat = new THREE.MeshStandardMaterial({ color: 0xebe4d4, roughness: 0.72 });
      const blueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.2 });

      for (const px of [-7.5, 7.5]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(3.2, gate.heightM, 3.6), stoneMat);
        pylon.position.set(px, gate.heightM / 2, 0);
        pylon.userData = { selectKind: 'building', building: gate };
        group.add(pylon);
        this.interactables.push(pylon);
      }

      const beam = new THREE.Mesh(new THREE.BoxGeometry(18.5, 2.4, 3.4), stoneMat);
      beam.position.set(0, gate.heightM - 1.2, 0);
      beam.userData = { selectKind: 'building', building: gate };
      group.add(beam);
      this.interactables.push(beam);

      const frieze = new THREE.Mesh(new THREE.BoxGeometry(16.5, 1.0, 3.6), blueMat);
      frieze.position.set(0, gate.heightM - 1.2, 0);
      group.add(frieze);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.0, 2.6), stoneMat);
      cabin.position.set(-4.2, 1.5, 2.2);
      group.add(cabin);

      this.scene.add(group);
    }

    // 2. UB Roundabout & Clock Tower Monument (12.82297, 80.04278)
    const clock = byId.get('srm_clock_tower');
    if (clock) {
      const { x, z } = latLngToCampusXZ(clock.latitude, clock.longitude);
      const group = new THREE.Group();
      group.position.set(x, 0, z);

      const stoneMat = new THREE.MeshStandardMaterial({ color: 0xf0e9da, roughness: 0.72 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.55 });
      const dialMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 });

      const base = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.6, 4.2, 8), stoneMat);
      base.position.y = 2.1;
      base.userData = { selectKind: 'building', building: clock };
      group.add(base);
      this.interactables.push(base);

      const shaft = new THREE.Mesh(new THREE.BoxGeometry(4.2, 13.0, 4.2), stoneMat);
      shaft.position.y = 10.6;
      shaft.userData = { selectKind: 'building', building: clock };
      group.add(shaft);
      this.interactables.push(shaft);

      for (const [dx, dz, rotY] of [
        [0, 2.16, 0],
        [0, -2.16, Math.PI],
        [2.16, 0, Math.PI / 2],
        [-2.16, 0, -Math.PI / 2],
      ]) {
        const dial = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.14, 16), dialMat);
        dial.rotation.x = Math.PI / 2;
        dial.rotation.z = rotY;
        dial.position.set(dx, 14.8, dz);
        group.add(dial);
      }

      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.5, 4.8, 8), goldMat);
      spire.position.y = 19.8;
      group.add(spire);

      this.scene.add(group);
    }
  }

  private buildInstancedVegetationAndStreetlights(): void {
    const rand = mulberry32(8821);

    // Build exclusion zones from all 76 OSM buildings, 4 water bodies, and sports courts
    const buildingRingsXZ: Array<{
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
      ring: Array<{ x: number; z: number }>;
    }> = [];

    const registerExclusionRings = (poly: Array<[number, number]>, pad = 4) => {
      for (const ring of splitClosedRings(poly)) {
        const pts = ring.map(([lat, lng]) => latLngToCampusXZ(lat, lng));
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.z < minZ) minZ = p.z;
          if (p.z > maxZ) maxZ = p.z;
        }
        buildingRingsXZ.push({
          minX: minX - pad,
          maxX: maxX + pad,
          minZ: minZ - pad,
          maxZ: maxZ + pad,
          ring: pts,
        });
      }
    };

    for (const b of SRM_OSM_BUILDINGS) registerExclusionRings(b.polygon, 5);
    for (const w of SRM_OSM_WATER) registerExclusionRings(w.polygon, 8);
    for (const l of SRM_OSM_LEISURE) {
      if (l.kind === 'tennis' || l.kind === 'basketball') {
        registerExclusionRings(l.polygon, 4);
      }
    }

    const campusBoundaryXZ = SRM_CAMPUS_BOUNDARY_POLYGON.map(([lat, lng]) => latLngToCampusXZ(lat, lng));

    const roadSamples: Array<{ x: number; z: number; halfW: number }> = [];
    for (const road of SRM_KTR_ROADS) {
      const { points } = getRoadPolylineMeters(road);
      for (let i = 0; i < points.length - 1; i++) {
        const steps = Math.max(2, Math.ceil(Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z) / 14));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          roadSamples.push({
            x: points[i].x + (points[i + 1].x - points[i].x) * t,
            z: points[i].z + (points[i + 1].z - points[i].z) * t,
            halfW: road.widthM * 0.5 + 6,
          });
        }
      }
    }

    const treePositions: Array<{ x: number; z: number; scale: number; rot: number; tint: number }> = [];
    const maxTrees = this.isSoftwareGl ? 240 : 380;

    for (let attempt = 0; attempt < 2200 && treePositions.length < maxTrees; attempt++) {
      const tx = -720 + rand() * 1450;
      const tz = -520 + rand() * 980;

      // Focus trees predominantly inside or along the SRMIST campus boundary
      if (!pointInRingXZ(tx, tz, campusBoundaryXZ) && rand() > 0.14) continue;

      let blocked = false;
      for (const box of buildingRingsXZ) {
        if (tx >= box.minX && tx <= box.maxX && tz >= box.minZ && tz <= box.maxZ) {
          if (pointInRingXZ(tx, tz, box.ring) || (box.maxX - box.minX < 90 && box.maxZ - box.minZ < 90)) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;

      for (const rs of roadSamples) {
        if (Math.hypot(tx - rs.x, tz - rs.z) < rs.halfW) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      treePositions.push({
        x: tx,
        z: tz,
        scale: 0.85 + rand() * 0.45,
        rot: rand() * Math.PI * 2,
        tint: rand(),
      });
    }

    if (treePositions.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 4.6, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5344, roughness: 0.92 });
      const canopyGeo = new THREE.DodecahedronGeometry(3.6, 1);
      const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
      const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treePositions.length);
      const color = new THREE.Color();

      treePositions.forEach((tp, idx) => {
        this.scratchDummy.position.set(tp.x, 2.3 * tp.scale, tp.z);
        this.scratchDummy.rotation.set(0, tp.rot, 0);
        this.scratchDummy.scale.set(tp.scale, tp.scale, tp.scale);
        this.scratchDummy.updateMatrix();
        trunks.setMatrixAt(idx, this.scratchDummy.matrix);

        this.scratchDummy.position.set(tp.x, 5.9 * tp.scale, tp.z);
        this.scratchDummy.scale.set(tp.scale * 1.18, tp.scale * 0.88, tp.scale * 1.18);
        this.scratchDummy.updateMatrix();
        canopies.setMatrixAt(idx, this.scratchDummy.matrix);

        color.setHSL(0.29 + tp.tint * 0.06, 0.42, 0.19 + tp.tint * 0.1);
        canopies.setColorAt(idx, color);
      });

      trunks.instanceMatrix.needsUpdate = true;
      canopies.instanceMatrix.needsUpdate = true;
      if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      canopies.computeBoundingSphere();
      this.scene.add(trunks, canopies);
    }

    // Instanced campus LED streetlights along verified monitored roadways
    const lampPosts: Array<{ x: number; z: number; yaw: number }> = [];
    for (const road of SRM_KTR_ROADS) {
      const { points } = getRoadPolylineMeters(road);
      const interval = Math.max(26, road.streetlightsIntervalM);
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        const count = Math.floor(len / interval);
        const yaw = Math.atan2(dx, dz);
        const sideOffset = road.widthM / 2 + 1.6;
        const rx = Math.cos(yaw) * sideOffset;
        const rz = -Math.sin(yaw) * sideOffset;

        for (let k = 1; k <= count; k++) {
          const t = k / (count + 1);
          const side = k % 2 === 0 ? 1 : -1;
          lampPosts.push({
            x: a.x + dx * t + rx * side,
            z: a.z + dz * t + rz * side,
            yaw,
          });
        }
      }
    }

    if (lampPosts.length > 0) {
      const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.6, 6);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.6 });
      const headGeo = new THREE.BoxGeometry(0.9, 0.22, 0.4);

      const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPosts.length);
      const heads = new THREE.InstancedMesh(headGeo, this.lampBulbMaterial, lampPosts.length);

      lampPosts.forEach((lp, idx) => {
        this.scratchDummy.position.set(lp.x, 3.8, lp.z);
        this.scratchDummy.rotation.set(0, lp.yaw, 0);
        this.scratchDummy.scale.set(1, 1, 1);
        this.scratchDummy.updateMatrix();
        poles.setMatrixAt(idx, this.scratchDummy.matrix);

        this.scratchDummy.position.set(lp.x, 7.65, lp.z);
        this.scratchDummy.updateMatrix();
        heads.setMatrixAt(idx, this.scratchDummy.matrix);
      });
      poles.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
      poles.computeBoundingSphere();
      heads.computeBoundingSphere();
      this.scene.add(poles, heads);
    }
  }

  private buildRainSystem(): void {
    const count = this.isSoftwareGl ? 180 : 650;
    const dropGeo = new THREE.CylinderGeometry(0.05, 0.05, 4.5, 4);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.42,
    });
    this.rainMesh = new THREE.InstancedMesh(dropGeo, dropMat, count);
    this.rainMesh.visible = false;
    const rand = mulberry32(5512);
    for (let i = 0; i < count; i++) {
      this.rainDrops.push({
        x: -600 + rand() * 1200,
        y: rand() * 160,
        z: -420 + rand() * 900,
        speed: 55 + rand() * 30,
      });
    }
    this.scene.add(this.rainMesh);
  }

  public setLabelsVisible(visible: boolean): void {
    this.labelsExplicitlyVisible = visible;
    for (const s of this.labelSprites) {
      s.visible = visible;
    }
  }

  public applyWeatherPreset(preset: WeatherVisualPreset): void {
    const theme = WEATHER_THEMES[preset] || WEATHER_THEMES.day;
    this.scene.background = new THREE.Color(theme.skyHex);
    this.fog.color.setHex(theme.fogHex);
    this.fog.density = theme.fogDensity;

    this.sunLight.color.setHex(theme.sunHex);
    this.sunLight.intensity = theme.sunIntensity;
    this.sunLight.position.set(...theme.sunPosition);

    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity;

    this.renderer.toneMappingExposure = theme.exposure;
    this.lampBulbMaterial.emissiveIntensity = theme.lampEmissiveIntensity;

    for (const mat of this.roadMaterials) {
      mat.roughness = theme.roadRoughness;
      mat.metalness = theme.roadMetalness;
    }

    this.rainIntensity = theme.rainIntensity;
    if (this.rainMesh) {
      this.rainMesh.visible = theme.rainIntensity > 0;
    }
  }

  public setCameraPreset(preset: CampusCameraViewPreset): void {
    const cfg = CAMERA_PRESETS[preset];
    if (!cfg) return;
    this.activeCameraTransition = {
      goalPos: new THREE.Vector3(...cfg.pos),
      goalTarget: new THREE.Vector3(...cfg.target),
    };
  }

  public focusOnCoordinate(lat: number, lng: number, distanceM = 110, elevationM = 62): void {
    const { x, z } = latLngToCampusXZ(lat, lng);
    // Maintain North-Up alignment (camera positioned directly south at z + distanceM looking north at z)
    this.activeCameraTransition = {
      goalPos: new THREE.Vector3(x, elevationM, z + distanceM),
      goalTarget: new THREE.Vector3(x, 10, z),
    };
    this.buildingHighlightMesh.position.set(x, 0.42, z);
    this.buildingHighlightMesh.scale.set(22, 22, 1);
    this.buildingHighlightMesh.visible = true;
  }

  public focusOnCameraPov(camera: PublicCampusCameraRecord): void {
    const { x, z } = latLngToCampusXZ(camera.latitude, camera.longitude);
    const rad = THREE.MathUtils.degToRad(camera.orientationDeg);
    const fwdX = Math.sin(rad);
    const fwdZ = -Math.cos(rad);
    this.activeCameraTransition = {
      goalPos: new THREE.Vector3(x - fwdX * 10, camera.mountingHeightM + 8, z - fwdZ * 10),
      goalTarget: new THREE.Vector3(x + fwdX * 45, 2, z + fwdZ * 45),
    };
  }

  public syncCameras(cameras: PublicCampusCameraRecord[]): void {
    this.interactables = this.interactables.filter((o) => o.userData?.selectKind !== 'camera');
    while (this.cameraActorsGroup.children.length > 0) {
      this.cameraActorsGroup.remove(this.cameraActorsGroup.children[0]);
    }

    for (const cam of cameras) {
      const { x, z } = latLngToCampusXZ(cam.latitude, cam.longitude);
      const group = new THREE.Group();
      group.position.set(x, 0, z);

      const statusHex =
        cam.status === 'ONLINE'
          ? cam.isTestVideo
            ? 0x0284c7
            : 0x059669
          : cam.status === 'STALE'
          ? 0xd97706
          : 0x64748b;

      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.24, cam.mountingHeightM, 8),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 })
      );
      mast.position.y = cam.mountingHeightM / 2;
      mast.userData = { selectKind: 'camera', camera: cam };
      group.add(mast);
      this.interactables.push(mast);

      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.95, 2.3),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
      );
      housing.position.y = cam.mountingHeightM + 0.4;
      housing.rotation.y = THREE.MathUtils.degToRad(-cam.orientationDeg);
      housing.userData = { selectKind: 'camera', camera: cam };
      group.add(housing);
      this.interactables.push(housing);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 10, 10),
        new THREE.MeshStandardMaterial({
          color: statusHex,
          emissive: statusHex,
          emissiveIntensity: cam.status === 'ONLINE' ? 1.1 : 0.35,
        })
      );
      beacon.position.y = cam.mountingHeightM + 1.35;
      beacon.userData = { selectKind: 'camera', camera: cam };
      group.add(beacon);
      this.interactables.push(beacon);

      const coneLen = 30;
      const coneGeo = new THREE.ConeGeometry(9.0, coneLen, 4, 1, true);
      coneGeo.translate(0, -coneLen / 2, 0);
      coneGeo.rotateX(Math.PI / 2);
      const cone = new THREE.Mesh(
        coneGeo,
        new THREE.MeshBasicMaterial({
          color: statusHex,
          transparent: true,
          opacity: cam.status === 'ONLINE' ? 0.24 : 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      cone.position.y = cam.mountingHeightM;
      cone.rotation.y = THREE.MathUtils.degToRad(-cam.orientationDeg);
      cone.rotation.x = THREE.MathUtils.degToRad(-12);
      group.add(cone);

      this.cameraActorsGroup.add(group);
    }
  }

  public syncVehicles(vehicles: SynchronizedVehicleState[]): void {
    const incomingIds = new Set(vehicles.map((v) => v.vehicle_id));

    for (const [id, handle] of this.vehicleHandles.entries()) {
      if (!incomingIds.has(id)) {
        this.vehiclesGroup.remove(handle.group);
        this.interactables = this.interactables.filter(
          (o) => o.userData?.vehicle?.vehicle_id !== id
        );
        this.vehicleHandles.delete(id);
      }
    }

    for (const v of vehicles) {
      const colorHex =
        v.provenance_state === 'SIMULATION'
          ? 0xd97706
          : v.provenance_state === 'STALE'
          ? 0x64748b
          : v.provenance_state === 'DEMO'
          ? 0x0284c7
          : 0x059669;

      const targetYaw = -THREE.MathUtils.degToRad(v.heading);
      const existing = this.vehicleHandles.get(v.vehicle_id);
      if (existing) {
        existing.vehicle = v;
        existing.targetPos.set(v.campus_x, 0.16, v.campus_z);
        existing.targetYaw = targetYaw;
        (existing.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
        existing.group.traverse((child) => {
          child.userData = { selectKind: 'vehicle', vehicle: v };
        });
      } else {
        const { group, ringMesh } = createVehicleMesh(v.vehicle_type, colorHex);
        group.position.set(v.campus_x, 0.16, v.campus_z);
        group.rotation.y = targetYaw;
        group.traverse((child) => {
          child.userData = { selectKind: 'vehicle', vehicle: v };
          if (child instanceof THREE.Mesh) {
            this.interactables.push(child);
          }
        });
        this.vehiclesGroup.add(group);
        this.vehicleHandles.set(v.vehicle_id, {
          group,
          ringMesh,
          vehicle: v,
          targetPos: new THREE.Vector3(v.campus_x, 0.16, v.campus_z),
          targetYaw,
        });
      }
    }
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.scratchMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.scratchMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.scratchRaycaster.setFromCamera(this.scratchMouse, this.camera);
    const hits = this.scratchRaycaster.intersectObjects(this.interactables, false);
    if (hits.length === 0) {
      this.buildingHighlightMesh.visible = false;
      this.onSelect({ kind: 'none' });
      return;
    }

    const ud = hits[0].object.userData;
    if (ud?.selectKind === 'vehicle' && ud.vehicle) {
      this.onSelect({ kind: 'vehicle', vehicle: ud.vehicle });
    } else if (ud?.selectKind === 'camera' && ud.camera) {
      const { x, z } = latLngToCampusXZ(ud.camera.latitude, ud.camera.longitude);
      this.buildingHighlightMesh.position.set(x, 0.42, z);
      this.buildingHighlightMesh.scale.set(10, 10, 1);
      this.buildingHighlightMesh.visible = true;
      this.onSelect({ kind: 'camera', camera: ud.camera });
    } else if (ud?.selectKind === 'building' && ud.building) {
      const b = ud.building as CampusBuilding;
      const { x, z } = latLngToCampusXZ(b.latitude, b.longitude);
      const r = Math.max(18, Math.max(b.widthM, b.depthM) * 0.55);
      this.buildingHighlightMesh.position.set(x, 0.42, z);
      this.buildingHighlightMesh.scale.set(r, r, 1);
      this.buildingHighlightMesh.visible = true;
      this.onSelect({ kind: 'building', building: b });
    } else if (ud?.selectKind === 'road' && ud.road) {
      this.buildingHighlightMesh.visible = false;
      this.onSelect({ kind: 'road', road: ud.road });
    }
  };

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth);
    const height = Math.max(240, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!this.isSoftwareGl) {
      this.pendingRaf = window.requestAnimationFrame(cb);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.pendingTimer = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const res = gl.clientWaitSync(sync, 0, 0);
      if (res === gl.WAIT_FAILED || res !== gl.TIMEOUT_EXPIRED) {
        gl.deleteSync(sync);
        this.pendingTimer = window.setTimeout(cb, 80);
      } else {
        this.pendingTimer = window.setTimeout(poll, 16);
      }
    };
    this.pendingTimer = window.setTimeout(poll, 16);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.lastTickMs) / 1000);
      this.lastTickMs = now;

      if (this.activeCameraTransition) {
        const k = 1 - Math.exp(-9.5 * dt);
        this.camera.position.lerp(this.activeCameraTransition.goalPos, k);
        this.controls.target.lerp(this.activeCameraTransition.goalTarget, k);
        if (
          this.camera.position.distanceTo(this.activeCameraTransition.goalPos) < 1.2 &&
          this.controls.target.distanceTo(this.activeCameraTransition.goalTarget) < 1.2
        ) {
          this.camera.position.copy(this.activeCameraTransition.goalPos);
          this.controls.target.copy(this.activeCameraTransition.goalTarget);
          this.activeCameraTransition = null;
        }
      }

      const vAlpha = 1 - Math.exp(-8.5 * dt);
      for (const handle of this.vehicleHandles.values()) {
        handle.group.position.lerp(handle.targetPos, vAlpha);
        let deltaYaw = handle.targetYaw - handle.group.rotation.y;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
        handle.group.rotation.y += deltaYaw * vAlpha;
      }

      if (this.rainMesh && this.rainIntensity > 0) {
        for (let i = 0; i < this.rainDrops.length; i++) {
          const drop = this.rainDrops[i];
          drop.y -= drop.speed * (0.7 + this.rainIntensity * 0.6) * dt;
          if (drop.y < 0) drop.y = 155;
          this.scratchDummy.position.set(drop.x, drop.y, drop.z);
          this.scratchDummy.rotation.set(0, 0, 0.08);
          this.scratchDummy.scale.set(1, 0.8 + this.rainIntensity * 0.7, 1);
          this.scratchDummy.updateMatrix();
          this.rainMesh.setMatrixAt(i, this.scratchDummy.matrix);
        }
        this.rainMesh.instanceMatrix.needsUpdate = true;
      }

      if (this.labelsExplicitlyVisible) {
        const camPos = this.camera.position;
        for (const sprite of this.labelSprites) {
          const d = sprite.position.distanceTo(camPos);
          const isPrimary = sprite.userData?.isPrimary;
          sprite.visible = isPrimary ? d < 2200 : d < 950;
        }
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.afterDraw(tick);
    };

    tick();
  }

  public dispose(): void {
    this.disposed = true;
    if (this.pendingRaf !== null) window.cancelAnimationFrame(this.pendingRaf);
    if (this.pendingTimer !== null) window.clearTimeout(this.pendingTimer);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.controls.dispose();
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
