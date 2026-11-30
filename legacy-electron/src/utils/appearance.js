import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

const STORAGE_KEY = 'glaunch:appearance:v1';

export const DEFAULT_APPEARANCE = {
  colorMode: 'custom', // 'monochrome' | 'custom' | 'rgb'
  rgb: { r: 227, g: 2, b: 0 },
  rgbSpeed: 1.0,
  listStyle: 'compact', // 'compact' | 'card' | 'expanded' | 'grid'
  uiScale: 1.0, // 0.9 | 1.0 | 1.1
  surfaceTheme: 'oled', // 'oled' | 'graphite' | 'grid'
  backdropPreset: 'aurora', // 'aurora' | 'voxel' | 'midnight' | 'grid' | 'graphite' | 'oled' | 'custom'
  customBgUrl: '',
  backdropDim: 62, // 25..92 (%)
  backdropBlur: 0, // 0..18 (px)
  cornerStyle: 'default', // 'sharp' | 'default' | 'soft'
  accentGlow: 'subtle', // 'off' | 'subtle' | 'vibrant'
  reducedMotion: false
};

const VALID_BACKDROPS = ['aurora', 'voxel', 'midnight', 'grid', 'graphite', 'oled', 'custom'];

export function encodeThemeString(app) {
  const mode = app?.colorMode || 'monochrome';
  const hex = rgbToHex(app?.rgb || { r: 250, g: 250, b: 250 }).replace('#', '');
  const spd = Number(app?.rgbSpeed || 1).toFixed(1);
  const layout = app?.listStyle || 'compact';
  const scale = Number(app?.uiScale || 1).toFixed(2);
  const surf = app?.surfaceTheme || 'oled';
  const rad = app?.cornerStyle || 'default';
  const glow = app?.accentGlow || 'subtle';
  return `GLAUNCH:${mode}:${hex}:${spd}:${layout}:${scale}:${surf}:${rad}:${glow}`;
}

export function decodeThemeString(input) {
  const raw = String(input || '').trim();
  const parts = raw.split(':');
  if (parts.length < 5 || parts[0].toUpperCase() !== 'GLAUNCH') return null;
  const [, modeRaw, hexRaw, spdRaw, layoutRaw, scaleRaw, surfRaw, radRaw, glowRaw] = parts;
  const colorMode = ['monochrome', 'custom', 'rgb'].includes(modeRaw) ? modeRaw : 'custom';
  if (!/^[0-9a-fA-F]{6}$/.test(hexRaw || '')) return null;
  const rgb = {
    r: Number.parseInt(hexRaw.slice(0, 2), 16),
    g: Number.parseInt(hexRaw.slice(2, 4), 16),
    b: Number.parseInt(hexRaw.slice(4, 6), 16)
  };
  const rgbSpeed = Math.max(0.2, Math.min(4.0, Number.parseFloat(spdRaw) || 1.0));
  const listStyle = ['compact', 'card', 'expanded', 'grid'].includes(layoutRaw) ? layoutRaw : 'compact';
  const uiScale = [0.9, 1.0, 1.1].includes(Number.parseFloat(scaleRaw))
    ? Number.parseFloat(scaleRaw)
    : 1.0;
  const surfaceTheme = ['oled', 'graphite', 'grid'].includes(surfRaw) ? surfRaw : 'oled';
  const cornerStyle = ['sharp', 'default', 'soft'].includes(radRaw) ? radRaw : 'default';
  const accentGlow = ['off', 'subtle', 'vibrant'].includes(glowRaw) ? glowRaw : 'subtle';
  return { colorMode, rgb, rgbSpeed, listStyle, uiScale, surfaceTheme, cornerStyle, accentGlow };
}

export function clampByte(n) {
  const num = Number.parseInt(n, 10);
  if (Number.isNaN(num)) return 0;
  return Math.max(0, Math.min(255, num));
}

