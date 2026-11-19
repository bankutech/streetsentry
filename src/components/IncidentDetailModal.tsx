import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Globe, X } from './icons';
import { useStreetSentry } from '../context/StreetSentryContext';
import { DAMAGE_CATALOG, IncidentHistoryEntry, IncidentRecord } from '../types/streetsentry';

function getDataSourceMeta(src: IncidentRecord['dataSource']) {
  switch (src) {
    case 'rdd2022_india':
      return {
        label: 'RDD2022 Research Benchmark (India Subset)',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
        license: 'CC BY-SA 4.0 · Sekimoto Lab, The University of Tokyo',
        isRealDataset: true,
      };
    case 'pavedistress':
      return {
        label: 'PaveDistress Multi-Sensor Survey',
        badgeClass: 'bg-blue-50 text-blue-800 border-blue-300',
        license: 'Open Access Research License · International Pavement Consortium',
        isRealDataset: true,
      };
    case 'roaddamage2026':
      return {
        label: 'Road Damage Dataset 2026 (Potholes, Cracks & Manholes)',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
        license: 'Open Database License (ODbL) · Smart City Road Damage Consortium',
        isRealDataset: true,
      };
    case 'attain_pavement':
      return {
        label: 'ATTAIN Pavement Distress Ground Truth',
        badgeClass: 'bg-purple-50 text-purple-800 border-purple-300',
        license: 'Academic Research License · ATTAIN Consortium',
        isRealDataset: true,
      };
    case 'user_submitted':
      return {
        label: 'Citizen Verified Field Report',
        badgeClass: 'bg-sky-50 text-sky-800 border-sky-300',
        license: 'Verified Citizen Science Telemetry',
        isRealDataset: false,
      };
    case 'demonstration':
    default:
      return {
        label: 'Baseline Demonstration Record',
        badgeClass: 'bg-stone-100 text-stone-700 border-stone-300',
        license: 'Synthetic Calibration Record',
        isRealDataset: false,
      };
  }
}

