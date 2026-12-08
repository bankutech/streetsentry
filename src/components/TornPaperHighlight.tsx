import React, { useId } from 'react';

interface TornPaperHighlightProps {
  children: React.ReactNode;
  className?: string;
  rotate?: number;
}

/**
 * Photorealistic Torn Paper Yellow Heading Highlight
 *
 * Simulates physical paper torn by hand from a legal pad / note sheet:
 * 1. Physical Jagged Rip Silhouette: Irregular, multi-frequency jagged tears on ALL 4 edges
 *    (top, bottom, left, right) with zero rounded corners.
 * 2. Exposed White Paper Pulp (Deckle Edge): Dual-layer cross-section where the surface yellow paper
 *    peels back, exposing the underlying white cellulose paper pulp along the ripped perimeter.
 * 3. Individual Stray Paper Fibers: Microscopic white cellulose fibers projecting outward past the tear.
 * 4. Authentic Matte Paper Texture: Subtle micro-fibers and warm paper surface grain.
 * 5. Slight Organic Paper Angle: Natural hand-placed rotation with zero cartoonish gradients.
 */
export const TornPaperHighlight: React.FC<TornPaperHighlightProps> = ({
  children,
  className = '',
  rotate = -0.9,
}) => {
  const uniqueId = useId().replace(/:/g, '_');
  const gradId = `tornYellowGrad_${uniqueId}`;
  const grainId = `tornPaperGrain_${uniqueId}`;
  const pulpGradId = `tornPulpGrad_${uniqueId}`;

  // Organic, high-frequency torn paper perimeter paths
  // Coordinate space: 600 x 80
  // Top edge: y ~ 9 to 14 with realistic jagged rip teeth
  // Right edge: x ~ 582 to 596 with toothy vertical hand tear
  // Bottom edge: y ~ 66 to 72 with irregular paper rip
  // Left edge: x ~ 4 to 18 with fibrous vertical rip

  // White paper pulp underlayer (slightly wider & ragged to simulate exposed torn paper cross-section)
  const pulpPath = `
    M 5,22
    L 8,17 L 11,19 L 14,14 L 18,16 L 22,11 L 38,13 L 56,10 L 74,13 L 95,9
    L 115,12 L 138,8 L 160,11 L 182,9 L 205,12 L 230,8 L 255,11 L 280,9
    L 305,12 L 330,8 L 355,11 L 380,9 L 405,12 L 430,8 L 455,11 L 480,9
    L 505,12 L 530,8 L 552,11 L 570,7 L 582,10 L 588,6
    L 592,13 L 586,18 L 595,24 L 588,31 L 597,38 L 589,46 L 596,53 L 587,60 L 593,67 L 585,73
    L 570,71 L 550,74 L 528,70 L 505,73 L 480,69 L 455,73 L 430,70 L 405,73
    L 380,69 L 355,73 L 330,70 L 305,73 L 280,69 L 255,73 L 230,70 L 205,73
    L 180,69 L 155,73 L 130,70 L 105,73 L 80,69 L 58,73 L 40,70 L 25,74 L 15,69
    L 18,63 L 10,57 L 17,50 L 9,43 L 16,36 L 8,29 L 14,23 Z
  `;

  // Main yellow paper body (sits inside the white pulp edge, revealing the white deckle edge)
  const paperBodyPath = `
    M 9,23
    L 12,18 L 15,20 L 17,16 L 22,18 L 26,13 L 42,15 L 60,12 L 78,15 L 98,11
    L 118,14 L 141,10 L 163,13 L 185,11 L 208,14 L 233,10 L 258,13 L 283,11
    L 308,14 L 333,10 L 358,13 L 383,11 L 408,14 L 433,10 L 458,13 L 483,11
    L 508,14 L 533,10 L 555,13 L 572,9 L 580,12 L 585,8
    L 589,15 L 583,20 L 591,26 L 584,33 L 593,40 L 585,48 L 592,55 L 583,62 L 589,68 L 581,71
    L 567,69 L 547,72 L 525,68 L 502,71 L 477,67 L 452,71 L 427,68 L 402,71
    L 377,67 L 352,71 L 327,68 L 302,71 L 277,67 L 252,71 L 227,68 L 202,71
    L 177,67 L 152,71 L 127,68 L 102,71 L 77,67 L 55,71 L 37,68 L 22,72 L 13,67
    L 15,61 L 8,55 L 14,48 L 7,41 L 13,34 L 6,27 L 12,21 Z
  `;

  return (
    <span
      className={`relative inline-block px-4 sm:px-6 py-1.5 sm:py-2 mx-1 my-0.5 align-middle select-text ${className}`}
      style={{
        transform: `rotate(${rotate}deg)`,
        transformOrigin: 'center center',
      }}
    >
      {/* Photorealistic Hand-Torn Paper SVG Layer */}
      <svg
        viewBox="0 0 600 80"
        preserveAspectRatio="none"
        className="absolute inset-0 -top-1.5 -bottom-1.5 -left-2.5 -right-2.5 w-[calc(100%+20px)] h-[calc(100%+12px)] pointer-events-none select-none overflow-visible"
        aria-hidden="true"
      >
        <defs>
          {/* Authentic Warm Legal Pad Yellow (Natural, unbleached, non-neon matte yellow) */}
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="12%" stopColor="#fde047" />
            <stop offset="70%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#eab308" />
          </linearGradient>

          {/* Paper Pulp Cross-Section Gradient (raw white/ivory cellulose fibers) */}
          <linearGradient id={pulpGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="50%" stopColor="#fefce8" />
            <stop offset="100%" stopColor="#fdfbf4" />
          </linearGradient>

          {/* Microscopic Paper Grain & Cross-Hatch Fibers */}
          <pattern id={grainId} width="12" height="12" patternUnits="userSpaceOnUse">
            <line x1="0" y1="3" x2="12" y2="3" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
            <line x1="0" y1="7" x2="12" y2="7" stroke="rgba(161,98,7,0.08)" strokeWidth="0.6" />
            <line x1="0" y1="11" x2="12" y2="11" stroke="rgba(255,255,255,0.3)" strokeWidth="0.5" />
            <line x1="4" y1="0" x2="4" y2="12" stroke="rgba(161,98,7,0.05)" strokeWidth="0.5" strokeDasharray="1 3" />
            <line x1="9" y1="0" x2="9" y2="12" stroke="rgba(255,255,255,0.25)" strokeWidth="0.5" strokeDasharray="2 2" />
          </pattern>
        </defs>

        {/* LAYER 1: Tactile Contact Shadow (Clean, sharp 1px offset, not blurry drop-shadow) */}
        <path
          d={pulpPath}
          fill="rgba(28, 25, 23, 0.12)"
          transform="translate(0.5, 1.2)"
        />

        {/* LAYER 2: Exposed White Paper Pulp & Deckle Edge (the fibrous torn cross-section) */}
        <path
          d={pulpPath}
          fill={`url(#${pulpGradId})`}
          stroke="#fefce8"
          strokeWidth="0.5"
        />

        {/* LAYER 3: Main Yellow Legal-Pad Ripped Paper Body */}
        <path
          d={paperBodyPath}
          fill={`url(#${gradId})`}
          stroke="#eab308"
          strokeWidth="0.35"
        />

        {/* LAYER 4: Physical Paper Grain & Fiber Overlay */}
        <path
          d={paperBodyPath}
          fill={`url(#${grainId})`}
          opacity="0.6"
        />

        {/* LAYER 5: Organic Ripped Deckle Fringe - Tiny White Paper Fibers Projecting Along Tear */}
        <g stroke="#ffffff" strokeWidth="1" strokeLinecap="round" opacity="0.9">
          {/* Left Tear Stray Fibers */}
          <line x1="6" y1="19" x2="10" y2="21" />
          <line x1="7" y1="28" x2="11" y2="29" />
          <line x1="5" y1="38" x2="9" y2="39" />
          <line x1="6" y1="46" x2="10" y2="47" />
          <line x1="8" y1="58" x2="12" y2="59" />

          {/* Top Tear Micro-Fibers */}
          <line x1="65" y1="9" x2="68" y2="12" />
          <line x1="150" y1="8" x2="152" y2="11" />
          <line x1="240" y1="8" x2="242" y2="11" />
          <line x1="340" y1="8" x2="343" y2="11" />
          <line x1="440" y1="8" x2="442" y2="11" />
          <line x1="538" y1="7" x2="540" y2="10" />

          {/* Right Tear Stray Fibers */}
          <line x1="587" y1="17" x2="593" y2="18" />
          <line x1="588" y1="29" x2="594" y2="30" />
          <line x1="589" y1="42" x2="595" y2="43" />
          <line x1="587" y1="56" x2="594" y2="57" />
          <line x1="585" y1="67" x2="591" y2="68" />

          {/* Bottom Tear Micro-Fibers */}
          <line x1="90" y1="71" x2="93" y2="68" />
          <line x1="210" y1="71" x2="212" y2="68" />
          <line x1="310" y1="71" x2="313" y2="68" />
          <line x1="420" y1="71" x2="422" y2="68" />
          <line x1="515" y1="72" x2="517" y2="69" />
        </g>
      </svg>

      {/* Foreground Highlighted Text */}
      <span className="relative z-10 text-stone-900 font-editorial font-normal italic tracking-tight">
        {children}
      </span>
    </span>
  );
};
