// Browser-sandboxed shim for window.glaunch so the real React GLaunch UI
// runs interactively inside the GitHub Pages website with zero Electron dependencies.

const STORAGE_KEY = 'glaunch_web_demo_v1';
const APPEARANCE_KEY = 'glaunch:appearance:v1';
const MODRINTH_API = 'https://api.modrinth.com/v2';

// Seed GLaunch's signature Crimson theme as default for first-time web demo visitors
try {
  if (!localStorage.getItem(APPEARANCE_KEY)) {
    localStorage.setItem(
      APPEARANCE_KEY,
      JSON.stringify({
        colorMode: 'custom',
        rgb: { r: 227, g: 2, b: 0 },
        rgbSpeed: 1.0,
        listStyle: 'compact',
        uiScale: 1.0,
        surfaceTheme: 'oled',
        cornerStyle: 'default',
        accentGlow: 'vibrant',
        reducedMotion: false
      })
    );
  }
} catch {
  // Ignore storage restrictions
}

// Live accent sync when visitor clicks palette swatches or RGB in parent page navbar
window.addEventListener('message', (ev) => {
  if (ev.data?.type !== 'glaunch-accent' || !ev.data?.rgb) return;
  const r = Math.max(0, Math.min(255, Math.round(Number(ev.data.rgb.r) || 0)));
  const g = Math.max(0, Math.min(255, Math.round(Number(ev.data.rgb.g) || 0)));
  const b = Math.max(0, Math.min(255, Math.round(Number(ev.data.rgb.b) || 0)));
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const root = document.documentElement;
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--accent', `rgb(${r}, ${g}, ${b})`);
  root.style.setProperty('--accent-fg', lum > 145 ? '#09090B' : '#FAFAFA');
});

function makeCanvasDataUrl(w, h, drawFn) {
  try {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    drawFn(ctx, w, h);
    return c.toDataURL('image/png');
  } catch {
    return '';
  }
}

function makeSampleCape(primary, secondary) {
  return makeCanvasDataUrl(64, 32, (ctx) => {
    ctx.fillStyle = primary;
    ctx.fillRect(1, 1, 10, 16);
    ctx.fillStyle = secondary;
    ctx.fillRect(3, 4, 6, 8);
    ctx.fillStyle = '#09090b';
    ctx.fillRect(4, 6, 4, 4);
    ctx.fillStyle = primary;
    ctx.fillRect(5, 7, 2, 2);
  });
}

function makeSampleScreenshot(label, skyTop, skyBot, hillColor) {
  return makeCanvasDataUrl(320, 180, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, skyTop);
    g.addColorStop(1, skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(245, 24, 24, 24);
    ctx.fillStyle = hillColor;
    ctx.fillRect(0, 108, w, 72);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, 108, w, 10);
    // Little pixel house silhouette
    ctx.fillStyle = '#451a03';
    ctx.fillRect(72, 74, 54, 36);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(66, 66, 66, 12);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(84, 84, 12, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(10, 148, 175, 22);
    ctx.fillStyle = '#fafafa';
    ctx.font = '11px monospace';
    ctx.fillText(label, 18, 163);
  });
}

const CAPES = [
  {
    id: 'cape-glaunch-crimson',
    alias: 'GLaunch Crimson',
    url: makeSampleCape('#dc2626', '#fafafa'),
    state: 'ACTIVE'
  },
  {
    id: 'cape-emerald',
    alias: 'Emeralds Edge',
    url: makeSampleCape('#10b981', '#064e3b'),
    state: 'INACTIVE'
  },
  {
    id: 'cape-obsidian',
    alias: 'End Portal',
    url: makeSampleCape('#7c3aed', '#1e1b4b'),
    state: 'INACTIVE'
  }
];

const DEMO_FALLBACK_MODS = [
  {
    projectId: 'AANobbMI',
    slug: 'sodium',
    projectType: 'mod',
    title: 'Sodium',
    description: 'The fastest and most compatible rendering optimization mod for Minecraft.',
    author: 'jellysquid3',
    downloads: 94200000,
    iconUrl: 'https://cdn.modrinth.com/data/AANobbMI/icon.png',
    categories: ['optimization', 'fabric'],
    latestVersion: 'mc1.21.4-0.6.5'
  },
  {
    projectId: 'gvQqBUqZ',
    slug: 'lithium',
    projectType: 'mod',
    title: 'Lithium',
    description: 'No-compromises game logic optimization mod for tick performance and low memory.',
    author: 'jellysquid3',
    downloads: 52100000,
    iconUrl: 'https://cdn.modrinth.com/data/gvQqBUqZ/icon.png',
    categories: ['optimization', 'fabric'],
    latestVersion: 'mc1.21.4-0.14.7'
  },
  {
    projectId: 'uXXizFIs',
    slug: 'ferrite-core',
    projectType: 'mod',
    title: 'FerriteCore',
    description: 'Reduces Minecraft memory usage dramatically across large modpacks.',
    author: 'malte0811',
    downloads: 61500000,
    iconUrl: 'https://cdn.modrinth.com/data/uXXizFIs/icon.png',
    categories: ['optimization', 'fabric'],
    latestVersion: '7.1.0-fabric'
  },
  {
    projectId: 'YL57xq9U',
    slug: 'iris',
    projectType: 'mod',
    title: 'Iris Shaders',
    description: 'Modern shader pack loader designed for high framerate compatibility with Sodium.',
    author: 'coderbot',
    downloads: 58300000,
    iconUrl: 'https://cdn.modrinth.com/data/YL57xq9U/icon.png',
    categories: ['shaders', 'fabric'],
    latestVersion: '1.8.8+mc1.21.4'
  }
];

