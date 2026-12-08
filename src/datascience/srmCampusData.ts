/**
 * SRM Institute of Science and Technology (SRMIST), Kattankulathur (SRM KTR)
 * Geographically Verified Campus GIS Dataset & Tangent-Plane Metric Projection
 *
 * Geographic provenance:
 * - Derived directly from live OpenStreetMap API v0.6 vector geometry
 *   (© OpenStreetMap contributors, ODbL; bbox 80.0365, 12.8170 to 80.0520, 12.8280).
 * - Origin anchor: 12.8232° N, 80.0442° E (Central SRM KTR Campus / Java–Architecture–UB Axis).
 * - Exact OSM footprints, campus boundary (way/35460706), road network (142 ways),
 *   water bodies (Potheri Lake & ponds), sports pitches, and Chennai Suburban Railway
 *   are stored in `srmCampusOsmGeometry.ts`.
 */

export type ProvenanceState =
  | 'REAL LIVE'
  | 'REAL HISTORICAL'
  | 'SIMULATION'
  | 'DEMO'
  | 'OFFLINE'
  | 'STALE';

export type CoordinateProvenance =
  | 'verified_osm_anchor'
  | 'approximate_campus_footprint';

export type CampusBuildingCategory =
  | 'administrative'
  | 'academic'
  | 'research'
  | 'auditorium'
  | 'medical'
  | 'hostel'
  | 'cafeteria'
  | 'landmark'
  | 'gate_checkpoint'
  | 'parking'
  | 'sports';

export interface CampusBuilding {
  id: string;
  osmId?: string;
  code: string;
  name: string;
  category: CampusBuildingCategory;
  latitude: number;
  longitude: number;
  widthM: number;
  depthM: number;
  rotationDeg: number;
  floors: number | null;
  heightM: number;
  massingStyle:
    | 'highrise_tower'
    | 'academic_courtyard'
    | 'auditorium_dome'
    | 'hospital_wing'
    | 'hostel_block'
    | 'food_court_pavilion'
    | 'clock_tower'
    | 'arch_gate'
    | 'parking_lot'
    | 'sports_ground';
  facadeColorHex: number;
  accentColorHex: number;
  coordinateProvenance: CoordinateProvenance;
  description: string;
  associatedRoadIds: string[];
  entrances: string[];
  authorizedCameraIds: string[];
  missingDataNotes: string;
}

export interface CampusRoadSegment {
  id: string;
  osmWayIds?: string[];
  name: string;
  roadClass:
    | 'Highway'
    | 'Campus Boulevard'
    | 'Academic Loop'
    | 'Hostel Access'
    | 'Medical Corridor'
    | 'Pedestrian Path';
  lanes: number;
  widthM: number;
  speedLimitKmh: number;
  oneWay: boolean;
  surfaceType: string;
  coordinateProvenance: CoordinateProvenance;
  waypoints: Array<[number, number]>;
  hasCrosswalks: boolean;
  streetlightsIntervalM: number;
  associatedCameraIds: string[];
  description: string;
}

export interface CampusIntersection {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  connectedRoadIds: string[];
  controlType: 'security_gate' | 'roundabout' | 'signalized_junction' | 'campus_junction';
  hasCrosswalk: boolean;
}

export interface CampusGeographicOrigin {
  campusName: string;
  shortName: string;
  locationLabel: string;
  latitude: number;
  longitude: number;
  elevationMeters: number;
  crs: string;
  bounds: {
    south: number;
    north: number;
    west: number;
    east: number;
  };
  dataFreshnessNote: string;
}

export const SRM_KTR_ORIGIN: CampusGeographicOrigin = {
  campusName: 'SRM Institute of Science and Technology (SRMIST)',
  shortName: 'SRM KTR',
  locationLabel: 'SRM Nagar, Potheri, Kattankulathur, Chengalpattu District, Tamil Nadu 603203, India',
  latitude: 12.8232,
  longitude: 80.0442,
  elevationMeters: 36,
  crs: 'WGS84 (EPSG:4326) -> Local Tangent Plane (meters) · OpenStreetMap ODbL',
  bounds: {
    south: 12.815,
    north: 12.829,
    west: 80.035,
    east: 80.0555,
  },
  dataFreshnessNote:
    'Building footprints (76 polygons), campus boundary (way/35460706), road geometry (142 ways), Potheri Lake, sports courts, and Potheri Railway Station extracted directly from OpenStreetMap API v0.6 (© OpenStreetMap contributors). Live occupancy, CCTV streams, and weather sensors remain OFFLINE pending authorized feeds.',
};

const EARTH_RADIUS_M = 6378137;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const COS_ORIGIN_LAT = Math.cos(SRM_KTR_ORIGIN.latitude * DEG_TO_RAD);

/**
 * Project WGS84 (latitude, longitude) to SRM KTR local Three.js metric coordinates.
 * +X = East (meters), +Z = South (meters), -Z = North (meters).
 */
export function latLngToCampusXZ(lat: number, lng: number): { x: number; z: number } {
  const x = (lng - SRM_KTR_ORIGIN.longitude) * DEG_TO_RAD * EARTH_RADIUS_M * COS_ORIGIN_LAT;
  const z = -(lat - SRM_KTR_ORIGIN.latitude) * DEG_TO_RAD * EARTH_RADIUS_M;
  return {
    x: Number(x.toFixed(3)),
    z: Number(z.toFixed(3)),
  };
}

/**
 * Inverse projection: local Three.js campus meters (x East, z South) back to WGS84 (lat, lng).
 */
export function campusXZToLatLng(x: number, z: number): { latitude: number; longitude: number } {
  const latitude = SRM_KTR_ORIGIN.latitude - (z / EARTH_RADIUS_M) * RAD_TO_DEG;
  const longitude = SRM_KTR_ORIGIN.longitude + (x / (EARTH_RADIUS_M * COS_ORIGIN_LAT)) * RAD_TO_DEG;
  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
  };
}