export const IncidentDetailModal: React.FC<{
  incident: IncidentRecord | null;
  onClose: () => void;
}> = ({ incident, onClose }) => {
  const { priorityBreakdowns, dbscanResult, fetchIncidentHistory } = useStreetSentry();
  const [history, setHistory] = useState<IncidentHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [standardsLoading, setStandardsLoading] = useState(false);
  const [standardsError, setStandardsError] = useState<string | null>(null);
  const [standardsResult, setStandardsResult] = useState<{
    summary: string;
    citations: Array<{ title: string; uri: string }>;
  } | null>(null);

  useEffect(() => {
    if (!incident) return;
    let cancelled = false;
    setImgFailed(false);
    setCopiedCoords(false);
    setStandardsError(null);
    setStandardsResult(null);
    setLoadingHistory(true);
    fetchIncidentHistory(incident.id)
      .then((rows) => {
        if (!cancelled) setHistory(rows);
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [incident, fetchIncidentHistory]);

  useEffect(() => {
    if (!incident) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [incident, onClose]);

  if (!incident) return null;

  const breakdown = priorityBreakdowns[incident.id];
  const clusterPoint = dbscanResult.points[incident.id];
  const cat = DAMAGE_CATALOG[incident.damageClass];
  const sourceMeta = getDataSourceMeta(incident.dataSource);

  const handleCopyCoords = async () => {
    try {
      await navigator.clipboard.writeText(`${incident.latitude.toFixed(6)}, ${incident.longitude.toFixed(6)}`);
      setCopiedCoords(true);
      setTimeout(() => setCopiedCoords(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleLookupStandards = async () => {
    setStandardsLoading(true);
    setStandardsError(null);
    try {
      const res = await fetch('/api/search-standards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          damageClass: incident.damageClass,
          ward: incident.ward,
          query: `Latest municipal asphalt repair specifications and IRC ASTM standards for ${incident.damageLabel} (${incident.damageClass}) on ${incident.roadClass} urban roads`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search grounding lookup failed.');
      setStandardsResult({
        summary: data.summary,
        citations: Array.isArray(data.citations) ? data.citations : [],
      });
    } catch (err: unknown) {
      setStandardsError(err instanceof Error ? err.message : 'Unable to fetch grounded repair standards.');
    } finally {
      setStandardsLoading(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-stone-950/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Incident ${incident.id} details`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="canva-docket max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 relative border-[#ded5c2] rounded-sm"
      >
        <div className="canva-folder-tab">FIELD DOSSIER &middot; {incident.id}</div>
        <div className="canva-tape" aria-hidden="true" />
        <div className="canva-tape-ochre" aria-hidden="true" />

        <div className="flex items-start justify-between gap-4 border-b border-[#e5dec0] pb-4 pt-1">
          <div>
            <div className="canva-stamp border-stone-400 text-stone-700 bg-[#f7f3ea] mb-1.5">
              Official Field Dossier &middot; {incident.id}
            </div>
            <h2 className="font-editorial text-2xl font-medium text-stone-900">
              {incident.damageClass}: {incident.damageLabel}
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <span className={`px-2 py-0.5 text-xs font-mono font-medium rounded border ${sourceMeta.badgeClass}`}>
                {sourceMeta.label}
              </span>
              <span className="text-xs text-stone-500 font-sans">
                {incident.roadName} · {incident.ward} ({incident.roadClass})
              </span>
            </div>
            {sourceMeta.isRealDataset && (
              <p className="text-[11px] text-stone-500 mt-1 font-mono">
                Attribution: {sourceMeta.license}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-none transition-colors"
            aria-label="Close incident modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-5 space-y-3">
            <div className="aspect-[4/3] w-full rounded-none overflow-hidden border border-stone-200 bg-stone-900">
              {!imgFailed ? (
                <img
                  src={incident.imageUrl}
                  alt={incident.damageLabel}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-4 text-xs font-mono text-stone-300 bg-stone-800">
                  Inspection photo unavailable ({incident.damageClass})
                </div>
              )}
            </div>
            <div className="studio-subcard p-3.5 text-xs font-mono text-stone-600 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span>
                  {incident.latitude.toFixed(6)}, {incident.longitude.toFixed(6)}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCoords()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-stone-300 rounded text-[11px] font-sans font-medium text-stone-700 hover:bg-stone-50"
                >
                  {copiedCoords ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copy GPS
                    </>
                  )}
                </button>
              </div>
              <div>Model Source: {incident.predictionSource}</div>
              <div>Image SHA-256: {incident.imageHash}</div>
              <div>Submitted: {new Date(incident.createdAt).toLocaleString()}</div>
            </div>
          </div>

          <div className="md:col-span-7 space-y-5">
            <div className="grid grid-cols-3 divide-x divide-stone-200 border border-stone-200 rounded-none bg-white text-xs">
              <div className="p-3.5">
                <div className="text-stone-500">Priority Score</div>
                <div className="text-xl font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                  {incident.priorityScore.toFixed(1)}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-stone-500">Confidence / Sev</div>
                <div className="text-xl font-bold font-mono tabular-nums text-blue-700 mt-0.5">
                  {(incident.confidence * 100).toFixed(0)}% · {incident.severity}/5
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-stone-500">DBSCAN Cluster</div>
                <div className="text-sm font-bold font-mono text-stone-900 mt-1">
                  {clusterPoint && clusterPoint.clusterId > 0
                    ? `#${clusterPoint.clusterId} (${clusterPoint.pointRole})`
                    : 'Isolated Noise'}
                </div>
              </div>
            </div>

            <div className="space-y-2 text-sm">
              <div className="text-xs font-semibold text-stone-700">Field Observation &amp; Treatment</div>
              <p className="text-stone-700 leading-relaxed">{incident.description}</p>
              <p className="text-xs text-stone-600">
                <span className="font-medium text-stone-800">Standard Remediation:</span> {cat.repairMethod}
              </p>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => void handleLookupStandards()}
                  disabled={standardsLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs studio-btn-secondary disabled:opacity-60"
                >
                  <Globe className="w-3.5 h-3.5 text-blue-700" />
                  {standardsLoading
                    ? 'Searching repair standards...'
                    : 'Lookup Live Engineering Standards (Google Search)'}
                </button>
              </div>

              {standardsError && (
                <div className="p-2.5 rounded-none bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {standardsError}
                </div>
              )}

              {standardsResult && (
                <div className="studio-subcard p-3.5 space-y-2 text-xs">
                  <div className="font-semibold text-stone-900">
                    Google Search Grounded Standards (gemini-4-hydrogen)
                  </div>
                  <p className="text-stone-700 whitespace-pre-wrap leading-relaxed">
                    {standardsResult.summary}
                  </p>
                  {standardsResult.citations.length > 0 && (
                    <div className="pt-2 border-t border-stone-200 space-y-1">
                      <div className="text-[10px] font-semibold text-stone-500 uppercase tracking-wider">
                        Web Sources
                      </div>
                      <ul className="space-y-1">
                        {standardsResult.citations.slice(0, 4).map((c) => (
                          <li key={c.uri}>
                            <a
                              href={c.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline break-all"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span>{c.title}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>

            {breakdown && (
              <div className="studio-subcard p-4 space-y-2.5 text-xs">
                <div className="font-semibold text-stone-900">
                  Explainable Priority Factor Breakdown
                </div>
                <div className="grid grid-cols-5 gap-2 font-mono tabular-nums text-center">
                  <div className="p-2 bg-white border border-stone-200 rounded">
                    <div className="text-stone-500">Severity</div>
                    <div className="font-bold text-stone-900">+{breakdown.weightedContributions.severity}</div>
                  </div>
                  <div className="p-2 bg-white border border-stone-200 rounded">
                    <div className="text-stone-500">Recur.</div>
                    <div className="font-bold text-stone-900">+{breakdown.weightedContributions.recurrence}</div>
                  </div>
                  <div className="p-2 bg-white border border-stone-200 rounded">
                    <div className="text-stone-500">Exposure</div>
                    <div className="font-bold text-stone-900">+{breakdown.weightedContributions.exposure}</div>
                  </div>
                  <div className="p-2 bg-white border border-stone-200 rounded">
                    <div className="text-stone-500">Confid.</div>
                    <div className="font-bold text-stone-900">+{breakdown.weightedContributions.confidence}</div>
                  </div>
                  <div className="p-2 bg-white border border-stone-200 rounded">
                    <div className="text-stone-500">Age</div>
                    <div className="font-bold text-stone-900">+{breakdown.weightedContributions.age}</div>
                  </div>
                </div>
                <p className="text-stone-600">{breakdown.explanation}</p>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-stone-700">
                Verification &amp; Status History ({incident.verificationStatus} / {incident.resolutionStatus})
              </div>
              {loadingHistory ? (
                <div className="space-y-2">
                  <div className="h-10 bg-stone-200/70 rounded-none animate-pulse" />
                </div>
              ) : history.length === 0 ? (
                <div className="studio-subcard text-xs text-stone-500 p-3">
                  Initial baseline record ({incident.verificationStatus}/{incident.resolutionStatus}). Operator reviews append immutable history entries here.
                </div>
              ) : (
                <ul className="space-y-2 text-xs">
                  {history.map((h) => (
                    <li key={h.id} className="studio-subcard p-2.5 flex justify-between gap-3">
                      <div>
                        <span className="font-semibold text-stone-900">{h.actorName}</span>{' '}
                        <span className="font-mono text-stone-500">[{h.previousStatus} &rarr; {h.newStatus}]</span>
                        <div className="text-stone-600 mt-0.5">{h.note}</div>
                      </div>
                      <span className="font-mono text-stone-400 shrink-0">
                        {new Date(h.createdAt).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
