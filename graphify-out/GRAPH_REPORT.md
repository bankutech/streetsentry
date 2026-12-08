# Graph Report - streetsentry  (2026-12-07)

## Corpus Check
- 84 files · ~133,154 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 3, .example 1, .csv 1)

## Summary
- 1044 nodes · 2342 edges · 62 communities (50 shown, 12 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 74 edges (avg confidence: 0.89)
- Token cost: 6,800 input · 2,100 output

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11
- Community 12
- Community 13
- Community 14
- Community 15
- Community 16
- Community 17
- Community 18
- Community 19
- Community 20
- Community 21
- Community 22
- Community 23
- Community 24
- Community 25
- Community 26
- Community 27
- Community 28
- Community 29
- Community 30
- Community 31
- Community 32
- Community 33
- Community 34
- Community 35
- Community 36
- Community 37
- Community 38
- Community 39
- Community 40
- Community 41
- Community 42
- Community 43
- Community 44
- Community 45
- Community 46
- Community 47
- Community 48
- Community 49
- Community 50
- Community 51
- Community 52
- Community 53
- Community 54
- Community 55
- Community 56
- Community 57
- Community 58
- Community 59
- Community 60
- Community 61

## God Nodes (most connected - your core abstractions)
1. `NDArray` - 45 edges
2. `Corridor3DView()` - 39 edges
3. `react` - 26 edges
4. `ResearchLabView()` - 25 edges
5. `SrmCampusSceneController` - 23 edges
6. `useStreetSentry()` - 23 edges
7. `DataFrame` - 23 edges
8. `srmCampusService` - 23 edges
9. `VisionPipeline` - 22 edges
10. `IncidentRecord` - 21 edges

## Surprising Connections (you probably didn't know these)
- `Data Wrangling & Cleaning Pipeline (Unit 2)` --references--> `run_pipeline()`  [EXTRACTED]
  docs/ACADEMIC_PROJECT_REPORT.md → scripts/ds_pipeline.py
- `Environment Variables & Local Scripts` --references--> `run_pipeline()`  [EXTRACTED]
  README.md → scripts/ds_pipeline.py
- `Tangent-Plane Metric-Projected DBSCAN` --references--> `runDBSCAN()`  [EXTRACTED]
  docs/ACADEMIC_PROJECT_REPORT.md → src/datascience/geospatial.ts
- `Tangent-Plane Metric-Projected DBSCAN` --references--> `runEpsilonSweep()`  [EXTRACTED]
  docs/ACADEMIC_PROJECT_REPORT.md → src/datascience/geospatial.ts
- `StreetSentry Academic Research Specification` --references--> `NDArray`  [EXTRACTED]
  docs/ACADEMIC_PROJECT_REPORT.md → src/datascience/ndarray.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Phase 1 Obsidian Command Shell & Health Architecture** — src_components_commandshellnav, src_components_overviewbentogrid, src_components_phaseplaceholder, server, docs_review_phase_1_overview [EXTRACTED 1.00]
- **StreetSentry Units 1-3 Data Science & Geospatial Pipeline** — src_datascience_ndarray, src_datascience_dataframe, src_datascience_geospatial, src_datascience_prioritization, src_datascience_rdd2022, scripts_ds_pipeline [EXTRACTED 1.00]
- **Phase 0 Eight-Pillars Firestore Security & Dirty Dozen Tests** — security_spec_data_invariants, security_spec_dirty_dozen, firestore_rules_test_dirty_dozen_cases [INFERRED 0.95]

## Communities (62 total, 12 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.08
Nodes (40): DEFECT_BEACONS, DefectBeacon, HeroRoad3D(), ArrowLeft(), ArrowRight(), Award(), Boxes(), Camera() (+32 more)

### Community 1 - "Community 1"
Cohesion: 0.09
Nodes (37): three, CameraPreset, _camGoalPos, _camGoalTarget, Corridor3DView(), detectSoftwareWebGL(), _dummyObj, LIGHTING_THEMES (+29 more)

### Community 2 - "Community 2"
Cohesion: 0.11
Nodes (20): buildMetadataForOsmBuilding(), CAMERA_PRESETS, createAsphaltRoadTexture(), createCampusGroundTexture(), createLandmarkLabelSprite(), createVehicleMesh(), createWorldScaleFacadeTexture(), detectSoftwareWebGL() (+12 more)

### Community 4 - "Community 4"
Cohesion: 0.09
Nodes (17): CameraCalibration, _broadcast_frame(), CalibrationRefPoint, _camera_response(), CameraCreateRequest, CameraResponse, DetectionLineSpec, get_camera() (+9 more)

### Community 5 - "Community 5"
Cohesion: 0.10
Nodes (26): DEFAULT_DBSCAN, DEFAULT_MERGED_INCIDENTS, DEFAULT_PRIORITY_BREAKDOWNS, DEFAULT_REAL_INCIDENTS, DEFAULT_WRANGLING, FALLBACK_CONTEXT, StreetSentryContext, StreetSentryContextValue (+18 more)

### Community 6 - "Community 6"
Cohesion: 0.15
Nodes (3): CampusVehicleSyncStore, sanitizeText(), srmCampusService

### Community 7 - "Community 7"
Cohesion: 0.11
Nodes (25): devDependencies, autoprefixer@^10.4.21, tailwindcss@^4.3.3, @types/express@^4.17.21, @types/ioredis@^4.28.10, @types/node@^22.14.0, @types/pg@^8.23.1, @types/react@^19.3.0 (+17 more)

### Community 8 - "Community 8"
Cohesion: 0.08
Nodes (26): dependencies, dotenv@^17.2.3, express@^4.21.2, @google/genai@^3.5.0, lucide-react@^0.546.0, motion@^12.23.24, multer@^2.5.0, pg@^8.23.1 (+18 more)

### Community 9 - "Community 9"
Cohesion: 0.13
Nodes (17): react, EpsilonSensitivityChart(), CLUSTER_COLORS, ClusterMapRecenter(), GeoMapErrorBoundary, GeospatialView(), IncidentMapMarker(), AlertTriangle() (+9 more)

### Community 10 - "Community 10"
Cohesion: 0.18
Nodes (22): SrmCampusMinimapProps, calibrateCameraHomography(), CalibrationControlPoint, CameraConnectionStatus, CameraStreamProtocol, CampusCameraRecord, CampusTrafficMetricsSnapshot, CampusVehicleType (+14 more)

### Community 11 - "Community 11"
Cohesion: 0.12
Nodes (15): DIRTY_DOZEN_CASES, SecurityTestCase, RawSensorTelemetry, UserRole, CORRIDOR_GPS_TRACKS, DATASET_CATALOG, DatasetSplitResult, extractSequenceKey() (+7 more)

### Community 12 - "Community 12"
Cohesion: 0.14
Nodes (3): compute_homography(), pixel_to_road(), setup_default_calibration()

### Community 13 - "Community 13"
Cohesion: 0.12
Nodes (5): Detection, ByteTracker, _iou_batch(), _linear_assignment(), Track

### Community 14 - "Community 14"
Cohesion: 0.13
Nodes (20): Tangent-Plane Metric-Projected DBSCAN, Server-Side Gemini Vision Inspection, ALLOWED_MIME_TYPES, getGeminiClient(), heuristicRDDAnalysis(), rateLimit(), requestWindowMap, startServer() (+12 more)

### Community 15 - "Community 15"
Cohesion: 0.18
Nodes (19): RDD2022 Damage Taxonomy (D00/D10/D20/D40/D44), BenchmarkConfusionMatrix(), ConfidenceBoxPlotChart(), ExposurePriorityScatterChart(), MatrixHeatmap(), PriorityHistogramChart(), Spatial3DSurfacePlot(), TrainingHistoryChart() (+11 more)

### Community 16 - "Community 16"
Cohesion: 0.19
Nodes (22): camera_calibrations, campus_buildings, campus_cameras, campus_infrastructure_assets, campus_inspection_reports, campus_intersections, campus_lanes, campus_locations (+14 more)

### Community 17 - "Community 17"
Cohesion: 0.11
Nodes (9): approxDistanceMeters(), CellValue, CleaningStepLog, ColumnSummary, DataFrame, DataRow, normalizeTitleCase(), OutlierRecord (+1 more)

### Community 18 - "Community 18"
Cohesion: 0.12
Nodes (18): lucide-react, CampusTwinMode, getVerifiedRoadCameraAnchor(), isWithinSrmKtrBounds(), MAIN_GATE_ROAD_SAMPLE, MODE_TABS, PROVENANCE_STYLES, SimStatePayload (+10 more)

### Community 19 - "Community 19"
Cohesion: 0.13
Nodes (20): afterDraw(), tick(), HazardSimulatorModalProps, computeStoppingDistance(), DEFAULT_VEHICLE_PARAMS, DrivingStrategy, evaluateImpactRisk(), HazardAvoidanceInputs (+12 more)

### Community 20 - "Community 20"
Cohesion: 0.19
Nodes (16): buildingFillColor(), KEY_LABELS, projectToSvg(), ringToSvgPoints(), splitClosedRings(), SrmCampusMinimap(), SRM_KTR_BUILDINGS, OsmLeisurePolygon (+8 more)

### Community 21 - "Community 21"
Cohesion: 0.16
Nodes (13): AdminView, App(), AppTab, Corridor3DView, GeospatialView, LoginPageView, ResearchLabView, SrmCampusDigitalTwin (+5 more)

### Community 22 - "Community 22"
Cohesion: 0.14
Nodes (17): DatabaseStats, dbManager, BaseEventMetadata, CorridorRoadDefinition, DamageCatalogEntry, DatasetMetadata, DataSourceType, DigitalTwinCorridorResponse (+9 more)

### Community 24 - "Community 24"
Cohesion: 0.11
Nodes (12): StreetSentry Academic Research Specification, Phase 1 Shell & Foundation Review, Vite SPA Entry & Font/Theme Shell (index.html), StreetSentry Platform Overview (README), Eight-Pillars Firestore Data Invariants, Dirty Dozen Adversarial Security Payloads, CommandShellNavProps, NAV_ITEMS (+4 more)

### Community 25 - "Community 25"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, branches (+9 more)

### Community 26 - "Community 26"
Cohesion: 0.18
Nodes (16): Check(), Copy(), ExternalLink(), Globe(), MessageSquare(), Send(), Trash2(), getDataSourceMeta() (+8 more)

### Community 27 - "Community 27"
Cohesion: 0.14
Nodes (13): applyHomography(), BBox, BenchmarkEvaluationResult, ByteTracker, computeGIoU(), computeHomography(), computeIoU(), Detection (+5 more)

### Community 28 - "Community 28"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+9 more)

### Community 29 - "Community 29"
Cohesion: 0.15
Nodes (3): CameraRegistration, TrackedVehicle, SrmDigitalTwinBridge

### Community 30 - "Community 30"
Cohesion: 0.21
Nodes (16): defect_audit_log, get_corridor_extent(), get_defects_within_radius(), idx_road_defects_damage_class, idx_road_defects_location, idx_road_defects_priority, idx_road_segments_geom, idx_sensors_location (+8 more)

### Community 31 - "Community 31"
Cohesion: 0.22
Nodes (15): AdminView(), DamageDistributionBarChart(), TimeSeriesTrendChart(), Activity(), CheckCircle(), Download(), RefreshCw(), RotateCcw() (+7 more)

### Community 33 - "Community 33"
Cohesion: 0.14
Nodes (3): VirtualDetectionLine, _cross_product_sign(), LineCrossingCounter

### Community 34 - "Community 34"
Cohesion: 0.18
Nodes (12): 5-Factor Maintenance Priority Model, computePriorityBreakdowns(), normalizePriorityWeights(), IncidentDraftInput, isValidFirestoreId(), DAMAGE_CATALOG, DBSCANResult, PriorityBreakdown (+4 more)

### Community 35 - "Community 35"
Cohesion: 0.15
Nodes (12): CampusBuilding, CampusBuildingCategory, CampusGeographicOrigin, CampusIntersection, CampusRoadSegment, campusXZToLatLng(), CoordinateProvenance, COS_ORIGIN_LAT (+4 more)

### Community 37 - "Community 37"
Cohesion: 0.32
Nodes (11): generateMarkdownReport(), HazardSimulatorModal(), Car(), FileText(), Flame(), GitCompare(), ShieldCheck(), X() (+3 more)

### Community 38 - "Community 38"
Cohesion: 0.17
Nodes (4): playwright@^1.65.1, playwright, tabs, viewports

### Community 40 - "Community 40"
Cohesion: 0.29
Nodes (4): Data Wrangling & Cleaning Pipeline (Unit 2), Environment Variables & Local Scripts, haversine_m(), run_pipeline()

### Community 41 - "Community 41"
Cohesion: 0.20
Nodes (3): eventBroker, EventBrokerStats, EventChannel

### Community 42 - "Community 42"
Cohesion: 0.20
Nodes (10): context, dockerfile, streetsentry, build, container_name, environment, networks, ports (+2 more)

### Community 43 - "Community 43"
Cohesion: 0.20
Nodes (10): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, container_name, environment, image, networks, ports (+2 more)

### Community 44 - "Community 44"
Cohesion: 0.29
Nodes (4): CameraStatus, SourceType, StreamProtocol, VisionPipeline

### Community 45 - "Community 45"
Cohesion: 0.25
Nodes (4): CampusLineCrossingCounter, lineSignedSide(), projectDetectionToCampusRoad(), segmentsIntersect()

### Community 46 - "Community 46"
Cohesion: 0.25
Nodes (8): scripts, build, clean, dev, lint, preview, start, test

### Community 47 - "Community 47"
Cohesion: 0.29
Nodes (7): driver, driver, driver, volumes, streetsentry_pgdata, streetsentry_redisdata, streetsentry_uploads

### Community 49 - "Community 49"
Cohesion: 0.29
Nodes (7): OperationType, CREATE, DELETE, GET, LIST, UPDATE, WRITE

### Community 51 - "Community 51"
Cohesion: 0.33
Nodes (3): VehicleEvent, get_shared_detector(), _broadcast_event()

### Community 52 - "Community 52"
Cohesion: 0.33
Nodes (5): networks, streetsentry_net, services, driver, version

### Community 53 - "Community 53"
Cohesion: 0.53
Nodes (6): interval, retries, test, timeout, healthcheck, healthcheck

### Community 54 - "Community 54"
Cohesion: 0.33
Nodes (6): container_name, image, networks, ports, volumes, redis

### Community 55 - "Community 55"
Cohesion: 0.20
Nodes (6): ioredis@^6.0.0, @tailwindcss/vite@^4.3.3, @vitejs/plugin-react@^6.1.1, ioredis, @tailwindcss/vite, @vitejs/plugin-react

### Community 56 - "Community 56"
Cohesion: 0.40
Nodes (5): postgres, redis, condition, condition, depends_on

## Knowledge Gaps
- **9 isolated node(s):** `CREATE`, `UPDATE`, `DELETE`, `LIST`, `GET` (+4 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 340 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Data Wrangling & Cleaning Pipeline (Unit 2)` connect `Community 40` to `Community 17`?**
  _High betweenness centrality (0.129) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `ResearchLabView()` (e.g. with `.describe()` and `.groupBy()`) actually correct?**
  _`ResearchLabView()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `CREATE`, `UPDATE`, `DELETE` to the rest of the system?**
  _9 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.07610993657505286 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Community 9` to `Community 0`, `Community 1`, `Community 37`, `Community 5`, `Community 7`, `Community 8`, `Community 15`, `Community 18`, `Community 20`, `Community 21`, `Community 24`, `Community 26`, `Community 31`?**
  _High betweenness centrality (0.103) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.09102564102564102 - nodes in this community are weakly interconnected._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.10661268556005399 - nodes in this community are weakly interconnected._