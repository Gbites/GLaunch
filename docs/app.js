const SCREENS = [
  {
    id: 'play',
    src: './assets/screen-play.png?v=200-2',
    title: 'Play, Instances & Content Drawer',
    desc: '1-click FPS Boost Pack, isolated Mods/Shaders/Packs/Worlds .zip backups, Screenshot gallery, custom block icons, Playtime telemetry & Quick-Play.'
  },
  {
    id: 'mods',
    src: './assets/screen-mods.png?v=200-2',
    title: 'Modrinth Hub',
    desc: 'Native Modrinth browser with loader & MC version filtering, Auto deps, SHA-1 batch updates, version dropdown, and Layout switcher.'
  },
  {
    id: 'versions',
    src: './assets/screen-versions.png?v=200-2',
    title: '5 Loaders & Imports',
    desc: 'Direct Vanilla, Fabric, Quilt, NeoForge & Forge installers alongside local version discovery and .mrpack modpack import.'
  },
  {
    id: 'settings',
    src: './assets/screen-settings.png?v=200-2',
    title: 'Themes, Surfaces, Scale, Tray & Updates',
    desc: 'Customize Studio with Aurora Aura, Voxel Dusk, Midnight Peak & Custom Photo wallpapers, Blur/Dim sliders, HSV color wheel, Dynamic RGB, GLAUNCH theme codes, UI Scale, Tray mode & GitHub updates.'
  },
  {
    id: 'skins',
    src: './assets/screen-skins.png?v=200-2',
    title: '3D Skin Viewer & Saved Locker',
    desc: 'Interactive 3D drag-to-rotate skin & cape preview plus Front/Back views, Classic/Slim PNG upload, Saved Skins Locker, and 1-click capes.'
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
const scrollBar = document.getElementById('scroll-progress');
const showcaseShell = document.getElementById('showcase-shell');
const toastEl = document.getElementById('toast');

let activeIdx = 0;
let rgbRaf = 0;
let currentRgb = [227, 2, 0];
let toastTimer = 0;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2200);
}

function applyAccentRgb(r, g, b) {
  currentRgb = [r, g, b];
  window.__glaunchRgb = [r, g, b];
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--accent-fg', lum > 145 ? '#09090b' : '#fafafa');
  const hexBadge = document.getElementById('hero-accent-badge');
  if (hexBadge) {
    const hex =
      '#' +
      [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
    hexBadge.textContent = hex;
  }
  const demoFrame = document.getElementById('demo-iframe');
  demoFrame?.contentWindow?.postMessage?.({ type: 'glaunch-accent', rgb: { r, g, b } }, '*');
}
window.__glaunchRgb = [227, 2, 0];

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
  else[r, g, b] = [c, 0, x];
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
    window.glaunchTrigger3DPulse?.(0.85);
  });
});

rgbBtn.addEventListener('click', () => {
  if (rgbRaf) {
    stopRgbCycle();
    swatchBtns[0]?.click();
  } else {
    startRgbCycle();
    window.glaunchTrigger3DPulse?.(1.1);
  }
});

// Interactive Real App Demo + Screenshot Fallback Switcher
const demoIframe = document.getElementById('demo-iframe');
const modeDemoBtn = document.getElementById('mode-demo-btn');
const demoResetBtn = document.getElementById('demo-reset-btn');
const zoomBtnEl = document.getElementById('zoom-btn');
const stageArrowsEl = document.querySelector('.stage-arrows');
let showcaseMode = 'demo';

