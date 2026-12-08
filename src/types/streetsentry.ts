export type DamageClass = 'D00' | 'D10' | 'D20' | 'D40' | 'D44' | 'NONE';

export type RoadClass = 'Arterial' | 'Collector' | 'Residential' | 'Local';

export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export type ResolutionStatus = 'open' | 'scheduled' | 'in_progress' | 'resolved';

export type UserRole = 'citizen' | 'operator' | 'admin';

export type DataSourceType =
  | 'real'
  | 'simulation'
  | 'user_submitted'
  | 'demonstration'
  | 'rdd2022_india'
  | 'pavedistress'
  | 'roaddamage2026'
  | 'attain_pavement';

export interface BaseEventMetadata {
  event_id: string;
  source_type: 'real' | 'simulation';
  source_id: string;
  road_segment_id: string;
  observed_at: string;
  ingested_at: string;
  confidence: number;
}

export interface TrafficFlowEvent extends BaseEventMetadata {
  event_type: 'traffic.flow';
  payload: {
    vehicle_id: string;
    vehicle_class: 'car' | 'motorcycle' | 'bus' | 'truck' | 'bicycle';
    speed_kmh: number;
    heading_deg: number;
    lane_number: number;
    line_crossed_id: string;
  };
}

export interface RoadDefectEvent extends BaseEventMetadata {
  event_type: 'road.defect';
  payload: {
    defect_id: string;
    damage_class: 'D00' | 'D10' | 'D20' | 'D40' | 'D44';
    severity_grade: 1 | 2 | 3 | 4 | 5;
    est_diameter_mm: number;
    depth_penetration_mm: number;
    bitumen_infill_kg: number;
    latitude: number;
    longitude: number;
    chainage_marker_m: number;
    verified: boolean;
  };
}

export interface TelemetryStreamEvent extends BaseEventMetadata {
  event_type: 'telemetry.stream';
  payload: {
    sensor_id: string;
    profilometer_z_g: number;
    roughness_iri_m_per_km: number;
    surface_friction_mu: number;
    lidar_point_count: number;
    weather_state: 'dry' | 'wet' | 'heavy_rain' | 'night';
  };
}

export interface CorridorRoadDefinition {
  id: string;
  name: string;
  road_class: RoadClass;
  camber_pct: number;
  length_meters: number;
  lanes_count: number;
  speed_limit_kmh: number;
  chainage_start: string;
  chainage_end: string;
  total_mapped_defects: number;
  pci_score: number;
  created_at: string;
}

export interface DigitalTwinCorridorResponse {
  corridor: CorridorRoadDefinition;
  pavementLayers: Array<{
    name: string;
    thickness_mm: number;
    material: string;
    layer_order: number;
  }>;
  defects: RoadDefectEvent['payload'][];
  telemetryStream: {
    survey_patrol_speed_kmh: number;
    roughness_iri: number;
    surface_condition: string;
    camber_camber_deg: number;
  };
}

export interface PavementAuditReport {
  corridorId: string;
  corridorName: string;
  generatedAt: string;
  pciScore: number;
  iriAverage: number;
  totalDefects: number;
  defectsByClass: Record<DamageClass, number>;
  estimatedTotalBitumenInfillKg: number;
  maintenancePriority: 'Low' | 'Moderate' | 'Urgent' | 'Critical';
  recommendations: string[];
}

export interface TrafficSummaryResponse {
  timeWindow: string;
  sourceType: 'real' | 'simulation' | 'unified';
  totalVehicles: number;
  averageSpeedKmh: number;
  flowVehiclesPerHour: number;
  congestionIndex: number;
  activeSensors: number;
}

export interface DatasetMetadata {
  id: string;
  name: string;
  source: string;
  license: string;
  citation: string;
  totalImages: number;
  annotationCount: number;
  damageCategories: string[];
  trainingStatus: 'Trained' | 'Validating' | 'Ingested' | 'Queued';
  validationMetrics: {
    map50: number;
    map50_95: number;
    precision: number;
    recall: number;
    f1Score: number;
  };
  lastUpdated: string;
  countryScope: string;
  geotagStatus: 'Separated Geodesic GPS' | 'Sensor Synchronized' | 'Corridor Waypoint Track';
  trainCount: number;
  valCount: number;
  testCount: number;
  notes: string;
}

