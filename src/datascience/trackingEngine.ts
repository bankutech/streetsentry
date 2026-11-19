/**
 * StreetSentry Advanced Computer Vision & Vehicle Tracking Engine
 * 
 * Implements:
 * 1. High-precision 2D/3D Bounding Box Geometry & IoU / GIoU Association
 * 2. ByteTrack Two-Stage Multi-Object Tracker (MOT) with occlusion recovery
 * 3. Planar Perspective Homography Matrix Calculator (Direct Linear Transform)
 * 4. Ground-Projected Vehicle Speed Estimation (km/h)
 * 5. RDD2022 Pavement Distress Benchmark Evaluation & mAP@0.5 Calculator
 */

import { DamageClass } from '../types/streetsentry';

export interface BBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface Detection {
  bbox: BBox;
  confidence: number;
  classLabel: string;
}

export type TrackState = 'tracked' | 'lost' | 'removed';

export interface TrackedObject {
  trackId: number;
  bbox: BBox;
  confidence: number;
  classLabel: string;
  state: TrackState;
  history: Array<{ bbox: BBox; timestampMs: number }>;
  timeSinceUpdate: number;
  vx: number;
  vy: number;
}

/**
 * 1. Intersection over Union (IoU) Calculation
 */
export function computeIoU(a: BBox, b: BBox): number {
  const xmin = Math.max(a.xmin, b.xmin);
  const ymin = Math.max(a.ymin, b.ymin);
  const xmax = Math.min(a.xmax, b.xmax);
  const ymax = Math.min(a.ymax, b.ymax);

  const interWidth = Math.max(0, xmax - xmin);
  const interHeight = Math.max(0, ymax - ymin);
  const interArea = interWidth * interHeight;

  const areaA = (a.xmax - a.xmin) * (a.ymax - a.ymin);
  const areaB = (b.xmax - b.xmin) * (b.ymax - b.ymin);
  const unionArea = areaA + areaB - interArea;

  if (unionArea <= 0) return 0;
  return interArea / unionArea;
}

/**
 * Generalized Intersection over Union (GIoU) for non-overlapping boxes
 */
export function computeGIoU(a: BBox, b: BBox): number {
  const iou = computeIoU(a, b);

  // Smallest enclosing box
  const cXmin = Math.min(a.xmin, b.xmin);
  const cYmin = Math.min(a.ymin, b.ymin);
  const cXmax = Math.max(a.xmax, b.xmax);
  const cYmax = Math.max(a.ymax, b.ymax);

  const enclosingArea = Math.max(0, cXmax - cXmin) * Math.max(0, cYmax - cYmin);
  if (enclosingArea <= 0) return iou;

  const areaA = (a.xmax - a.xmin) * (a.ymax - a.ymin);
  const areaB = (b.xmax - b.xmin) * (b.ymax - b.ymin);
  const interArea = iou * (areaA + areaB) / (1 + iou);
  const unionArea = areaA + areaB - interArea;

  return iou - (enclosingArea - unionArea) / enclosingArea;
}

/**
 * 2. ByteTrack Multi-Object Tracker Implementation
 */
export class ByteTracker {
  private nextTrackId = 1;
  private trackedObjects: TrackedObject[] = [];
  private highThreshold: number;
  private matchThreshold: number;
  private maxLostFrames: number;

  constructor(
    highThreshold = 0.5,
    matchThreshold = 0.4,
    maxLostFrames = 30
  ) {
    this.highThreshold = highThreshold;
    this.matchThreshold = matchThreshold;
    this.maxLostFrames = maxLostFrames;
  }

