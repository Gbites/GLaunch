import React from 'react';
import { Upload, RotateCcw } from 'lucide-react';

export const DEFAULT_BLOCK_ICON = 'block:grass';

export const BLOCK_ICON_PRESETS = [
  { id: 'block:grass', label: 'Grass Block' },
  { id: 'block:diamond', label: 'Diamond Ore' },
  { id: 'block:emerald', label: 'Emerald Ore' },
  { id: 'block:redstone', label: 'Redstone Ore' },
  { id: 'block:obsidian', label: 'Obsidian' },
  { id: 'block:planks', label: 'Oak Planks' },
  { id: 'block:endstone', label: 'End Stone' },
  { id: 'block:magma', label: 'Magma Block' }
];

function renderBlockArt(presetId) {
  switch (presetId) {
    case 'block:diamond':
      return (
        <svg viewBox="0 0 8 8" shapeRendering="crispEdges" className="w-full h-full">
          <rect width="8" height="8" fill="#52525B" />
          <rect x="0" y="0" width="2" height="1" fill="#63636E" />
          <rect x="5" y="1" width="2" height="1" fill="#44444C" />
          <rect x="1" y="5" width="2" height="1" fill="#44444C" />
          <rect x="1" y="1" width="2" height="1" fill="#22D3EE" />
          <rect x="5" y="2" width="1" height="2" fill="#67E8F9" />
          <rect x="2" y="4" width="2" height="1" fill="#06B6D4" />
          <rect x="1" y="6" width="1" height="1" fill="#67E8F9" />
          <rect x="5" y="5" width="2" height="2" fill="#22D3EE" />
          <rect x="6" y="5" width="1" height="1" fill="#A5F3FC" />
        </svg>
      );
    case 'block:emerald':
      return (
        <svg viewBox="0 0 8 8" shapeRendering="crispEdges" className="w-full h-full">
          <rect width="8" height="8" fill="#52525B" />
          <rect x="0" y="2" width="1" height="2" fill="#63636E" />
          <rect x="4" y="0" width="2" height="1" fill="#44444C" />
          <rect x="2" y="1" width="1" height="2" fill="#22C55E" />
          <rect x="5" y="1" width="2" height="2" fill="#4ADE80" />
          <rect x="6" y="1" width="1" height="1" fill="#BBF7D0" />
          <rect x="1" y="5" width="2" height="2" fill="#16A34A" />
          <rect x="5" y="5" width="1" height="1" fill="#4ADE80" />
          <rect x="4" y="3" width="1" height="1" fill="#22C55E" />
        </svg>
      );
    case 'block:redstone':
      return (
        <svg viewBox="0 0 8 8" shapeRendering="crispEdges" className="w-full h-full">
          <rect width="8" height="8" fill="#52525B" />
          <rect x="1" y="1" width="1" height="1" fill="#EF4444" />
          <rect x="4" y="2" width="2" height="1" fill="#F87171" />
          <rect x="2" y="3" width="1" height="2" fill="#DC2626" />
          <rect x="6" y="4" width="1" height="2" fill="#EF4444" />
          <rect x="1" y="6" width="2" height="1" fill="#F87171" />
          <rect x="4" y="5" width="1" height="2" fill="#DC2626" />
          <rect x="5" y="6" width="1" height="1" fill="#FCA5A5" />
        </svg>
      );
    case 'block:obsidian':
      return (
        <svg viewBox="0 0 8 8" shapeRendering="crispEdges" className="w-full h-full">
          <rect width="8" height="8" fill="#14111E" />
          <rect x="1" y="0" width="2" height="1" fill="#2E1065" />
          <rect x="5" y="1" width="2" height="2" fill="#3B0764" />
          <rect x="1" y="3" width="2" height="2" fill="#1E1B4B" />
          <rect x="3" y="2" width="1" height="1" fill="#6D28D9" />
          <rect x="4" y="5" width="2" height="2" fill="#2E1065" />
          <rect x="0" y="6" width="2" height="2" fill="#3B0764" />
          <rect x="6" y="6" width="1" height="1" fill="#5B21B6" />
        </svg>
      );
    case 'block:planks':
      return (
        <svg viewBox="0 0 8 8" shapeRendering="crispEdges" className="w-full h-full">
          <rect width="8" height="8" fill="#A16E3F" />
          <rect x="0" y="0" width="8" height="1" fill="#B6804D" />
          <rect x="0" y="2" width="8" height="1" fill="#7D522B" />
          <rect x="3" y="0" width="1" height="2" fill="#7D522B" />
          <rect x="0" y="3" width="8" height="1" fill="#B6804D" />
          <rect x="0" y="5" width="8" height="1" fill="#7D522B" />
          <rect x="6" y="3" width="1" height="2" fill="#7D522B" />
          <rect x="1" y="6" width="1" height="2" fill="#7D522B" />
        </svg>
      );
    case 'block:endstone':
      return (
        <svg viewBox="0 0 8 8" shapeRendering="crispEdges" className="w-full h-full">
          <rect width="8" height="8" fill="#E3DDA7" />
          <rect x="1" y="1" width="2" height="1" fill="#CBC38A" />
          <rect x="5" y="2" width="2" height="1" fill="#B6AE75" />
          <rect x="2" y="4" width="2" height="2" fill="#CBC38A" />
          <rect x="6" y="5" width="1" height="2" fill="#B6AE75" />
          <rect x="0" y="6" width="2" height="1" fill="#EFEBC4" />
        </svg>
      );
    case 'block:magma':
      return (
        <svg viewBox="0 0 8 8" shapeRendering="crispEdges" className="w-full h-full">
          <rect width="8" height="8" fill="#3B1D1A" />
          <rect x="1" y="1" width="2" height="1" fill="#EA580C" />
          <rect x="5" y="0" width="2" height="2" fill="#F97316" />
          <rect x="3" y="3" width="2" height="2" fill="#FACC15" />
          <rect x="0" y="4" width="2" height="2" fill="#DC2626" />
          <rect x="5" y="5" width="2" height="2" fill="#F97316" />
          <rect x="2" y="6" width="2" height="1" fill="#EA580C" />
        </svg>
      );
    case 'block:grass':
    default:
      return (
        <svg viewBox="0 0 8 8" shapeRendering="crispEdges" className="w-full h-full">
          <rect width="8" height="8" fill="#7B5434" />
          <rect x="1" y="3" width="1" height="1" fill="#634227" />
          <rect x="5" y="4" width="2" height="1" fill="#634227" />
          <rect x="2" y="6" width="2" height="1" fill="#593B22" />
          <rect x="6" y="6" width="1" height="1" fill="#8C623E" />
          <rect x="0" y="0" width="8" height="2" fill="#55A630" />
          <rect x="0" y="0" width="3" height="1" fill="#70C247" />
          <rect x="5" y="0" width="2" height="1" fill="#70C247" />
          <rect x="0" y="2" width="2" height="1" fill="#468C25" />
          <rect x="3" y="2" width="1" height="2" fill="#55A630" />
          <rect x="6" y="2" width="2" height="1" fill="#468C25" />
        </svg>
      );
  }
}