function setShowcaseMode(mode) {
  showcaseMode = mode === 'screenshots' ? 'screenshots' : 'demo';
  const isDemo = showcaseMode === 'demo';
  showcaseShell?.classList.toggle('is-live-demo', isDemo);
  if (isDemo && showcaseShell) showcaseShell.style.transform = '';
  demoIframe?.classList.toggle('hidden', !isDemo);
  imgEl?.classList.toggle('hidden', isDemo);
  zoomBtnEl?.classList.toggle('hidden', isDemo);
  stageArrowsEl?.classList.toggle('hidden', isDemo);
  modeDemoBtn?.classList.toggle('active', isDemo);
  modeDemoBtn?.setAttribute('aria-selected', String(isDemo));
  if (demoResetBtn) demoResetBtn.style.display = isDemo ? '' : 'none';

  if (isDemo) {
    titleEl.textContent = 'Live GLaunch v2.1.2 — Interactive Browser Demo';
    descEl.textContent =
      'Temporary sandbox (resets on refresh, file uploads disabled) — browse Modrinth, switch loaders, test Customize backdrops & accents, or inspect the 3D skin viewer.';
    tabBtns.forEach((b) => {
      if (b.dataset.screen) {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      }
    });
  }
}

function showScreen(index) {
  setShowcaseMode('screenshots');
  activeIdx = (index + SCREENS.length) % SCREENS.length;
  const item = SCREENS[activeIdx];
  imgEl.classList.add('is-switching');
  setTimeout(() => {
    imgEl.src = item.src;
    imgEl.alt = item.title;
    imgEl.classList.remove('is-switching');
  }, 110);
  titleEl.textContent = item.title;
  descEl.textContent = item.desc;
  tabBtns.forEach((b) => {
    if (!b.dataset.screen) return;
    const isMatch = b.dataset.screen === item.id;
    b.classList.toggle('active', isMatch);
    b.setAttribute('aria-selected', String(isMatch));
  });
}

if (modeDemoBtn) {
  modeDemoBtn.addEventListener('click', () => setShowcaseMode('demo'));
}

if (demoResetBtn) {
  demoResetBtn.addEventListener('click', () => {
    try {
      demoIframe?.contentWindow?.localStorage?.removeItem('glaunch_web_demo_v1');
      demoIframe?.contentWindow?.localStorage?.removeItem('glaunch:appearance:v1');
    } catch {}
    if (demoIframe) demoIframe.src = './demo/index.html?v=212-1&r=' + Date.now();
    setShowcaseMode('demo');
    showToast('Interactive demo state reset');
  });
}

tabBtns.forEach((btn) => {
  if (!btn.dataset.screen) return;
  btn.addEventListener('click', () => {
    const idx = SCREENS.findIndex((s) => s.id === btn.dataset.screen);
    if (idx >= 0) showScreen(idx);
  });
});

document.getElementById('prev-screen').addEventListener('click', () => showScreen(activeIdx - 1));
document.getElementById('next-screen').addEventListener('click', () => showScreen(activeIdx + 1));

// Subtle 3D tilt + specular sheen on Showcase frame (only in static screenshot mode)
if (showcaseShell) {
  showcaseShell.addEventListener('pointermove', (e) => {
    if (showcaseShell.classList.contains('is-live-demo')) return;
    const rect = showcaseShell.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    const rx = (ny - 0.5) * -5.5;
    const ry = (nx - 0.5) * 6.5;
    showcaseShell.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    showcaseShell.style.setProperty('--sx', `${(nx * 100).toFixed(1)}%`);
    showcaseShell.style.setProperty('--sy', `${(ny * 100).toFixed(1)}%`);
  });
  showcaseShell.addEventListener('pointerleave', () => {
    showcaseShell.style.transform = '';
  });
}

// 3D Parallax Micro-Tilt & Cursor Spotlight on Cards
document.querySelectorAll('.spotlight-card').forEach((card) => {
  const allowTilt = !card.classList.contains('showcase-shell') && !card.classList.contains('hero-3d-stage') && !card.classList.contains('stat-strip') && !card.classList.contains('download-source-wide') && !card.classList.contains('contact-card') && !card.classList.contains('feature-customize');
  card.addEventListener('pointermove', (e) => {
    const rect = card.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    card.style.setProperty('--mx', `${px}px`);
    card.style.setProperty('--my', `${py}px`);
    if (allowTilt) {
      const rx = ((py / Math.max(1, rect.height)) - 0.5) * -4.2;
      const ry = ((px / Math.max(1, rect.width)) - 0.5) * 4.2;
      card.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      card.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      card.style.setProperty('--lift', '-3px');
    }
  });
  if (allowTilt) {
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--lift', '0px');
    });
  }
});