export function rgbToHex({ r, g, b }) {
  return (
    '#' +
    [r, g, b]
      .map((v) => clampByte(v).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hsvToRgb(h, s, v) {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - c;
  let r1 = 0, g1 = 0, b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255)
  };
}

export function rgbToHsv({ r, g, b }) {
  const r1 = clampByte(r) / 255;
  const g1 = clampByte(g) / 255;
  const b1 = clampByte(b) / 255;
  const max = Math.max(r1, g1, b1);
  const min = Math.min(r1, g1, b1);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r1) h = 60 * (((g1 - b1) / d) % 6);
    else if (max === g1) h = 60 * ((b1 - r1) / d + 2);
    else h = 60 * ((r1 - g1) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

export function applyRgbToRoot({ r, g, b }) {
  const root = document.documentElement;
  const cr = clampByte(r);
  const cg = clampByte(g);
  const cb = clampByte(b);
  const luminance = 0.299 * cr + 0.587 * cg + 0.114 * cb;
  const fg = luminance > 145 ? '#09090B' : '#FAFAFA';
  root.style.setProperty('--accent-rgb', `${cr}, ${cg}, ${cb}`);
  root.style.setProperty('--accent', `rgb(${cr}, ${cg}, ${cb})`);
  root.style.setProperty('--accent-fg', fg);
}

function loadSavedAppearance() {
  if (window.__GLAUNCH_WEB_DEMO__) {
    return {
      ...DEFAULT_APPEARANCE,
      colorMode: 'custom',
      rgb: { r: 227, g: 2, b: 0 },
      accentGlow: 'vibrant',
      backdropPreset: 'aurora'
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw);
    const listStyle = ['compact', 'card', 'expanded', 'grid'].includes(parsed.listStyle)
      ? parsed.listStyle
      : DEFAULT_APPEARANCE.listStyle;
    const colorMode = ['monochrome', 'custom', 'rgb'].includes(parsed.colorMode)
      ? parsed.colorMode
      : DEFAULT_APPEARANCE.colorMode;
    const rgb = {
      r: clampByte(parsed.rgb?.r ?? 227),
      g: clampByte(parsed.rgb?.g ?? 2),
      b: clampByte(parsed.rgb?.b ?? 0)
    };
    const rgbSpeed = Math.max(0.2, Math.min(4.0, Number(parsed.rgbSpeed) || 1.0));
    const uiScale = [0.9, 1.0, 1.1].includes(Number(parsed.uiScale)) ? Number(parsed.uiScale) : 1.0;
    const surfaceTheme = ['oled', 'graphite', 'grid'].includes(parsed.surfaceTheme) ? parsed.surfaceTheme : 'oled';
    const backdropPreset = VALID_BACKDROPS.includes(parsed.backdropPreset)
      ? parsed.backdropPreset
      : surfaceTheme !== 'oled'
        ? surfaceTheme
        : DEFAULT_APPEARANCE.backdropPreset;
    const customBgUrl = typeof parsed.customBgUrl === 'string' && /^data:image\//i.test(parsed.customBgUrl) ? parsed.customBgUrl : '';
    const backdropDim = Math.max(25, Math.min(92, Number(parsed.backdropDim ?? DEFAULT_APPEARANCE.backdropDim)));
    const backdropBlur = Math.max(0, Math.min(18, Number(parsed.backdropBlur ?? DEFAULT_APPEARANCE.backdropBlur)));
    const cornerStyle = ['sharp', 'default', 'soft'].includes(parsed.cornerStyle) ? parsed.cornerStyle : 'default';
    const accentGlow = ['off', 'subtle', 'vibrant'].includes(parsed.accentGlow) ? parsed.accentGlow : 'subtle';
    const reducedMotion = Boolean(parsed.reducedMotion);
    return {
      colorMode,
      rgb,
      rgbSpeed,
      listStyle,
      uiScale,
      surfaceTheme,
      backdropPreset: backdropPreset === 'custom' && !customBgUrl ? 'aurora' : backdropPreset,
      customBgUrl,
      backdropDim,
      backdropBlur,
      cornerStyle,
      accentGlow,
      reducedMotion
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

const AppearanceContext = createContext(null);

export function AppearanceProvider({ children }) {
  const [appearance, setAppearance] = useState(loadSavedAppearance);

  const updateAppearance = useCallback((patch) => {
    setAppearance((prev) => {
      const next = { ...prev, ...patch };
      if (!window.__GLAUNCH_WEB_DEMO__) {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    window.glaunch?.setZoomFactor?.(appearance.uiScale || 1.0);
  }, [appearance.uiScale]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.surface = appearance.surfaceTheme || 'oled';
    root.dataset.backdrop = appearance.backdropPreset || 'aurora';
    root.dataset.hasBg = (appearance.backdropPreset || 'aurora') !== 'oled' ? 'true' : 'false';
    root.dataset.corners = appearance.cornerStyle || 'default';
    root.dataset.reducedMotion = appearance.reducedMotion ? 'true' : 'false';
    const glowMap = { off: '0', subtle: '0.25', vibrant: '0.52' };
    root.style.setProperty('--glow-alpha', glowMap[appearance.accentGlow] || '0.25');
  }, [appearance.surfaceTheme, appearance.backdropPreset, appearance.cornerStyle, appearance.accentGlow, appearance.reducedMotion]);

  useEffect(() => {
    if (appearance.colorMode === 'monochrome') {
      applyRgbToRoot({ r: 250, g: 250, b: 250 });
      return;
    }

    if (appearance.colorMode === 'custom') {
      applyRgbToRoot(appearance.rgb);
      return;
    }

    // Smooth RGB Hue cycle throttled to ~30fps and paused when window is hidden/minimized
    let rafId = 0;
    let lastTime = performance.now();
    let lastCommit = 0;
    let hue = rgbToHsv(appearance.rgb).h;

    const tick = (now) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      hue = (hue + dt * 45 * (appearance.rgbSpeed || 1)) % 360;
      if (now - lastCommit >= 33) {
        lastCommit = now;
        applyRgbToRoot(hsvToRgb(hue, 0.84, 0.96));
      }
      rafId = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        lastTime = performance.now();
        lastCommit = 0;
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(tick);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [appearance.colorMode, appearance.rgb, appearance.rgbSpeed]);

  return React.createElement(
    AppearanceContext.Provider,
    { value: { appearance, updateAppearance } },
    children
  );
}

export function useAppearance() {
  return useContext(AppearanceContext);
}
