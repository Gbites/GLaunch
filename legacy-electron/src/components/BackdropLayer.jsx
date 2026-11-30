import React from 'react';

export const BACKDROP_PRESETS = [
  { id: 'aurora', label: 'Aurora Aura', desc: 'Dynamic accent glow mesh' },
  { id: 'voxel', label: 'Voxel Dusk', desc: 'Stylized blocky twilight' },
  { id: 'midnight', label: 'Midnight Peak', desc: 'Deep alpine night ridge' },
  { id: 'grid', label: 'Tech Grid', desc: 'Crisp precision matrix' },
  { id: 'graphite', label: 'Graphite', desc: 'Brushed slate gradient' },
  { id: 'oled', label: 'Pure OLED', desc: 'Solid #09090B obsidian' }
];

const VOXEL_SVG = (
  <svg
    viewBox="0 0 1200 720"
    preserveAspectRatio="xMidYMid slice"
    className="w-full h-full"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="vxSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#090d1a" />
        <stop offset="55%" stopColor="#16142a" />
        <stop offset="100%" stopColor="#261321" />
      </linearGradient>
      <radialGradient id="vxSun" cx="72%" cy="32%" r="38%">
        <stop offset="0%" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.45" />
        <stop offset="55%" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.12" />
        <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect width="1200" height="720" fill="url(#vxSky)" />
    <rect width="1200" height="720" fill="url(#vxSun)" />
    {/* Subtle blocky stars */}
    <g fill="#fafafa" fillOpacity="0.32">
      <rect x="140" y="95" width="4" height="4" />
      <rect x="290" y="140" width="6" height="6" />
      <rect x="470" y="72" width="4" height="4" />
      <rect x="640" y="128" width="5" height="5" />
      <rect x="980" y="88" width="5" height="5" />
      <rect x="1080" y="170" width="4" height="4" />
    </g>
    {/* Blocky square sun */}
    <rect x="815" y="180" width="76" height="76" rx="4" fill="rgb(var(--accent-rgb))" fillOpacity="0.72" />
    {/* Far voxel ridge */}
    <path
      d="M0 520 H140 V460 H260 V420 H410 V475 H580 V390 H730 V450 H920 V410 H1060 V470 H1200 V720 H0 Z"
      fill="#10131e"
    />
    {/* Mid voxel terrain */}
    <path
      d="M0 570 H110 V520 H240 V555 H390 V495 H530 V540 H710 V490 H880 V530 H1030 V485 H1200 V720 H0 Z"
      fill="#0d0f17"
    />
    {/* Foreground grass & dirt silhouette blocks */}
    <path
      d="M0 630 H180 V600 H340 V640 H540 V590 H700 V625 H900 V585 H1080 V620 H1200 V720 H0 Z"
      fill="#090b10"
    />
    <g fill="rgb(var(--accent-rgb))" fillOpacity="0.35">
      <rect x="180" y="600" width="160" height="6" />
      <rect x="540" y="590" width="160" height="6" />
      <rect x="900" y="585" width="180" height="6" />
    </g>
  </svg>
);

const MIDNIGHT_SVG = (
  <svg
    viewBox="0 0 1200 720"
    preserveAspectRatio="xMidYMid slice"
    className="w-full h-full"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="mnSky" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#070b14" />
        <stop offset="50%" stopColor="#101827" />
        <stop offset="100%" stopColor="#0b0914" />
      </linearGradient>
      <radialGradient id="mnMoon" cx="28%" cy="28%" r="45%">
        <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.24" />
        <stop offset="50%" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.14" />
        <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect width="1200" height="720" fill="url(#mnSky)" />
    <rect width="1200" height="720" fill="url(#mnMoon)" />
    <polygon points="0,720 0,480 220,330 430,490 680,290 920,460 1200,340 1200,720" fill="#0d111b" />
    <polygon points="0,720 0,560 310,430 560,570 810,410 1070,545 1200,490 1200,720" fill="#090b12" />
  </svg>
);

export default function BackdropLayer({ appearance }) {
  const preset = appearance?.backdropPreset || 'aurora';
  if (preset === 'oled') return null;

  const blurPx = Math.max(0, Math.min(18, Number(appearance?.backdropBlur) || 0));
  const dimOpacity = Math.max(0.25, Math.min(0.92, (Number(appearance?.backdropDim) || 62) / 100));
  const hasCustom = preset === 'custom' && Boolean(appearance?.customBgUrl);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <div
        className="absolute inset-0"
        style={{
          filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
          transform: blurPx > 0 ? 'scale(1.06)' : undefined
        }}
      >
        {hasCustom && (
          <img
            src={appearance.customBgUrl}
            alt=""
            className="w-full h-full object-cover select-none"
          />
        )}

        {preset === 'aurora' && (
          <div
            className="w-full h-full"
            style={{
              background:
                'radial-gradient(68% 60% at 82% 14%, rgba(var(--accent-rgb), 0.24), transparent 68%), ' +
                'radial-gradient(55% 50% at 15% 88%, rgba(56, 189, 248, 0.14), transparent 66%), ' +
                'radial-gradient(45% 45% at 50% 48%, rgba(var(--accent-rgb), 0.08), transparent 72%), ' +
                'linear-gradient(160deg, #0b0d14 0%, #09090b 55%, #110c10 100%)'
            }}
          />
        )}

        {preset === 'voxel' && VOXEL_SVG}
        {preset === 'midnight' && MIDNIGHT_SVG}

        {preset === 'graphite' && (
          <div
            className="w-full h-full"
            style={{
              background: 'linear-gradient(155deg, #161922 0%, #0d0f14 55%, #09090b 100%)'
            }}
          />
        )}

        {preset === 'grid' && (
          <div
            className="w-full h-full bg-[#09090B]"
            style={{
              backgroundImage:
                'linear-gradient(rgba(var(--accent-rgb), 0.09) 1px, transparent 1px), ' +
                'linear-gradient(90deg, rgba(var(--accent-rgb), 0.09) 1px, transparent 1px)',
              backgroundSize: '32px 32px'
            }}
          />
        )}
      </div>

      {/* Adjustable dark contrast scrim so UI cards always read crisply */}
      <div
        className="absolute inset-0"
        style={{
          backgroundColor: `rgba(9, 9, 11, ${preset === 'aurora' ? dimOpacity * 0.45 : dimOpacity})`
        }}
      />
    </div>
  );
}