// Lightbox Modal
function openLightbox(screenId) {
  const idx = screenId ? SCREENS.findIndex((s) => s.id === screenId) : activeIdx;
  if (idx >= 0) activeIdx = idx;
  const item = SCREENS[activeIdx];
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
document.getElementById('lightbox-prev').addEventListener('click', () => {
  showScreen(activeIdx - 1);
  openLightbox(SCREENS[activeIdx].id);
});
document.getElementById('lightbox-next').addEventListener('click', () => {
  showScreen(activeIdx + 1);
  openLightbox(SCREENS[activeIdx].id);
});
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

// Interactive Minecraft Username 3D Skin Spawner
const skinForm = document.getElementById('skin-spawn-form');
const skinInput = document.getElementById('skin-username-input');
const spawnBtn = document.getElementById('spawn-skin-btn');
const skinStatus = document.getElementById('skin-status-msg');
const walkerHudName = document.getElementById('walker-hud-name');

async function spawnSkinByUsername(name, silent = false) {
  const clean = String(name || '').trim();
  if (!clean || !window.glaunchLoadUserSkin) return;
  if (spawnBtn) spawnBtn.disabled = true;
  if (skinStatus) skinStatus.textContent = `Fetching ${clean}'s 3D skin...`;
  const res = await window.glaunchLoadUserSkin(clean);
  if (spawnBtn) spawnBtn.disabled = false;
  if (res?.ok) {
    if (skinStatus) skinStatus.textContent = `${res.username} spawned · Roaming page`;
    if (walkerHudName) walkerHudName.textContent = `${res.username.toUpperCase()} · WALKING`;
    if (!silent) showToast(`${res.username} popped into 3D!`);
  } else {
    if (skinStatus) skinStatus.textContent = res?.error || 'Skin lookup failed.';
    if (silent) {
      setTimeout(() => {
        if (skinStatus && skinStatus.textContent.includes('failed')) {
          spawnSkinByUsername(clean, true);
        }
      }, 1500);
    }
  }
}

if (skinForm && skinInput) {
  skinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    spawnSkinByUsername(skinInput.value);
  });
}

document.querySelectorAll('.skin-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const user = chip.dataset.skinUser;
    if (skinInput && user) skinInput.value = user;
    spawnSkinByUsername(user);
  });
});

// Immediately auto-spawn default Gbites skin on page load
spawnSkinByUsername(skinInput?.value || 'Gbites', true);

// Copy terminal command + interactive CLI tab switcher
const CLI_COMMANDS = {
  source: 'git clone https://github.com/Gbites/GLaunch.git && cd GLaunch && npm install && npm start',
  linux: 'chmod +x GLaunch-2.1.2-Linux-x86_64.AppImage && ./GLaunch-2.1.2-Linux-x86_64.AppImage',
  macos: 'xattr -cr /Applications/GLaunch.app && open /Applications/GLaunch.app'
};
const cloneCmdEl = document.querySelector('#clone-cmd code');
document.querySelectorAll('.cli-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const key = tab.dataset.cli;
    if (!CLI_COMMANDS[key] || !cloneCmdEl) return;
    document.querySelectorAll('.cli-tab').forEach((t) => {
      const active = t === tab;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    });
    cloneCmdEl.textContent = CLI_COMMANDS[key];
  });
});