function buildInitialStore() {
  const shot1 = makeSampleScreenshot('1.21.4 Fabric · 412 FPS (Sodium)', '#0f172a', '#7c2d12', '#14532d');
  const shot2 = makeSampleScreenshot('Gbites Overworld · BSL Shaders', '#09090b', '#312e81', '#1e293b');
  return {
    config: {
      minecraftDir: 'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft',
      selectedVersionId: 'inst-gbites-survival',
      activeAccountId: 'msa:gbites',
      accounts: [
        {
          id: 'msa:gbites',
          type: 'msa',
          name: 'Gbites',
          skinUrl: 'https://mc-heads.net/skin/Gbites',
          variant: 'slim'
        },
        {
          id: 'offline:notch',
          type: 'offline',
          name: 'Notch',
          skinUrl: 'https://mc-heads.net/skin/Notch',
          variant: 'classic'
        }
      ],
      instances: [
        {
          id: 'inst-gbites-survival',
          name: 'Survival FPS+',
          versionId: '1.21.4-fabric',
          gameDir: 'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft\\instances\\survival-fps',
          ramMb: 4096,
          javaPath: '',
          jvmArgs: '',
          iconUrl: 'preset:grass',
          playtimeSec: 16560,
          lastPlayed: new Date(Date.now() - 1800_000).toISOString(),
          createdAt: new Date(Date.now() - 86400_000 * 5).toISOString()
        },
        {
          id: 'inst-creative-lab',
          name: 'Redstone Creative Lab',
          versionId: '1.21.4',
          gameDir: 'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft\\instances\\creative-lab',
          ramMb: 3072,
          javaPath: '',
          jvmArgs: '',
          iconUrl: 'preset:diamond',
          playtimeSec: 5400,
          lastPlayed: new Date(Date.now() - 86400_000).toISOString(),
          createdAt: new Date(Date.now() - 86400_000 * 3).toISOString()
        }
      ],
      savedSkins: [
        {
          id: 'skin-gbites',
          name: 'Gbites Cyber',
          variant: 'slim',
          dataUrl: 'https://mc-heads.net/skin/Gbites',
          createdAt: new Date().toISOString()
        },
        {
          id: 'skin-notch',
          name: 'Notch Classic',
          variant: 'classic',
          dataUrl: 'https://mc-heads.net/skin/Notch',
          createdAt: new Date().toISOString()
        }
      ],
      ramMb: 4096,
      jvmPreset: 'g1gc',
      customJvmArgs: '',
      useCustomResolution: false,
      customWidth: 1280,
      customHeight: 720,
      launchBehavior: 'tray',
      pinnedVersions: ['inst-gbites-survival', '1.21.4-fabric', '1.20.1-forge'],
      profileOverrides: {},
      customJavaPaths: [],
      lastPlayed: { '1.21.4-fabric': new Date(Date.now() - 7200_000).toISOString() },
      playtimeSec: { '1.21.4-fabric': 8220 }
    },
    versions: [
      {
        id: '1.21.4-fabric',
        name: '1.21.4 Fabric 0.16.10',
        mcVersion: '1.21.4',
        loader: 'Fabric',
        kind: 'fabric',
        requiredJava: 21,
        gameDir: 'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft',
        lastPlayed: new Date(Date.now() - 7200_000).toISOString(),
        playtimeSec: 8220
      },
      {
        id: '1.21.4',
        name: '1.21.4 Vanilla',
        mcVersion: '1.21.4',
        loader: 'Vanilla',
        kind: 'release',
        requiredJava: 21,
        gameDir: 'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft',
        lastPlayed: null,
        playtimeSec: 1920
      },
      {
        id: '1.21.1-neoforge',
        name: '1.21.1 NeoForge 21.1.72',
        mcVersion: '1.21.1',
        loader: 'NeoForge',
        kind: 'neoforge',
        requiredJava: 21,
        gameDir: 'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft',
        lastPlayed: null,
        playtimeSec: 600
      },
      {
        id: '1.20.1-forge',
        name: '1.20.1 Forge 47.3.0',
        mcVersion: '1.20.1',
        loader: 'Forge',
        kind: 'forge',
        requiredJava: 17,
        gameDir: 'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft',
        lastPlayed: null,
        playtimeSec: 3600
      }
    ],
    runtimes: [
      {
        major: 21,
        rawVersion: '21.0.5',
        vendor: 'Microsoft Build of OpenJDK',
        arch: 'x64',
        path: 'C:\\Users\\Gbites\\AppData\\Local\\.glaunch\\runtime\\java-21\\bin\\javaw.exe'
      },
      {
        major: 17,
        rawVersion: '17.0.12',
        vendor: 'Eclipse Adoptium',
        arch: 'x64',
        path: 'C:\\Users\\Gbites\\AppData\\Local\\.glaunch\\runtime\\java-17\\bin\\javaw.exe'
      }
    ],
    contentByDir: {
      'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft\\instances\\survival-fps\\mods': [
        {
          fileName: 'sodium-fabric-0.6.5+mc1.21.4.jar',
          enabled: true,
          sizeBytes: 1245184,
          name: 'Sodium',
          version: '0.6.5+mc1.21.4',
          modId: 'sodium',
          description: 'Modern rendering engine and client-side FPS optimization.',
          projectId: 'AANobbMI',
          iconUrl: 'https://cdn.modrinth.com/data/AANobbMI/icon.png',
          source: 'modrinth'
        },
        {
          fileName: 'lithium-fabric-0.14.7+mc1.21.4.jar',
          enabled: true,
          sizeBytes: 642048,
          name: 'Lithium',
          version: '0.14.7+mc1.21.4',
          modId: 'lithium',
          description: 'General-purpose physics, AI & chunk tick optimization mod.',
          projectId: 'gvQqBUqZ',
          iconUrl: 'https://cdn.modrinth.com/data/gvQqBUqZ/icon.png',
          source: 'modrinth'
        },
        {
          fileName: 'ferritecore-7.1.0-fabric.jar',
          enabled: true,
          sizeBytes: 129024,
          name: 'FerriteCore',
          version: '7.1.0-fabric',
          modId: 'ferritecore',
          description: 'Memory usage optimizations for blockstate & model tables.',
          projectId: 'uXXizFIs',
          iconUrl: 'https://cdn.modrinth.com/data/uXXizFIs/icon.png',
          source: 'modrinth'
        },
        {
          fileName: 'modmenu-13.0.2.jar',
          enabled: true,
          sizeBytes: 840704,
          name: 'Mod Menu',
          version: '13.0.2',
          modId: 'modmenu',
          description: 'Adds a clean mods menu to configure Fabric mods.',
          projectId: 'mOgUt4GM',
          iconUrl: 'https://cdn.modrinth.com/data/mOgUt4GM/icon.png',
          source: 'modrinth'
        }
      ],
      'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft\\instances\\survival-fps\\shaderpacks': [
        {
          fileName: 'BSL_v8.4.zip',
          enabled: true,
          sizeBytes: 2457600,
          name: 'BSL Shaders',
          version: '8.4.0',
          projectId: 'Q1vvjJYV',
          source: 'modrinth'
        }
      ],
      'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft\\instances\\survival-fps\\resourcepacks': [
        {
          fileName: 'Faithful_32x_1.21.zip',
          enabled: true,
          sizeBytes: 9437184,
          name: 'Faithful 32x',
          version: '1.21.4',
          projectId: 'w0TnApzs',
          source: 'modrinth'
        }
      ]
    },
    quickPlayByDir: {
      'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft\\instances\\survival-fps': {
        worlds: [
          { folder: 'Gbites_Overworld', name: 'Gbites Overworld', lastPlayed: Date.now() - 1800_000 },
          { folder: 'Redstone_Test', name: 'Redstone Vault', lastPlayed: Date.now() - 86400_000 }
        ],
        servers: [
          { name: 'Hypixel Network', ip: 'mc.hypixel.net' },
          { name: '2b2t Survival', ip: 'connect.2b2t.org' }
        ]
      }
    },
    screenshotsByDir: {
      'C:\\Users\\Gbites\\AppData\\Roaming\\.minecraft\\instances\\survival-fps': [
        {
          fileName: '2026-11-28_18.40.12.png',
          fullPath: 'demo://shot-1',
          sizeBytes: 842100,
          mtimeMs: Date.now() - 3600_000,
          dataUrl: shot1
        },
        {
          fileName: '2026-11-27_22.14.05.png',
          fullPath: 'demo://shot-2',
          sizeBytes: 791200,
          mtimeMs: Date.now() - 86400_000,
          dataUrl: shot2
        }
      ]
    },
    activeCapeId: 'cape-glaunch-crimson'
  };
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.config && Array.isArray(parsed?.versions)) {
        // Fill screenshots dataUrl if missing after deserializing
        const fallback = buildInitialStore();
        return { ...fallback, ...parsed, screenshotsByDir: fallback.screenshotsByDir };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return buildInitialStore();
}

