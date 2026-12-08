import React, { useMemo, useState } from 'react';
import { NDArray } from '../datascience/ndarray';
import { BENCHMARK_CONFUSION_MATRIX, BENCHMARK_TRAINING_HISTORY } from '../datascience/rdd2022';
import {
  DAMAGE_CATALOG,
  DamageClass,
  DBSCANResult,
  IncidentRecord,
  PriorityBreakdown,
  ROAD_EXPOSURE_WEIGHTS,
} from '../types/streetsentry';

/* --------------------------------------------------------------------------
 * 1. Damage Class Distribution Bar Chart
 * -------------------------------------------------------------------------- */
export const DamageDistributionBarChart: React.FC<{ incidents: IncidentRecord[] }> = ({ incidents }) => {
  const classes: DamageClass[] = ['D40', 'D20', 'D00', 'D10', 'D44'];
  const counts = classes.map((code) => {
    const items = incidents.filter((i) => i.damageClass === code);
    const verified = items.filter((i) => i.verificationStatus === 'verified').length;
    return {
      code,
      label: DAMAGE_CATALOG[code].label,
      total: items.length,
      verified,
      pending: items.length - verified,
      color: DAMAGE_CATALOG[code].color,
    };
  });
  const maxVal = Math.max(1, ...counts.map((c) => c.total));

  return (
    <div className="studio-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Damage Category Frequency &amp; Verification Split
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Incident count (n = {incidents.length}) across RDD2022 distress classes
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-blue-700 inline-block rounded-xs" /> Verified
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-slate-300 inline-block rounded-xs" /> Pending / Other
          </span>
        </div>
      </div>

      <svg viewBox="0 0 540 210" className="w-full h-52" role="img" aria-label="Damage category bar chart">
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = 170 - tick * 140;
          const val = Math.round(tick * maxVal);
          return (
            <g key={tick}>
              <line x1={48} y1={y} x2={520} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={40} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                {val}
              </text>
            </g>
          );
        })}

        {counts.map((c, idx) => {
          const slotW = (520 - 60) / counts.length;
          const barW = 46;
          const x = 60 + idx * slotW + (slotW - barW) / 2;
          const totalH = (c.total / maxVal) * 140;
          const verH = (c.verified / maxVal) * 140;
          const pendH = totalH - verH;
          return (
            <g key={c.code}>
              <rect
                x={x}
                y={170 - totalH}
                width={barW}
                height={Math.max(0, pendH)}
                fill="#cbd5e1"
                rx={2}
              />
              <rect
                x={x}
                y={170 - verH}
                width={barW}
                height={Math.max(0, verH)}
                fill={c.color}
                rx={2}
              />
              <text
                x={x + barW / 2}
                y={170 - totalH - 6}
                textAnchor="middle"
                className="fill-slate-800 text-[11px] font-mono font-semibold"
              >
                {c.total}
              </text>
              <text x={x + barW / 2} y={187} textAnchor="middle" className="fill-slate-800 text-[11px] font-mono font-medium">
                {c.code}
              </text>
              <text x={x + barW / 2} y={201} textAnchor="middle" className="fill-slate-500 text-[9px]">
                {c.label.split(' ')[0]}
              </text>
            </g>
          );
        })}
        <text x={14} y={100} transform="rotate(-90 14 100)" textAnchor="middle" className="fill-slate-500 text-[10px]">
          Count (reports)
        </text>
      </svg>

      <p className="text-xs text-slate-600 border-t border-slate-100 pt-2.5">
        <span className="font-medium text-slate-800">Interpretation:</span> Structural cavities (D40) and fatigue networks (D20) account for{' '}
        <span className="font-mono tabular-nums font-semibold">
          {incidents.length > 0
            ? Math.round(
                (incidents.filter((i) => i.damageClass === 'D40' || i.damageClass === 'D20').length /
                  incidents.length) *
                  100
              )
            : 0}
          %
        </span>{' '}
        of active corridor reports, guiding crew allocation toward full-depth asphalt repair.
      </p>
    </div>
  );
};

