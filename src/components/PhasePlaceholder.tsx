import React from 'react';

interface PhasePlaceholderProps {
  title: string;
  phaseNumber: number;
  phaseName: string;
  description: string;
  plannedFeatures: string[];
}

export const PhasePlaceholder: React.FC<PhasePlaceholderProps> = ({
  title,
  phaseNumber,
  phaseName,
  description,
  plannedFeatures,
}) => {
  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6 bg-grain">
      <div className="w-full max-w-2xl bg-[#0A0A0C] border border-white/10 p-8 relative overflow-hidden">
        {/* Subtle accent corner marker */}
        <div className="absolute top-0 right-0 w-12 h-12 overflow-hidden pointer-events-none">
          <div className="absolute transform rotate-45 bg-[#E65A28] text-[#0A0A0C] text-[9px] font-mono font-bold py-0.5 right-[-32px] top-[14px] w-[110px] text-center tracking-wider">
            PHASE {phaseNumber}
          </div>
        </div>

        <div className="flex items-center gap-2 mb-3">
          <span className="w-2 h-2 rounded-full bg-[#E65A28]" />
          <span className="text-[11px] font-mono tracking-widest text-[#E65A28] uppercase">
            Coming in phase {phaseNumber} · {phaseName}
          </span>
        </div>

        <h2 className="text-2xl font-bold tracking-tight text-[#F4F3EF] mb-2 font-heading">
          {title}
        </h2>

        <p className="text-sm text-[#F4F3EF]/70 mb-6 leading-relaxed">
          {description}
        </p>

        <div className="border-t border-white/10 pt-5">
          <h3 className="text-xs font-mono uppercase tracking-wider text-[#F4F3EF]/50 mb-3">
            Planned specifications
          </h3>
          <ul className="space-y-2">
            {plannedFeatures.map((feat, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-xs text-[#F4F3EF]/80 font-mono">
                <span className="text-[#E65A28] select-none font-bold">›</span>
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-[#F4F3EF]/40">
          <span>SOURCE: SYSTEM_SPEC</span>
          <span>STATUS: SCHEDULED</span>
        </div>
      </div>
    </div>
  );
};
