import React, { useState } from 'react';
import { ImagePlus, List, Rows3, Maximize2, LayoutGrid, RotateCcw, Trash2 } from 'lucide-react';
import { DEFAULT_APPEARANCE, useAppearance } from '../utils/appearance';
import { LIST_STYLE_PRESETS } from '../utils/listLayout';
import { BACKDROP_PRESETS } from './BackdropLayer';
import ColorPickerPanel from './ColorPickerPanel';

const LAYOUT_ICON_MAP = {
  compact: List,
  card: Rows3,
  expanded: Maximize2,
  grid: LayoutGrid
};

const PRESET_SWATCH_BG = {
  aurora: 'radial-gradient(circle at 75% 25%, rgba(var(--accent-rgb), 0.55), #0b0d14 75%)',
  voxel: 'linear-gradient(180deg, #16142a 0%, #261321 65%, #090b10 100%)',
  midnight: 'linear-gradient(135deg, #0c1424 0%, #101827 55%, #090b12 100%)',
  grid: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 12px), #09090b',
  graphite: 'linear-gradient(145deg, #1b1f2a 0%, #09090b 100%)',
  oled: '#09090b'
};

export default function CustomizeView() {
  const { appearance, updateAppearance } = useAppearance();
  const [bgError, setBgError] = useState('');
  const [pickingBg, setPickingBg] = useState(false);

  const isWebDemo = Boolean(window.__GLAUNCH_WEB_DEMO__);
  const hasWallpaper = (appearance.backdropPreset || 'aurora') !== 'oled';

  const handlePickBackground = async () => {
    setBgError('');
    setPickingBg(true);
    try {
      const dataUrl = await window.glaunch?.pickBackgroundImage?.();
      if (dataUrl) {
        updateAppearance({ backdropPreset: 'custom', customBgUrl: dataUrl });
      }
    } catch (err) {
      setBgError(err.message || 'Could not load background image.');
    } finally {
      setPickingBg(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-8">
      <div className="max-w-2xl space-y-8 pb-8">
        <div className="border-b border-white/[0.08] pb-4 flex items-end justify-between gap-4">
          <div>
            <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
              Appearance Studio
            </div>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-zinc-50">
              Customize
            </h2>
          </div>
          <button
            type="button"
            onClick={() =>
              updateAppearance({
                ...DEFAULT_APPEARANCE,
                customBgUrl: ''
              })
            }
            className="px-2.5 py-1 rounded-[4px] border border-white/10 text-[11px] text-zinc-300 hover:bg-white/[0.05] flex items-center gap-1.5"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset All</span>
          </button>
        </div>

        {/* Background & Custom Wallpaper */}
        <section className="space-y-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            Background &amp; Wallpaper
          </div>

          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/[0.08] space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <div className="text-[13px] font-medium text-zinc-100">Launcher Backdrop</div>
                <div className="text-[11.5px] text-zinc-500">
                  Pick a built-in low-RAM scene or use your own picture
                </div>
              </div>

              <div className="flex items-center gap-2">
                {appearance.customBgUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateAppearance({
                        backdropPreset: 'aurora',
                        customBgUrl: ''
                      })
                    }
                    className="px-2.5 py-1.5 rounded-[4px] border border-white/10 text-[11.5px] text-zinc-400 hover:text-red-300 hover:bg-white/[0.05] flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear Photo</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={pickingBg || isWebDemo}
                  onClick={handlePickBackground}
                  title={isWebDemo ? 'Custom picture upload is disabled in the temporary web demo' : 'Choose PNG/JPG/WebP background'}
                  className="px-3 py-1.5 rounded-[4px] border border-white/15 bg-[#09090B] hover:bg-white/[0.06] text-[11.5px] font-medium text-zinc-100 flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <ImagePlus className="w-3.5 h-3.5 accent-text" />
                  <span>{pickingBg ? 'Loading...' : isWebDemo ? 'Upload Photo (Desktop Only)' : 'Put Custom Photo'}</span>
                </button>
              </div>
            </div>

            {bgError && (
              <div className="px-3 py-2 rounded-[4px] bg-red-500/10 border border-red-500/30 text-[11.5px] text-red-300">
                {bgError}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {BACKDROP_PRESETS.map((preset) => {
                const active = (appearance.backdropPreset || 'aurora') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      updateAppearance({
                        backdropPreset: preset.id,
                        surfaceTheme: ['oled', 'graphite', 'grid'].includes(preset.id) ? preset.id : 'oled'
                      })
                    }
                    className={`p-2.5 rounded-[5px] border text-left space-y-2 transition-colors ${
                      active
                        ? 'accent-border accent-bg-soft'
                        : 'bg-[#09090B] border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    <div
                      className="h-9 w-full rounded-[3px] border border-white/10"
                      style={{ background: PRESET_SWATCH_BG[preset.id] || '#09090b' }}
                    />
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[12px] font-medium text-zinc-100">{preset.label}</span>
                        {active && <span className="w-1.5 h-1.5 rounded-full accent-bar shrink-0" />}
                      </div>
                      <div className="text-[10.5px] text-zinc-500 truncate">{preset.desc}</div>
                    </div>
                  </button>
                );
              })}

              {appearance.customBgUrl && (
                <button
                  type="button"
                  onClick={() => updateAppearance({ backdropPreset: 'custom' })}
                  className={`p-2.5 rounded-[5px] border text-left space-y-2 transition-colors ${
                    appearance.backdropPreset === 'custom'
                      ? 'accent-border accent-bg-soft'
                      : 'bg-[#09090B] border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  <div className="h-9 w-full rounded-[3px] border border-white/10 overflow-hidden bg-black">
                    <img src={appearance.customBgUrl} alt="" className="w-full h-full object-cover" />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[12px] font-medium text-zinc-100">My Picture</span>
                      {appearance.backdropPreset === 'custom' && (
                        <span className="w-1.5 h-1.5 rounded-full accent-bar shrink-0" />
                      )}
                    </div>
                    <div className="text-[10.5px] text-zinc-500 truncate">Custom wallpaper</div>
                  </div>
                </button>
              )}
            </div>

            {hasWallpaper && (
              <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-white/[0.06]">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-zinc-200 font-medium">Darkness Overlay</span>
                    <span className="font-mono text-zinc-400 tabular-nums">{appearance.backdropDim ?? 62}%</span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={92}
                    value={appearance.backdropDim ?? 62}
                    onChange={(e) => updateAppearance({ backdropDim: Number.parseInt(e.target.value, 10) })}
                    className="w-full swiss-slider"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-zinc-200 font-medium">Backdrop Blur</span>
                    <span className="font-mono text-zinc-400 tabular-nums">{appearance.backdropBlur ?? 0}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={18}
                    value={appearance.backdropBlur ?? 0}
                    onChange={(e) => updateAppearance({ backdropBlur: Number.parseInt(e.target.value, 10) })}
                    className="w-full swiss-slider"
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Accent Color & Theme Code */}
        <section className="space-y-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            Accent &amp; Dynamic RGB
          </div>
          <ColorPickerPanel appearance={appearance} onUpdate={updateAppearance} />
        </section>

        {/* Interface Layout, Corners, Glow & Scale */}
        <section className="space-y-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            Layout, Geometry &amp; Motion
          </div>

          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/[0.08] space-y-3">
            <div>
              <div className="text-[13px] font-medium text-zinc-100">List Layout &amp; Style</div>
              <div className="text-[11.5px] text-zinc-500">
                Choose how versions and Modrinth items are arranged across lists
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {LIST_STYLE_PRESETS.map((preset) => {
                const active = appearance.listStyle === preset.id;
                const Icon = LAYOUT_ICON_MAP[preset.id] || List;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateAppearance({ listStyle: preset.id })}
                    className={`p-3 rounded-[5px] border text-left space-y-1.5 transition-colors ${
                      active
                        ? 'accent-border accent-bg-soft'
                        : 'bg-[#09090B] border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon className={`w-4 h-4 ${active ? 'accent-text' : 'text-zinc-400'}`} />
                      {active && <span className="w-1.5 h-1.5 rounded-full accent-bar" />}
                    </div>
                    <div className="text-[12px] font-medium text-zinc-100">{preset.label}</div>
                    <div className="text-[10.5px] text-zinc-500 leading-snug">{preset.description}</div>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-4">
              <div>
                <div className="text-[12.5px] font-medium text-zinc-100">UI Scale</div>
                <div className="text-[11px] text-zinc-500">
                  Adjust crisp window zoom density
                </div>
              </div>
              <div className="flex items-center gap-1 bg-[#09090B] p-1 rounded-[4px] border border-white/[0.08]">
                {[
                  { value: 0.9, label: '90%' },
                  { value: 1.0, label: '100%' },
                  { value: 1.1, label: '110%' }
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => updateAppearance({ uiScale: opt.value })}
                    className={`px-2.5 py-1 rounded-[3px] font-mono text-[11px] font-medium transition-colors ${
                      (appearance.uiScale || 1.0) === opt.value
                        ? 'accent-bg'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {[
              {
                title: 'Corner Radius',
                sub: 'Choose card & control edge geometry',
                key: 'cornerStyle',
                options: [
                  { id: 'sharp', label: 'Sharp' },
                  { id: 'default', label: 'Balanced' },
                  { id: 'soft', label: 'Soft' }
                ]
              },
              {
                title: 'Accent Glow',
                sub: 'Adjust hover glow intensity around accent actions',
                key: 'accentGlow',
                options: [
                  { id: 'off', label: 'Off' },
                  { id: 'subtle', label: 'Subtle' },
                  { id: 'vibrant', label: 'Vibrant' }
                ]
              }
            ].map((group) => (
              <div key={group.key} className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-4">
                <div>
                  <div className="text-[12.5px] font-medium text-zinc-100">{group.title}</div>
                  <div className="text-[11px] text-zinc-500">{group.sub}</div>
                </div>
                <div className="flex items-center gap-1 bg-[#09090B] p-1 rounded-[4px] border border-white/[0.08]">
                  {group.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateAppearance({ [group.key]: opt.id })}
                      className={`px-2.5 py-1 rounded-[3px] text-[11px] font-medium transition-colors ${
                        (appearance[group.key] || group.options[0].id) === opt.id
                          ? 'accent-bg font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-4">
              <div>
                <div className="text-[12.5px] font-medium text-zinc-100">Minimal Motion (Low RAM)</div>
                <div className="text-[11px] text-zinc-500">
                  Disables UI transitions &amp; click ripple effects for instant response
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(appearance.reducedMotion)}
                onClick={() => updateAppearance({ reducedMotion: !appearance.reducedMotion })}
                className={`w-10 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                  appearance.reducedMotion ? 'accent-bg' : 'bg-zinc-800'
                }`}
              >
                <span
                  style={{ backgroundColor: appearance.reducedMotion ? 'var(--accent-fg)' : undefined }}
                  className={`w-4 h-4 rounded-full transition-transform ${
                    appearance.reducedMotion ? 'translate-x-5' : 'bg-zinc-500 translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