/* --------------------------------------------------------------------------
 * 2. Priority Score Histogram with Mean & Median Annotations
 * -------------------------------------------------------------------------- */
export const PriorityHistogramChart: React.FC<{ incidents: IncidentRecord[] }> = ({ incidents }) => {
  const bins = Array.from({ length: 10 }, (_, i) => ({
    min: i * 10,
    max: (i + 1) * 10,
    count: 0,
  }));
  for (const inc of incidents) {
    const idx = Math.min(9, Math.max(0, Math.floor(inc.priorityScore / 10)));
    bins[idx].count++;
  }
  const scores = NDArray.from(incidents.map((i) => i.priorityScore));
  const mean = scores.mean();
  const median = scores.median();
  const maxCount = Math.max(1, ...bins.map((b) => b.count));

  return (
    <div className="studio-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Maintenance Priority Score Histogram
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Distribution of composite priority index P (0–100) across 10-point intervals
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600 text-right shrink-0">
          <div>Mean: {mean.toFixed(1)}</div>
          <div>Median: {median.toFixed(1)}</div>
        </div>
      </div>

      <svg viewBox="0 0 540 210" className="w-full h-52" role="img" aria-label="Priority score histogram">
        {[0, 0.5, 1].map((t) => {
          const y = 170 - t * 135;
          return (
            <g key={t}>
              <line x1={48} y1={y} x2={520} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={40} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                {Math.round(t * maxCount)}
              </text>
            </g>
          );
        })}

        {bins.map((b, i) => {
          const w = (520 - 56) / 10;
          const x = 56 + i * w;
          const h = (b.count / maxCount) * 135;
          const fill = b.min >= 70 ? '#dc2626' : b.min >= 50 ? '#d97706' : '#2563eb';
          return (
            <g key={b.min}>
              <rect x={x + 2} y={170 - h} width={w - 4} height={h} fill={fill} opacity={0.85} rx={2} />
              {b.count > 0 && (
                <text x={x + w / 2} y={170 - h - 5} textAnchor="middle" className="fill-slate-700 text-[10px] font-mono">
                  {b.count}
                </text>
              )}
              <text x={x + w / 2} y={186} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">
                {b.min}–{b.max}
              </text>
            </g>
          );
        })}

        {/* Mean vertical reference line */}
        {(() => {
          const mx = 56 + (mean / 100) * (520 - 56);
          return (
            <g>
              <line x1={mx} y1={26} x2={mx} y2={170} stroke="#0f172a" strokeWidth={1.5} strokeDasharray="4 2" />
              <text x={Math.min(470, mx + 5)} y={36} className="fill-slate-900 text-[10px] font-mono font-semibold">
                μ={mean.toFixed(1)}
              </text>
            </g>
          );
        })()}

        <text x={288} y={204} textAnchor="middle" className="fill-slate-500 text-[10px]">
          Priority Score P (points)
        </text>
      </svg>

      <p className="text-xs text-slate-600 border-t border-slate-100 pt-2.5">
        <span className="font-medium text-slate-800">Interpretation:</span> Incidents scoring{' '}
        <span className="font-mono">P &ge; 70</span> (crimson tail) combine high structural severity with dense spatial clustering on arterial corridors.
      </p>
    </div>
  );
};

/* --------------------------------------------------------------------------
 * 3. Time-Series Reporting & Resolution Trend Line Plot
 * -------------------------------------------------------------------------- */
