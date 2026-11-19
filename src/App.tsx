import React, { useEffect, useState } from 'react';
import { CommandShellNav, NavTabId } from './components/CommandShellNav';
import { OverviewBentoGrid } from './components/OverviewBentoGrid';
import { PhasePlaceholder } from './components/PhasePlaceholder';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTabId>('overview');
  const [serverHealthy, setServerHealthy] = useState<boolean>(true);

  // Synchronize initial deep-link parameters on load and popstate
  useEffect(() => {
    const handleUrlSync = () => {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab') as NavTabId | null;
      if (
        tabParam &&
        [
          'overview',
          'digital-twin',
          'traffic',
          'inspection',
          'hazards',
          'telemetry',
          'reports',
          'sources',
          'admin',
        ].includes(tabParam)
      ) {
        setActiveTab(tabParam);
      }
    };

    handleUrlSync();
    window.addEventListener('popstate', handleUrlSync);
    return () => window.removeEventListener('popstate', handleUrlSync);
  }, []);

  // Check backend health periodically
  useEffect(() => {
    let active = true;
    const checkHealth = async () => {
      try {
        const res = await fetch('/api/health');
        if (active) setServerHealthy(res.ok);
      } catch {
        if (active) setServerHealthy(false);
      }
    };

    checkHealth();
    const timer = setInterval(checkHealth, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const handleSelectTab = (tab: NavTabId) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    if (tab === 'overview') {
      url.searchParams.delete('tab');
    } else {
      url.searchParams.set('tab', tab);
    }
    window.history.pushState({}, '', url.toString());
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F4F3EF] flex flex-col font-body selection:bg-[#E65A28]/30 selection:text-white">
      {/* Top Command Shell Navigation */}
      <CommandShellNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        serverHealthy={serverHealthy}
      />

      {/* Main View Area */}
      <main className="flex-1">
        {activeTab === 'overview' && (
          <OverviewBentoGrid
            onNavigateToTwin={() => handleSelectTab('digital-twin')}
            onNavigateToTraffic={() => handleSelectTab('traffic')}
            onNavigateToTelemetry={() => handleSelectTab('telemetry')}
          />
        )}

        {activeTab === 'digital-twin' && (
          <PhasePlaceholder
            title="3D Road Corridor Digital Twin"
            phaseNumber={2}
            phaseName="Digital Twin Scene"
            description="Realistic 64m dual-carriageway street with buildings, trees, streetlights, lane markings, moving vehicles, orbit camera, macro-view transition, and time-of-day presets."
            plannedFeatures={[
              'Three.js 64m arterial road geometry with elevation camber and curbs',
              'Four active lane splines with vehicles bound to lane paths',
              'OrbitControls with smooth macro-view camera position transitions',
              'Vehicle click-to-inspect card with speed, type, and source provenance',
              'Weather and time presets (morning, sunset, night, monsoon)',
            ]}
          />
        )}

        {activeTab === 'traffic' && (
          <PhasePlaceholder
            title="Traffic Analytics & Simulation Controls"
            phaseNumber={4}
            phaseName="Traffic Analytics & Simulation Control"
            description="Interactive ECharts visualizations with deterministic traffic simulation controls (start, pause, resume, reset, speed multiplier)."
            plannedFeatures={[
              'Vehicles per minute and flow rate time series by segment',
              'Class distribution mix (two-wheeler, passenger car, bus, freight truck)',
              'Deterministic random seed simulation execution for reproducible runs',
              'Bicycle dynamics steering and lateral lane change models',
            ]}
          />
        )}

        {activeTab === 'inspection' && (
          <PhasePlaceholder
            title="Pavement Inspection & Road Distress"
            phaseNumber={5}
            phaseName="Inspection & Hazards"
            description="Pavement distress markers, defect classification (potholes, cracks, rutting), confidence scores, and repair work orders."
            plannedFeatures={[
              'ASTM D6433 Pavement Condition Index (PCI) calculation',
              'RDD2022 road defect classification (D00, D10, D20, D40)',
              'Separation of AI confidence score from physical structural severity',
              'Operator audit workflow for verification and dispatch',
            ]}
          />
        )}

        {activeTab === 'hazards' && (
          <PhasePlaceholder
            title="Hazard Avoidance & Crash Scenarios"
            phaseNumber={5}
            phaseName="Inspection & Hazards"
            description="Kinematic collision physics, AASHTO stopping distances, and hazard avoidance scenarios (sudden braking, lane blockage, heavy rain)."
            plannedFeatures={[
              'Four-strategy scenario comparison matrix (Brake vs Swerve Left vs Swerve Right vs Continue)',
              'Tire-pavement friction curves across dry, wet, and heavy rain conditions',
              'Zero-notification safety guard: simulated hazards never fire live alerts',
              'Mechanical impact energy and unsprung suspension damage estimation',
            ]}
          />
        )}

        {activeTab === 'telemetry' && (
          <PhasePlaceholder
            title="Real-Time Telemetry Pipeline"
            phaseNumber={3}
            phaseName="Live Telemetry"
            description="Dual WebSocket live updates, event deduplication on event_id, staleness monitoring, and laser profilometer stream."
            plannedFeatures={[
              'Standard event schema: event_id, source_type, source_id, event_type, observed_at, ingested_at',
              'Event deduplication keeping vehicle counts strictly idempotent',
              'Staleness warning flag when data exceeds configurable threshold (60s)',
              'Automatic client reconnection with exponential backoff and jitter',
            ]}
          />
        )}

        {activeTab === 'reports' && (
          <PhasePlaceholder
            title="Municipal Inspection Reports"
            phaseNumber={6}
            phaseName="Hardening & Reports"
            description="Comprehensive corridor audits, official receipts, fee vouchers, and CSV exports."
            plannedFeatures={[
              'Non-blocking municipal CSV dataset export',
              'Executive corridor audit summary with PCI and IRI benchmarks',
              'Detailed work order and bitumen infill cost estimates',
            ]}
          />
        )}

        {activeTab === 'sources' && (
          <PhasePlaceholder
            title="Data Sources & Sensor Provenance"
            phaseNumber={6}
            phaseName="Hardening & Reports"
            description="Sensor inventory, camera feeds, radar loops, and explicit source provenance tagging (REAL vs SIMULATION)."
            plannedFeatures={[
              'Authoritative sensor catalog with hardware identifiers and calibration dates',
              'Strict source labeling: REAL vs SIMULATION tags on every data point',
              'Observation timestamp and ingestion timestamp staleness tracking',
            ]}
          />
        )}

        {activeTab === 'admin' && (
          <PhasePlaceholder
            title="System Administration & Audit Log"
            phaseNumber={6}
            phaseName="Hardening & Reports"
            description="Role-based access control (viewer, operator, admin) and immutable administrative audit logs."
            plannedFeatures={[
              'JWT authentication with hierarchical role permissions',
              'Immutable action audit log recording operator decisions and verifications',
              'PostgreSQL and Redis connection pool telemetry and health monitors',
            ]}
          />
        )}
      </main>

      {/* Global Command Shell Footer */}
      <footer className="border-t border-white/10 bg-[#0A0A0C] px-6 py-4 text-xs font-mono text-[#F4F3EF]/40 flex flex-col sm:flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="w-2 h-2 bg-[#E65A28]" />
          <span>STREETSENTRY PLATFORM · PHASE 1 COMMAND SHELL</span>
        </div>
        <div className="flex items-center gap-4">
          <span>ALL DATA TAGGED WITH PROVENANCE</span>
          <span>POSTGIS 16 · REDIS 7</span>
        </div>
      </footer>
    </div>
  );
};

export default App;
