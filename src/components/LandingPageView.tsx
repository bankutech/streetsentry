import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  HardHat,
  Layers,
  MapPin,
  Search,
  ShieldCheck,
  Truck,
  Users,
  Wrench,
} from './icons';
import { useStreetSentry } from '../context/StreetSentryContext';
import { HeroRoad3D } from './HeroRoad3D';
import { TornPaperHighlight } from './TornPaperHighlight';

type DestinationTab =
  | 'overview'
  | 'operations'
  | 'geospatial'
  | 'corridor3d'
  | 'research'
  | 'admin'
  | 'login';

type WorkflowStage = 'detect' | 'locate' | 'prioritize' | 'validate';
type DefectClassKey = 'D40' | 'D20' | 'D00' | 'D10';

interface DefectSpec {
  code: DefectClassKey;
  name: string;
  severity: string;
  hazard: string;
  image: string;
  detectionExplanation: string;
  recommendedAction: string;
  standardsRef: string;
}

const DEFECT_SPECS: Record<DefectClassKey, DefectSpec> = {
  D40: {
    code: 'D40',
    name: 'Bowl-Shaped Pothole Cavity',
    severity: 'Severity 4–5 (Critical)',
    hazard: 'Tire puncture, rim damage, two-wheeler vehicle loss of control',
    image: '/src/assets/images/sample_pothole_d40_1794980693203.jpg',
    detectionExplanation:
      'Circular or irregular surface depression caused by localized asphalt fatigue and moisture intrusion into the granular base. Gemini Flash Vision detects perimeter edges, shadow depth, and surface area.',
    recommendedAction:
      'Saw-cut square boundary 150mm beyond distressed perimeter, excavate wet sub-base, apply bituminous tack coat, and compact hot-mix asphalt (HMA) in 50mm compacted lifts.',
    standardsRef: 'IRC:82-2015 Clause 4.3 (Pothole Patching)',
  },
  D20: {
    code: 'D20',
    name: 'Alligator Fatigue Cracking',
    severity: 'Severity 3–4 (High Structural)',
    hazard: 'Accelerated structural collapse of roadbed under heavy axle load',
    image: '/src/assets/images/sample_alligator_d20_1794980694726.jpg',
    detectionExplanation:
      'Interconnected polygonal crack network resembling reptilian hide. Caused by repeated cyclic wheel loading exceeding the tensile strain capacity of the asphalt wearing course.',
    recommendedAction:
      'Full-depth milling of affected section, re-compaction of underlying granular subgrade, placement of geo-synthetic reinforcement grid, and application of a dense bituminous macadam overlay.',
    standardsRef: 'IRC:SP:84-2014 & ASTM D6433 Clause 8.2',
  },
  D00: {
    code: 'D00',
    name: 'Longitudinal Wheelpath Crack',
    severity: 'Severity 2–3 (Moderate)',
    hazard: 'Water seepage into wheelpath subgrade leading to secondary potholing',
    image: '/src/assets/images/sample_longitudinal_d00_1794980694648.jpg',
    detectionExplanation:
      'Linear cracks running parallel to the direction of vehicular travel, predominantly along pavement construction joints or heavy commercial vehicle wheel tracks.',
    recommendedAction:
      'High-pressure hot-air lance cleaning to remove debris, followed by hot-poured elastomeric modified bitumen crack sealant compacted flush with surface.',
    standardsRef: 'IRC:82-2015 Clause 3.2 (Crack Sealing)',
  },
  D10: {
    code: 'D10',
    name: 'Transverse Thermal Crack',
    severity: 'Severity 2–3 (Moderate)',
    hazard: 'Roughness escalation, moisture infiltration into sub-base',
    image: '/src/assets/images/hero_road_survey_1794980692181.jpg',
    detectionExplanation:
      'Cracks extending perpendicular to the road centerline, primarily induced by diurnal thermal contraction and shrinkage stresses in aging asphalt binder.',
    recommendedAction:
      'Rout crack reservoir to 15mm width, clean with compressed air, and seal with low-viscosity polymer-modified bituminous mastic.',
    standardsRef: 'IRC:82-2015 Clause 3.3 (Transverse Joint Sealing)',
  },
};