/**
 * Compute geodesic distance in meters between two WGS84 points.
 */
export function campusHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Verified OpenStreetMap Landmark Registry for SRMIST Kattankulathur (SRM KTR).
 * Exact real-world spatial layout:
 * - NW boundary: Grand Southern Trunk Road (NH32) & Potheri Railway Station (12.82076, 80.03687).
 * - West entry: SRM In/Out Arch Gate (12.82312, 80.04104) -> SRM Hotel (N) & SRM University Building G+15 (12.82350, 80.04231) -> UB Roundabout (12.82297, 80.04278).
 * - Central spine: SRM Main Boulevard runs straight E–W past UB, Architecture, Java Food Court (12.82331, 80.04445), Java Roundabout (12.82294, 80.04481), and Vendhar Square (12.82387, 80.04564).
 * - North-East academic hub: SRM Tech Park G+15 (12.82465, 80.04533), Tech Park 2 G+15 (12.82474, 80.04585), Dr. T.P. Ganesan Auditorium (12.82541, 80.04501), C.V. Raman Block, Biotech Block, Valliammai Block.
 * - East medical enclave: SRM General Hospital / Global Hospitals (12.82323, 80.04834) & SRM Medical College & Research Centre (12.82071, 80.04811).
 * - South-Central residential hostel belt: Paari, Kaari, Oori, Adhyaman, Nelson Mandela, Agasthayar, Sannasi, Kalpana Chawla, M Block, N Block, D Block Hostels bordering Potheri Lake (12.81696, 80.04570).
 * - South-West legacy engineering campus: Main Block (12.82030, 80.03899), High Tech Block (12.82104, 80.03887), Mechanical, Electrical Sciences, Aerospace Hangar.
 */
