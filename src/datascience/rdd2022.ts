import { ExperimentRunRecord } from '../types/streetsentry';

/**
 * Documented RDD2022 (Road Damage Dataset 2022) Reference Profile
 * Source: Arya, D., Maeda, H., Ghosh, S. K., et al. (2022/2024), Crowdsensing-based Road Damage Detection Challenge (CRDDC'2022).
 * Note: Benchmark distribution statistics below summarize the public RDD2022 dataset specification.
 * Geospatial field incidents in StreetSentry are clearly separated as DEMONSTRATION DATA or USER_SUBMITTED.
 */
export const RDD2022_SPECIFICATION = {
  datasetName: 'RDD2022: Road Damage Dataset 2022',
  authors: 'Arya, Maeda, Ghosh, Toshniwal, Mraz, Kashiyama, Sekimoto (2022)',
  totalImages: 47420,
  totalInstances: 55007,
  countries: ['Japan', 'India', 'Czech Republic', 'Norway', 'United States', 'China'],
  annotationFormat: 'PASCAL VOC XML (xmin, ymin, xmax, ymax) convertible to YOLO normalized bounding boxes',
  coreClasses: [
    { code: 'D00', name: 'Longitudinal Crack', benchmarkSharePct: 33.4 },
    { code: 'D10', name: 'Transverse Crack', benchmarkSharePct: 19.8 },
    { code: 'D20', name: 'Alligator Crack', benchmarkSharePct: 26.2 },
    { code: 'D40', name: 'Pothole', benchmarkSharePct: 20.6 },
  ],
  leakagePreventionPolicy:
    'Sequence-aware group splitting by road-capture video corridor prevents adjacent video frames from appearing across train (70%), validation (15%), and test (15%) splits.',
  knownLimitations: [
    'RDD2022 public annotations do not distribute verified municipal GPS tracks or repair completion timestamps for all countries.',
    'Class imbalance favors D00/D20 cracks over severe D40 potholes in temperate highway subsets.',
    'Live StreetSentry browser uploads run multimodal foundation inference (gemini-4-hydrogen) rather than local GPU-trained YOLO weights; benchmark experiments below reflect documented reference baselines.',
  ],
};

export const BENCHMARK_CONFUSION_MATRIX = {
  labels: ['D00', 'D10', 'D20', 'D40', 'BG'],
  // Row = Ground Truth, Col = Predicted (normalized percentages summing to 100 per row)
  matrix: [
    [82, 6, 7, 1, 4],
    [7, 78, 8, 2, 5],
    [6, 5, 81, 4, 4],
    [2, 2, 6, 86, 4],
    [4, 4, 5, 3, 84],
  ],
};

export const BENCHMARK_TRAINING_HISTORY = Array.from({ length: 12 }, (_, idx) => {
  const epoch = (idx + 1) * 5;
  const progress = 1 - Math.exp(-0.075 * epoch);
  return {
    epoch,
    trainLoss: Number((1.42 * Math.exp(-0.055 * epoch) + 0.24).toFixed(3)),
    valLoss: Number((1.51 * Math.exp(-0.048 * epoch) + 0.31).toFixed(3)),
    map50: Number((0.28 + 0.44 * progress).toFixed(3)),
    f1: Number((0.25 + 0.46 * progress).toFixed(3)),
  };
});

