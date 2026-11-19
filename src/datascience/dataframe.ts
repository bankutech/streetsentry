import { NDArray } from './ndarray';
import { DamageClass, DAMAGE_CATALOG, IncidentRecord, RoadClass, ROAD_EXPOSURE_WEIGHTS } from '../types/streetsentry';

export type CellValue = string | number | boolean | null | undefined;
export type DataRow = Record<string, CellValue>;

export interface ColumnSummary {
  column: string;
  dtype: 'number' | 'string' | 'boolean';
  count: number;
  missingCount: number;
  mean?: number;
  std?: number;
  min?: number;
  q25?: number;
  median?: number;
  q75?: number;
  max?: number;
  uniqueCount: number;
}

export class Series {
  readonly name: string;
  readonly values: CellValue[];

  constructor(name: string, values: CellValue[]) {
    this.name = name;
    this.values = [...values];
  }

  get length(): number {
    return this.values.length;
  }

  toNDArray(): NDArray {
    return NDArray.from(this.values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)));
  }

  isnaCount(): number {
    return this.values.filter((v) => v === null || v === undefined || v === '' || Number.isNaN(v as number)).length;
  }

  unique(): CellValue[] {
    return Array.from(new Set(this.values.filter((v) => v !== null && v !== undefined && v !== '')));
  }
}

export class DataFrame {
  readonly columns: string[];
  readonly rows: DataRow[];

  constructor(rows: DataRow[], columns?: string[]) {
    this.rows = rows.map((r) => ({ ...r }));
    if (columns) {
      this.columns = [...columns];
    } else if (rows.length > 0) {
      const colSet = new Set<string>();
      for (const r of rows) {
        Object.keys(r).forEach((k) => colSet.add(k));
      }
      this.columns = Array.from(colSet);
    } else {
      this.columns = [];
    }
  }

  static fromCSV(csvText: string): DataFrame {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length === 0) return new DataFrame([]);