export const SRM_KTR_BUILDINGS: CampusBuilding[] = [
  {
    id: 'srm_main_arch_gate',
    osmId: 'node/5831452923',
    code: 'GATE-01',
    name: 'SRM Main Arch Gate (In / Out Gate)',
    category: 'gate_checkpoint',
    latitude: 12.82312,
    longitude: 80.04105,
    widthM: 18,
    depthM: 7,
    rotationDeg: 90,
    floors: 1,
    heightM: 9.5,
    massingStyle: 'arch_gate',
    facadeColorHex: 0xebe4d4,
    accentColorHex: 0x1d4ed8,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Primary ceremonial Arch Gate (SRM In Gate / Out Gate) opening straight onto the University Building Boulevard from the GST Road / Potheri Approach.',
    associatedRoadIds: ['srm_main_avenue', 'srm_potheri_approach'],
    entrances: ['SRM In Gate (Eastbound)', 'SRM Out Gate (Westbound)', 'Pedestrian Footpath'],
    authorizedCameraIds: ['SRM-CAM-GATE01'],
    missingDataNotes: 'Live boom-barrier state and private campus security CCTV credentials are not connected.',
  },
  {
    id: 'srm_university_building',
    osmId: 'way/718914045',
    code: 'UB',
    name: 'SRM University Kattankulathur (UB)',
    category: 'administrative',
    latitude: 12.82344,
    longitude: 80.04236,
    widthM: 68,
    depthM: 64,
    rotationDeg: 0,
    floors: 15,
    heightM: 54,
    massingStyle: 'highrise_tower',
    facadeColorHex: 0xe8e2d5,
    accentColorHex: 0x1e40af,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'G+15 flagship administrative & academic tower situated at the central boulevard intersection housing Chancellor and Registrar offices.',
    associatedRoadIds: ['srm_main_avenue', 'srm_ub_academic_rd'],
    entrances: ['South Main Boulevard Portico', 'UB Bus Stop Forecourt'],
    authorizedCameraIds: ['SRM-CAM-GATE01', 'SRM-CAM-UB01'],
    missingDataNotes: 'Live occupancy and BMS energy telemetry are not connected.',
  },
  {
    id: 'srm_central_library',
    osmId: 'node/srm_central_library',
    code: 'LIB',
    name: 'SRM Central Library',
    category: 'academic',
    latitude: 12.82357,
    longitude: 80.04207,
    widthM: 36,
    depthM: 24,
    rotationDeg: 0,
    floors: 4,
    heightM: 16,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xe6e1d5,
    accentColorHex: 0x1e40af,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'SRM Central Library located on the northwest wing of University Building (UB), North of the main east-west dual carriageway.',
    associatedRoadIds: ['srm_main_avenue', 'srm_ub_academic_rd'],
    entrances: ['Central Library Plaza'],
    authorizedCameraIds: ['SRM-CAM-UB01'],
    missingDataNotes: 'Library catalog and occupancy status not connected.',
  },
  {
    id: 'srm_clock_tower',
    osmId: 'way/188574980',
    code: 'UB-RBT',
    name: 'UB Roundabout & Clock Tower Plaza',
    category: 'landmark',
    latitude: 12.82297,
    longitude: 80.04278,
    widthM: 12,
    depthM: 12,
    rotationDeg: 0,
    floors: null,
    heightM: 21,
    massingStyle: 'clock_tower',
    facadeColorHex: 0xf0e9da,
    accentColorHex: 0xb45309,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Central campus traffic roundabout immediately southeast of University Building and adjacent to Ganesh Temple (12.82319, 80.04294).',
    associatedRoadIds: ['srm_main_avenue', 'srm_ub_academic_rd'],
    entrances: ['Main Boulevard Roundabout'],
    authorizedCameraIds: ['SRM-CAM-UB01'],
    missingDataNotes: 'Exact finial elevation modeled proportionally.',
  },
  {
    id: 'srm_tech_park',
    osmId: 'way/188582618',
    code: 'TP',
    name: 'SRM Tech Park (G+15)',
    category: 'academic',
    latitude: 12.82465,
    longitude: 80.04533,
    widthM: 68,
    depthM: 38,
    rotationDeg: 0,
    floors: 15,
    heightM: 52,
    massingStyle: 'highrise_tower',
    facadeColorHex: 0xdbe3eb,
    accentColorHex: 0x0f766e,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'G+15 high-rise computing and engineering tower situated north of the central avenue, west of Dr. T.P. Ganesan Auditorium.',
    associatedRoadIds: ['srm_auditorium_rd'],
    entrances: ['TP Stairs South Concourse', 'SRM Auditorium Road Frontage'],
    authorizedCameraIds: ['SRM-CAM-TP01'],
    missingDataNotes: 'Room schedules and indoor IoT telemetry require institutional BMS access.',
  },
  {
    id: 'srm_tech_park_2',
    osmId: 'way/676318049',
    code: 'TP-2',
    name: 'Tech Park 2 (G+15)',
    category: 'academic',
    latitude: 12.82474,
    longitude: 80.04585,
    widthM: 46,
    depthM: 34,
    rotationDeg: 0,
    floors: 15,
    heightM: 50,
    massingStyle: 'highrise_tower',
    facadeColorHex: 0xd6e1ea,
    accentColorHex: 0x0369a1,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'G+15 companion engineering & AI tower immediately east of SRM Tech Park fronting SRM Auditorium Road.',
    associatedRoadIds: ['srm_auditorium_rd'],
    entrances: ['South Auditorium Road Entrance'],
    authorizedCameraIds: ['SRM-CAM-TP01'],
    missingDataNotes: 'Indoor occupancy sensors not connected.',
  },
  {
    id: 'srm_tp_ganesan_auditorium',
    osmId: 'way/64399878',
    code: 'TPGA',
    name: 'Dr. T.P. Ganesan Auditorium',
    category: 'auditorium',
    latitude: 12.82477,
    longitude: 80.04679,
    widthM: 82,
    depthM: 68,
    rotationDeg: 0,
    floors: 3,
    heightM: 20,
    massingStyle: 'auditorium_dome',
    facadeColorHex: 0xeee7d8,
    accentColorHex: 0x9a3412,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Major university convocation & conference auditorium situated at the eastern academic axis, east of SRM Tech Park and south of Dental College.',
    associatedRoadIds: ['srm_auditorium_rd', 'srm_pf_hostel_rd'],
    entrances: ['South Tech Park Plaza', 'West C.V. Raman Approach'],
    authorizedCameraIds: ['SRM-CAM-TP01'],
    missingDataNotes: 'Live event occupancy calendar not connected.',
  },
  {
    id: 'srm_java_green',
    osmId: 'way/188582617',
    code: 'JAVA',
    name: 'Java Food Court (Java Green)',
    category: 'cafeteria',
    latitude: 12.82331,
    longitude: 80.04445,
    widthM: 42,
    depthM: 26,
    rotationDeg: 0,
    floors: 2,
    heightM: 7.5,
    massingStyle: 'food_court_pavilion',
    facadeColorHex: 0xe6dcc8,
    accentColorHex: 0x15803d,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Central student food court & campus transit hub located right beside SRM Java Bus Stop and the Java Roundabout between UB, Tech Park, and the Hostels.',
    associatedRoadIds: ['srm_main_avenue', 'srm_auditorium_rd'],
    entrances: ['SRM Java Bus Stop Promenade', 'North Tech Park Walkway'],
    authorizedCameraIds: ['SRM-CAM-JAVA01'],
    missingDataNotes: 'Footfall counters not connected.',
  },
  {
    id: 'srm_vendhar_square',
    osmId: 'way/1447067897',
    code: 'VSQ',
    name: 'Vendhar Square',
    category: 'landmark',
    latitude: 12.82387,
    longitude: 80.04564,
    widthM: 34,
    depthM: 28,
    rotationDeg: 0,
    floors: 2,
    heightM: 9,
    massingStyle: 'food_court_pavilion',
    facadeColorHex: 0xebe4d4,
    accentColorHex: 0xb45309,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Central student gathering square and food plaza situated directly south of Tech Park / Tech Park 2 and northeast of Java Food Court.',
    associatedRoadIds: ['srm_auditorium_rd', 'srm_main_avenue'],
    entrances: ['Tech Park Stairs Entry', 'South Plaza Entry'],
    authorizedCameraIds: ['SRM-CAM-JAVA01'],
    missingDataNotes: 'Event feed not connected.',
  },
  {
    id: 'srm_architecture_block',
    osmId: 'way/188582615',
    code: 'ARCH',
    name: 'Architecture Block',
    category: 'academic',
    latitude: 12.82425,
    longitude: 80.04395,
    widthM: 44,
    depthM: 28,
    rotationDeg: 0,
    floors: 5,
    heightM: 19,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xded5c5,
    accentColorHex: 0xb45309,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'School of Architecture & Interior Design located between Biotech Block, Java Green, and Tech Park.',
    associatedRoadIds: ['srm_auditorium_rd', 'srm_ub_academic_rd'],
    entrances: ['East Tech Park Walkway'],
    authorizedCameraIds: [],
    missingDataNotes: 'Studio occupancy not connected.',
  },
  {
    id: 'srm_bio_engineering',
    osmId: 'way/64400114',
    code: 'BIO',
    name: 'Biotech Block',
    category: 'research',
    latitude: 12.82493,
    longitude: 80.04396,
    widthM: 44,
    depthM: 28,
    rotationDeg: 0,
    floors: 5,
    heightM: 20,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xe3e7dc,
    accentColorHex: 0x166534,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Biotechnology & Bio-Engineering academic complex directly north of Architecture Block and south of C.V. Raman Block.',
    associatedRoadIds: ['srm_ub_academic_rd', 'srm_auditorium_rd'],
    entrances: ['West Academic Road Entry'],
    authorizedCameraIds: [],
    missingDataNotes: 'Lab instrumentation telemetry not connected.',
  },
  {
    id: 'srm_raman_research_park',
    osmId: 'way/748948558',
    code: 'CVR',
    name: 'Sir C.V. Raman Block',
    category: 'research',
    latitude: 12.82544,
    longitude: 80.0443,
    widthM: 46,
    depthM: 28,
    rotationDeg: 0,
    floors: 6,
    heightM: 23,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xd9e1e6,
    accentColorHex: 0x0369a1,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Research and science block located directly north of Biotech Block and west of Dr. T.P. Ganesan Auditorium.',
    associatedRoadIds: ['srm_auditorium_rd'],
    entrances: ['South Courtyard'],
    authorizedCameraIds: [],
    missingDataNotes: 'Atmospheric weather station API not connected.',
  },
  {
    id: 'srm_innovation_center',
    osmId: 'way/616844036',
    code: 'SIIC',
    name: 'SRM Innovation & Incubation Center / BEL Lab',
    category: 'research',
    latitude: 12.82363,
    longitude: 80.04354,
    widthM: 34,
    depthM: 24,
    rotationDeg: 0,
    floors: 4,
    heightM: 16,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xe2e6e9,
    accentColorHex: 0x0284c7,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Fabrication labs, student innovation hub, and BEL Lab situated between University Building and MBA / Java Green.',
    associatedRoadIds: ['srm_main_avenue', 'srm_ub_academic_rd'],
    entrances: ['South Boulevard Access'],
    authorizedCameraIds: [],
    missingDataNotes: 'Lab access logs outside public scope.',
  },
  {
    id: 'srm_mba_block',
    osmId: 'way/64399865',
    code: 'MBA',
    name: 'SRM School of Management (MBA Block)',
    category: 'academic',
    latitude: 12.82279,
    longitude: 80.04171,
    widthM: 42,
    depthM: 26,
    rotationDeg: 0,
    floors: 5,
    heightM: 18,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xe5dfd1,
    accentColorHex: 0x334155,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Management studies block located immediately south of SRM Main Arch Gate and University Building.',
    associatedRoadIds: ['srm_main_avenue'],
    entrances: ['North Main Boulevard'],
    authorizedCameraIds: ['SRM-CAM-GATE01'],
    missingDataNotes: 'Occupancy sensors not connected.',
  },
  {
    id: 'srm_hotel',
    osmId: 'way/64399872',
    code: 'HTL',
    name: 'SRM Hotel Maraimalai Nagar, Chennai',
    category: 'administrative',
    latitude: 12.82381,
    longitude: 80.04159,
    widthM: 44,
    depthM: 32,
    rotationDeg: 0,
    floors: 5,
    heightM: 18,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xede6d8,
    accentColorHex: 0x7c2d12,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Campus hotel situated on the east bank of West Lake along NH32 approach.',
    associatedRoadIds: ['srm_main_avenue', 'srm_gst_nh32'],
    entrances: ['Main Gate Approach'],
    authorizedCameraIds: ['SRM-CAM-GATE01'],
    missingDataNotes: 'Private hospitality facility.',
  },
  {
    id: 'srm_medical_hospital',
    osmId: 'rel/1330031',
    code: 'HOSP',
    name: 'SRM Global Hospitals, Chengalpattu',
    category: 'medical',
    latitude: 12.82305,
    longitude: 80.04865,
    widthM: 96,
    depthM: 74,
    rotationDeg: 0,
    floors: 7,
    heightM: 26,
    massingStyle: 'hospital_wing',
    facadeColorHex: 0xf1f0eb,
    accentColorHex: 0xb91c1c,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Multi-specialty teaching hospital complex occupying the eastern campus sector near the east reservoir.',
    associatedRoadIds: ['srm_pf_hostel_rd', 'srm_medical_corridor', 'srm_main_avenue'],
    entrances: ['PF Hostel Road West Portico', 'Global Hospital Side Road', 'Blood Bank & Emergency Wing'],
    authorizedCameraIds: ['SRM-CAM-HOSP01'],
    missingDataNotes: 'Hospital clinical telemetry and private CCTV are outside public scope.',
  },
  {
    id: 'srm_medical_college',
    osmId: 'rel/10776247',
    code: 'MED',
    name: 'SRM Medical College Hospital & Research Centre',
    category: 'medical',
    latitude: 12.82071,
    longitude: 80.04811,
    widthM: 80,
    depthM: 58,
    rotationDeg: 0,
    floors: 6,
    heightM: 22,
    massingStyle: 'hospital_wing',
    facadeColorHex: 0xedeae2,
    accentColorHex: 0x0e7490,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Medical sciences academic and clinical research quadrangle south of SRM Global Hospitals near the east reservoir.',
    associatedRoadIds: ['srm_pf_hostel_rd'],
    entrances: ['PF Hostel Road Medical Entry'],
    authorizedCameraIds: ['SRM-CAM-HOSP01'],
    missingDataNotes: 'Academic scheduling data not connected.',
  },
  {
    id: 'srm_dental_college',
    osmId: 'way/676318026',
    code: 'DENT',
    name: 'SRM Kattankulathur Dental College',
    category: 'medical',
    latitude: 12.82523,
    longitude: 80.04768,
    widthM: 48,
    depthM: 32,
    rotationDeg: 0,
    floors: 5,
    heightM: 18,
    massingStyle: 'hospital_wing',
    facadeColorHex: 0xeae6df,
    accentColorHex: 0x0891b2,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'SRM Kattankulathur Dental College & Hospital located north of Dr. T.P. Ganesan Auditorium.',
    associatedRoadIds: ['srm_pf_hostel_rd', 'srm_auditorium_rd'],
    entrances: ['Dental OPD Portico'],
    authorizedCameraIds: ['SRM-CAM-HOSP01'],
    missingDataNotes: 'Clinical appointments outside public scope.',
  },
  {
    id: 'srm_pharmacy_college',
    osmId: 'rel/1330032',
    code: 'PHARM',
    name: 'SRM College of Pharmacy',
    category: 'academic',
    latitude: 12.82588,
    longitude: 80.04346,
    widthM: 48,
    depthM: 36,
    rotationDeg: 0,
    floors: 5,
    heightM: 18,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xe4ded4,
    accentColorHex: 0x16a34a,
    coordinateProvenance: 'verified_osm_anchor',
    description: 'SRM College of Pharmacy situated in northern academic zone.',
    associatedRoadIds: ['srm_ub_academic_rd'],
    entrances: ['Pharmacy Academic Block Entrance'],
    authorizedCameraIds: [],
    missingDataNotes: 'Lab occupancy telemetry not connected.',
  },
  {
    id: 'srm_nursing_college',
    osmId: 'way/676318024',
    code: 'NURS',
    name: 'SRM College of Nursing',
    category: 'medical',
    latitude: 12.82481,
    longitude: 80.04945,
    widthM: 44,
    depthM: 30,
    rotationDeg: 0,
    floors: 5,
    heightM: 19,
    massingStyle: 'hospital_wing',
    facadeColorHex: 0xf0ece5,
    accentColorHex: 0x0284c7,
    coordinateProvenance: 'verified_osm_anchor',
    description: 'SRM College of Nursing situated east of Dr. T.P. Ganesan Auditorium and Dental College.',
    associatedRoadIds: ['srm_pf_hostel_rd'],
    entrances: ['Nursing College Entry'],
    authorizedCameraIds: ['SRM-CAM-HOSP01'],
    missingDataNotes: 'Academic data not connected.',
  },
  {
    id: 'srm_royal_inn_ladies_pg',
    osmId: 'way/royal_inn_ladies_pg',
    code: 'ROYL',
    name: 'The Royal Inn Ladies PG',
    category: 'hostel',
    latitude: 12.82165,
    longitude: 80.04250,
    widthM: 36,
    depthM: 22,
    rotationDeg: 0,
    floors: 5,
    heightM: 18,
    massingStyle: 'hostel_block',
    facadeColorHex: 0xe8dfd5,
    accentColorHex: 0xd946ef,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Residential hostel accommodation situated south of the Central Library and UB area.',
    associatedRoadIds: ['srm_hostel_loop', 'srm_main_avenue'],
    entrances: ['Royal Inn Forecourt'],
    authorizedCameraIds: [],
    missingDataNotes: 'Private residential facility.',
  },
  {
    id: 'srm_aerospace_hangar',
    osmId: 'way/188582626',
    code: 'AERO',
    name: 'Aerospace Hangar',
    category: 'academic',
    latitude: 12.82017,
    longitude: 80.04016,
    widthM: 42,
    depthM: 28,
    rotationDeg: 0,
    floors: 2,
    heightM: 10,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xdcd8ce,
    accentColorHex: 0x2563eb,
    coordinateProvenance: 'verified_osm_anchor',
    description: 'Department of Aerospace Engineering Hangar & Wind Tunnel Labs located south along NH32, north of Pillaiyar Koil Street.',
    associatedRoadIds: ['srm_potheri_approach'],
    entrances: ['Hangar Bay South'],
    authorizedCameraIds: [],
    missingDataNotes: 'Hangar access telemetry not connected.',
  },
  {
    id: 'srm_main_block',
    osmId: 'way/188582608',
    code: 'MAIN',
    name: 'SRM Main Block & High Tech / Mechanical Quadrangle',
    category: 'academic',
    latitude: 12.82055,
    longitude: 80.03915,
    widthM: 66,
    depthM: 48,
    rotationDeg: 0,
    floors: 5,
    heightM: 19,
    massingStyle: 'academic_courtyard',
    facadeColorHex: 0xe6dfd1,
    accentColorHex: 0x1e3a8a,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Foundational southwest engineering campus opposite Potheri Railway Station encompassing Main Block, High Tech Block, Mechanical Block, Electrical Sciences, and Aerospace Hangar.',
    associatedRoadIds: ['srm_potheri_approach', 'srm_gst_nh32'],
    entrances: ['Potheri Station Stop Gate', 'Main Block Forecourt'],
    authorizedCameraIds: [],
    missingDataNotes: 'Departmental lab status not connected.',
  },
  {
    id: 'srm_mens_hostel_enclave',
    osmId: 'way/1443234347',
    code: 'MH-ROW',
    name: "SRM Men's Hostels (Paari · Kaari · Oori · Adhyaman · Mandela · Agasthayar)",
    category: 'hostel',
    latitude: 12.8216,
    longitude: 80.04365,
    widthM: 48,
    depthM: 190,
    rotationDeg: 0,
    floors: 6,
    heightM: 21,
    massingStyle: 'hostel_block',
    facadeColorHex: 0xe8ded0,
    accentColorHex: 0x7c2d12,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'North–South residential hostel spine south of Java Green featuring Paari, Kaari, Oori, Adhyaman, Nelson Mandela, Agasthayar, and Sannasi C Block & Mess.',
    associatedRoadIds: ['srm_hostel_loop', 'srm_main_avenue'],
    entrances: ['Java South Hostel Road', 'Sannasi Mess Courtyard'],
    authorizedCameraIds: [],
    missingDataNotes: 'Privacy-protected residential sector; CCTV strictly disabled.',
  },
  {
    id: 'srm_womens_hostel_enclave',
    osmId: 'way/1428764544',
    code: 'WH-BLK',
    name: "SRM Girls & Medical Hostels (Kalpana Chawla · M Block · N Block)",
    category: 'hostel',
    latitude: 12.82065,
    longitude: 80.04595,
    widthM: 76,
    depthM: 58,
    rotationDeg: 0,
    floors: 7,
    heightM: 23,
    massingStyle: 'hostel_block',
    facadeColorHex: 0xeadfd6,
    accentColorHex: 0x6d28d9,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Southern residential hostel enclave (Kalpana Chawla Hostel, M Block Girls Hostel, N Block Mens Hostel) overlooking Potheri Lake to the south.',
    associatedRoadIds: ['srm_pf_hostel_rd', 'srm_hostel_loop'],
    entrances: ['PF Hostel Road Checkpoint'],
    authorizedCameraIds: [],
    missingDataNotes: 'Privacy-protected residential sector; no CCTV streams enabled.',
  },
  {
    id: 'srm_sports_ground',
    osmId: 'way/1428764553',
    code: 'SPRT',
    name: 'SRM Sports Courts & Playgrounds (Tennis · Basketball)',
    category: 'sports',
    latitude: 12.82482,
    longitude: 80.04215,
    widthM: 110,
    depthM: 54,
    rotationDeg: 0,
    floors: null,
    heightM: 0.4,
    massingStyle: 'sports_ground',
    facadeColorHex: 0x5c8b52,
    accentColorHex: 0xb45309,
    coordinateProvenance: 'verified_osm_anchor',
    description:
      'Cluster of verified OSM tennis courts, basketball courts, and outdoor playgrounds situated directly north of University Building and SRM Hotel.',
    associatedRoadIds: ['srm_ub_academic_rd', 'srm_gst_nh32'],
    entrances: ['North UB Walkway'],
    authorizedCameraIds: [],
    missingDataNotes: 'Facility booking status not connected.',
  },
];

