import React, { useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { useStreetSentry } from '../context/StreetSentryContext';
import { DAMAGE_CATALOG, DamageClass, IncidentRecord, VerificationStatus } from '../types/streetsentry';
import { EpsilonSensitivityChart } from './Charts';
import { TornPaperHighlight } from './TornPaperHighlight';

const CLUSTER_COLORS = [
  '#dc2626',
  '#2563eb',
  '#d97706',
  '#059669',
  '#7c3aed',
  '#db2777',
  '#0891b2',
  '#4f46e5',
];

class GeoMapErrorBoundary extends React.Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    (window as unknown as Record<string, unknown>).__gmpMapsUnavailable = true;
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

const ClusterMapRecenter: React.FC<{
  target: { lat: number; lng: number; zoom: number; trigger: number } | null;
}> = ({ target }) => {
  const map = useMap();
  useEffect(() => {
    if (map && target && target.trigger > 0) {
      map.panTo({ lat: target.lat, lng: target.lng });
      map.setZoom(target.zoom);
    }
  }, [map, target]);
  return null;
};

const IncidentMapMarker: React.FC<{
  incident: IncidentRecord;
  clusterId: number;
  colorBy: 'damage' | 'cluster';
  isActive: boolean;
  isHighlightedCluster: boolean;
  onActivate: () => void;
  onClose: () => void;
  onInspect: () => void;
}> = ({
  incident,
  clusterId,
  colorBy,
  isActive,
  isHighlightedCluster,
  onActivate,
  onClose,
  onInspect,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const pinColor =
    colorBy === 'cluster'
      ? clusterId > 0
        ? CLUSTER_COLORS[(clusterId - 1) % CLUSTER_COLORS.length]
        : '#64748b'
      : DAMAGE_CATALOG[incident.damageClass].color;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: incident.latitude, lng: incident.longitude }}
        onClick={onActivate}
        title={`${incident.id} · ${incident.roadName}`}
      >
        <Pin
          background={pinColor}
          borderColor={isHighlightedCluster ? '#facc15' : '#0f172a'}
          glyphColor="#ffffff"
          scale={isHighlightedCluster ? 1.15 : 0.95}
        />
      </AdvancedMarker>
      {isActive && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={260}>
          <div className="p-1 space-y-1.5 text-xs text-stone-800">
            <div className="font-semibold text-stone-900">{incident.roadName}</div>
            <div className="font-mono text-[11px] text-stone-600">
              {incident.damageClass} · Sev {incident.severity}/5 · P={incident.priorityScore.toFixed(1)}
            </div>
            <div className="text-stone-600">
              {clusterId > 0 ? `DBSCAN Cluster #${clusterId}` : 'Spatial Noise Point'} · {incident.ward}
            </div>
            <button
              type="button"
              onClick={onInspect}
              className="mt-1 px-2.5 py-1 text-[11px] font-medium bg-blue-700 text-white rounded hover:bg-blue-800"
            >
              Inspect Full Incident
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const GeospatialView: React.FC<{
  onSelectIncident: (inc: IncidentRecord) => void;
}> = ({ onSelectIncident }) => {
  const {
    incidents,
    priorityConfig,
    setLocalPriorityConfig,
    dbscanResult,
    epsilonSweep,
  } = useStreetSentry();

  const [colorBy, setColorBy] = useState<'cluster' | 'damage'>('cluster');
  const [damageFilter, setDamageFilter] = useState<'all' | DamageClass>('all');
  const [verFilter, setVerFilter] = useState<'all' | VerificationStatus>('all');
  const [wardFilter, setWardFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | '7d' | '30d' | '90d'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'real_datasets' | 'user_submitted' | 'demonstration'>('all');
  const [activeMarkerId, setActiveMarkerId] = useState<string | null>(null);
  const [selectedClusterId, setSelectedClusterId] = useState<number | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    trigger: number;
  } | null>(null);
  const initialMapsUnavailable = Boolean((window as unknown as Record<string, unknown>).__gmpMapsUnavailable);
  const [mapMode, setMapMode] = useState<'google' | 'projected'>(initialMapsUnavailable ? 'projected' : 'google');
  const [mapsUnavailable, setMapsUnavailable] = useState(initialMapsUnavailable);

  useEffect(() => {
    const onUnavailable = () => {
      setMapsUnavailable(true);
      setMapMode('projected');
    };
    window.addEventListener('gmp-quota-exceeded', onUnavailable);
    window.addEventListener('gmp-maps-unavailable', onUnavailable);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onUnavailable);
      window.removeEventListener('gmp-maps-unavailable', onUnavailable);
    };
  }, []);

  const rawMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const mapsApiKey =
    rawMapsApiKey &&
    rawMapsApiKey !== 'MY_GOOGLE_MAPS_API_KEY' &&
    rawMapsApiKey !== 'YOUR_GOOGLE_MAPS_API_KEY' &&
    !rawMapsApiKey.startsWith('MY_')
      ? rawMapsApiKey
      : '';

  const uniqueWards = useMemo(() => {
    const ws = Array.from(new Set(incidents.map((i) => i.ward))).filter(Boolean);
    return ws.sort();
  }, [incidents]);

  const filteredIncidents = useMemo(
    () =>
      incidents
        .filter((i) => (damageFilter === 'all' ? true : i.damageClass === damageFilter))
        .filter((i) => (verFilter === 'all' ? true : i.verificationStatus === verFilter))
        .filter((i) => (wardFilter === 'all' ? true : i.ward === wardFilter))
        .filter((i) => {
          if (dateFilter === 'all') return true;
          const created = new Date(i.createdAt).getTime();
          const now = Date.now();
          const days = (now - created) / (1000 * 60 * 60 * 24);
          if (dateFilter === '7d') return days <= 7;
          if (dateFilter === '30d') return days <= 30;
          if (dateFilter === '90d') return days <= 90;
          return true;
        })
        .filter((i) => {
          if (sourceFilter === 'all') return true;
          if (sourceFilter === 'real_datasets') {
            return (
              i.dataSource === 'rdd2022_india' ||
              i.dataSource === 'pavedistress' ||
              i.dataSource === 'roaddamage2026' ||
              i.dataSource === 'attain_pavement'
            );
          }
          return i.dataSource === sourceFilter;
        }),
    [incidents, damageFilter, verFilter, wardFilter, dateFilter, sourceFilter]
  );

  const mapCenter = useMemo(() => {
    if (filteredIncidents.length === 0) return { lat: 12.9716, lng: 77.5946 };
    const lat = filteredIncidents.reduce((s, i) => s + i.latitude, 0) / filteredIncidents.length;
    const lng = filteredIncidents.reduce((s, i) => s + i.longitude, 0) / filteredIncidents.length;
    return { lat, lng };
  }, [filteredIncidents]);

  const projectedStats = useMemo(() => {
    const pts = Object.values(dbscanResult.points);
    const maxAbs = Math.max(1000, ...pts.map((p) => Math.max(Math.abs(p.xMeters), Math.abs(p.yMeters))));
    return { maxAbs };
  }, [dbscanResult]);

  const hasFilters =
    damageFilter !== 'all' ||
    verFilter !== 'all' ||
    wardFilter !== 'all' ||
    dateFilter !== 'all' ||
    sourceFilter !== 'all' ||
    selectedClusterId !== null;

  const resetAllFilters = () => {
    setDamageFilter('all');
    setVerFilter('all');
    setWardFilter('all');
    setDateFilter('all');
    setSourceFilter('all');
    setSelectedClusterId(null);
    setFocusTarget({ lat: 12.9716, lng: 77.5946, zoom: 12, trigger: Date.now() });
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5dec0] pb-5">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">
            Hotspot Map &amp; <TornPaperHighlight rotate={-0.8}>Projected Clusters</TornPaperHighlight>
          </h1>
          <p className="text-sm text-stone-600 mt-1 font-sans">
            Local tangent-plane meter projection (&Delta;x, &Delta;y), density clustering, and recurrence analysis.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#f5efe2] border border-[#e2d8c3] rounded-none shadow-none">
          <button
            type="button"
            onClick={() => setMapMode('google')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              mapMode === 'google' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Google Maps View
          </button>
          <button
            type="button"
            onClick={() => setMapMode('projected')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              mapMode === 'projected' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Metric Plane (Meters)
          </button>
        </div>
      </div>

      {/* Interactive DBSCAN Parameter & Filter Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 canva-docket p-5 space-y-5 relative">
          <div className="canva-tape" aria-hidden="true" />
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-stone-900">DBSCAN Parameters</h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Distances are calculated in projected meters (&Delta;x, &Delta;y), not raw WGS84 degrees.
              </p>
            </div>
            {hasFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-2.5 py-1 text-[11px] studio-btn-secondary shrink-0"
              >
                Reset
              </button>
            )}
          </div>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-stone-700">Neighborhood Radius (&epsilon;)</span>
                <span className="font-mono font-semibold text-blue-700 tabular-nums">
                  {priorityConfig.dbscanEpsMeters} m
                </span>
              </div>
              <input
                type="range"
                min={50}
                max={600}
                step={10}
                value={priorityConfig.dbscanEpsMeters}
                onChange={(e) =>
                  setLocalPriorityConfig((prev) => ({ ...prev, dbscanEpsMeters: Number(e.target.value) }))
                }
                className="w-full accent-blue-700"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-stone-700">Minimum Points (minPts)</span>
                <span className="font-mono font-semibold text-blue-700 tabular-nums">
                  {priorityConfig.dbscanMinPts}
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={6}
                step={1}
                value={priorityConfig.dbscanMinPts}
                onChange={(e) =>
                  setLocalPriorityConfig((prev) => ({ ...prev, dbscanMinPts: Number(e.target.value) }))
                }
                className="w-full accent-blue-700"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 divide-x divide-y divide-stone-200 border border-stone-200 rounded-none bg-[#f6f5f0] text-xs">
            <div className="p-3">
              <div className="text-stone-500">Clusters</div>
              <div className="text-lg font-bold font-mono tabular-nums text-stone-900">
                {dbscanResult.clusterCount}
              </div>
            </div>
            <div className="p-3">
              <div className="text-stone-500">Silhouette</div>
              <div className="text-lg font-bold font-mono tabular-nums text-blue-700">
                {dbscanResult.silhouetteScore.toFixed(3)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-stone-500">Core / Border</div>
              <div className="text-sm font-bold font-mono tabular-nums text-stone-900">
                {dbscanResult.coreCount} / {dbscanResult.borderCount}
              </div>
            </div>
            <div className="p-3">
              <div className="text-stone-500">Noise Points</div>
              <div className="text-sm font-bold font-mono tabular-nums text-stone-600">
                {dbscanResult.noiseCount}
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-stone-200">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Pin Encoding</label>
              <select
                value={colorBy}
                onChange={(e) => setColorBy(e.target.value as 'cluster' | 'damage')}
                className="w-full px-3 py-1.5 text-xs studio-input"
              >
                <option value="cluster">Color by DBSCAN Cluster ID</option>
                <option value="damage">Color by RDD2022 Damage Class</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Damage Filter</label>
              <select
                value={damageFilter}
                onChange={(e) => setDamageFilter(e.target.value as 'all' | DamageClass)}
                className="w-full px-3 py-1.5 text-xs studio-input"
              >
                <option value="all">All Damage Classes</option>
                {Object.values(DAMAGE_CATALOG).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Data Source Provenance</label>
              <select
                value={sourceFilter}
                onChange={(e) =>
                  setSourceFilter(
                    e.target.value as 'all' | 'real_datasets' | 'user_submitted' | 'demonstration'
                  )
                }
                className="w-full px-3 py-1.5 text-xs studio-input"
              >
                <option value="all">All Sources (Real Datasets + Live)</option>
                <option value="real_datasets">Real Research Datasets (RDD2022 / PaveDistress / 2026)</option>
                <option value="user_submitted">Citizen / Field Verified</option>
                <option value="demonstration">Baseline Demonstration</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Verification Filter</label>
              <select
                value={verFilter}
                onChange={(e) => setVerFilter(e.target.value as 'all' | VerificationStatus)}
                className="w-full px-3 py-1.5 text-xs studio-input"
              >
                <option value="all">All Statuses</option>
                <option value="verified">Verified Only</option>
                <option value="pending">Pending Review</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Ward / Zone Filter</label>
              <select
                value={wardFilter}
                onChange={(e) => setWardFilter(e.target.value)}
                className="w-full px-3 py-1.5 text-xs studio-input"
              >
                <option value="all">All Wards ({uniqueWards.length} zones)</option>
                {uniqueWards.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Date Horizon Filter</label>
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as 'all' | '7d' | '30d' | '90d')}
                className="w-full px-3 py-1.5 text-xs studio-input"
              >
                <option value="all">All Time Records</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
                <option value="90d">Last 90 Days</option>
              </select>
            </div>
            <div className="text-[11px] font-mono text-stone-500 pt-1">
              Plotted: {filteredIncidents.length} of {incidents.length} incidents
              {selectedClusterId ? ` · Focused Cluster #${selectedClusterId}` : ''}
            </div>
          </div>
        </aside>

        {/* Map / Metric Plane Viewport */}
        <div className="lg:col-span-8 studio-card overflow-hidden">
          {filteredIncidents.length === 0 ? (
            <div className="h-[520px] flex flex-col items-center justify-center p-8 text-center space-y-3">
              <p className="text-sm text-stone-600">
                No incidents match the active damage or verification filters.
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2 text-xs studio-btn-secondary"
              >
                Reset Map Filters
              </button>
            </div>
          ) : mapMode === 'google' && mapsApiKey && !mapsUnavailable ? (
            <GeoMapErrorBoundary
              onError={() => {
                setMapsUnavailable(true);
                setMapMode('projected');
              }}
            >
              <div className="h-[520px] w-full">
                <APIProvider apiKey={mapsApiKey} libraries={['marker']}>
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    defaultCenter={mapCenter}
                    defaultZoom={12}
                    gestureHandling="greedy"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    style={{ width: '100%', height: '100%' }}
                  >
                    <ClusterMapRecenter target={focusTarget} />
                    {filteredIncidents.map((inc) => {
                      const pt = dbscanResult.points[inc.id];
                      const cId = pt?.clusterId ?? -1;
                      return (
                        <IncidentMapMarker
                          key={inc.id}
                          incident={inc}
                          clusterId={cId}
                          colorBy={colorBy}
                          isActive={activeMarkerId === inc.id}
                          isHighlightedCluster={selectedClusterId !== null && cId === selectedClusterId}
                          onActivate={() => setActiveMarkerId(inc.id)}
                          onClose={() => setActiveMarkerId(null)}
                          onInspect={() => onSelectIncident(inc)}
                        />
                      );
                    })}
                  </GoogleMap>
                </APIProvider>
              </div>
            </GeoMapErrorBoundary>
          ) : (
            <div className="p-5 sm:p-6 space-y-3">
              {mapsUnavailable && (
                <div className="p-2.5 rounded-none bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Google Maps tile quota limit detected; displaying Metric Plane (Meters) fallback automatically.
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">
                    Local Tangent-Plane Metric Projection (meters from centroid)
                  </h3>
                  <p className="text-xs text-stone-500">
                    {!mapsApiKey && mapMode === 'google'
                      ? 'Showing projected metric plane while Google Maps API key initializes in client bundle.'
                      : 'Exact Euclidean coordinate space used by DBSCAN epsilon neighborhood queries.'}
                  </p>
                </div>
                <span className="text-xs font-mono text-stone-500">
                  &epsilon; = {dbscanResult.epsMeters}m
                </span>
              </div>
              <svg
                viewBox="0 0 640 440"
                className="w-full h-[450px] bg-[#faf9f5] border border-stone-200 rounded-none"
                role="img"
                aria-label="Projected meter coordinate scatter plot"
              >
                <line x1={320} y1={20} x2={320} y2={420} stroke="#d6d3d1" strokeDasharray="3 3" />
                <line x1={20} y1={220} x2={620} y2={220} stroke="#d6d3d1" strokeDasharray="3 3" />

                {filteredIncidents.map((inc) => {
                  const pt = dbscanResult.points[inc.id];
                  if (!pt) return null;
                  const sx = 320 + (pt.xMeters / projectedStats.maxAbs) * 270;
                  const sy = 220 - (pt.yMeters / projectedStats.maxAbs) * 185;
                  const dimmed = selectedClusterId !== null && pt.clusterId !== selectedClusterId;
                  const color =
                    colorBy === 'cluster'
                      ? pt.clusterId > 0
                        ? CLUSTER_COLORS[(pt.clusterId - 1) % CLUSTER_COLORS.length]
                        : '#94a3b8'
                      : DAMAGE_CATALOG[inc.damageClass].color;
                  return (
                    <g
                      key={inc.id}
                      onClick={() => onSelectIncident(inc)}
                      className="cursor-pointer transition-opacity"
                      opacity={dimmed ? 0.25 : 1}
                    >
                      {pt.pointRole === 'core' && (
                        <circle
                          cx={sx}
                          cy={sy}
                          r={Math.max(10, (dbscanResult.epsMeters / projectedStats.maxAbs) * 270)}
                          fill={color}
                          fillOpacity={0.08}
                          stroke={color}
                          strokeOpacity={0.25}
                        />
                      )}
                      <circle cx={sx} cy={sy} r={6} fill={color} stroke="#ffffff" strokeWidth={1.5}>
                        <title>{`${inc.roadName} (${inc.damageClass}) · Cluster ${
                          pt.clusterId > 0 ? `#${pt.clusterId}` : 'Noise'
                        }`}</title>
                      </circle>
                    </g>
                  );
                })}
                <text x={320} y={434} textAnchor="middle" className="fill-stone-500 text-[10px] font-mono">
                  Easting &Delta;x (meters)
                </text>
                <text x={14} y={220} transform="rotate(-90 14 220)" textAnchor="middle" className="fill-stone-500 text-[10px] font-mono">
                  Northing &Delta;y (meters)
                </text>
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* Hotspot Cluster Table & Sensitivity Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 studio-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900">Identified Road-Damage Hotspots</h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Select any row to focus that cluster on the map. Clustering indicates spatial density, not necessarily a single structural cause.
              </p>
            </div>
            {selectedClusterId !== null && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-2.5 py-1 text-[11px] studio-btn-secondary shrink-0"
              >
                Clear Focus (#{selectedClusterId})
              </button>
            )}
          </div>
          {dbscanResult.clusters.length === 0 ? (
            <div className="p-6 text-xs text-stone-500 border border-dashed border-stone-300 rounded-none">
              No spatial clusters formed under current &epsilon;={dbscanResult.epsMeters}m and minPts={dbscanResult.minPts}. Increase &epsilon; or lower minPts.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500">
                    <th className="py-2 pr-3 font-medium">Cluster</th>
                    <th className="py-2 pr-3 font-medium">Ward Zone</th>
                    <th className="py-2 pr-3 font-medium">Dominant</th>
                    <th className="py-2 pr-3 font-medium text-right">Incidents</th>
                    <th className="py-2 pr-3 font-medium text-right">Radius (m)</th>
                    <th className="py-2 pr-3 font-medium text-right">Density / km&sup2;</th>
                    <th className="py-2 font-medium text-right">Mean P</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 font-mono tabular-nums">
                  {dbscanResult.clusters.map((c) => {
                    const active = selectedClusterId === c.clusterId;
                    return (
                      <tr
                        key={c.clusterId}
                        onClick={() => {
                          if (active) {
                            setSelectedClusterId(null);
                            setFocusTarget({ lat: 12.9716, lng: 77.5946, zoom: 12, trigger: Date.now() });
                          } else {
                            setSelectedClusterId(c.clusterId);
                            setFocusTarget({
                              lat: c.centroidLat,
                              lng: c.centroidLng,
                              zoom: 15,
                              trigger: Date.now(),
                            });
                          }
                        }}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-[#eef2ff]' : 'hover:bg-[#faf9f5]'
                        }`}
                      >
                        <td className="py-2.5 pr-3 font-semibold text-stone-900">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-none mr-2"
                            style={{
                              backgroundColor: CLUSTER_COLORS[(c.clusterId - 1) % CLUSTER_COLORS.length],
                            }}
                          />
                          #{c.clusterId}
                        </td>
                        <td className="py-2.5 pr-3 font-sans text-stone-700">{c.wardSummary}</td>
                        <td className="py-2.5 pr-3 text-stone-800">{c.dominantDamageClass}</td>
                        <td className="py-2.5 pr-3 text-right">{c.incidentCount}</td>
                        <td className="py-2.5 pr-3 text-right">{c.radiusMeters.toFixed(0)}</td>
                        <td className="py-2.5 pr-3 text-right">{c.densityPerSqKm.toFixed(1)}</td>
                        <td className="py-2.5 text-right font-semibold text-stone-900">
                          {c.meanPriority.toFixed(1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <EpsilonSensitivityChart sweep={epsilonSweep} activeEps={dbscanResult.epsMeters} />
        </div>
      </div>
    </div>
  );
};