const STAGE_DETAILS: Record<
  WorkflowStage,
  {
    stepNumber: string;
    tag: string;
    title: string;
    whatHappens: string;
    whyItMatters: string;
    inputs: string;
    outputs: string;
    municipalValue: string;
  }
> = {
  detect: {
    stepNumber: '01',
    tag: 'Automated Vision',
    title: 'Automated RDD2022 Pavement Distress Classification',
    whatHappens:
      'Every citizen photo or municipal dashcam frame is ingested through a structured multimodal Gemini vision inference pipeline. The model pinpoints bounding boxes, categorizes distress (D00–D44), measures pixel ratios, and estimates physical repair volume.',
    whyItMatters:
      'Eliminates subjective human guesswork from road complaint logs. Municipal engineers receive objective, standardized distress classifications within seconds of report submission.',
    inputs: 'Field smartphone JPEG/PNG, GPS EXIF metadata, citizen descriptive notes',
    outputs: 'RDD2022 distress code, bounding box [ymin, xmin, ymax, xmax], severity 1–5, estimated volume (m³)',
    municipalValue: 'Reduces on-site preliminary inspection visits by up to 70%, saving hundreds of engineering hours.',
  },
  locate: {
    stepNumber: '02',
    tag: 'Spatial Density',
    title: 'Metric-Projected DBSCAN Hotspot Clustering',
    whatHappens:
      'Raw WGS84 geographic coordinates (latitude, longitude) are projected onto a local Euclidean tangent plane centered on Bengaluru (12.9716°N). A density-based spatial clustering algorithm (DBSCAN) groups nearby defects within a metric radius (ε = 220m, minPts = 2).',
    whyItMatters:
      'Isolated potholes are usually symptoms; clustered defects signify structural sub-base failure along an entire corridor. Traditional degree-based distance metrics cause latitude distortion.',
    inputs: 'Tangent-plane metric coordinates (Δx, Δy in meters), spatial epsilon threshold ε, minPts',
    outputs: 'Cluster IDs, core vs. border point roles, cluster centroid coordinates, spatial silhouette score',
    municipalValue: 'Directs municipal paving trucks to batch-repair continuous failing corridors rather than isolated patches.',
  },
  prioritize: {
    stepNumber: '03',
    tag: 'Transparent Triage',
    title: 'Explainable 5-Factor Maintenance Dispatch Matrix',
    whatHappens:
      'Each road defect is evaluated through a transparent multi-factor formula: P = 100 × (0.35S + 0.25R + 0.20E + 0.10C + 0.10T), weighting verified severity, cluster recurrence, corridor traffic volume, critical facility access, and unresolved age.',
    whyItMatters:
      'Prevents subjective or politically pressured repair scheduling. Work orders are ranked purely by physical danger, public exposure, and institutional accountability.',
    inputs: 'Calibrated distress severity (S), cluster recurrence density (R), road traffic class (E), hospital access (C), report age (T)',
    outputs: 'Normalized 0–100 Priority Score P, sortable dispatch queue, stacked attribution bar chart',
    municipalValue: 'Gives elected corporators, commissioners, and citizens an auditable mathematical basis for road maintenance budgets.',
  },
  validate: {
    stepNumber: '04',
    tag: 'Reproducible Science',
    title: 'Reproducible Data Science & Benchmark Evaluation',
    whatHappens:
      'All observations pass through an open, executable TypeScript data science engine featuring custom NumPy NDArray buffer slicing, view-vs-copy semantics, IQR outlier detection, modal imputation, and RDD2022 benchmark confusion matrices.',
    whyItMatters:
      'Government and civic data systems cannot be black boxes. Every calculation, filter, and statistical metric is inspectable, auditable, and reproducible.',
    inputs: 'Raw municipal incident CSV register, RDD2022 ground-truth annotations, IQR filter bounds',
    outputs: 'Cleaned DataFrame tables, confusion matrices, Pearson correlation coefficients, downloadable CSV/JSON audit files',
    municipalValue: 'Ensures compliance with academic accreditation standards, Open Government Data mandates, and PWD audit requirements.',
  },
};