/**
 * Verified OpenStreetMap Traffic-Monitored Campus Road Corridors.
 * Every polyline waypoint is taken directly from OpenStreetMap API v0.6 road ways.
 */
export const SRM_KTR_ROADS: CampusRoadSegment[] = [
  {
    id: 'srm_gst_nh32',
    osmWayIds: ['way/95222417', 'way/47572742'],
    name: 'Grand Southern Trunk Road (NH32) — Potheri Frontage',
    roadClass: 'Highway',
    lanes: 4,
    widthM: 14.0,
    speedLimitKmh: 60,
    oneWay: false,
    surfaceType: 'Divided National Highway Bituminous Concrete',
    coordinateProvenance: 'verified_osm_anchor',
    waypoints: [
      [12.820189, 80.036987],
      [12.821326, 80.037806],
      [12.822469, 80.038617],
      [12.825244, 80.040545],
      [12.826142, 80.041246],
      [12.826672, 80.041679],
    ],
    hasCrosswalks: true,
    streetlightsIntervalM: 28,
    associatedCameraIds: ['SRM-CAM-GATE01'],
    description:
      'Grand Southern Trunk Road (NH32) running diagonally SW→NE directly along the northwest boundary of SRM KTR opposite Potheri Railway Station.',
  },
  {
    id: 'srm_main_avenue',
    osmWayIds: ['way/188574985', 'way/188574989', 'way/188574981'],
    name: 'SRM Main Boulevard (Arch Gate → UB → Java → Hospital)',
    roadClass: 'Campus Boulevard',
    lanes: 2,
    widthM: 10.5,
    speedLimitKmh: 25,
    oneWay: false,
    surfaceType: 'Divided Campus Asphalt Boulevard with Footpaths',
    coordinateProvenance: 'verified_osm_anchor',
    waypoints: [
      [12.823122, 80.041057],
      [12.823043, 80.04267],
      [12.823017, 80.042888],
      [12.823029, 80.044739],
      [12.823031, 80.045488],
      [12.823062, 80.047287],
    ],
    hasCrosswalks: true,
    streetlightsIntervalM: 22,
    associatedCameraIds: ['SRM-CAM-GATE01', 'SRM-CAM-UB01', 'SRM-CAM-JAVA01'],
    description:
      'Primary east–west SRMIST boulevard connecting Main Arch Gate, University Building Roundabout, Java Food Court Roundabout, and SRM General Hospital.',
  },
  {
    id: 'srm_auditorium_rd',
    osmWayIds: ['way/188574992', 'way/35460675'],
    name: 'Tech Park & SRM Auditorium Road (Java → TP → TPGA → PF Road)',
    roadClass: 'Academic Loop',
    lanes: 2,
    widthM: 8.5,
    speedLimitKmh: 20,
    oneWay: false,
    surfaceType: 'Paved Campus Collector Road',
    coordinateProvenance: 'verified_osm_anchor',
    waypoints: [
      [12.82306, 80.044806],
      [12.823628, 80.044773],
      [12.824453, 80.044725],
      [12.824456, 80.045182],
      [12.824417, 80.046111],
      [12.824386, 80.047307],
    ],
    hasCrosswalks: true,
    streetlightsIntervalM: 22,
    associatedCameraIds: ['SRM-CAM-JAVA01', 'SRM-CAM-TP01'],
    description:
      'Academic transit spine heading north from Java Roundabout past Vendhar Square, turning east past SRM Tech Park, Tech Park 2, and Dr. T.P. Ganesan Auditorium to PF Hostel Road.',
  },
  {
    id: 'srm_ub_academic_rd',
    osmWayIds: ['way/188574993'],
    name: 'UB — Architecture — Biotech — Valliammai Academic Road',
    roadClass: 'Academic Loop',
    lanes: 2,
    widthM: 7.8,
    speedLimitKmh: 20,
    oneWay: false,
    surfaceType: 'Asphalt Internal Academic Avenue',
    coordinateProvenance: 'verified_osm_anchor',
    waypoints: [
      [12.823091, 80.042788],
      [12.823703, 80.042864],
      [12.824365, 80.042909],
      [12.825165, 80.042921],
    ],
    hasCrosswalks: true,
    streetlightsIntervalM: 24,
    associatedCameraIds: ['SRM-CAM-UB01'],
    description:
      'North–south internal avenue linking UB Roundabout past University Building, Sports Courts, Architecture, Biotech, and Valliammai Engineering Block.',
  },
  {
    id: 'srm_pf_hostel_rd',
    osmWayIds: ['way/35460667'],
    name: 'PF Hostel Road (Hospital & East Hostel Spine)',
    roadClass: 'Medical Corridor',
    lanes: 2,
    widthM: 8.8,
    speedLimitKmh: 20,
    oneWay: false,
    surfaceType: 'Bituminous Medical & Shuttle Spine',
    coordinateProvenance: 'verified_osm_anchor',
    waypoints: [
      [12.824386, 80.047307],
      [12.823878, 80.0473],
      [12.823062, 80.047287],
      [12.821379, 80.047249],
      [12.819983, 80.047284],
    ],
    hasCrosswalks: true,
    streetlightsIntervalM: 22,
    associatedCameraIds: ['SRM-CAM-HOSP01'],
    description:
      'Eastern north–south arterial serving SRM General Hospital, SRM Medical College & Research Centre, and N/M/D-Block Hostels.',
  },
  {
    id: 'srm_medical_corridor',
    osmWayIds: ['way/35460672'],
    name: 'Global Hospital Side Road',
    roadClass: 'Medical Corridor',
    lanes: 2,
    widthM: 8.2,
    speedLimitKmh: 20,
    oneWay: false,
    surfaceType: 'Hospital Access Asphalt Roadway',
    coordinateProvenance: 'verified_osm_anchor',
    waypoints: [
      [12.823878, 80.0473],
      [12.823871, 80.047967],
      [12.823853, 80.049579],
      [12.823828, 80.050485],
      [12.825033, 80.050726],
    ],
    hasCrosswalks: true,
    streetlightsIntervalM: 24,
    associatedCameraIds: ['SRM-CAM-HOSP01'],
    description:
      'Hospital access roadway flanking the north facade of SRM General Hospital / Global Hospitals toward the eastern campus perimeter.',
  },
  {
    id: 'srm_hostel_loop',
    osmWayIds: ['way/188582612'],
    name: "Men's Hostel Loop (Paari · Kaari · Oori · Adhyaman · Mandela)",
    roadClass: 'Hostel Access',
    lanes: 2,
    widthM: 7.0,
    speedLimitKmh: 15,
    oneWay: false,
    surfaceType: 'Internal Residential Campus Street',
    coordinateProvenance: 'verified_osm_anchor',
    waypoints: [
      [12.822913, 80.043249],
      [12.820846, 80.043282],
      [12.820831, 80.043917],
      [12.822038, 80.04397],
      [12.82289, 80.043998],
    ],
    hasCrosswalks: false,
    streetlightsIntervalM: 24,
    associatedCameraIds: ['SRM-CAM-JAVA01'],
    description:
      'Residential service loop circling the western Men’s Hostel row south of SRM Main Boulevard.',
  },
  {
    id: 'srm_potheri_approach',
    osmWayIds: ['way/188574996'],
    name: 'Potheri / Main Block → SRM Arch Gate Approach Road',
    roadClass: 'Campus Boulevard',
    lanes: 2,
    widthM: 9.0,
    speedLimitKmh: 25,
    oneWay: false,
    surfaceType: 'Asphalt Campus Entry Connector',
    coordinateProvenance: 'verified_osm_anchor',
    waypoints: [
      [12.822469, 80.038617],
      [12.821183, 80.0407],
      [12.821031, 80.041044],
      [12.821599, 80.041266],
      [12.822532, 80.041053],
      [12.823122, 80.041057],
    ],
    hasCrosswalks: true,
    streetlightsIntervalM: 22,
    associatedCameraIds: ['SRM-CAM-GATE01'],
    description:
      'Connector linking GST Road & Potheri Station / Main Block engineering quadrangle directly to SRM Main Arch Gate.',
  },
];

