const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { app, BrowserWindow, ipcMain, dialog, shell, session, nativeImage } = require('electron');
const { ConfigStore, makeOfflineAccount } = require('./services/configStore.cjs');
const {
  scanJavaRuntimes,
  installMojangJavaRuntime,
  probeJavaExecutable
} = require('./services/javaManager.cjs');
const {
  listInstalledVersions,
  fetchRemoteVersions,
  installRemoteVersion,
  launchMinecraft
} = require('./services/minecraftEngine.cjs');
const modrinthService = require('./services/modrinthService.cjs');
const {
  signInWithMicrosoft,
  ensureFreshMinecraftSession,
  sanitizeAccountForUI
} = require('./services/microsoftAuth.cjs');
const { listQuickPlayTargets } = require('./services/nbtReader.cjs');
const { analyzeCrash } = require('./services/crashAnalyzer.cjs');
const skinService = require('./services/skinService.cjs');

const execFileAsync = promisify(execFile);

let mainWindow = null;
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

// Low-memory Chromium & V8 tuning for lightweight desktop footprint
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('enable-low-end-device-mode');
app.commandLine.appendSwitch(
  'disable-features',
  'SpellCheck,BackForwardCache,Translate,MediaRouter,CalculateNativeWinOcclusion,OptimizationHints,InterestFeedContentSuggestions,HeavyAdIntervention'
);
app.commandLine.appendSwitch('js-flags', '--optimize-for-size --max-old-space-size=96');
app.commandLine.appendSwitch('disk-cache-size', '8388608');
app.commandLine.appendSwitch('media-cache-size', '1');
app.commandLine.appendSwitch('renderer-process-limit', '1');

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
    cachedVersions = listInstalledVersions(config.minecraftDir, config.lastPlayed || {});
  } else {
    // Refresh only lastPlayed timestamps without re-parsing all version JSONs
    const lp = config.lastPlayed || {};
    cachedVersions = cachedVersions.map((v) => ({ ...v, lastPlayed: lp[v.id] || null }));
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
    status: launcherStatus,
    activeVersionId
  };
}

