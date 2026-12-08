import React, { useEffect, useMemo, useState } from 'react';
import { APIProvider, AdvancedMarker, Map as GoogleMap, Pin, useMap } from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Crosshair,
  MapPin,
  Search,
  Upload,
  X,
} from './icons';
import { useStreetSentry } from '../context/StreetSentryContext';
import { haversineMeters } from '../datascience/geospatial';
import {
  DAMAGE_CATALOG,
  DamageAnalysisResult,
  DamageClass,
  IncidentRecord,
  RoadClass,
} from '../types/streetsentry';
import { TornPaperHighlight } from './TornPaperHighlight';

class MiniMapErrorBoundary extends React.Component<
  { fallback: React.ReactNode; onError?: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    (window as unknown as Record<string, unknown>).__gmpMapsUnavailable = true;
    this.props.onError?.();
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

const MiniMapRecenter: React.FC<{ lat: number; lng: number; trigger: number }> = ({ lat, lng, trigger }) => {
  const map = useMap();
  useEffect(() => {
    if (map && trigger > 0) {
      map.panTo({ lat, lng });
    }
  }, [map, lat, lng, trigger]);
  return null;
};

const DEMO_SAMPLES: Array<{
  label: string;
  code: DamageClass;
  path: string;
  defaultRoad: string;
  defaultWard: string;
  defaultRoadClass: RoadClass;
  defaultSeverity: number;
  defaultConfidence: number;
  defaultLat: number;
  defaultLng: number;
  defaultDescription: string;
}> = [
  {
    label: 'Pothole sample (D40)',
    code: 'D40',
    path: '/src/assets/images/sample_pothole_d40_1794980693203.jpg',
    defaultRoad: 'MG Road Corridor',
    defaultWard: 'Shanthala Nagar',
    defaultRoadClass: 'Arterial',
    defaultSeverity: 4,
    defaultConfidence: 0.88,
    defaultLat: 12.9756,
    defaultLng: 77.6066,
    defaultDescription: 'Deep circular pothole exposing crushed aggregate along the outer lane wheel path.',
  },
  {
    label: 'Alligator crack sample (D20)',
    code: 'D20',
    path: '/src/assets/images/sample_alligator_d20_1794980694726.jpg',
    defaultRoad: '100 Feet Road Indiranagar',
    defaultWard: 'Indiranagar',
    defaultRoadClass: 'Arterial',
    defaultSeverity: 4,
    defaultConfidence: 0.91,
    defaultLat: 12.9784,
    defaultLng: 77.6408,
    defaultDescription: 'Interconnected polygonal fatigue cracking across bus bay approach lane.',
  },
  {
    label: 'Longitudinal crack sample (D00)',
    code: 'D00',
    path: '/src/assets/images/sample_longitudinal_d00_1794980694648.jpg',
    defaultRoad: 'Kasturba Road',
    defaultWard: 'Sampangi Rama Nagar',
    defaultRoadClass: 'Collector',
    defaultSeverity: 2,
    defaultConfidence: 0.84,
    defaultLat: 12.9718,
    defaultLng: 77.5946,
    defaultDescription: 'Continuous linear wheel-path longitudinal crack running along asphalt seam.',
  },
];

export const OverviewCitizenView: React.FC<{
  onSelectIncident: (inc: IncidentRecord) => void;
  onNavigateTab: (tab: 'operations' | 'geospatial' | 'research') => void;
}> = ({ onSelectIncident, onNavigateTab }) => {
  const { user, signIn, incidents, userIncidents, loadingIncidents, dbscanResult, submitIncident } =
    useStreetSentry();

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [previewImgFailed, setPreviewImgFailed] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string>(DEMO_SAMPLES[0].path);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [imageHash, setImageHash] = useState<string>('sample_d40_hash');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<DamageAnalysisResult | null>(null);

  const [damageClass, setDamageClass] = useState<DamageClass>('D40');
  const [severity, setSeverity] = useState<number>(4);
  const [confidence, setConfidence] = useState<number>(0.88);
  const [latitude, setLatitude] = useState<number>(12.9756);
  const [longitude, setLongitude] = useState<number>(77.6066);
  const [panTrigger, setPanTrigger] = useState(0);
  const [ward, setWard] = useState<string>('Shanthala Nagar');
  const [roadName, setRoadName] = useState<string>('MG Road Junction');
  const [roadClass, setRoadClass] = useState<RoadClass>('Arterial');
  const [description, setDescription] = useState<string>(
    'Deep circular pothole exposing crushed aggregate along the outer lane wheel path.'
  );

  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const [trackerMode, setTrackerMode] = useState<'all' | 'mine'>('all');
  const [trackerSearch, setTrackerSearch] = useState('');

  const rawMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const mapsApiKey =
    rawMapsApiKey &&
    rawMapsApiKey !== 'MY_GOOGLE_MAPS_API_KEY' &&
    rawMapsApiKey !== 'YOUR_GOOGLE_MAPS_API_KEY' &&
    !rawMapsApiKey.startsWith('MY_')
      ? rawMapsApiKey
      : '';
  const [mapsUnavailable, setMapsUnavailable] = useState<boolean>(() =>
    Boolean((window as unknown as Record<string, unknown>).__gmpMapsUnavailable)
  );

  useEffect(() => {
    const onUnavailable = () => setMapsUnavailable(true);
    window.addEventListener('gmp-maps-unavailable', onUnavailable);
    window.addEventListener('gmp-quota-exceeded', onUnavailable);
    return () => {
      window.removeEventListener('gmp-maps-unavailable', onUnavailable);
      window.removeEventListener('gmp-quota-exceeded', onUnavailable);
    };
  }, []);

  const kpis = useMemo(() => {
    const verifiedCount = incidents.filter((i) => i.verificationStatus === 'verified').length;
    const criticalUnresolved = incidents.filter(
      (i) => i.severity >= 4 && i.resolutionStatus !== 'resolved'
    ).length;
    const resolvedIncidents = incidents.filter((i) => i.resolutionStatus === 'resolved');
    const resolvedCount = resolvedIncidents.length;

    // Average repair time calculated ONLY when actual timestamps support it:
    const durations = resolvedIncidents
      .map((i) => {
        const start = new Date(i.createdAt).getTime();
        const end = new Date(i.updatedAt).getTime();
        return end > start ? (end - start) / (1000 * 60 * 60) : null;
      })
      .filter((d): d is number => d !== null && d > 0);

    const avgRepairHours =
      durations.length > 0 ? (durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(1) : null;

    const meanP =
      incidents.length > 0
        ? incidents.reduce((s, i) => s + i.priorityScore, 0) / incidents.length
        : 0;
    return {
      total: incidents.length,
      verified: verifiedCount,
      criticalUnresolved,
      resolved: resolvedCount,
      avgRepairHours,
      clusters: dbscanResult.clusterCount,
      meanPriority: meanP.toFixed(1),
    };
  }, [incidents, dbscanResult]);

  const nearbyDuplicate = useMemo(() => {
    if (!latitude || !longitude) return null;
    return (
      incidents.find((inc) => {
        const dist = haversineMeters(latitude, longitude, inc.latitude, inc.longitude);
        return dist <= 30; // within 30 meters
      }) || null
    );
  }, [latitude, longitude, incidents]);

  const handleFileUpload = async (file: File) => {
    setAnalysisError(null);
    setSubmitError(null);
    setAnalysis(null);
    setPreviewImgFailed(false);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAnalysisError('Unsupported file format. Upload JPEG, PNG, or WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAnalysisError('Image exceeds 5MB limit. Please select a smaller photograph.');
      return;
    }

    setImageMime(file.type);
    setUploadingImage(true);

    const dataUrlPromise = new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });

    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await fetch('/api/upload-image', { method: 'POST', body: formData });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || 'Image upload failed server validation.');
      }
      setSelectedImageUrl(payload.imageUrl);
      setImageHash(payload.imageHash);
      setImageBase64(null);
    } catch (err: unknown) {
      const dataUrl = await dataUrlPromise;
      if (dataUrl && dataUrl.length <= 190000) {
        setSelectedImageUrl(dataUrl);
        setImageBase64(dataUrl);
      } else {
        setAnalysisError(
          err instanceof Error
            ? err.message
            : 'Unable to upload image to server. Please verify connection and retry.'
        );
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const handleAnalyzeDamage = async () => {
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const res = await fetch('/api/analyze-damage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: imageBase64 || undefined,
          mimeType: imageMime,
          imagePath: !imageBase64 ? selectedImageUrl : undefined,
          note: description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Vision inspection failed.');
      }
      const result = data as DamageAnalysisResult;
      setAnalysis(result);
      setDamageClass(result.damageClass);
      setSeverity(result.severity);
      setConfidence(result.confidence);
      if (result.imageMeta?.sha256Prefix) {
        setImageHash(result.imageMeta.sha256Prefix);
      }
    } catch (err: unknown) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to analyze road image.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCaptureGPS = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Browser geolocation is unavailable in this environment.');
      return;
    }
    setGpsStatus('Requesting GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setPanTrigger((t) => t + 1);
        setGpsStatus(`Locked GPS (±${Math.round(pos.coords.accuracy)}m accuracy)`);
      },
      (err) => {
        setGpsStatus(`Location unavailable (${err.message}). Click the map to set coordinates.`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmittedId(null);

    if (!user) {
      try {
        await signIn();
      } catch (err: unknown) {
        setSubmitError(err instanceof Error ? err.message : 'Sign-in failed.');
      }
      return;
    }

    setSubmitting(true);
    try {
      const id = await submitIncident({
        damageClass,
        severity,
        confidence,
        latitude,
        longitude,
        ward,
        roadName,
        roadClass,
        description,
        imageUrl: selectedImageUrl,
        imageHash,
        predictionSource: analysis ? analysis.modelName : 'Manual Citizen Classification',
      });
      setSubmittedId(id);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const trackedRows = useMemo(() => {
    const base = trackerMode === 'mine' ? userIncidents : incidents;
    const q = trackerSearch.trim().toLowerCase();
    return base
      .filter(
        (i) =>
          !q ||
          i.id.toLowerCase().includes(q) ||
          i.roadName.toLowerCase().includes(q) ||
          i.ward.toLowerCase().includes(q) ||
          i.damageClass.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [trackerMode, userIncidents, incidents, trackerSearch]);

  const submittedRecord = useMemo(
    () => (submittedId ? incidents.find((i) => i.id === submittedId) || null : null),
    [submittedId, incidents]
  );

  return (
    <div className="space-y-14">
      {/* Unboxed Editorial Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        <div className="lg:col-span-7 space-y-6 pt-1">
          <h1 className="font-editorial text-3xl sm:text-[2.85rem] font-medium tracking-tight text-stone-900 leading-[1.15] [text-wrap:balance]">
            Turn street photos and location reports into{' '}
            <TornPaperHighlight>clear repair priorities.</TornPaperHighlight>
          </h1>
          <p className="text-base text-stone-600 leading-relaxed max-w-2xl font-sans">
            StreetSentry brings together citizen road photographs, RDD2022 surface distress labels, projected DBSCAN hotspot clustering, and a transparent multi-factor priority queue for road maintenance teams.
          </p>

          <div className="pt-4 border-t border-stone-200/90 space-y-1.5 max-w-2xl">
            <p className="text-sm text-stone-600 leading-relaxed font-sans">
              How can heterogeneous road-damage observations, image-based distress analysis, and geographical coordinates be integrated to identify recurring infrastructure hotspots and prioritize municipal maintenance decisions?
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href="#citizen-report-workbench"
              className="px-5 py-2.5 text-sm studio-btn-accent whitespace-nowrap shrink-0 shadow-sm"
            >
              Report Road Damage
            </a>
            <button
              type="button"
              onClick={() => onNavigateTab('geospatial')}
              className="px-4 py-2.5 text-sm studio-btn-secondary whitespace-nowrap shrink-0"
            >
              Explore Hotspot Map
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('research')}
              className="px-4 py-2.5 text-sm text-stone-700 hover:text-stone-950 font-medium transition-colors whitespace-nowrap shrink-0"
            >
              View Research Lab &rarr;
            </button>
          </div>
        </div>

        <figure className="lg:col-span-5 space-y-2.5">
          <div className="canva-polaroid rotate-[-1deg] hover:rotate-0 transition-transform duration-300 relative">
            <div className="canva-tape" aria-hidden="true" />
            <div className="canva-tape-ochre" aria-hidden="true" />
            <div className="canva-pin" aria-hidden="true" />
            <div className="relative rounded-xs overflow-hidden border border-stone-300 bg-stone-900 aspect-[4/3]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_road_survey_1794980692181.jpg"
                  alt="Civil engineering arterial road pavement survey"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-stone-300 bg-stone-800">
                  <Camera className="w-8 h-8 mb-2 text-stone-400" />
                  <span className="text-sm font-medium">Urban Arterial Pavement Survey</span>
                </div>
              )}
            </div>
            <div className="pt-3 px-1 flex items-center justify-between text-[11px] text-stone-600">
              <span className="font-editorial italic font-medium text-stone-800 text-xs">
                Field Baseline Survey &middot; Corridor Survey 01
              </span>
              <span className="canva-stamp border-stone-400 text-stone-700 bg-[#f7f3ea] text-[9px] py-0.5 px-1.5">
                RDD2022 Verified
              </span>
            </div>
          </div>
        </figure>
      </section>

      {/* Unified Horizontal Metric Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[#e2d8c3] border-y border-[#e2d8c3] bg-[#f7f3ea]">
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">
            Total Reported
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
            {kpis.total}
          </div>
          <div className="text-xs text-stone-600 mt-0.5">Logged observations</div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">
            Verified Cases
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-800 mt-1">
            {kpis.verified}
          </div>
          <div className="text-xs text-stone-600 mt-0.5">Audited by engineers</div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">
            Critical Unresolved
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-rose-800 mt-1">
            {kpis.criticalUnresolved}
          </div>
          <div className="text-xs text-stone-600 mt-0.5">Sev &ge;4 active backlog</div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">
            Resolved Repairs
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-800 mt-1">
            {kpis.resolved}
          </div>
          <div className="text-xs text-stone-600 mt-0.5">Completed patch works</div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">
            Avg Repair Turnaround
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
            {kpis.avgRepairHours ? `${kpis.avgRepairHours}h` : 'N/A'}
          </div>
          <div className="text-xs text-stone-600 mt-0.5">
            {kpis.avgRepairHours ? 'Timestamp verified' : 'Pending timestamps'}
          </div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">
            DBSCAN Hotspots
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-purple-800 mt-1">
            {kpis.clusters}
          </div>
          <div className="text-xs text-stone-600 mt-0.5">
            Hotspots (&epsilon;={dbscanResult.epsMeters}m)
          </div>
        </div>
      </section>

      {/* Citizen Reporting & Vision Inspection Workbench */}
      <section id="citizen-report-workbench" className="studio-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e5dec0] pb-5">
          <div>
            <h2 className="font-editorial text-2xl font-medium text-stone-900">
              Report a road defect
            </h2>
            <p className="text-sm text-stone-600 mt-1 font-sans">
              Upload or drop a pavement photo, run surface detection, confirm coordinates, and save the incident.
            </p>
          </div>
          {!user && (
            <button
              type="button"
              onClick={() => void signIn()}
              className="px-4 py-2 text-xs studio-btn-primary whitespace-nowrap shrink-0"
            >
              Sign in with Google to Submit
            </button>
          )}
        </div>

        <form onSubmit={handleSubmitReport} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: Image Upload + Vision Bounding Box Stage */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-700">Road surface photograph</span>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs studio-btn-secondary cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Photo (JPEG/PNG/WebP, &le;5MB)
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFileUpload(f);
                  }}
                />
              </label>
            </div>

            {/* Quick sample selector */}
            <div className="flex flex-wrap gap-2">
              {DEMO_SAMPLES.map((s) => (
                <button
                  key={s.path}
                  type="button"
                  onClick={() => {
                    setSelectedImageUrl(s.path);
                    setImageBase64(null);
                    setPreviewImgFailed(false);
                    setAnalysis(null);
                    setAnalysisError(null);
                    setDamageClass(s.code);
                    setSeverity(s.defaultSeverity);
                    setConfidence(s.defaultConfidence);
                    setRoadName(s.defaultRoad);
                    setWard(s.defaultWard);
                    setRoadClass(s.defaultRoadClass);
                    setLatitude(s.defaultLat);
                    setLongitude(s.defaultLng);
                    setDescription(s.defaultDescription);
                    setPanTrigger((t) => t + 1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-none border transition-colors ${
                    selectedImageUrl === s.path && !imageBase64
                      ? 'bg-[#eef2ff] border-blue-700 text-blue-900'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50 hover:border-stone-300'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {/* Preview Frame with Drag-and-Drop & Detection Bounding Box */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFileUpload(file);
              }}
              className={`relative w-full aspect-[4/3] bg-stone-900 rounded-none overflow-hidden border transition-all ${
                dragActive ? 'border-blue-700 ring-2 ring-blue-700/25' : 'border-stone-200'
              }`}
            >
              {!previewImgFailed ? (
                <img
                  src={selectedImageUrl}
                  alt="Road inspection preview"
                  referrerPolicy="no-referrer"
                  onError={() => setPreviewImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-stone-300 bg-stone-800">
                  <Camera className="w-8 h-8 mb-2 text-stone-400" />
                  <span className="text-xs font-mono">Image preview unavailable · Drop photo to upload</span>
                </div>
              )}

              {(uploadingImage || analyzing) && (
                <div className="absolute inset-0 bg-stone-950/60 flex items-center justify-center text-white text-xs font-medium">
                  {uploadingImage ? 'Uploading & verifying image...' : 'Running RDD2022 surface inspection...'}
                </div>
              )}

              {dragActive && (
                <div className="absolute inset-0 bg-blue-900/60 flex items-center justify-center text-white text-sm font-semibold">
                  Drop road photograph to upload
                </div>
              )}

              {analysis?.boundingBox && (
                <div
                  className="absolute border-2 border-amber-400 bg-amber-400/10 pointer-events-none"
                  style={{
                    top: `${analysis.boundingBox[0] / 10}%`,
                    left: `${analysis.boundingBox[1] / 10}%`,
                    height: `${Math.max(5, (analysis.boundingBox[2] - analysis.boundingBox[0]) / 10)}%`,
                    width: `${Math.max(5, (analysis.boundingBox[3] - analysis.boundingBox[1]) / 10)}%`,
                  }}
                >
                  <span className="bg-amber-400 text-stone-950 text-[10px] font-mono font-bold px-1.5 py-0.5 inline-block">
                    {analysis.damageClass} · {Math.round(analysis.confidence * 100)}%
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => void handleAnalyzeDamage()}
                disabled={analyzing || uploadingImage}
                className="px-4 py-2 text-xs studio-btn-primary whitespace-nowrap shrink-0"
              >
                {uploadingImage
                  ? 'Uploading Image...'
                  : analyzing
                    ? 'Inspecting Surface...'
                    : 'Run AI Surface Inspection'}
              </button>
              <span className="text-xs font-mono text-stone-500 truncate">
                SHA-256: {imageHash}
              </span>
            </div>

            {analysisError && (
              <div className="p-3 rounded-none bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{analysisError}</span>
              </div>
            )}

            {analysis && (
              <div className="studio-subcard p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between font-semibold text-stone-900">
                  <span>
                    Detected: {analysis.damageClass}: {analysis.damageLabel}
                  </span>
                  <span className="font-mono tabular-nums text-blue-700">
                    Conf {(analysis.confidence * 100).toFixed(1)}% · Sev {analysis.severity}/5
                  </span>
                </div>
                <p className="text-stone-600">{analysis.reasoning}</p>
                <p className="text-stone-700">
                  <span className="font-medium">Recommended repair:</span> {analysis.recommendedAction}
                </p>
              </div>
            )}
          </div>

          {/* Right: Geolocation + Structured Metadata Form */}
          <div className="lg:col-span-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  RDD2022 Class
                </label>
                <select
                  value={damageClass}
                  onChange={(e) => setDamageClass(e.target.value as DamageClass)}
                  className="w-full px-3 py-2 text-sm studio-input"
                >
                  {Object.values(DAMAGE_CATALOG).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}: {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Severity (1–5)
                </label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={severity}
                  onChange={(e) => setSeverity(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums studio-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Road Hierarchy
                </label>
                <select
                  value={roadClass}
                  onChange={(e) => setRoadClass(e.target.value as RoadClass)}
                  className="w-full px-3 py-2 text-sm studio-input"
                >
                  <option value="Arterial">Arterial (1.00)</option>
                  <option value="Collector">Collector (0.72)</option>
                  <option value="Residential">Residential (0.45)</option>
                  <option value="Local">Local (0.25)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Street / Road Segment
                </label>
                <input
                  type="text"
                  required
                  value={roadName}
                  onChange={(e) => setRoadName(e.target.value)}
                  placeholder="e.g., MG Road Junction"
                  className="w-full px-3 py-2 text-sm studio-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Ward / Zone
                </label>
                <input
                  type="text"
                  required
                  value={ward}
                  onChange={(e) => setWard(e.target.value)}
                  placeholder="e.g., Shanthala Nagar"
                  className="w-full px-3 py-2 text-sm studio-input"
                />
              </div>
            </div>

            {/* Coordinates + GPS + Interactive Map Click Picker */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-700">
                  Incident Coordinates (WGS84)
                </span>
                <button
                  type="button"
                  onClick={handleCaptureGPS}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs studio-btn-secondary"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Capture Device GPS
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  step="0.000001"
                  value={latitude}
                  onChange={(e) => {
                    setLatitude(Number(e.target.value));
                    setPanTrigger((t) => t + 1);
                  }}
                  aria-label="Latitude"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums studio-input"
                />
                <input
                  type="number"
                  step="0.000001"
                  value={longitude}
                  onChange={(e) => {
                    setLongitude(Number(e.target.value));
                    setPanTrigger((t) => t + 1);
                  }}
                  aria-label="Longitude"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums studio-input"
                />
              </div>
              {gpsStatus && <p className="text-xs text-stone-500">{gpsStatus}</p>}

              {nearbyDuplicate && (
                <div className="p-3 rounded-none bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Potential Duplicate Warning:</span> An active incident (
                    <span className="font-mono font-bold">{nearbyDuplicate.id}</span> ({nearbyDuplicate.damageClass}) was already reported within 30m on {nearbyDuplicate.roadName}. Your submission will be cross-referenced by municipal triage.
                  </div>
                </div>
              )}

              {mapsApiKey && !mapsUnavailable ? (
                <MiniMapErrorBoundary
                  onError={() => setMapsUnavailable(true)}
                  fallback={
                    <div className="studio-subcard p-3 text-xs text-stone-600 flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>
                        Interactive Google Maps preview is currently unavailable; enter or capture GPS coordinates above.
                      </span>
                    </div>
                  }
                >
                  <div className="h-44 w-full rounded-none overflow-hidden border border-stone-200">
                    <APIProvider apiKey={mapsApiKey} libraries={['marker']}>
                      <GoogleMap
                        mapId="DEMO_MAP_ID"
                        defaultCenter={{ lat: latitude, lng: longitude }}
                        defaultZoom={14}
                        gestureHandling="cooperative"
                        disableDefaultUI
                        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                        onClick={(ev) => {
                          if (ev.detail.latLng) {
                            setLatitude(Number(ev.detail.latLng.lat.toFixed(6)));
                            setLongitude(Number(ev.detail.latLng.lng.toFixed(6)));
                          }
                        }}
                        style={{ width: '100%', height: '100%' }}
                      >
                        <MiniMapRecenter lat={latitude} lng={longitude} trigger={panTrigger} />
                        <AdvancedMarker position={{ lat: latitude, lng: longitude }}>
                          <Pin background="#1d4ed8" borderColor="#1e3a8a" glyphColor="#ffffff" />
                        </AdvancedMarker>
                      </GoogleMap>
                    </APIProvider>
                  </div>
                </MiniMapErrorBoundary>
              ) : (
                <div className="studio-subcard p-3 text-xs text-stone-600 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>
                    Interactive map picker activates automatically when a valid Google Maps API key is bound; enter or capture GPS coordinates above.
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Field Description
              </label>
              <textarea
                rows={3}
                required
                minLength={3}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm studio-input"
              />
            </div>

            {submitError && (
              <div className="p-3 rounded-none bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {submitError}
              </div>
            )}

            {submittedId && (
              <div className="p-3.5 rounded-none bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[11px] bg-emerald-700 text-white px-1.5 py-0.5 rounded-none">DOCKET CREATED</span>
                  <span>
                    Incident <span className="font-mono font-semibold">{submittedId}</span> saved with status <span className="font-mono">pending / open</span>.
                  </span>
                </div>
                {submittedRecord && (
                  <button
                    type="button"
                    onClick={() => onSelectIncident(submittedRecord)}
                    className="px-3 py-1 bg-emerald-700 text-white font-medium rounded hover:bg-emerald-800 transition-colors whitespace-nowrap"
                  >
                    Inspect Report
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold studio-btn-accent"
            >
              {submitting
                ? 'Submitting Report...'
                : user
                  ? 'Submit Road Damage Report'
                  : 'Sign In & Submit Report'}
            </button>
          </div>
        </form>
      </section>

      {/* Recent Street Reports Registry */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5dec0] pb-4">
          <div>
            <h2 className="font-editorial text-2xl font-medium text-stone-900">
              Recent street reports &amp; observations
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Select any row to inspect uploaded photo evidence, priority breakdown, and status history
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#f0efe9] rounded-none border border-stone-200">
              <button
                type="button"
                onClick={() => setTrackerMode('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  trackerMode === 'all' ? 'bg-white text-stone-900' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                All Public ({incidents.length})
              </button>
              <button
                type="button"
                onClick={() => setTrackerMode('mine')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  trackerMode === 'mine' ? 'bg-white text-stone-900' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                My Reports ({userIncidents.length})
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={trackerSearch}
                onChange={(e) => setTrackerSearch(e.target.value)}
                placeholder="Search ID, road, ward..."
                aria-label="Search tracked incident reports"
                className="pl-8 pr-8 py-1.5 text-xs studio-input w-56"
              />
              {trackerSearch && (
                <button
                  type="button"
                  onClick={() => setTrackerSearch('')}
                  aria-label="Clear tracker search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {loadingIncidents && trackedRows.length === 0 ? (
          <div className="space-y-2.5 py-2">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-11 bg-stone-200/60 rounded-none animate-pulse" />
            ))}
          </div>
        ) : trackedRows.length === 0 ? (
          <div className="py-10 text-center text-sm text-stone-500 border border-dashed border-stone-300 rounded-none space-y-2">
            <p>
              {trackerMode === 'mine' && !user
                ? 'Sign in with Google to view your personal submitted incident reports.'
                : 'No incidents match the selected filter.'}
            </p>
            {trackerSearch && (
              <button
                type="button"
                onClick={() => setTrackerSearch('')}
                className="px-3 py-1.5 text-xs studio-btn-secondary"
              >
                Clear Search
              </button>
            )}
          </div>
        ) : (
          <div className="studio-card overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500 bg-[#f6f5f0]">
                  <th className="py-3 px-4 font-medium">Incident ID</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Corridor &amp; Ward</th>
                  <th className="py-3 px-4 font-medium">Provenance</th>
                  <th className="py-3 px-4 font-medium">Verification</th>
                  <th className="py-3 px-4 font-medium">Resolution</th>
                  <th className="py-3 px-4 text-right font-medium">Priority</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {trackedRows.map((inc) => (
                  <tr
                    key={inc.id}
                    onClick={() => onSelectIncident(inc)}
                    className="hover:bg-[#faf9f5] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-blue-700 font-medium whitespace-nowrap">
                      {inc.id}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono font-semibold text-stone-800">{inc.damageClass}</span>
                      <span className="text-stone-400 mx-1.5">·</span>
                      <span className="text-stone-600">{inc.damageLabel}</span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-stone-900">{inc.roadName}</div>
                      <div className="text-stone-500">{inc.ward} · {inc.roadClass}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                      {inc.dataSource === 'demonstration' ? 'DEMONSTRATION' : 'CITIZEN REPORT'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-medium">
                      <span
                        className={
                          inc.verificationStatus === 'verified'
                            ? 'text-emerald-700'
                            : inc.verificationStatus === 'rejected'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                        }
                      >
                        {inc.verificationStatus === 'verified'
                          ? 'Verified'
                          : inc.verificationStatus === 'rejected'
                            ? 'Rejected'
                            : 'Pending'}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-stone-600 font-mono">
                      {inc.resolutionStatus}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-stone-900">
                      {inc.priorityScore.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