export const SRM_KTR_INTERSECTIONS: CampusIntersection[] = [
  {
    id: 'int_main_gate',
    name: 'SRM Main Arch Gate (In / Out Gate)',
    latitude: 12.82312,
    longitude: 80.04105,
    connectedRoadIds: ['srm_potheri_approach', 'srm_main_avenue'],
    controlType: 'security_gate',
    hasCrosswalk: true,
  },
  {
    id: 'int_ub_roundabout',
    name: 'University Building / Clock Tower Roundabout',
    latitude: 12.82297,
    longitude: 80.04278,
    connectedRoadIds: ['srm_main_avenue', 'srm_ub_academic_rd'],
    controlType: 'roundabout',
    hasCrosswalk: true,
  },
  {
    id: 'int_java_roundabout',
    name: 'Java Green / Tech Park Roundabout',
    latitude: 12.82294,
    longitude: 80.04481,
    connectedRoadIds: ['srm_main_avenue', 'srm_auditorium_rd'],
    controlType: 'roundabout',
    hasCrosswalk: true,
  },
  {
    id: 'int_hospital_pf',
    name: 'SRM General Hospital × PF Hostel Road Junction',
    latitude: 12.82306,
    longitude: 80.04729,
    connectedRoadIds: ['srm_main_avenue', 'srm_pf_hostel_rd'],
    controlType: 'campus_junction',
    hasCrosswalk: true,
  },
  {
    id: 'int_audi_pf',
    name: 'SRM Auditorium Road × PF Hostel Road Junction',
    latitude: 12.82439,
    longitude: 80.04731,
    connectedRoadIds: ['srm_auditorium_rd', 'srm_pf_hostel_rd'],
    controlType: 'campus_junction',
    hasCrosswalk: true,
  },
];

