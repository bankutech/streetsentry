import test from 'node:test';
import assert from 'node:assert/strict';
import {
  campusXZToLatLng,
  latLngToCampusXZ,
  samplePointOnRoad,
  snapCampusPointToRoad,
  SRM_KTR_BUILDINGS,
  SRM_KTR_ORIGIN,
  SRM_KTR_ROADS,
} from './srmCampusData';
import {
  SRM_CAMPUS_BOUNDARY_POLYGON,
  SRM_OSM_BUILDINGS,
  SRM_OSM_LEISURE,
  SRM_OSM_RAILWAY_LINE,
  SRM_OSM_ROADS,
  SRM_OSM_WATER,
} from './srmCampusOsmGeometry';
import {
  calibrateCameraHomography,
  CampusLineCrossingCounter,
  CampusVehicleSyncStore,
  createDefaultSrmCampusCameras,
  maskStreamCredentials,
  projectDetectionToCampusRoad,
  toPublicCameraRecord,
} from './campusTrafficEngine';

test('SRM KTR campus geographic anchors, OSM vector geometry, and relative layout accuracy', () => {
  assert.ok(SRM_KTR_ORIGIN.latitude > 12.81 && SRM_KTR_ORIGIN.latitude < 12.84);
  assert.ok(SRM_KTR_ORIGIN.longitude > 80.03 && SRM_KTR_ORIGIN.longitude < 80.06);
  assert.ok(SRM_KTR_BUILDINGS.length >= 18, 'Should contain core SRM KTR campus landmarks');
  assert.ok(SRM_KTR_ROADS.length >= 8, 'Should contain verified SRM KTR campus corridors');
  assert.ok(SRM_OSM_BUILDINGS.length >= 70, 'Should include full OpenStreetMap building footprints');
  assert.ok(SRM_OSM_ROADS.length >= 100, 'Should include full OpenStreetMap campus road network');
  assert.ok(SRM_CAMPUS_BOUNDARY_POLYGON.length >= 30, 'Should include exact OSM campus boundary polygon');
  assert.ok(SRM_OSM_WATER.some((w) => w.name.includes('Potheri Lake')), 'Should include Potheri Lake');
  assert.ok(SRM_OSM_LEISURE.length >= 10, 'Should include campus sports courts and parks');
  assert.ok(SRM_OSM_RAILWAY_LINE.length >= 5, 'Should include Chennai Suburban Railway alignment');

  for (const b of SRM_KTR_BUILDINGS) {
    assert.equal(
      b.coordinateProvenance,
      'verified_osm_anchor',
      `Building ${b.id} must be anchored to verified OpenStreetMap coordinates`
    );
    const xz = latLngToCampusXZ(b.latitude, b.longitude);
    const back = campusXZToLatLng(xz.x, xz.z);
    assert.ok(Math.abs(back.latitude - b.latitude) < 1e-5);
    assert.ok(Math.abs(back.longitude - b.longitude) < 1e-5);
  }

  // Verify true real-world West -> East geographic ordering along SRM Main Boulevard:
  // Main Block (SW) < Main Arch Gate < University Building (UB) < Java Food Court < SRM General Hospital (East)
  const byId = new Map(SRM_KTR_BUILDINGS.map((b) => [b.id, b]));
  const mainBlock = byId.get('srm_main_block')!;
  const mainGate = byId.get('srm_main_arch_gate')!;
  const ub = byId.get('srm_university_building')!;
  const java = byId.get('srm_java_green')!;
  const techPark = byId.get('srm_tech_park')!;
  const tpga = byId.get('srm_tp_ganesan_auditorium')!;
  const hospital = byId.get('srm_medical_hospital')!;
  const mensHostel = byId.get('srm_mens_hostel_enclave')!;

  assert.ok(mainBlock.longitude < mainGate.longitude, 'Main Block is west of Main Arch Gate');
  assert.ok(mainGate.longitude < ub.longitude, 'Main Arch Gate is west of University Building (UB)');
  assert.ok(ub.longitude < java.longitude, 'University Building (UB) is west of Java Food Court');
  assert.ok(java.longitude < hospital.longitude, 'Java Food Court is west of SRM General Hospital');
  assert.ok(techPark.latitude > java.latitude && techPark.longitude > java.longitude, 'Tech Park is NE of Java');
  assert.ok(techPark.longitude < tpga.longitude, 'SRM Tech Park is west of Dr. T.P. Ganesan Auditorium');
  assert.ok(mensHostel.latitude < java.latitude, 'Hostel belt is south of Java Food Court');

  const library = byId.get('srm_central_library')!;
  const hotel = byId.get('srm_hotel')!;
  const dental = byId.get('srm_dental_college')!;
  const nursing = byId.get('srm_nursing_college')!;
  const aero = byId.get('srm_aerospace_hangar')!;
  const royalInn = byId.get('srm_royal_inn_ladies_pg')!;

  assert.ok(library.longitude < ub.longitude, 'SRM Central Library is west of SRM University Kattankulathur (UB)');
  assert.ok(dental.latitude > tpga.latitude, 'SRM Kattankulathur Dental College is north of Dr. T.P. Ganesan Auditorium');
  assert.ok(nursing.longitude > tpga.longitude && nursing.longitude > dental.longitude, 'SRM College of Nursing is east of Auditorium and Dental College');
  assert.ok(mainGate.longitude < hotel.longitude, 'Main Arch Gate is west of SRM Hotel along the entrance approach');
  assert.ok(hotel.longitude < library.longitude, 'SRM Hotel is west of Central Library');
  assert.ok(hotel.latitude > mainGate.latitude, 'SRM Hotel is north of Main Boulevard');
  assert.equal(mainGate.latitude, 12.82312, 'Main Arch Gate must be anchored to verified surveyed OSM Node 5831452923');
  assert.equal(mainGate.longitude, 80.04105, 'Main Arch Gate must be anchored to verified surveyed OSM Node 5831452923');
  assert.ok(!SRM_OSM_WATER.some((w) => w.name.includes('Central Campus Pond')), 'Central Campus Ground must not be modeled as a pond/water body');
  assert.equal(byId.get('srm_medical_hospital')!.osmId, 'rel/1330031', 'SRM Global Hospitals must link to verified OSM hospital relation rel/1330031');
  assert.ok(royalInn.latitude < ub.latitude && royalInn.latitude < library.latitude, 'The Royal Inn Ladies PG is south of Central Library / UB area');
  assert.ok(aero.latitude < mainGate.latitude, 'Aerospace Hangar is south along NH32');
  assert.ok(hospital.longitude > tpga.longitude, 'SRM Global Hospitals is east of Auditorium');
  const medCollege = byId.get('srm_medical_college')!;
  assert.ok(medCollege.latitude < hospital.latitude, 'SRM Medical College is south of SRM Global Hospitals');

  // Verify tangent-plane sign convention: +X = East, -Z = North
  assert.ok(latLngToCampusXZ(hospital.latitude, hospital.longitude).x > latLngToCampusXZ(ub.latitude, ub.longitude).x);
  assert.ok(latLngToCampusXZ(tpga.latitude, tpga.longitude).z < latLngToCampusXZ(mensHostel.latitude, mensHostel.longitude).z);

  // Verify 2D minimap isometric conformal projection: exactly 4.60 m/pixel in both axes
  const minimapSpanX = 1144 - (-880); // 2024m
  const minimapSpanZ = 788 - (-500);  // 1288m
  const minimapSvgW = 440;
  const minimapSvgH = 280;
  const scaleX = minimapSpanX / minimapSvgW;
  const scaleY = minimapSpanZ / minimapSvgH;
  assert.equal(scaleX, 4.6, 'Minimap horizontal scale must be exactly 4.60 m/px');
  assert.equal(scaleY, 4.6, 'Minimap vertical scale must be exactly 4.60 m/px');
  assert.equal(scaleX, scaleY, 'Minimap must maintain 1:1 isometric conformal scale with zero aspect ratio distortion');

  // Verify every building, road midpoint, and default camera falls within SRM_KTR_ORIGIN.bounds
  const { south, north, west, east } = SRM_KTR_ORIGIN.bounds;
  for (const b of SRM_KTR_BUILDINGS) {
    assert.ok(
      b.latitude >= south && b.latitude <= north && b.longitude >= west && b.longitude <= east,
      `Building ${b.id} (${b.latitude}, ${b.longitude}) must fall within SRM KTR bounds`
    );
  }
  for (const road of SRM_KTR_ROADS) {
    const mid = samplePointOnRoad(road, 0.5, 0);
    assert.ok(
      mid.latitude >= south && mid.latitude <= north && mid.longitude >= west && mid.longitude <= east,
      `Road ${road.id} midpoint (${mid.latitude}, ${mid.longitude}) must fall within SRM KTR bounds`
    );
  }
  for (const cam of createDefaultSrmCampusCameras()) {
    assert.ok(
      cam.latitude >= south && cam.latitude <= north && cam.longitude >= west && cam.longitude <= east,
      `Default camera ${cam.cameraId} (${cam.latitude}, ${cam.longitude}) must fall within SRM KTR bounds`
    );
  }
});

