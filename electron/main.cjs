const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { app, BrowserWindow, ipcMain, dialog, shell, session, nativeImage, Tray, Menu } = require('electron');
const { ConfigStore, makeOfflineAccount } = require('./services/configStore.cjs');
const { scanJavaRuntimes } = require('./services/javaManager.cjs');
const { listInstalledVersions } = require('./services/minecraftEngine.cjs');
const {
  killProcessTree,
  resolveMacAppBundlePath,
  pickPreferredReleaseAsset,
  isAllowedUpdateFileName,
  escapeDesktopExecArg,
  ensureExecutable
} = require('./services/platform.cjs');

let _admZip = null;
let _engine = null;
let _modrinth = null;
let _auth = null;
let _nbt = null;
let _crash = null;
let _skin = null;
let _java = null;
const getAdmZip = () => (_admZip ||= require('adm-zip'));
const getEngine = () => (_engine ||= require('./services/minecraftEngine.cjs'));
const getModrinth = () => (_modrinth ||= require('./services/modrinthService.cjs'));
const getAuth = () => (_auth ||= require('./services/microsoftAuth.cjs'));
const getQuickPlay = () => (_nbt ||= require('./services/nbtReader.cjs'));
const getCrash = () => (_crash ||= require('./services/crashAnalyzer.cjs'));
const getSkin = () => (_skin ||= require('./services/skinService.cjs'));
const getJavaMgr = () => (_java ||= require('./services/javaManager.cjs'));

function sanitizeAccountForUI(account) {
  if (!account) return null;
  const rawSkin = typeof account.skinUrl === 'string'
    ? account.skinUrl.replace(/^http:\/\/textures\.minecraft\.net/i, 'https://textures.minecraft.net')
    : '';
  return {
    id: account.id,
    type: account.type,
    name: account.name,
    uuid: account.uuid || '',
    skinUrl: rawSkin,
    expiresAt: account.expiresAt || 0
  };
}

const execFileAsync = promisify(execFile);

let mainWindow = null;
let appTray = null;
let isTrayModeHidden = false;
let pendingExitStatus = null;
let configStore = null;
let activeChild = null;
let activeVersionId = null;
let launcherStatus = 'idle'; // 'idle' | 'preparing' | 'running'
let cachedVersions = null;
let cachedRuntimes = null;
let cachedForMinecraftDir = '';
const cachedSystemRamMb = Math.round(os.totalmem() / (1024 * 1024));

// Single-instance lock prevents duplicate launcher processes in RAM
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

// Low-memory Chromium & V8 tuning (out-of-process GPU avoids 0xC0000005 crashes on OAuth window teardown)
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('num-raster-threads', '1');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('no-pings');
const disabledFeatures = [
  'SpellCheck',
  'BackForwardCache',
  'Translate',
  'MediaRouter',
  ...(process.platform === 'win32' ? ['CalculateNativeWinOcclusion'] : []),
  'OptimizationHints',
  'InterestFeedContentSuggestions',
  'HeavyAdIntervention',
  'AutofillServerCommunication',
  'CertificateTransparencyComponentUpdater'
];
app.commandLine.appendSwitch('disable-features', disabledFeatures.join(','));
app.commandLine.appendSwitch('js-flags', '--optimize-for-size --max-old-space-size=128');
app.commandLine.appendSwitch('disk-cache-size', '4194304');
app.commandLine.appendSwitch('media-cache-size', '1');

process.on('unhandledRejection', (err) => {
  console.error('[GLaunch] Unhandled rejection:', err?.message || err);
});

app.on('second-instance', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

function invalidateStateCache() {
  cachedVersions = null;
  cachedRuntimes = null;
}

function trimLauncherMemory({ clearNetworkCache = false } = {}) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('launcher:trim-memory');
    }
    if (clearNetworkCache && session?.defaultSession) {
      session.defaultSession.clearCache().catch(() => {});
    }
  } catch {
    // Ignore cleanup errors on shutdown
  }
}

