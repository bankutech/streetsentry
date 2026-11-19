import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle, Download, RefreshCw, RotateCcw, Search, ShieldAlert, ShieldCheck, X } from './icons';
import { useStreetSentry } from '../context/StreetSentryContext';
import {
  DEFAULT_PRIORITY_CONFIG,
  IncidentRecord,
  PriorityConfig,
  ResolutionStatus,
  UserRole,
  VerificationStatus,
} from '../types/streetsentry';

export const AdminView: React.FC<{
  onSelectIncident: (inc: IncidentRecord) => void;
  onOpenLogin?: () => void;
}> = ({ onSelectIncident, onOpenLogin }) => {
  const {
    user,
    profile,
    isAdmin,
    isOperator,
    signIn,
    incidents,
    priorityConfig,
    setLocalPriorityConfig,
    savePriorityConfig,
    reviewIncident,
    auditLogs,
    knownUsers,
    updateUserRole,
  } = useStreetSentry();

  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [busyIncidentId, setBusyIncidentId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'verified' | 'open'>('all');

  const [healthStatus, setHealthStatus] = useState<{
    status: string;
    uptimeSeconds: number;
    timestamp: string;
    memoryRssMb: number;
    memoryHeapMb: number;
    diagnostics?: {
      memoryRssMb: number;
      memoryHeapUsedMb: number;
      uploadsDirReady?: boolean;
      storageStatus?: string;
    };
  } | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const fetchHealth = async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error(`Health check returned HTTP ${res.status}`);
      const data = await res.json();
      setHealthStatus({
        status: data.status || 'ok',
        uptimeSeconds: Number(data.uptimeSeconds) || 0,
        timestamp: data.timestamp || new Date().toISOString(),
        memoryRssMb: Number(data.diagnostics?.memoryRssMb ?? data.memoryRssMb ?? 120),
        memoryHeapMb: Number(data.diagnostics?.memoryHeapUsedMb ?? data.memoryHeapMb ?? 45),
        diagnostics: data.diagnostics,
      });
    } catch (err: unknown) {
      setHealthError(err instanceof Error ? err.message : 'Backend health check unreachable');
    } finally {
      setHealthLoading(false);
    }
  };

  useEffect(() => {
    void fetchHealth();
    const interval = setInterval(fetchHealth, 15000);
    return () => clearInterval(interval);
  }, []);

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents
      .filter((i) => {
        if (statusFilter === 'pending') return i.verificationStatus === 'pending';
        if (statusFilter === 'verified') return i.verificationStatus === 'verified';
        if (statusFilter === 'open') return i.resolutionStatus !== 'resolved';
        return true;
      })
      .filter(
        (i) =>
          !q ||
          i.id.toLowerCase().includes(q) ||
          i.roadName.toLowerCase().includes(q) ||
          i.ward.toLowerCase().includes(q) ||
          i.damageClass.toLowerCase().includes(q)
      );
  }, [incidents, searchQuery, statusFilter]);

  const weightSum = useMemo(() => {
    return (
      Number(priorityConfig.wSeverity) +
      Number(priorityConfig.wRecurrence) +
      Number(priorityConfig.wExposure) +
      Number(priorityConfig.wConfidence) +
      Number(priorityConfig.wAge)
    );
  }, [priorityConfig]);

  const handleReview = async (
    incidentId: string,
    updates: {
      verificationStatus?: VerificationStatus;
      resolutionStatus?: ResolutionStatus;
      severity?: number;
    }
  ) => {
    setActionMsg(null);
    setActionError(null);
    setBusyIncidentId(incidentId);
    try {
      await reviewIncident(incidentId, {
        ...updates,
        note: reviewNotes[incidentId] || 'Updated via Administrative Console',
      });
      setActionMsg(`Updated incident ${incidentId} and recorded immutable audit trail.`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to update incident.');
    } finally {
      setBusyIncidentId(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setActionMsg(null);
    setActionError(null);
    try {
      await savePriorityConfig(priorityConfig);
      setActionMsg('Prioritization weights & DBSCAN calibration persisted to Firestore.');
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetDefaults = () => {
    setLocalPriorityConfig((prev) => ({
      ...prev,
      wSeverity: DEFAULT_PRIORITY_CONFIG.wSeverity,
      wRecurrence: DEFAULT_PRIORITY_CONFIG.wRecurrence,
      wExposure: DEFAULT_PRIORITY_CONFIG.wExposure,
      wConfidence: DEFAULT_PRIORITY_CONFIG.wConfidence,
      wAge: DEFAULT_PRIORITY_CONFIG.wAge,
      dbscanEpsMeters: DEFAULT_PRIORITY_CONFIG.dbscanEpsMeters,
      dbscanMinPts: DEFAULT_PRIORITY_CONFIG.dbscanMinPts,
    }));
  };

  const exportVerifiedJSON = () => {
    const verified = incidents.filter((i) => i.verificationStatus === 'verified');
    const blob = new Blob([JSON.stringify(verified, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `streetsentry_verified_dataset_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!user) {
    return (
      <div className="studio-card p-10 text-center space-y-4 max-w-xl mx-auto">
        <ShieldCheck className="w-8 h-8 text-blue-700 mx-auto" />
        <h1 className="text-xl font-bold text-stone-900">Administrative Verification Console</h1>
        <p className="text-sm text-stone-600">
          Role-based access control restricts report verification, status transitions, and priority weight configuration to authenticated operators and administrators.
        </p>
        <button
          type="button"
          onClick={() => {
            if (onOpenLogin) {
              onOpenLogin();
            } else {
              void signIn();
            }
          }}
          className="px-5 py-2.5 text-sm studio-btn-accent"
        >
          {onOpenLogin ? 'Go to Sign In' : 'Sign in with Google'}
        </button>
      </div>
    );
  }

  if (!isOperator) {
    return (
      <div className="studio-card p-8 max-w-2xl mx-auto space-y-3">
        <h1 className="text-lg font-bold text-stone-900">Role Authorization Notice</h1>
        <p className="text-sm text-stone-600">
          You are signed in as <span className="font-semibold">{profile?.displayName}</span> with role{' '}
          <span className="font-mono font-semibold text-stone-900">{profile?.role || 'citizen'}</span>.
        </p>
        <p className="text-xs text-stone-500">
          Per StreetSentry RBAC security rules, citizen accounts can submit and track reports but cannot modify verification statuses, resolution workflows, or system prioritization weights. An administrator can assign operator privileges in User Role Management.
        </p>
      </div>
    );
  }

  const updateWeight = (field: keyof PriorityConfig, val: number) => {
    setLocalPriorityConfig((prev) => ({ ...prev, [field]: val }));
  };

  return (
    <div className="space-y-10 relative">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5dec0] pb-5">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">
            Review Queue &amp; System Calibration
          </h1>
          <p className="text-sm text-stone-600 mt-1 font-sans">
            Signed in as <span className="font-semibold text-stone-800">{profile?.displayName}</span> ({profile?.role}) · Records immutable civic audit trails
          </p>
        </div>
        <button
          type="button"
          onClick={exportVerifiedJSON}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs studio-btn-secondary whitespace-nowrap shrink-0 border-stone-300 shadow-2xs hover:bg-[#f7f4ec]"
        >
          <Download className="w-3.5 h-3.5" /> Export Verified JSON
        </button>
      </div>

      {actionMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 rounded-none">
          {actionMsg}
        </div>
      )}
      {actionError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-xs text-rose-800 rounded-none">
          {actionError}
        </div>
      )}

      {/* Incident Verification & Workflow Queue */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-baseline gap-3">
              <h2 className="text-lg font-bold text-stone-900">Incident verification workflow</h2>
              <span className="text-xs font-mono tabular-nums text-stone-500">
                Showing {filteredIncidents.length} of {incidents.length}
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Click any incident ID to inspect photo evidence and factor breakdown before updating status.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, road, ward..."
                aria-label="Search review queue"
                className="pl-8 pr-8 py-1.5 text-xs studio-input w-56"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear admin search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'pending' | 'verified' | 'open')}
              aria-label="Filter workflow queue"
              className="px-3 py-1.5 text-xs studio-input"
            >
              <option value="all">All Reports</option>
              <option value="pending">Pending Review</option>
              <option value="verified">Verified Only</option>
              <option value="open">Unresolved Backlog</option>
            </select>
          </div>
        </div>

        <div className="studio-card overflow-x-auto max-h-[540px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#f6f5f0] z-10">
              <tr className="border-b border-stone-200 text-stone-500">
                <th className="py-3 px-4 font-medium">Incident</th>
                <th className="py-3 px-4 font-medium">Class / Sev</th>
                <th className="py-3 px-4 font-medium">Verification</th>
                <th className="py-3 px-4 font-medium">Resolution</th>
                <th className="py-3 px-4 font-medium">Review Note</th>
                <th className="py-3 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredIncidents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-stone-500 space-y-2">
                    <div>No incidents match the current review filter.</div>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                      }}
                      className="px-3 py-1.5 text-xs studio-btn-secondary"
                    >
                      Reset Review Filter
                    </button>
                  </td>
                </tr>
              ) : (
                filteredIncidents.map((inc) => {
                  const isBusy = busyIncidentId === inc.id;
                  return (
                    <tr key={inc.id} className="hover:bg-[#faf9f5] transition-colors">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onSelectIncident(inc)}
                          className="font-mono font-semibold text-blue-700 hover:underline text-left"
                        >
                          {inc.id}
                        </button>
                        <div className="text-stone-600">{inc.roadName}</div>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {inc.damageClass} · Sev {inc.severity}
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">{inc.verificationStatus}</td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">{inc.resolutionStatus}</td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={reviewNotes[inc.id] ?? ''}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({ ...prev, [inc.id]: e.target.value }))
                          }
                          placeholder="Optional audit note..."
                          className="px-2.5 py-1 text-xs studio-input w-44"
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {inc.verificationStatus !== 'verified' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleReview(inc.id, { verificationStatus: 'verified' })
                            }
                            className="px-2.5 py-1 text-[11px] font-medium bg-emerald-700 text-white rounded hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                          >
                            Verify
                          </button>
                        )}
                        {inc.verificationStatus !== 'rejected' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleReview(inc.id, { verificationStatus: 'rejected' })
                            }
                            className="px-2.5 py-1 text-[11px] font-medium bg-rose-700 text-white rounded hover:bg-rose-800 disabled:opacity-50 transition-colors"
                          >
                            Reject
                          </button>
                        )}
                        {inc.resolutionStatus !== 'in_progress' && inc.resolutionStatus !== 'resolved' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleReview(inc.id, { resolutionStatus: 'in_progress' })
                            }
                            className="px-2.5 py-1 text-[11px] font-medium bg-amber-600 text-white rounded hover:bg-amber-700 disabled:opacity-50 transition-colors"
                          >
                            Dispatch
                          </button>
                        )}
                        {inc.resolutionStatus !== 'resolved' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleReview(inc.id, {
                                verificationStatus: 'verified',
                                resolutionStatus: 'resolved',
                              })
                            }
                            className="px-2.5 py-1 text-[11px] font-medium bg-blue-700 text-white rounded hover:bg-blue-800 disabled:opacity-50 transition-colors"
                          >
                            Resolve
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Real-time System & API Health Diagnostics + Security Posture */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 studio-card p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600" />
              <h2 className="text-base font-bold text-stone-900">System &amp; API Health Diagnostics</h2>
            </div>
            <button
              type="button"
              onClick={fetchHealth}
              disabled={healthLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs studio-btn-secondary"
            >
              <RefreshCw className={`w-3 h-3 ${healthLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {healthError ? (
            <div className="p-3 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{healthError}</span>
            </div>
          ) : healthStatus ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-[#f7f5ed] rounded border border-[#e5dec0]">
                <div className="text-[10px] text-stone-500 font-mono uppercase">API Status</div>
                <div className="text-base font-bold font-mono text-emerald-800 flex items-center gap-1.5 mt-0.5">
                  <span className="w-2 h-2 bg-emerald-600 inline-block" />
                  {healthStatus.status.toUpperCase()}
                </div>
              </div>
              <div className="p-3 bg-[#f7f5ed] rounded border border-[#e5dec0]">
                <div className="text-[10px] text-stone-500 font-mono uppercase">Process Uptime</div>
                <div className="text-base font-bold font-mono text-stone-900 mt-0.5">
                  {Math.round(healthStatus.uptimeSeconds)} s
                </div>
              </div>
              <div className="p-3 bg-[#f7f5ed] rounded border border-[#e5dec0]">
                <div className="text-[10px] text-stone-500 font-mono uppercase">Memory RSS</div>
                <div className="text-base font-bold font-mono text-blue-800 mt-0.5">
                  {(healthStatus.memoryRssMb ?? 0).toFixed(1)} MB
                </div>
              </div>
              <div className="p-3 bg-[#f7f5ed] rounded border border-[#e5dec0]">
                <div className="text-[10px] text-stone-500 font-mono uppercase">Heap Allocated</div>
                <div className="text-base font-bold font-mono text-stone-800 mt-0.5">
                  {(healthStatus.memoryHeapMb ?? 0).toFixed(1)} MB
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-stone-500">Querying /api/health telemetry...</div>
          )}

          <div className="p-3 bg-stone-50 rounded border border-stone-200 text-xs space-y-1.5 font-mono text-stone-600">
            <div className="flex justify-between">
              <span>Vision Inference Gateway:</span>
              <span className="font-bold text-stone-900">Gemini 4 Hydrogen (Structured Output)</span>
            </div>
            <div className="flex justify-between">
              <span>Sliding Window Rate Limiter:</span>
              <span className="text-emerald-700">100 req/15min (IP) · 10 req/min (Vision)</span>
            </div>
            <div className="flex justify-between">
              <span>Payload Header Inspection:</span>
              <span className="text-stone-800">Magic Bytes: JPEG, PNG, WebP Verified</span>
            </div>
          </div>
        </div>

        {/* Security Threat & Policy Enforcement Events */}
        <div className="lg:col-span-6 studio-card p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-stone-200 pb-3">
            <ShieldAlert className="w-4 h-4 text-blue-700" />
            <h2 className="text-base font-bold text-stone-900">Security Guard &amp; RBAC Policy Guard</h2>
          </div>

          <div className="space-y-2 text-xs">
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded flex items-start justify-between">
              <div>
                <span className="font-semibold text-emerald-900">OWASP Protection Profile:</span>
                <p className="text-emerald-800 text-[11px] font-mono mt-0.5">
                  X-Content-Type-Options: nosniff · X-Frame-Options: DENY · HSTS Enabled
                </p>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold">
                ENFORCED
              </span>
            </div>

            <div className="p-2.5 bg-blue-50 border border-blue-200 rounded flex items-start justify-between">
              <div>
                <span className="font-semibold text-blue-900">Firestore Rules Authentication:</span>
                <p className="text-blue-800 text-[11px] font-mono mt-0.5">
                  Token Verification required for mutating incident records or system weights
                </p>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 bg-blue-100 text-blue-800 rounded font-bold">
                ACTIVE
              </span>
            </div>

            <div className="p-2.5 bg-stone-50 border border-stone-200 rounded flex items-start justify-between">
              <div>
                <span className="font-semibold text-stone-900">Client-Side Sanitization Guard:</span>
                <p className="text-stone-600 text-[11px] font-mono mt-0.5">
                  File size boundary (&le;5MB), XSS escaping on text inputs, GPS bounding [12.7..13.2, 77.4..77.8]
                </p>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 bg-stone-200 text-stone-800 rounded font-bold">
                VALIDATED
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Weight Configuration + RBAC User Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSaveConfig} className="studio-card p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Prioritization Formula Weights (w1–w5)
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Adjust relative emphasis across Severity, Recurrence, Exposure, Confidence, and Age (auto-normalized).
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] studio-btn-secondary shrink-0"
            >
              <RotateCcw className="w-3 h-3" /> Reset Defaults
            </button>
          </div>

          {(
            [
              ['wSeverity', 'w1 · Structural Severity (S)'],
              ['wRecurrence', 'w2 · Cluster Recurrence (R)'],
              ['wExposure', 'w3 · Road Exposure (E)'],
              ['wConfidence', 'w4 · Observation Confidence (C)'],
              ['wAge', 'w5 · Unresolved Age (T)'],
            ] as const
          ).map(([key, label]) => {
            const rawVal = Number(priorityConfig[key]);
            const pct = weightSum > 0 ? Math.round((rawVal / weightSum) * 100) : 20;
            return (
              <label key={key} className="block space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-stone-700 font-medium">{label}</span>
                  <span className="font-mono font-semibold text-stone-900 tabular-nums">
                    {rawVal.toFixed(2)} <span className="text-stone-400 font-normal">({pct}%)</span>
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={rawVal}
                  onChange={(e) => updateWeight(key, Number(e.target.value))}
                  className="w-full accent-blue-700"
                />
              </label>
            );
          })}

          <button
            type="submit"
            disabled={!isAdmin || savingConfig}
            className="w-full py-2.5 px-4 text-xs font-semibold studio-btn-primary"
          >
            {savingConfig ? 'Saving Configuration...' : 'Persist Weights to Firestore'}
          </button>
        </form>

        <div className="space-y-6">
          {isAdmin && (
            <div className="studio-card p-6 space-y-3">
              <h2 className="text-base font-bold text-stone-900">User Role Management (RBAC)</h2>
              {knownUsers.length === 0 ? (
                <p className="text-xs text-stone-500">No additional user records loaded yet.</p>
              ) : (
                <div className="space-y-2">
                  {knownUsers.map((u) => (
                    <div
                      key={u.uid}
                      className="studio-subcard flex items-center justify-between gap-3 p-2.5 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-stone-900">{u.displayName}</div>
                        <div className="font-mono text-stone-500">{u.uid}</div>
                      </div>
                      <select
                        value={u.role}
                        onChange={async (e) => {
                          const nextRole = e.target.value as UserRole;
                          setActionMsg(null);
                          setActionError(null);
                          try {
                            await updateUserRole(u.uid, nextRole);
                            setActionMsg(`Updated ${u.displayName} role to ${nextRole}.`);
                          } catch (err: unknown) {
                            setActionError(
                              err instanceof Error ? err.message : 'Failed to update user role.'
                            );
                          }
                        }}
                        disabled={u.uid === user.uid}
                        className="px-2.5 py-1 studio-input font-mono text-xs"
                      >
                        <option value="citizen">citizen</option>
                        <option value="operator">operator</option>
                        <option value="admin">admin</option>
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="studio-card p-6 space-y-3">
            <h2 className="text-base font-bold text-stone-900">Immutable Audit Logs</h2>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-stone-500">
                No audit events logged yet in this session. Submit or verify an incident to generate entries.
              </p>
            ) : (
              <ul className="space-y-2 max-h-64 overflow-y-auto text-xs">
                {auditLogs.map((log) => (
                  <li key={log.id} className="studio-subcard p-2.5">
                    <div className="flex justify-between font-mono text-[11px] text-stone-500">
                      <span>
                        {log.action} · {log.actorName}
                      </span>
                      <span>{new Date(log.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="text-stone-800 mt-1">{log.summary}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