export const TimeSeriesTrendChart: React.FC<{ incidents: IncidentRecord[] }> = ({ incidents }) => {
  const series = useMemo(() => {
    const byDate: Record<string, { reported: number; resolved: number }> = {};
    const sorted = [...incidents].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    let cumRep = 0;
    let cumRes = 0;
    for (const inc of sorted) {
      const day = inc.createdAt.slice(5, 10); // MM-DD
      cumRep++;
      if (inc.resolutionStatus === 'resolved') cumRes++;
      byDate[day] = { reported: cumRep, resolved: cumRes };
    }
    return Object.entries(byDate).map(([day, vals]) => ({ day, ...vals }));
  }, [incidents]);

  const maxY = Math.max(2, ...series.map((s) => s.reported));
  const w = 520 - 56;
  const toX = (idx: number) => 56 + (series.length <= 1 ? w / 2 : (idx / (series.length - 1)) * w);
  const toY = (val: number) => 170 - (val / maxY) * 135;

  const repPath = series.map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toY(s.reported)}`).join(' ');
  const resPath = series.map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toY(s.resolved)}`).join(' ');

  return (
    <div className="studio-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Cumulative Incident Intake vs. Resolution Backlog
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Temporal progression of logged infrastructure observations against completed repairs
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-blue-700 inline-block" /> Cumulative Reported
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-emerald-600 inline-block" /> Resolved
          </span>
        </div>
      </div>

      <svg viewBox="0 0 540 210" className="w-full h-52" role="img" aria-label="Time series trend chart">
        {[0, 0.5, 1].map((t) => {
          const y = 170 - t * 135;
          return (
            <g key={t}>
              <line x1={56} y1={y} x2={520} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={48} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                {Math.round(t * maxY)}
              </text>
            </g>
          );
        })}

        {series.length > 0 && (
          <>
            <path d={repPath} fill="none" stroke="#1d4ed8" strokeWidth={2.2} />
            <path d={resPath} fill="none" stroke="#16a34a" strokeWidth={2.2} strokeDasharray="5 3" />
            {series.map((s, i) => (
              <g key={s.day}>
                <circle cx={toX(i)} cy={toY(s.reported)} r={3} fill="#1d4ed8" />
                <circle cx={toX(i)} cy={toY(s.resolved)} r={3} fill="#16a34a" />
                {(i === 0 || i === series.length - 1 || i % Math.max(1, Math.floor(series.length / 5)) === 0) && (
                  <text x={toX(i)} y={187} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">
                    {s.day}
                  </text>
                )}
              </g>
            ))}
          </>
        )}
        <text x={288} y={204} textAnchor="middle" className="fill-slate-500 text-[10px]">
          Observation Date (MM-DD)
        </text>
      </svg>

      <p className="text-xs text-slate-600 border-t border-slate-100 pt-2.5">
        <span className="font-medium text-slate-800">Interpretation:</span> The vertical divergence between cumulative intake and resolved closures quantifies active maintenance backlog pressure.
      </p>
    </div>
  );
};

/* --------------------------------------------------------------------------
 * 4. Scatter Plot with Linear Regression: Days Open vs Priority Score
 * -------------------------------------------------------------------------- */
