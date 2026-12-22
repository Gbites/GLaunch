const path = require('node:path');
const { contextBridge, ipcRenderer, webFrame } = require('electron');

ipcRenderer.on('launcher:trim-memory', () => {
  webFrame.clearCache();
});

contextBridge.exposeInMainWorld('glaunch', {
  // Platform metadata
  platform: process.platform,
  arch: process.arch,
  pathSep: path.sep,

  // Window controls
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),

  // State & config
  getState: () => ipcRenderer.invoke('launcher:getState'),
  updateConfig: (patch) => ipcRenderer.invoke('launcher:updateConfig', patch),

  // Versions & installs
  fetchRemoteVersions: () => ipcRenderer.invoke('launcher:fetchRemoteVersions'),
  installVersion: (payload) => ipcRenderer.invoke('launcher:installVersion', payload),
  deleteVersion: (versionId) => ipcRenderer.invoke('launcher:deleteVersion', versionId),

  // Named Instances & Bundles
  createInstance: (payload) => ipcRenderer.invoke('instances:create', payload),
  updateInstance: (payload) => ipcRenderer.invoke('instances:update', payload),
  deleteInstance: (payload) => ipcRenderer.invoke('instances:delete', payload),
  pickInstanceIcon: () => ipcRenderer.invoke('instances:pickIcon'),
  exportInstance: (targetId) => ipcRenderer.invoke('instances:export', targetId),
  importMrpack: () => ipcRenderer.invoke('instances:importMrpack'),

  // Quick-Play, Backups & Screenshots
  listQuickPlay: (gameDir) => ipcRenderer.invoke('quickPlay:list', gameDir),
  backupWorld: (payload) => ipcRenderer.invoke('instance:backupWorld', payload),
  listScreenshots: (gameDir) => ipcRenderer.invoke('instance:listScreenshots', gameDir),
  readScreenshot: (filePath) => ipcRenderer.invoke('instance:readScreenshot', filePath),
  deleteScreenshot: (payload) => ipcRenderer.invoke('instance:deleteScreenshot', payload),

  // App Updates & External Links
  checkAppUpdate: () => ipcRenderer.invoke('launcher:checkAppUpdate'),
  installAppUpdate: (payload) => ipcRenderer.invoke('launcher:downloadAndInstallUpdate', payload),
  pickBackgroundImage: () => ipcRenderer.invoke('launcher:pickBackgroundImage'),
  openExternal: (url) => ipcRenderer.invoke('os:openExternal', url),
  setZoomFactor: (factor) => webFrame.setZoomFactor(Math.max(0.8, Math.min(1.25, Number(factor) || 1))),

  // Modrinth Content Hub (Mods, Shaders, Resource Packs, Modpacks)
  searchContent: (payload) => ipcRenderer.invoke('content:search', payload),
  getContentVersions: (payload) => ipcRenderer.invoke('content:getVersions', payload),
  installContent: (payload) => ipcRenderer.invoke('content:install', payload),
  listInstalledContent: (payload) => ipcRenderer.invoke('content:list', payload),
  toggleContent: (payload) => ipcRenderer.invoke('content:toggle', payload),
  deleteContent: (payload) => ipcRenderer.invoke('content:delete', payload),
  addLocalContent: (payload) => ipcRenderer.invoke('content:addLocal', payload),
  checkContentUpdates: (payload) => ipcRenderer.invoke('content:checkUpdates', payload),
  applyContentUpdates: (payload) => ipcRenderer.invoke('content:applyUpdates', payload),
  installModpack: (payload) => ipcRenderer.invoke('content:installModpack', payload),

  // Launch lifecycle
  launch: (payload) => ipcRenderer.invoke('launcher:launch', payload),
  kill: () => ipcRenderer.invoke('launcher:kill'),

  // Accounts, Microsoft Auth & Skins
  loginMicrosoft: () => ipcRenderer.invoke('auth:loginMicrosoft'),
  addOfflineAccount: (username) => ipcRenderer.invoke('auth:addOffline', username),
  switchAccount: (accountId) => ipcRenderer.invoke('auth:switchAccount', accountId),
  removeAccount: (accountId) => ipcRenderer.invoke('auth:removeAccount', accountId),
  getSkinProfile: (accountId) => ipcRenderer.invoke('skin:getProfile', accountId),
  uploadSkin: (payload) => ipcRenderer.invoke('skin:upload', payload),
  setCape: (payload) => ipcRenderer.invoke('skin:setCape', payload),
  fetchTexture: (url) => ipcRenderer.invoke('skin:fetchTexture', url),
  saveSkinToLocker: (payload) => ipcRenderer.invoke('skin:saveToLocker', payload),
  uploadSavedSkin: (payload) => ipcRenderer.invoke('skin:uploadSaved', payload),
  deleteSavedSkin: (skinId) => ipcRenderer.invoke('skin:deleteSaved', skinId),

  // Java & OS helpers
  scanJava: () => ipcRenderer.invoke('launcher:scanJava'),
  pickJava: () => ipcRenderer.invoke('launcher:pickJava'),
  installJavaRuntime: (component) => ipcRenderer.invoke('launcher:installJavaRuntime', component),
  pickDirectory: (defaultPath) => ipcRenderer.invoke('launcher:pickDirectory', defaultPath),
  openFolder: (targetPath) => ipcRenderer.invoke('launcher:openFolder', targetPath),
  createShortcut: (location) => ipcRenderer.invoke('os:createShortcut', location),

  // Events
  onProgress: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('launcher:progress', handler);
    return () => ipcRenderer.removeListener('launcher:progress', handler);
  },
  onLog: (cb) => {
    const handler = (_, line) => cb(line);
    ipcRenderer.on('launcher:log', handler);
    return () => ipcRenderer.removeListener('launcher:log', handler);
  },
  onStatus: (cb) => {
    const handler = (_, status) => cb(status);
    ipcRenderer.on('launcher:status', handler);
    return () => ipcRenderer.removeListener('launcher:status', handler);
  },
  onWindowState: (cb) => {
    const handler = (_, isMax) => cb(isMax);
    ipcRenderer.on('window:maximized-changed', handler);
    return () => ipcRenderer.removeListener('window:maximized-changed', handler);
  },
  onTrimMemory: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('launcher:trim-memory', handler);
    return () => ipcRenderer.removeListener('launcher:trim-memory', handler);
  },
  clearRendererCache: () => webFrame.clearCache()
});
