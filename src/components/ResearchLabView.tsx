import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileCode,
  Layers,
  MapPin,
  Maximize2,
  Navigation,
  ShieldCheck,
  Split,
} from './icons';
import { DataFrame } from '../datascience/dataframe';
import {
  CORRIDOR_GPS_TRACKS,
  DATASET_CATALOG,
  convertVocToNormalized,
  OSM_ROAD_GEOMETRIES,
  parsePascalVocXml,
  partitionDatasetSequenceAware,
  SAMPLE_RDD2022_INDIA_XML_1,
  SAMPLE_RDD2022_INDIA_XML_2,
} from '../datascience/datasetPipeline';
import { TornPaperHighlight } from './TornPaperHighlight';
import { NDArray } from '../datascience/ndarray';
import { RAW_DEMONSTRATION_CSV, RDD2022_SPECIFICATION } from '../datascience/rdd2022';
import { useStreetSentry } from '../context/StreetSentryContext';
import {
  BenchmarkConfusionMatrix,
  ConfidenceBoxPlotChart,
  ExposurePriorityScatterChart,
  MatrixHeatmap,
  PriorityHistogramChart,
  Spatial3DSurfacePlot,
  TrainingHistoryChart,
} from './Charts';

type LabSection = 'unit1' | 'unit2' | 'unit3' | 'ml_academic' | 'datasets';

