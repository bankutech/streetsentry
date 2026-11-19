import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Flame,
  Download,
  Copy,
  Check,
  Zap,
  Activity,
  Layers,
  Car,
  GitCompare,
  FileText,
} from './icons';
import {
  ScenarioComparisonMatrix,
  SimulationOutcome,
  DrivingStrategy,
  WEATHER_FRICTION_COEFFICIENTS,
} from '../datascience/vehicleDynamics';

interface HazardSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  comparisonMatrix: ScenarioComparisonMatrix | null;
  activeOutcome: SimulationOutcome | null;
  onSelectStrategy?: (strategy: DrivingStrategy) => void;
}

export const HazardSimulatorModal: React.FC<HazardSimulatorModalProps> = ({
  isOpen,
  onClose,
  comparisonMatrix,
  activeOutcome,
  onSelectStrategy,
}) => {
  const [activeTab, setActiveTab] = useState<'comparison' | 'detailed_report'>('comparison');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || (!comparisonMatrix && !activeOutcome)) return null;

  const currentOutcome = activeOutcome || (comparisonMatrix ? comparisonMatrix.brake : null);
  const matrix = comparisonMatrix;

  const handleCopyMarkdown = () => {
    if (!currentOutcome) return;
    const md = generateMarkdownReport(currentOutcome, matrix);
    navigator.clipboard.writeText(md).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleDownloadJson = () => {
    if (!currentOutcome) return;
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({
      outcome: currentOutcome,
      comparison: matrix,
    }, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `StreetSentry_${currentOutcome.id}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sim-modal-title"
    >
      <div className="relative w-full max-w-5xl rounded-sm border border-slate-700 bg-slate-900 flex flex-col max-h-[92vh] overflow-hidden text-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xs bg-blue-950 border border-blue-800 text-blue-400">
              <Car className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="sim-modal-title" className="text-base font-bold text-white tracking-wide">
                  StreetSentry Vehicle-Road Hazard Simulation Laboratory
                </h2>
                <span className="px-2 py-0.5 rounded-none text-[10px] font-mono uppercase tracking-wider bg-slate-800 text-slate-300 border border-slate-700">
                  ISO 21994 &amp; AASHTO Model
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Physics-based evaluation of driver decisions, stopping distances, lateral stability, and hazard impacts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition-colors"
              title="Copy markdown simulation report"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Report'}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition-colors"
              title="Export raw JSON simulation telemetry"
            >
              <Download className="w-3.5 h-3.5" /> Export JSON
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-none border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
              aria-label="Close dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center px-6 pt-3 border-b border-slate-800 bg-slate-900/40 gap-4 text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('comparison')}
            className={`inline-flex items-center gap-2 pb-2.5 border-b-2 transition-colors ${
              activeTab === 'comparison'
                ? 'border-blue-500 text-blue-400 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <GitCompare className="w-4 h-4" /> Comparative Scenario Matrix
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('detailed_report')}
            className={`inline-flex items-center gap-2 pb-2.5 border-b-2 transition-colors ${
              activeTab === 'detailed_report'
                ? 'border-blue-500 text-blue-400 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" /> Detailed Telemetry &amp; Risk Audit
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'comparison' && matrix && (
            <div className="space-y-6">
              {/* Scientific Recommendation Callout */}
              <div className="rounded-xl border border-blue-500/40 bg-blue-950/30 p-4 flex items-start gap-3">
                <div className="p-2 rounded-none bg-blue-600/20 text-blue-400 shrink-0">
                  <Zap className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs uppercase tracking-wider font-semibold text-blue-400">
                      Optimal Strategy Recommendation:
                    </span>
                    <span className="px-2 py-0.5 rounded font-mono font-bold text-xs bg-blue-600 text-white uppercase">
                      {matrix.recommendedStrategy.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {matrix.recommendationReason}
                  </p>
                </div>
              </div>

              {/* Initial Parameters Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/40">
                  <div className="text-slate-400 text-[11px]">Initial Speed</div>
                  <div className="text-base font-bold text-white font-mono mt-0.5">
                    {matrix.initialSpeedKmh} <span className="text-xs font-normal text-slate-400">km/h</span>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">{(matrix.initialSpeedKmh / 3.6).toFixed(1)} m/s</div>
                </div>

                <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/40">
                  <div className="text-slate-400 text-[11px]">Road Friction (μ)</div>
                  <div className="text-base font-bold text-emerald-400 font-mono mt-0.5">
                    {matrix.frictionMu}
                  </div>
                  <div className="text-[10px] text-slate-500">{WEATHER_FRICTION_COEFFICIENTS[matrix.weather].label}</div>
                </div>

                <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/40">
                  <div className="text-slate-400 text-[11px]">Driver Reaction Time</div>
                  <div className="text-base font-bold text-amber-400 font-mono mt-0.5">
                    {matrix.reactionTimeSec} <span className="text-xs font-normal text-slate-400">s</span>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">Dist: {((matrix.initialSpeedKmh / 3.6) * matrix.reactionTimeSec).toFixed(1)}m</div>
                </div>

                <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/40">
                  <div className="text-slate-400 text-[11px]">Target Defect</div>
                  <div className="text-base font-bold text-rose-400 font-mono mt-0.5 truncate">
                    {matrix.hazard.damageClass} &middot; Sev {matrix.hazard.severity}/5
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">{matrix.hazard.roadName}</div>
                </div>
              </div>

              {/* Comparative Matrix Table */}
              <div className="rounded-xl border border-slate-800 overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-950/70 border-b border-slate-800 text-slate-400 font-medium">
                      <th className="py-3 px-4">Decision Strategy</th>
                      <th className="py-3 px-3">Outcome</th>
                      <th className="py-3 px-3">Stopping / Clear Dist</th>
                      <th className="py-3 px-3">Lateral Accel (g)</th>
                      <th className="py-3 px-3">Lane Departure</th>
                      <th className="py-3 px-3">Traffic Conflict</th>
                      <th className="py-3 px-3">Impact Velocity</th>
                      <th className="py-3 px-3">Mechanical Risk</th>
                      {onSelectStrategy && <th className="py-3 px-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {/* Mode A: Brake */}
                    <tr className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-white flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-none bg-blue-500 shrink-0" />
                        Brake
                      </td>
                      <td className="py-3 px-3 font-medium">
                        {matrix.brake.avoidanceSucceeded ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" /> Stopped Safely
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <AlertTriangle className="w-3.5 h-3.5" /> Defect Collision
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono">
                        {matrix.brake.stoppingMetrics.totalStoppingDistanceM.toFixed(1)}m
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-400">0.00g</td>
                      <td className="py-3 px-3 text-emerald-400 font-medium">None (Stayed in Lane)</td>
                      <td className="py-3 px-3 text-emerald-400 font-medium">None</td>
                      <td className="py-3 px-3 font-mono">
                        {matrix.brake.impactSpeedKmh > 0 ? (
                          <span className="text-rose-400 font-bold">{matrix.brake.impactSpeedKmh} km/h</span>
                        ) : (
                          <span className="text-emerald-400">0.0 km/h</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider ${
                          matrix.brake.riskEstimate.category === 'none'
                            ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/60'
                            : 'bg-amber-950/70 text-amber-300 border border-amber-800/60'
                        }`}>
                          {matrix.brake.riskEstimate.category}
                        </span>
                      </td>
                      {onSelectStrategy && (
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectStrategy('brake');
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium transition-colors"
                          >
                            Simulate
                          </button>
                        </td>
                      )}
                    </tr>

                    {/* Mode B1: Swerve Left */}
                    <tr className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-white flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-none bg-cyan-500 shrink-0" />
                        Swerve Left
                      </td>
                      <td className="py-3 px-3 font-medium">
                        {matrix.swerveLeft.avoidanceSucceeded && !matrix.swerveLeft.trafficConflict ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" /> Defect Avoided
                          </span>
                        ) : matrix.swerveLeft.trafficConflict ? (
                          <span className="inline-flex items-center gap-1 text-rose-400 font-bold">
                            <Flame className="w-3.5 h-3.5" /> Traffic Conflict
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" /> Boundary Clip
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono">
                        {matrix.swerveLeft.trajectory[matrix.swerveLeft.trajectory.length - 1]?.posZ.toFixed(1)}m
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <span className={matrix.swerveLeft.lateralAccelerationPeakG > 0.6 ? 'text-amber-400 font-bold' : 'text-slate-300'}>
                          {matrix.swerveLeft.lateralAccelerationPeakG.toFixed(2)}g
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {matrix.swerveLeft.laneBoundaryViolation ? (
                          <span className="text-amber-400 font-medium">Curb / Shoulder Margin</span>
                        ) : (
                          <span className="text-emerald-400 font-medium">Within Lane</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        {matrix.swerveLeft.trafficConflict ? (
                          <span className="text-rose-400 font-bold">Conflict</span>
                        ) : (
                          <span className="text-emerald-400 font-medium">None</span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-emerald-400 font-bold">0.0 km/h</td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider bg-emerald-950/70 text-emerald-300 border border-emerald-800/60">
                          none
                        </span>
                      </td>
                      {onSelectStrategy && (
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectStrategy('swerve_left');
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium transition-colors"
                          >
                            Simulate
                          </button>
                        </td>
                      )}
                    </tr>

                    {/* Mode B2: Swerve Right */}
                    <tr className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-white flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-none bg-indigo-500 shrink-0" />
                        Swerve Right
                      </td>
                      <td className="py-3 px-3 font-medium">
                        {matrix.swerveRight.trafficConflict ? (
                          <span className="inline-flex items-center gap-1 text-rose-400 font-bold">
                            <Flame className="w-3.5 h-3.5" /> Oncoming Traffic Conflict
                          </span>
                        ) : matrix.swerveRight.avoidanceSucceeded ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" /> Defect Avoided
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <AlertTriangle className="w-3.5 h-3.5" /> Clip
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono">
                        {matrix.swerveRight.trajectory[matrix.swerveRight.trajectory.length - 1]?.posZ.toFixed(1)}m
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <span className={matrix.swerveRight.lateralAccelerationPeakG > 0.6 ? 'text-amber-400 font-bold' : 'text-slate-300'}>
                          {matrix.swerveRight.lateralAccelerationPeakG.toFixed(2)}g
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="text-amber-400 font-medium">Crosses Center Line</span>
                      </td>
                      <td className="py-3 px-3">
                        {matrix.swerveRight.trafficConflict ? (
                          <span className="text-rose-400 font-bold">CRITICAL HAZARD</span>
                        ) : (
                          <span className="text-slate-400">Safe if empty</span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-emerald-400 font-bold">0.0 km/h</td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider bg-emerald-950/70 text-emerald-300 border border-emerald-800/60">
                          none
                        </span>
                      </td>
                      {onSelectStrategy && (
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectStrategy('swerve_right');
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium transition-colors"
                          >
                            Simulate
                          </button>
                        </td>
                      )}
                    </tr>

                    {/* Mode C: Continue */}
                    <tr className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-white flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-none bg-rose-500 shrink-0" />
                        Continue
                      </td>
                      <td className="py-3 px-3 font-medium">
                        <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" /> Full Defect Strike
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-400">Pass-through</td>
                      <td className="py-3 px-3 font-mono text-slate-400">0.00g</td>
                      <td className="py-3 px-3 text-emerald-400 font-medium">Within Lane</td>
                      <td className="py-3 px-3 text-emerald-400 font-medium">None</td>
                      <td className="py-3 px-3 font-mono text-rose-400 font-bold">
                        {matrix.continueMode.impactSpeedKmh} km/h
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider bg-rose-950/70 text-rose-300 border border-rose-800/60">
                          {matrix.continueMode.riskEstimate.category}
                        </span>
                      </td>
                      {onSelectStrategy && (
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectStrategy('continue');
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium transition-colors"
                          >
                            Simulate
                          </button>
                        </td>
                      )}
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Physical Modeling Principles Footer Note */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-xs text-slate-400 space-y-1">
                <div className="font-semibold text-slate-300">Physics &amp; Mathematical Modeling References:</div>
                <p>
                  Longitudinal deceleration governed by AASHTO / ISO 21994 friction model: <em>d = v&middot;t + v&sup2; / (2&middot;&mu;&middot;g)</em>.
                  Avoidance trajectory uses a C2 quintic polynomial lane change with peak lateral acceleration <em>a_y = v&sup2; &middot; &pi;&sup2; &middot; &Delta;y / (2 &middot; L&sup2;)</em>.
                  Tire and suspension damage risk categories represent engineering simulation estimates and not a real-world destructive mechanical diagnostic.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'detailed_report' && currentOutcome && (
            <div className="space-y-6">
              {/* Telemetry Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/50">
                  <div className="text-slate-400 text-[11px]">Run Identifier</div>
                  <div className="text-sm font-bold font-mono text-blue-400 mt-1 truncate">
                    {currentOutcome.id}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{new Date(currentOutcome.timestamp).toLocaleTimeString()}</div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/50">
                  <div className="text-slate-400 text-[11px]">Active Strategy</div>
                  <div className="text-sm font-bold uppercase font-mono text-white mt-1">
                    {currentOutcome.inputs.strategy.replace('_', ' ')}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Weather: {currentOutcome.inputs.weather}</div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/50">
                  <div className="text-slate-400 text-[11px]">Stopping Breakdown</div>
                  <div className="text-sm font-bold font-mono text-emerald-400 mt-1">
                    {currentOutcome.stoppingMetrics.totalStoppingDistanceM.toFixed(1)}m
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    React: {currentOutcome.stoppingMetrics.reactionDistanceM.toFixed(1)}m &middot; Brake: {currentOutcome.stoppingMetrics.brakingDistanceM.toFixed(1)}m
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/50">
                  <div className="text-slate-400 text-[11px]">Simulated Risk Level</div>
                  <div className="text-sm font-bold uppercase font-mono text-rose-400 mt-1">
                    {currentOutcome.riskEstimate.category}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Impact: {currentOutcome.impactSpeedKmh} km/h
                  </div>
                </div>
              </div>

              {/* Mechanical Risk Estimates Box */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-400" />
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                    Simulated Component Stress &amp; Vehicle Stability Assessment
                  </h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-none bg-slate-900 border border-slate-800">
                    <div className="text-slate-400 font-medium mb-1 text-[11px]">Tire Casing &amp; Tread</div>
                    <p className="text-slate-300 leading-relaxed text-[11px]">
                      {currentOutcome.riskEstimate.tireDamageRisk}
                    </p>
                  </div>

                  <div className="p-3 rounded-none bg-slate-900 border border-slate-800">
                    <div className="text-slate-400 font-medium mb-1 text-[11px]">Wheel Rim &amp; Suspension Linkage</div>
                    <p className="text-slate-300 leading-relaxed text-[11px]">
                      {currentOutcome.riskEstimate.rimSuspensionDamageRisk}
                    </p>
                  </div>

                  <div className="p-3 rounded-none bg-slate-900 border border-slate-800">
                    <div className="text-slate-400 font-medium mb-1 text-[11px]">Directional Yaw Stability</div>
                    <p className="text-slate-300 leading-relaxed text-[11px]">
                      {currentOutcome.riskEstimate.vehicleControlRisk}
                    </p>
                  </div>
                </div>
              </div>

              {/* Safety Observations List */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5 space-y-2.5">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                  Automotive Engineering Observations &amp; Event Logs
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-300">
                  {currentOutcome.safetyObservations.map((obs, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-blue-400 mt-0.5">&bull;</span>
                      <span>{obs}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Telemetry Trajectory Table (Sampled Every 0.2s) */}
              <div className="rounded-xl border border-slate-800 overflow-hidden">
                <div className="bg-slate-950/80 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Integrated Trajectory Telemetry (50 Hz Simulation Samples)</span>
                  <span className="text-[11px] text-slate-500 font-mono">{currentOutcome.trajectory.length} steps recorded</span>
                </div>
                <div className="max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-[11px] font-mono border-collapse">
                    <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-slate-400">
                      <tr>
                        <th className="py-1.5 px-3">t (s)</th>
                        <th className="py-1.5 px-3">Speed (km/h)</th>
                        <th className="py-1.5 px-3">Position X (m)</th>
                        <th className="py-1.5 px-3">Position Z (m)</th>
                        <th className="py-1.5 px-3">Dist to Hazard (m)</th>
                        <th className="py-1.5 px-3">Steer (&deg;)</th>
                        <th className="py-1.5 px-3">Lat Accel (g)</th>
                        <th className="py-1.5 px-3">Phase</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/50">
                      {currentOutcome.trajectory.filter((_, i) => i % 5 === 0).map((step, idx) => (
                        <tr key={idx} className="hover:bg-slate-800/30">
                          <td className="py-1 px-3 text-slate-400">{step.timeSec.toFixed(2)}</td>
                          <td className="py-1 px-3 text-white font-semibold">{step.speedKmh.toFixed(1)}</td>
                          <td className="py-1 px-3 text-slate-300">{step.posX.toFixed(2)}</td>
                          <td className="py-1 px-3 text-slate-300">{step.posZ.toFixed(2)}</td>
                          <td className="py-1 px-3 text-slate-300">{step.distanceToHazardM.toFixed(1)}</td>
                          <td className="py-1 px-3 text-slate-300">{(step.steerAngleRad * (180 / Math.PI)).toFixed(1)}&deg;</td>
                          <td className="py-1 px-3 text-slate-300">{step.lateralAccelG.toFixed(2)}</td>
                          <td className="py-1 px-3">
                            <span className="capitalize text-slate-400">{step.phase}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between text-xs text-slate-400">
          <div>
            StreetSentry Infrastructure Intelligence &middot; Municipal Decision Lab
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-none bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors"
          >
            Close Laboratory
          </button>
        </div>
      </div>
    </div>
  );
};

function generateMarkdownReport(outcome: SimulationOutcome, matrix: ScenarioComparisonMatrix | null): string {
  return `# StreetSentry Vehicle–Road Hazard Simulation Report
**Simulation ID:** ${outcome.id}  
**Timestamp:** ${outcome.timestamp}  
**Selected Strategy:** ${outcome.inputs.strategy.toUpperCase()}  
**Road Weather:** ${outcome.inputs.weather.toUpperCase()} (Friction coefficient \`μ = ${outcome.stoppingMetrics.frictionCoefficient}\`)  
**Target Hazard:** ${outcome.inputs.targetHazard.damageClass} (Severity ${outcome.inputs.targetHazard.severity}/5) at ${outcome.inputs.targetHazard.roadName}  

---

## 1. Initial Parameters & Physical Inputs
- **Initial Velocity:** ${outcome.inputs.initialSpeedKmh} km/h (${outcome.stoppingMetrics.initialSpeedMs.toFixed(2)} m/s)
- **Perception-Reaction Time (t_r):** ${outcome.inputs.driverReactionTimeSec} s
- **Reaction Distance:** ${outcome.stoppingMetrics.reactionDistanceM.toFixed(2)} m
- **Braking Deceleration:** ${outcome.stoppingMetrics.brakingDecelerationMs2.toFixed(2)} m/s²
- **Braking Distance:** ${outcome.stoppingMetrics.brakingDistanceM.toFixed(2)} m
- **Total AASHTO Stopping Distance:** ${outcome.stoppingMetrics.totalStoppingDistanceM.toFixed(2)} m
- **Initial Distance to Hazard:** ${outcome.inputs.initialDistanceM.toFixed(2)} m

---

## 2. Dynamic Outcome & Kinematic Results
- **Avoidance Succeeded:** ${outcome.avoidanceSucceeded ? 'YES' : 'NO'}
- **Hazard Impact Occurred:** ${outcome.impactOccurred ? 'YES' : 'NO'}
- **Impact Speed:** ${outcome.impactSpeedKmh} km/h
- **Lane Boundary Violation:** ${outcome.laneBoundaryViolation ? 'YES' : 'NO'}
- **Traffic Conflict:** ${outcome.trafficConflict ? 'YES' : 'NO'}
- **Peak Lateral Acceleration:** ${outcome.lateralAccelerationPeakG} g

---

## 3. Simulated Component Damage & Stability Risk Assessment
- **Risk Category:** ${outcome.riskEstimate.category.toUpperCase()}
- **Tire Condition:** ${outcome.riskEstimate.tireDamageRisk}
- **Wheel Rim & Suspension:** ${outcome.riskEstimate.rimSuspensionDamageRisk}
- **Vehicle Control:** ${outcome.riskEstimate.vehicleControlRisk}

---

## 4. Engineering Observations
${outcome.safetyObservations.map((o) => `- ${o}`).join('\n')}

${matrix ? `
---

## 5. Comparative Scenario Matrix
| Strategy | Outcome | Stopping/Clear Dist | Peak Lat Accel | Lane Violation | Traffic Conflict | Impact Speed | Risk Category |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Brake** | ${matrix.brake.avoidanceSucceeded ? 'Stopped Safely' : 'Defect Impact'} | ${matrix.brake.stoppingMetrics.totalStoppingDistanceM.toFixed(1)}m | 0.00g | None | None | ${matrix.brake.impactSpeedKmh} km/h | ${matrix.brake.riskEstimate.category.toUpperCase()} |
| **Swerve Left** | ${matrix.swerveLeft.avoidanceSucceeded ? 'Defect Avoided' : 'Clip'} | ${matrix.swerveLeft.trajectory[matrix.swerveLeft.trajectory.length - 1]?.posZ.toFixed(1)}m | ${matrix.swerveLeft.lateralAccelerationPeakG.toFixed(2)}g | ${matrix.swerveLeft.laneBoundaryViolation ? 'Yes' : 'No'} | ${matrix.swerveLeft.trafficConflict ? 'Conflict' : 'None'} | ${matrix.swerveLeft.impactSpeedKmh} km/h | ${matrix.swerveLeft.riskEstimate.category.toUpperCase()} |
| **Swerve Right** | ${matrix.swerveRight.avoidanceSucceeded ? 'Defect Avoided' : 'Clip'} | ${matrix.swerveRight.trajectory[matrix.swerveRight.trajectory.length - 1]?.posZ.toFixed(1)}m | ${matrix.swerveRight.lateralAccelerationPeakG.toFixed(2)}g | Yes (Center Line) | ${matrix.swerveRight.trafficConflict ? 'CRITICAL' : 'None'} | ${matrix.swerveRight.impactSpeedKmh} km/h | ${matrix.swerveRight.riskEstimate.category.toUpperCase()} |
| **Continue** | Defect Strike | Pass-through | 0.00g | None | None | ${matrix.continueMode.impactSpeedKmh} km/h | ${matrix.continueMode.riskEstimate.category.toUpperCase()} |

**Recommendation:** ${matrix.recommendedStrategy.toUpperCase()}: ${matrix.recommendationReason}
` : ''}

*Report generated by StreetSentry Municipal Decision Lab.*
`;
}
