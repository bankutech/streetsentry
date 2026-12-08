import React, { useMemo } from 'react';
import { Compass, Maximize2, Minimize2, MapPin } from 'lucide-react';
import {
  CampusBuilding,
  latLngToCampusXZ,
  SRM_KTR_BUILDINGS,
} from '../datascience/srmCampusData';
import {
  SRM_CAMPUS_BOUNDARY_POLYGON,
  SRM_OSM_BUILDINGS,
  SRM_OSM_LEISURE,
  SRM_OSM_RAILWAY_LINE,
  SRM_OSM_ROADS,
  SRM_OSM_WATER,
} from '../datascience/srmCampusOsmGeometry';
import type {
  PublicCampusCameraRecord,
  SynchronizedVehicleState,
} from '../datascience/campusTrafficEngine';

interface SrmCampusMinimapProps {
  cameras: PublicCampusCameraRecord[];
  vehicles: SynchronizedVehicleState[];
  selectedBuildingId?: string | null;
  expanded: boolean;
  onToggleExpand: () => void;
  onSelectBuilding: (building: CampusBuilding) => void;
  onSelectCoordinate: (lat: number, lng: number, label: string) => void;
}

/** Split multi-ring OSM polygon arrays whenever a vertex closes back on the start of its ring. */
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

// Fixed North-Up conformal metric bounds covering SRMIST KTR, GST Road (NH32), Potheri Station, West Lake, and East Reservoir.
// 2024m width / 440px = 4.60 m/px; 1288m height / 280px = 4.60 m/px (1:1 uniform isometric scale, zero distortion).
const VIEW_MIN_X = -880;
const VIEW_MAX_X = 1144;
const VIEW_MIN_Z = -500; // North (-Z)
const VIEW_MAX_Z = 788;  // South (+Z)
const SVG_W = 440;
const SVG_H = 280;

function projectToSvg(lat: number, lng: number): [number, number] {
  const { x, z } = latLngToCampusXZ(lat, lng);
  const sx = ((x - VIEW_MIN_X) / (VIEW_MAX_X - VIEW_MIN_X)) * SVG_W;
  const sy = ((z - VIEW_MIN_Z) / (VIEW_MAX_Z - VIEW_MIN_Z)) * SVG_H;
  return [Number(sx.toFixed(1)), Number(sy.toFixed(1))];
}

function ringToSvgPoints(ring: Array<[number, number]>): string {
  return ring.map(([lat, lng]) => projectToSvg(lat, lng).join(',')).join(' ');
}

function buildingFillColor(category: string, isSelected: boolean): string {
  if (isSelected) return '#1d4ed8';
  switch (category) {
    case 'medical':
      return '#b91c1c';
    case 'administrative':
      return '#1e3a8a';
    case 'auditorium':
      return '#9a3412';
    case 'hostel':
      return '#92400e';
    case 'cafeteria':
      return '#15803d';
    case 'research':
      return '#0e7490';
    default:
      return '#57534e';
  }
}

const KEY_LABELS: Array<{ id: string; short: string; lat: number; lng: number }> = [
  { id: 'srm_main_arch_gate', short: 'Arch Gate', lat: 12.82312, lng: 80.04105 },
  { id: 'srm_hotel', short: 'SRM Hotel', lat: 12.82381, lng: 80.04159 },
  { id: 'srm_central_library', short: 'Library', lat: 12.82357, lng: 80.04207 },
  { id: 'srm_university_building', short: 'UB (G+15)', lat: 12.82344, lng: 80.04236 },
  { id: 'srm_royal_inn_ladies_pg', short: 'Royal Inn PG', lat: 12.82165, lng: 80.04250 },
  { id: 'srm_tech_park', short: 'Tech Park', lat: 12.82465, lng: 80.04533 },
  { id: 'srm_tp_ganesan_auditorium', short: 'TPG Audi', lat: 12.82477, lng: 80.04679 },
  { id: 'srm_pharmacy_college', short: 'Pharmacy', lat: 12.82588, lng: 80.04346 },
  { id: 'srm_dental_college', short: 'Dental', lat: 12.82523, lng: 80.04768 },
  { id: 'srm_nursing_college', short: 'Nursing', lat: 12.82481, lng: 80.04945 },
  { id: 'srm_java_green', short: 'Java', lat: 12.82331, lng: 80.04445 },
  { id: 'srm_medical_hospital', short: 'SRM Hospital', lat: 12.82305, lng: 80.04865 },
  { id: 'srm_medical_college', short: 'Med College', lat: 12.82071, lng: 80.04811 },
  { id: 'srm_mens_hostel_enclave', short: 'Hostels', lat: 12.82160, lng: 80.04365 },
  { id: 'srm_aerospace_hangar', short: 'Aerospace', lat: 12.82017, lng: 80.04016 },
  { id: 'srm_main_block', short: 'Main Block', lat: 12.82055, lng: 80.03915 },
];