export const ExposurePriorityScatterChart: React.FC<{
  incidents: IncidentRecord[];
  breakdowns: Record<string, PriorityBreakdown>;
}> = ({ incidents, breakdowns }) => {
  const pts = incidents.map((i) => ({
    id: i.id,
    x: breakdowns[i.id]?.daysOpen ?? 0,
    y: i.priorityScore,
    roadClass: i.roadClass,
  }));
  const maxX = Math.max(15, ...pts.map((p) => p.x));
  const arrX = NDArray.from(pts.map((p) => p.x));
  const arrY = NDArray.from(pts.map((p) => p.y));
  const pearsonR = NDArray.pearsonCorr(arrX, arrY);

  // Simple OLS fit y = mx + b
  const mx = arrX.mean();
  const my = arrY.mean();
  const cov = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const varX = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0) || 1;
  const slope = cov / varX;
  const intercept = my - slope * mx;

  const toX = (x: number) => 56 + (x / maxX) * (520 - 56);
  const toY = (y: number) => 170 - (y / 100) * 135;

  const colorMap: Record<string, string> = {
    Arterial: '#dc2626',
    Collector: '#2563eb',
    Residential: '#d97706',
    Local: '#64748b',
  };

  return (
    <div className="studio-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Unresolved Age vs. Priority Score (OLS Regression)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Stratified by road exposure class · Pearson r = <span className="font-mono font-semibold">{pearsonR.toFixed(3)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
          {Object.entries(colorMap).map(([rc, col]) => (
            <span key={rc} className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-none inline-block" style={{ backgroundColor: col }} />
              {rc}
            </span>
          ))}
        </div>
      </div>

      <svg viewBox="0 0 540 210" className="w-full h-52" role="img" aria-label="Scatter plot of age versus priority">
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={56} y1={toY(v)} x2={520} y2={toY(v)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={48} y={toY(v) + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
              {v}
            </text>
          </g>
        ))}

        {/* Regression trendline */}
        <line
          x1={toX(0)}
          y1={toY(Math.max(0, Math.min(100, intercept)))}
          x2={toX(maxX)}
          y2={toY(Math.max(0, Math.min(100, slope * maxX + intercept)))}
          stroke="#0f172a"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />

        {pts.map((p) => (
          <circle
            key={p.id}
            cx={toX(p.x)}
            cy={toY(p.y)}
            r={4.5}
            fill={colorMap[p.roadClass] || '#475569'}
            fillOpacity={0.8}
            stroke="#ffffff"
            strokeWidth={1}
          >
            <title>{`${p.id}: ${p.x}d open, P=${p.y.toFixed(1)} (${p.roadClass})`}</title>
          </circle>
        ))}

        {[0, Math.round(maxX / 2), maxX].map((t) => (
          <text key={t} x={toX(t)} y={187} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
            {t}d
          </text>
        ))}
        <text x={288} y={204} textAnchor="middle" className="fill-slate-500 text-[10px]">
          Unresolved Incident Age (days)
        </text>
      </svg>

      <p className="text-xs text-slate-600 border-t border-slate-100 pt-2.5">
        <span className="font-medium text-slate-800">Interpretation:</span> Arterial incidents cluster along the upper priority band regardless of age, while prolonged exposure elevates older collector defects.
      </p>
    </div>
  );
};

/* --------------------------------------------------------------------------
 * 5. Statistical Box Plot: Confidence Score by Damage Class
 * -------------------------------------------------------------------------- */