let store = loadStore();
function saveStore() {
  try {
    const copy = { ...store, screenshotsByDir: undefined };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
  } catch {
    // Ignore storage quota errors
  }
}

let launcherStatus = 'idle';
let activeVersionId = null;
let isMaximized = false;
let launchTimers = [];

const progressSubs = new Set();
const logSubs = new Set();
const statusSubs = new Set();
const winSubs = new Set();
const trimSubs = new Set();

const emitProgress = (d) => progressSubs.forEach((cb) => cb(d));
const emitLog = (l) => logSubs.forEach((cb) => cb(l));
const emitStatus = (s) => {
  launcherStatus = s.status;
  statusSubs.forEach((cb) => cb({ activeVersionId, ...s }));
};

function clearLaunchTimers() {
  for (const id of launchTimers) clearTimeout(id);
  launchTimers = [];
}

function getEnrichedInstances() {
  const verMap = new Map(store.versions.map((v) => [v.id, v]));
  return (store.config.instances || []).map((inst) => {
    const base = verMap.get(inst.versionId);
    return {
      ...inst,
      mcVersion: base?.mcVersion || inst.mcVersion || '1.21.4',
      loader: base?.loader || inst.loader || 'Fabric',
      kind: base?.kind || 'fabric',
      requiredJava: base?.requiredJava || 21,
      missingVersion: !base
    };
  });
}

