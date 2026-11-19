import {
  DamageClass,
  DAMAGE_CATALOG,
  PriorityConfig,
  RoadClass,
  ROAD_EXPOSURE_WEIGHTS,
  VALIDATION_BOUNDS,
} from '../types/streetsentry';

export interface IncidentDraftInput {
  damageClass: DamageClass;
  severity: number;
  confidence: number;
  latitude: number;
  longitude: number;
  ward: string;
  roadName: string;
  roadClass: RoadClass;
  description: string;
  imageUrl: string;
}

export function sanitizeText(value: string, maxLen: number): string {
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

export function validateIncidentInput(input: IncidentDraftInput): string | null {
  if (!DAMAGE_CATALOG[input.damageClass]) {
    return 'Invalid RDD2022 damage classification code.';
  }
  if (!Number.isFinite(input.severity) || input.severity < 1 || input.severity > 5) {
    return 'Severity must be between 1 and 5.';
  }
  if (!Number.isFinite(input.confidence) || input.confidence < 0 || input.confidence > 1) {
    return 'Confidence must be between 0.0 and 1.0.';
  }
  if (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) {
    return 'Latitude must be within [-90, 90].';
  }
  if (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) {
    return 'Longitude must be within [-180, 180].';
  }
  if (Math.abs(input.latitude) < 0.01 && Math.abs(input.longitude) < 0.01) {
    return 'Coordinates cannot be (0, 0) Null Island.';
  }
  const ward = input.ward.trim();
  if (ward.length < 1 || ward.length > VALIDATION_BOUNDS.maxWardLength) {
    return `Ward must be between 1 and ${VALIDATION_BOUNDS.maxWardLength} characters.`;
  }
  const roadName = input.roadName.trim();
  if (roadName.length < 1 || roadName.length > VALIDATION_BOUNDS.maxRoadNameLength) {
    return `Road name must be between 1 and ${VALIDATION_BOUNDS.maxRoadNameLength} characters.`;
  }
  if (!ROAD_EXPOSURE_WEIGHTS[input.roadClass]) {
    return 'Invalid road hierarchy class.';
  }
  const desc = input.description.trim();
  if (
    desc.length < VALIDATION_BOUNDS.minDescriptionLength ||
    desc.length > VALIDATION_BOUNDS.maxDescriptionLength
  ) {
    return `Description must be between ${VALIDATION_BOUNDS.minDescriptionLength} and ${VALIDATION_BOUNDS.maxDescriptionLength} characters.`;
  }
  if (!input.imageUrl || input.imageUrl.length > VALIDATION_BOUNDS.maxImageUrlLength) {
    return 'An inspection image within size bounds is required.';
  }
  return null;
}

export function validatePriorityConfig(cfg: PriorityConfig): string | null {
  const weights = [cfg.wSeverity, cfg.wRecurrence, cfg.wExposure, cfg.wConfidence, cfg.wAge];
  if (weights.some((w) => !Number.isFinite(w) || w < 0 || w > 1)) {
    return 'All priority weights must be between 0 and 1.';
  }
  if (cfg.dbscanEpsMeters < 20 || cfg.dbscanEpsMeters > 2000) {
    return 'DBSCAN epsilon must be between 20m and 2000m.';
  }
  if (cfg.dbscanMinPts < 2 || cfg.dbscanMinPts > 20) {
    return 'DBSCAN minPts must be between 2 and 20.';
  }
  return null;
}

export function isValidFirestoreId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= VALIDATION_BOUNDS.maxIdLength &&
    VALIDATION_BOUNDS.idPattern.test(id)
  );
}