function sendToUI(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function exitTrayMode(statusPayload = null) {
  isTrayModeHidden = false;
  if (appTray) {
    try { appTray.destroy(); } catch {}
    appTray = null;
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    if (statusPayload) pendingExitStatus = statusPayload;
    createWindow();
  } else {
    if (!mainWindow.isVisible()) mainWindow.show();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
}

function enterTrayMode() {
  if (isTrayModeHidden) return;
  isTrayModeHidden = true;
  if (!appTray) {
    const iconPath = path.join(__dirname, 'icon.png');
    const traySize = process.platform === 'darwin' ? 18 : 16;
    const trayIcon = fs.existsSync(iconPath)
      ? nativeImage.createFromPath(iconPath).resize({ width: traySize, height: traySize })
      : nativeImage.createEmpty();
    appTray = new Tray(trayIcon);
    appTray.setToolTip('GLaunch — Minecraft Running');
    const rebuildMenu = () =>
      Menu.buildFromTemplate([
        { label: 'Show GLaunch', click: () => exitTrayMode() },
        {
          label: 'Stop Game',
          enabled: Boolean(activeChild?.pid),
          click: () => {
            if (activeChild?.pid) {
              killProcessTree(activeChild);
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Quit GLaunch',
          click: () => {
            isTrayModeHidden = false;
            if (appTray) { try { appTray.destroy(); } catch {} appTray = null; }
            app.quit();
          }
        }
      ]);
    appTray.setContextMenu(rebuildMenu());
    appTray.on('double-click', () => exitTrayMode());
  }
  // Destroy renderer window completely while game plays for minimal background RAM
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.destroy();
    mainWindow = null;
  }
}

function setStatus(status, extra = {}) {
  launcherStatus = status;
  sendToUI('launcher:status', {
    status,
    activeVersionId,
    ...extra
  });
}

function enrichInstances(config, versions) {
  const versionMap = new Map(versions.map((v) => [v.id, v]));
  return (config.instances || []).map((inst) => {
    const base = versionMap.get(inst.versionId);
    const gameDir = inst.gameDir || path.join(config.minecraftDir, 'instances', inst.id);
    return {
      ...inst,
      gameDir,
      mcVersion: base?.mcVersion || inst.mcVersion || '?',
      loader: base?.loader || inst.loader || 'Unknown',
      kind: base?.kind || 'release',
      requiredJava: base?.requiredJava || 21,
      missingVersion: !base
    };
  });
}

function resolveLaunchTarget(config, versions, targetId) {
  const inst = (config.instances || []).find((i) => i.id === targetId);
  if (inst) {
    const base = versions.find((v) => v.id === inst.versionId);
    if (!base) {
      throw new Error(`Base version "${inst.versionId}" for instance "${inst.name}" is missing.`);
    }
    const gameDir = inst.gameDir || path.join(config.minecraftDir, 'instances', inst.id);
    return {
      targetId: inst.id,
      isInstance: true,
      instance: { ...inst, gameDir },
      version: base,
      gameDir
    };
  }
  const ver = versions.find((v) => v.id === targetId);
  if (!ver) {
    throw new Error(`Version or instance "${targetId}" was not found.`);
  }
  const override = config.profileOverrides?.[ver.id] || {};
  return {
    targetId: ver.id,
    isInstance: false,
    instance: null,
    version: ver,
    gameDir: override.gameDir || ver.gameDir || config.minecraftDir
  };
}

async function buildFullState(forceRescan = true) {
  const config = configStore.get();
  const dirChanged = cachedForMinecraftDir !== config.minecraftDir;

  if (forceRescan || dirChanged || !cachedVersions) {
    cachedVersions = listInstalledVersions(
      config.minecraftDir,
      config.lastPlayed || {},
      config.playtimeSec || {}
    );
  } else {
    // Refresh timestamps and playtime without re-parsing version JSONs
    const lp = config.lastPlayed || {};
    const pt = config.playtimeSec || {};
    cachedVersions = cachedVersions.map((v) => ({
      ...v,
      lastPlayed: lp[v.id] || null,
      playtimeSec: Math.max(0, Number(pt[v.id]) || 0)
    }));
  }

  if (forceRescan || dirChanged || !cachedRuntimes) {
    cachedRuntimes = await scanJavaRuntimes(config.minecraftDir, config.customJavaPaths || []);
  }
  cachedForMinecraftDir = config.minecraftDir;

  const versions = cachedVersions;
  const runtimes = cachedRuntimes;
  const instances = enrichInstances(config, versions);

  let selectedId = config.selectedVersionId;
  const validIds = new Set([...instances.map((i) => i.id), ...versions.map((v) => v.id)]);
  if (!validIds.has(selectedId)) {
    selectedId = instances[0]?.id || versions[0]?.id || '';
    if (selectedId) {
      configStore.update({ selectedVersionId: selectedId });
    }
  }

  return {
    config: {
      ...config,
      selectedVersionId: selectedId,
      accounts: (config.accounts || []).map(sanitizeAccountForUI).filter(Boolean)
    },
    instances,
    versions,
    runtimes,
    systemRamMb: cachedSystemRamMb,
    platform: process.platform,
    arch: process.arch,
    status: launcherStatus,
    activeVersionId
  };
}

function createWindow() {
  const iconPath = path.join(__dirname, 'icon.png');
  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 1020,
    height: 660,
    minWidth: 860,
    minHeight: 560,
    ...(isMac
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 12, y: 12 } }
      : { frame: false, titleBarStyle: 'hidden' }),
    backgroundColor: '#09090B',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      enableWebSQL: false,
      backgroundThrottling: true,
      v8CacheOptions: 'none'
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (pendingExitStatus) {
      sendToUI('launcher:status', pendingExitStatus);
      pendingExitStatus = null;
    }
    // Trim transient Chromium image/network startup caches once first paint finishes
    setTimeout(() => trimLauncherMemory({ clearNetworkCache: true }), 1800);
  });

  mainWindow.on('minimize', () => trimLauncherMemory({ clearNetworkCache: true }));
  mainWindow.on('hide', () => trimLauncherMemory({ clearNetworkCache: true }));
  mainWindow.on('maximize', () => sendToUI('window:maximized-changed', true));
  mainWindow.on('unmaximize', () => sendToUI('window:maximized-changed', false));
  mainWindow.webContents.on('render-process-gone', (_, details) => {
    console.error('[GLaunch] Renderer process gone:', details?.reason || 'unknown');
    if (details?.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

async function getValidMsaSession(accountId) {
  const config = configStore.get();
  const acc = (config.accounts || []).find((a) => a.id === accountId && a.type === 'msa');
  if (!acc) throw new Error('Microsoft account not found.');
  const session = await getAuth().ensureFreshMinecraftSession(acc);
  if (session.updatedAccount) {
    const nextAccounts = (config.accounts || []).map((a) =>
      a.id === acc.id ? session.updatedAccount : a
    );
    configStore.update({ accounts: nextAccounts });
  }
  return session;
}

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  configStore = new ConfigStore(app.getPath('userData'));
  createWindow();

  // Window IPC
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() || false);

  // State & Config
  ipcMain.handle('launcher:getState', async () => buildFullState(true));
  ipcMain.handle('launcher:updateConfig', async (_, patch) => {
    const prevDir = configStore.get().minecraftDir;
    configStore.update(patch);
    const shouldRescan =
      (patch?.minecraftDir && patch.minecraftDir !== prevDir) ||
      Boolean(patch && Object.prototype.hasOwnProperty.call(patch, 'customJavaPaths'));
    return buildFullState(shouldRescan);
  });

  // Remote versions
  ipcMain.handle('launcher:fetchRemoteVersions', async () => getEngine().fetchRemoteVersions());

  ipcMain.handle('launcher:installVersion', async (_, payload) => {
    const config = configStore.get();
    const installedId = await getEngine().installRemoteVersion({
      minecraftDir: config.minecraftDir,
      versionId: payload.versionId,
      versionUrl: payload.versionUrl,
      loaderType: payload.loaderType || '',
      loaderVersion: payload.loaderVersion || '',
      withFabric: Boolean(payload.withFabric),
      fabricLoaderVersion: payload.fabricLoaderVersion || '',
      onProgress: (prog) => sendToUI('launcher:progress', prog)
    });
    configStore.update({ selectedVersionId: installedId });
    return { installedId, state: await buildFullState() };
  });

  ipcMain.handle('launcher:deleteVersion', async (_, versionId) => {
    const config = configStore.get();
    const targetDir = path.join(config.minecraftDir, 'versions', versionId);
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
    const pinned = (config.pinnedVersions || []).filter((id) => id !== versionId);
    configStore.update({ pinnedVersions: pinned });
    return buildFullState();
  });

  // Named Instances
  ipcMain.handle(
    'instances:create',
    async (_, { name, versionId, copyFromGameDir = '', iconUrl = '', installFpsPack = false }) => {
      const config = configStore.get();
      const cleanName = (name || versionId || 'Instance').trim();
      const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'instance';
      const id = `inst-${slug}-${Date.now().toString(36).slice(-4)}`;
      const gameDir = path.join(config.minecraftDir, 'instances', id);
      fs.mkdirSync(gameDir, { recursive: true });
      fs.mkdirSync(path.join(gameDir, 'mods'), { recursive: true });

      if (copyFromGameDir && fs.existsSync(copyFromGameDir)) {
        for (const sub of ['mods', 'config', 'resourcepacks', 'shaderpacks']) {
          const src = path.join(copyFromGameDir, sub);
          if (fs.existsSync(src)) {
            fs.cpSync(src, path.join(gameDir, sub), { recursive: true });
          }
        }
      }

      if (installFpsPack) {
        const versions = listInstalledVersions(config.minecraftDir, config.lastPlayed || {}, config.playtimeSec || {});
        const baseVer = versions.find((v) => v.id === versionId);
        if (baseVer) {
          await getModrinth().installFpsOptimizationPack({
            targetDir: path.join(gameDir, 'mods'),
            gameVersion: baseVer.mcVersion,
            loader: (baseVer.loader || 'fabric').toLowerCase(),
            onProgress: (prog) => sendToUI('launcher:progress', prog)
          });
        }
      }

      const newInst = {
        id,
        name: cleanName,
        versionId,
        gameDir,
        iconUrl: iconUrl || 'block:grass',
        ramMb: null,
        javaPath: '',
        jvmArgs: '',
        playtimeSec: 0,
        createdAt: new Date().toISOString()
      };

      const nextInstances = [newInst, ...(config.instances || [])];
      configStore.update({ instances: nextInstances, selectedVersionId: id });
      return buildFullState(false);
    }
  );

  ipcMain.handle('instances:pickIcon', async () => {
    const pick = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Instance Icon Image',
      filters: [{ name: 'Image Files', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
      properties: ['openFile']
    });
    if (pick.canceled || pick.filePaths.length === 0) return null;

    const img = nativeImage.createFromPath(pick.filePaths[0]);
    if (img.isEmpty()) {
      throw new Error('Could not read the selected image file.');
    }
    const sz = img.getSize();
    const resized =
      sz.width > 96 || sz.height > 96
        ? img.resize({ width: 96, height: 96, quality: 'good' })
        : img;
    return `data:image/png;base64,${resized.toPNG().toString('base64')}`;
  });

  ipcMain.handle('launcher:pickBackgroundImage', async () => {
    const pick = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Launcher Background Image',
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }],
      properties: ['openFile']
    });
    if (pick.canceled || pick.filePaths.length === 0) return null;

    const img = nativeImage.createFromPath(pick.filePaths[0]);
    if (img.isEmpty()) {
      throw new Error('Could not read the selected background image.');
    }
    const sz = img.getSize();
    const scale = Math.min(1440 / Math.max(1, sz.width), 900 / Math.max(1, sz.height), 1);
    const resized =
      scale < 1
        ? img.resize({
            width: Math.max(1, Math.round(sz.width * scale)),
            height: Math.max(1, Math.round(sz.height * scale)),
            quality: 'good'
          })
        : img;
    return `data:image/jpeg;base64,${resized.toJPEG(86).toString('base64')}`;
  });

  ipcMain.handle('instances:update', async (_, { id, patch }) => {
    const config = configStore.get();
    const nextInstances = (config.instances || []).map((inst) =>
      inst.id === id ? { ...inst, ...patch } : inst
    );
    configStore.update({ instances: nextInstances });
    return buildFullState(false);
  });

  ipcMain.handle('instances:delete', async (_, { id, deleteFiles = false }) => {
    const config = configStore.get();
    const target = (config.instances || []).find((i) => i.id === id);
    const nextInstances = (config.instances || []).filter((i) => i.id !== id);
    const pinned = (config.pinnedVersions || []).filter((p) => p !== id);
    configStore.update({ instances: nextInstances, pinnedVersions: pinned });

    if (deleteFiles && target?.gameDir && fs.existsSync(target.gameDir)) {
      fs.rmSync(target.gameDir, { recursive: true, force: true });
    }
    return buildFullState(false);
  });

  ipcMain.handle('instances:export', async (_, targetId) => {
    const config = configStore.get();
    const versions = listInstalledVersions(config.minecraftDir, config.lastPlayed || {});
    const resolved = resolveLaunchTarget(config, versions, targetId);
    const defaultName = `${(resolved.instance?.name || resolved.version.name).replace(/[^a-z0-9._-]+/gi, '-')}.mrpack`;

    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Instance Bundle (.mrpack)',
      defaultPath: defaultName,
      filters: [{ name: 'Modrinth Modpack', extensions: ['mrpack', 'zip'] }]
    });
    if (res.canceled || !res.filePath) return null;

    return getModrinth().exportInstanceMrpack({
      instanceName: resolved.instance?.name || resolved.version.name,
      version: resolved.version,
      gameDir: resolved.gameDir,
      destPath: res.filePath
    });
  });

  ipcMain.handle('instances:importMrpack', async () => {
    const pick = await dialog.showOpenDialog(mainWindow, {
      title: 'Import Modrinth Modpack (.mrpack)',
      filters: [{ name: 'Modrinth Modpack', extensions: ['mrpack'] }],
      properties: ['openFile']
    });
    if (pick.canceled || pick.filePaths.length === 0) return null;

    const config = configStore.get();
    const inst = await getModrinth().installModpack({
      mrpackPath: pick.filePaths[0],
      minecraftDir: config.minecraftDir,
      onProgress: (prog) => sendToUI('launcher:progress', prog)
    });

    const nextInstances = [inst, ...(config.instances || [])];
    configStore.update({ instances: nextInstances, selectedVersionId: inst.id });
    return { instance: inst, state: await buildFullState() };
  });

  // Quick-Play Worlds & Servers + World Backups + Screenshots
  ipcMain.handle('quickPlay:list', async (_, gameDir) => getQuickPlay().listQuickPlayTargets(gameDir));

  ipcMain.handle('instance:backupWorld', async (_, { gameDir, folder }) => {
    if (!gameDir || !folder) throw new Error('Invalid world directory');
    const worldDir = path.join(gameDir, 'saves', folder);
    if (!fs.existsSync(worldDir)) throw new Error(`World folder "${folder}" not found.`);
    const backupsDir = path.join(gameDir, 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safeName = folder.replace(/[^a-z0-9._-]+/gi, '-');
    const fileName = `${safeName}-${stamp}.zip`;
    const backupPath = path.join(backupsDir, fileName);

    const AdmZip = getAdmZip();
    const zip = new AdmZip();
    zip.addLocalFolder(worldDir, folder);
    zip.writeZip(backupPath);
    return { backupPath, fileName, backupsDir };
  });

  ipcMain.handle('instance:listScreenshots', async (_, gameDir) => {
    if (!gameDir) return [];
    const dir = path.join(gameDir, 'screenshots');
    if (!fs.existsSync(dir)) return [];
    const items = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.png')) continue;
      const fullPath = path.join(dir, entry.name);
      const stat = fs.statSync(fullPath);
      items.push({
        fileName: entry.name,
        fullPath,
        sizeBytes: stat.size,
        mtimeMs: stat.mtimeMs
      });
    }
    items.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return items.slice(0, 36);
  });

  ipcMain.handle('instance:readScreenshot', async (_, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) return '';
    const img = nativeImage.createFromPath(filePath);
    if (img.isEmpty()) return '';
    const sz = img.getSize();
    const thumb = sz.width > 380 ? img.resize({ width: 380, quality: 'good' }) : img;
    return `data:image/png;base64,${thumb.toPNG().toString('base64')}`;
  });

  ipcMain.handle('instance:deleteScreenshot', async (_, { gameDir, fileName }) => {
    if (!gameDir || !fileName) return [];
    const safePath = path.join(gameDir, 'screenshots', path.basename(fileName));
    if (fs.existsSync(safePath)) fs.unlinkSync(safePath);
    return [];
  });

  const getLauncherVersion = () => {
    if (app.isPackaged) return app.getVersion();
    try {
      return require('../package.json').version || app.getVersion();
    } catch {
      return app.getVersion();
    }
  };

  ipcMain.handle('launcher:checkAppUpdate', async () => {
    const currentVersion = getLauncherVersion();
    try {
      const res = await fetch('https://api.github.com/repos/Gbites/GLaunch/releases/latest', {
        headers: { 'User-Agent': `GLaunch/${currentVersion}` }
      });
      if (!res.ok) return { currentVersion, hasUpdate: false, error: `HTTP ${res.status}` };
      const rel = await res.json();
      const tag = String(rel.tag_name || '').replace(/^v/i, '').trim();
      const cmp = (a, b) => {
        const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
        const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
        for (let i = 0; i < 3; i++) {
          if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
        }
        return 0;
      };
      const hasUpdate = Boolean(tag && cmp(tag, currentVersion) > 0);
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE || process.env.APPIMAGE);
      const preferred = pickPreferredReleaseAsset(assets, {
        platform: process.platform,
        arch: process.arch,
        isPortable
      });

      return {
        currentVersion,
        latestVersion: tag || currentVersion,
        hasUpdate,
        upToDate: !hasUpdate,
        releaseUrl: rel.html_url || 'https://github.com/Gbites/GLaunch/releases',
        isPortable,
        asset: preferred?.browser_download_url
          ? {
              name: preferred.name,
              url: preferred.browser_download_url,
              size: Number(preferred.size) || 0,
              isSetup: /setup\.exe$/i.test(preferred.name || '')
            }
          : null
      };
    } catch {
      return { currentVersion, hasUpdate: false, error: 'Offline' };
    }
  });

  ipcMain.handle('launcher:downloadAndInstallUpdate', async (_, { url = '', fileName = '' } = {}) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      throw new Error('Invalid update download URL.');
    }
    const allowedHosts = new Set(['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com']);
    if (parsedUrl.protocol !== 'https:' || !allowedHosts.has(parsedUrl.hostname)) {
      throw new Error('Untrusted update host.');
    }

    const defaultName =
      process.platform === 'win32'
        ? 'GLaunch-Setup.exe'
        : process.platform === 'darwin'
          ? 'GLaunch-macOS.dmg'
          : 'GLaunch-Linux.AppImage';
    const safeName = path.basename(fileName || defaultName).replace(/[^a-zA-Z0-9._-]/g, '_') || defaultName;
    if (!isAllowedUpdateFileName(safeName)) {
      const expected =
        process.platform === 'win32'
          ? '.exe'
          : process.platform === 'darwin'
            ? '.dmg or .zip'
            : '.AppImage, .deb, or .tar.gz';
      throw new Error(`Update package must be a ${expected} file for this OS.`);
    }

    const destPath = path.join(os.tmpdir(), safeName);
    const tmpPath = `${destPath}.${Date.now()}.part`;
    sendToUI('launcher:progress', { stage: 'update', message: `Connecting to GitHub Releases...`, percent: 2 });

    const res = await fetch(url, {
      headers: { 'User-Agent': `GLaunch/${getLauncherVersion()}` },
      redirect: 'follow'
    });
    if (!res.ok || !res.body) {
      sendToUI('launcher:progress', null);
      throw new Error(`Update download failed (HTTP ${res.status})`);
    }

    const totalBytes = Number(res.headers.get('content-length')) || 0;
    let downloaded = 0;
    let lastEmit = 0;
    const out = fs.createWriteStream(tmpPath, { highWaterMark: 64 * 1024 });
    const reader = res.body.getReader();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          downloaded += value.byteLength;
          if (!out.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength))) {
            await new Promise((r) => out.once('drain', r));
          }
          const now = Date.now();
          if (now - lastEmit >= 120) {
            lastEmit = now;
            const pct = totalBytes > 0 ? Math.min(99, Math.round((downloaded / totalBytes) * 100)) : 50;
            const mbDone = (downloaded / (1024 * 1024)).toFixed(1);
            const mbTotal = totalBytes > 0 ? ` / ${(totalBytes / (1024 * 1024)).toFixed(1)} MB` : ' MB';
            sendToUI('launcher:progress', {
              stage: 'update',
              message: `Downloading ${safeName} (${mbDone}${mbTotal})...`,
              percent: pct
            });
          }
        }
      }
      await new Promise((resolve, reject) => {
        out.on('error', reject);
        out.end(resolve);
      });
      if (downloaded < 1024 * 512) {
        throw new Error('Downloaded update file looks incomplete.');
      }
      if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
      fs.renameSync(tmpPath, destPath);
      sendToUI('launcher:progress', { stage: 'update', message: `Launching ${safeName}...`, percent: 100 });
    } catch (err) {
      try { out.destroy(); } catch {}
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      sendToUI('launcher:progress', null);
      throw err;
    }

    if (process.platform === 'win32') {
      if (/portable/i.test(safeName)) {
        shell.showItemInFolder(destPath);
        return { ok: true, launched: false, revealed: true, filePath: destPath };
      }

      const child = spawn(destPath, [], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      });
      child.unref();

      if (app.isPackaged) {
        setTimeout(() => app.quit(), 450);
      }
      return { ok: true, launched: true, filePath: destPath };
    }

    if (process.platform === 'darwin') {
      const openErr = await shell.openPath(destPath);
      if (openErr) shell.showItemInFolder(destPath);
      return { ok: true, launched: !openErr, revealed: Boolean(openErr), filePath: destPath };
    }

    // Linux (.AppImage / .deb / .tar.gz)
    if (safeName.toLowerCase().endsWith('.appimage')) {
      ensureExecutable(destPath);
    }
    shell.showItemInFolder(destPath);
    return { ok: true, launched: false, revealed: true, filePath: destPath };
  });

  ipcMain.handle('os:openExternal', async (_, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  });

  // Launch & Kill
  ipcMain.handle('launcher:launch', async (_, payload) => {
    if (activeChild) {
      throw new Error('A game instance is already running.');
    }

    const targetId = typeof payload === 'string' ? payload : payload?.versionId;
    const quickPlay = typeof payload === 'object' ? payload?.quickPlay || null : null;

    const config = configStore.get();
    const versions = listInstalledVersions(config.minecraftDir, config.lastPlayed || {});
    const resolved = resolveLaunchTarget(config, versions, targetId);

    activeVersionId = resolved.targetId;
    setStatus('preparing');
    sendToUI('launcher:progress', {
      stage: 'prepare',
      message: `Preparing ${resolved.instance?.name || resolved.version.name}...`,
      percent: 1
    });

    const runLogs = [];
    const startedAtMs = Date.now();

    try {
      const activeAcc =
        (config.accounts || []).find((a) => a.id === config.activeAccountId) ||
        config.accounts?.[0];

      let authSession = null;
      if (activeAcc?.type === 'msa') {
        sendToUI('launcher:progress', {
          stage: 'auth',
          message: `Verifying Microsoft session for ${activeAcc.name}...`,
          percent: 1
        });
        authSession = await getValidMsaSession(activeAcc.id);
      }

      const child = await getEngine().launchMinecraft({
        version: resolved.version,
        instanceConfig: resolved.instance,
        config: configStore.get(),
        authSession,
        quickPlay,
        onProgress: (prog) => sendToUI('launcher:progress', prog),
        onLog: (line) => {
          runLogs.push(line);
          if (runLogs.length > 200) runLogs.shift();
          sendToUI('launcher:log', line);
        },
        onExit: (code) => {
          activeChild = null;
          activeVersionId = null;
          const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
          const latestCfg = configStore.get();
          if (resolved.isInstance) {
            const nextInsts = (latestCfg.instances || []).map((i) =>
              i.id === resolved.targetId
                ? { ...i, playtimeSec: (Number(i.playtimeSec) || 0) + elapsedSec }
                : i
            );
            configStore.update({ instances: nextInsts });
          } else {
            const pt = { ...(latestCfg.playtimeSec || {}) };
            pt[resolved.targetId] = (Number(pt[resolved.targetId]) || 0) + elapsedSec;
            configStore.update({ playtimeSec: pt });
          }

          const crashReport = getCrash().analyzeCrash({
            exitCode: code,
            logs: runLogs,
            gameDir: resolved.gameDir,
            startedAtMs
          });
          runLogs.length = 0;
          const exitPayload = { status: 'idle', activeVersionId: null, exitCode: code, crashReport };
          launcherStatus = 'idle';

          if (isTrayModeHidden) {
            exitTrayMode(exitPayload);
          } else {
            sendToUI('launcher:status', exitPayload);
            sendToUI('launcher:log', `[GLaunch] Process exited with code ${code ?? 0}`);
            if (mainWindow && !mainWindow.isDestroyed()) {
              if (config.launchBehavior === 'hide') mainWindow.show();
              else if (config.launchBehavior === 'minimize' && mainWindow.isMinimized()) mainWindow.restore();
            }
          }
        }
      });

      activeChild = child;
      const nowIso = new Date().toISOString();
      if (resolved.isInstance) {
        const nextInstances = (configStore.get().instances || []).map((i) =>
          i.id === resolved.targetId ? { ...i, lastPlayed: nowIso } : i
        );
        configStore.update({ instances: nextInstances, selectedVersionId: resolved.targetId });
      } else {
        const lastPlayed = { ...(configStore.get().lastPlayed || {}), [resolved.targetId]: nowIso };
        configStore.update({ lastPlayed, selectedVersionId: resolved.targetId });
      }
      setStatus('running');
      trimLauncherMemory({ clearNetworkCache: true });

      const preLaunchState = await buildFullState(false);

      if (config.launchBehavior === 'tray') {
        enterTrayMode();
      } else if (mainWindow && !mainWindow.isDestroyed()) {
        if (config.launchBehavior === 'hide') mainWindow.hide();
        else if (config.launchBehavior === 'minimize') mainWindow.minimize();
      }

      return { ok: true, state: preLaunchState };
    } catch (err) {
      activeChild = null;
      activeVersionId = null;
      setStatus('idle', { error: err.message });
      sendToUI('launcher:log', `[ERROR] ${err.message}`);
      throw err;
    }
  });

  ipcMain.handle('launcher:kill', async () => {
    return killProcessTree(activeChild);
  });

  // Java & OS helpers
  ipcMain.handle('launcher:scanJava', async () => {
    const config = configStore.get();
    return scanJavaRuntimes(config.minecraftDir, config.customJavaPaths || []);
  });

  ipcMain.handle('launcher:pickJava', async () => {
    const isWin = process.platform === 'win32';
    const res = await dialog.showOpenDialog(mainWindow, {
      title: isWin ? 'Select Java Executable (java.exe)' : 'Select Java Executable (java)',
      ...(isWin ? { filters: [{ name: 'Java Executable', extensions: ['exe'] }] } : {}),
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const picked = res.filePaths[0];
    const info = await getJavaMgr().probeJavaExecutable(picked);
    if (!info) {
      throw new Error('The selected executable is not a valid Java runtime.');
    }
    const config = configStore.get();
    const next = Array.from(new Set([...(config.customJavaPaths || []), info.path]));
    configStore.update({ customJavaPaths: next });
    return buildFullState();
  });

  ipcMain.handle('launcher:installJavaRuntime', async (_, component) => {
    const config = configStore.get();
    await getJavaMgr().installMojangJavaRuntime(config.minecraftDir, component, (prog) => {
      sendToUI('launcher:progress', prog);
    });
    return buildFullState();
  });

  ipcMain.handle('launcher:pickDirectory', async (_, defaultPath) => {
    const res = await dialog.showOpenDialog(mainWindow, {
      defaultPath: defaultPath || undefined,
      properties: ['openDirectory']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('launcher:openFolder', async (_, targetPath) => {
    if (targetPath) {
      fs.mkdirSync(targetPath, { recursive: true });
      await shell.openPath(targetPath);
      return true;
    }
    return false;
  });

  ipcMain.handle('os:createShortcut', async (_, location) => {
    if (process.platform === 'win32') {
      const baseDir = location === 'startmenu'
        ? path.join(process.env.APPDATA || os.homedir(), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
        : path.join(os.homedir(), 'Desktop');
      const shortcutPath = path.join(baseDir, 'GLaunch.lnk');
      const packagedExe = path.resolve(__dirname, '..', 'release', 'GLaunch-win32-x64', 'GLaunch.exe');
      const targetExe = app.isPackaged
        ? process.execPath
        : fs.existsSync(packagedExe)
          ? packagedExe
          : path.resolve(__dirname, '..', 'GLaunch.bat');
      const iconFile = path.resolve(__dirname, 'icon.ico');
      const workDir = path.dirname(targetExe);

      const ps = `$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('${shortcutPath.replace(/'/g, "''")}'); $s.TargetPath = '${targetExe.replace(/'/g, "''")}'; $s.WorkingDirectory = '${workDir.replace(/'/g, "''")}'; $s.IconLocation = '${iconFile.replace(/'/g, "''")}'; $s.Description = 'GLaunch Minecraft Launcher'; $s.Save()`;
      await execFileAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], {
        windowsHide: true
      });
      return shortcutPath;
    }

    if (process.platform === 'linux') {
      const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
      const baseDir = location === 'startmenu'
        ? path.join(dataHome, 'applications')
        : path.join(os.homedir(), 'Desktop');
      fs.mkdirSync(baseDir, { recursive: true });

      const iconDir = path.join(dataHome, 'icons', 'hicolor', '256x256', 'apps');
      fs.mkdirSync(iconDir, { recursive: true });
      const iconSrc = path.join(__dirname, 'icon.png');
      const iconDest = path.join(iconDir, 'glaunch.png');
      if (fs.existsSync(iconSrc)) {
        fs.copyFileSync(iconSrc, iconDest);
      }

      const targetExec = process.env.APPIMAGE || process.execPath;
      const execLine = app.isPackaged
        ? `${escapeDesktopExecArg(targetExec)} %U`
        : `${escapeDesktopExecArg(process.execPath)} ${escapeDesktopExecArg(path.resolve(__dirname, '..'))} %U`;
      const desktopFile = path.join(baseDir, location === 'startmenu' ? 'glaunch.desktop' : 'GLaunch.desktop');
      const content = [
        '[Desktop Entry]',
        'Type=Application',
        'Name=GLaunch',
        'Comment=Lightweight Swiss Minimalist Minecraft Launcher',
        `Exec=${execLine}`,
        `Icon=${fs.existsSync(iconDest) ? iconDest : 'glaunch'}`,
        'Terminal=false',
        'Categories=Game;',
        'StartupWMClass=GLaunch'
      ].join('\n') + '\n';
      fs.writeFileSync(desktopFile, content, 'utf8');
      ensureExecutable(desktopFile);
      return desktopFile;
    }

    // macOS
    const appBundle = resolveMacAppBundlePath(process.execPath);
    if (!appBundle || !fs.existsSync(appBundle)) {
      throw new Error('Install the GLaunch.app bundle first (drag GLaunch to Applications).');
    }
    const baseDir = location === 'startmenu'
      ? path.join(os.homedir(), 'Applications')
      : path.join(os.homedir(), 'Desktop');
    fs.mkdirSync(baseDir, { recursive: true });
    const linkPath = path.join(baseDir, 'GLaunch.app');
    if (path.resolve(linkPath) === path.resolve(appBundle)) {
      return appBundle;
    }
    try {
      const st = fs.lstatSync(linkPath);
      if (st.isSymbolicLink()) fs.unlinkSync(linkPath);
    } catch {
      // Does not exist
    }
    if (!fs.existsSync(linkPath)) {
      fs.symlinkSync(appBundle, linkPath, 'dir');
    }
    return linkPath;
  });

  // Modrinth Content Hub (Mods, Shaders, Resource Packs, Modpacks & Batch Updates)
  ipcMain.handle('content:search', async (_, payload) => getModrinth().searchContent(payload));
  ipcMain.handle('content:getVersions', async (_, payload) =>
    getModrinth().getProjectVersions(payload.projectId, payload.gameVersion, payload.loader, payload.projectType)
  );
  ipcMain.handle('content:install', async (_, payload) =>
    getModrinth().installContent({
      ...payload,
      onProgress: (prog) => sendToUI('launcher:progress', prog)
    })
  );
  ipcMain.handle('content:list', async (_, payload) =>
    getModrinth().listInstalledContent(payload.targetDir, payload.projectType)
  );
  ipcMain.handle('content:toggle', async (_, payload) =>
    getModrinth().toggleContent(payload.targetDir, payload.fileName, payload.projectType)
  );
  ipcMain.handle('content:delete', async (_, payload) =>
    getModrinth().deleteContent(payload.targetDir, payload.fileName, payload.projectType)
  );
  ipcMain.handle('content:addLocal', async (_, { targetDir, projectType = 'mod' }) => {
    const filterMap = {
      mod: { name: 'Mod JAR Files', extensions: ['jar'] },
      shader: { name: 'Shader Packs (.zip)', extensions: ['zip'] },
      resourcepack: { name: 'Resource Packs (.zip)', extensions: ['zip'] }
    };
    const filter = filterMap[projectType] || filterMap.mod;
    const pick = await dialog.showOpenDialog(mainWindow, {
      title: `Add Local ${filter.name}`,
      filters: [filter],
      properties: ['openFile', 'multiSelections']
    });
    if (pick.canceled || pick.filePaths.length === 0) return { canceled: true };
    const result = getModrinth().addLocalContent(targetDir, pick.filePaths, projectType);
    return { canceled: false, ...result };
  });
  ipcMain.handle('content:checkUpdates', async (_, payload) =>
    getModrinth().checkContentUpdates(payload)
  );
  ipcMain.handle('content:applyUpdates', async (_, payload) =>
    getModrinth().applyContentUpdates({
      ...payload,
      onProgress: (prog) => sendToUI('launcher:progress', prog)
    })
  );
  ipcMain.handle('content:installModpack', async (_, payload) => {
    const config = configStore.get();
    const inst = await getModrinth().installModpack({
      ...payload,
      minecraftDir: config.minecraftDir,
      onProgress: (prog) => sendToUI('launcher:progress', prog)
    });
    const nextInstances = [inst, ...(config.instances || [])];
    configStore.update({ instances: nextInstances, selectedVersionId: inst.id });
    return { instance: inst, state: await buildFullState() };
  });

  // Accounts & Microsoft Auth
  ipcMain.handle('auth:loginMicrosoft', async () => {
    const account = await getAuth().signInWithMicrosoft(mainWindow);
    const config = configStore.get();
    const existing = config.accounts || [];
    const filtered = existing.filter((a) => a.id !== account.id);
    configStore.update({
      accounts: [account, ...filtered],
      activeAccountId: account.id
    });
    return buildFullState(false);
  });

  ipcMain.handle('auth:addOffline', async (_, username) => {
    const acc = makeOfflineAccount(username);
    const config = configStore.get();
    const existing = config.accounts || [];
    const accounts = existing.some((a) => a.id === acc.id) ? existing : [...existing, acc];
    configStore.update({ accounts, activeAccountId: acc.id });
    return buildFullState(false);
  });

  ipcMain.handle('auth:switchAccount', async (_, accountId) => {
    const config = configStore.get();
    if ((config.accounts || []).some((a) => a.id === accountId)) {
      configStore.update({ activeAccountId: accountId });
    }
    return buildFullState(false);
  });

  ipcMain.handle('auth:removeAccount', async (_, accountId) => {
    const config = configStore.get();
    const remaining = (config.accounts || []).filter((a) => a.id !== accountId);
    const accounts = remaining.length > 0 ? remaining : [makeOfflineAccount('Player')];
    const activeAccountId =
      config.activeAccountId === accountId ? accounts[0].id : config.activeAccountId;
    configStore.update({ accounts, activeAccountId });
    return buildFullState(false);
  });

  // Skins & Capes
  ipcMain.handle('skin:getProfile', async (_, accountId) => {
    const session = await getValidMsaSession(accountId);
    const profile = await getSkin().getMinecraftProfile(session.mcAccessToken);
    const activeSkin = (profile.skins || []).find((s) => s.state === 'ACTIVE') || profile.skins?.[0];
    if (activeSkin?.url) {
      const config = configStore.get();
      configStore.update({
        accounts: (config.accounts || []).map((a) =>
          a.id === accountId ? { ...a, skinUrl: activeSkin.url } : a
        )
      });
    }
    return { profile, state: await buildFullState(false) };
  });

  ipcMain.handle('skin:upload', async (_, { accountId, variant }) => {
    const pick = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Minecraft Skin PNG (64×64)',
      filters: [{ name: 'PNG Skin Texture', extensions: ['png'] }],
      properties: ['openFile']
    });
    if (pick.canceled || pick.filePaths.length === 0) return null;

    const session = await getValidMsaSession(accountId);
    const profile = await getSkin().uploadSkin(session.mcAccessToken, pick.filePaths[0], variant);
    const activeSkin = (profile.skins || []).find((s) => s.state === 'ACTIVE') || profile.skins?.[0];

    const config = configStore.get();
    configStore.update({
      accounts: (config.accounts || []).map((a) =>
        a.id === accountId ? { ...a, skinUrl: activeSkin?.url || a.skinUrl } : a
      )
    });
    return { profile, state: await buildFullState(false) };
  });

  ipcMain.handle('skin:setCape', async (_, { accountId, capeId }) => {
    const session = await getValidMsaSession(accountId);
    const profile = await getSkin().setActiveCape(session.mcAccessToken, capeId);
    return { profile, state: await buildFullState(false) };
  });

  ipcMain.handle('skin:fetchTexture', async (_, url) =>
    getSkin().fetchTextureDataUrl(url)
  );

  ipcMain.handle('skin:saveToLocker', async (_, { name = '', variant = 'classic' } = {}) => {
    const pick = await dialog.showOpenDialog(mainWindow, {
      title: 'Save Skin PNG to Locker (64×64 or 64×32)',
      filters: [{ name: 'PNG Skin Texture', extensions: ['png'] }],
      properties: ['openFile']
    });
    if (pick.canceled || pick.filePaths.length === 0) return null;
    const filePath = pick.filePaths[0];
    const buf = fs.readFileSync(filePath);
    const dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
    const skinEntry = {
      id: `skin-${Date.now().toString(36)}`,
      name: (name || path.basename(filePath, '.png')).trim(),
      variant: variant === 'slim' ? 'slim' : 'classic',
      dataUrl,
      createdAt: new Date().toISOString()
    };
    const config = configStore.get();
    configStore.update({ savedSkins: [skinEntry, ...(config.savedSkins || [])].slice(0, 24) });
    return buildFullState(false);
  });

  ipcMain.handle('skin:uploadSaved', async (_, { accountId, skinId }) => {
    const config = configStore.get();
    const saved = (config.savedSkins || []).find((s) => s.id === skinId);
    if (!saved?.dataUrl) throw new Error('Saved skin not found.');
    const base64 = saved.dataUrl.split(',')[1] || '';
    const buf = Buffer.from(base64, 'base64');
    const session = await getValidMsaSession(accountId);
    const profile = await getSkin().uploadSkinBuffer(
      session.mcAccessToken,
      buf,
      `${saved.name || 'skin'}.png`,
      saved.variant
    );
    const activeSkin = (profile.skins || []).find((s) => s.state === 'ACTIVE') || profile.skins?.[0];
    configStore.update({
      accounts: (configStore.get().accounts || []).map((a) =>
        a.id === accountId ? { ...a, skinUrl: activeSkin?.url || a.skinUrl } : a
      )
    });
    return { profile, state: await buildFullState(false) };
  });

  ipcMain.handle('skin:deleteSaved', async (_, skinId) => {
    const config = configStore.get();
    configStore.update({
      savedSkins: (config.savedSkins || []).filter((s) => s.id !== skinId)
    });
    return buildFullState(false);
  });
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    if (isTrayModeHidden) exitTrayMode();
    else createWindow();
  }
});

app.on('window-all-closed', () => {
  if (isTrayModeHidden) return;
  if (process.platform !== 'darwin') app.quit();
});