export const LandingPageView: React.FC<{
  onNavigateTab: (tab: DestinationTab) => void;
}> = ({ onNavigateTab }) => {
  const { user, incidents, dbscanResult } = useStreetSentry();

  const [activeStage, setActiveStage] = useState<WorkflowStage>('detect');
  const [selectedDefectCode, setSelectedDefectCode] = useState<DefectClassKey>('D40');
  const [ticketQuery, setTicketQuery] = useState('');
  const [ticketNotice, setTicketNotice] = useState('');

  const stats = useMemo(() => {
    const verified = incidents.filter((i) => i.verificationStatus === 'verified').length;
    const resolved = incidents.filter((i) => i.resolutionStatus === 'resolved').length;
    const active = incidents.filter((i) => i.resolutionStatus !== 'resolved').length;
    const meanP =
      incidents.length > 0
        ? incidents.reduce((sum, i) => sum + i.priorityScore, 0) / incidents.length
        : 0;

    return {
      total: incidents.length,
      verified,
      active,
      resolved,
      clusters: dbscanResult.clusterCount,
      silhouette: dbscanResult.silhouetteScore.toFixed(3),
      meanPriority: meanP.toFixed(1),
    };
  }, [incidents, dbscanResult]);

  const handleLookupTicket = (e: React.FormEvent) => {
    e.preventDefault();
    const q = ticketQuery.trim();
    if (!q) return;
    const match = incidents.find(
      (inc) => inc.id.toLowerCase() === q.toLowerCase() || inc.id.toLowerCase().includes(q.toLowerCase())
    );
    if (match) {
      setTicketNotice('');
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'operations');
      url.searchParams.set('incident', match.id);
      window.history.pushState({}, '', url.toString());
      onNavigateTab('operations');
    } else {
      setTicketNotice(`No docket matching "${q}" found in active ward survey.`);
    }
  };

  const selectedDefect = DEFECT_SPECS[selectedDefectCode];
  const stage = STAGE_DETAILS[activeStage];

  return (
    <div className="space-y-12 sm:space-y-16">
      {/* Hero Section: "See the damage. Understand the risk. Fix the road." */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        <div className="lg:col-span-6 space-y-6">
          <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-stone-900 leading-[1.08] [text-wrap:balance]">
            See the damage.{' '}
            <span className="italic font-normal text-stone-700">Understand the risk.</span>{' '}
            <TornPaperHighlight rotate={-0.9}>Fix the road.</TornPaperHighlight>
          </h1>

          <p className="text-base sm:text-lg text-stone-600 leading-relaxed font-sans max-w-xl">
            StreetSentry connects citizen observations, AI-powered pavement inspection, geospatial intelligence, and municipal maintenance operations to help cities identify and resolve road damage faster.
          </p>

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigateTab('overview')}
              className="inline-flex items-center gap-2 px-6 py-3.5 text-sm studio-btn-accent shadow-sm hover:shadow whitespace-nowrap"
            >
              Report Road Damage
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('corridor3d')}
              className="inline-flex items-center gap-2 px-5 py-3.5 text-sm studio-btn-secondary whitespace-nowrap"
            >
              <Boxes className="w-4 h-4 text-blue-700" />
              Explore 3D Digital Twin
            </button>
          </div>

          {/* Track My Report Quick Form */}
          <div className="pt-2">
            <form onSubmit={handleLookupTicket} className="max-w-md flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={ticketQuery}
                  onChange={(e) => {
                    setTicketQuery(e.target.value);
                    setTicketNotice('');
                  }}
                  placeholder="Track My Report (e.g. BBMP-2024-W103-019)..."
                  className="w-full text-xs font-mono py-2.5 pl-3 pr-8 rounded border border-[#e2d8c3] bg-[#fbf9f4] text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-700 shadow-2xs"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 text-xs font-sans font-medium bg-stone-900 text-stone-50 rounded hover:bg-stone-800 transition-colors whitespace-nowrap"
              >
                Track Docket
              </button>
            </form>
            {ticketNotice && (
              <p className="text-[11px] font-mono text-rose-700 mt-1.5">{ticketNotice}</p>
            )}
          </div>

          {/* Engineering Verification Standards */}
          <div className="pt-2 border-t border-stone-200/90 text-xs text-stone-600 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="text-stone-400 font-bold">[01]</span>
              <span>RDD2022 Distress Standard (D00-D44)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-stone-400 font-bold">[02]</span>
              <span>Physical Metric DBSCAN (ε in meters)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-stone-400 font-bold">[03]</span>
              <span>Transparent 5-Factor Triage Matrix</span>
            </span>
          </div>
        </div>

        {/* Right: Embedded Interactive 3D Urban Road Corridor Component */}
        <div className="lg:col-span-6">
          <HeroRoad3D
            onSelectDefect={(code) => {
              if (code === 'D40' || code === 'D20' || code === 'D00' || code === 'D10') {
                setSelectedDefectCode(code as DefectClassKey);
              }
            }}
            onExploreFullTwin={() => onNavigateTab('corridor3d')}
          />
        </div>
      </section>

      {/* 3. Live Intelligence Section: Real Project Data */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#e2d8c3] pb-2 text-xs font-mono uppercase text-stone-500 tracking-wider">
          <span>Live Municipal Infrastructure Indicators</span>
          <span className="text-emerald-700 font-bold">● Active Telemetry Feed</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5 sm:gap-4">
          <div className="canva-docket p-4 sm:p-5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-500">
              01 / Reports Received
            </div>
            <div className="text-3xl font-bold font-mono tabular-nums text-stone-900 mt-1">
              {stats.total}
            </div>
            <div className="text-xs text-stone-600 mt-1">Cleaned citizen &amp; survey reports</div>
          </div>

          <div className="canva-docket p-4 sm:p-5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-500">
              02 / Verified Defects
            </div>
            <div className="text-3xl font-bold font-mono tabular-nums text-emerald-800 mt-1">
              {stats.verified}
            </div>
            <div className="text-xs text-stone-600 mt-1">Validated by engineering auditors</div>
          </div>

          <div className="canva-docket p-4 sm:p-5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-500">
              03 / Active Triage Cases
            </div>
            <div className="text-3xl font-bold font-mono tabular-nums text-amber-800 mt-1">
              {stats.active}
            </div>
            <div className="text-xs text-stone-600 mt-1">Queued for field dispatch</div>
          </div>

          <div className="canva-docket p-4 sm:p-5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-500">
              04 / High-Priority Hotspots
            </div>
            <div className="text-3xl font-bold font-mono tabular-nums text-blue-800 mt-1">
              {stats.clusters}
            </div>
            <div className="text-xs text-stone-600 mt-1">DBSCAN clusters (ε = 220m)</div>
          </div>

          <div className="canva-docket p-4 sm:p-5 col-span-2 md:col-span-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-500">
              05 / Resolved Incidents
            </div>
            <div className="text-3xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {stats.resolved}
            </div>
            <div className="text-xs text-stone-600 mt-1">Completed repairs verified</div>
          </div>
        </div>
      </section>

      {/* 4. How StreetSentry Works: 4-Stage Interactive Process */}
      <section className="space-y-8">
        <div className="border-b border-[#e5dec0] pb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-stone-500">
              End-to-End System Workflow
            </div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900 mt-1">
              How StreetSentry transforms street data into asphalt repair
            </h2>
          </div>
          <span className="text-xs font-mono text-stone-500">
            Click any stage to inspect operational mechanics
          </span>
        </div>

        {/* 4 Interactive Process Step Tabs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              { id: 'detect', step: '01', label: 'Detect', desc: 'RDD2022 Vision Inspection' },
              { id: 'locate', step: '02', label: 'Locate', desc: 'Metric DBSCAN Hotspots' },
              { id: 'prioritize', step: '03', label: 'Prioritize', desc: '5-Factor Triage Matrix' },
              { id: 'validate', step: '04', label: 'Validate', desc: 'Reproducible Science' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveStage(item.id)}
              className={`p-4 text-left rounded-none border transition-all ${
                activeStage === item.id
                  ? 'bg-stone-900 text-white border-stone-900 shadow-md scale-[1.01]'
                  : 'bg-[#fcfbf8] text-stone-700 border-[#e4dcce] hover:bg-[#f7f4ec]'
              }`}
            >
              <div
                className={`text-xs font-mono font-bold mb-1 ${
                  activeStage === item.id ? 'text-amber-300' : 'text-stone-400'
                }`}
              >
                STAGE {item.step}
              </div>
              <div className="font-editorial text-base font-bold">{item.label}</div>
              <div
                className={`text-xs mt-0.5 truncate ${
                  activeStage === item.id ? 'text-stone-300' : 'text-stone-500'
                }`}
              >
                {item.desc}
              </div>
            </button>
          ))}
        </div>

        {/* Active Stage Deep-Dive Card */}
        <div className="canva-docket p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5dec0] pb-4">
            <div className="flex items-center gap-3">
              <span className="canva-stamp border-stone-400 text-stone-800 bg-[#f7f3ea] text-xs">
                Stage {stage.stepNumber} · {stage.tag}
              </span>
              <h3 className="font-editorial text-xl sm:text-2xl font-bold text-stone-900">
                {stage.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                if (activeStage === 'detect') onNavigateTab('overview');
                if (activeStage === 'locate') onNavigateTab('geospatial');
                if (activeStage === 'prioritize') onNavigateTab('operations');
                if (activeStage === 'validate') onNavigateTab('research');
              }}
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1.5"
            >
              Launch Dedicated Module &rarr;
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs sm:text-sm text-stone-700 leading-relaxed">
            <div className="space-y-4">
              <div>
                <span className="font-bold text-stone-900 uppercase font-mono text-xs block mb-1">
                  What Happens:
                </span>
                <p>{stage.whatHappens}</p>
              </div>

              <div>
                <span className="font-bold text-stone-900 uppercase font-mono text-xs block mb-1">
                  Why It Matters:
                </span>
                <p>{stage.whyItMatters}</p>
              </div>
            </div>

            <div className="space-y-4 bg-[#f7f4ec] p-5 rounded-none border border-[#e5ded0]">
              <div>
                <span className="font-bold text-stone-900 uppercase font-mono text-xs block mb-1 text-stone-800">
                  Information Ingested (Inputs):
                </span>
                <p className="font-mono text-xs text-stone-600 bg-white p-2 rounded border border-stone-200">
                  {stage.inputs}
                </p>
              </div>

              <div>
                <span className="font-bold text-stone-900 uppercase font-mono text-xs block mb-1 text-stone-800">
                  Information Produced (Outputs):
                </span>
                <p className="font-mono text-xs text-stone-600 bg-white p-2 rounded border border-stone-200">
                  {stage.outputs}
                </p>
              </div>

              <div>
                <span className="font-bold text-emerald-800 uppercase font-mono text-xs block mb-1">
                  Municipal Operational Value:
                </span>
                <p className="text-emerald-950 font-medium">{stage.municipalValue}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Pavement Damage Classification Showcase (D00, D10, D20, D40) */}
      <section className="space-y-8">
        <div className="border-b border-[#e5dec0] pb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-stone-500">
              RDD2022 Distress Taxonomy &amp; IRC Maintenance Specs
            </div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900 mt-1">
              Pavement distress catalog &amp; repair specifications
            </h2>
          </div>
          <span className="text-xs font-mono text-stone-500">
            Click any defect class to inspect engineering guidelines
          </span>
        </div>

        {/* 4 Distress Selector Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(['D40', 'D20', 'D00', 'D10'] as DefectClassKey[]).map((code) => {
            const spec = DEFECT_SPECS[code];
            const isSelected = selectedDefectCode === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setSelectedDefectCode(code)}
                className={`p-3.5 text-left rounded-none border transition-all ${
                  isSelected
                    ? 'bg-[#1e293b] text-white border-[#0f172a] shadow-sm'
                    : 'bg-[#fcfbf8] text-stone-800 border-[#e4dcce] hover:bg-[#f7f4ec]'
                }`}
              >
                <div
                  className={`text-[10px] font-mono font-bold uppercase ${
                    isSelected ? 'text-amber-300' : 'text-stone-500'
                  }`}
                >
                  CLASS {code}
                </div>
                <div className="font-editorial text-sm font-semibold truncate mt-0.5">{spec.name}</div>
              </button>
            );
          })}
        </div>

        {/* Detailed Defect Inspection Panel */}
        <div className="canva-docket p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5">
            <div className="canva-polaroid rotate-[-1deg] hover:rotate-0 transition-transform duration-300 relative">
              <div className="canva-tape" aria-hidden="true" />
              <div className="aspect-[4/3] rounded-xs overflow-hidden border border-stone-300 bg-stone-900 scanner-overlay relative">
                <img
                  src={selectedDefect.image}
                  alt={selectedDefect.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="pt-2.5 px-1 flex items-center justify-between text-[11px] text-stone-600">
                <span className="font-mono font-bold text-stone-800">{selectedDefect.code} · Field Evidence</span>
                <span className="canva-stamp border-stone-400 text-stone-700 bg-[#f7f3ea] text-[9px] py-0.5 px-1">
                  IRC Compliant
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono font-bold text-rose-800 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded">
                {selectedDefect.severity}
              </span>
              <span className="text-xs font-mono text-stone-500 bg-stone-100 px-2.5 py-0.5 rounded border border-stone-200">
                {selectedDefect.standardsRef}
              </span>
            </div>

            <h3 className="font-editorial text-2xl font-bold text-stone-900">
              {selectedDefect.name}
            </h3>

            <div className="space-y-3 text-xs sm:text-sm text-stone-700 leading-relaxed font-sans">
              <div>
                <span className="font-bold text-stone-900 font-mono text-xs block mb-0.5">
                  Distress Characteristics &amp; Risk:
                </span>
                <p>{selectedDefect.detectionExplanation}</p>
                <p className="text-rose-700 font-medium mt-1">Hazard: {selectedDefect.hazard}</p>
              </div>

              <div className="bg-[#f7f4ec] p-4 rounded-none border border-[#e5ded0]">
                <span className="font-bold text-stone-900 font-mono text-xs block mb-1">
                  Recommended Engineering Remediation:
                </span>
                <p className="text-stone-800">{selectedDefect.recommendedAction}</p>
              </div>
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateTab('overview')}
                className="px-4 py-2 text-xs studio-btn-accent inline-flex items-center gap-1.5"
              >
                Report a {selectedDefect.code} Defect <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 6. 3D Digital Twin Promotion Feature */}
      <section className="canva-docket p-8 sm:p-10 bg-linear-to-r from-[#fbf8f0] via-[#f7f3ea] to-[#efeae0] border border-[#e2d8c3] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-blue-900 bg-blue-50 px-2.5 py-1 rounded border border-blue-200">
            <Boxes className="w-4 h-4" />
            <span>FULL-SCALE WEBGL CORRIDOR SIMULATION</span>
          </div>

          <h2 className="font-editorial text-2xl sm:text-3xl lg:text-4xl font-bold text-stone-900 leading-tight">
            Explore the 3D Road Inspection Digital Twin
          </h2>

          <p className="text-sm sm:text-base text-stone-600 leading-relaxed font-sans">
            Step into an interactive 64-meter urban arterial corridor rendered directly in your browser. Inspect procedural pothole cavities, road layers (subgrade, base, binder, wearing course), streetlight standards, and live defect telemetry.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1 text-xs text-stone-700 font-mono text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 bg-stone-500 shrink-0" />
              <span>Full Orbit Camera</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 bg-stone-500 shrink-0" />
              <span>Pothole Craters</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 bg-stone-500 shrink-0" />
              <span>Wireframe Mode</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 bg-stone-500 shrink-0" />
              <span>Telemetry HUD</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 bg-stone-500 shrink-0" />
              <span>Lighting Presets</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 bg-stone-500 shrink-0" />
              <span>Defect Telemetry</span>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigateTab('corridor3d')}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm studio-btn-primary shadow-sm hover:shadow"
            >
              Launch Full 3D Digital Twin
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-none overflow-hidden border border-stone-300 shadow-md aspect-[4/3] bg-stone-900 relative group cursor-pointer" onClick={() => onNavigateTab('corridor3d')}>
            <img
              src="/src/assets/images/landing_civic_corridor_1794998042609.jpg"
              alt="3D Digital Twin preview"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-90"
            />
            <div className="absolute inset-0 bg-stone-950/40 flex flex-col items-center justify-center p-6 text-center text-white">
              <Boxes className="w-12 h-12 text-blue-300 mb-2 animate-bounce" />
              <span className="font-editorial text-lg font-bold">Interactive 3D Corridor</span>
              <span className="text-xs font-mono text-stone-300 mt-1">Click to enter WebGL viewport</span>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Dual Customer-Centric Conversion Section: Citizens vs Municipal Teams */}
      <section className="space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="canva-stamp border-stone-400 text-stone-700 bg-[#f7f3ea] text-xs">
            CIVIC PARTICIPATION &amp; MUNICIPAL OPERATIONS
          </span>
          <h2 className="font-editorial text-3xl sm:text-4xl font-bold text-stone-900 tracking-tight">
            Make your streets safer, one report at a time.
          </h2>
          <p className="text-sm sm:text-base text-stone-600 font-sans">
            Whether you are a daily commuter reporting a dangerous crater or a municipal engineer scheduling hot-mix asphalt crews, StreetSentry provides dedicated tools.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Pillar 1: For Citizens */}
          <div className="canva-docket p-7 sm:p-8 space-y-6 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
                <Users className="w-4 h-4" />
                <span>FOR CITIZENS &amp; COMMUTERS</span>
              </div>
              <h3 className="font-editorial text-2xl font-bold text-stone-900">
                Report &amp; Track Road Damage
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed font-sans">
                Notice a dangerous pothole or road crack? Snap a photo, drop a pin on the map, and receive a permanent municipal tracking ID. Track verification and repair progress directly from your phone.
              </p>

              <div className="space-y-2 pt-2 text-xs text-stone-700">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-stone-500 bg-stone-100 px-1 py-0.5 border border-stone-200">01</span>
                  <span>No mandatory registration required for basic reporting</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-stone-500 bg-stone-100 px-1 py-0.5 border border-stone-200">02</span>
                  <span>Instant automated AI distress categorization</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-stone-500 bg-stone-100 px-1 py-0.5 border border-stone-200">03</span>
                  <span>Real-time tracking docket updates</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-stone-200">
              <button
                type="button"
                onClick={() => onNavigateTab('overview')}
                className="w-full py-3 px-4 studio-btn-accent text-sm font-semibold flex items-center justify-center gap-2"
              >
                Report Road Damage Now
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('operations')}
                className="w-full py-2.5 px-4 studio-btn-secondary text-xs font-medium text-center"
              >
                Browse Public Ward Reports
              </button>
            </div>
          </div>

          {/* Pillar 2: For Municipal Teams */}
          <div className="canva-docket p-7 sm:p-8 space-y-6 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-blue-900 bg-blue-50 px-2.5 py-1 rounded border border-blue-200">
                <HardHat className="w-4 h-4" />
                <span>FOR MUNICIPAL TEAMS &amp; CONTRACTORS</span>
              </div>
              <h3 className="font-editorial text-2xl font-bold text-stone-900">
                Manage Operations &amp; Priorities
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed font-sans">
                Prioritize maintenance schedules, review automated RDD2022 classifications, analyze DBSCAN failure corridors, and generate auditable repair worklists grounded in Indian Roads Congress standards.
              </p>

              <div className="space-y-2 pt-2 text-xs text-stone-700">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-stone-500 bg-stone-100 px-1 py-0.5 border border-stone-200">01</span>
                  <span>Transparent 5-factor priority scoring index</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-stone-500 bg-stone-100 px-1 py-0.5 border border-stone-200">02</span>
                  <span>Interactive DBSCAN physical metric clustering</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-stone-500 bg-stone-100 px-1 py-0.5 border border-stone-200">03</span>
                  <span>Immutable review audit logs &amp; role governance</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-stone-200">
              <button
                type="button"
                onClick={() => onNavigateTab('operations')}
                className="w-full py-3 px-4 studio-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
              >
                Open Operations Dispatch Queue
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab(user ? 'admin' : 'login')}
                className="w-full py-2.5 px-4 studio-btn-secondary text-xs font-medium text-center"
              >
                {user ? 'Admin & System Calibration' : 'Sign In as Officer / Operator'}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
