import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Copy, Check } from 'lucide-react';
import {
  clampByte,
  hsvToRgb,
  rgbToHsv,
  rgbToHex,
  encodeThemeString,
  decodeThemeString
} from '../utils/appearance';

const PRESET_SWATCHES = [
  { label: 'Monochrome', rgb: { r: 250, g: 250, b: 250 }, mode: 'monochrome' },
  { label: 'Emerald', rgb: { r: 34, g: 197, b: 94 }, mode: 'custom' },
  { label: 'Cyan', rgb: { r: 34, g: 211, b: 238 }, mode: 'custom' },
  { label: 'Azure', rgb: { r: 59, g: 130, b: 246 }, mode: 'custom' },
  { label: 'Violet', rgb: { r: 168, g: 85, b: 247 }, mode: 'custom' },
  { label: 'Crimson', rgb: { r: 244, g: 63, b: 94 }, mode: 'custom' },
  { label: 'Amber', rgb: { r: 245, g: 158, b: 11 }, mode: 'custom' }
];

export default function ColorPickerPanel({ appearance, onUpdate }) {
  const wheelRef = useRef(null);
  const wheelImgRef = useRef(null);
  const draggingWheelRef = useRef(false);

  const hsv = rgbToHsv(appearance.rgb);
  const [brightness, setBrightness] = useState(() => Math.max(0.15, hsv.v || 1));
  const [themeInput, setThemeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [importErr, setImportErr] = useState('');

  useEffect(() => {
    const nextV = rgbToHsv(appearance.rgb).v;
    if (nextV > 0.05) setBrightness(nextV);
  }, [appearance.rgb]);

  // Draw HSV Color Wheel reusing one ImageData allocation
  useEffect(() => {
    const canvas = wheelRef.current;
    if (!canvas) return;
    const size = canvas.width;
    const radius = size / 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!wheelImgRef.current || wheelImgRef.current.width !== size) {
      wheelImgRef.current = ctx.createImageData(size, size);
    }
    const img = wheelImgRef.current;
    const data = img.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - radius;
        const dy = y - radius;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const idx = (y * size + x) * 4;
        if (dist > radius) {
          data[idx + 3] = 0;
          continue;
        }
        const sat = Math.min(1, dist / radius);
        let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (deg < 0) deg += 360;
        const c = hsvToRgb(deg, sat, brightness);
        data[idx] = c.r;
        data[idx + 1] = c.g;
        data[idx + 2] = c.b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [brightness]);

  const pickFromWheelEvent = (e) => {
    const canvas = wheelRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const dx = e.clientX - rect.left - cx;
    const dy = e.clientY - rect.top - cy;
    const sat = Math.min(1, Math.sqrt(dx * dx + dy * dy) / cx);
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    const rgb = hsvToRgb(deg, sat, brightness);
    onUpdate({ colorMode: 'custom', rgb });
  };

  useEffect(() => {
    const onMove = (e) => {
      if (draggingWheelRef.current) pickFromWheelEvent(e);
    };
    const onUp = () => {
      draggingWheelRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [brightness]);

  const wheelSize = 152;
  const angleRad = (hsv.h * Math.PI) / 180;
  const indicatorDist = hsv.s * (wheelSize / 2 - 4);
  const dotX = wheelSize / 2 + Math.cos(angleRad) * indicatorDist;
  const dotY = wheelSize / 2 + Math.sin(angleRad) * indicatorDist;

  const setChannel = (key, value) => {
    const nextRgb = { ...appearance.rgb, [key]: clampByte(value) };
    onUpdate({ colorMode: 'custom', rgb: nextRgb });
  };

  const isRgbCycle = appearance.colorMode === 'rgb';

  return (
    <div className="p-4 rounded-[6px] bg-[#111113] border border-white/[0.08] space-y-5">
      {/* Top Header + Mode Swatch */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-7 h-7 rounded-[4px] border border-white/20 shrink-0 transition-transform"
            style={{ backgroundColor: 'rgb(var(--accent-rgb))' }}
          />
          <div>
            <div className="text-[13px] font-medium text-zinc-100">Accent Color</div>
            <div className="font-mono text-[11px] text-zinc-500">
              {isRgbCycle
                ? `RGB Cycle (${appearance.rgbSpeed.toFixed(1)}×)`
                : appearance.colorMode === 'monochrome'
                  ? 'Monochrome (#FAFAFA)'
                  : `${rgbToHex(appearance.rgb)} · rgb(${appearance.rgb.r}, ${appearance.rgb.g}, ${appearance.rgb.b})`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdate({
              colorMode: 'monochrome',
              rgb: { r: 250, g: 250, b: 250 }
            })
          }
          className="px-2.5 py-1 rounded-[4px] border border-white/10 text-[11px] text-zinc-300 hover:bg-white/[0.05] flex items-center gap-1.5"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* Wheel + RGB Sliders */}
      <div className="grid grid-cols-[152px_1fr] gap-5 items-center">
        <div className="space-y-2.5">
          <div
            className="relative rounded-full overflow-hidden cursor-crosshair border border-white/15"
            style={{ width: wheelSize, height: wheelSize }}
            onPointerDown={(e) => {
              draggingWheelRef.current = true;
              pickFromWheelEvent(e);
            }}
          >
            <canvas ref={wheelRef} width={wheelSize} height={wheelSize} className="block" />
            <span
              style={{ left: dotX, top: dotY }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-white shadow-[0_0_4px_rgba(0,0,0,0.9)]"
            />
          </div>

          {/* Value / Brightness Spectrum */}
          <div className="space-y-1">
            <div className="flex justify-between font-mono text-[10px] text-zinc-500 uppercase">
              <span>Brightness</span>
              <span>{Math.round(brightness * 100)}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              value={Math.round(brightness * 100)}
              onChange={(e) => {
                const nextV = Number(e.target.value) / 100;
                setBrightness(nextV);
                const nextRgb = hsvToRgb(hsv.h, hsv.s, nextV);
                onUpdate({ colorMode: 'custom', rgb: nextRgb });
              }}
              className="w-full swiss-slider"
            />
          </div>
        </div>

        {/* RGB Sliders & Numeric Inputs + Swatches */}
        <div className="space-y-3">
          {[
            { key: 'r', label: 'R', barColor: '#EF4444' },
            { key: 'g', label: 'G', barColor: '#22C55E' },
            { key: 'b', label: 'B', barColor: '#3B82F6' }
          ].map((ch) => (
            <div key={ch.key} className="flex items-center gap-3">
              <span
                className="font-mono text-[11px] font-semibold w-4 text-center"
                style={{ color: ch.barColor }}
              >
                {ch.label}
              </span>
              <input
                type="range"
                min={0}
                max={255}
                value={appearance.rgb[ch.key]}
                onChange={(e) => setChannel(ch.key, e.target.value)}
                className="flex-1 swiss-slider"
              />
              <input
                type="number"
                min={0}
                max={255}
                value={appearance.rgb[ch.key]}
                onChange={(e) => setChannel(ch.key, e.target.value)}
                className="w-14 bg-[#09090B] border border-white/10 rounded-[4px] px-2 py-1 font-mono text-[11.5px] text-zinc-100 text-right focus:outline-none focus:border-white/30"
              />
            </div>
          ))}

          {/* Quick Presets */}
          <div className="pt-2 flex items-center gap-2 flex-wrap">
            {PRESET_SWATCHES.map((sw) => {
              const active =
                appearance.colorMode === sw.mode &&
                appearance.rgb.r === sw.rgb.r &&
                appearance.rgb.g === sw.rgb.g &&
                appearance.rgb.b === sw.rgb.b;
              return (
                <button
                  key={sw.label}
                  type="button"
                  title={sw.label}
                  onClick={() => onUpdate({ colorMode: sw.mode, rgb: sw.rgb })}
                  style={{ backgroundColor: rgbToHex(sw.rgb) }}
                  className={`w-5 h-5 rounded-[3px] border transition-transform hover:scale-110 ${
                    active ? 'border-white ring-2 ring-white/30' : 'border-white/20'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Auto RGB Cycle Toggle + Speed Slider */}
      <div className="pt-3 border-t border-white/[0.06] space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[13px] font-medium text-zinc-100">Dynamic RGB Cycle</div>
            <div className="text-[11.5px] text-zinc-500">
              Smoothly transitions UI accents continuously across the spectrum
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdate({
                colorMode: isRgbCycle ? 'custom' : 'rgb'
              })
            }
            aria-label="Toggle RGB Cycle"
            className={`w-10 h-5 rounded-full p-0.5 transition-colors duration-200 flex items-center shrink-0 ${
              isRgbCycle ? 'accent-bg' : 'bg-zinc-800'
            }`}
          >
            <span
              style={{ backgroundColor: isRgbCycle ? 'var(--accent-fg)' : undefined }}
              className={`w-4 h-4 rounded-full transition-transform duration-200 ease-out ${
                isRgbCycle ? 'translate-x-5' : 'bg-zinc-500 translate-x-0'
              }`}
            />
          </button>
        </div>

        {isRgbCycle && (
          <div className="space-y-1.5 pt-1 animate-dropdown-in">
            <div className="flex items-center justify-between font-mono text-[11px] text-zinc-400">
              <span>Cycle Speed</span>
              <span className="tabular-nums">{appearance.rgbSpeed.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={2}
              max={40}
              value={Math.round(appearance.rgbSpeed * 10)}
              onChange={(e) => onUpdate({ rgbSpeed: Number(e.target.value) / 10 })}
              className="w-full swiss-slider"
            />
          </div>
        )}
      </div>

      {/* Share / Import Theme Code */}
      <div className="pt-3 border-t border-white/[0.06] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
            Shareable Theme Code
          </span>
          <button
            type="button"
            onClick={async () => {
              const code = encodeThemeString(appearance);
              await navigator.clipboard?.writeText(code).catch(() => {});
              setCopiedCode(true);
              setTimeout(() => setCopiedCode(false), 1600);
            }}
            className="px-2 py-0.5 rounded-[3px] border border-white/10 text-[10.5px] font-mono text-zinc-300 hover:bg-white/[0.05] flex items-center gap-1"
          >
            {copiedCode ? <Check className="w-3 h-3 accent-text" /> : <Copy className="w-3 h-3" />}
            <span>{copiedCode ? 'Copied' : encodeThemeString(appearance)}</span>
          </button>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={themeInput}
            onChange={(e) => {
              setThemeInput(e.target.value);
              setImportErr('');
            }}
            placeholder="Paste GLAUNCH:... code to import theme..."
            className="flex-1 bg-[#09090B] border border-white/10 rounded-[4px] px-2.5 py-1.5 font-mono text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
          />
          <button
            type="button"
            onClick={() => {
              const decoded = decodeThemeString(themeInput);
              if (!decoded) {
                setImportErr('Invalid GLAUNCH theme string');
                return;
              }
              onUpdate(decoded);
              setThemeInput('');
              setImportErr('');
            }}
            className="px-3 py-1.5 rounded-[4px] border border-white/15 bg-[#09090B] hover:bg-white/[0.06] text-[11px] font-medium text-zinc-200"
          >
            Import
          </button>
        </div>
        {importErr && <div className="text-[10.5px] text-red-400">{importErr}</div>}
      </div>
    </div>
  );
}