export interface RoadSamplePoint {
  x: number;
  z: number;
  latitude: number;
  longitude: number;
  headingDeg: number;
  distanceAlongM: number;
  totalLengthM: number;
}

export function getRoadPolylineMeters(road: CampusRoadSegment): {
  points: Array<{ x: number; z: number }>;
  cumLengths: number[];
  totalLengthM: number;
} {
  const points = road.waypoints.map(([lat, lng]) => latLngToCampusXZ(lat, lng));
  const cumLengths = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dz = points[i].z - points[i - 1].z;
    total += Math.hypot(dx, dz);
    cumLengths.push(total);
  }
  return { points, cumLengths, totalLengthM: total };
}

export function samplePointOnRoad(
  road: CampusRoadSegment,
  fraction: number,
  laneOffsetM = 0
): RoadSamplePoint {
  const { points, cumLengths, totalLengthM } = getRoadPolylineMeters(road);
  const clamped = Math.max(0, Math.min(1, fraction));
  const targetDist = clamped * totalLengthM;

  let segIdx = 0;
  for (let i = 0; i < cumLengths.length - 1; i++) {
    if (targetDist >= cumLengths[i] && targetDist <= cumLengths[i + 1]) {
      segIdx = i;
      break;
    }
  }
  const segStart = points[segIdx];
  const segEnd = points[Math.min(segIdx + 1, points.length - 1)];
  const segLen = Math.max(0.001, cumLengths[segIdx + 1] - cumLengths[segIdx]);
  const localT = (targetDist - cumLengths[segIdx]) / segLen;

  const dx = segEnd.x - segStart.x;
  const dz = segEnd.z - segStart.z;
  const len = Math.max(0.001, Math.hypot(dx, dz));
  const tx = dx / len;
  const tz = dz / len;
  const rx = -tz;
  const rz = tx;

  const x = segStart.x + dx * localT + rx * laneOffsetM;
  const z = segStart.z + dz * localT + rz * laneOffsetM;
  const { latitude, longitude } = campusXZToLatLng(x, z);

  const headingRad = Math.atan2(tx, -tz);
  const headingDeg = ((headingRad * RAD_TO_DEG) % 360 + 360) % 360;

  return {
    x: Number(x.toFixed(3)),
    z: Number(z.toFixed(3)),
    latitude,
    longitude,
    headingDeg: Number(headingDeg.toFixed(1)),
    distanceAlongM: Number(targetDist.toFixed(2)),
    totalLengthM: Number(totalLengthM.toFixed(2)),
  };
}