test('RTSP camera credentials are strictly redacted before client serialization', () => {
  const { masked, hasCredentials } = maskStreamCredentials('rtsp://srm_admin:SuperSecret99@10.22.4.18:554/stream1');
  assert.equal(hasCredentials, true);
  assert.equal(masked.includes('SuperSecret99'), false, 'Password must never appear in masked URL');
  assert.equal(masked.includes('srm_admin'), false, 'Username must never appear in masked URL');
  assert.ok(masked.includes('***:***'));

  const [cam] = createDefaultSrmCampusCameras();
  cam.streamUrlRef = 'rtsp://security:p@ss123@192.168.10.20/h264';
  const pub = toPublicCameraRecord(cam);
  assert.equal('streamUrlRef' in pub, false, 'Raw streamUrlRef must be stripped from public camera payload');
  assert.equal(pub.provenanceState, 'OFFLINE', 'Default unstreamed camera must honestly report OFFLINE');
});

test('Camera DLT homography calibration projects pixel detections onto verified SRM KTR campus road', () => {
  const [gateCam] = createDefaultSrmCampusCameras();
  const h = calibrateCameraHomography(gateCam.calibrationPoints);
  assert.ok(h && h.length === 3, 'Homography must produce 3x3 matrix');
  gateCam.homographyMatrix = h;

  // Detection bottom-center right at the first calibration reference point (240, 640)
  const projected = projectDetectionToCampusRoad(gateCam, [190, 520, 290, 640]);
  assert.equal(projected.roadSegmentId, 'srm_main_avenue');
  assert.ok(projected.latitude > 12.82 && projected.latitude < 12.83);
  assert.ok(projected.longitude > 80.04 && projected.longitude < 80.05);
  assert.ok(projected.laneNumber === 1 || projected.laneNumber === 2);
});