function createWindow() {
  const iconPath = path.join(__dirname, 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1020,
    height: 660,
    minWidth: 860,
    minHeight: 560,
    frame: false,
    backgroundColor: '#09090B',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      enableWebSQL: false
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('minimize', () => trimLauncherMemory({ clearNetworkCache: true }));
  mainWindow.on('hide', () => trimLauncherMemory({ clearNetworkCache: true }));
  mainWindow.on('maximize', () => sendToUI('window:maximized-changed', true));
  mainWindow.on('unmaximize', () => sendToUI('window:maximized-changed', false));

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
  const session = await ensureFreshMinecraftSession(acc);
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
  ipcMain.handle('launcher:fetchRemoteVersions', async () => fetchRemoteVersions());

  ipcMain.handle('launcher:installVersion', async (_, payload) => {
    const config = configStore.get();
    const installedId = await installRemoteVersion({
      minecraftDir: config.minecraftDir,
      versionId: payload.versionId,
      versionUrl: payload.versionUrl,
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
  ipcMain.handle('instances:create', async (_, { name, versionId, copyFromGameDir = '', iconUrl = '' }) => {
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

    const newInst = {
      id,
      name: cleanName,
      versionId,
      gameDir,
      iconUrl: iconUrl || 'block:grass',
      ramMb: null,
      javaPath: '',
      jvmArgs: '',
      createdAt: new Date().toISOString()
    };

    const nextInstances = [newInst, ...(config.instances || [])];
    configStore.update({ instances: nextInstances, selectedVersionId: id });
    return buildFullState(false);
  });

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

    return modrinthService.exportInstanceMrpack({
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
    const inst = await modrinthService.installModpack({
      mrpackPath: pick.filePaths[0],
      minecraftDir: config.minecraftDir,
      onProgress: (prog) => sendToUI('launcher:progress', prog)
    });

    const nextInstances = [inst, ...(config.instances || [])];
    configStore.update({ instances: nextInstances, selectedVersionId: inst.id });
    return { instance: inst, state: await buildFullState() };
  });

  // Quick-Play Worlds & Servers
  ipcMain.handle('quickPlay:list', async (_, gameDir) => listQuickPlayTargets(gameDir));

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

      const child = await launchMinecraft({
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
          const crashReport = analyzeCrash({
            exitCode: code,
            logs: runLogs,
            gameDir: resolved.gameDir,
            startedAtMs
          });
          runLogs.length = 0;
          setStatus('idle', { exitCode: code, crashReport });
          sendToUI('launcher:log', `[GLaunch] Process exited with code ${code ?? 0}`);
          if (mainWindow && !mainWindow.isDestroyed()) {
            if (config.launchBehavior === 'hide') mainWindow.show();
            else if (config.launchBehavior === 'minimize' && mainWindow.isMinimized()) mainWindow.restore();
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

      if (mainWindow && !mainWindow.isDestroyed()) {
        if (config.launchBehavior === 'hide') mainWindow.hide();
        else if (config.launchBehavior === 'minimize') mainWindow.minimize();
      }

      return { ok: true, state: await buildFullState(false) };
    } catch (err) {
      activeChild = null;
      activeVersionId = null;
      setStatus('idle', { error: err.message });
      sendToUI('launcher:log', `[ERROR] ${err.message}`);
      throw err;
    }
  });

  ipcMain.handle('launcher:kill', async () => {
    if (!activeChild?.pid) return false;
    spawn('taskkill', ['/pid', String(activeChild.pid), '/T', '/F'], {
      windowsHide: true
    });
    return true;
  });

  // Java & OS helpers
  ipcMain.handle('launcher:scanJava', async () => {
    const config = configStore.get();
    return scanJavaRuntimes(config.minecraftDir, config.customJavaPaths || []);
  });

  ipcMain.handle('launcher:pickJava', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Java Executable (java.exe)',
      filters: [{ name: 'Java Executable', extensions: ['exe'] }],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const picked = res.filePaths[0];
    const info = await probeJavaExecutable(picked);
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
    await installMojangJavaRuntime(config.minecraftDir, component, (prog) => {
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
  });

  // Modrinth Content Hub (Mods, Shaders, Resource Packs, Modpacks & Batch Updates)
  ipcMain.handle('content:search', async (_, payload) => modrinthService.searchContent(payload));
  ipcMain.handle('content:getVersions', async (_, payload) =>
    modrinthService.getProjectVersions(payload.projectId, payload.gameVersion, payload.loader, payload.projectType)
  );
  ipcMain.handle('content:install', async (_, payload) =>
    modrinthService.installContent({
      ...payload,
      onProgress: (prog) => sendToUI('launcher:progress', prog)
    })
  );
  ipcMain.handle('content:list', async (_, payload) =>
    modrinthService.listInstalledContent(payload.targetDir, payload.projectType)
  );
  ipcMain.handle('content:toggle', async (_, payload) =>
    modrinthService.toggleContent(payload.targetDir, payload.fileName, payload.projectType)
  );
  ipcMain.handle('content:delete', async (_, payload) =>
    modrinthService.deleteContent(payload.targetDir, payload.fileName, payload.projectType)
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
    const result = modrinthService.addLocalContent(targetDir, pick.filePaths, projectType);
    return { canceled: false, ...result };
  });
  ipcMain.handle('content:checkUpdates', async (_, payload) =>
    modrinthService.checkContentUpdates(payload)
  );
  ipcMain.handle('content:applyUpdates', async (_, payload) =>
    modrinthService.applyContentUpdates({
      ...payload,
      onProgress: (prog) => sendToUI('launcher:progress', prog)
    })
  );
  ipcMain.handle('content:installModpack', async (_, payload) => {
    const config = configStore.get();
    const inst = await modrinthService.installModpack({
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
    const account = await signInWithMicrosoft(mainWindow);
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
    const profile = await skinService.getMinecraftProfile(session.mcAccessToken);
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
    const profile = await skinService.uploadSkin(session.mcAccessToken, pick.filePaths[0], variant);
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
    const profile = await skinService.setActiveCape(session.mcAccessToken, capeId);
    return { profile, state: await buildFullState(false) };
  });

  ipcMain.handle('skin:fetchTexture', async (_, url) =>
    skinService.fetchTextureDataUrl(url)
  );
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