export default function InstanceIcon({
  iconUrl = '',
  name = 'Instance',
  size = 32,
  className = ''
}) {
  const [imgFailed, setImgFailed] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [iconUrl]);

  const effective = iconUrl || DEFAULT_BLOCK_ICON;
  const isCustomImage =
    !effective.startsWith('block:') &&
    !imgFailed &&
    (effective.startsWith('data:') || effective.startsWith('https://') || effective.startsWith('http://'));

  return (
    <div
      style={{ width: size, height: size }}
      className={`rounded-[4px] border border-white/15 bg-[#18181B] overflow-hidden shrink-0 flex items-center justify-center shadow-sm ${className}`}
      title={name}
    >
      {isCustomImage ? (
        <img
          src={effective}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        renderBlockArt(effective.startsWith('block:') ? effective : DEFAULT_BLOCK_ICON)
      )}
    </div>
  );
}

export function InstanceIconPicker({ value = '', onChange, onPickCustom }) {
  const effective = value || DEFAULT_BLOCK_ICON;
  const isCustom = !effective.startsWith('block:');

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <InstanceIcon iconUrl={effective} size={32} />
          <span className="font-mono text-[10.5px] text-zinc-400">
            {isCustom
              ? 'Custom image'
              : BLOCK_ICON_PRESETS.find((p) => p.id === effective)?.label || 'Grass Block'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPickCustom}
            className="px-2.5 py-1 rounded-[4px] border border-white/15 bg-[#09090B] hover:bg-white/[0.06] text-[11px] text-zinc-200 flex items-center gap-1.5"
          >
            <Upload className="w-3 h-3" />
            <span>Choose Image</span>
          </button>
          {effective !== DEFAULT_BLOCK_ICON && (
            <button
              type="button"
              onClick={() => onChange(DEFAULT_BLOCK_ICON)}
              title="Reset to default Grass Block"
              className="p-1.5 rounded-[4px] border border-white/10 text-zinc-400 hover:text-zinc-100"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {BLOCK_ICON_PRESETS.map((preset) => {
          const active = effective === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              title={preset.label}
              onClick={() => onChange(preset.id)}
              className={`p-0.5 rounded-[5px] border transition-transform hover:scale-110 ${
                active ? 'accent-border ring-1 ring-white/30 bg-white/10' : 'border-white/10 opacity-80 hover:opacity-100'
              }`}
            >
              <InstanceIcon iconUrl={preset.id} name={preset.label} size={22} className="border-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
