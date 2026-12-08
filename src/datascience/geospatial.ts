import {
  ClusterSummary,
  DamageClass,
  DBSCANPointResult,
  DBSCANResult,
  IncidentRecord,
} from '../types/streetsentry';

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Local tangent-plane metric projection (equirectangular around reference centroid).
 * Ensures DBSCAN epsilon distances are computed in true physical meters rather than raw degrees.
 */
export function projectToLocalMeters(
  lat: number,
  lng: number,
  refLat: number,
  refLng: number
): { xMeters: number; yMeters: number } {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const xMeters = EARTH_RADIUS_M * toRad(lng - refLng) * Math.cos(toRad(refLat));
  const yMeters = EARTH_RADIUS_M * toRad(lat - refLat);
  return { xMeters, yMeters };
}

function euclideanMeters(a: { xMeters: number; yMeters: number }, b: { xMeters: number; yMeters: number }): number {
  return Math.hypot(a.xMeters - b.xMeters, a.yMeters - b.yMeters);
}

/**
 * Module B: Projected-Coordinate DBSCAN Spatial Clustering
 * Identifies geographically concentrated road-damage hotspots, distinguishes core/border/noise points,
 * and computes cluster density (incidents/km^2) and silhouette quality metric.
 */
export function runDBSCAN(
  incidents: IncidentRecord[],
  epsMeters: number,
  minPts: number
): DBSCANResult {
  if (incidents.length === 0) {
    return {
      epsMeters,
      minPts,
      clusterCount: 0,
      noiseCount: 0,
      coreCount: 0,
      borderCount: 0,
      silhouetteScore: 0,
      points: {},
      clusters: [],
    };
  }

  const refLat = incidents.reduce((sum, i) => sum + i.latitude, 0) / incidents.length;
  const refLng = incidents.reduce((sum, i) => sum + i.longitude, 0) / incidents.length;

  const projected = incidents.map((inc) => ({
    inc,
    ...projectToLocalMeters(inc.latitude, inc.longitude, refLat, refLng),
  }));

  const n = projected.length;
  const neighborMatrix: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (euclideanMeters(projected[i], projected[j]) <= epsMeters) {
        neighborMatrix[i].push(j);
      }
    }
  }

  const labels = new Array<number>(n).fill(0); // 0 = unvisited, -1 = noise, >0 = clusterId
  const roles = new Array<'core' | 'border' | 'noise'>(n).fill('noise');
  let clusterId = 0;

  for (let i = 0; i < n; i++) {
    if (labels[i] !== 0) continue;
    const neighbors = neighborMatrix[i];
    if (neighbors.length < minPts) {
      labels[i] = -1;
      roles[i] = 'noise';
      continue;
    }

    clusterId++;
    labels[i] = clusterId;
    roles[i] = 'core';

    const queue = [...neighbors.filter((idx) => idx !== i)];
    const queued = new Set<number>(queue);

    while (queue.length > 0) {
      const q = queue.shift()!;
      if (labels[q] === -1) {
        labels[q] = clusterId;
        roles[q] = neighborMatrix[q].length >= minPts ? 'core' : 'border';
      }
      if (labels[q] !== 0) continue;

      labels[q] = clusterId;
      const qNeighbors = neighborMatrix[q];
      if (qNeighbors.length >= minPts) {
        roles[q] = 'core';
        for (const nxt of qNeighbors) {
          if (!queued.has(nxt) && labels[nxt] <= 0) {
            queued.add(nxt);
            queue.push(nxt);
          }
        }
      } else {
        roles[q] = 'border';
      }
    }
  }

  const points: Record<string, DBSCANPointResult> = {};
  let noiseCount = 0;
  let coreCount = 0;
  let borderCount = 0;

  for (let i = 0; i < n; i++) {
    const id = projected[i].inc.id;
    if (labels[i] === -1) noiseCount++;
    else if (roles[i] === 'core') coreCount++;
    else borderCount++;

    points[id] = {
      incidentId: id,
      xMeters: Number(projected[i].xMeters.toFixed(1)),
      yMeters: Number(projected[i].yMeters.toFixed(1)),
      clusterId: labels[i],
      pointRole: roles[i],
      neighborCount: neighborMatrix[i].length,
    };
  }

  // Build cluster summaries
  const clusterGroups: Record<number, number[]> = {};
  for (let i = 0; i < n; i++) {
    if (labels[i] > 0) {
      if (!clusterGroups[labels[i]]) clusterGroups[labels[i]] = [];
      clusterGroups[labels[i]].push(i);
    }
  }

  const clusters: ClusterSummary[] = Object.entries(clusterGroups)
    .map(([cidStr, indices]) => {
      const cid = Number(cidStr);
      const members = indices.map((idx) => projected[idx]);
      const centroidLat = members.reduce((s, m) => s + m.inc.latitude, 0) / members.length;
      const centroidLng = members.reduce((s, m) => s + m.inc.longitude, 0) / members.length;
      const meanSeverity = members.reduce((s, m) => s + m.inc.severity, 0) / members.length;
      const meanPriority = members.reduce((s, m) => s + m.inc.priorityScore, 0) / members.length;

      const distances = members.map((m) => haversineMeters(centroidLat, centroidLng, m.inc.latitude, m.inc.longitude));
      const radiusMeters = Math.max(25, Math.max(...distances));
      const areaSqKm = Math.max(0.002, (Math.PI * radiusMeters * radiusMeters) / 1_000_000);
      const densityPerSqKm = members.length / areaSqKm;

      const classCounts: Record<string, number> = {};
      const wardCounts: Record<string, number> = {};
      for (const m of members) {
        classCounts[m.inc.damageClass] = (classCounts[m.inc.damageClass] ?? 0) + 1;
        wardCounts[m.inc.ward] = (wardCounts[m.inc.ward] ?? 0) + 1;
      }
      const dominantDamageClass = (Object.entries(classCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ??
        'D40') as DamageClass;
      const wardSummary = Object.entries(wardCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([w]) => w)
        .slice(0, 2)
        .join(', ');

      return {
        clusterId: cid,
        centroidLat: Number(centroidLat.toFixed(6)),
        centroidLng: Number(centroidLng.toFixed(6)),
        incidentCount: members.length,
        meanSeverity: Number(meanSeverity.toFixed(2)),
        meanPriority: Number(meanPriority.toFixed(1)),
        dominantDamageClass,
        radiusMeters: Number(radiusMeters.toFixed(1)),
        areaSqKm: Number(areaSqKm.toFixed(4)),
        densityPerSqKm: Number(densityPerSqKm.toFixed(1)),
        wardSummary,
        incidentIds: members.map((m) => m.inc.id),
      };
    })
    .sort((a, b) => b.incidentCount - a.incidentCount || b.meanPriority - a.meanPriority);

  // Silhouette score over clustered points (if >= 2 clusters)
  let silhouetteScore = 0;
  const clusterIds = Object.keys(clusterGroups).map(Number);
  if (clusterIds.length >= 2) {
    const scores: number[] = [];
    for (let i = 0; i < n; i++) {
      const ci = labels[i];
      if (ci <= 0) continue;
      const ownIndices = clusterGroups[ci].filter((idx) => idx !== i);
      const a =
        ownIndices.length === 0
          ? 0
          : ownIndices.reduce((s, idx) => s + euclideanMeters(projected[i], projected[idx]), 0) / ownIndices.length;

      let b = Infinity;
      for (const otherCid of clusterIds) {
        if (otherCid === ci) continue;
        const otherIndices = clusterGroups[otherCid];
        const meanDist =
          otherIndices.reduce((s, idx) => s + euclideanMeters(projected[i], projected[idx]), 0) / otherIndices.length;
        if (meanDist < b) b = meanDist;
      }
      if (Number.isFinite(b) && Math.max(a, b) > 0) {
        scores.push((b - a) / Math.max(a, b));
      }
    }
    silhouetteScore = scores.length > 0 ? Number((scores.reduce((x, y) => x + y, 0) / scores.length).toFixed(3)) : 0;
  }

  return {
    epsMeters,
    minPts,
    clusterCount: clusters.length,
    noiseCount,
    coreCount,
    borderCount,
    silhouetteScore,
    points,
    clusters,
  };
}

export function runEpsilonSweep(
  incidents: IncidentRecord[],
  minPts: number
): Array<{ epsMeters: number; clusters: number; noiseRatio: number; silhouette: number }> {
  const epsilons = [75, 125, 175, 220, 300, 420, 600];
  return epsilons.map((eps) => {
    const res = runDBSCAN(incidents, eps, minPts);
    return {
      epsMeters: eps,
      clusters: res.clusterCount,
      noiseRatio: incidents.length > 0 ? Number((res.noiseCount / incidents.length).toFixed(3)) : 0,
      silhouette: res.silhouetteScore,
    };
  });
}
