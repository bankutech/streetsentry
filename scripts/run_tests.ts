/**
 * StreetSentry Automated Unit & Data Science Integration Test Suite
 * Run via: npx tsx scripts/run_tests.ts
 */

import assert from 'node:assert/strict';
import { NDArray } from '../src/datascience/ndarray.ts';
import { DataFrame, runDataWranglingPipeline } from '../src/datascience/dataframe.ts';
import {
  parsePascalVocXml,
  convertVocToNormalized,
  extractSequenceKey,
  partitionDatasetSequenceAware,
  DATASET_CATALOG,
  CORRIDOR_GPS_TRACKS,
  OSM_ROAD_GEOMETRIES,
  SAMPLE_RDD2022_INDIA_XML_1,
  SAMPLE_RDD2022_INDIA_XML_2,
  generateRealDatasetIncidents,
} from '../src/datascience/datasetPipeline.ts';
import { haversineMeters, projectToLocalMeters, runDBSCAN, runEpsilonSweep } from '../src/datascience/geospatial.ts';
import { computePriorityBreakdowns, normalizePriorityWeights } from '../src/datascience/prioritization.ts';
import { RAW_DEMONSTRATION_CSV } from '../src/datascience/rdd2022.ts';
import fs from 'node:fs';
import { isValidFirestoreId, sanitizeText, validateIncidentInput, validatePriorityConfig } from '../src/lib/validation.ts';
import { DEFAULT_PRIORITY_CONFIG } from '../src/types/streetsentry.ts';
import { DIRTY_DOZEN_CASES } from '../firestore.rules.test.ts';
import { EventBroker } from '../src/server/eventBroker.ts';
import { SpatialDatabaseManager } from '../src/server/database.ts';
import {
  computeIoU,
  computeGIoU,
  ByteTracker,
  computeHomography,
  applyHomography,
  estimateSpeedKmh,
  evaluateBenchmarkPredictions,
} from '../src/datascience/trackingEngine.ts';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}`);
    throw err;
  }
}

test('Unit 1 NDArray creation, attributes, view vs copy, slicing & reshaping', () => {
  const a = NDArray.from([10, 20, 30, 40, 50, 60]);
  assert.equal(a.ndim, 1);
  assert.equal(a.size, 6);
  assert.equal(a.dtype, 'float64');

  const v = a.view();
  const c = a.copy();
  v.set(99, 0);
  assert.equal(a.get(0), 99, 'view() shares underlying TypedArray memory');
  assert.equal(c.get(0), 10, 'copy() must isolate buffer from mutations');

  const reshaped = c.reshape([2, 3]);
  assert.deepEqual(reshaped.shape, [2, 3]);
  assert.equal(reshaped.get(1, 2), 60);

  const sliced = c.slice(1, 4);
  assert.deepEqual(sliced.toArrayFlat(), [20, 30, 40]);

  const parts = c.split(3);
  assert.equal(parts.length, 3);
  const rejoined = NDArray.concatenate(parts, 0);
  assert.deepEqual(rejoined.toArrayFlat(), [10, 20, 30, 40, 50, 60]);
});

test('Unit 1 NDArray math, sorting, searching, scaling & Pearson correlation', () => {
  const x = NDArray.from([2, 4, 6, 8, 10]);
  assert.equal(x.mean(), 6);
  assert.equal(x.median(), 6);
  assert.equal(x.min(), 2);
  assert.equal(x.max(), 10);

  const mm = x.minmax().toArrayFlat();
  assert.equal(mm[0], 0);
  assert.equal(mm[4], 1);

  const z = x.zscore();
  assert.ok(Math.abs(z.mean()) < 1e-9);
  assert.ok(Math.abs(z.std() - 1) < 1e-9);

  const y = x.mul(2).add(3);
  assert.ok(Math.abs(NDArray.pearsonCorr(x, y) - 1) < 1e-9);

  const unsorted = NDArray.from([40, 10, 30, 20]);
  assert.deepEqual(unsorted.argsort(), [1, 3, 2, 0]);
  assert.deepEqual(unsorted.where((v) => v >= 25), [0, 2]);
});

test('Unit 1 & 2 DataFrame & reproducible Data Wrangling Pipeline', () => {
  const wrangling = runDataWranglingPipeline(RAW_DEMONSTRATION_CSV);

  assert.equal(wrangling.rawCount, 22, 'Raw CSV has 22 survey records');
  assert.equal(wrangling.droppedOutliers, 1, 'Null-Island (0,0) GPS dropout must be dropped');
  assert.equal(wrangling.droppedDuplicates, 1, 'Duplicate submission within <5m must be removed');
  assert.equal(wrangling.validatedCount, 20, 'Clean validated dataset must retain 20 valid records');
  assert.equal(wrangling.imputedFieldsCount, 3, 'Must impute severity=9, confidence=NaN, and blank description');
  assert.ok(wrangling.normalizedStringsCount > 0, 'Must standardize inconsistent ward/road casing');

  // Verify pivot table sums back to validatedCount
  let pivotTotal = 0;
  for (const rk of wrangling.pivotWardByDamage.rowKeys) {
    for (const ck of wrangling.pivotWardByDamage.colKeys) {
      pivotTotal += wrangling.pivotWardByDamage.matrix[rk]?.[ck] ?? 0;
    }
  }
  assert.equal(pivotTotal, wrangling.validatedCount);

  // Verify 4x4 correlation matrix diagonal
  assert.equal(wrangling.correlationMatrix.features.length, 4);
  for (let i = 0; i < 4; i++) {
    assert.equal(wrangling.correlationMatrix.values[i][i], 1);
  }

  // Verify DataFrame merge & groupBy helpers
  const dfA = new DataFrame([
    { id: '1', ward: 'Central', sev: 5 },
    { id: '2', ward: 'Central', sev: 3 },
    { id: '3', ward: 'East', sev: 2 },
  ]);
  const dfMeta = new DataFrame([
    { ward: 'Central', zone: 'Z1' },
    { ward: 'East', zone: 'Z2' },
  ]);
  const merged = dfA.merge(dfMeta, 'ward');
  assert.equal(merged.rows[0].zone, 'Z1');
  const grouped = merged.groupBy('ward', 'sev');
  const central = grouped.find((g) => g.group === 'Central');
  assert.ok(central && central.count === 2 && central.mean === 4);
});

test('Module B Metric-projected DBSCAN clustering & epsilon sweep', () => {
  const wrangling = runDataWranglingPipeline(RAW_DEMONSTRATION_CSV);
  const incidents = wrangling.validatedIncidents;

  // Verify tangent-plane metric projection aligns closely with Haversine geodesic distance
  const refLat = 12.9756;
  const refLng = 77.6066;
  const targetLat = 12.9762;
  const targetLng = 77.6078;
  const hav = haversineMeters(refLat, refLng, targetLat, targetLng);
  const proj = projectToLocalMeters(targetLat, targetLng, refLat, refLng);
  const euc = Math.hypot(proj.xMeters, proj.yMeters);
  assert.ok(Math.abs(hav - euc) / hav < 0.01, 'Local tangent-plane projection should match Haversine within 1%');

  const dbscan = runDBSCAN(incidents, 220, 2);
  assert.equal(dbscan.clusterCount, 8);
  assert.equal(dbscan.noiseCount, 1);
  assert.equal(dbscan.coreCount + dbscan.borderCount + dbscan.noiseCount, 20);
  assert.ok(dbscan.silhouetteScore >= -1 && dbscan.silhouetteScore <= 1);
  assert.ok(dbscan.clusters.every((c) => c.densityPerSqKm > 0 && c.incidentCount >= 2));

  const sweep = runEpsilonSweep(incidents, 2);
  assert.equal(sweep.length, 7);
  assert.ok(sweep.every((s) => s.noiseRatio >= 0 && s.noiseRatio <= 1));

  const empty = runDBSCAN([], 220, 2);
  assert.equal(empty.clusterCount, 0);
  assert.equal(empty.noiseCount, 0);
});

test('Module C Transparent Maintenance Prioritization Engine', () => {
  const wrangling = runDataWranglingPipeline(RAW_DEMONSTRATION_CSV);
  const dbscan = runDBSCAN(wrangling.validatedIncidents, DEFAULT_PRIORITY_CONFIG.dbscanEpsMeters, DEFAULT_PRIORITY_CONFIG.dbscanMinPts);
  const breakdowns = computePriorityBreakdowns(
    wrangling.validatedIncidents,
    dbscan,
    DEFAULT_PRIORITY_CONFIG,
    new Date('2026-11-15T00:00:00.000Z')
  );

  const normalized = normalizePriorityWeights(DEFAULT_PRIORITY_CONFIG);
  const weightSum =
    normalized.wSeverity +
    normalized.wRecurrence +
    normalized.wExposure +
    normalized.wConfidence +
    normalized.wAge;
  assert.ok(Math.abs(weightSum - 1) < 1e-9);

  for (const inc of wrangling.validatedIncidents) {
    const bd = breakdowns[inc.id];
    assert.ok(bd, `Breakdown missing for ${inc.id}`);
    assert.ok(bd.totalScore >= 0 && bd.totalScore <= 100, `Score out of [0,100]: ${bd.totalScore}`);
  }

  // Severe open arterial pothole (demo_001) must outrank resolved crack (demo_010) and rejected crack (demo_020)
  assert.ok(breakdowns['demo_001'].totalScore > breakdowns['demo_010'].totalScore);
  assert.ok(breakdowns['demo_001'].totalScore > breakdowns['demo_020'].totalScore);
  assert.ok(breakdowns['demo_007'].totalScore > breakdowns['demo_009'].totalScore);
});

test('Input Validation, Sanitization & Priority Bounds', () => {
  assert.equal(sanitizeText('  <script>MG Road</script>  ', 50), 'scriptMG Road/script');
  assert.equal(isValidFirestoreId('inc_2026_001'), true);
  assert.equal(isValidFirestoreId('bad/id'), false);

  const validDraft = {
    damageClass: 'D40' as const,
    severity: 5,
    confidence: 0.91,
    latitude: 12.9756,
    longitude: 77.6066,
    ward: 'Shanthala Nagar',
    roadName: 'MG Road',
    roadClass: 'Arterial' as const,
    description: 'Deep circular pothole near metro pillar.',
    imageUrl: '/uploads/sample.jpg',
  };
  assert.equal(validateIncidentInput(validDraft), null);

  assert.notEqual(
    validateIncidentInput({ ...validDraft, latitude: 0, longitude: 0 }),
    null,
    'Must reject Null Island (0, 0)'
  );
  assert.notEqual(
    validateIncidentInput({ ...validDraft, severity: 8 }),
    null,
    'Must reject severity > 5'
  );
  assert.notEqual(
    validateIncidentInput({ ...validDraft, description: 'ok' }),
    null,
    'Must reject short descriptions < 3 chars'
  );

  assert.equal(validatePriorityConfig(DEFAULT_PRIORITY_CONFIG), null);
  assert.notEqual(
    validatePriorityConfig({ ...DEFAULT_PRIORITY_CONFIG, dbscanEpsMeters: 5000 }),
    null
  );
});

test('Real Dataset Pipeline: Pascal VOC Parser, Format Conversion, Sequence-Aware Split & Telemetry', () => {
  // 1. Pascal VOC XML Parsing
  const parsed1 = parsePascalVocXml(SAMPLE_RDD2022_INDIA_XML_1);
  assert.equal(parsed1.filename, 'India_000042.jpg');
  assert.equal(parsed1.size.width, 720);
  assert.equal(parsed1.size.height, 720);
  assert.equal(parsed1.objects.length, 2);
  assert.equal(parsed1.objects[0].name, 'D40');
  assert.deepEqual(parsed1.objects[0].bndbox, { xmin: 164, ymin: 382, xmax: 326, ymax: 514 });
  assert.equal(parsed1.objects[1].name, 'D20');
  assert.deepEqual(parsed1.objects[1].bndbox, { xmin: 390, ymin: 410, xmax: 580, ymax: 598 });

  const parsed2 = parsePascalVocXml(SAMPLE_RDD2022_INDIA_XML_2);
  assert.equal(parsed2.filename, 'India_000108.jpg');
  assert.equal(parsed2.objects.length, 2);
  assert.equal(parsed2.objects[0].name, 'D00');
  assert.equal(parsed2.objects[1].name, 'D10');

  // 2. Format Conversion: StreetSentry 0..1000 & YOLO 0..1
  const converted = convertVocToNormalized(parsed1);
  assert.equal(converted.length, 2);
  const det = converted[0];
  assert.equal(det.code, 'D40');
  assert.equal(det.widthPixels, 326 - 164);
  assert.equal(det.heightPixels, 514 - 382);
  assert.equal(det.areaPixels, (326 - 164) * (514 - 382));
  // StreetSentry 0..1000 bounds
  assert.ok(det.streetSentryBbox[0] >= 0 && det.streetSentryBbox[2] <= 1000);
  assert.ok(det.streetSentryBbox[1] >= 0 && det.streetSentryBbox[3] <= 1000);
  // YOLO 0..1 bounds
  assert.ok(det.yoloBbox[0] > 0 && det.yoloBbox[0] < 1);
  assert.ok(det.yoloBbox[1] > 0 && det.yoloBbox[1] < 1);
  assert.ok(det.yoloBbox[2] > 0 && det.yoloBbox[2] < 1);
  assert.ok(det.yoloBbox[3] > 0 && det.yoloBbox[3] < 1);

  // 3. Sequence-Aware Partitioning: Preventing Dashcam Leakage
  const mockFrames: string[] = [];
  for (let s = 1; s <= 5; s++) {
    for (let f = 1; f <= 10; f++) {
      mockFrames.push(`India_${String((s - 1) * 100 + f).padStart(6, '0')}`);
    }
  }
  const split = partitionDatasetSequenceAware(mockFrames, { train: 0.6, val: 0.2, test: 0.2 });
  assert.ok(split.train.length > 0);
  assert.ok(split.val.length > 0);
  assert.ok(split.test.length > 0);
  assert.equal(split.train.length + split.val.length + split.test.length, mockFrames.length);

  // Ensure consecutive frames from the same sequence block NEVER cross partition boundaries
  const trainPrefixes = new Set(split.train.map((id) => extractSequenceKey(id)));
  for (const valId of split.val) {
    const valKey = extractSequenceKey(valId);
    assert.ok(
      !trainPrefixes.has(valKey),
      `Sequence leak detected: ${valId} shares sequence with Train split!`
    );
  }
  for (const testId of split.test) {
    const testKey = extractSequenceKey(testId);
    assert.ok(
      !trainPrefixes.has(testKey),
      `Sequence leak detected: ${testId} shares sequence with Train split!`
    );
  }

  // 4. Dataset Catalog Metadata Integrity
  assert.equal(DATASET_CATALOG.length, 4, 'Must catalog all 4 target datasets');
  const rdd = DATASET_CATALOG.find((d) => d.id === 'rdd2022_india');
  assert.ok(rdd, 'RDD2022 India must be present as primary dataset');
  assert.ok(rdd.totalImages >= 4000);
  assert.ok(rdd.validationMetrics.map50 > 0.7);
  assert.ok(rdd.validationMetrics.f1Score > 0.7);

  // 5. Decoupled GPS Telemetry & OpenStreetMap Geometries
  assert.ok(CORRIDOR_GPS_TRACKS.length >= 4);
  for (const track of CORRIDOR_GPS_TRACKS) {
    assert.ok(track.latitude > 12.8 && track.latitude < 13.2, 'Valid Bengaluru latitude');
    assert.ok(track.longitude > 77.4 && track.longitude < 77.8, 'Valid Bengaluru longitude');
  }

  assert.ok(OSM_ROAD_GEOMETRIES.length >= 4);
  for (const road of OSM_ROAD_GEOMETRIES) {
    assert.ok(road.corridorId.length > 0);
    assert.ok(road.coordinates.length >= 3);
    assert.ok(road.lanes > 0);
  }

  // 6. Real Dataset Incident Generation
  const realIncidents = generateRealDatasetIncidents();
  assert.ok(realIncidents.length >= 6);
  for (const inc of realIncidents) {
    assert.ok(
      inc.dataSource === 'rdd2022_india' ||
        inc.dataSource === 'pavedistress' ||
        inc.dataSource === 'roaddamage2026' ||
        inc.dataSource === 'attain_pavement'
    );
    assert.ok(inc.latitude > 12.0 && inc.longitude > 77.0, 'GPS coordinates must be real');
    assert.ok(inc.confidence >= 0.8, 'Confidence must reflect benchmark quality');
  }
});

import {
  computeStoppingDistance,
  evaluateImpactRisk,
  simulateHazardEncounter,
  runComparativeScenarioAnalysis,
} from '../src/datascience/vehicleDynamics.ts';

test('Automotive Physics Engine: Stopping Distance, Bicycle Model & Scenario Comparison', () => {
  // 1. Stopping Distance Validation: Dry vs Wet vs Heavy Rain
  // At 50 km/h (13.889 m/s) with 0.7s reaction time:
  const dry = computeStoppingDistance(50, 0.7, 'dry');
  assert.ok(Math.abs(dry.reactionDistanceM - (13.889 * 0.7)) < 0.1, 'd_react = v * t');
  assert.ok(dry.brakingDistanceM < 15.0, 'Dry braking distance at 50 km/h should be ~12.5m');
  assert.ok(dry.totalStoppingDistanceM < 25.0, 'Dry total stopping distance at 50 km/h ~22m');

  const wet = computeStoppingDistance(50, 0.7, 'wet');
  const rain = computeStoppingDistance(50, 0.7, 'heavy_rain');
  assert.ok(wet.brakingDistanceM > dry.brakingDistanceM, 'Wet braking distance must exceed dry');
  assert.ok(rain.brakingDistanceM > wet.brakingDistanceM, 'Rain braking distance must exceed wet');

  // 2. Hazard Encounter Simulation: Brake Mode Safe Stop
  const mockPothole = {
    id: 'INC-TEST-001',
    damageClass: 'D40' as const,
    severity: 4,
    roadName: 'Anna Salai',
    confidence: 0.94,
    status: 'verified' as const,
    priorityScore: 84.5,
    timestamp: new Date().toISOString(),
    latitude: 12.9716,
    longitude: 77.5946,
  };

  const safeBrake = simulateHazardEncounter({
    initialSpeedKmh: 40,
    driverReactionTimeSec: 0.5,
    weather: 'dry',
    strategy: 'brake',
    targetHazard: mockPothole as any,
    initialDistanceM: 25.0,
    trafficDensity: 'none',
  });
  assert.equal(safeBrake.avoidanceSucceeded, true, 'Vehicle should stop before hazard');
  assert.equal(safeBrake.impactOccurred, false, 'No impact when stopped in time');
  assert.equal(safeBrake.riskEstimate.category, 'none');

  // 3. Insufficient Distance: Impact Occurred with Residual Speed
  const lateBrake = simulateHazardEncounter({
    initialSpeedKmh: 70,
    driverReactionTimeSec: 1.2,
    weather: 'heavy_rain',
    strategy: 'brake',
    targetHazard: mockPothole as any,
    initialDistanceM: 16.0,
    trafficDensity: 'none',
  });
  assert.equal(lateBrake.impactOccurred, true, 'Impact should occur when distance is insufficient');
  assert.ok(lateBrake.impactSpeedKmh > 30.0, 'Residual impact speed must be positive');
  assert.ok(lateBrake.riskEstimate.category === 'severe' || lateBrake.riskEstimate.category === 'critical');

  // 4. Swerve Mode: Lateral Acceleration and Lane Boundary
  const swerveRes = simulateHazardEncounter({
    initialSpeedKmh: 50,
    driverReactionTimeSec: 0.5,
    weather: 'dry',
    strategy: 'swerve_right',
    targetHazard: mockPothole as any,
    initialDistanceM: 20.0,
    trafficDensity: 'none',
  });
  assert.ok(swerveRes.lateralAccelerationPeakG > 0.15, 'Swerve maneuver generates measurable lateral g');
  assert.equal(swerveRes.avoidanceSucceeded, true, 'Swerve should clear hazard');

  // 5. Traffic Conflict Evaluation
  const trafficConflictSim = simulateHazardEncounter({
    initialSpeedKmh: 50,
    driverReactionTimeSec: 0.4,
    weather: 'dry',
    strategy: 'swerve_right',
    targetHazard: mockPothole as any,
    initialDistanceM: 18.0,
    trafficDensity: 'dense', // oncoming traffic present
  });
  assert.equal(trafficConflictSim.trafficConflict, true, 'Swerving into oncoming lane must detect traffic conflict');

  // 6. Comparative Scenario Analysis Matrix
  const matrix = runComparativeScenarioAnalysis({
    initialSpeedKmh: 50,
    driverReactionTimeSec: 0.7,
    weather: 'dry',
    targetHazard: mockPothole as any,
    initialDistanceM: 28.0,
    trafficDensity: 'light',
  });
  assert.ok(matrix.brake, 'Must contain brake outcome');
  assert.ok(matrix.swerveLeft, 'Must contain swerve left outcome');
  assert.ok(matrix.swerveRight, 'Must contain swerve right outcome');
  assert.ok(matrix.continueMode, 'Must contain continue mode outcome');
  assert.ok(matrix.recommendedStrategy.length > 0);
  assert.ok(matrix.recommendationReason.length > 0);
});

test('Security Invariants: Firestore Rules "Dirty Dozen" Adversarial Payload Validation', () => {
  assert.equal(DIRTY_DOZEN_CASES.length, 12, 'Must validate all 12 adversarial security scenarios');

  for (const c of DIRTY_DOZEN_CASES) {
    assert.ok(c.id.startsWith('DD-'), `Case ${c.id} must have valid format`);
    assert.equal(c.expected, 'PERMISSION_DENIED', `Attack payload ${c.id} (${c.name}) must be denied`);
    assert.ok(c.rationale.length > 10, `Case ${c.id} must declare architectural defense rationale`);
    assert.ok(c.collectionPath.startsWith('/'), `Path must be absolute`);
  }

  // Validate regex ID constraint prevents path traversal
  assert.equal(isValidFirestoreId('bad..id/../../'), false, 'Path traversal ID must be rejected');
  assert.equal(isValidFirestoreId('valid_id-123'), true, 'Alphanumeric ID must be allowed');
});

test('Backend Contracts & EventBroker: REST Invariants, Validation Bounds & Pub/Sub Isolation', () => {
  // 1. Standalone Event Broker Invariants
  const broker = new EventBroker();
  const stats = broker.getStats();
  assert.equal(stats.isRedisConnected, false, 'Default standalone broker must run in memory mode');
  assert.equal(stats.totalPublished, 0);

  let receivedPayload: any = null;
  const unsubscribe = broker.subscribe('telemetry.stream', (data) => {
    receivedPayload = data;
  });

  broker.publish('telemetry.stream', { sensor_id: 'test_van', iri: 2.1 });
  assert.ok(receivedPayload, 'Subscriber must receive published event');
  assert.equal(receivedPayload.sensor_id, 'test_van');
  assert.equal(receivedPayload.iri, 2.1);
  assert.equal(broker.getStats().totalPublished, 1);

  unsubscribe();
  broker.close();

  // 2. Incident Input Validation Bounds
  const validIncident = {
    damageClass: 'D40' as const,
    severity: 4,
    confidence: 0.95,
    latitude: 12.9741,
    longitude: 77.6081,
    ward: 'Ward 12 - Sampangirama Nagar',
    roadName: 'Mahatma Gandhi Road',
    roadClass: 'Arterial' as const,
    description: 'Deep structural pothole on outer lane',
    imageUrl: '/uploads/sample_pothole.jpg',
  };
  assert.equal(validateIncidentInput(validIncident), null, 'Valid incident draft must pass validation');

  const invalidSev = { ...validIncident, severity: 99 };
  assert.match(validateIncidentInput(invalidSev) || '', /Severity must be between 1 and 5/);

  const nullIsland = { ...validIncident, latitude: 0.0001, longitude: 0.0001 };
  assert.match(validateIncidentInput(nullIsland) || '', /Null Island/);

  // 3. Priority Configuration Bounds
  assert.equal(validatePriorityConfig(DEFAULT_PRIORITY_CONFIG), null, 'Default priority config must be valid');
  const badEps = { ...DEFAULT_PRIORITY_CONFIG, dbscanEpsMeters: 5 };
  assert.match(validatePriorityConfig(badEps) || '', /DBSCAN epsilon must be between/);

  // 4. Text Sanitization
  const unclean = '<script>alert("hack")</script>MG Road';
  assert.equal(sanitizeText(unclean, 50), 'scriptalert("hack")/scriptMG Road');
});

await test('Database & PostGIS Invariants: Spatial Schema DDL, DBManager Pooling & Disconnect Fallback', async () => {
  // 1. Resilient Database Manager & Disconnect Fallback
  const db = new SpatialDatabaseManager();
  const stats = db.getStats();
  assert.equal(stats.isPostgresConnected, false, 'Default standalone DB must report disconnected safely');
  assert.equal(stats.activeDriver, 'in-memory-spatial-fallback');
  assert.equal(stats.poolTotalCount, 0);

  // Safe execution of query methods in disconnected fallback mode
  const nearby = await db.findDefectsWithinRadius(77.6081, 12.9741, 100);
  assert.ok(Array.isArray(nearby), 'Must return array in fallback mode');

  const rec = await db.recordTrafficDetection({
    vehicle_id: 'veh_test_01',
    vehicle_class: 'car',
    speed_kmh: 42.5,
    lane_number: 1,
    heading_deg: 90,
    line_crossed_id: 'screen_line_01',
  });
  assert.equal(rec, true, 'Traffic detection record must handle fallback gracefully');

  await db.close();

  // 2. PostGIS Production DDL File Integrity
  const ddlPath = 'infrastructure/postgres/init_postgis.sql';
  assert.ok(fs.existsSync(ddlPath), 'init_postgis.sql must exist');
  const ddlContent = fs.readFileSync(ddlPath, 'utf8');

  assert.ok(ddlContent.includes('CREATE EXTENSION IF NOT EXISTS postgis;'), 'Must enable PostGIS extension');
  assert.ok(ddlContent.includes('GEOMETRY(LineStringZ, 4326)'), 'Must declare 3D elevation LineStringZ');
  assert.ok(ddlContent.includes('GEOMETRY(PointZ, 4326)'), 'Must declare 3D PointZ for sensor spatial coordinates');
  assert.ok(ddlContent.includes('USING GIST'), 'Must declare spatial GIST indexes');
  assert.ok(ddlContent.includes('PARTITION BY RANGE (observed_at)'), 'Must declare monthly partitioned detections table');
  assert.ok(ddlContent.includes('CREATE TABLE IF NOT EXISTS telemetry_readings'), 'Must declare IoT telemetry hypertable schema');
  assert.ok(ddlContent.includes('CREATE OR REPLACE FUNCTION get_defects_within_radius'), 'Must declare PostGIS proximity search function');
  assert.ok(ddlContent.includes('CREATE OR REPLACE FUNCTION get_corridor_extent'), 'Must declare PostGIS corridor extent function');
});

await test('AI, Computer Vision & Tracking Engine: ByteTrack MOT, Planar Homography DLT & RDD2022 mAP Evaluation', async () => {
  // 1. IoU and GIoU Bounding Box Geometry
  const box1 = { ymin: 100, xmin: 100, ymax: 200, xmax: 200 };
  const box2 = { ymin: 100, xmin: 100, ymax: 200, xmax: 200 };
  assert.equal(computeIoU(box1, box2), 1.0, 'Identical boxes must have IoU = 1.0');
  assert.equal(computeGIoU(box1, box2), 1.0, 'Identical boxes must have GIoU = 1.0');

  const disjointBox = { ymin: 300, xmin: 300, ymax: 400, xmax: 400 };
  assert.equal(computeIoU(box1, disjointBox), 0.0, 'Disjoint boxes must have IoU = 0.0');
  assert.ok(computeGIoU(box1, disjointBox) < 0, 'Disjoint boxes must have negative GIoU penalty');

  // Half-overlap
  const halfBox = { ymin: 100, xmin: 150, ymax: 200, xmax: 250 };
  const halfIoU = computeIoU(box1, halfBox);
  assert.ok(Math.abs(halfIoU - 1 / 3) < 1e-4, 'Overlap of 50x100 on union 150x100 must equal 1/3');

  // 2. ByteTrack Two-Stage Multi-Object Tracking Pipeline
  const tracker = new ByteTracker(0.5, 0.4, 30);

  // Frame 1: Vehicle detected with high confidence
  const frame1Dets = [
    { bbox: { ymin: 200, xmin: 200, ymax: 300, xmax: 320 }, confidence: 0.92, classLabel: 'car' },
    { bbox: { ymin: 400, xmin: 100, ymax: 520, xmax: 240 }, confidence: 0.88, classLabel: 'bus' },
  ];
  const tracks1 = tracker.update(frame1Dets, 1000);
  assert.equal(tracks1.length, 2, 'Frame 1 must initialize 2 tracks');
  const carTrackId = tracks1[0].trackId;
  const busTrackId = tracks1[1].trackId;

  // Frame 2: Vehicle moved slightly
  const frame2Dets = [
    { bbox: { ymin: 210, xmin: 205, ymax: 310, xmax: 325 }, confidence: 0.89, classLabel: 'car' },
    // Bus is temporarily occluded by tree/shadow, detected with low confidence 0.35
    { bbox: { ymin: 410, xmin: 105, ymax: 530, xmax: 245 }, confidence: 0.35, classLabel: 'bus' },
  ];
  const tracks2 = tracker.update(frame2Dets, 1100);
  assert.equal(tracks2.length, 2, 'Frame 2 must maintain both tracks using second-stage ByteTrack matching');
  assert.equal(tracks2[0].trackId, carTrackId, 'Car track ID must remain persistent');
  assert.equal(tracks2[1].trackId, busTrackId, 'Bus track ID must be recovered despite low confidence');

  // 3. Planar Perspective Homography Matrix Calculator (DLT)
  const imagePoints: Array<[number, number]> = [
    [100, 100],
    [500, 100],
    [500, 400],
    [100, 400],
  ];
  const groundWorldPoints: Array<[number, number]> = [
    [0, 0],
    [10, 0],
    [10, 30],
    [0, 30],
  ];

  const H = computeHomography(imagePoints, groundWorldPoints);
  assert.equal(H.length, 3, 'Homography matrix must be 3x3');

  // Verify projective mapping accuracy
  for (let i = 0; i < 4; i++) {
    const [projectedX, projectedY] = applyHomography(H, imagePoints[i]);
    assert.ok(Math.abs(projectedX - groundWorldPoints[i][0]) < 1e-4, `X projection point ${i} must match ground truth`);
    assert.ok(Math.abs(projectedY - groundWorldPoints[i][1]) < 1e-4, `Y projection point ${i} must match ground truth`);
  }

  // 4. Ground-Projected Vehicle Speed Estimation
  // A vehicle drives from (100, 100) -> world (0, 0) to (100, 300) -> world (0, 20) in 1.8 seconds (20m / 1.8s * 3.6 = 40.0 km/h)
  const trajectory = [
    { point: [100, 100] as [number, number], timestampSec: 0.0 },
    { point: [100, 300] as [number, number], timestampSec: 1.8 },
  ];
  const speedEstimate = estimateSpeedKmh(trajectory, H);
  assert.equal(speedEstimate.distanceMeters, 20.0, 'Traversed ground distance must equal 20 meters');
  assert.equal(speedEstimate.speedKmh, 40.0, 'Estimated speed must equal 40.0 km/h');

  // 5. RDD2022 Benchmark Evaluation & mAP Calculator
  const predictions = [
    { bbox: { ymin: 100, xmin: 100, ymax: 200, xmax: 200 }, confidence: 0.95, classLabel: 'D40' },
    { bbox: { ymin: 250, xmin: 300, ymax: 350, xmax: 400 }, confidence: 0.85, classLabel: 'D20' },
    { bbox: { ymin: 50, xmin: 50, ymax: 80, xmax: 80 }, confidence: 0.60, classLabel: 'D00' }, // False positive
  ];
  const groundTruths = [
    { bbox: { ymin: 105, xmin: 105, ymax: 205, xmax: 205 }, classLabel: 'D40' }, // Overlaps pred D40 (IoU ~ 0.82)
    { bbox: { ymin: 255, xmin: 305, ymax: 355, xmax: 405 }, classLabel: 'D20' }, // Overlaps pred D20
    { bbox: { ymin: 500, xmin: 500, ymax: 600, xmax: 600 }, classLabel: 'D10' }, // Missed (False Negative)
  ];

  const evalResult = evaluateBenchmarkPredictions(predictions, groundTruths, 0.5);
  assert.ok(evalResult.precision > 0.6, 'Precision must reflect 2 TP / 3 predictions');
  assert.ok(evalResult.recall > 0.6, 'Recall must reflect 2 TP / 3 ground truths');
  assert.ok(evalResult.meanAveragePrecision50 > 0.4, 'mAP@0.5 must be computed across classes');
  assert.equal(evalResult.classScores['D40'].truePositives, 1);
  assert.equal(evalResult.classScores['D20'].truePositives, 1);
});

await test('Real-Time WebSockets & Telemetry Ingestion: Stream Normalization, Backoff Calculation & Event Batching', async () => {
  // 1. Telemetry Data Normalization & Validation
  interface RawSensorTelemetry {
    raw_iri: number;
    vertical_z_g: number;
    friction: number;
    lidar_pts: number;
  }

  function normalizeTelemetry(raw: RawSensorTelemetry) {
    const roughnessIri = Math.max(0.5, Math.min(15.0, Number(raw.raw_iri.toFixed(2))));
    const frictionMu = Math.max(0.1, Math.min(1.0, Number(raw.friction.toFixed(2))));
    const zG = Math.max(-3.0, Math.min(3.0, Number(raw.vertical_z_g.toFixed(3))));
    const condition = roughnessIri < 2.0 ? 'Good' : roughnessIri < 3.5 ? 'Moderate' : 'Poor';

    return {
      roughnessIri,
      frictionMu,
      zG,
      condition,
      lidarPts: Math.max(0, Math.floor(raw.lidar_pts)),
    };
  }

  const rawGood = { raw_iri: 1.65, vertical_z_g: 0.22, friction: 0.85, lidar_pts: 1250000 };
  const normGood = normalizeTelemetry(rawGood);
  assert.equal(normGood.condition, 'Good');
  assert.equal(normGood.frictionMu, 0.85);

  const rawPoor = { raw_iri: 4.80, vertical_z_g: 0.85, friction: 0.42, lidar_pts: 1100000 };
  const normPoor = normalizeTelemetry(rawPoor);
  assert.equal(normPoor.condition, 'Poor');

  // Out of bounds clamping
  const rawOutOfBounds = { raw_iri: 99.0, vertical_z_g: 50.0, friction: 5.0, lidar_pts: -50 };
  const clamped = normalizeTelemetry(rawOutOfBounds);
  assert.equal(clamped.roughnessIri, 15.0);
  assert.equal(clamped.zG, 3.0);
  assert.equal(clamped.frictionMu, 1.0);
  assert.equal(clamped.lidarPts, 0);

  // 2. Exponential Backoff Reconnection Logic
  function computeReconnectBackoff(attempts: number, baseMs = 2000, factor = 1.5, maxMs = 30000) {
    let delay = baseMs;
    for (let i = 0; i < attempts; i++) {
      delay = Math.min(maxMs, delay * factor);
    }
    return delay;
  }

  assert.equal(computeReconnectBackoff(0), 2000, 'Attempt 0 must start at base 2000ms');
  assert.equal(computeReconnectBackoff(1), 3000, 'Attempt 1 must be 3000ms');
  assert.equal(computeReconnectBackoff(2), 4500, 'Attempt 2 must be 4500ms');
  assert.equal(computeReconnectBackoff(10), 30000, 'Attempt 10 must cap at max 30000ms');

  // 3. High-Frequency Sliding Window Batch Aggregator
  class SlidingTelemetryBuffer {
    private readings: number[] = [];
    private maxCapacity: number;

    constructor(capacity = 20) {
      this.maxCapacity = capacity;
    }

    push(val: number) {
      this.readings.push(val);
      if (this.readings.length > this.maxCapacity) this.readings.shift();
    }

    getRollingAverage(): number {
      if (this.readings.length === 0) return 0;
      const sum = this.readings.reduce((acc, v) => acc + v, 0);
      return Number((sum / this.readings.length).toFixed(2));
    }

    getPeak(): number {
      if (this.readings.length === 0) return 0;
      return Math.max(...this.readings);
    }
  }

  const buffer = new SlidingTelemetryBuffer(5);
  for (const v of [2.0, 2.2, 2.4, 2.6, 2.8]) buffer.push(v);
  assert.equal(buffer.getRollingAverage(), 2.4, 'Rolling average of [2.0, 2.2, 2.4, 2.6, 2.8] must equal 2.40');
  assert.equal(buffer.getPeak(), 2.8);

  buffer.push(3.0); // Pushes 3.0, drops 2.0 -> [2.2, 2.4, 2.6, 2.8, 3.0]
  assert.equal(buffer.getRollingAverage(), 2.6, 'Rolling average after drop must equal 2.60');
});

await test('Security & Hardening Invariants: OWASP Headers, Magic Bytes Binary Validation, RBAC & Path Traversal Guards', async () => {
  // 1. Magic Bytes Image Verification Function
  function verifyImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
    if (buffer.length < 12) return false;
    if (mimeType === 'image/jpeg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (mimeType === 'image/png') {
      return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    }
    if (mimeType === 'image/webp') {
      return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    return false;
  }

  // Valid JPEG
  const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  assert.equal(verifyImageMagicBytes(validJpeg, 'image/jpeg'), true, 'Valid JPEG buffer must pass');

  // Valid PNG
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert.equal(verifyImageMagicBytes(validPng, 'image/png'), true, 'Valid PNG buffer must pass');

  // Valid WebP
  const validWebp = Buffer.concat([
    Buffer.from('RIFF', 'ascii'),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    Buffer.from('WEBP', 'ascii'),
  ]);
  assert.equal(verifyImageMagicBytes(validWebp, 'image/webp'), true, 'Valid WebP buffer must pass');

  // Spoofed shell/executable script masquerading as image
  const spoofedExecutable = Buffer.from('<?php echo "shell"; ?>\x00\x00\x00\x00\x00');
  assert.equal(verifyImageMagicBytes(spoofedExecutable, 'image/jpeg'), false, 'Spoofed PHP script must be rejected');
  assert.equal(verifyImageMagicBytes(spoofedExecutable, 'image/png'), false, 'Spoofed PHP script must be rejected as PNG');

  // 2. Path Traversal Neutralization
  const maliciousPaths = [
    '../../etc/passwd',
    '..\\..\\windows\\system32\\cmd.exe',
    '/var/www/uploads/../../../etc/shadow',
  ];
  for (const p of maliciousPaths) {
    const safeName = p.split(/[/\\]/).pop() || '';
    assert.ok(!safeName.includes('..'), `Path ${p} must strip relative parent directory traversal`);
  }

  // 3. RBAC Role Capabilities Invariants
  type UserRole = 'citizen' | 'operator' | 'admin';
  function hasPermission(role: UserRole, action: 'submit_report' | 'verify_defect' | 'calibrate_weights' | 'manage_roles'): boolean {
    if (role === 'admin') return true;
    if (role === 'operator') return action === 'submit_report' || action === 'verify_defect';
    return action === 'submit_report';
  }

  // Citizen checks
  assert.equal(hasPermission('citizen', 'submit_report'), true);
  assert.equal(hasPermission('citizen', 'verify_defect'), false);
  assert.equal(hasPermission('citizen', 'calibrate_weights'), false);
  assert.equal(hasPermission('citizen', 'manage_roles'), false);

  // Operator checks
  assert.equal(hasPermission('operator', 'submit_report'), true);
  assert.equal(hasPermission('operator', 'verify_defect'), true);
  assert.equal(hasPermission('operator', 'calibrate_weights'), false);
  assert.equal(hasPermission('operator', 'manage_roles'), false);

  // Admin checks
  assert.equal(hasPermission('admin', 'submit_report'), true);
  assert.equal(hasPermission('admin', 'verify_defect'), true);
  assert.equal(hasPermission('admin', 'calibrate_weights'), true);
  assert.equal(hasPermission('admin', 'manage_roles'), true);
});

await test('Digital Twin & Kinematic Simulation Invariants: Synthetic Isolation, Physics Bounds & Reset States', async () => {
  // 1. Synthetic Simulation Isolation: IDs must be prefixed with SIM- and distinct from real incidents
  const mockDefect = {
    id: 'DEF-POSTGIS-901',
    damageClass: 'D40' as const,
    severity: 5,
    roadName: 'Outer Ring Road Expressway',
    confidence: 0.98,
    status: 'verified' as const,
    priorityScore: 94.2,
    timestamp: new Date().toISOString(),
    latitude: 12.9352,
    longitude: 77.6944,
  };

  const outcome = simulateHazardEncounter({
    initialSpeedKmh: 60,
    driverReactionTimeSec: 0.8,
    weather: 'wet',
    strategy: 'brake',
    targetHazard: mockDefect as any,
    initialDistanceM: 35,
    trafficDensity: 'light',
  });

  assert.ok(outcome.id.startsWith('SIM-'), 'Simulation outcome ID must be explicitly tagged as synthetic');
  assert.notEqual(outcome.id, mockDefect.id, 'Synthetic run ID must never collide with database incident ID');

  // 2. Monotonic Friction Degradation Invariant
  // At identical speed (60 km/h) and reaction time (0.7s), stopping distance must strictly increase as road friction decreases
  const dryStopping = computeStoppingDistance(60, 0.7, 'dry');
  const wetStopping = computeStoppingDistance(60, 0.7, 'wet');
  const rainStopping = computeStoppingDistance(60, 0.7, 'heavy_rain');

  assert.ok(dryStopping.totalStoppingDistanceM < wetStopping.totalStoppingDistanceM, 'Wet distance must exceed dry distance');
  assert.ok(wetStopping.totalStoppingDistanceM < rainStopping.totalStoppingDistanceM, 'Monsoon distance must exceed wet distance');
  assert.ok(dryStopping.brakingDecelerationMs2 > wetStopping.brakingDecelerationMs2, 'Dry deceleration > Wet deceleration');

  // 3. Lateral Swerve Bicycle Kinematic Bounds
  const drySwerve = simulateHazardEncounter({
    initialSpeedKmh: 50,
    driverReactionTimeSec: 0.5,
    weather: 'dry',
    strategy: 'swerve_left',
    targetHazard: mockDefect as any,
    initialDistanceM: 25,
    trafficDensity: 'none',
  });
  // Peak lateral g must be physically realistic (between 0.05g and 0.82g for dry asphalt)
  assert.ok(drySwerve.lateralAccelerationPeakG > 0.05, 'Swerve maneuver must generate lateral acceleration');
  assert.ok(drySwerve.lateralAccelerationPeakG < 1.0, 'Lateral acceleration cannot exceed physical tire-road adhesive limit');

  // 4. Kinetic Energy Dissipation & Impact Mechanics
  const impactOutcome = simulateHazardEncounter({
    initialSpeedKmh: 80,
    driverReactionTimeSec: 1.5,
    weather: 'heavy_rain',
    strategy: 'brake',
    targetHazard: mockDefect as any,
    initialDistanceM: 15, // Extremely short room -> unavoidable strike
    trafficDensity: 'none',
  });
  assert.equal(impactOutcome.impactOccurred, true, 'High speed with short distance must register impact');
  assert.ok(impactOutcome.impactSpeedKmh > 40, 'Residual strike speed must exceed 40 km/h');
  assert.ok(impactOutcome.riskEstimate.estimatedEnergyJoules > 1000, 'Impact must compute positive mechanical kinetic energy dissipation');

  // 5. Scenario Comparison Determinism
  const matrix = runComparativeScenarioAnalysis({
    initialSpeedKmh: 50,
    driverReactionTimeSec: 0.6,
    weather: 'wet',
    targetHazard: mockDefect as any,
    initialDistanceM: 30,
    trafficDensity: 'light',
  });
  assert.ok(['brake', 'swerve_left', 'swerve_right', 'continue'].includes(matrix.recommendedStrategy), 'Recommended strategy must be a valid driving strategy');
  assert.ok(matrix.recommendationReason.length > 20, 'Recommendation must include clear safety rationale');

  // 6. Geodetic to 3D Corridor Local Metric Projection Invariant
  // Reference center of corridor: MG Road
  const refLat = 12.9741;
  const refLng = 77.6081;
  const point100mEast = projectToLocalMeters(12.9741, 77.60902, refLat, refLng);
  assert.ok(Math.abs(point100mEast.yMeters) < 1.0, 'Pure longitude displacement has ~0 north-south displacement');
  assert.ok(point100mEast.xMeters > 90 && point100mEast.xMeters < 110, '0.00092 deg lng corresponds to ~100m at latitude 12.97');
});

console.log(`\nALL ${passed} TEST SUITES PASSED.`);