export interface PascalVocBoundingBox {
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
}

export interface PascalVocObject {
  name: DamageClass | string;
  bndbox: PascalVocBoundingBox;
  pose?: string;
  truncated?: number;
  difficult?: number;
}

export interface PascalVocAnnotation {
  filename: string;
  folder: string;
  size: {
    width: number;
    height: number;
    depth: number;
  };
  objects: PascalVocObject[];
}

export interface OsmRoadGeometry {
  corridorId: string;
  name: string;
  highwayType: string;
  surface: string;
  lanes: number;
  coordinates: Array<[number, number]>; // [lat, lng]
}

export interface SurveyGpsTrackPoint {
  sequenceId: string;
  frameId: string;
  timestamp: string;
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  speedKmh: number;
  corridorName: string;
  ward: string;
  roadClass: RoadClass;
}

export interface DamageCatalogEntry {
  code: DamageClass;
  label: string;
  rddCategory: string;
  description: string;
  repairMethod: string;
  defaultSeverity: number;
  color: string;
}

export const DAMAGE_CATALOG: Record<DamageClass, DamageCatalogEntry> = {
  D00: {
    code: 'D00',
    label: 'Longitudinal Crack',
    rddCategory: 'Wheel-Path / Joint Linear Crack',
    description: 'Linear fracture running parallel to the traffic centerline or lane markings.',
    repairMethod: 'Hot-pour rubberized crack sealing and joint stabilization',
    defaultSeverity: 2,
    color: '#2563EB',
  },
  D10: {
    code: 'D10',
    label: 'Transverse Crack',
    rddCategory: 'Thermal / Shrinkage Lateral Crack',
    description: 'Fracture oriented perpendicular to the pavement centerline across travel lanes.',
    repairMethod: 'Routing and elastomeric bitumen crack sealing',
    defaultSeverity: 2,
    color: '#0891B2',
  },
  D20: {
    code: 'D20',
    label: 'Alligator Crack',
    rddCategory: 'Interconnected Fatigue Cracking',
    description: 'Polygonal interconnected crack network indicating structural base fatigue under load.',
    repairMethod: 'Full-depth asphalt patching and base layer recompaction',
    defaultSeverity: 4,
    color: '#D97706',
  },
  D40: {
    code: 'D40',
    label: 'Pothole',
    rddCategory: 'Bowl-Shaped Structural Cavity',
    description: 'Deep surface depression exposing underlying aggregate with immediate tire/axle hazard.',
    repairMethod: 'Saw-cut square excavation, tack coat, and hot-mix asphalt infill',
    defaultSeverity: 5,
    color: '#DC2626',
  },
  D44: {
    code: 'D44',
    label: 'Marking / Crosswalk Blur',
    rddCategory: 'Surface Paint & Lane Guidance Degradation',
    description: 'Eroded thermoplastic lane striping or pedestrian crosswalk markings.',
    repairMethod: 'Surface cleaning and retroreflective thermoplastic restriping',
    defaultSeverity: 2,
    color: '#64748B',
  },
  NONE: {
    code: 'NONE',
    label: 'No Structural Damage',
    rddCategory: 'Intact Pavement Surface',
    description: 'No actionable road pavement defect detected in the submitted image.',
    repairMethod: 'No maintenance intervention required; monitor in routine survey',
    defaultSeverity: 1,
    color: '#16A34A',
  },
};

export const ROAD_EXPOSURE_WEIGHTS: Record<RoadClass, number> = {
  Arterial: 1.0,
  Collector: 0.72,
  Residential: 0.45,
  Local: 0.25,
};