    const parseLine = (line: string): string[] => {
      const out: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === ',' && !inQuotes) {
          out.push(current.trim());
          current = '';
        } else {
          current += ch;
        }
      }
      out.push(current.trim());
      return out;
    };

    const headers = parseLine(lines[0]);
    const rows: DataRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = parseLine(lines[i]);
      const row: DataRow = {};
      headers.forEach((h, idx) => {
        const raw = cells[idx] ?? '';
        if (raw === '' || raw.toLowerCase() === 'nan' || raw.toLowerCase() === 'null') {
          row[h] = null;
        } else if (raw === 'true' || raw === 'false') {
          row[h] = raw === 'true';
        } else if (!Number.isNaN(Number(raw)) && raw !== '') {
          row[h] = Number(raw);
        } else {
          row[h] = raw;
        }
      });
      rows.push(row);
    }
    return new DataFrame(rows, headers);
  }

  get shape(): [number, number] {
    return [this.rows.length, this.columns.length];
  }

  head(n = 5): DataRow[] {
    return this.rows.slice(0, n);
  }

  series(column: string): Series {
    return new Series(
      column,
      this.rows.map((r) => r[column])
    );
  }

  iloc(indices: number[]): DataFrame {
    return new DataFrame(
      indices.map((i) => this.rows[i]).filter(Boolean),
      this.columns
    );
  }

  filter(predicate: (row: DataRow, idx: number) => boolean): DataFrame {
    return new DataFrame(this.rows.filter(predicate), this.columns);
  }

  sortValues(column: string, ascending = true): DataFrame {
    const sorted = [...this.rows].sort((a, b) => {
      const va = a[column];
      const vb = b[column];
      if (typeof va === 'number' && typeof vb === 'number') {
        return ascending ? va - vb : vb - va;
      }
      return ascending
        ? String(va ?? '').localeCompare(String(vb ?? ''))
        : String(vb ?? '').localeCompare(String(va ?? ''));
    });
    return new DataFrame(sorted, this.columns);
  }

  withColumn(name: string, fn: (row: DataRow, idx: number) => CellValue): DataFrame {
    const cols = this.columns.includes(name) ? this.columns : [...this.columns, name];
    return new DataFrame(
      this.rows.map((r, i) => ({ ...r, [name]: fn(r, i) })),
      cols
    );
  }

  dropColumn(name: string): DataFrame {
    const cols = this.columns.filter((c) => c !== name);
    return new DataFrame(
      this.rows.map((r) => {
        const copy = { ...r };
        delete copy[name];
        return copy;
      }),
      cols
    );
  }

  static concat(frames: DataFrame[]): DataFrame {
    const allRows = frames.flatMap((f) => f.rows);
    return new DataFrame(allRows);
  }

  merge(other: DataFrame, onKey: string): DataFrame {
    const lookup: Record<string, DataRow> = {};
    for (const r of other.rows) {
      const key = String(r[onKey] ?? '');
      if (key) lookup[key] = r;
    }
    const mergedRows = this.rows.map((r) => {
      const key = String(r[onKey] ?? '');
      return lookup[key] ? { ...r, ...lookup[key] } : { ...r };
    });
    return new DataFrame(mergedRows);
  }

  groupBy(groupCol: string, valueCol: string): Array<{
    group: string;
    count: number;
    sum: number;
    mean: number;
    std: number;
    min: number;
    max: number;
  }> {
    const buckets: Record<string, number[]> = {};
    for (const r of this.rows) {
      const key = String(r[groupCol] ?? 'Unknown');
      const val = r[valueCol];
      if (!buckets[key]) buckets[key] = [];
      if (typeof val === 'number' && Number.isFinite(val)) {
        buckets[key].push(val);
      }
    }
    return Object.entries(buckets).map(([group, vals]) => {
      const arr = NDArray.from(vals);
      return {
        group,
        count: vals.length,
        sum: arr.sum(),
        mean: arr.mean(),
        std: arr.std(),
        min: arr.min(),
        max: arr.max(),
      };
    });
  }

  pivotTable(indexCol: string, columnCol: string): {
    rowKeys: string[];
    colKeys: string[];
    matrix: Record<string, Record<string, number>>;
  } {
    const rowSet = new Set<string>();
    const colSet = new Set<string>();
    const matrix: Record<string, Record<string, number>> = {};
    for (const r of this.rows) {
      const rk = String(r[indexCol] ?? 'Unknown');
      const ck = String(r[columnCol] ?? 'Unknown');
      rowSet.add(rk);
      colSet.add(ck);
      if (!matrix[rk]) matrix[rk] = {};
      matrix[rk][ck] = (matrix[rk][ck] ?? 0) + 1;
    }
    return {
      rowKeys: Array.from(rowSet).sort(),
      colKeys: Array.from(colSet).sort(),
      matrix,
    };
  }

  describe(): ColumnSummary[] {
    return this.columns.map((col) => {
      const s = this.series(col);
      const nonMissing = s.values.filter((v) => v !== null && v !== undefined && v !== '' && !Number.isNaN(v as number));
      const numericVals = nonMissing.filter((v): v is number => typeof v === 'number');
      const isNum = numericVals.length > 0 && numericVals.length >= nonMissing.length * 0.5;
      if (isNum) {
        const arr = NDArray.from(numericVals);
        return {
          column: col,
          dtype: 'number',
          count: numericVals.length,
          missingCount: s.isnaCount(),
          mean: Number(arr.mean().toFixed(4)),
          std: Number(arr.std().toFixed(4)),
          min: Number(arr.min().toFixed(4)),
          q25: Number(arr.percentile(25).toFixed(4)),
          median: Number(arr.median().toFixed(4)),
          q75: Number(arr.percentile(75).toFixed(4)),
          max: Number(arr.max().toFixed(4)),
          uniqueCount: s.unique().length,
        };
      }
      return {
        column: col,
        dtype: typeof nonMissing[0] === 'boolean' ? 'boolean' : 'string',
        count: nonMissing.length,
        missingCount: s.isnaCount(),
        uniqueCount: s.unique().length,
      };
    });
  }

  toCSV(): string {
    const header = this.columns.join(',');
    const lines = this.rows.map((r) =>
      this.columns
        .map((c) => {
          const v = r[c];
          if (v === null || v === undefined) return '';
          const s = String(v);
          return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(',')
    );
    return [header, ...lines].join('\n');
  }
}

export interface CleaningStepLog {
  step: string;
  action: string;
  affectedCount: number;
  detail: string;
}

export interface OutlierRecord {
  id: string;
  field: string;
  value: string;
  method: 'IQR' | 'Domain Bounds' | 'Z-Score';
  disposition: 'Dropped' | 'Clipped' | 'Imputed';
}

export interface WranglingPipelineResult {
  rawCount: number;
  processedCount: number;
  validatedCount: number;
  droppedDuplicates: number;
  droppedOutliers: number;
  imputedFieldsCount: number;
  normalizedStringsCount: number;
  logs: CleaningStepLog[];
  outliers: OutlierRecord[];
  rawSummary: ColumnSummary[];
  cleanSummary: ColumnSummary[];
  correlationMatrix: {
    features: string[];
    values: number[][];
  };
  pivotWardByDamage: {
    rowKeys: string[];
    colKeys: string[];
    matrix: Record<string, Record<string, number>>;
  };
  validatedIncidents: IncidentRecord[];
}

function approxDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeTitleCase(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

/**
 * Unit 2: Reproducible Raw -> Processed -> Validated Data Wrangling Pipeline
 * Preserves raw input immutably while emitting cleaning audit logs, outliers,
 * normalized features, pivot cross-tabulations, and correlation matrices.
 */
export function runDataWranglingPipeline(rawCsv: string): WranglingPipelineResult {
  const rawDf = DataFrame.fromCSV(rawCsv);
  const rawSummary = rawDf.describe();
  const logs: CleaningStepLog[] = [];
  const outliers: OutlierRecord[] = [];

  let imputedFieldsCount = 0;
  let normalizedStringsCount = 0;
  let droppedOutliers = 0;
  let droppedDuplicates = 0;

  // Stage 1: Missing-value detection, type coercion & string standardization
  const processedRows: DataRow[] = [];
  const validSeverities = rawDf.rows
    .map((r) => Number(r.severity))
    .filter((v) => Number.isFinite(v) && v >= 1 && v <= 5);
  const medianSeverity = validSeverities.length > 0 ? Math.round(NDArray.from(validSeverities).median()) : 3;

  const validConfidences = rawDf.rows
    .map((r) => Number(r.confidence))
    .filter((v) => Number.isFinite(v) && v >= 0 && v <= 1);
  const medianConfidence = validConfidences.length > 0 ? Number(NDArray.from(validConfidences).median().toFixed(3)) : 0.85;

  for (const raw of rawDf.rows) {
    const id = String(raw.id ?? '').trim();
    const lat = Number(raw.latitude);
    const lng = Number(raw.longitude);

    // Geographic Domain-Bound Outlier Check (Null Island / invalid bounds)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (Math.abs(lat) < 0.01 && Math.abs(lng) < 0.01) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      droppedOutliers++;
      outliers.push({
        id: id || 'UNKNOWN',
        field: 'latitude,longitude',
        value: `(${raw.latitude}, ${raw.longitude})`,
        method: 'Domain Bounds',
        disposition: 'Dropped',
      });
      continue;
    }

    let rawCode = String(raw.damageClass ?? 'D40').trim().toUpperCase() as DamageClass;
    if (!DAMAGE_CATALOG[rawCode]) rawCode = 'D40';

    let severity = Number(raw.severity);
    if (!Number.isFinite(severity) || severity < 1 || severity > 5) {
      outliers.push({
        id,
        field: 'severity',
        value: String(raw.severity),
        method: 'Domain Bounds',
        disposition: 'Imputed',
      });
      severity = medianSeverity;
      imputedFieldsCount++;
    }

    let confidence = Number(raw.confidence);
    if (raw.confidence === null || raw.confidence === undefined || !Number.isFinite(confidence)) {
      confidence = medianConfidence;
      imputedFieldsCount++;
    } else if (confidence < 0 || confidence > 1) {
      outliers.push({
        id,
        field: 'confidence',
        value: String(confidence),
        method: 'Domain Bounds',
        disposition: 'Clipped',
      });
      confidence = Math.min(1, Math.max(0, Number((confidence > 1 ? 0.92 : confidence).toFixed(3))));
    }

    let description = String(raw.description ?? '').trim();
    if (!description || description.length < 3) {
      description = `${DAMAGE_CATALOG[rawCode].label} observed during field survey (auto-imputed description).`;
      imputedFieldsCount++;
    }

    const rawWard = String(raw.ward ?? 'Central Ward');
    const normWard = normalizeTitleCase(rawWard);
    if (rawWard !== normWard) normalizedStringsCount++;

    const rawRoad = String(raw.roadName ?? 'Unnamed Corridor');
    const normRoad = normalizeTitleCase(rawRoad);
    if (rawRoad !== normRoad) normalizedStringsCount++;

    const roadClassCandidate = normalizeTitleCase(String(raw.roadClass ?? 'Collector')) as RoadClass;
    const roadClass: RoadClass = ROAD_EXPOSURE_WEIGHTS[roadClassCandidate] ? roadClassCandidate : 'Collector';

    processedRows.push({
      ...raw,
      id,
      damageClass: rawCode,
      damageLabel: DAMAGE_CATALOG[rawCode].label,
      severity,
      confidence,
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      ward: normWard,
      roadName: normRoad,
      roadClass,
      description,
    });
  }

  logs.push({
    step: '1. Missing Values & Imputation',
    action: 'Median/Domain Imputation',
    affectedCount: imputedFieldsCount,
    detail: `Imputed missing severity (median=${medianSeverity}), missing confidence (median=${medianConfidence}), and blank descriptions without mutating raw CSV.`,
  });
  logs.push({
    step: '2. String & Categorical Normalization',
    action: 'Whitespace & Title-Case Standardization',
    affectedCount: normalizedStringsCount,
    detail: `Standardized ward names, street names, and RDD2022 damage codes across ${processedRows.length} rows.`,
  });
  logs.push({
    step: '3. Domain-Bound Outlier & Anomaly Filtering',
    action: 'Coordinate & Range Validation',
    affectedCount: outliers.length,
    detail: `Flagged ${outliers.length} anomalous field values (dropped ${droppedOutliers} Null-Island/invalid GPS records; clipped/imputed out-of-range metrics).`,
  });

  // Stage 2: Exact ID & Spatial Near-Duplicate Removal (< 5m & identical damageClass)
  const seenIds = new Set<string>();
  const dedupedRows: DataRow[] = [];
  for (const row of processedRows) {
    const id = String(row.id);
    if (seenIds.has(id)) {
      droppedDuplicates++;
      continue;
    }
    const nearDup = dedupedRows.some(
      (existing) =>
        existing.damageClass === row.damageClass &&
        approxDistanceMeters(
          Number(existing.latitude),
          Number(existing.longitude),
          Number(row.latitude),
          Number(row.longitude)
        ) < 5
    );
    if (nearDup) {
      droppedDuplicates++;
      continue;
    }
    seenIds.add(id);
    dedupedRows.push(row);
  }

  logs.push({
    step: '4. Exact & Spatial Near-Duplicate Removal',
    action: 'ID + Haversine (<5m) Deduplication',
    affectedCount: droppedDuplicates,
    detail: `Removed ${droppedDuplicates} duplicate submissions sharing identical ID or <5m spatial proximity with matching damage class.`,
  });

  // Stage 3: IQR Outlier Detection diagnostic on confidence & feature normalization
  const confArr = NDArray.from(dedupedRows.map((r) => Number(r.confidence)));
  const q1 = confArr.percentile(25);
  const q3 = confArr.percentile(75);
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  const iqrFlagged = dedupedRows.filter((r) => Number(r.confidence) < lowerFence || Number(r.confidence) > upperFence);

  const cleanDfBase = new DataFrame(dedupedRows);
  const sevNorm = NDArray.from(dedupedRows.map((r) => Number(r.severity))).minmax().toArrayFlat();
  const confZ = confArr.zscore().toArrayFlat();

  const enrichedDf = cleanDfBase
    .withColumn('severityNorm', (_r, idx) => Number(sevNorm[idx].toFixed(4)))
    .withColumn('confidenceZ', (_r, idx) => Number(confZ[idx].toFixed(4)))
    .withColumn('exposureWeight', (r) => ROAD_EXPOSURE_WEIGHTS[r.roadClass as RoadClass] ?? 0.5);

  logs.push({
    step: '5. Feature Normalization & IQR Diagnostics',
    action: 'Min-Max & Z-Score Scaling',
    affectedCount: dedupedRows.length,
    detail: `Applied Min-Max [0,1] scaling to severity and Z-score standardization to confidence (IQR fence [${lowerFence.toFixed(3)}, ${upperFence.toFixed(3)}], ${iqrFlagged.length} low-confidence statistical tail observations retained with flag).`,
  });

  // Correlation matrix across 4 quantitative features
  const featCols = ['severity', 'confidence', 'severityNorm', 'exposureWeight'];
  const featVectors = featCols.map((c) => enrichedDf.series(c).toNDArray());
  const corrValues = featCols.map((_, i) =>
    featCols.map((__, j) => Number(NDArray.pearsonCorr(featVectors[i], featVectors[j]).toFixed(3)))
  );

  const validatedIncidents: IncidentRecord[] = enrichedDf.rows.map((r) => ({
    id: String(r.id),
    reporterUid: String(r.reporterUid ?? 'demo_survey_unit'),
    reporterName: String(r.reporterName ?? 'Municipal Survey Team'),
    dataSource: 'demonstration',
    damageClass: r.damageClass as DamageClass,
    damageLabel: String(r.damageLabel),
    severity: Number(r.severity),
    confidence: Number(r.confidence),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    ward: String(r.ward),
    roadName: String(r.roadName),
    roadClass: r.roadClass as RoadClass,
    description: String(r.description),
    imageUrl: String(r.imageUrl),
    imageHash: String(r.imageHash ?? 'demo-sha256'),
    predictionSource: String(r.predictionSource ?? 'Demonstration Survey Record'),
    verificationStatus: (String(r.verificationStatus ?? 'verified') as IncidentRecord['verificationStatus']),
    resolutionStatus: (String(r.resolutionStatus ?? 'open') as IncidentRecord['resolutionStatus']),
    priorityScore: Number(r.priorityScore ?? 50),
    isPublic: true,
    createdAt: String(r.createdAt ?? '2026-11-01T08:00:00.000Z'),
    updatedAt: String(r.updatedAt ?? '2026-11-01T08:00:00.000Z'),
  }));

  return {
    rawCount: rawDf.rows.length,
    processedCount: processedRows.length,
    validatedCount: validatedIncidents.length,
    droppedDuplicates,
    droppedOutliers,
    imputedFieldsCount,
    normalizedStringsCount,
    logs,
    outliers,
    rawSummary,
    cleanSummary: enrichedDf.describe(),
    correlationMatrix: {
      features: ['Severity', 'Confidence', 'Severity Norm', 'Road Exposure'],
      values: corrValues,
    },
    pivotWardByDamage: enrichedDf.pivotTable('ward', 'damageClass'),
    validatedIncidents,
  };
}
