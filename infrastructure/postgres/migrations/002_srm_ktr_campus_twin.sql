-- ==============================================================================
-- Migration 002: SRMIST Kattankulathur (SRM KTR) Smart Campus Digital Twin
-- Non-destructive PostGIS schema extension (preserves all existing tables/data)
-- Standard: PostgreSQL 16 / PostGIS 3.4+ / WGS84 (EPSG:4326)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Campus Locations & Master Boundary
CREATE TABLE IF NOT EXISTS campus_locations (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    short_code VARCHAR(32) NOT NULL,
    origin_point GEOMETRY(PointZ, 4326) NOT NULL,
    boundary GEOMETRY(Polygon, 4326),
    data_provenance VARCHAR(64) NOT NULL DEFAULT 'verified_osm_anchor',
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Campus Buildings & Landmarks
CREATE TABLE IF NOT EXISTS campus_buildings (
    id VARCHAR(64) PRIMARY KEY,
    campus_id VARCHAR(64) NOT NULL REFERENCES campus_locations(id) ON DELETE CASCADE,
    building_code VARCHAR(32) NOT NULL,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(64) NOT NULL,
    floors INT,
    height_m NUMERIC(6,2) NOT NULL,
    centroid GEOMETRY(Point, 4326) NOT NULL,
    footprint GEOMETRY(Polygon, 4326),
    coordinate_provenance VARCHAR(64) NOT NULL DEFAULT 'approximate_campus_footprint',
    description TEXT,
    missing_data_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_campus_buildings_centroid ON campus_buildings USING GIST(centroid);
CREATE INDEX IF NOT EXISTS idx_campus_buildings_footprint ON campus_buildings USING GIST(footprint);

-- 3. Campus Road Segments & Lanes
CREATE TABLE IF NOT EXISTS campus_road_segments (
    id VARCHAR(64) PRIMARY KEY,
    campus_id VARCHAR(64) NOT NULL REFERENCES campus_locations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    road_class VARCHAR(64) NOT NULL,
    lanes INT NOT NULL DEFAULT 2,
    width_m NUMERIC(5,2) NOT NULL DEFAULT 8.50,
    speed_limit_kmh INT NOT NULL DEFAULT 25,
    one_way BOOLEAN NOT NULL DEFAULT FALSE,
    surface_type VARCHAR(128),
    geometry GEOMETRY(LineStringZ, 4326) NOT NULL,
    coordinate_provenance VARCHAR(64) NOT NULL DEFAULT 'approximate_campus_footprint',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_campus_roads_geom ON campus_road_segments USING GIST(geometry);

CREATE TABLE IF NOT EXISTS campus_lanes (
    id VARCHAR(64) PRIMARY KEY,
    road_segment_id VARCHAR(64) NOT NULL REFERENCES campus_road_segments(id) ON DELETE CASCADE,
    lane_number INT NOT NULL,
    direction_label VARCHAR(64) NOT NULL,
    width_m NUMERIC(4,2) NOT NULL DEFAULT 3.50,
    centerline GEOMETRY(LineString, 4326)
);

-- 4. Campus Intersections & Security Checkpoints
CREATE TABLE IF NOT EXISTS campus_intersections (
    id VARCHAR(64) PRIMARY KEY,
    campus_id VARCHAR(64) NOT NULL REFERENCES campus_locations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    control_type VARCHAR(64) NOT NULL,
    has_crosswalk BOOLEAN NOT NULL DEFAULT TRUE,
    location GEOMETRY(Point, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_campus_intersections_loc ON campus_intersections USING GIST(location);

-- 5. Authorized Campus Cameras (Secrets referenced via vault key, never exposed to client)
CREATE TABLE IF NOT EXISTS campus_cameras (
    camera_id VARCHAR(64) PRIMARY KEY,
    campus_id VARCHAR(64) NOT NULL REFERENCES campus_locations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    campus_location VARCHAR(255) NOT NULL,
    road_segment_id VARCHAR(64) REFERENCES campus_road_segments(id) ON DELETE SET NULL,
    location GEOMETRY(PointZ, 4326) NOT NULL,
    orientation_deg NUMERIC(5,2) NOT NULL DEFAULT 0.0,
    protocol VARCHAR(32) NOT NULL DEFAULT 'RTSP',
    resolution_width INT NOT NULL DEFAULT 1280,
    resolution_height INT NOT NULL DEFAULT 720,
    fps NUMERIC(5,2) NOT NULL DEFAULT 25.0,
    stream_credential_ref VARCHAR(255), -- Vault / secret reference only
    authorized BOOLEAN NOT NULL DEFAULT FALSE,
    is_test_video BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(32) NOT NULL DEFAULT 'OFFLINE',
    face_recognition_disabled BOOLEAN NOT NULL DEFAULT TRUE,
    anpr_plate_recognition_disabled BOOLEAN NOT NULL DEFAULT TRUE,
    retention_hours INT NOT NULL DEFAULT 24,
    last_observation_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_campus_cameras_loc ON campus_cameras USING GIST(location);

-- 6. Camera Calibration (DLT Homography & Virtual Counting Lines)
CREATE TABLE IF NOT EXISTS camera_calibrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    camera_id VARCHAR(64) NOT NULL REFERENCES campus_cameras(camera_id) ON DELETE CASCADE,
    control_points JSONB NOT NULL,
    homography_matrix JSONB NOT NULL,
    detection_lines JSONB NOT NULL DEFAULT '[]'::jsonb,
    reprojection_error_m NUMERIC(6,4),
    calibrated_by VARCHAR(128) DEFAULT 'operator',
    calibrated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Synchronized Vehicle Tracks (Strict Provenance Separation)
CREATE TABLE IF NOT EXISTS vehicle_tracks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    vehicle_id VARCHAR(96) NOT NULL,
    track_id INT NOT NULL,
    source_type VARCHAR(32) NOT NULL CHECK (source_type IN ('real', 'simulation')),
    provenance_state VARCHAR(32) NOT NULL,
    camera_id VARCHAR(64) REFERENCES campus_cameras(camera_id) ON DELETE SET NULL,
    road_segment_id VARCHAR(64) REFERENCES campus_road_segments(id) ON DELETE SET NULL,
    vehicle_type VARCHAR(32) NOT NULL,
    lane_number INT NOT NULL DEFAULT 1,
    speed_kmh NUMERIC(6,2) NOT NULL DEFAULT 0,
    heading_deg NUMERIC(5,2) NOT NULL DEFAULT 0,
    confidence NUMERIC(4,3) NOT NULL DEFAULT 0,
    position GEOMETRY(Point, 4326) NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vehicle_tracks_obs ON vehicle_tracks(observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicle_tracks_source ON vehicle_tracks(source_type, road_segment_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_tracks_pos ON vehicle_tracks USING GIST(position);

-- 8. Road-Level Historical Traffic Aggregates
CREATE TABLE IF NOT EXISTS traffic_aggregates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    road_segment_id VARCHAR(64) NOT NULL REFERENCES campus_road_segments(id) ON DELETE CASCADE,
    camera_id VARCHAR(64) REFERENCES campus_cameras(camera_id) ON DELETE SET NULL,
    source_type VARCHAR(32) NOT NULL CHECK (source_type IN ('real', 'simulation')),
    window_start TIMESTAMPTZ NOT NULL,
    window_end TIMESTAMPTZ NOT NULL,
    total_count INT NOT NULL DEFAULT 0,
    entering_count INT NOT NULL DEFAULT 0,
    leaving_count INT NOT NULL DEFAULT 0,
    class_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    avg_speed_kmh NUMERIC(6,2),
    density_per_100m NUMERIC(6,2)
);
CREATE INDEX IF NOT EXISTS idx_traffic_agg_window ON traffic_aggregates(road_segment_id, window_start DESC);

-- 9. Smart Campus Infrastructure Assets (Streetlights, Parking, Checkpoints)
CREATE TABLE IF NOT EXISTS campus_infrastructure_assets (
    id VARCHAR(64) PRIMARY KEY,
    campus_id VARCHAR(64) NOT NULL REFERENCES campus_locations(id) ON DELETE CASCADE,
    asset_type VARCHAR(64) NOT NULL,
    name VARCHAR(255) NOT NULL,
    road_segment_id VARCHAR(64) REFERENCES campus_road_segments(id) ON DELETE SET NULL,
    location GEOMETRY(PointZ, 4326) NOT NULL,
    sensor_connected BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(32) NOT NULL DEFAULT 'OFFLINE',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- 10. Simulations & Synthetic Scenario Events (Strictly Isolated)
CREATE TABLE IF NOT EXISTS campus_simulations (
    id VARCHAR(64) PRIMARY KEY,
    campus_id VARCHAR(64) NOT NULL REFERENCES campus_locations(id) ON DELETE CASCADE,
    scenario_name VARCHAR(255) NOT NULL,
    weather_preset VARCHAR(32) NOT NULL DEFAULT 'day',
    traffic_scale NUMERIC(4,2) NOT NULL DEFAULT 1.0,
    status VARCHAR(32) NOT NULL DEFAULT 'idle',
    created_by VARCHAR(128) DEFAULT 'operator',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campus_simulation_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    simulation_id VARCHAR(64) NOT NULL REFERENCES campus_simulations(id) ON DELETE CASCADE,
    event_type VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    emitted_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. Campus Inspection & Governance Audit Reports
CREATE TABLE IF NOT EXISTS campus_inspection_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campus_id VARCHAR(64) NOT NULL REFERENCES campus_locations(id) ON DELETE CASCADE,
    target_type VARCHAR(64) NOT NULL,
    target_id VARCHAR(64) NOT NULL,
    actor_id VARCHAR(128) NOT NULL,
    action VARCHAR(128) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed SRMIST Kattankulathur Master Campus Record (Non-destructive)
INSERT INTO campus_locations (id, name, short_code, origin_point, data_provenance, notes)
VALUES (
    'srm_ktr',
    'SRM Institute of Science and Technology (SRMIST), Kattankulathur',
    'SRM KTR',
    ST_GeomFromText('POINT Z (80.0442 12.8232 36.0)', 4326),
    'verified_osm_anchor',
    'Kattankulathur Campus fronting GST Road (NH32) opposite Potheri Railway Station.'
)
ON CONFLICT (id) DO NOTHING;