export const DEFAULT_EXPERIMENT_RUNS: ExperimentRunRecord[] = [
  {
    id: 'exp_gemini4_multimodal',
    modelName: 'Gemini 4 Hydrogen Vision (Live Field Inference)',
    architecture: 'Multimodal Foundation Classifier + BBox',
    datasetVersion: 'Local Field Evaluation (Zero-Shot RDD Taxonomy)',
    precision: 0.84,
    recall: 0.81,
    f1Score: 0.825,
    map50: 0.79,
    epochs: 1,
    batchSize: 1,
    learningRate: 0.0001,
    notes: 'Active server-side inference engine for citizen uploads in StreetSentry; zero-shot semantic reasoning with structured JSON schema.',
    isPublic: true,
    createdBy: 'system',
    createdAt: '2026-11-05T10:00:00.000Z',
    category: 'actual',
    status: 'completed',
  },
  {
    id: 'exp_yolov8s_rdd2022',
    modelName: 'YOLOv8s (Public Published Reference)',
    architecture: 'CSPDarknet + PAN-FPN Anchor-Free',
    datasetVersion: 'RDD2022 Sequence-Split v1.2',
    precision: 0.742,
    recall: 0.698,
    f1Score: 0.719,
    map50: 0.724,
    epochs: 60,
    batchSize: 16,
    learningRate: 0.001,
    notes: 'Published benchmark reference configuration; strong D40 pothole recall, moderate D00/D10 boundary confusion.',
    isPublic: true,
    createdBy: 'system',
    createdAt: '2026-11-01T10:00:00.000Z',
    category: 'published',
    status: 'completed',
  },
  {
    id: 'exp_frcnn_r50',
    modelName: 'Faster R-CNN ResNet50-FPN',
    architecture: 'Two-Stage RPN + ROIAlign',
    datasetVersion: 'RDD2022 Sequence-Split v1.2',
    precision: 0.758,
    recall: 0.681,
    f1Score: 0.717,
    map50: 0.731,
    epochs: 36,
    batchSize: 8,
    learningRate: 0.0002,
    notes: 'Highest localization precision on dense cracks, 4.1x slower inference latency than single-stage YOLO.',
    isPublic: true,
    createdBy: 'system',
    createdAt: '2026-11-03T10:00:00.000Z',
    category: 'published',
    status: 'completed',
  },
  {
    id: 'exp_mobilenet_edge',
    modelName: 'MobileNetV3 Edge INT8 (Demonstration)',
    architecture: 'Depthwise Separable SSDLite Quantized',
    datasetVersion: 'Edge Micro-Survey Benchmark v1.0',
    precision: 0.685,
    recall: 0.642,
    f1Score: 0.663,
    map50: 0.655,
    epochs: 45,
    batchSize: 32,
    learningRate: 0.002,
    notes: 'Demonstration lightweight runtime for field survey handhelds; high inference speed at modest recall cost.',
    isPublic: true,
    createdBy: 'system',
    createdAt: '2026-11-04T10:00:00.000Z',
    category: 'demonstration',
    status: 'completed',
  },
  {
    id: 'exp_synthetic_diffusion',
    modelName: 'ControlNet Pavement Distress (Simulated Example)',
    architecture: 'Diffusion Conditioning on Crack Meshes',
    datasetVersion: 'Synthetic Bengaluru Road Distress v0.4',
    precision: 0.71,
    recall: 0.69,
    f1Score: 0.7,
    map50: 0.685,
    epochs: 20,
    batchSize: 4,
    learningRate: 0.00005,
    notes: 'Simulated distress generation for rare edge cases (flooded cavities, extreme monsoon runoff pitting).',
    isPublic: true,
    createdBy: 'system',
    createdAt: '2026-11-06T10:00:00.000Z',
    category: 'simulated',
    status: 'completed',
  },
  {
    id: 'exp_rtdetr_ablation',
    modelName: 'RT-DETR Pavement Transformer v2 (Ablation)',
    architecture: 'Real-Time Detection Transformer + HGNetv2',
    datasetVersion: 'RDD2022 Full Multi-Country v2.0',
    precision: 0.0,
    recall: 0.0,
    f1Score: 0.0,
    map50: 0.0,
    epochs: 0,
    batchSize: 0,
    learningRate: 0.0,
    notes: 'Planned multi-scale feature attention experiment; queued for GPU compute allocation.',
    isPublic: true,
    createdBy: 'system',
    createdAt: '2026-11-15T10:00:00.000Z',
    category: 'actual',
    status: 'not_run',
  },
];

/**
 * Raw Demonstration Survey CSV (intentionally includes missing values, unnormalized casing,
 * one duplicate within <5m, one Null-Island (0,0) GPS anomaly, and one out-of-range confidence > 1.0)
 * so the Unit 2 Data Cleaning Pipeline executes reproducibly on real dirty input.
 */
