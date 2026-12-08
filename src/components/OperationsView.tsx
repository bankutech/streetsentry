import React, { useMemo, useState } from 'react';
import { Download, Search, X } from './icons';
import { DataFrame } from '../datascience/dataframe';
import { useStreetSentry } from '../context/StreetSentryContext';
import { DAMAGE_CATALOG, DamageClass, IncidentRecord, VerificationStatus } from '../types/streetsentry';
import { DamageDistributionBarChart, TimeSeriesTrendChart } from './Charts';

export const OperationsView: React.FC<{
  onSelectIncident: (inc: IncidentRecord) => void;
}> = ({ onSelectIncident }) => {
  const { incidents, priorityBreakdowns, dbscanResult, priorityConfig } = useStreetSentry();

  const [statusFilter, setStatusFilter] = useState<'all' | VerificationStatus>('all');
  const [damageFilter, setDamageFilter] = useState<'all' | DamageClass>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'real_datasets' | 'user_submitted' | 'demonstration'>('all');
  const [sortBy, setSortBy] = useState<'priority' | 'severity' | 'recent'>('priority');
  const [searchQuery, setSearchQuery] = useState('');

  const counts = useMemo(() => {
    const total = incidents.length;
    const verified = incidents.filter((i) => i.verificationStatus === 'verified').length;
    const pending = incidents.filter((i) => i.verificationStatus === 'pending').length;
    const rejected = incidents.filter((i) => i.verificationStatus === 'rejected').length;
    const resolved = incidents.filter((i) => i.resolutionStatus === 'resolved').length;
    const wardCount = new Set(incidents.map((i) => i.ward)).size;
    return { total, verified, pending, rejected, resolved, wardCount };
  }, [incidents]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents
      .filter((i) => (statusFilter === 'all' ? true : i.verificationStatus === statusFilter))
      .filter((i) => (damageFilter === 'all' ? true : i.damageClass === damageFilter))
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
      })
      .filter(
        (i) =>
          !q ||
          i.roadName.toLowerCase().includes(q) ||
          i.ward.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (sortBy === 'priority') return b.priorityScore - a.priorityScore;
        if (sortBy === 'severity') return b.severity - a.severity;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [incidents, statusFilter, damageFilter, sourceFilter, searchQuery, sortBy]);

  const hasActiveFilter =
    statusFilter !== 'all' ||
    damageFilter !== 'all' ||
    sourceFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const resetFilters = () => {
    setStatusFilter('all');
    setDamageFilter('all');
    setSourceFilter('all');
    setSearchQuery('');
  };

  const exportCSV = () => {
    if (filteredQueue.length === 0) return;
    const df = new DataFrame(
      filteredQueue.map((i) => ({
        id: i.id,
        damageClass: i.damageClass,
        damageLabel: i.damageLabel,
        severity: i.severity,
        confidence: i.confidence,
        latitude: i.latitude,
        longitude: i.longitude,
        ward: i.ward,
        roadName: i.roadName,
        roadClass: i.roadClass,
        verificationStatus: i.verificationStatus,
        resolutionStatus: i.resolutionStatus,
        priorityScore: i.priorityScore,
        clusterId: dbscanResult.points[i.id]?.clusterId ?? -1,
        dataSource: i.dataSource,
        createdAt: i.createdAt,
      }))
    );
    const blob = new Blob([df.toCSV()], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `streetsentry_operations_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5dec0] pb-5">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-medium text-stone-900">
            Maintenance Dispatch Queue &amp; Prioritization
          </h1>
          <p className="text-sm text-stone-600 mt-1 font-sans">
            Live infrastructure counts, intake trends, and transparent multi-factor repair triage.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCSV}
          disabled={filteredQueue.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs studio-btn-secondary whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export Queue CSV
        </button>
      </div>

      {/* Unified Divided KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[#e2d8c3] border-y border-[#e2d8c3] bg-[#f7f3ea]">
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">Total Reports</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">{counts.total}</div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">Verified</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-800 mt-1">{counts.verified}</div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">Pending Audit</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-800 mt-1">{counts.pending}</div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">Rejected</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-rose-800 mt-1">{counts.rejected}</div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">Resolved</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-800 mt-1">{counts.resolved}</div>
        </div>
        <div className="p-4 sm:px-5">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">Wards Covered</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">{counts.wardCount}</div>
        </div>
      </div>

      {/* Category Distribution & Temporal Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <DamageDistributionBarChart incidents={incidents} />
        <TimeSeriesTrendChart incidents={incidents} />
      </div>

      {/* Explainable Maintenance Priority Queue */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-baseline gap-3">
              <h2 className="text-lg font-bold text-stone-900">
                Prioritized Worklist
              </h2>
              <span className="text-xs font-mono tabular-nums text-stone-500">
                Showing {filteredQueue.length} of {incidents.length}
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5 font-mono">
              P = 100 &times; ({priorityConfig.wSeverity.toFixed(2)}S + {priorityConfig.wRecurrence.toFixed(2)}R +{' '}
              {priorityConfig.wExposure.toFixed(2)}E + {priorityConfig.wConfidence.toFixed(2)}C +{' '}
              {priorityConfig.wAge.toFixed(2)}T)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search road, ward, or description..."
                aria-label="Search incident reports by location name or description"
                className="pl-8 pr-8 py-1.5 text-xs studio-input w-64"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search query"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | VerificationStatus)}
              aria-label="Filter by verification status"
              className="px-3 py-1.5 text-xs studio-input"
            >
              <option value="all">All Verification States</option>
              <option value="verified">Verified</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
            </select>

            <select
              value={damageFilter}
              onChange={(e) => setDamageFilter(e.target.value as 'all' | DamageClass)}
              aria-label="Filter by damage class"
              className="px-3 py-1.5 text-xs studio-input"
            >
              <option value="all">All RDD2022 Classes</option>
              {Object.values(DAMAGE_CATALOG).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.label}
                </option>
              ))}
            </select>

            <select
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(
                  e.target.value as 'all' | 'real_datasets' | 'user_submitted' | 'demonstration'
                )
              }
              aria-label="Filter by dataset provenance"
              className="px-3 py-1.5 text-xs studio-input"
            >
              <option value="all">All Data Sources</option>
              <option value="real_datasets">Real Datasets (RDD2022 / PaveDistress / 2026)</option>
              <option value="user_submitted">Citizen Verified Reports</option>
              <option value="demonstration">Baseline Demonstration</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'priority' | 'severity' | 'recent')}
              aria-label="Sort priority queue"
              className="px-3 py-1.5 text-xs studio-input"
            >
              <option value="priority">Sort: Priority Score</option>
              <option value="severity">Sort: Severity</option>
              <option value="recent">Sort: Most Recent</option>
            </select>
          </div>
        </div>

        <div className="studio-card overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500 bg-[#f6f5f0]">
                <th className="py-3 px-4 font-medium sticky left-0 bg-[#f6f5f0] z-10 shadow-[1px_0_0_0_#e4dcce]">Rank &amp; ID</th>
                <th className="py-3 px-4 font-medium">Corridor &amp; Class</th>
                <th className="py-3 px-4 font-medium">Cluster</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Explainable Factor Attribution</th>
                <th className="py-3 px-4 text-right font-medium">Score P</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredQueue.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-stone-500 space-y-2">
                    <div>No incident reports match the current search or filter criteria.</div>
                    {hasActiveFilter && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="px-3 py-1.5 text-xs studio-btn-secondary"
                      >
                        Reset Filters
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredQueue.map((inc, idx) => {
                  const bd = priorityBreakdowns[inc.id];
                  const pt = dbscanResult.points[inc.id];
                  return (
                    <tr
                      key={inc.id}
                      onClick={() => onSelectIncident(inc)}
                      className="hover:bg-[#faf9f5] cursor-pointer transition-colors group"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-stone-800 sticky left-0 bg-[#fcfbf8] group-hover:bg-[#faf9f5] z-10 shadow-[1px_0_0_0_#e4dcce]">
                        <span className="font-semibold">#{idx + 1}</span>
                        <span className="text-[10px] text-stone-500 block truncate max-w-[85px]">{inc.id}</span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-stone-900 flex items-center gap-1.5 flex-wrap">
                          <span>{inc.roadName}</span>
                          <span className="font-normal text-stone-500">· {inc.ward}</span>
                          {inc.dataSource === 'rdd2022_india' && (
                            <span className="inline-block px-1.5 py-0.2 text-[9px] font-mono bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                              RDD2022 India
                            </span>
                          )}
                          {inc.dataSource === 'pavedistress' && (
                            <span className="inline-block px-1.5 py-0.2 text-[9px] font-mono bg-blue-50 text-blue-800 border border-blue-200 rounded">
                              PaveDistress
                            </span>
                          )}
                          {inc.dataSource === 'roaddamage2026' && (
                            <span className="inline-block px-1.5 py-0.2 text-[9px] font-mono bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              RoadDamage 2026
                            </span>
                          )}
                          {inc.dataSource === 'attain_pavement' && (
                            <span className="inline-block px-1.5 py-0.2 text-[9px] font-mono bg-purple-50 text-purple-800 border border-purple-200 rounded">
                              ATTAIN
                            </span>
                          )}
                          {inc.dataSource === 'user_submitted' && (
                            <span className="inline-block px-1.5 py-0.2 text-[9px] font-mono bg-sky-50 text-sky-800 border border-sky-200 rounded">
                              Citizen
                            </span>
                          )}
                        </div>
                        <div className="text-stone-500 mt-0.5">
                          <span className="font-mono font-semibold text-stone-700">{inc.damageClass}</span> · Sev {inc.severity}/5 ·{' '}
                          {inc.roadClass}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {pt && pt.clusterId > 0 ? `Cluster #${pt.clusterId} (${pt.pointRole})` : 'Isolated'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div
                          className={
                            inc.verificationStatus === 'verified'
                              ? 'text-emerald-700 font-medium'
                              : inc.verificationStatus === 'rejected'
                                ? 'text-rose-700 font-medium'
                                : 'text-amber-700 font-medium'
                          }
                        >
                          {inc.verificationStatus}
                        </div>
                        <div className="font-mono text-stone-500">{inc.resolutionStatus}</div>
                      </td>
                      <td className="py-3 px-4 min-w-[240px]">
                        {bd && (
                          <div className="space-y-1">
                            <div className="flex h-2 w-full rounded-xs overflow-hidden bg-stone-100">
                              <div
                                style={{ width: `${bd.weightedContributions.severity}%` }}
                                className="bg-rose-600"
                                title={`Severity: +${bd.weightedContributions.severity}`}
                              />
                              <div
                                style={{ width: `${bd.weightedContributions.recurrence}%` }}
                                className="bg-amber-500"
                                title={`Recurrence: +${bd.weightedContributions.recurrence}`}
                              />
                              <div
                                style={{ width: `${bd.weightedContributions.exposure}%` }}
                                className="bg-blue-600"
                                title={`Exposure: +${bd.weightedContributions.exposure}`}
                              />
                              <div
                                style={{ width: `${bd.weightedContributions.confidence + bd.weightedContributions.age}%` }}
                                className="bg-stone-400"
                                title={`Confidence & Age: +${(
                                  bd.weightedContributions.confidence + bd.weightedContributions.age
                                ).toFixed(1)}`}
                              />
                            </div>
                            <div className="text-[11px] text-stone-500 truncate max-w-md">
                              {bd.explanation}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-stone-900">
                        {inc.priorityScore.toFixed(1)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
