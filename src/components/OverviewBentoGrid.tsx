import React, { useEffect, useState } from 'react';

interface OverviewBentoGridProps {
  onNavigateToTwin: () => void;
  onNavigateToTraffic: () => void;
  onNavigateToTelemetry: () => void;
}

export const OverviewBentoGrid: React.FC<OverviewBentoGridProps> = ({
  onNavigateToTwin,
  onNavigateToTraffic,
  onNavigateToTelemetry,
}) => {
  const [mounted, setMounted] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: -100, y: -100 });
  const [cardTilts, setCardTilts] = useState<Record<string, { x: number; y: number }>>({});

  useEffect(() => {
    setMounted(true);

    const handleMouseMove = (e: MouseEvent) => {
      setCursorPos({ x: e.clientX, y: e.clientY });
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  const handleCardMouseMove = (id: string, e: React.MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    // Maximum 8 degrees tilt as required
    const rotX = Math.max(-8, Math.min(8, -(y / (rect.height / 2)) * 6));
    const rotY = Math.max(-8, Math.min(8, (x / (rect.width / 2)) * 6));
    setCardTilts((prev) => ({ ...prev, [id]: { x: rotX, y: rotY } }));
  };

  const handleCardMouseLeave = (id: string) => {
    setCardTilts((prev) => ({ ...prev, [id]: { x: 0, y: 0 } }));
  };

  const getTiltStyle = (id: string) => {
    const tilt = cardTilts[id];
    if (!tilt || (tilt.x === 0 && tilt.y === 0)) return {};
    return {
      transform: `perspective(1000px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
      transition: 'transform 0.15s ease-out',
    };
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F4F3EF] p-4 sm:p-6 lg:p-8 bg-grain relative">
      {/* Subtle Custom Cursor (Desktop only, non-reduced motion) */}
      <div
        className="hidden md:block pointer-events-none fixed w-4 h-4 rounded-full border border-[#E65A28] -translate-x-1/2 -translate-y-1/2 z-50 transition-transform duration-75 ease-out opacity-80"
        style={{ left: `${cursorPos.x}px`, top: `${cursorPos.y}px` }}
      />

      {/* Header section with Kinetic Type entrance */}
      <header className="max-w-7xl mx-auto mb-8">
        <div className="flex items-center gap-2 mb-2 text-xs font-mono text-[#E65A28]">
          <span className="w-1.5 h-1.5 bg-[#E65A28]" />
          <span>ROAD MONITORING COMMAND SHELL · BENGALURU ARTERIAL</span>
        </div>
        <h1
          className={`text-3xl sm:text-5xl font-extrabold tracking-tight font-heading transition-all duration-700 ${
            mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
          }`}
        >
          StreetSentry Digital Twin
        </h1>
        <p className="text-sm text-[#F4F3EF]/70 max-w-2xl mt-2 leading-relaxed">
          Corridor monitoring across physical road segments. Camera counts, inductive loop counts,
          and vehicle dynamics live in one command interface.
        </p>
      </header>

      {/* Asymmetric Bento Grid */}
      <div className="bentoGrid max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {/* Bento Cell 1: Hero Digital Twin Viewport Callout (Spans 2 cols, 2 rows) */}
        <div
          style={getTiltStyle('cell-twin')}
          onMouseMove={(e) => handleCardMouseMove('cell-twin', e)}
          onMouseLeave={() => handleCardMouseLeave('cell-twin')}
          className="md:col-span-2 lg:col-span-2 row-span-2 bg-[#0A0A0C] border border-white/10 p-6 flex flex-col justify-between relative group hover:border-[#E65A28]/40 transition-colors"
        >
          <div>
            <div className="flex items-center justify-between text-xs font-mono text-[#F4F3EF]/50 mb-3">
              <span>CORRIDOR 01 · MG ROAD</span>
              <span className="px-1.5 py-0.5 border border-white/10 text-[10px] text-[#E65A28]">
                REAL-TIME
              </span>
            </div>
            <h2 className="text-xl font-bold font-heading text-[#F4F3EF] mb-2">
              3D Road Corridor Twin
            </h2>
            <p className="text-xs text-[#F4F3EF]/70 leading-relaxed mb-4">
              64-meter dual-carriageway segment with real pavement elevation, lane markings,
              lighting presets, and vehicle positioning.
            </p>
          </div>

          <div className="h-44 bg-white/[0.02] border border-white/10 p-4 flex flex-col justify-between my-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#F4F3EF]/60">
              <span>SURVEY STATION: 12+180</span>
              <span>LANES: 4 ACTIVE</span>
            </div>
            <div className="flex items-center justify-center gap-3 py-6">
              <span className="text-3xl font-mono font-bold text-white tabular-nums">48</span>
              <span className="text-xs text-[#F4F3EF]/60 font-mono">VEHICLES / MIN</span>
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-[#F4F3EF]/40">
              <span>SOURCE: CCTV_INFERENCE</span>
              <span>UPDATED: 4s AGO</span>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 flex items-center justify-between">
            <span className="text-xs font-mono text-[#F4F3EF]/40">PHASE 2 WORKSPACE</span>
            <button
              type="button"
              onClick={onNavigateToTwin}
              className="px-3 py-1.5 text-xs font-mono border border-[#E65A28] bg-[#E65A28] text-[#0A0A0C] font-semibold hover:bg-white hover:border-white transition-colors"
            >
              Open Digital Twin →
            </button>
          </div>
        </div>

        {/* Bento Cell 2: Live Flow Rate Metric (1 col) */}
        <div
          style={getTiltStyle('cell-flow')}
          onMouseMove={(e) => handleCardMouseMove('cell-flow', e)}
          onMouseLeave={() => handleCardMouseLeave('cell-flow')}
          className="bg-[#0A0A0C] border border-white/10 p-5 flex flex-col justify-between hover:border-white/20 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-[#F4F3EF]/50">
            <span>FLOW RATE</span>
            <span className="px-1 py-0.5 border border-white/10 text-[9px] text-emerald-400">
              REAL
            </span>
          </div>
          <div className="my-4">
            <div className="text-3xl font-bold font-mono text-white tabular-nums">1,420</div>
            <div className="text-[11px] font-mono text-[#F4F3EF]/60 mt-1">Vehicles per hour</div>
          </div>
          <div className="text-[10px] font-mono text-[#F4F3EF]/40 pt-2 border-t border-white/10 flex justify-between">
            <span>LOOP SENSOR #04</span>
            <span>LAG: 2.1s</span>
          </div>
        </div>

        {/* Bento Cell 3: Mean Speed Metric (1 col) */}
        <div
          style={getTiltStyle('cell-speed')}
          onMouseMove={(e) => handleCardMouseMove('cell-speed', e)}
          onMouseLeave={() => handleCardMouseLeave('cell-speed')}
          className="bg-[#0A0A0C] border border-white/10 p-5 flex flex-col justify-between hover:border-white/20 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-[#F4F3EF]/50">
            <span>AVERAGE SPEED</span>
            <span className="px-1 py-0.5 border border-white/10 text-[9px] text-emerald-400">
              REAL
            </span>
          </div>
          <div className="my-4">
            <div className="text-3xl font-bold font-mono text-white tabular-nums">41.8</div>
            <div className="text-[11px] font-mono text-[#F4F3EF]/60 mt-1">Kilometers per hour</div>
          </div>
          <div className="text-[10px] font-mono text-[#F4F3EF]/40 pt-2 border-t border-white/10 flex justify-between">
            <span>RADAR UNIT R-12</span>
            <span>OBSERVED 12s AGO</span>
          </div>
        </div>

        {/* Bento Cell 4: Road Distress Index (1 col) */}
        <div
          style={getTiltStyle('cell-pci')}
          onMouseMove={(e) => handleCardMouseMove('cell-pci', e)}
          onMouseLeave={() => handleCardMouseLeave('cell-pci')}
          className="bg-[#0A0A0C] border border-white/10 p-5 flex flex-col justify-between hover:border-white/20 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-[#F4F3EF]/50">
            <span>PAVEMENT CONDITION</span>
            <span className="px-1 py-0.5 border border-white/10 text-[9px] text-[#E65A28]">
              ASTM D6433
            </span>
          </div>
          <div className="my-4">
            <div className="text-3xl font-bold font-mono text-white tabular-nums">74 / 100</div>
            <div className="text-[11px] font-mono text-[#F4F3EF]/60 mt-1">PCI rating: Satisfactory</div>
          </div>
          <div className="text-[10px] font-mono text-[#F4F3EF]/40 pt-2 border-t border-white/10 flex justify-between">
            <span>3 DEFECTS LOGGED</span>
            <span>SURVEY 2026-11</span>
          </div>
        </div>

        {/* Bento Cell 5: Traffic Simulation Status (1 col) */}
        <div
          style={getTiltStyle('cell-sim')}
          onMouseMove={(e) => handleCardMouseMove('cell-sim', e)}
          onMouseLeave={() => handleCardMouseLeave('cell-sim')}
          className="bg-[#0A0A0C] border border-white/10 p-5 flex flex-col justify-between hover:border-white/20 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-[#F4F3EF]/50">
            <span>TRAFFIC SYNTHESIS</span>
            <span className="px-1 py-0.5 border border-amber-500/30 text-[9px] text-amber-400">
              SIMULATION
            </span>
          </div>
          <div className="my-4">
            <div className="text-3xl font-bold font-mono text-white tabular-nums">SUMO 1.19</div>
            <div className="text-[11px] font-mono text-[#F4F3EF]/60 mt-1">Bicycle dynamics engine</div>
          </div>
          <div className="text-[10px] font-mono text-[#F4F3EF]/40 pt-2 border-t border-white/10 flex justify-between">
            <span>SEED: 0x4B2A</span>
            <button
              type="button"
              onClick={onNavigateToTraffic}
              className="text-[#E65A28] hover:underline"
            >
              Control →
            </button>
          </div>
        </div>

        {/* Bento Cell 6: Telemetry Ingestion Pipeline (Spans 2 cols on tablet/desktop) */}
        <div
          style={getTiltStyle('cell-telemetry')}
          onMouseMove={(e) => handleCardMouseMove('cell-telemetry', e)}
          onMouseLeave={() => handleCardMouseLeave('cell-telemetry')}
          className="md:col-span-2 lg:col-span-2 bg-[#0A0A0C] border border-white/10 p-5 flex flex-col justify-between hover:border-white/20 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-[#F4F3EF]/50 mb-2">
            <span>TELEMETRY INGESTION PIPELINE</span>
            <span className="px-1.5 py-0.5 border border-white/10 text-[9px] text-emerald-400">
              WEBSOCKET ACTIVE
            </span>
          </div>
          <p className="text-xs text-[#F4F3EF]/70 leading-relaxed mb-3">
            Laser profilometer vertical accelerations at 1,000 Hz. Ingested over dual WebSocket
            gateway with deduplication on event_id.
          </p>
          <div className="grid grid-cols-3 gap-2 py-2 text-center border-y border-white/10">
            <div>
              <div className="text-[10px] font-mono text-[#F4F3EF]/40">ROUGHNESS IRI</div>
              <div className="text-lg font-mono font-bold text-white tabular-nums">2.34 m/km</div>
            </div>
            <div>
              <div className="text-[10px] font-mono text-[#F4F3EF]/40">FRICTION μ</div>
              <div className="text-lg font-mono font-bold text-white tabular-nums">0.82</div>
            </div>
            <div>
              <div className="text-[10px] font-mono text-[#F4F3EF]/40">FRAME JITTER</div>
              <div className="text-lg font-mono font-bold text-white tabular-nums">1.4 ms</div>
            </div>
          </div>
          <div className="pt-3 flex items-center justify-between text-[10px] font-mono text-[#F4F3EF]/40">
            <span>EVENT DEDUPLICATION: PASS</span>
            <button
              type="button"
              onClick={onNavigateToTelemetry}
              className="text-[#E65A28] hover:underline"
            >
              View live stream →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
