-- ==============================================================================
-- StreetSentry Production Spatial Database Schema
-- Standard: ISO 22301 / PostGIS 3.4+ / PostgreSQL 16
-- ==============================================================================

-- 1. Enable Spatial & Cryptographic Extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Core Roadways & Arterial Corridors Table
CREATE TABLE IF NOT EXISTS roads (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    road_class VARCHAR(64) NOT NULL DEFAULT 'Arterial',
    camber_pct NUMERIC(4,2) DEFAULT 2.00,
    speed_limit_kmh INT NOT NULL DEFAULT 40,
    lanes_count INT NOT NULL DEFAULT 2,
    pci_score NUMERIC(5,2) DEFAULT 78.50,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Road Segments with 3D Spatial Geometry (LineStringZ with Elevation)
CREATE TABLE IF NOT EXISTS road_segments (
    id VARCHAR(64) PRIMARY KEY,
    road_id VARCHAR(64) NOT NULL REFERENCES roads(id) ON DELETE CASCADE,
    segment_index INT NOT NULL,
    chainage_start_m NUMERIC(8,2) NOT NULL DEFAULT 0.00,
    chainage_end_m NUMERIC(8,2) NOT NULL DEFAULT 64.00,
    geometry GEOMETRY(LineStringZ, 4326) NOT NULL,
    surface_type VARCHAR(64) DEFAULT 'bituminous_asphalt',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_road_segments_geom ON road_segments USING GIST(geometry);

-- 4. Ingestion Sources (Physical CCTV Cameras, IoT Profilometers, Simulation Feeds)
CREATE TABLE IF NOT EXISTS sensors (
    id VARCHAR(64) PRIMARY KEY,
    source_type VARCHAR(32) NOT NULL DEFAULT 'real', -- 'real' | 'simulation'
    sensor_type VARCHAR(64) NOT NULL,                -- 'cctv_camera', 'imu_profilometer', 'lidar_scanner'
    road_segment_id VARCHAR(64) REFERENCES road_segments(id) ON DELETE SET NULL,
    location GEOMETRY(PointZ, 4326) NOT NULL,
    calibrated_homography JSONB,                      -- 3x3 homography matrix for speed computation
    status VARCHAR(32) DEFAULT 'active',
    last_ping TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sensors_location ON sensors USING GIST(location);

-- 5. Pavement Distress & Road Surface Defects (RDD2022 Standards)
CREATE TABLE IF NOT EXISTS road_defects (
    id VARCHAR(64) PRIMARY KEY,
    road_segment_id VARCHAR(64) REFERENCES road_segments(id) ON DELETE CASCADE,
    damage_class VARCHAR(16) NOT NULL,               -- 'D00', 'D10', 'D20', 'D40', 'D44'
    severity INT CHECK (severity BETWEEN 1 AND 5),
    est_diameter_mm INT NOT NULL,
    depth_penetration_mm INT NOT NULL,
    bitumen_infill_kg NUMERIC(6,2) NOT NULL,
    priority_score NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    location GEOMETRY(Point, 4326) NOT NULL,
    chainage_marker_m NUMERIC(8,2) NOT NULL DEFAULT 0.00,
    evidence_image_url TEXT,
    verification_status VARCHAR(32) DEFAULT 'pending',
    confidence NUMERIC(4,3) NOT NULL DEFAULT 0.85,
    detected_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_road_defects_location ON road_defects USING GIST(location);
CREATE INDEX IF NOT EXISTS idx_road_defects_damage_class ON road_defects(damage_class);
CREATE INDEX IF NOT EXISTS idx_road_defects_priority ON road_defects(priority_score DESC);

-- 6. High-Frequency Traffic Detections (Monthly Partitioned Table)
CREATE TABLE IF NOT EXISTS traffic_detections (
    id UUID DEFAULT uuid_generate_v4(),
    sensor_id VARCHAR(64) NOT NULL,
    source_type VARCHAR(32) NOT NULL DEFAULT 'real', -- 'real' | 'simulation'
    vehicle_class VARCHAR(32) NOT NULL,              -- 'car', 'motorcycle', 'bus', 'truck'
    speed_kmh NUMERIC(5,2) NOT NULL,
    lane_number INT NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    ingested_at TIMESTAMPTZ DEFAULT NOW()
) PARTITION BY RANGE (observed_at);

-- Partitions for Active Operational Windows
CREATE TABLE IF NOT EXISTS traffic_detections_2026_11 PARTITION OF traffic_detections
    FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');

CREATE TABLE IF NOT EXISTS traffic_detections_2026_12 PARTITION OF traffic_detections
    FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');

CREATE INDEX IF NOT EXISTS idx_traffic_detections_observed ON traffic_detections(observed_at);
CREATE INDEX IF NOT EXISTS idx_traffic_detections_sensor ON traffic_detections(sensor_id);

-- 7. Continuous Telemetry & Surface Roughness Streams (IoT Hypertable Schema)
CREATE TABLE IF NOT EXISTS telemetry_readings (
    id UUID DEFAULT uuid_generate_v4(),
    sensor_id VARCHAR(64) NOT NULL,
    road_segment_id VARCHAR(64) REFERENCES road_segments(id) ON DELETE SET NULL,
    roughness_iri NUMERIC(5,2) NOT NULL DEFAULT 2.38,
    profilometer_z_g NUMERIC(5,3) NOT NULL DEFAULT 0.360,
    surface_friction_mu NUMERIC(4,2) NOT NULL DEFAULT 0.82,
    lidar_point_count INT NOT NULL DEFAULT 1200000,
    weather_state VARCHAR(32) NOT NULL DEFAULT 'dry',
    observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telemetry_observed ON telemetry_readings(observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_sensor ON telemetry_readings(sensor_id);

-- 8. Municipal Defect Audit Log (Verification History & Remediation Trail)
CREATE TABLE IF NOT EXISTS defect_audit_log (
    id UUID DEFAULT uuid_generate_v4(),
    defect_id VARCHAR(64) NOT NULL REFERENCES road_defects(id) ON DELETE CASCADE,
    previous_status VARCHAR(32) NOT NULL,
    updated_status VARCHAR(32) NOT NULL,
    inspector_notes TEXT,
    actor_id VARCHAR(64) DEFAULT 'municipal_engineer',
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_defect_audit_defect ON defect_audit_log(defect_id);

-- 9. PostGIS Spatial Stored Procedures
-- A: Proximity Search Function
CREATE OR REPLACE FUNCTION get_defects_within_radius(
    lon DOUBLE PRECISION,
    lat DOUBLE PRECISION,
    radius_meters DOUBLE PRECISION
)
RETURNS TABLE (
    defect_id VARCHAR(64),
    damage_class VARCHAR(16),
    severity INT,
    est_diameter_mm INT,
    depth_penetration_mm INT,
    bitumen_infill_kg NUMERIC(6,2),
    priority_score NUMERIC(5,2),
    distance_meters DOUBLE PRECISION
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        d.id,
        d.damage_class,
        d.severity,
        d.est_diameter_mm,
        d.depth_penetration_mm,
        d.bitumen_infill_kg,
        d.priority_score,
        ST_Distance(d.location::geography, ST_SetSRID(ST_MakePoint(lon, lat), 4326)::geography) as distance_meters
    FROM road_defects d
    WHERE ST_DWithin(d.location::geography, ST_SetSRID(ST_MakePoint(lon, lat), 4326)::geography, radius_meters)
    ORDER BY distance_meters ASC;
END;
$$ LANGUAGE plpgsql;

-- B: Corridor 3D Extent Function
CREATE OR REPLACE FUNCTION get_corridor_extent(corridor_id VARCHAR(64))
RETURNS TABLE (
    corridor_name VARCHAR(255),
    xmin DOUBLE PRECISION,
    ymin DOUBLE PRECISION,
    xmax DOUBLE PRECISION,
    ymax DOUBLE PRECISION,
    total_length_m NUMERIC(8,2)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        r.name,
        ST_XMin(ST_Collect(s.geometry)) as xmin,
        ST_YMin(ST_Collect(s.geometry)) as ymin,
        ST_XMax(ST_Collect(s.geometry)) as xmax,
        ST_YMax(ST_Collect(s.geometry)) as ymax,
        COALESCE(SUM(s.chainage_end_m - s.chainage_start_m), 0.00) as total_length_m
    FROM roads r
    LEFT JOIN road_segments s ON s.road_id = r.id
    WHERE r.id = corridor_id
    GROUP BY r.name;
END;
$$ LANGUAGE plpgsql;

-- 10. Seed Initial Municipal Demonstration Corridors & Defects
INSERT INTO roads (id, name, road_class, camber_pct, speed_limit_kmh, lanes_count, pci_score)
VALUES 
    ('road_mg_corridor', 'MG Road Corridor', 'Arterial', 2.00, 40, 2, 78.50),
    ('road_brigade_st', 'Brigade Road', 'Collector', 2.00, 35, 2, 82.10)
ON CONFLICT (id) DO NOTHING;

INSERT INTO road_segments (id, road_id, segment_index, chainage_start_m, chainage_end_m, geometry)
VALUES 
    ('segment_mg_road_01', 'road_mg_corridor', 1, 0.00, 64.00, ST_GeomFromText('LINESTRING Z (77.6080 12.9740 918.0, 77.6085 12.9745 918.2)', 4326)),
    ('segment_brigade_01', 'road_brigade_st', 1, 0.00, 50.00, ST_GeomFromText('LINESTRING Z (77.6070 12.9720 917.5, 77.6075 12.9726 917.8)', 4326))
ON CONFLICT (id) DO NOTHING;

INSERT INTO sensors (id, source_type, sensor_type, road_segment_id, location, status)
VALUES 
    ('sensor_survey_van_01', 'real', 'imu_profilometer', 'segment_mg_road_01', ST_GeomFromText('POINT Z (77.6082 12.9742 918.1)', 4326), 'active'),
    ('cctv_mg_junction_01', 'real', 'cctv_camera', 'segment_mg_road_01', ST_GeomFromText('POINT Z (77.6080 12.9740 924.5)', 4326), 'active'),
    ('sim_corridor_feed_01', 'simulation', 'imu_profilometer', 'segment_mg_road_01', ST_GeomFromText('POINT Z (77.6083 12.9743 918.1)', 4326), 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO road_defects (id, road_segment_id, damage_class, severity, est_diameter_mm, depth_penetration_mm, bitumen_infill_kg, priority_score, location, chainage_marker_m, verification_status, confidence)
VALUES 
    ('demo_001', 'segment_mg_road_01', 'D40', 5, 620, 68, 48.5, 94.20, ST_GeomFromText('POINT(77.6081 12.9741)', 4326), 12.4, 'verified', 0.96),
    ('demo_002', 'segment_mg_road_01', 'D20', 4, 450, 42, 28.0, 88.50, ST_GeomFromText('POINT(77.6082 12.9742)', 4326), 24.8, 'verified', 0.91),
    ('demo_020', 'segment_mg_road_01', 'D00', 2, 320, 30, 14.0, 72.00, ST_GeomFromText('POINT(77.6083 12.9743)', 4326), 38.2, 'verified', 0.88),
    ('demo_044', 'segment_mg_road_01', 'D44', 2, 1200, 5, 8.5, 54.10, ST_GeomFromText('POINT(77.6084 12.9744)', 4326), 52.0, 'pending', 0.82)
ON CONFLICT (id) DO NOTHING;