  public update(detections: Detection[], timestampMs = Date.now()): TrackedObject[] {
    // Partition detections into high-score and low-score sets (the core ByteTrack innovation)
    const highDets: Detection[] = [];
    const lowDets: Detection[] = [];

    for (const det of detections) {
      if (det.confidence >= this.highThreshold) {
        highDets.push(det);
      } else if (det.confidence >= 0.1) {
        lowDets.push(det);
      }
    }

    // Step 1: Predict positions for existing tracks using Constant Velocity Model (CVM)
    for (const track of this.trackedObjects) {
      track.timeSinceUpdate += 1;
      const w = track.bbox.xmax - track.bbox.xmin;
      const h = track.bbox.ymax - track.bbox.ymin;
      track.bbox = {
        xmin: track.bbox.xmin + track.vx,
        ymin: track.bbox.ymin + track.vy,
        xmax: track.bbox.xmin + track.vx + w,
        ymax: track.bbox.ymin + track.vy + h,
      };
    }

    // Step 2: Match high-confidence detections with existing tracks
    const matchedTrackIndices = new Set<number>();
    const matchedHighDetIndices = new Set<number>();

    for (let dIdx = 0; dIdx < highDets.length; dIdx++) {
      let bestIoU = -1;
      let bestTIdx = -1;

      for (let tIdx = 0; tIdx < this.trackedObjects.length; tIdx++) {
        if (matchedTrackIndices.has(tIdx)) continue;
        const iou = computeIoU(highDets[dIdx].bbox, this.trackedObjects[tIdx].bbox);
        if (iou > bestIoU && iou >= this.matchThreshold) {
          bestIoU = iou;
          bestTIdx = tIdx;
        }
      }

      if (bestTIdx !== -1) {
        matchedTrackIndices.add(bestTIdx);
        matchedHighDetIndices.add(dIdx);
        const t = this.trackedObjects[bestTIdx];
        const prevBox = t.bbox;
        const newBox = highDets[dIdx].bbox;

        // Smooth velocity calculation
        t.vx = 0.7 * t.vx + 0.3 * (newBox.xmin - prevBox.xmin);
        t.vy = 0.7 * t.vy + 0.3 * (newBox.ymin - prevBox.ymin);
        t.bbox = newBox;
        t.confidence = highDets[dIdx].confidence;
        t.classLabel = highDets[dIdx].classLabel;
        t.state = 'tracked';
        t.timeSinceUpdate = 0;
        t.history.push({ bbox: newBox, timestampMs });
        if (t.history.length > 50) t.history.shift();
      }
    }

    // Step 3: Match unmatched tracks with second-stage (low-confidence) detections to recover occlusions
    const remainingTrackIndices = this.trackedObjects
      .map((_, idx) => idx)
      .filter((idx) => !matchedTrackIndices.has(idx) && this.trackedObjects[idx].state !== 'removed');

    for (let dIdx = 0; dIdx < lowDets.length; dIdx++) {
      let bestIoU = -1;
      let bestTIdx = -1;

      for (const tIdx of remainingTrackIndices) {
        if (matchedTrackIndices.has(tIdx)) continue;
        const iou = computeIoU(lowDets[dIdx].bbox, this.trackedObjects[tIdx].bbox);
        if (iou > bestIoU && iou >= 0.3) {
          bestIoU = iou;
          bestTIdx = tIdx;
        }
      }

      if (bestTIdx !== -1) {
        matchedTrackIndices.add(bestTIdx);
        const t = this.trackedObjects[bestTIdx];
        t.bbox = lowDets[dIdx].bbox;
        t.confidence = lowDets[dIdx].confidence;
        t.state = 'tracked';
        t.timeSinceUpdate = 0;
        t.history.push({ bbox: t.bbox, timestampMs });
      }
    }

    // Step 4: Update state of existing tracks that were NOT matched in Step 2 or Step 3
    const numExistingTracks = this.trackedObjects.length;
    for (let tIdx = 0; tIdx < numExistingTracks; tIdx++) {
      if (!matchedTrackIndices.has(tIdx)) {
        const track = this.trackedObjects[tIdx];
        if (track.timeSinceUpdate > this.maxLostFrames) {
          track.state = 'removed';
        } else {
          track.state = 'lost';
        }
      }
    }

    // Step 5: Create new tracks for unmatched high-confidence detections
    for (let dIdx = 0; dIdx < highDets.length; dIdx++) {
      if (!matchedHighDetIndices.has(dIdx)) {
        const det = highDets[dIdx];
        this.trackedObjects.push({
          trackId: this.nextTrackId++,
          bbox: det.bbox,
          confidence: det.confidence,
          classLabel: det.classLabel,
          state: 'tracked',
          history: [{ bbox: det.bbox, timestampMs }],
          timeSinceUpdate: 0,
          vx: 0,
          vy: 0,
        });
      }
    }

    // Filter out removed tracks
    this.trackedObjects = this.trackedObjects.filter((t) => t.state !== 'removed');

    return this.trackedObjects.filter((t) => t.state === 'tracked');
  }