const copyBtn = document.getElementById('copy-cmd');
copyBtn.addEventListener('click', async () => {
  const text = document.getElementById('clone-cmd').innerText;
  await navigator.clipboard?.writeText(text).catch(() => { });
  copyBtn.textContent = 'Copied!';
  showToast('Commands copied to clipboard');
  setTimeout(() => {
    copyBtn.textContent = 'Copy Commands';
  }, 1800);
});

// Interactive Customize Studio Mini Preview inside Feature Bento
const miniPreview = document.getElementById('mini-studio-preview');
document.querySelectorAll('[data-preview-bg]').forEach((chip) => {
  chip.addEventListener('click', () => {
    if (!miniPreview) return;
    miniPreview.dataset.bg = chip.dataset.previewBg;
    document.querySelectorAll('[data-preview-bg]').forEach((c) => c.classList.toggle('active', c === chip));
  });
});

// Biome Mood Strip -> syncs accent across website, 3D scene & live demo iframe
document.querySelectorAll('[data-biome-accent]').forEach((pill) => {
  pill.addEventListener('click', () => {
    stopRgbCycle();
    const [r, g, b] = pill.dataset.biomeAccent.split(',').map(Number);
    applyAccentRgb(r, g, b);
    swatchBtns.forEach((bEl) => bEl.classList.toggle('active', bEl.dataset.accent === pill.dataset.biomeAccent));
    window.glaunchTrigger3DPulse?.(0.95);
    showToast(`Theme switched to ${pill.textContent.trim()}`);
  });
});

// Smart OS Auto-Detect for Download Recommendation (keeps all 8 links accessible!)
(function detectVisitorOS() {
  const ua = (navigator.userAgent || '').toLowerCase();
  const plat = (navigator.platform || '').toLowerCase();
  let key = 'win';
  let label = 'Download for Windows';
  let hint = 'Detected Windows x64 · Setup.exe (87.7 MB) or Portable.exe';
  if (ua.includes('mac os') || plat.includes('mac')) {
    const isIntel = ua.includes('intel') && !ua.includes('arm64');
    key = isIntel ? 'mac-x64' : 'mac-arm';
    label = isIntel ? 'Download for macOS Intel' : 'Download for Apple Silicon';
    hint = isIntel
      ? 'Detected macOS · Intel x64 (.dmg) & Apple Silicon builds below'
      : 'Detected macOS · Apple Silicon ARM64 (.dmg) & Intel x64 below';
  } else if (ua.includes('linux') || plat.includes('linux')) {
    key = 'linux';
    label = 'Download for Linux';
    hint = 'Detected Linux x86_64 · AppImage (107.9 MB) or .deb';
  }
  const dlLabel = document.getElementById('hero-dl-label');
  const osHint = document.getElementById('os-detect-hint');
  if (dlLabel) dlLabel.textContent = label;
  if (osHint) osHint.textContent = hint;
  document.querySelector(`[data-os-card="${key}"]`)?.classList.add('is-recommended');
  document.querySelector(`[data-os-pill="${key}"]`)?.classList.add('is-detected');
})();

// Floating Nav Scroll-Spy Active Pill
(function initNavScrollSpy() {
  const navLinks = Array.from(document.querySelectorAll('.nav-links a[data-nav]'));
  const targets = navLinks.map((a) => ({ a, el: document.getElementById(a.dataset.nav) })).filter((t) => t.el);
  if (!targets.length || !('IntersectionObserver' in window)) return;
  const setActive = (id) => {
    navLinks.forEach((a) => a.classList.toggle('is-active', a.dataset.nav === id));
  };
  const spy = new IntersectionObserver(
    (entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      if (visible[0]?.target?.id) setActive(visible[0].target.id);
    },
    { threshold: [0.15, 0.35], rootMargin: '-25% 0px -55% 0px' }
  );
  targets.forEach((t) => spy.observe(t.el));
})();

