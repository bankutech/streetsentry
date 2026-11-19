import {
  DBSCANResult,
  IncidentRecord,
  PriorityBreakdown,
  PriorityConfig,
  ROAD_EXPOSURE_WEIGHTS,
} from '../types/streetsentry';

export function normalizePriorityWeights(config: PriorityConfig) {
  const sum =
    config.wSeverity + config.wRecurrence + config.wExposure + config.wConfidence + config.wAge || 1;
  return {
    wSeverity: config.wSeverity / sum,
    wRecurrence: config.wRecurrence / sum,
    wExposure: config.wExposure / sum,
    wConfidence: config.wConfidence / sum,
    wAge: config.wAge / sum,
  };
}

/**
 * Module C: Transparent Maintenance Prioritization Engine
 * P = 100 * (w1*S + w2*R + w3*E + w4*C + w5*T)
 * Produces an interpretable per-factor attribution breakdown for every incident.
 */
export function computePriorityBreakdowns(
  incidents: IncidentRecord[],
  dbscan: DBSCANResult,
  config: PriorityConfig,
  referenceDate = new Date()
): Record<string, PriorityBreakdown> {
  const w = normalizePriorityWeights(config);
  const clusterSizes: Record<number, number> = {};
  for (const c of dbscan.clusters) {
    clusterSizes[c.clusterId] = c.incidentCount;
  }

  const out: Record<string, PriorityBreakdown> = {};

  for (const inc of incidents) {
    const severityNorm = Math.min(1, Math.max(0, (inc.severity - 1) / 4));
    const pt = dbscan.points[inc.id];
    const clusterSize = pt && pt.clusterId > 0 ? clusterSizes[pt.clusterId] ?? 1 : 1;
    // Recurrence evidence combines DBSCAN cluster density & local neighborhood count
    const recurrenceNorm =
      pt && pt.clusterId > 0
        ? Math.min(1, 0.35 + (clusterSize - 1) * 0.18)
        : Math.min(0.25, Math.max(0, ((pt?.neighborCount ?? 1) - 1) * 0.12));

    const exposureNorm = ROAD_EXPOSURE_WEIGHTS[inc.roadClass] ?? 0.5;
    const confidenceBoost = inc.verificationStatus === 'verified' ? 0.1 : inc.verificationStatus === 'rejected' ? -0.4 : 0;
    const confidenceNorm = Math.min(1, Math.max(0, inc.confidence + confidenceBoost));

    const createdMs = new Date(inc.createdAt).getTime();
    const daysOpen =
      inc.resolutionStatus === 'resolved'
        ? 0
        : Math.max(0, Math.round((referenceDate.getTime() - createdMs) / (1000 * 60 * 60 * 24)));
    const ageNorm = inc.resolutionStatus === 'resolved' ? 0 : Math.min(1, daysOpen / 30);

    const cSev = w.wSeverity * severityNorm * 100;
    const cRec = w.wRecurrence * recurrenceNorm * 100;
    const cExp = w.wExposure * exposureNorm * 100;
    const cConf = w.wConfidence * confidenceNorm * 100;
    const cAge = w.wAge * ageNorm * 100;

    const totalScore =
      inc.verificationStatus === 'rejected' || inc.resolutionStatus === 'resolved'
        ? Number((0.15 * (cSev + cExp)).toFixed(1))
        : Number(Math.min(100, cSev + cRec + cExp + cConf + cAge).toFixed(1));

    const dominantDriver = [
      { label: 'structural severity', val: cSev },
      { label: 'hotspot recurrence', val: cRec },
      { label: 'corridor exposure', val: cExp },
      { label: 'unresolved age', val: cAge },
    ].sort((a, b) => b.val - a.val)[0].label;

    const explanation =
      inc.resolutionStatus === 'resolved'
        ? 'Incident resolved; retained at archival baseline priority.'
        : inc.verificationStatus === 'rejected'
          ? 'Marked rejected during operator audit; excluded from active dispatch.'
          : `Primary driver: ${dominantDriver} (${inc.roadClass} corridor, severity ${inc.severity}/5, ${
              pt && pt.clusterId > 0 ? `DBSCAN Cluster #${pt.clusterId} with ${clusterSize} incidents` : 'isolated spatial point'
            }, open ${daysOpen}d).`;

    out[inc.id] = {
      incidentId: inc.id,
      totalScore,
      factors: {
        severityNorm: Number(severityNorm.toFixed(3)),
        recurrenceNorm: Number(recurrenceNorm.toFixed(3)),
        exposureNorm: Number(exposureNorm.toFixed(3)),
        confidenceNorm: Number(confidenceNorm.toFixed(3)),
        ageNorm: Number(ageNorm.toFixed(3)),
      },
      weightedContributions: {
        severity: Number(cSev.toFixed(1)),
        recurrence: Number(cRec.toFixed(1)),
        exposure: Number(cExp.toFixed(1)),
        confidence: Number(cConf.toFixed(1)),
        age: Number(cAge.toFixed(1)),
      },
      daysOpen,
      clusterSize,
      explanation,
    };
  }

  return out;
}