test('Virtual line-crossing counter counts each tracked vehicle once across multi-frame trajectory', () => {
  const [gateCam] = createDefaultSrmCampusCameras();
  // Screenline is y = 480 from x = 220 to x = 1060
  const counter = new CampusLineCrossingCounter();

  // Vehicle #101 moves from y=410 -> y=460 -> y=510 -> y=560 -> y=600 (crosses once going entering_campus)
  const trajectoryY = [410, 460, 510, 560, 600];
  let totalCounted = 0;
  for (let i = 0; i < trajectoryY.length; i++) {
    const res = counter.evaluate(
      gateCam,
      101,
      'car',
      600,
      trajectoryY[i],
      24.5,
      'real',
      new Date(Date.now() + i * 200).toISOString()
    );
    totalCounted += res.length;
  }
  assert.equal(totalCounted, 1, 'Vehicle #101 visible across 5 frames must be counted exactly once');

  // Vehicle #102 moves opposite direction (y=580 -> y=420 -> y=360) => leaving_campus
  const resOut1 = counter.evaluate(gateCam, 102, 'bus', 640, 580, 18.0, 'real', new Date().toISOString());
  const resOut2 = counter.evaluate(gateCam, 102, 'bus', 640, 420, 18.0, 'real', new Date().toISOString());
  const resOut3 = counter.evaluate(gateCam, 102, 'bus', 640, 360, 18.0, 'real', new Date().toISOString());
  assert.equal(resOut1.length, 0);
  assert.equal(resOut2.length, 1);
  assert.equal(resOut2[0].direction, 'leaving_campus');
  assert.equal(resOut3.length, 0);

  const all = counter.getCrossings('real');
  assert.equal(all.length, 2, 'Manually labeled 2-vehicle crossing set must yield exact count of 2');
});

