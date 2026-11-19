import React, { useState } from 'react';

export type NavTabId =
  | 'overview'
  | 'digital-twin'
  | 'traffic'
  | 'inspection'
  | 'hazards'
  | 'telemetry'
  | 'reports'
  | 'sources'
  | 'admin';

interface NavItem {
  id: NavTabId;
  label: string;
  phase: number;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', phase: 1 },
  { id: 'digital-twin', label: 'Digital Twin', phase: 2 },
  { id: 'traffic', label: 'Traffic', phase: 4 },
  { id: 'inspection', label: 'Inspection', phase: 5 },
  { id: 'hazards', label: 'Hazards', phase: 5 },
  { id: 'telemetry', label: 'Telemetry', phase: 3 },
  { id: 'reports', label: 'Reports', phase: 6 },
  { id: 'sources', label: 'Sources', phase: 6 },
  { id: 'admin', label: 'Admin', phase: 6 },
];

interface CommandShellNavProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  serverHealthy: boolean;
}

export const CommandShellNav: React.FC<CommandShellNavProps> = ({
  activeTab,
  onSelectTab,
  serverHealthy,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-[#0A0A0C]/95 backdrop-blur-md border-b border-white/10 text-[#F4F3EF]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between h-14">
        {/* Brand and Command Shell Badge */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onSelectTab('overview')}
            className="flex items-center gap-2 group text-left"
          >
            <div className="w-6 h-6 border border-white/20 flex items-center justify-center bg-white/[0.03]">
              <div className="w-2.5 h-2.5 bg-[#E65A28]" />
            </div>
            <div>
              <span className="font-heading font-bold text-sm tracking-tight text-[#F4F3EF] group-hover:text-white transition-colors">
                STREETSENTRY
              </span>
              <span className="hidden sm:inline-block ml-2 text-[10px] font-mono tracking-wider text-[#F4F3EF]/40 uppercase">
                DIGITAL TWIN
              </span>
            </div>
          </button>

          {/* Server Health Status Badge */}
          <div className="hidden md:flex items-center gap-1.5 px-2 py-0.5 border border-white/10 bg-white/[0.02] text-[10px] font-mono">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                serverHealthy ? 'bg-[#E65A28] animate-pulse' : 'bg-red-500'
              }`}
            />
            <span className="text-[#F4F3EF]/60">
              {serverHealthy ? 'BACKEND 200' : 'DISCONNECTED'}
            </span>
          </div>
        </div>

        {/* Desktop Navigation */}
        <nav className="hidden lg:flex items-center space-x-1" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`px-3 py-1.5 text-xs font-mono transition-colors border relative ${
                  isActive
                    ? 'border-[#E65A28] text-white bg-[#E65A28]/10 font-medium'
                    : 'border-transparent text-[#F4F3EF]/60 hover:text-[#F4F3EF] hover:border-white/10'
                }`}
              >
                {item.label}
                {item.phase > 1 && (
                  <span className="ml-1.5 text-[9px] text-[#F4F3EF]/30">
                    P{item.phase}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Mobile menu toggle */}
        <div className="lg:hidden flex items-center gap-2">
          <span className="text-[11px] font-mono text-[#E65A28] uppercase">
            {activeTab}
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle Navigation Menu"
            className="p-1.5 border border-white/10 text-[#F4F3EF] hover:bg-white/5 text-xs font-mono"
          >
            {mobileMenuOpen ? 'CLOSE' : 'MENU'}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#0A0A0C] px-4 py-3 space-y-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full text-left px-3 py-2 text-xs font-mono flex items-center justify-between border ${
                activeTab === item.id
                  ? 'border-[#E65A28] text-white bg-[#E65A28]/10'
                  : 'border-transparent text-[#F4F3EF]/70 hover:bg-white/5'
              }`}
            >
              <span>{item.label}</span>
              <span className="text-[10px] text-[#F4F3EF]/40 font-mono">
                Phase {item.phase}
              </span>
            </button>
          ))}
        </div>
      )}
    </header>
  );
};