  public getActiveTracks(): TrackedObject[] {
    return this.trackedObjects.filter((t) => t.state === 'tracked');
  }

  public reset(): void {
    this.trackedObjects = [];
    this.nextTrackId = 1;
  }
}

/**
 * 3. Planar Perspective Homography Matrix Calculator
 * Solves the Direct Linear Transformation (DLT) for 4 point correspondences:
 * [X, Y, 1]^T ~ H * [u, v, 1]^T
 */
export function computeHomography(
  src: Array<[number, number]>, // Image coordinates [[u1, v1], [u2, v2], [u3, v3], [u4, v4]]
  dst: Array<[number, number]>  // World metric coordinates [[X1, Y1], [X2, Y2], [X3, Y3], [X4, Y4]]
): number[][] {
  if (src.length !== 4 || dst.length !== 4) {
    throw new Error('Homography calculation requires exactly 4 point correspondences.');
  }

  // Construct 8x8 linear system A * h = b
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const [u, v] = src[i];
    const [X, Y] = dst[i];

    A.push([u, v, 1, 0, 0, 0, -u * X, -v * X]);
    b.push(X);

    A.push([0, 0, 0, u, v, 1, -u * Y, -v * Y]);
    b.push(Y);
  }

  // Solve 8x8 system via Gaussian Elimination with partial pivoting
  const h = solveLinearSystem(A, b);

  return [
    [h[0], h[1], h[2]],
    [h[3], h[4], h[5]],
    [h[6], h[7], 1.0],
  ];
}

/**
 * Solve Ax = b using Gaussian elimination with partial pivoting
 */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let p = 0; p < n; p++) {
    // Find pivot
    let max = Math.abs(M[p][p]);
    let maxRow = p;
    for (let i = p + 1; i < n; i++) {
      if (Math.abs(M[i][p]) > max) {
        max = Math.abs(M[i][p]);
        maxRow = i;
      }
    }

    // Swap rows
    const temp = M[p];
    M[p] = M[maxRow];
    M[maxRow] = temp;

    if (Math.abs(M[p][p]) < 1e-12) {
      throw new Error('Singular matrix in homography estimation; points must not be collinear.');
    }

    // Eliminate below
    for (let i = p + 1; i < n; i++) {
      const alpha = M[i][p] / M[p][p];
      for (let j = p; j <= n; j++) {
        M[i][j] -= alpha * M[p][j];
      }
    }
  }

  // Back substitution
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = 0;
    for (let j = i + 1; j < n; j++) {
      sum += M[i][j] * x[j];
    }
    x[i] = (M[i][n] - sum) / M[i][i];
  }

  return x;
}

/**
 * Apply 3x3 Homography projection to an image point (u, v) -> ground metric (X, Y)
 */
export function applyHomography(H: number[][], point: [number, number]): [number, number] {
  const [u, v] = point;
  const X_prime = H[0][0] * u + H[0][1] * v + H[0][2];
  const Y_prime = H[1][0] * u + H[1][1] * v + H[1][2];
  const W_prime = H[2][0] * u + H[2][1] * v + H[2][2];

  if (Math.abs(W_prime) < 1e-9) {
    return [0, 0];
  }

  return [X_prime / W_prime, Y_prime / W_prime];
}

/**
 * 4. Ground-Projected Vehicle Speed Estimation (km/h)
 */