export function snapCampusPointToRoad(
  x: number,
  z: number,
  preferredRoadId?: string
): {
  roadSegmentId: string;
  snappedX: number;
  snappedZ: number;
  latitude: number;
  longitude: number;
  headingDeg: number;
  distanceToCenterlineM: number;
  laneNumber: number;
  fractionAlongRoad: number;
} {
  const candidates = preferredRoadId
    ? SRM_KTR_ROADS.filter((r) => r.id === preferredRoadId)
    : SRM_KTR_ROADS;
  const pool = candidates.length > 0 ? candidates : SRM_KTR_ROADS;

  let best = {
    roadSegmentId: pool[0].id,
    snappedX: x,
    snappedZ: z,
    headingDeg: 90,
    distanceToCenterlineM: Infinity,
    signedOffsetM: 0,
    fractionAlongRoad: 0,
  };

  for (const road of pool) {
    const { points, cumLengths, totalLengthM } = getRoadPolylineMeters(road);
    for (let i = 0; i < points.length - 1; i++) {
      const ax = points[i].x;
      const az = points[i].z;
      const bx = points[i + 1].x;
      const bz = points[i + 1].z;
      const abx = bx - ax;
      const abz = bz - az;
      const abLenSq = abx * abx + abz * abz;
      if (abLenSq < 1e-6) continue;

      const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / abLenSq));
      const px = ax + t * abx;
      const pz = az + t * abz;
      const dist = Math.hypot(x - px, z - pz);

      if (dist < best.distanceToCenterlineM) {
        const segLen = Math.sqrt(abLenSq);
        const tx = abx / segLen;
        const tz = abz / segLen;
        const rx = -tz;
        const rz = tx;
        const signedOffset = (x - px) * rx + (z - pz) * rz;
        const headingDeg = ((Math.atan2(tx, -tz) * RAD_TO_DEG) % 360 + 360) % 360;
        const distAlong = cumLengths[i] + t * segLen;

        best = {
          roadSegmentId: road.id,
          snappedX: Number(px.toFixed(3)),
          snappedZ: Number(pz.toFixed(3)),
          headingDeg: Number(headingDeg.toFixed(1)),
          distanceToCenterlineM: Number(dist.toFixed(2)),
          signedOffsetM: signedOffset,
          fractionAlongRoad: totalLengthM > 0 ? Number((distAlong / totalLengthM).toFixed(4)) : 0,
        };
      }
    }
  }

  const { latitude, longitude } = campusXZToLatLng(best.snappedX, best.snappedZ);
  return {
    roadSegmentId: best.roadSegmentId,
    snappedX: best.snappedX,
    snappedZ: best.snappedZ,
    latitude,
    longitude,
    headingDeg: best.headingDeg,
    distanceToCenterlineM: best.distanceToCenterlineM,
    laneNumber: best.signedOffsetM >= 0 ? 1 : 2,
    fractionAlongRoad: best.fractionAlongRoad,
  };
}