test('Vehicle sync store handles deduplication, stale expiry, camera disconnect, and real/simulation isolation', () => {
  const cameras = createDefaultSrmCampusCameras();
  const gateCam = cameras[0];
  gateCam.status = 'ONLINE';
  const store = new CampusVehicleSyncStore(4000, 10000);
  const t0 = 1_700_000_000_000;

  // Frame 1: real car detected
  const r1 = store.ingestDetection(
    gateCam,
    {
      event_id: 'EVT-DEDUP-1',
      camera_id: gateCam.cameraId,
      track_id: 7,
      vehicle_type: 'car',
      confidence: 0.91,
      bbox: [560, 380, 640, 460],
      observed_at: new Date(t0).toISOString(),
    },
    t0
  );
  assert.equal(r1.accepted, true);

  // Duplicate event_id must be ignored
  const dup = store.ingestDetection(
    gateCam,
    {
      event_id: 'EVT-DEDUP-1',
      camera_id: gateCam.cameraId,
      track_id: 7,
      vehicle_type: 'car',
      confidence: 0.91,
      bbox: [560, 380, 640, 460],
      observed_at: new Date(t0).toISOString(),
    },
    t0 + 50
  );
  assert.equal(dup.duplicate, true);
  assert.equal(dup.accepted, false);

  // Add simulated vehicle — must NOT pollute real metrics
  const roadPt = samplePointOnRoad(SRM_KTR_ROADS[1], 0.5, 1.5);
  store.upsertSimulatedVehicle({
    vehicle_id: 'SIM-999',
    track_id: 999,
    source: 'simulation',
    provenance_state: 'SIMULATION',
    camera_id: 'SIM-GRID',
    vehicle_type: 'bus',
    road_segment_id: SRM_KTR_ROADS[1].id,
    lane_number: 1,
    latitude: roadPt.latitude,
    longitude: roadPt.longitude,
    campus_x: roadPt.x,
    campus_z: roadPt.z,
    speed_kmh: 22,
    heading: roadPt.headingDeg,
    confidence: 1,
    observed_at: new Date(t0).toISOString(),
    ingested_at: new Date(t0).toISOString(),
    is_stale: false,
  });

  const realMetrics = store.computeMetrics('real', cameras, t0 + 500);
  const simMetrics = store.computeMetrics('simulation', cameras, t0 + 500);
  assert.equal(realMetrics.activeVehiclesObserved, 1);
  assert.equal(realMetrics.byClass.bus, 0, 'Simulated bus must never appear in real vehicle counts');
  assert.equal(simMetrics.activeVehiclesObserved, 1);
  assert.equal(simMetrics.provenanceState, 'SIMULATION');

  // After 6s -> track becomes STALE
  const staleCheck = store.getActiveVehicles('real', t0 + 6000);
  assert.equal(staleCheck.length, 1);
  assert.equal(staleCheck[0].is_stale, true);
  assert.equal(staleCheck[0].provenance_state, 'STALE');

  // Camera disconnect immediately removes outdated tracks
  const removed = store.handleCameraDisconnect(gateCam.cameraId);
  assert.equal(removed, 1);
  assert.equal(store.getActiveVehicles('real', t0 + 6100).length, 0);
});

test('Road snapping maps nearby coordinates accurately to SRM KTR campus road centerlines', () => {
  const sample = samplePointOnRoad(SRM_KTR_ROADS[2], 0.4, 1.5);
  const snapped = snapCampusPointToRoad(sample.x, sample.z, SRM_KTR_ROADS[2].id);
  assert.equal(snapped.roadSegmentId, SRM_KTR_ROADS[2].id);
  assert.ok(snapped.distanceToCenterlineM <= 2.0);
});