export const VALIDATION_BOUNDS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  maxIdLength: 128,
  maxDisplayNameLength: 100,
  maxWardLength: 80,
  maxRoadNameLength: 160,
  maxDescriptionLength: 1000,
  minDescriptionLength: 3,
  maxImageUrlLength: 200000,
  maxNoteLength: 500,
};

export interface IncidentRecord {
  id: string;
  reporterUid: string;
  reporterName: string;
  dataSource: DataSourceType;
  damageClass: DamageClass;
  damageLabel: string;
  severity: number;
  confidence: number;
  latitude: number;
  longitude: number;
  ward: string;
  roadName: string;
  roadClass: RoadClass;
  description: string;
  imageUrl: string;
  imageHash: string;
  predictionSource: string;
  verificationStatus: VerificationStatus;
  resolutionStatus: ResolutionStatus;
  priorityScore: number;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface IncidentHistoryEntry {
  id: string;
  incidentId: string;
  actorUid: string;
  actorName: string;
  action: string;
  previousStatus: string;
  newStatus: string;
  note: string;
  createdAt: string;
}

export interface PriorityConfig {
  id: 'prioritization';
  wSeverity: number;
  wRecurrence: number;
  wExposure: number;
  wConfidence: number;
  wAge: number;
  dbscanEpsMeters: number;
  dbscanMinPts: number;
  updatedBy: string;
  updatedAt: string;
}

export const DEFAULT_PRIORITY_CONFIG: PriorityConfig = {
  id: 'prioritization',
  wSeverity: 0.35,
  wRecurrence: 0.25,
  wExposure: 0.20,
  wConfidence: 0.10,
  wAge: 0.10,
  dbscanEpsMeters: 220,
  dbscanMinPts: 2,
  updatedBy: 'system',
  updatedAt: '2026-11-10T00:00:00.000Z',
};

export interface PriorityBreakdown {
  incidentId: string;
  totalScore: number;
  factors: {
    severityNorm: number;
    recurrenceNorm: number;
    exposureNorm: number;
    confidenceNorm: number;
    ageNorm: number;
  };
  weightedContributions: {
    severity: number;
    recurrence: number;
    exposure: number;
    confidence: number;
    age: number;
  };
  daysOpen: number;
  clusterSize: number;
  explanation: string;
}

export interface DBSCANPointResult {
  incidentId: string;
  xMeters: number;
  yMeters: number;
  clusterId: number; // -1 = noise
  pointRole: 'core' | 'border' | 'noise';
  neighborCount: number;
}

export interface ClusterSummary {
  clusterId: number;
  centroidLat: number;
  centroidLng: number;
  incidentCount: number;
  meanSeverity: number;
  meanPriority: number;
  dominantDamageClass: DamageClass;
  radiusMeters: number;
  areaSqKm: number;
  densityPerSqKm: number;
  wardSummary: string;
  incidentIds: string[];
}

export interface DBSCANResult {
  epsMeters: number;
  minPts: number;
  clusterCount: number;
  noiseCount: number;
  coreCount: number;
  borderCount: number;
  silhouetteScore: number;
  points: Record<string, DBSCANPointResult>;
  clusters: ClusterSummary[];
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface ExperimentRunRecord {
  id: string;
  modelName: string;
  architecture: string;
  datasetVersion: string;
  precision: number;
  recall: number;
  f1Score: number;
  map50: number;
  epochs: number;
  batchSize: number;
  learningRate: number;
  notes: string;
  isPublic: boolean;
  createdBy: string;
  createdAt: string;
  category?: 'actual' | 'published' | 'demonstration' | 'simulated';
  status?: 'completed' | 'not_run';
}

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  department: string;
  email?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DamageAnalysisResult {
  damageClass: DamageClass;
  damageLabel: string;
  severity: number;
  confidence: number;
  boundingBox: [number, number, number, number] | null; // [ymin, xmin, ymax, xmax] 0..1000
  surfaceCondition: string;
  recommendedAction: string;
  reasoning: string;
  modelName: string;
  imageMeta: {
    width?: number;
    height?: number;
    sizeBytes: number;
    mimeType: string;
    sha256Prefix: string;
  };
}