export const SrmCampusMinimap: React.FC<SrmCampusMinimapProps> = ({
  cameras,
  vehicles,
  selectedBuildingId,
  expanded,
  onToggleExpand,
  onSelectBuilding,
  onSelectCoordinate,
}) => {
  const staticGeometry = useMemo(() => {
    const boundaryPts = ringToSvgPoints(SRM_CAMPUS_BOUNDARY_POLYGON);

    const waterRings = SRM_OSM_WATER.flatMap((w) =>
      splitClosedRings(w.polygon).map((ring, idx) => ({
        key: `${w.osmId}_${idx}`,
        name: w.name,
        points: ringToSvgPoints(ring),
      }))
    );

    const leisureRings = SRM_OSM_LEISURE.flatMap((l) =>
      splitClosedRings(l.polygon).map((ring, idx) => ({
        key: `${l.osmId}_${idx}`,
        kind: l.kind,
        points: ringToSvgPoints(ring),
      }))
    );

    const roads = SRM_OSM_ROADS.map((r) => ({
      key: r.osmId,
      highway: r.highway,
      points: ringToSvgPoints(r.waypoints),
    }));

    const railPoints = ringToSvgPoints(SRM_OSM_RAILWAY_LINE);
    const potheriStationPt = projectToSvg(12.82076, 80.03687);
    const potheriLakePt = projectToSvg(12.8172, 80.0456);
    const westLakePt = projectToSvg(12.8222, 80.0401);
    const eastResPt = projectToSvg(12.8235, 80.0528);
    const nh32ShieldPt = projectToSvg(12.8238, 80.0393);

    const byOsmId = new Map(SRM_KTR_BUILDINGS.map((b) => [b.osmId, b]));
    const buildings = SRM_OSM_BUILDINGS.flatMap((b) =>
      splitClosedRings(b.polygon).map((ring, idx) => ({
        key: `${b.osmId}_${idx}`,
        osmId: b.osmId,
        name: b.name,
        category: b.category,
        lat: b.latitude,
        lng: b.longitude,
        points: ringToSvgPoints(ring),
        landmark: byOsmId.get(b.osmId) || null,
      }))
    );

    const labels = KEY_LABELS.map((lbl) => {
      const landmark = SRM_KTR_BUILDINGS.find((b) => b.id === lbl.id) || null;
      const lat = landmark ? landmark.latitude : lbl.lat;
      const lng = landmark ? landmark.longitude : lbl.lng;
      const [x, y] = projectToSvg(lat, lng);
      return { ...lbl, lat, lng, x, y, landmark };
    });

    return {
      boundaryPts,
      waterRings,
      leisureRings,
      roads,
      railPoints,
      potheriStationPt,
      potheriLakePt,
      westLakePt,
      eastResPt,
      nh32ShieldPt,
      buildings,
      labels,
    };
  }, []);

  const widthClass = expanded ? 'w-[360px] sm:w-[410px]' : 'w-[248px]';

  return (
    <div
      className={`pointer-events-auto bg-[#fcfbf8] border border-[#dcd5c7] transition-all ${widthClass}`}
      aria-label="SRM KTR 2D OpenStreetMap GIS Minimap"
    >
      <div className="px-2.5 py-1.5 border-b border-[#e5dec0] bg-[#f7f4ec] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Compass className="w-3.5 h-3.5 text-blue-700 shrink-0" />
          <span className="font-mono text-[10px] font-bold uppercase tracking-wide text-stone-800 truncate">
            OSM GIS Map · North Up
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleExpand}
          className="p-0.5 text-stone-600 hover:text-stone-900 border border-[#dcd5c7] bg-[#fcfbf8]"
          aria-label={expanded ? 'Collapse 2D GIS map' : 'Expand 2D GIS map'}
          title={expanded ? 'Collapse 2D GIS map' : 'Expand 2D GIS map'}
        >
          {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
      </div>

      <div className="relative bg-[#f2eee4]">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block"
          role="img"
          aria-label="OpenStreetMap vector layout of SRMIST Kattankulathur campus"
        >
          {/* Base surrounding land */}
          <rect x={0} y={0} width={SVG_W} height={SVG_H} fill="#efeae0" />

          {/* Exact OSM SRMIST Campus Boundary (way/35460706) */}
          <polygon
            points={staticGeometry.boundaryPts}
            fill="#dfe8d5"
            stroke="#6f875e"
            strokeWidth={1.2}
            strokeDasharray="3 2"
          />

          {/* Verified OSM Water Bodies (West Lake, Potheri Lake, East Reservoir) */}
          {staticGeometry.waterRings.map((w) => (
            <polygon
              key={w.key}
              points={w.points}
              fill="#9ec5ea"
              stroke="#4386bf"
              strokeWidth={1}
            />
          ))}

          {/* Verified OSM Parks & Sports Courts */}
          {staticGeometry.leisureRings.map((l) => (
            <polygon
              key={l.key}
              points={l.points}
              fill={
                l.kind === 'tennis' || l.kind === 'basketball'
                  ? '#c97b54'
                  : '#c8dab6'
              }
              stroke="#8aa376"
              strokeWidth={0.5}
              opacity={0.85}
            />
          ))}

          {/* Chennai Suburban Railway Line (West of GST Road) */}
          <polyline
            points={staticGeometry.railPoints}
            fill="none"
            stroke="#57534e"
            strokeWidth={2.2}
          />
          <polyline
            points={staticGeometry.railPoints}
            fill="none"
            stroke="#fafaf9"
            strokeWidth={1.1}
            strokeDasharray="4 4"
          />

          {/* All 142 Verified OSM Roadways */}
          {staticGeometry.roads.map((r) => (
            <polyline
              key={r.key}
              points={r.points}
              fill="none"
              stroke={
                r.highway === 'trunk'
                  ? '#f97316'
                  : r.highway === 'footway'
                  ? '#a8a29e'
                  : '#78716c'
              }
              strokeWidth={
                r.highway === 'trunk'
                  ? 3.8
                  : r.highway === 'tertiary'
                  ? 2.0
                  : r.highway === 'footway'
                  ? 0.75
                  : 1.45
              }
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={r.highway === 'footway' ? 0.55 : 0.92}
            />
          ))}

          {/* All 76 Verified OSM Building Footprints (clickable to fly in 3D) */}
          {staticGeometry.buildings.map((b) => {
            const isSel = !!(selectedBuildingId && b.landmark?.id === selectedBuildingId);
            return (
              <polygon
                key={b.key}
                points={b.points}
                fill={buildingFillColor(b.category, isSel)}
                stroke={isSel ? '#fef08a' : '#292524'}
                strokeWidth={isSel ? 1.6 : 0.55}
                className="cursor-pointer hover:opacity-80"
                onClick={() => {
                  if (b.landmark) {
                    onSelectBuilding(b.landmark);
                  } else {
                    onSelectCoordinate(b.lat, b.lng, b.name);
                  }
                }}
              >
                <title>{b.name}</title>
              </polygon>
            );
          })}

          {/* Geographic Water Labels */}
          <text
            x={staticGeometry.potheriLakePt[0]}
            y={staticGeometry.potheriLakePt[1]}
            textAnchor="middle"
            fontSize={8}
            fontWeight={700}
            fill="#1e4d6b"
            className="pointer-events-none select-none"
          >
            Potheri Lake
          </text>
          <text
            x={staticGeometry.westLakePt[0]}
            y={staticGeometry.westLakePt[1]}
            textAnchor="middle"
            fontSize={7}
            fontWeight={700}
            fill="#1e4d6b"
            className="pointer-events-none select-none"
          >
            West Lake
          </text>
          <text
            x={staticGeometry.eastResPt[0]}
            y={staticGeometry.eastResPt[1]}
            textAnchor="middle"
            fontSize={7}
            fontWeight={700}
            fill="#1e4d6b"
            className="pointer-events-none select-none"
          >
            East Reservoir
          </text>

          {/* Potheri Station Geographic Marker */}
          <g className="pointer-events-none select-none">
            <circle
              cx={staticGeometry.potheriStationPt[0]}
              cy={staticGeometry.potheriStationPt[1]}
              r={3}
              fill="#1c1917"
            />
            <text
              x={staticGeometry.potheriStationPt[0] + 5}
              y={staticGeometry.potheriStationPt[1] + 3}
              fontSize={7.5}
              fontWeight={700}
              fill="#292524"
            >
              Potheri Stn
            </text>
          </g>

          {/* GST Road NH32 Shield & Label */}
          <g className="pointer-events-none select-none">
            <rect
              x={staticGeometry.nh32ShieldPt[0] - 11}
              y={staticGeometry.nh32ShieldPt[1] - 6}
              width={22}
              height={12}
              rx={2}
              fill="#ffffff"
              stroke="#ea580c"
              strokeWidth={1.4}
            />
            <text
              x={staticGeometry.nh32ShieldPt[0]}
              y={staticGeometry.nh32ShieldPt[1] + 3}
              textAnchor="middle"
              fontSize={6.8}
              fontWeight={800}
              fill="#c2410c"
            >
              NH32
            </text>
          </g>
          <text
            x={staticGeometry.nh32ShieldPt[0] - 14}
            y={staticGeometry.nh32ShieldPt[1] - 8}
            transform={`rotate(-42 ${staticGeometry.nh32ShieldPt[0] - 14} ${staticGeometry.nh32ShieldPt[1] - 8})`}
            fontSize={7.5}
            fontWeight={700}
            fill="#c2410c"
            className="pointer-events-none select-none"
          >
            GST Road (NH32)
          </text>

          {/* Registered CCTV Camera Markers */}
          {cameras.map((cam) => {
            const [cx, cy] = projectToSvg(cam.latitude, cam.longitude);
            const fill =
              cam.status === 'ONLINE'
                ? cam.isTestVideo
                  ? '#0284c7'
                  : '#059669'
                : '#64748b';
            return (
              <g
                key={cam.cameraId}
                className="cursor-pointer"
                onClick={() => onSelectCoordinate(cam.latitude, cam.longitude, cam.name)}
              >
                <circle cx={cx} cy={cy} r={3.6} fill={fill} stroke="#fcfbf8" strokeWidth={1.1} />
                <title>
                  {cam.cameraId}: {cam.name} ({cam.status})
                </title>
              </g>
            );
          })}

          {/* Synchronized 3D Vehicles */}
          {vehicles.map((v) => {
            const [vx, vy] = projectToSvg(v.latitude, v.longitude);
            const fill =
              v.provenance_state === 'SIMULATION'
                ? '#d97706'
                : v.provenance_state === 'DEMO'
                ? '#0284c7'
                : '#059669';
            return (
              <circle
                key={v.vehicle_id}
                cx={vx}
                cy={vy}
                r={2.5}
                fill={fill}
                stroke="#ffffff"
                strokeWidth={0.7}
                className="pointer-events-none"
              />
            );
          })}

          {/* Crisp Key Landmark Labels (clickable) */}
          {staticGeometry.labels.map((lbl) => (
            <g
              key={lbl.id}
              className="cursor-pointer"
              onClick={() => {
                if (lbl.landmark) {
                  onSelectBuilding(lbl.landmark);
                } else {
                  onSelectCoordinate(lbl.lat, lbl.lng, lbl.short);
                }
              }}
            >
              <rect
                x={lbl.x - lbl.short.length * 2.5 - 3}
                y={lbl.y - 12}
                width={lbl.short.length * 5 + 6}
                height={11}
                rx={1.5}
                fill="rgba(28,25,23,0.82)"
              />
              <text
                x={lbl.x}
                y={lbl.y - 4}
                textAnchor="middle"
                fontSize={7.2}
                fontWeight={600}
                fill="#fcfbf8"
              >
                {lbl.short}
              </text>
            </g>
          ))}

          {/* North Compass Rose (top-right) */}
          <g transform={`translate(${SVG_W - 22}, 22)`} className="pointer-events-none">
            <circle cx={0} cy={0} r={13} fill="#fcfbf8" stroke="#a8a29e" strokeWidth={1} />
            <polygon points="0,-9 3.5,2 0,0 -3.5,2" fill="#b91c1c" />
            <text x={0} y={10} textAnchor="middle" fontSize={7.5} fontWeight={800} fill="#1c1917">
              N
            </text>
          </g>
        </svg>

        <div className="px-2 py-1 border-t border-[#e5dec0] bg-[#fcfbf8] flex items-center justify-between text-[9px] font-mono text-stone-600">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-2.5 h-2.5 text-blue-700" />
            Click any block to fly 3D
          </span>
          <span>© OpenStreetMap</span>
        </div>
      </div>
    </div>
  );
};
