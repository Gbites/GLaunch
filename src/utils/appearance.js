import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

const STORAGE_KEY = 'glaunch:appearance:v1';

export const DEFAULT_APPEARANCE = {
  colorMode: 'monochrome', // 'monochrome' | 'custom' | 'rgb'
  rgb: { r: 250, g: 250, b: 250 },
  rgbSpeed: 1.0,
  listStyle: 'compact' // 'compact' | 'card' | 'expanded' | 'grid'
};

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
      r: clampByte(parsed.rgb?.r ?? 250),
      g: clampByte(parsed.rgb?.g ?? 250),
      b: clampByte(parsed.rgb?.b ?? 250)
    };
    const rgbSpeed = Math.max(0.2, Math.min(4.0, Number(parsed.rgbSpeed) || 1.0));
    return { colorMode, rgb, rgbSpeed, listStyle };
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
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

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