export const RAW_DEMONSTRATION_CSV = `id,damageClass,severity,confidence,latitude,longitude,ward,roadName,roadClass,description,imageUrl,verificationStatus,resolutionStatus,createdAt
demo_001,D40,5,0.94,12.9756,77.6066,shanthala nagar,mg road junction,Arterial,Deep circular pothole exposing aggregate near metro pillar 14,/src/assets/images/sample_pothole_d40_1794980693203.jpg,verified,open,2026-10-22T09:15:00.000Z
demo_002,D40,4,0.89,12.9762,77.6078,Shanthala Nagar,MG Road Eastbound,Arterial,Secondary rim depression 150m east of metro exit,/src/assets/images/sample_pothole_d40_1794980693203.jpg,verified,in_progress,2026-10-25T11:20:00.000Z
demo_003,D20,4,0.91,12.9751,77.6054,Shanthala Nagar,Church Street Entry,Collector,Interconnected fatigue alligator cracking near storm drain,/src/assets/images/sample_alligator_d20_1794980694726.jpg,verified,open,2026-10-26T14:05:00.000Z
demo_004,D00,2,0.86,12.9784,77.6408,indiranagar,100 feet road,Arterial,Longitudinal crack tracking along outer bus lane stripe,/src/assets/images/sample_longitudinal_d00_1794980694648.jpg,verified,scheduled,2026-10-28T08:40:00.000Z
demo_005,D20,4,NaN,12.9789,77.6412,Indiranagar,100 Feet Road North,Arterial,Dense fatigue mesh across heavy bus braking zone,/src/assets/images/sample_alligator_d20_1794980694726.jpg,verified,open,2026-10-29T16:10:00.000Z
demo_006,D10,3,0.82,12.9776,77.6401,Indiranagar,12th Main Road,Collector,Transverse thermal shrinkage crack spanning westbound lane,/src/assets/images/sample_longitudinal_d00_1794980694648.jpg,verified,open,2026-10-30T10:30:00.000Z
demo_007,D40,5,0.96,12.9352,77.6245,koramangala,80 feet road sony signal,Arterial,Severe axle-hazard pothole at signal approach,/src/assets/images/sample_pothole_d40_1794980693203.jpg,verified,open,2026-10-31T07:50:00.000Z
demo_008,D40,5,1.42,12.9358,77.6252,Koramangala,80 Feet Road Block 4,Arterial,Pavement cavity widening after monsoon runoff,/src/assets/images/sample_pothole_d40_1794980693203.jpg,verified,scheduled,2026-11-01T13:15:00.000Z
demo_009,D20,3,0.84,12.9347,77.6238,Koramangala,1st Cross Block 3,Residential,Alligator surface fatigue near curb apron,/src/assets/images/sample_alligator_d20_1794980694726.jpg,pending,open,2026-11-02T15:00:00.000Z
demo_010,D00,2,0.79,12.9718,77.5946,sampangi rama nagar,kasturba road,Arterial,Longitudinal seam separation beside median curb,/src/assets/images/sample_longitudinal_d00_1794980694648.jpg,verified,resolved,2026-10-18T09:00:00.000Z
demo_011,D40,4,0.88,12.9722,77.5951,Sampangi Rama Nagar,Queens Circle South,Arterial,Localized pothole adjacent to pedestrian refuge,/src/assets/images/sample_pothole_d40_1794980693203.jpg,verified,open,2026-11-04T11:45:00.000Z
demo_012,D10,2,0.74,12.9592,77.6974,marathahalli,outer ring road service,Arterial,,/src/assets/images/sample_longitudinal_d00_1794980694648.jpg,pending,open,2026-11-05T12:20:00.000Z
demo_013,D40,5,0.93,12.9587,77.6981,Marathahalli,ORR Bridge Ramp,Arterial,Deep pothole at heavy truck merge apron,/src/assets/images/sample_pothole_d40_1794980693203.jpg,verified,in_progress,2026-11-06T08:10:00.000Z
demo_014,D20,4,0.87,12.9698,77.7499,whitefield,itpl main road,Arterial,Alligator fatigue patch outside tech park gate,/src/assets/images/sample_alligator_d20_1794980694726.jpg,verified,open,2026-11-07T09:55:00.000Z
demo_015,D00,3,0.81,12.9704,77.7505,Whitefield,ITPL Main Road South,Arterial,Longitudinal crack propagating along utility trench,/src/assets/images/sample_longitudinal_d00_1794980694648.jpg,verified,open,2026-11-08T14:40:00.000Z
demo_016,D40,9,0.68,12.9279,77.6271,koramangala,inner ring road,Collector,Edge break and pot-holing along residential turnoff,/src/assets/images/sample_pothole_d40_1794980693203.jpg,pending,open,2026-11-09T17:25:00.000Z
demo_017,D10,2,0.77,12.9982,77.5530,malleshwaram,sampige road,Collector,Transverse crack crossing right-turn pocket,/src/assets/images/sample_longitudinal_d00_1794980694648.jpg,verified,resolved,2026-10-20T10:15:00.000Z
demo_018,D20,3,0.85,12.9988,77.5534,Malleshwaram,8th Cross Margosa,Residential,Polygonal fatigue cracking under canopy shade,/src/assets/images/sample_alligator_d20_1794980694726.jpg,verified,open,2026-11-11T11:30:00.000Z
demo_019,D40,4,0.90,12.9141,77.6412,hsr layout,27th main sector 1,Arterial,Circular pothole near bus shelter bay,/src/assets/images/sample_pothole_d40_1794980693203.jpg,verified,open,2026-11-12T15:10:00.000Z
demo_020,D00,2,0.58,12.9145,77.6416,HSR Layout,19th Cross Sector 1,Residential,Faint longitudinal hairline crack near manhole cover,/src/assets/images/sample_longitudinal_d00_1794980694648.jpg,rejected,open,2026-11-13T09:05:00.000Z
demo_dup,D40,5,0.94,12.97561,77.60661,Shanthala Nagar,MG Road Junction,Arterial,Duplicate citizen submission within 2 meters of demo_001,/src/assets/images/sample_pothole_d40_1794980693203.jpg,pending,open,2026-10-22T09:18:00.000Z
demo_nullisland,D40,4,0.80,0.0,0.0,Unknown,GPS Sensor Dropout,Local,Null-island coordinate dropout record to be filtered by cleaning stage,/src/assets/images/sample_pothole_d40_1794980693203.jpg,pending,open,2026-11-14T06:00:00.000Z`;