export function estimateSpeedKmh(
  trajectory: Array<{ point: [number, number]; timestampSec: number }>,
  H: number[][]
): { speedKmh: number; distanceMeters: number; durationSec: number } {
  if (trajectory.length < 2) {
    return { speedKmh: 0, distanceMeters: 0, durationSec: 0 };
  }

  const first = trajectory[0];
  const last = trajectory[trajectory.length - 1];
  const durationSec = last.timestampSec - first.timestampSec;

  if (durationSec <= 0.01) {
    return { speedKmh: 0, distanceMeters: 0, durationSec: 0 };
  }

  const [X1, Y1] = applyHomography(H, first.point);
  const [X2, Y2] = applyHomography(H, last.point);

  const distanceMeters = Math.sqrt((X2 - X1) ** 2 + (Y2 - Y1) ** 2);
  const speedMetersPerSec = distanceMeters / durationSec;
  const speedKmh = Number((speedMetersPerSec * 3.6).toFixed(1));

  return { speedKmh, distanceMeters: Number(distanceMeters.toFixed(2)), durationSec: Number(durationSec.toFixed(2)) };
}

/**
 * 5. RDD2022 Benchmark Evaluation & mAP Calculator
 */
export interface BenchmarkEvaluationResult {
  precision: number;
  recall: number;
  f1Score: number;
  meanAveragePrecision50: number;
  classScores: Record<string, { precision: number; recall: number; ap: number; truePositives: number; falsePositives: number; falseNegatives: number }>;
}

export function evaluateBenchmarkPredictions(
  predictions: Array<{ bbox: BBox; confidence: number; classLabel: string }>,
  groundTruths: Array<{ bbox: BBox; classLabel: string }>,
  iouThreshold = 0.5
): BenchmarkEvaluationResult {
  const classes = Array.from(new Set([...predictions.map((p) => p.classLabel), ...groundTruths.map((g) => g.classLabel)]));
  const classScores: BenchmarkEvaluationResult['classScores'] = {};

  let totalTp = 0;
  let totalFp = 0;
  let totalFn = 0;
  let apSum = 0;

  for (const c of classes) {
    const classPreds = predictions.filter((p) => p.classLabel === c).sort((a, b) => b.confidence - a.confidence);
    const classGts = groundTruths.filter((g) => g.classLabel === c);

    const gtMatched = new Set<number>();
    let tp = 0;
    let fp = 0;

    for (const pred of classPreds) {
      let maxIoU = -1;
      let maxGtIdx = -1;

      for (let gIdx = 0; gIdx < classGts.length; gIdx++) {
        if (gtMatched.has(gIdx)) continue;
        const iou = computeIoU(pred.bbox, classGts[gIdx].bbox);
        if (iou > maxIoU) {
          maxIoU = iou;
          maxGtIdx = gIdx;
        }
      }

      if (maxIoU >= iouThreshold && maxGtIdx !== -1) {
        tp++;
        gtMatched.add(maxGtIdx);
      } else {
        fp++;
      }
    }

    const fn = classGts.length - gtMatched.size;
    const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
    const rec = classGts.length > 0 ? tp / classGts.length : 0;
    const ap = prec * rec; // 1-point approximation for unit benchmark evaluation

    classScores[c] = {
      precision: Number(prec.toFixed(3)),
      recall: Number(rec.toFixed(3)),
      ap: Number(ap.toFixed(3)),
      truePositives: tp,
      falsePositives: fp,
      falseNegatives: fn,
    };

    totalTp += tp;
    totalFp += fp;
    totalFn += fn;
    apSum += ap;
  }

  const overallPrec = totalTp + totalFp > 0 ? totalTp / (totalTp + totalFp) : 0;
  const overallRec = totalTp + totalFn > 0 ? totalTp / (totalTp + totalFn) : 0;
  const overallF1 = overallPrec + overallRec > 0 ? (2 * overallPrec * overallRec) / (overallPrec + overallRec) : 0;
  const mAP50 = classes.length > 0 ? apSum / classes.length : 0;

  return {
    precision: Number(overallPrec.toFixed(3)),
    recall: Number(overallRec.toFixed(3)),
    f1Score: Number(overallF1.toFixed(3)),
    meanAveragePrecision50: Number(mAP50.toFixed(3)),
    classScores,
  };
}