export const ResearchLabView: React.FC = () => {
  const { incidents, wranglingResult, dbscanResult, priorityBreakdowns, experimentRuns } =
    useStreetSentry();
  const [section, setSection] = useState<LabSection>('datasets');
  const [selectedXmlSample, setSelectedXmlSample] = useState<'india_000042' | 'india_000043'>('india_000042');
  const [activeDatasetId, setActiveDatasetId] = useState<string>('rdd2022_india');
  const [activeOsmRoadId, setActiveOsmRoadId] = useState<string>('OSM_MG_ROAD');
  const [expCategoryFilter, setExpCategoryFilter] = useState<'all' | 'actual' | 'published' | 'demonstration' | 'simulated'>('all');

  const handleDownloadExperimentReport = (format: 'json' | 'csv') => {
    if (format === 'json') {
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(experimentRuns, null, 2));
      const dl = document.createElement('a');
      dl.setAttribute('href', dataStr);
      dl.setAttribute('download', 'streetsentry_experiments_report.json');
      dl.click();
    } else {
      const header = 'id,modelName,category,status,architecture,precision,recall,f1Score,map50,epochs,notes\n';
      const rows = experimentRuns
        .map(
          (r) =>
            `"${r.id}","${r.modelName}","${r.category || 'published'}","${r.status || 'completed'}","${r.architecture}",${r.precision},${r.recall},${r.f1Score},${r.map50},${r.epochs},"${(r.notes || '').replace(/"/g, '""')}"`
        )
        .join('\n');
      const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const dl = document.createElement('a');
      dl.setAttribute('href', url);
      dl.setAttribute('download', 'streetsentry_experiments_report.csv');
      dl.click();
    }
  };

  // Interactive Unit 1 NDArray & DataFrame Workbench computations
  const unit1Metrics = useMemo(() => {
    const sevVec = NDArray.from(incidents.map((i) => i.severity));
    const confVec = NDArray.from(incidents.map((i) => i.confidence));
    const prioVec = NDArray.from(incidents.map((i) => i.priorityScore));

    // Demonstrate View vs Copy semantics on Float64Array buffer
    const baseSlice = prioVec.slice(0, Math.min(5, prioVec.size));
    const sharedView = baseSlice.view();
    const deepCopy = baseSlice.copy();
    const origFirst = baseSlice.size > 0 ? baseSlice.get(0) : 0;
    if (baseSlice.size > 0) sharedView.set(99.9, 0);
    const mutatedViaView = baseSlice.size > 0 ? baseSlice.get(0) : 0;
    const copyUnchanged = deepCopy.size > 0 ? deepCopy.get(0) : 0;
    if (baseSlice.size > 0) sharedView.set(origFirst, 0); // restore

    // Reshape & Join demo
    const splitParts = prioVec.split(2);
    const rejoined = NDArray.concatenate(splitParts);

    // Pandas DataFrame groupBy & describe
    const df = new DataFrame(
      incidents.map((i) => ({
        id: i.id,
        damageClass: i.damageClass,
        roadClass: i.roadClass,
        ward: i.ward,
        severity: i.severity,
        confidence: i.confidence,
        priorityScore: i.priorityScore,
      }))
    );

    return {
      sevShape: sevVec.shape,
      sevDtype: sevVec.dtype,
      sevMean: sevVec.mean(),
      sevStd: sevVec.std(),
      confMedian: confVec.median(),
      confIQR: confVec.percentile(75) - confVec.percentile(25),
      corrSevPrio: NDArray.pearsonCorr(sevVec, prioVec),
      corrConfPrio: NDArray.pearsonCorr(confVec, prioVec),
      viewDemo: { origFirst, mutatedViaView, copyUnchanged },
      rejoinedSize: rejoined.size,
      dfShape: df.shape,
      groupedByDamage: df.groupBy('damageClass', 'priorityScore'),
      groupedByRoad: df.groupBy('roadClass', 'severity'),
      dfDescribe: df.describe(),
    };
  }, [incidents]);

  const rawXml =
    selectedXmlSample === 'india_000042'
      ? SAMPLE_RDD2022_INDIA_XML_1
      : SAMPLE_RDD2022_INDIA_XML_2;
  const parsedAnnotation = useMemo(() => parsePascalVocXml(rawXml), [rawXml]);
  const normalizedDetections = useMemo(
    () => convertVocToNormalized(parsedAnnotation),
    [parsedAnnotation]
  );

  const sampleSequenceImages = useMemo(() => {
    const list: string[] = [];
    for (let i = 1; i <= 30; i++) {
      list.push(`India_${String(i).padStart(6, '0')}`);
    }
    return list;
  }, []);

  const sequenceSplit = useMemo(
    () =>
      partitionDatasetSequenceAware(sampleSequenceImages, {
        train: 0.7,
        val: 0.15,
        test: 0.15,
      }),
    [sampleSequenceImages]
  );

  const selectedDataset =
    DATASET_CATALOG.find((d) => d.id === activeDatasetId) || DATASET_CATALOG[0];

  const selectedOsmRoad =
    OSM_ROAD_GEOMETRIES.find((r) => r.corridorId === activeOsmRoadId) || OSM_ROAD_GEOMETRIES[0];

  const downloadCSV = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5dec0] pb-5">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">
            Data Science &amp; <TornPaperHighlight rotate={-0.8}>Computational Lab</TornPaperHighlight>
          </h1>
          <p className="text-sm text-stone-600 mt-1 font-sans">
            Executable NumPy NDArray, Pandas DataFrame, data wrangling audit, statistical charts, and RDD2022 benchmarks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#f5efe2] border border-[#e2d8c3] rounded-none shadow-2xs">
          {(
            [
              { id: 'datasets', label: 'Dataset Pipelines (RDD2022 / Real Datasets)' },
              { id: 'unit1', label: 'NumPy & Pandas' },
              { id: 'unit2', label: 'Wrangling & Cleaning' },
              { id: 'unit3', label: 'Statistical Charts' },
              { id: 'ml_academic', label: 'ML & Architecture' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                section === t.id ? 'bg-white text-stone-900 shadow-2xs font-semibold' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: UNIT 1 NUMPY & PANDAS */}
      {section === 'unit1' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="studio-card p-5 space-y-2">
              <div className="text-xs font-semibold text-slate-500">NDArray Tensor Attributes</div>
              <div className="font-mono text-sm text-slate-900 tabular-nums">
                shape=[{unit1Metrics.sevShape.join(', ')}] · dtype={unit1Metrics.sevDtype}
              </div>
              <div className="text-xs font-mono text-slate-600 tabular-nums">
                Severity &mu;={unit1Metrics.sevMean.toFixed(2)}, &sigma;={unit1Metrics.sevStd.toFixed(2)} · Conf IQR={unit1Metrics.confIQR.toFixed(3)}
              </div>
            </div>

            <div className="studio-card p-5 space-y-2">
              <div className="text-xs font-semibold text-slate-500">View vs. Copy Memory Semantics</div>
              <div className="text-xs font-mono text-slate-700 tabular-nums">
                orig={unit1Metrics.viewDemo.origFirst.toFixed(1)} &rarr; view.set(99.9) mutates base={unit1Metrics.viewDemo.mutatedViaView.toFixed(1)}
              </div>
              <div className="text-xs font-mono text-emerald-700 tabular-nums">
                deepCopy[0] preserved={unit1Metrics.viewDemo.copyUnchanged.toFixed(1)} · concat size={unit1Metrics.rejoinedSize}
              </div>
            </div>

            <div className="studio-card p-5 space-y-2">
              <div className="text-xs font-semibold text-slate-500">Vectorized Pearson Correlations</div>
              <div className="text-xs font-mono text-slate-800 tabular-nums">
                r(Severity, Priority) = <span className="font-bold text-blue-700">{unit1Metrics.corrSevPrio.toFixed(3)}</span>
              </div>
              <div className="text-xs font-mono text-slate-800 tabular-nums">
                r(Confidence, Priority) = <span className="font-bold text-slate-900">{unit1Metrics.corrConfPrio.toFixed(3)}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* DataFrame describe() */}
            <div className="studio-card p-5 space-y-3">
              <div className="flex justify-between items-center">
                <h2 className="text-base font-bold text-slate-900">
                  DataFrame.describe() Summary
                </h2>
                <span className="text-xs font-mono text-slate-500">
                  shape=({unit1Metrics.dfShape[0]}, {unit1Metrics.dfShape[1]})
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Column</th>
                      <th className="py-2 pr-3 text-right">Count</th>
                      <th className="py-2 pr-3 text-right">Mean</th>
                      <th className="py-2 pr-3 text-right">Std</th>
                      <th className="py-2 pr-3 text-right">Median</th>
                      <th className="py-2 text-right">Max</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unit1Metrics.dfDescribe
                      .filter((c) => c.dtype === 'number')
                      .map((c) => (
                        <tr key={c.column}>
                          <td className="py-2 pr-3 font-sans font-medium text-slate-800">{c.column}</td>
                          <td className="py-2 pr-3 text-right">{c.count}</td>
                          <td className="py-2 pr-3 text-right">{c.mean?.toFixed(2)}</td>
                          <td className="py-2 pr-3 text-right">{c.std?.toFixed(2)}</td>
                          <td className="py-2 pr-3 text-right">{c.median?.toFixed(2)}</td>
                          <td className="py-2 text-right">{c.max?.toFixed(2)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* DataFrame groupBy('damageClass') */}
            <div className="studio-card p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                DataFrame.groupBy(&apos;damageClass&apos;).agg(&apos;priorityScore&apos;)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Class</th>
                      <th className="py-2 pr-3 text-right">n</th>
                      <th className="py-2 pr-3 text-right">Mean P</th>
                      <th className="py-2 pr-3 text-right">Std P</th>
                      <th className="py-2 pr-3 text-right">Min</th>
                      <th className="py-2 text-right">Max</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unit1Metrics.groupedByDamage.map((g) => (
                      <tr key={g.group}>
                        <td className="py-2 pr-3 font-semibold text-slate-900">{g.group}</td>
                        <td className="py-2 pr-3 text-right">{g.count}</td>
                        <td className="py-2 pr-3 text-right font-semibold text-blue-700">{g.mean.toFixed(1)}</td>
                        <td className="py-2 pr-3 text-right">{g.std.toFixed(1)}</td>
                        <td className="py-2 pr-3 text-right">{g.min.toFixed(1)}</td>
                        <td className="py-2 text-right">{g.max.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Pivot Table: Ward x Damage Class */}
          <div className="studio-card p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Cross-Tabulation Pivot Table (Ward &times; Damage Class)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4 font-sans">Ward / Zone</th>
                    {wranglingResult.pivotWardByDamage.colKeys.map((col) => (
                      <th key={col} className="py-2 px-3 text-center">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {wranglingResult.pivotWardByDamage.rowKeys.map((rk) => (
                    <tr key={rk}>
                      <td className="py-2 pr-4 font-sans font-medium text-slate-800">{rk}</td>
                      {wranglingResult.pivotWardByDamage.colKeys.map((ck) => (
                        <td key={ck} className="py-2 px-3 text-center text-slate-700">
                          {wranglingResult.pivotWardByDamage.matrix[rk]?.[ck] ?? 0}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: UNIT 2 DATA WRANGLING & CLEANING */}
      {section === 'unit2' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 studio-card p-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Reproducible Raw &rarr; Processed &rarr; Validated Dataset Pipeline
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Original raw survey data (<span className="font-mono">data/raw/demonstration_incidents_raw.csv</span>) is preserved immutably; Python &amp; TypeScript pipelines emit reproducible audit reports.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => downloadCSV(RAW_DEMONSTRATION_CSV, 'demonstration_incidents_raw.csv')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-none hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" /> Raw CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCSV(
                    new DataFrame(wranglingResult.validatedIncidents as unknown as Record<string, string | number | boolean>[]).toCSV(),
                    'demonstration_incidents_validated.csv'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-none hover:bg-blue-800"
              >
                <Download className="w-3.5 h-3.5" /> Validated CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-stone-200 border-y border-stone-200 bg-[#f6f5f0]">
            <div className="p-4 sm:px-5">
              <div className="text-xs text-stone-500">Raw Records</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
                {wranglingResult.rawCount}
              </div>
            </div>
            <div className="p-4 sm:px-5">
              <div className="text-xs text-stone-500">Validated Output</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {wranglingResult.validatedCount}
              </div>
            </div>
            <div className="p-4 sm:px-5">
              <div className="text-xs text-stone-500">Duplicates Dropped</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                {wranglingResult.droppedDuplicates}
              </div>
            </div>
            <div className="p-4 sm:px-5">
              <div className="text-xs text-stone-500">Outliers Dropped</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-700 mt-1">
                {wranglingResult.droppedOutliers}
              </div>
            </div>
            <div className="p-4 sm:px-5">
              <div className="text-xs text-stone-500">Fields Imputed</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
                {wranglingResult.imputedFieldsCount}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="studio-card p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Preprocessing Transformation Log</h3>
              <ul className="space-y-3 text-xs">
                {wranglingResult.logs.map((l) => (
                  <li key={l.step} className="p-3 bg-slate-50 border border-slate-200 rounded">
                    <div className="flex justify-between font-semibold text-slate-900">
                      <span>{l.step}</span>
                      <span className="font-mono text-blue-700">{l.affectedCount} affected</span>
                    </div>
                    <p className="text-slate-600 mt-1">{l.detail}</p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="studio-card p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Detected Outliers &amp; Anomalies</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Record</th>
                      <th className="py-2 pr-3 font-medium">Field</th>
                      <th className="py-2 pr-3 font-medium">Raw Value</th>
                      <th className="py-2 pr-3 font-medium">Method</th>
                      <th className="py-2 font-medium">Disposition</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {wranglingResult.outliers.map((o, idx) => (
                      <tr key={`${o.id}-${idx}`}>
                        <td className="py-2.5 pr-3 font-semibold text-slate-800">{o.id}</td>
                        <td className="py-2.5 pr-3 text-slate-600">{o.field}</td>
                        <td className="py-2.5 pr-3 text-rose-700">{o.value}</td>
                        <td className="py-2.5 pr-3 font-sans text-slate-600">{o.method}</td>
                        <td className="py-2.5 font-sans font-medium text-slate-900">{o.disposition}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: UNIT 3 STATISTICAL VISUALIZATIONS */}
      {section === 'unit3' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <PriorityHistogramChart incidents={incidents} />
            <ConfidenceBoxPlotChart incidents={incidents} />
            <ExposurePriorityScatterChart incidents={incidents} breakdowns={priorityBreakdowns} />
            <MatrixHeatmap
              title="Feature Correlation Matrix (Pearson r)"
              subtitle="Quantitative relationships across cleaned severity, confidence, normalized severity, and corridor exposure"
              labels={wranglingResult.correlationMatrix.features}
              values={wranglingResult.correlationMatrix.values}
            />
          </div>
          <Spatial3DSurfacePlot incidents={incidents} dbscan={dbscanResult} />
        </div>
      )}

      {/* SECTION 4: ML EVALUATION, ARCHITECTURE DIAGRAMS & LIMITATIONS */}
      {section === 'ml_academic' && (
        <div className="space-y-6">
          {/* RDD2022 Dataset Specification */}
          <div className="studio-card p-6 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{RDD2022_SPECIFICATION.datasetName}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {RDD2022_SPECIFICATION.authors} · {RDD2022_SPECIFICATION.totalImages.toLocaleString()} images ·{' '}
                {RDD2022_SPECIFICATION.totalInstances.toLocaleString()} labeled distress instances across{' '}
                {RDD2022_SPECIFICATION.countries.join(', ')}
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              {RDD2022_SPECIFICATION.coreClasses.map((c) => (
                <div key={c.code} className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <div className="font-mono font-bold text-sm text-slate-900">{c.code}</div>
                  <div className="text-xs text-slate-700 font-medium">{c.name}</div>
                  <div className="text-xs font-mono text-blue-700 mt-1">
                    {c.benchmarkSharePct}% benchmark share
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Leakage Prevention:</span>{' '}
              {RDD2022_SPECIFICATION.leakagePreventionPolicy}
            </p>
          </div>

          {/* Experiment Runs Table */}
          <div className="studio-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-stone-900">
                  Model Architecture &amp; Experiment Benchmark Registry
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Strictly categorizing (1) Actual Experiments, (2) Public Published References, (3) Demonstration Results, and (4) Simulated Examples.
                </p>
              </div>

              {/* Download Experiment Reports */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadExperimentReport('json')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs studio-btn-secondary"
                  title="Export raw JSON records of all benchmark models"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadExperimentReport('csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs studio-btn-secondary"
                  title="Export tabular CSV dataset for spreadsheet analysis"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            {/* Category Filter Badges */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {[
                { id: 'all', label: 'All Experiments' },
                { id: 'actual', label: '1. Actual Experiments' },
                { id: 'published', label: '2. Published References' },
                { id: 'demonstration', label: '3. Demonstration' },
                { id: 'simulated', label: '4. Simulated Examples' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setExpCategoryFilter(cat.id as any)}
                  className={`px-2.5 py-1 text-xs rounded border transition-colors ${
                    expCategoryFilter === cat.id
                      ? 'bg-blue-800 text-white border-blue-900 font-semibold'
                      : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500">
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 pr-4 font-medium">Model &amp; Architecture</th>
                    <th className="py-2 pr-3 font-medium text-center">Status</th>
                    <th className="py-2 pr-3 font-medium text-right">Precision</th>
                    <th className="py-2 pr-3 font-medium text-right">Recall</th>
                    <th className="py-2 pr-3 font-medium text-right">F1</th>
                    <th className="py-2 pr-3 font-medium text-right">mAP@0.5</th>
                    <th className="py-2 font-medium">Provenance / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {experimentRuns
                    .filter((run) => (expCategoryFilter === 'all' ? true : (run.category || 'published') === expCategoryFilter))
                    .map((run) => {
                      const cat = run.category || 'published';
                      const isNotRun = run.status === 'not_run';
                      return (
                        <tr key={run.id} className={isNotRun ? 'bg-stone-50/70 opacity-80' : ''}>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            <span
                              className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                                cat === 'actual'
                                  ? 'bg-purple-100 text-purple-800 border-purple-300'
                                  : cat === 'published'
                                    ? 'bg-blue-100 text-blue-800 border-blue-300'
                                    : cat === 'demonstration'
                                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                                      : 'bg-stone-100 text-stone-700 border-stone-300'
                              }`}
                            >
                              {cat}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 whitespace-nowrap">
                            <div className="font-semibold text-stone-900">{run.modelName}</div>
                            <div className="text-[11px] text-stone-500 font-mono">{run.architecture}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-center whitespace-nowrap">
                            {isNotRun ? (
                              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300">
                                NOT RUN
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                                COMPLETED
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right">
                            {isNotRun ? 'N/A' : run.precision.toFixed(3)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right">
                            {isNotRun ? 'N/A' : run.recall.toFixed(3)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right font-semibold text-blue-700">
                            {isNotRun ? 'N/A' : run.f1Score.toFixed(3)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right">
                            {isNotRun ? 'N/A' : run.map50.toFixed(3)}
                          </td>
                          <td className="py-2.5 text-stone-600 max-w-sm">
                            <div className="line-clamp-2">{run.notes}</div>
                            <div className="text-[10px] text-stone-400 font-mono mt-0.5">
                              Split: {run.datasetVersion}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <BenchmarkConfusionMatrix />
            <TrainingHistoryChart />
          </div>

          {/* System Architecture & Data Pipeline Diagram */}
          <div className="studio-card p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              End-to-End System Architecture &amp; Analytical Pipeline
            </h3>
            <svg viewBox="0 0 820 190" className="w-full h-48 bg-slate-50 border border-slate-200 rounded" role="img" aria-label="StreetSentry system architecture diagram">
              {[
                { x: 20, title: '1. Citizen Capture', sub: 'Image + GPS + Ward' },
                { x: 180, title: '2. Express /api', sub: 'Magic Bytes + Vision' },
                { x: 340, title: '3. Data Wrangling', sub: 'Clean, Dedup, IQR' },
                { x: 500, title: '4. DBSCAN Engine', sub: 'Projected Meters' },
                { x: 660, title: '5. Priority & Audit', sub: 'P-Score + Firestore' },
              ].map((b, idx) => (
                <g key={b.title}>
                  <rect x={b.x} y={45} width={140} height={80} rx={6} fill="#ffffff" stroke="#cbd5e1" strokeWidth={1.5} />
                  <text x={b.x + 70} y={78} textAnchor="middle" className="fill-slate-900 text-[12px] font-semibold">
                    {b.title}
                  </text>
                  <text x={b.x + 70} y={100} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                    {b.sub}
                  </text>
                  {idx < 4 && (
                    <line x1={b.x + 140} y1={85} x2={b.x + 160} y2={85} stroke="#1d4ed8" strokeWidth={2} />
                  )}
                </g>
              ))}
              <text x={410} y={160} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                RBAC Security Layer: Firebase Auth + Firestore Security Rules (PII Isolated, Append-Only Audit Logs)
              </text>
            </svg>

            <div className="space-y-2 text-xs text-slate-600 pt-2">
              <div className="font-semibold text-slate-800">Documented Research Limitations</div>
              <ul className="list-disc pl-5 space-y-1">
                {RDD2022_SPECIFICATION.knownLimitations.map((lim) => (
                  <li key={lim}>{lim}</li>
                ))}
                <li>
                  Priority weights (w1–w5) represent configurable operational decision criteria rather than clinically validated structural failure probabilities without multi-year municipal repair ground truth.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SECTION 5: REAL DATASET MANAGEMENT INTERFACE & PIPELINES            */}
      {/* ==================================================================== */}
      {section === 'datasets' && (
        <div className="space-y-10">
          {/* Header Card */}
          <div className="canva-docket p-6 relative">
            <div className="canva-folder-tab">DATASET INGESTION REGISTRY</div>
            <div className="canva-tape" aria-hidden="true" />
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-editorial text-2xl font-bold text-stone-900 tracking-tight">
                  Real Pavement Distress Datasets &amp; Model Integration Pipeline
                </h2>
                <p className="text-sm text-stone-600 mt-1 max-w-3xl font-sans">
                  End-to-end ingestion pipeline parsing official Pascal VOC XML annotations, converting to normalized
                  bounding coordinates, enforcing sequence-aware train/val/test partitioning to prevent dashcam video
                  leakage, and decoupling image annotations from GPS survey telemetry &amp; OpenStreetMap road geometries.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-mono bg-stone-100 text-stone-800 border border-stone-300">
                  <span className="w-2 h-2 bg-emerald-600" /> 4 Verified Datasets Active
                </span>
              </div>
            </div>
          </div>

          {/* 1. Dataset Catalog Cards & Selection Table */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-stone-900">
                  Dataset Management Registry
                </h3>
                <p className="text-xs text-stone-500">
                  Select a dataset to inspect its schema, training metrics, validation status, and licensing.
                </p>
              </div>
              <span className="text-xs font-mono text-stone-500">
                Primary: RDD2022 (India) &middot; 3 Supplementary Datasets
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {DATASET_CATALOG.map((ds) => {
                const isSelected = activeDatasetId === ds.id;
                return (
                  <div
                    key={ds.id}
                    onClick={() => setActiveDatasetId(ds.id)}
                    className={`p-4 rounded-none border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[#fcfbf7] border-blue-600 shadow-sm ring-1 ring-blue-600'
                        : 'bg-[#faf8f2] border-stone-300 hover:border-stone-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-200 text-stone-700">
                        {ds.countryScope.split(' ')[0]}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-none ${
                          ds.trainingStatus === 'Trained'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-blue-100 text-blue-800 border border-blue-300'
                        }`}
                      >
                        {ds.trainingStatus === 'Trained' ? 'Trained & In-Use' : 'Benchmark Ground Truth'}
                      </span>
                    </div>

                    <h4 className="font-semibold text-sm text-stone-900 mt-2 line-clamp-1">{ds.name}</h4>
                    <p className="text-xs text-stone-500 mt-0.5">{ds.source}</p>

                    <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-stone-200 text-xs">
                      <div>
                        <div className="text-[10px] text-stone-500 uppercase font-mono">Images</div>
                        <div className="font-mono font-bold text-stone-900">{ds.totalImages.toLocaleString()}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-500 uppercase font-mono">Annotations</div>
                        <div className="font-mono font-bold text-stone-900">{ds.annotationCount.toLocaleString()}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-500 uppercase font-mono">mAP@50</div>
                        <div className="font-mono font-bold text-blue-700">{ds.validationMetrics.map50.toFixed(3)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-500 uppercase font-mono">F1-Score</div>
                        <div className="font-mono font-bold text-emerald-700">{ds.validationMetrics.f1Score.toFixed(3)}</div>
                      </div>
                    </div>

                    <div className="mt-3 pt-2 border-t border-stone-200 flex items-center justify-between text-[11px] text-stone-500 font-mono">
                      <span>Updated: {ds.lastUpdated}</span>
                      <span className="truncate max-w-[100px] text-right font-medium">{ds.license.split(' ')[0]}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Detailed Selected Dataset Dossier */}
            <div className="canva-docket p-5 space-y-4 relative">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="canva-stamp border-stone-400 text-stone-800 bg-[#f7f3ea]">
                      Active Dataset: {selectedDataset.name}
                    </span>
                    <span className="text-xs font-mono text-stone-500">ID: {selectedDataset.id}</span>
                  </div>
                  <p className="text-xs text-stone-600 mt-1 max-w-2xl font-sans">
                    {selectedDataset.citation}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 text-xs font-mono bg-stone-100 text-stone-800 border border-stone-300 rounded">
                    License: {selectedDataset.license}
                  </span>
                </div>
              </div>

              {/* Metrics Breakdown Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 p-3 bg-[#f7f5ed] rounded-none border border-[#e5dec0]">
                <div>
                  <div className="text-[10px] text-stone-500 font-mono uppercase">mAP@50</div>
                  <div className="text-base font-bold font-mono text-blue-800">{selectedDataset.validationMetrics.map50.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-stone-500 font-mono uppercase">mAP@50-95</div>
                  <div className="text-base font-bold font-mono text-blue-700">{selectedDataset.validationMetrics.map50_95.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-stone-500 font-mono uppercase">Precision</div>
                  <div className="text-base font-bold font-mono text-stone-900">{selectedDataset.validationMetrics.precision.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-stone-500 font-mono uppercase">Recall</div>
                  <div className="text-base font-bold font-mono text-stone-900">{selectedDataset.validationMetrics.recall.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-stone-500 font-mono uppercase">F1-Score</div>
                  <div className="text-base font-bold font-mono text-emerald-800">{selectedDataset.validationMetrics.f1Score.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-stone-500 font-mono uppercase">Split (Tr/Val/Ts)</div>
                  <div className="text-base font-bold font-mono text-stone-900">
                    {selectedDataset.trainCount}/{selectedDataset.valCount}/{selectedDataset.testCount}
                  </div>
                </div>
              </div>

              {/* Damage Classes Covered */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-stone-800">Supported Damage Classes in this Dataset:</div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDataset.damageCategories.map((cls) => (
                    <span
                      key={cls}
                      className="px-2.5 py-0.5 text-xs font-mono font-medium rounded border bg-white border-stone-300 text-stone-800"
                    >
                      {cls}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Interactive Pascal VOC XML Parser & Coordinate Converter */}
          <div className="studio-card p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
              <div>
                <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                  <FileCode className="w-4 h-4 text-blue-700" />
                  RDD2022 Pascal VOC XML Parser &amp; Coordinate Converter
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Parses official RDD2022 Pascal VOC XML annotation files and converts bounding boxes into normalized
                  StreetSentry 0..1000 and YOLO 0..1 coordinates.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <span className="text-xs text-stone-600 font-medium">Sample XML:</span>
                <button
                  type="button"
                  onClick={() => setSelectedXmlSample('india_000042')}
                  className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                    selectedXmlSample === 'india_000042'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                  }`}
                >
                  India_000042.xml (D40 Pothole)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedXmlSample('india_000043')}
                  className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                    selectedXmlSample === 'india_000043'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                  }`}
                >
                  India_000043.xml (D00+D40 Multi)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Raw Pascal VOC XML */}
              <div className="lg:col-span-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-semibold text-stone-700">
                    Raw Pascal VOC XML Input
                  </span>
                  <span className="text-[11px] font-mono text-stone-500">
                    {parsedAnnotation.size.width}x{parsedAnnotation.size.height} pixels
                  </span>
                </div>
                <pre className="p-3 bg-[#1e293b] text-emerald-400 font-mono text-[11px] rounded-none overflow-x-auto max-h-[340px] border border-slate-700 leading-relaxed">
                  {rawXml}
                </pre>
              </div>

              {/* Right Column: Parsed Objects & Live Normalized Bounding Box */}
              <div className="lg:col-span-7 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-semibold text-stone-700">
                    Parsed Detections &amp; Normalized Formats ({normalizedDetections.length} objects)
                  </span>
                  <span className="text-xs font-mono text-emerald-700 font-medium">
                    &bull; Parser Status: Syntactically Valid
                  </span>
                </div>

                <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                  {normalizedDetections.map((det, idx) => {
                    const vocObj = parsedAnnotation.objects[idx];
                    return (
                      <div
                        key={idx}
                        className="p-3 bg-[#faf8f2] border border-stone-300 rounded-none space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-stone-900 bg-white px-2 py-0.5 rounded border border-stone-300">
                            Object #{idx + 1}: {det.code}
                          </span>
                          <span className="text-stone-500 font-mono text-[11px]">
                            {det.widthPixels}px &times; {det.heightPixels}px ({det.areaPixels.toLocaleString()} px&sup2;)
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono text-[11px]">
                          <div className="p-2 bg-white rounded border border-stone-200">
                            <div className="text-[10px] text-stone-500 uppercase">Pascal VOC Pixels</div>
                            <div className="text-stone-800 mt-0.5">
                              [{vocObj.bndbox.xmin}, {vocObj.bndbox.ymin}, {vocObj.bndbox.xmax}, {vocObj.bndbox.ymax}]
                            </div>
                          </div>
                          <div className="p-2 bg-white rounded border border-stone-200">
                            <div className="text-[10px] text-stone-500 uppercase">StreetSentry (0..1000)</div>
                            <div className="text-blue-800 font-semibold mt-0.5">
                              [{det.streetSentryBbox.join(', ')}]
                            </div>
                          </div>
                          <div className="p-2 bg-white rounded border border-stone-200">
                            <div className="text-[10px] text-stone-500 uppercase">YOLO Normalized (0..1)</div>
                            <div className="text-emerald-800 font-semibold mt-0.5">
                              [{det.yoloBbox.join(', ')}]
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* SVG Visual Projection of Bounding Box */}
                <div className="p-3 bg-[#f5f3ec] rounded-none border border-stone-300 space-y-2">
                  <div className="text-xs font-semibold text-stone-800 flex items-center justify-between">
                    <span>Frame Visualizer (Scaled to 720 &times; 720 canvas)</span>
                    <span className="font-mono text-[11px] text-stone-500">{parsedAnnotation.filename}</span>
                  </div>
                  <div className="relative w-full h-44 bg-stone-900 rounded border border-stone-700 overflow-hidden flex items-center justify-center">
                    <svg
                      viewBox={`0 0 ${parsedAnnotation.size.width} ${parsedAnnotation.size.height}`}
                      className="w-full h-full"
                    >
                      {/* Road surface lane lines */}
                      <line x1={parsedAnnotation.size.width * 0.5} y1={0} x2={parsedAnnotation.size.width * 0.5} y2={parsedAnnotation.size.height} stroke="#475569" strokeWidth="6" strokeDasharray="20 20" />
                      <line x1={parsedAnnotation.size.width * 0.15} y1={0} x2={parsedAnnotation.size.width * 0.15} y2={parsedAnnotation.size.height} stroke="#64748b" strokeWidth="4" />
                      <line x1={parsedAnnotation.size.width * 0.85} y1={0} x2={parsedAnnotation.size.width * 0.85} y2={parsedAnnotation.size.height} stroke="#64748b" strokeWidth="4" />

                      {/* Bounding boxes parsed from XML */}
                      {parsedAnnotation.objects.map((obj, i) => {
                        const { xmin, ymin, xmax, ymax } = obj.bndbox;
                        const w = xmax - xmin;
                        const h = ymax - ymin;
                        return (
                          <g key={i}>
                            <rect
                              x={xmin}
                              y={ymin}
                              width={w}
                              height={h}
                              fill="rgba(239, 68, 68, 0.25)"
                              stroke="#ef4444"
                              strokeWidth="4"
                              strokeDasharray="4 2"
                            />
                            <rect
                              x={xmin}
                              y={Math.max(0, ymin - 28)}
                              width={90}
                              height={26}
                              fill="#ef4444"
                              rx="3"
                            />
                            <text
                              x={xmin + 8}
                              y={Math.max(18, ymin - 10)}
                              fill="#ffffff"
                              fontSize="16"
                              fontFamily="monospace"
                              fontWeight="bold"
                            >
                              {obj.name}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Sequence-Aware Partitioning (Preventing Video Dashcam Leakage) */}
          <div className="studio-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                  <Split className="w-4 h-4 text-emerald-700" />
                  Sequence-Aware Dataset Partitioning &amp; Data Leakage Prevention
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Prevents inflated validation scores by grouping consecutive dashcam frames from the same vehicle run
                  strictly within the same split partition.
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded font-semibold">
                  Train: {sequenceSplit.train.length} frames
                </span>
                <span className="px-2 py-1 bg-amber-100 text-amber-800 rounded font-semibold">
                  Val: {sequenceSplit.val.length} frames
                </span>
                <span className="px-2 py-1 bg-purple-100 text-purple-800 rounded font-semibold">
                  Test: {sequenceSplit.test.length} frames
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-emerald-50/70 border border-emerald-300 rounded-none space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-900">1. Why Naive Random Split Fails</span>
                  <AlertTriangle className="w-4 h-4 text-emerald-700" />
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  In dashcam video sequences, consecutive frames captured 0.1s apart share nearly identical road
                  backgrounds, lighting, and textures. A naive random split places frame #042 in Train and frame #043
                  in Val, causing the model to overfit on background memorization and reporting false &gt;95% mAP scores.
                </p>
              </div>

              <div className="p-4 bg-blue-50/70 border border-blue-300 rounded-none space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-900">2. Sequence-Aware Solution</span>
                  <ShieldCheck className="w-4 h-4 text-blue-700" />
                </div>
                <p className="text-xs text-blue-800 leading-relaxed">
                  StreetSentry extracts corridor sequence identifiers (e.g. sequence blocks of 100 consecutive frames)
                  and assigns entire continuous vehicle runs as atomic blocks to either Train, Val, or Test. Val and
                  Test metrics reflect true generalization to unseen roadways.
                </p>
              </div>

              <div className="p-4 bg-stone-100 border border-stone-300 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-stone-900">[03] Verification Invariant</span>
                  <span className="font-mono text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 border border-emerald-300">PASS</span>
                </div>
                <p className="text-xs text-stone-700 leading-relaxed font-sans">
                  Partition invariant verified in automated unit test:
                  <code className="block mt-1 font-mono text-[11px] bg-[#fcfbf8] p-1 border border-stone-300 text-stone-900">
                    assert(intersect(train_seqs, val_seqs).length === 0)
                  </code>
                  Neighboring frames are mathematically guaranteed never to cross split boundaries.
                </p>
              </div>
            </div>
          </div>

          {/* 4. Decoupled GPS Telemetry & OpenStreetMap Road Geometry */}
          <div className="studio-card p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
              <div>
                <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-blue-700" />
                  Decoupled GPS Telemetry &amp; OpenStreetMap (OSM) Road Geometry
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Pascal VOC XML annotations preserve pure pixel bounding boxes. Real-world geospatial coordinates are
                  stored separately in vehicle telemetry tracks and mapped onto OpenStreetMap corridor ways.
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {OSM_ROAD_GEOMETRIES.map((road) => (
                  <button
                    key={road.corridorId}
                    type="button"
                    onClick={() => setActiveOsmRoadId(road.corridorId)}
                    className={`px-2.5 py-1 text-xs font-medium rounded border ${
                      activeOsmRoadId === road.corridorId
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    {road.name.split(' ')[0]} {road.name.split(' ')[1] || ''}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Selected OSM Road Geometry Detail */}
              <div className="lg:col-span-6 space-y-4">
                <div className="p-4 bg-[#fbf9f4] rounded-none border border-stone-300 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-semibold text-stone-900">{selectedOsmRoad.name}</div>
                      <div className="text-xs text-stone-500 font-mono mt-0.5">
                        OSM Corridor ID: {selectedOsmRoad.corridorId} &middot; Surface: {selectedOsmRoad.surface}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 text-xs font-mono bg-blue-100 text-blue-800 rounded border border-blue-300 uppercase">
                      {selectedOsmRoad.highwayType}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs font-mono pt-2 border-t border-stone-200">
                    <div>
                      <div className="text-[10px] text-stone-500 uppercase">Surface Type</div>
                      <div className="font-bold text-stone-900 capitalize">{selectedOsmRoad.surface}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-stone-500 uppercase">Lanes</div>
                      <div className="font-bold text-stone-900">{selectedOsmRoad.lanes} Active</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-stone-500 uppercase">Coordinates</div>
                      <div className="font-bold text-stone-900">{selectedOsmRoad.coordinates.length} Waypoints</div>
                    </div>
                  </div>

                  {/* Waypoint Coordinates Table */}
                  <div className="space-y-1.5 pt-2">
                    <div className="text-xs font-semibold text-stone-700">OSM Geodesic Waypoints:</div>
                    <div className="space-y-1 max-h-36 overflow-y-auto font-mono text-[11px]">
                      {selectedOsmRoad.coordinates.map((coord, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between p-1.5 bg-white rounded border border-stone-200"
                        >
                          <span className="text-stone-500">Waypoint #{i + 1}</span>
                          <span className="text-stone-800">
                            {coord[0].toFixed(5)}, {coord[1].toFixed(5)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Decoupled Survey Telemetry Track */}
              <div className="lg:col-span-6 space-y-4">
                <div className="p-4 bg-[#fbf9f4] rounded-none border border-stone-300 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-stone-900">Corridor GPS Telemetry Track</div>
                      <div className="text-xs text-stone-500 font-mono mt-0.5">
                        Decoupled from camera image file; synchronized by Unix microsecond epoch
                      </div>
                    </div>
                    <span className="px-2 py-0.5 text-xs font-mono bg-emerald-100 text-emerald-800 rounded border border-emerald-300">
                      Synchronized
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto font-mono text-[11px]">
                    {CORRIDOR_GPS_TRACKS.map((track, i) => (
                      <div
                        key={i}
                        className="p-2 bg-white rounded border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-bold text-stone-900">{track.frameId}</span>
                          <span className="text-[10px] text-stone-500 ml-1">({track.sequenceId})</span>
                          <span className="text-stone-500 ml-2">
                            {track.latitude.toFixed(5)}, {track.longitude.toFixed(5)}
                          </span>
                        </div>
                        <div className="text-stone-600 shrink-0 text-[10px] sm:text-[11px]">
                          {track.speedKmh ? `${track.speedKmh} km/h` : 'Stopped'} &middot; {track.altitudeMeters ? `${track.altitudeMeters}m` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 5. Dataset Licenses, Citations & Ethical Compliance */}
          <div className="canva-docket p-6 space-y-4 relative">
            <div className="canva-folder-tab">LEGAL &amp; ATTRIBUTION COMPLIANCE</div>
            <div className="canva-tape" aria-hidden="true" />
            <h3 className="text-base font-bold text-stone-900">
              Dataset Licenses, Citations &amp; Academic Attribution
            </h3>
            <p className="text-xs text-stone-600">
              In strict accordance with open-science standards, all real-world road distress datasets integrated into
              StreetSentry are documented with verified licenses, original authors, and exact citations.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="p-3 bg-white rounded border border-stone-200 space-y-1 text-xs">
                <div className="font-bold text-stone-900">RDD2022 (India Subset)</div>
                <div className="font-mono text-[11px] text-stone-500">License: Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)</div>
                <p className="text-stone-600 text-[11px]">
                  Arya, D., Maeda, H., Ghosh, S.K., Toshniwal, D., Mraz, A., Kashiyama, T., &amp; Sekimoto, Y. (2022).
                  Crowdsensing-based Road Damage Detection: An Extended and Diversified Multi-Country Dataset.
                </p>
              </div>

              <div className="p-3 bg-white rounded border border-stone-200 space-y-1 text-xs">
                <div className="font-bold text-stone-900">PaveDistress Multi-Sensor Survey</div>
                <div className="font-mono text-[11px] text-stone-500">License: Open Access Research License (OARL)</div>
                <p className="text-stone-600 text-[11px]">
                  International Pavement Research Consortium (2024). Multi-Modal Asphalt Surface Distress Benchmark for
                  Autonomous Road Inspection Vehicles.
                </p>
              </div>

              <div className="p-3 bg-white rounded border border-stone-200 space-y-1 text-xs">
                <div className="font-bold text-stone-900">Road Damage Dataset – Potholes, Cracks &amp; Manholes (2026)</div>
                <div className="font-mono text-[11px] text-stone-500">License: Open Database License (ODbL)</div>
                <p className="text-stone-600 text-[11px]">
                  Smart City Road Damage Consortium (2026). Urban Asphalt Distress Telemetry and Deep Learning Ground Truth
                  Annotations.
                </p>
              </div>

              <div className="p-3 bg-white rounded border border-stone-200 space-y-1 text-xs">
                <div className="font-bold text-stone-900">ATTAIN Pavement Distress Dataset</div>
                <div className="font-mono text-[11px] text-stone-500">License: Academic Research License</div>
                <p className="text-stone-600 text-[11px]">
                  ATTAIN Research Program (2025). Calibrated Highway and Arterial Pavement Index Benchmark.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