function getFullState() {
  const instances = getEnrichedInstances();
  const validIds = new Set([...instances.map((i) => i.id), ...store.versions.map((v) => v.id)]);
  if (!validIds.has(store.config.selectedVersionId)) {
    store.config.selectedVersionId = instances[0]?.id || store.versions[0]?.id || '';
  }
  return {
    config: { ...store.config },
    instances,
    versions: [...store.versions],
    runtimes: [...store.runtimes],
    systemRamMb: 16384,
    status: launcherStatus,
    activeVersionId
  };
}

function pickLocalFile(accept) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, size: file.size, dataUrl: reader.result });
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

window.glaunch = {
  minimize: async () => {
    emitLog('[GLaunch Demo] Window minimize requested (desktop-only window action).');
  },
  maximize: async () => {
    isMaximized = !isMaximized;
    winSubs.forEach((cb) => cb(isMaximized));
    return isMaximized;
  },
  close: async () => {
    emitLog('[GLaunch Demo] Window close simulated — stay in the browser demo!');
  },
  isMaximized: async () => isMaximized,

  getState: async () => getFullState(),
  updateConfig: async (patch) => {
    store.config = { ...store.config, ...patch };
    saveStore();
    return getFullState();
  },

  fetchRemoteVersions: async () => {
    try {
      const [mRes, fgRes, flRes] = await Promise.all([
        fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'),
        fetch('https://meta.fabricmc.net/v2/versions/game').catch(() => null),
        fetch('https://meta.fabricmc.net/v2/versions/loader').catch(() => null)
      ]);
      if (mRes.ok) {
        const m = await mRes.json();
        const fabricSet = new Set();
        let latestFabricLoader = '0.16.10';
        if (fgRes?.ok) {
          for (const g of await fgRes.json()) if (g.version) fabricSet.add(g.version);
        }
        if (flRes?.ok) {
          const fl = await flRes.json();
          latestFabricLoader = (fl.find((x) => x.stable) || fl[0])?.version || latestFabricLoader;
        }
        return {
          latest: m.latest,
          latestFabricLoader,
          latestQuiltLoader: '0.28.1',
          versions: (m.versions || []).slice(0, 60).map((v) => ({
            id: v.id,
            type: v.type,
            url: v.url,
            releaseTime: v.releaseTime,
            fabricSupported: fabricSet.size ? fabricSet.has(v.id) : v.type === 'release',
            quiltSupported: v.type === 'release',
            forgeVersion: ['1.21.4', '1.21.1', '1.20.1', '1.19.2'].includes(v.id) ? '47.3.0' : '',
            neoforgeVersion: ['1.21.4', '1.21.1', '1.21'].includes(v.id) ? '21.1.72' : ''
          }))
        };
      }
    } catch {
      // Fallback curated versions list when offline
    }
    return {
      latest: { release: '1.21.4', snapshot: '25w09b' },
      latestFabricLoader: '0.16.10',
      latestQuiltLoader: '0.28.1',
      versions: [
        { id: '1.21.4', type: 'release', url: '', fabricSupported: true, quiltSupported: true, forgeVersion: '54.1.0', neoforgeVersion: '21.4.84' },
        { id: '1.21.3', type: 'release', url: '', fabricSupported: true, quiltSupported: true, forgeVersion: '53.0.23', neoforgeVersion: '21.3.56' },
        { id: '1.21.1', type: 'release', url: '', fabricSupported: true, quiltSupported: true, forgeVersion: '52.0.38', neoforgeVersion: '21.1.72' },
        { id: '1.20.4', type: 'release', url: '', fabricSupported: true, quiltSupported: true, forgeVersion: '49.1.13', neoforgeVersion: '20.4.237' },
        { id: '1.20.1', type: 'release', url: '', fabricSupported: true, quiltSupported: true, forgeVersion: '47.3.0', neoforgeVersion: '' },
        { id: '1.19.4', type: 'release', url: '', fabricSupported: true, quiltSupported: true, forgeVersion: '45.3.0', neoforgeVersion: '' },
        { id: '1.18.2', type: 'release', url: '', fabricSupported: true, quiltSupported: true, forgeVersion: '40.2.21', neoforgeVersion: '' }
      ]
    };
  },

  installVersion: async (payload) => {
    const loader = payload.loaderType || (payload.withFabric ? 'fabric' : 'vanilla');
    const id = loader === 'vanilla' ? payload.versionId : `${payload.versionId}-${loader}`;
    const labelMap = { vanilla: 'Vanilla', fabric: 'Fabric', quilt: 'Quilt', neoforge: 'NeoForge', forge: 'Forge' };
    const loaderName = labelMap[loader] || 'Vanilla';
    const steps = [
      [25, `Resolving ${loaderName} metadata for ${payload.versionId}...`],
      [62, `Verifying client JAR & libraries...`],
      [100, `${id} ready in library`]
    ];
    for (const [percent, message] of steps) {
      emitProgress({ stage: 'install', message, percent });
      await new Promise((r) => setTimeout(r, 240));
    }
    emitProgress(null);
    if (!store.versions.some((v) => v.id === id)) {
      store.versions.unshift({
        id,
        name: `${payload.versionId} ${loaderName} ${payload.loaderVersion || ''}`.trim(),
        mcVersion: payload.versionId,
        loader: loaderName,
        kind: loader === 'vanilla' ? 'release' : loader,
        requiredJava: payload.versionId.startsWith('1.16') || payload.versionId.startsWith('1.8') ? 8 : 21,
        gameDir: store.config.minecraftDir,
        lastPlayed: null,
        playtimeSec: 0
      });
    }
    store.config.selectedVersionId = id;
    saveStore();
    return { installedId: id, state: getFullState() };
  },

  deleteVersion: async (versionId) => {
    store.versions = store.versions.filter((v) => v.id !== versionId);
    store.config.pinnedVersions = (store.config.pinnedVersions || []).filter((id) => id !== versionId);
    saveStore();
    return getFullState();
  },

  createInstance: async ({ name, versionId, copyFromGameDir = '', iconUrl = '', installFpsPack = false }) => {
    const cleanName = (name || versionId || 'Instance').trim();
    const id = `inst-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36).slice(-4)}`;
    const gameDir = `${store.config.minecraftDir}\\instances\\${id}`;
    if (copyFromGameDir) {
      const srcMods = store.contentByDir[`${copyFromGameDir}\\mods`] || [];
      store.contentByDir[`${gameDir}\\mods`] = srcMods.map((m) => ({ ...m }));
    } else if (installFpsPack) {
      emitProgress({ stage: 'modrinth', message: 'Installing FPS Boost Pack (Sodium + Lithium + FerriteCore)...', percent: 65 });
      await new Promise((r) => setTimeout(r, 380));
      emitProgress(null);
      store.contentByDir[`${gameDir}\\mods`] = DEMO_FALLBACK_MODS.slice(0, 3).map((m) => ({
        fileName: `${m.slug}-${m.latestVersion}.jar`,
        enabled: true,
        sizeBytes: 512000,
        name: m.title,
        version: m.latestVersion,
        modId: m.slug,
        description: m.description,
        projectId: m.projectId,
        iconUrl: m.iconUrl,
        source: 'modrinth'
      }));
    } else {
      store.contentByDir[`${gameDir}\\mods`] = [];
    }
    store.config.instances.unshift({
      id,
      name: cleanName,
      versionId,
      gameDir,
      ramMb: null,
      javaPath: '',
      jvmArgs: '',
      iconUrl: iconUrl || 'preset:grass',
      playtimeSec: 0,
      lastPlayed: null,
      createdAt: new Date().toISOString()
    });
    store.config.selectedVersionId = id;
    saveStore();
    return getFullState();
  },

  updateInstance: async ({ id, patch }) => {
    store.config.instances = store.config.instances.map((i) => (i.id === id ? { ...i, ...patch } : i));
    saveStore();
    return getFullState();
  },

  deleteInstance: async ({ id }) => {
    store.config.instances = store.config.instances.filter((i) => i.id !== id);
    store.config.pinnedVersions = (store.config.pinnedVersions || []).filter((x) => x !== id);
    saveStore();
    return getFullState();
  },

  pickInstanceIcon: async () => {
    const f = await pickLocalFile('image/png,image/jpeg,image/webp');
    return f?.dataUrl || null;
  },

  exportInstance: async (targetId) => ({
    canceled: false,
    outputPath: `${store.config.minecraftDir}\\${targetId}-bundle.mrpack`,
    message: 'Simulated export in web demo (download .exe for local .mrpack export).'
  }),

  importMrpack: async () => {
    const id = `inst-modpack-${Date.now().toString(36).slice(-4)}`;
    const inst = {
      id,
      name: 'Fabulously Optimized (Demo)',
      versionId: '1.21.4-fabric',
      gameDir: `${store.config.minecraftDir}\\instances\\${id}`,
      ramMb: 4096,
      javaPath: '',
      jvmArgs: '',
      iconUrl: 'preset:emerald',
      playtimeSec: 0,
      lastPlayed: null,
      createdAt: new Date().toISOString()
    };
    store.config.instances.unshift(inst);
    store.config.selectedVersionId = id;
    saveStore();
    return { instance: inst, state: getFullState() };
  },

  listQuickPlay: async (gameDir) =>
    store.quickPlayByDir[gameDir] || {
      worlds: [{ folder: 'New_Demo_World', name: 'Survival Seed #404', lastPlayed: Date.now() - 3600_000 }],
      servers: [{ name: 'Hypixel Network', ip: 'mc.hypixel.net' }]
    },

  backupWorld: async ({ folder }) => ({
    backupPath: `${store.config.minecraftDir}\\backups\\${folder}-demo.zip`,
    sizeBytes: 4290100
  }),

  listScreenshots: async (gameDir) => store.screenshotsByDir[gameDir] || [],
  readScreenshot: async (filePath) => {
    for (const arr of Object.values(store.screenshotsByDir)) {
      const found = arr.find((x) => x.fullPath === filePath);
      if (found) return found.dataUrl;
    }
    return '';
  },
  deleteScreenshot: async ({ gameDir, fileName }) => {
    const arr = store.screenshotsByDir[gameDir] || [];
    store.screenshotsByDir[gameDir] = arr.filter((x) => x.fileName !== fileName);
    return store.screenshotsByDir[gameDir];
  },

  checkAppUpdate: async () => ({
    currentVersion: '1.1.2',
    latestVersion: '1.1.2',
    hasUpdate: false,
    upToDate: true,
    releaseUrl: 'https://github.com/Gbites/GLaunch/releases/latest',
    asset: null
  }),
  installAppUpdate: async () => ({
    ok: true,
    launched: false,
    message: 'In-app installer is available in the desktop Windows app.'
  }),

  openExternal: async (url) => {
    if (/^https?:\/\//i.test(url || '')) window.open(url, '_blank', 'noopener');
  },
  setZoomFactor: () => {},

  searchContent: async ({ query = '', projectType = 'mod', gameVersion = '', loader = '', sort = 'downloads', limit = 20 }) => {
    try {
      const safeType = ['mod', 'shader', 'resourcepack', 'modpack'].includes(projectType) ? projectType : 'mod';
      const facets = [[`project_type:${safeType}`]];
      if (gameVersion && safeType !== 'modpack') facets.push([`versions:${gameVersion}`]);
      if (safeType === 'mod' && ['fabric', 'forge', 'neoforge', 'quilt'].includes((loader || '').toLowerCase())) {
        facets.push([`categories:${loader.toLowerCase()}`]);
      }
      const params = new URLSearchParams({
        query: (query || '').trim(),
        facets: JSON.stringify(facets),
        index: sort || 'downloads',
        limit: String(limit)
      });
      const res = await fetch(`${MODRINTH_API}/search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        return {
          totalHits: data.total_hits || 0,
          hits: (data.hits || []).map((h) => ({
            projectId: h.project_id,
            slug: h.slug,
            projectType: h.project_type || safeType,
            title: h.title,
            description: h.description || '',
            author: h.author || '',
            downloads: h.downloads || 0,
            iconUrl: h.icon_url || '',
            categories: h.categories || [],
            latestVersion: h.latest_version || ''
          }))
        };
      }
    } catch {
      // Fallback curated list when rate-limited/offline
    }
    return { totalHits: DEMO_FALLBACK_MODS.length, hits: DEMO_FALLBACK_MODS };
  },

  getContentVersions: async ({ projectId, gameVersion = '', loader = '', projectType = 'mod' }) => {
    try {
      const params = new URLSearchParams();
      if (projectType === 'mod' && ['fabric', 'forge', 'neoforge', 'quilt'].includes((loader || '').toLowerCase())) {
        params.set('loaders', JSON.stringify([loader.toLowerCase()]));
      }
      if (gameVersion && projectType !== 'modpack') {
        params.set('game_versions', JSON.stringify([gameVersion]));
      }
      const res = await fetch(`${MODRINTH_API}/project/${encodeURIComponent(projectId)}/version?${params.toString()}`);
      if (res.ok) return await res.json();
    } catch {}
    return [{ id: 'demo-ver-1', version_number: '1.21.4-release', version_type: 'release', game_versions: ['1.21.4'] }];
  },

  installContent: async ({ projectId, projectType = 'mod', projectTitle, iconUrl = '', description = '', targetDir }) => {
    emitProgress({ stage: 'modrinth', message: `Downloading ${projectTitle}...`, percent: 75 });
    await new Promise((r) => setTimeout(r, 260));
    emitProgress(null);
    const items = store.contentByDir[targetDir] || [];
    const ext = projectType === 'mod' ? '.jar' : '.zip';
    const fileName = `${String(projectTitle || projectId).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-demo${ext}`;
    if (!items.some((x) => x.projectId === projectId)) {
      items.unshift({
        fileName,
        enabled: true,
        sizeBytes: 384000,
        name: projectTitle || projectId,
        version: 'latest',
        modId: projectId,
        description,
        projectId,
        iconUrl,
        source: 'modrinth'
      });
    }
    store.contentByDir[targetDir] = items;
    saveStore();
    return { installed: [{ title: projectTitle || projectId, versionNumber: 'latest' }], items: [...items] };
  },

  listInstalledContent: async ({ targetDir }) => [...(store.contentByDir[targetDir] || [])],

  toggleContent: async ({ targetDir, fileName }) => {
    const list = store.contentByDir[targetDir] || [];
    store.contentByDir[targetDir] = list.map((item) => {
      if (item.fileName !== fileName) return item;
      const enabled = !item.enabled;
      const nextFile = enabled ? item.fileName.replace(/\.disabled$/, '') : `${item.fileName}.disabled`;
      return { ...item, enabled, fileName: nextFile };
    });
    saveStore();
    return [...store.contentByDir[targetDir]];
  },

  deleteContent: async ({ targetDir, fileName }) => {
    const list = store.contentByDir[targetDir] || [];
    store.contentByDir[targetDir] = list.filter((i) => i.fileName !== fileName);
    saveStore();
    return [...store.contentByDir[targetDir]];
  },

  addLocalContent: async ({ targetDir, projectType = 'mod' }) => {
    const f = await pickLocalFile(projectType === 'mod' ? '.jar' : '.zip');
    if (!f) return { canceled: true, items: store.contentByDir[targetDir] || [] };
    const list = store.contentByDir[targetDir] || [];
    list.unshift({
      fileName: f.name,
      enabled: true,
      sizeBytes: f.size || 64000,
      name: f.name.replace(/\.(jar|zip)(\.disabled)?$/i, ''),
      version: 'local',
      modId: '',
      description: 'Imported local file in web demo',
      projectId: '',
      iconUrl: '',
      source: 'local'
    });
    store.contentByDir[targetDir] = list;
    saveStore();
    return { canceled: false, addedCount: 1, items: [...list] };
  },

  checkContentUpdates: async () => [],
  applyContentUpdates: async ({ targetDir }) => [...(store.contentByDir[targetDir] || [])],

  installModpack: async ({ projectTitle, iconUrl = '' }) => {
    emitProgress({ stage: 'modpack', message: `Fetching ${projectTitle} .mrpack...`, percent: 60 });
    await new Promise((r) => setTimeout(r, 360));
    emitProgress(null);
    const id = `inst-${String(projectTitle).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 14)}-${Date.now().toString(36).slice(-3)}`;
    const inst = {
      id,
      name: projectTitle,
      versionId: '1.21.4-fabric',
      gameDir: `${store.config.minecraftDir}\\instances\\${id}`,
      ramMb: 4096,
      javaPath: '',
      jvmArgs: '',
      iconUrl: iconUrl || 'preset:grass',
      playtimeSec: 0,
      lastPlayed: null,
      createdAt: new Date().toISOString()
    };
    store.config.instances.unshift(inst);
    store.config.selectedVersionId = id;
    saveStore();
    return { instance: inst, state: getFullState() };
  },

  launch: async ({ versionId, quickPlay }) => {
    clearLaunchTimers();
    activeVersionId = versionId;
    emitStatus({ status: 'preparing' });
    emitProgress({ stage: 'assets', message: `Checking Java 21 & ${versionId} libraries...`, percent: 35 });
    emitLog(`[GLaunch] Preparing launch for ${versionId} (${store.config.ramMb} MB G1GC)`);

    launchTimers.push(
      setTimeout(() => {
        emitProgress({ stage: 'launch', message: 'Starting JVM & Fabric Loader...', percent: 100 });
        emitLog(`[FabricLoader] Loading ${versionId} with 4 mods (sodium, lithium, ferritecore, modmenu)`);
      }, 450)
    );
    launchTimers.push(
      setTimeout(() => {
        emitProgress(null);
        emitStatus({ status: 'running' });
        emitLog(`[Render thread/INFO]: LWJGL 3.3.3 initialized | Demo Sandbox Simulation Active`);
        if (quickPlay?.name) {
          emitLog(`[QuickPlay] Direct joining "${quickPlay.name}"`);
        }
        emitLog(`[INFO] Note: Web demo simulates launch. Download GLaunch for Windows (.exe) to run Minecraft locally!`);
      }, 900)
    );
    launchTimers.push(
      setTimeout(() => {
        if (launcherStatus === 'running') {
          const inst = store.config.instances.find((i) => i.id === versionId);
          if (inst) {
            inst.playtimeSec = (inst.playtimeSec || 0) + 12;
            inst.lastPlayed = new Date().toISOString();
          } else {
            store.config.playtimeSec[versionId] = (store.config.playtimeSec[versionId] || 0) + 12;
            store.config.lastPlayed[versionId] = new Date().toISOString();
          }
          saveStore();
          emitLog(`[Process] Demo session completed cleanly (Exit Code 0).`);
          activeVersionId = null;
          emitStatus({ status: 'idle' });
        }
      }, 5200)
    );
    return { state: getFullState() };
  },

  kill: async () => {
    clearLaunchTimers();
    emitLog(`[Process] Game session stopped by user.`);
    activeVersionId = null;
    emitProgress(null);
    emitStatus({ status: 'idle' });
  },

  loginMicrosoft: async () => {
    const id = 'msa:alex-demo';
    if (!store.config.accounts.some((a) => a.id === id)) {
      store.config.accounts.push({
        id,
        type: 'msa',
        name: 'jeb_',
        skinUrl: 'https://mc-heads.net/skin/jeb_',
        variant: 'classic'
      });
    }
    store.config.activeAccountId = id;
    saveStore();
    return getFullState();
  },

  addOfflineAccount: async (username) => {
    const clean = (username || 'Player').trim() || 'Player';
    const id = `offline:${clean.toLowerCase()}`;
    if (!store.config.accounts.some((a) => a.id === id)) {
      store.config.accounts.push({
        id,
        type: 'offline',
        name: clean,
        skinUrl: `https://mc-heads.net/skin/${encodeURIComponent(clean)}`,
        variant: 'classic'
      });
    }
    store.config.activeAccountId = id;
    saveStore();
    return getFullState();
  },

  switchAccount: async (accountId) => {
    store.config.activeAccountId = accountId;
    saveStore();
    return getFullState();
  },

  removeAccount: async (accountId) => {
    const rem = store.config.accounts.filter((a) => a.id !== accountId);
    store.config.accounts = rem.length > 0 ? rem : [{ id: 'msa:gbites', type: 'msa', name: 'Gbites', skinUrl: 'https://mc-heads.net/skin/Gbites', variant: 'slim' }];
    if (store.config.activeAccountId === accountId) {
      store.config.activeAccountId = store.config.accounts[0].id;
    }
    saveStore();
    return getFullState();
  },

  getSkinProfile: async (accountId) => {
    const acc = store.config.accounts.find((a) => a.id === accountId) || store.config.accounts[0];
    return {
      profile: {
        name: acc?.name || 'Gbites',
        skins: [
          {
            id: 'active-skin',
            state: 'ACTIVE',
            url: acc?.skinUrl || `https://mc-heads.net/skin/${encodeURIComponent(acc?.name || 'Gbites')}`,
            variant: (acc?.variant || 'slim').toUpperCase()
          }
        ],
        capes: CAPES.map((c) => ({ ...c, state: c.id === store.activeCapeId ? 'ACTIVE' : 'INACTIVE' }))
      },
      state: getFullState()
    };
  },

  uploadSkin: async ({ accountId, variant = 'classic' }) => {
    const picked = await pickLocalFile('image/png');
    if (!picked?.dataUrl) return null;
    store.config.accounts = store.config.accounts.map((a) =>
      a.id === accountId ? { ...a, skinUrl: picked.dataUrl, variant } : a
    );
    saveStore();
    return {
      profile: {
        skins: [{ id: 'uploaded', state: 'ACTIVE', url: picked.dataUrl, variant: variant.toUpperCase() }],
        capes: CAPES.map((c) => ({ ...c, state: c.id === store.activeCapeId ? 'ACTIVE' : 'INACTIVE' }))
      },
      state: getFullState()
    };
  },

  setCape: async ({ accountId, capeId }) => {
    store.activeCapeId = capeId || '';
    const acc = store.config.accounts.find((a) => a.id === accountId) || store.config.accounts[0];
    return {
      profile: {
        skins: [{ id: 'active', state: 'ACTIVE', url: acc?.skinUrl || 'https://mc-heads.net/skin/Gbites', variant: (acc?.variant || 'slim').toUpperCase() }],
        capes: CAPES.map((c) => ({ ...c, state: c.id === store.activeCapeId ? 'ACTIVE' : 'INACTIVE' }))
      },
      state: getFullState()
    };
  },

  fetchTexture: async () => '',

  saveSkinToLocker: async ({ name = '', variant = 'classic' } = {}) => {
    const picked = await pickLocalFile('image/png');
    if (!picked?.dataUrl) return null;
    store.config.savedSkins.unshift({
      id: `skin-${Date.now().toString(36)}`,
      name: (name || picked.name.replace(/\.png$/i, '') || 'Custom Skin').slice(0, 28),
      variant,
      dataUrl: picked.dataUrl,
      createdAt: new Date().toISOString()
    });
    saveStore();
    return getFullState();
  },

  uploadSavedSkin: async ({ accountId, skinId }) => {
    const skin = store.config.savedSkins.find((s) => s.id === skinId);
    if (!skin) return null;
    store.config.accounts = store.config.accounts.map((a) =>
      a.id === accountId ? { ...a, skinUrl: skin.dataUrl, variant: skin.variant } : a
    );
    saveStore();
    return {
      profile: {
        skins: [{ id: 'locker-skin', state: 'ACTIVE', url: skin.dataUrl, variant: (skin.variant || 'classic').toUpperCase() }],
        capes: CAPES.map((c) => ({ ...c, state: c.id === store.activeCapeId ? 'ACTIVE' : 'INACTIVE' }))
      },
      state: getFullState()
    };
  },

  deleteSavedSkin: async (skinId) => {
    store.config.savedSkins = store.config.savedSkins.filter((s) => s.id !== skinId);
    saveStore();
    return getFullState();
  },

  scanJava: async () => store.runtimes,
  pickJava: async () => getFullState(),
  installJavaRuntime: async (comp) => {
    emitProgress({ stage: 'java', message: `Installing Mojang runtime ${comp}...`, percent: 65 });
    await new Promise((r) => setTimeout(r, 320));
    emitProgress(null);
    const major = comp === 'jre-legacy' ? 8 : comp.includes('epsilon') ? 25 : 21;
    if (!store.runtimes.some((r) => r.major === major)) {
      store.runtimes.push({
        major,
        rawVersion: `${major}.0.2`,
        vendor: 'Mojang Runtime (Demo)',
        arch: 'x64',
        path: `C:\\Users\\Gbites\\.glaunch\\runtime\\${comp}\\bin\\javaw.exe`
      });
    }
    saveStore();
    return getFullState();
  },
  pickDirectory: async () => null,
  openFolder: async (target) => {
    emitLog(`[GLaunch Demo] Folder preview: ${target} (OS file explorer available in Windows .exe)`);
  },
  createShortcut: async () => ({ ok: true }),

  onProgress: (cb) => {
    progressSubs.add(cb);
    return () => progressSubs.delete(cb);
  },
  onLog: (cb) => {
    logSubs.add(cb);
    return () => logSubs.delete(cb);
  },
  onStatus: (cb) => {
    statusSubs.add(cb);
    return () => statusSubs.delete(cb);
  },
  onWindowState: (cb) => {
    winSubs.add(cb);
    return () => winSubs.delete(cb);
  },
  onTrimMemory: (cb) => {
    trimSubs.add(cb);
    return () => trimSubs.delete(cb);
  },
  clearRendererCache: () => {}
};