// Copy Discord handle: gbite
document.querySelectorAll('[data-copy-discord]').forEach((el) => {
  el.addEventListener('click', async () => {
    await navigator.clipboard?.writeText('gbite').catch(() => { });
    showToast('Copied Discord handle: gbite');
    if (el.id === 'copy-discord-main') {
      el.textContent = 'Copied: gbite!';
      setTimeout(() => {
        el.textContent = 'Copy Discord: gbite';
      }, 2000);
    }
  });
});

// Scroll Progress + Guaranteed Reveal Observer (handles fast scrolls & anchor jumps)
const revealEls = Array.from(document.querySelectorAll('.reveal'));
revealEls.forEach((el, idx) => {
  el.style.transitionDelay = `${(idx % 3) * 55}ms`;
});

const syncScrollAndReveals = () => {
  const docH = document.documentElement.scrollHeight - window.innerHeight;
  const pct = docH > 0 ? Math.min(1, Math.max(0, window.scrollY / docH)) : 0;
  scrollBar.style.transform = `scaleX(${pct})`;

  const cutoff = window.innerHeight * 1.12;
  for (const el of revealEls) {
    if (el.classList.contains('is-visible')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.top <= cutoff && rect.bottom >= 0) {
      el.classList.add('is-visible');
    } else if (rect.bottom < 0) {
      el.classList.add('is-visible');
    }
  }
};

window.addEventListener('scroll', syncScrollAndReveals, { passive: true });
window.addEventListener('resize', syncScrollAndReveals, { passive: true });
window.addEventListener('hashchange', () => setTimeout(syncScrollAndReveals, 50));

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.01, rootMargin: '180px 0px' }
  );
  revealEls.forEach((el) => observer.observe(el));
} else {
  revealEls.forEach((el) => el.classList.add('is-visible'));
}
syncScrollAndReveals();

// Click ripple matching active accent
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
    setTimeout(() => dot.remove(), 380);
  },
  true
);

// Living Pixel-Block Background Particles Fallback (runs only if WebGL is unavailable)
(function initParticles() {
  if (window.__glaunchWebGLReady) return;
  const canvas = document.getElementById('bg-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let w = 0;
  let h = 0;
  let pointer = { x: -9999, y: -9999 };
  const COUNT = 44;

  const particles = Array.from({ length: COUNT }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    size: 2 + (i % 3) * 1.4,
    vy: 0.00018 + Math.random() * 0.00032,
    vx: (Math.random() - 0.5) * 0.00015,
    alpha: 0.12 + Math.random() * 0.25,
    accent: i % 3 === 0
  }));

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    },
    { passive: true }
  );

  let raf = 0;
  let lastDraw = 0;
  const draw = (now) => {
    if (document.hidden || prefersReduced) {
      raf = 0;
      return;
    }
    if (now - lastDraw >= 30) {
      lastDraw = now;
      ctx.clearRect(0, 0, w, h);
      const [ar, ag, ab] = currentRgb;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.y -= p.vy;
        p.x += p.vx;
        if (p.y < -0.04) {
          p.y = 1.04;
          p.x = Math.random();
        }
        if (p.x < -0.04) p.x = 1.04;
        if (p.x > 1.04) p.x = -0.04;

        const px = p.x * w;
        const py = p.y * h;
        const dx = px - pointer.x;
        const dy = py - pointer.y;
        const dist = Math.hypot(dx, dy);
        const boost = dist < 160 ? (1 - dist / 160) * 0.35 : 0;

        ctx.fillStyle = p.accent
          ? `rgba(${ar}, ${ag}, ${ab}, ${Math.min(0.75, p.alpha + boost)})`
          : `rgba(250, 250, 250, ${Math.min(0.45, p.alpha * 0.65 + boost * 0.5)})`;
        ctx.fillRect(Math.round(px), Math.round(py), p.size, p.size);
      }
    }
    raf = requestAnimationFrame(draw);
  };

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !prefersReduced && !raf) {
      raf = requestAnimationFrame(draw);
    }
  });
  if (!prefersReduced) raf = requestAnimationFrame(draw);
})();