export const ConfidenceBoxPlotChart: React.FC<{ incidents: IncidentRecord[] }> = ({ incidents }) => {
  const classes: DamageClass[] = ['D40', 'D20', 'D00', 'D10'];
  const stats = classes.map((c) => {
    const vals = incidents.filter((i) => i.damageClass === c).map((i) => i.confidence);
    if (vals.length === 0) {
      return { code: c, min: 0, q1: 0, med: 0, q3: 0, max: 0, n: 0 };
    }
    const arr = NDArray.from(vals);
    return {
      code: c,
      min: arr.min(),
      q1: arr.percentile(25),
      med: arr.median(),
      q3: arr.percentile(75),
      max: arr.max(),
      n: vals.length,
    };
  });

  const toY = (v: number) => 170 - ((v - 0.4) / 0.6) * 135;

  return (
    <div className="studio-card p-5 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">
          Detection Confidence Spread by Damage Class (Box Plot)
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Min, Q1, Median, Q3, and Max quartiles across RDD2022 pavement distress categories
        </p>
      </div>

      <svg viewBox="0 0 540 210" className="w-full h-52" role="img" aria-label="Confidence score box plot">
        {[0.5, 0.6, 0.7, 0.8, 0.9, 1.0].map((v) => (
          <g key={v}>
            <line x1={56} y1={toY(v)} x2={520} y2={toY(v)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={48} y={toY(v) + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
              {v.toFixed(1)}
            </text>
          </g>
        ))}

        {stats.map((s, idx) => {
          const slotW = (520 - 60) / stats.length;
          const cx = 60 + idx * slotW + slotW / 2;
          const color = DAMAGE_CATALOG[s.code].color;
          if (s.n === 0) return null;
          return (
            <g key={s.code}>
              <line x1={cx} y1={toY(s.max)} x2={cx} y2={toY(s.min)} stroke="#64748b" strokeWidth={1.5} />
              <line x1={cx - 12} y1={toY(s.max)} x2={cx + 12} y2={toY(s.max)} stroke="#64748b" strokeWidth={1.5} />
              <line x1={cx - 12} y1={toY(s.min)} x2={cx + 12} y2={toY(s.min)} stroke="#64748b" strokeWidth={1.5} />
              <rect
                x={cx - 22}
                y={toY(s.q3)}
                width={44}
                height={Math.max(4, toY(s.q1) - toY(s.q3))}
                fill={color}
                fillOpacity={0.22}
                stroke={color}
                strokeWidth={2}
                rx={2}
              />
              <line x1={cx - 22} y1={toY(s.med)} x2={cx + 22} y2={toY(s.med)} stroke="#0f172a" strokeWidth={2.5} />
              <text x={cx} y={187} textAnchor="middle" className="fill-slate-800 text-[11px] font-mono font-semibold">
                {s.code} (n={s.n})
              </text>
              <text x={cx} y={201} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">
                med={s.med.toFixed(2)}
              </text>
            </g>
          );
        })}
      </svg>

      <p className="text-xs text-slate-600 border-t border-slate-100 pt-2.5">
        <span className="font-medium text-slate-800">Interpretation:</span> Distinct surface cavities (D40) exhibit tighter interquartile confidence around high medians than hairline longitudinal cracks (D00).
      </p>
    </div>
  );
};

/* --------------------------------------------------------------------------
 * 6. Correlation Heatmap + Confusion Matrix Heatmap
 * -------------------------------------------------------------------------- */
export const MatrixHeatmap: React.FC<{
  title: string;
  subtitle: string;
  labels: string[];
  values: number[][];
  isPercentage?: boolean;
}> = ({ title, subtitle, labels, values, isPercentage = false }) => {
  const cellBg = (val: number) => {
    if (isPercentage) {
      const intensity = Math.min(1, Math.max(0, val / 100));
      return `rgba(29, 78, 216, ${0.08 + intensity * 0.82})`;
    }
    if (val >= 0) {
      return `rgba(29, 78, 216, ${0.08 + Math.min(1, val) * 0.78})`;
    }
    return `rgba(220, 38, 38, ${0.08 + Math.min(1, Math.abs(val)) * 0.78})`;
  };

  return (
    <div className="studio-card p-5 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs font-mono tabular-nums">
          <thead>
            <tr>
              <th className="p-2 text-left text-slate-400 font-normal" />
              {labels.map((l) => (
                <th key={l} className="p-2 text-center text-slate-600 font-semibold">
                  {l}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((rowLabel, rIdx) => (
              <tr key={rowLabel}>
                <td className="p-2 text-slate-700 font-semibold whitespace-nowrap">{rowLabel}</td>
                {labels.map((colLabel, cIdx) => {
                  const val = values[rIdx]?.[cIdx] ?? 0;
                  const darkText = isPercentage ? val < 55 : Math.abs(val) < 0.55;
                  return (
                    <td
                      key={colLabel}
                      className={`p-2.5 text-center border border-white ${
                        darkText ? 'text-slate-900' : 'text-white'
                      }`}
                      style={{ backgroundColor: cellBg(val) }}
                    >
                      {isPercentage ? `${val}%` : val.toFixed(2)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const BenchmarkConfusionMatrix: React.FC = () => (
  <MatrixHeatmap
    title="RDD2022 Reference Normalized Confusion Matrix (%)"
    subtitle="Rows = Ground Truth Class · Columns = Predicted Class (YOLOv8s Benchmark)"
    labels={BENCHMARK_CONFUSION_MATRIX.labels}
    values={BENCHMARK_CONFUSION_MATRIX.matrix}
    isPercentage
  />
);

/* --------------------------------------------------------------------------
 * 7. Training Loss & mAP@0.5 Curve
 * -------------------------------------------------------------------------- */
export const TrainingHistoryChart: React.FC = () => {
  const pts = BENCHMARK_TRAINING_HISTORY;
  const toX = (i: number) => 56 + (i / (pts.length - 1)) * (520 - 56);
  const toYLoss = (v: number) => 170 - (v / 1.6) * 135;
  const toYMap = (v: number) => 170 - v * 135;

  const trainPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toYLoss(p.trainLoss)}`).join(' ');
  const valPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toYLoss(p.valLoss)}`).join(' ');
  const mapPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toYMap(p.map50)}`).join(' ');

  return (
    <div className="studio-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            YOLOv8s Training Convergence &amp; mAP@0.5 Trajectory
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            60-epoch reference training schedule on sequence-split RDD2022
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-600 shrink-0">
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-0.5 bg-slate-800 inline-block" /> Train Loss
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-0.5 bg-amber-600 inline-block" /> Val Loss
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-0.5 bg-blue-700 inline-block" /> mAP@0.5
          </span>
        </div>
      </div>

      <svg viewBox="0 0 540 210" className="w-full h-52" role="img" aria-label="Training convergence curves">
        {[0, 0.25, 0.5, 0.75, 1.0].map((v) => (
          <g key={v}>
            <line x1={56} y1={toYMap(v)} x2={520} y2={toYMap(v)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={48} y={toYMap(v) + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
              {v.toFixed(2)}
            </text>
          </g>
        ))}

        <path d={trainPath} fill="none" stroke="#1e293b" strokeWidth={2} />
        <path d={valPath} fill="none" stroke="#d97706" strokeWidth={2} strokeDasharray="4 2" />
        <path d={mapPath} fill="none" stroke="#1d4ed8" strokeWidth={2.4} />

        {pts.map((p, i) => (
          <text key={p.epoch} x={toX(i)} y={187} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">
            {p.epoch}
          </text>
        ))}
        <text x={288} y={204} textAnchor="middle" className="fill-slate-500 text-[10px]">
          Training Epoch (60 total)
        </text>
      </svg>
    </div>
  );
};

/* --------------------------------------------------------------------------
 * 8. 3D Isometric Spatial-Severity Surface Projection (Unit 3 Advanced 3D)
 * -------------------------------------------------------------------------- */
export const Spatial3DSurfacePlot: React.FC<{
  incidents: IncidentRecord[];
  dbscan: DBSCANResult;
}> = ({ incidents, dbscan }) => {
  const [azimuthDeg, setAzimuthDeg] = useState(38);
  const rad = (azimuthDeg * Math.PI) / 180;

  const pts = Object.values(dbscan.points);
  const maxAbsX = Math.max(500, ...pts.map((p) => Math.abs(p.xMeters)));
  const maxAbsY = Math.max(500, ...pts.map((p) => Math.abs(p.yMeters)));
  const scaleXY = Math.max(maxAbsX, maxAbsY);

  const project3D = (xNorm: number, yNorm: number, zNorm: number) => {
    const rx = xNorm * Math.cos(rad) - yNorm * Math.sin(rad);
    const ry = xNorm * Math.sin(rad) + yNorm * Math.cos(rad);
    const sx = 270 + rx * 145;
    const sy = 155 + ry * 55 - zNorm * 95;
    return { sx, sy, depth: ry };
  };

  const corners = [
    project3D(-1, -1, 0),
    project3D(1, -1, 0),
    project3D(1, 1, 0),
    project3D(-1, 1, 0),
  ];

  const projectedPoints = incidents
    .map((inc) => {
      const pt = dbscan.points[inc.id];
      if (!pt) return null;
      const xn = pt.xMeters / scaleXY;
      const yn = pt.yMeters / scaleXY;
      const zn = inc.priorityScore / 100;
      const base = project3D(xn, yn, 0);
      const top = project3D(xn, yn, zn);
      return { inc, pt, base, top };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null)
    .sort((a, b) => a.top.depth - b.top.depth);

  return (
    <div className="studio-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            3D Isometric Spatial-Severity Projection (Easting &times; Northing &times; Priority)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Stem height encodes Priority Score P (0–100) over metric tangent-plane coordinates
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600 font-mono">
          <span>Azimuth {azimuthDeg}&deg;</span>
          <input
            type="range"
            min={0}
            max={360}
            value={azimuthDeg}
            onChange={(e) => setAzimuthDeg(Number(e.target.value))}
            className="w-28 accent-blue-700"
          />
        </label>
      </div>

      <svg viewBox="0 0 540 240" className="w-full h-60 bg-slate-50 rounded border border-slate-100" role="img" aria-label="3D spatial priority projection">
        <polygon
          points={corners.map((c) => `${c.sx},${c.sy}`).join(' ')}
          fill="#ffffff"
          stroke="#cbd5e1"
          strokeWidth={1.2}
        />
        {projectedPoints.map(({ inc, pt, base, top }) => {
          const color = pt.clusterId > 0 ? DAMAGE_CATALOG[inc.damageClass].color : '#94a3b8';
          return (
            <g key={inc.id}>
              <line x1={base.sx} y1={base.sy} x2={top.sx} y2={top.sy} stroke={color} strokeWidth={1.6} opacity={0.75} />
              <circle cx={base.sx} cy={base.sy} r={2} fill="#94a3b8" />
              <circle cx={top.sx} cy={top.sy} r={4.5} fill={color} stroke="#ffffff" strokeWidth={1}>
                <title>{`${inc.roadName} · P=${inc.priorityScore} · Cluster ${
                  pt.clusterId > 0 ? `#${pt.clusterId}` : 'Noise'
                }`}</title>
              </circle>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* --------------------------------------------------------------------------
 * 9. DBSCAN Epsilon Sensitivity Curve
 * -------------------------------------------------------------------------- */
export const EpsilonSensitivityChart: React.FC<{
  sweep: Array<{ epsMeters: number; clusters: number; noiseRatio: number; silhouette: number }>;
  activeEps: number;
}> = ({ sweep, activeEps }) => {
  const toX = (i: number) => 56 + (i / Math.max(1, sweep.length - 1)) * (520 - 56);
  const maxClusters = Math.max(4, ...sweep.map((s) => s.clusters));
  const toYClust = (c: number) => 165 - (c / maxClusters) * 125;
  const toYSil = (s: number) => 165 - Math.max(0, s) * 125;

  const clustPath = sweep.map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toYClust(s.clusters)}`).join(' ');
  const silPath = sweep.map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toYSil(s.silhouette)}`).join(' ');

  return (
    <div className="studio-card p-5 space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            DBSCAN Epsilon (&epsilon;) Parameter Sensitivity Curve
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Cluster count &amp; Silhouette Coefficient evaluated across physical radii (75m–600m)
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-600 shrink-0">
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-0.5 bg-blue-700 inline-block" /> Silhouette
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-0.5 bg-amber-600 inline-block" /> Cluster Count
          </span>
        </div>
      </div>

      <svg viewBox="0 0 540 200" className="w-full h-48" role="img" aria-label="DBSCAN epsilon sensitivity chart">
        {[0, 0.5, 1].map((t) => {
          const y = 165 - t * 125;
          return (
            <g key={t}>
              <line x1={56} y1={y} x2={520} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={48} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                {t.toFixed(1)}
              </text>
            </g>
          );
        })}

        <path d={clustPath} fill="none" stroke="#d97706" strokeWidth={2} strokeDasharray="4 3" />
        <path d={silPath} fill="none" stroke="#1d4ed8" strokeWidth={2.3} />

        {sweep.map((s, i) => {
          const isCurrent = Math.abs(s.epsMeters - activeEps) < 35;
          return (
            <g key={s.epsMeters}>
              <circle cx={toX(i)} cy={toYSil(s.silhouette)} r={isCurrent ? 5 : 3.2} fill="#1d4ed8" />
              <circle cx={toX(i)} cy={toYClust(s.clusters)} r={3} fill="#d97706" />
              <text x={toX(i)} y={183} textAnchor="middle" className="fill-slate-600 text-[10px] font-mono">
                {s.epsMeters}m
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const RoadExposureSummaryNote: React.FC = () => (
  <div className="text-xs text-slate-500 font-mono">
    Exposure Weights: {Object.entries(ROAD_EXPOSURE_WEIGHTS)
      .map(([k, v]) => `${k}=${v.toFixed(2)}`)
      .join(' · ')}
  </div>
);
