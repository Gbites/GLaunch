const SCREENS = [
  {
    id: 'play',
    src: './assets/screen-play.png',
    title: 'Play & Isolated Instances',
    desc: 'Custom Minecraft block icons, direct Quick-Play worlds & servers, live per-instance Mods count, and hardware telemetry.'
  },
  {
    id: 'mods',
    src: './assets/screen-mods.png',
    title: 'Modrinth Hub',
    desc: 'Native Modrinth browser with loader & MC version filtering, Auto deps, version dropdown, and Layout switcher.'
  },
  {
    id: 'versions',
    src: './assets/screen-versions.png',
    title: 'Versions & Loaders',
    desc: 'Scans Vanilla, Fabric, OptiFine, Forge & NeoForge locally, installs new versions, or imports .mrpack bundles.'
  },
  {
    id: 'settings',
    src: './assets/screen-settings.png',
    title: 'Color Wheel, Dynamic RGB & Layouts',
    desc: 'Customize UI accents with HSV color wheel, R/G/B inputs, continuous Dynamic RGB Cycle, and list layout presets.'
  },
  {
    id: 'skins',
    src: './assets/screen-skins.png',
    title: 'Minecraft Skin & Capes Studio',
    desc: 'Preview your player skin from Front & Back with equipped capes, upload Classic/Slim PNGs, and switch unlocked capes.'
  }
];

const root = document.documentElement;
const imgEl = document.getElementById('showcase-img');
const titleEl = document.getElementById('showcase-title');
const descEl = document.getElementById('showcase-desc');
const tabBtns = Array.from(document.querySelectorAll('.tab-btn'));
const swatchBtns = Array.from(document.querySelectorAll('.swatch-btn'));
const rgbBtn = document.getElementById('rgb-toggle');
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxCap = document.getElementById('lightbox-caption');

let activeIdx = 0;
let rgbRaf = 0;

function applyAccentRgb(r, g, b) {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--accent-fg', lum > 145 ? '#09090b' : '#fafafa');
}

function hsvToRgb(h) {
  const s = 0.88;
  const v = 0.96;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255)
  ];
}

function stopRgbCycle() {
  if (rgbRaf) {
    cancelAnimationFrame(rgbRaf);
    rgbRaf = 0;
  }
  rgbBtn.classList.remove('active');
}

function startRgbCycle() {
  stopRgbCycle();
  rgbBtn.classList.add('active');
  swatchBtns.forEach((b) => b.classList.remove('active'));
  let hue = 0;
  let lastTime = performance.now();
  let lastCommit = 0;
  const tick = (now) => {
    if (document.hidden) {
      rgbRaf = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    hue = (hue + dt * 55) % 360;
    if (now - lastCommit >= 33) {
      lastCommit = now;
      const [r, g, b] = hsvToRgb(hue);
      applyAccentRgb(r, g, b);
    }
    rgbRaf = requestAnimationFrame(tick);
  };
  rgbRaf = requestAnimationFrame(tick);
}

swatchBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    stopRgbCycle();
    swatchBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const [r, g, b] = btn.dataset.accent.split(',').map(Number);
    applyAccentRgb(r, g, b);
  });
});

rgbBtn.addEventListener('click', () => {
  if (rgbRaf) {
    stopRgbCycle();
    swatchBtns[0]?.click();
  } else {
    startRgbCycle();
  }
});

function showScreen(index) {
  activeIdx = (index + SCREENS.length) % SCREENS.length;
  const item = SCREENS[activeIdx];
  imgEl.src = item.src;
  imgEl.alt = item.title;
  titleEl.textContent = item.title;
  descEl.textContent = item.desc;
  tabBtns.forEach((b) => {
    const isMatch = b.dataset.screen === item.id;
    b.classList.toggle('active', isMatch);
    b.setAttribute('aria-selected', String(isMatch));
  });
}

tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const idx = SCREENS.findIndex((s) => s.id === btn.dataset.screen);
    if (idx >= 0) showScreen(idx);
  });
});

document.getElementById('prev-screen').addEventListener('click', () => showScreen(activeIdx - 1));
document.getElementById('next-screen').addEventListener('click', () => showScreen(activeIdx + 1));

function openLightbox(screenId) {
  const item = SCREENS.find((s) => s.id === screenId) || SCREENS[activeIdx];
  lightboxImg.src = item.src;
  lightboxImg.alt = item.title;
  lightboxCap.textContent = `${item.title} — ${item.desc}`;
  lightbox.classList.remove('hidden');
}

document.getElementById('zoom-btn').addEventListener('click', () => openLightbox());
document.querySelectorAll('[data-open-screen]').forEach((btn) => {
  btn.addEventListener('click', () => openLightbox(btn.dataset.openScreen));
});

const closeLightbox = () => lightbox.classList.add('hidden');
document.getElementById('lightbox-close').addEventListener('click', closeLightbox);
lightbox.addEventListener('click', (e) => {
  if (e.target === lightbox) closeLightbox();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeLightbox();
  if (lightbox.classList.contains('hidden')) return;
  if (e.key === 'ArrowRight') {
    showScreen(activeIdx + 1);
    openLightbox(SCREENS[activeIdx].id);
  } else if (e.key === 'ArrowLeft') {
    showScreen(activeIdx - 1);
    openLightbox(SCREENS[activeIdx].id);
  }
});

// Copy build command
const copyBtn = document.getElementById('copy-cmd');
copyBtn.addEventListener('click', async () => {
  const text = document.getElementById('clone-cmd').innerText;
  await navigator.clipboard?.writeText(text);
  copyBtn.textContent = 'Copied!';
  setTimeout(() => {
    copyBtn.textContent = 'Copy Commands';
  }, 1800);
});

// Subtle GLaunch-style click ripple matching current accent
const pulseLayer = document.getElementById('click-pulses');
window.addEventListener(
  'pointerdown',
  (e) => {
    if (e.button !== 0) return;
    const dot = document.createElement('span');
    dot.className = 'pulse-ring';
    dot.style.left = `${e.clientX}px`;
    dot.style.top = `${e.clientY}px`;
    pulseLayer.appendChild(dot);
    setTimeout(() => dot.remove(), 360);
  },
  true
);
