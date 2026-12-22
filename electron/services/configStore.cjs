const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { getDefaultMinecraftDir } = require('./platform.cjs');

function makeOfflineAccount(username) {
  const clean = (username || 'Player').trim() || 'Player';
  return {
    id: `offline:${clean.toLowerCase()}`,
    type: 'offline',
    name: clean
  };
}

function normalizeAccounts(rawAccounts, fallbackUsername = 'Player') {
  const list = Array.isArray(rawAccounts) ? rawAccounts : [];
  const normalized = [];
  const seenIds = new Set();

  for (const item of list) {
    let acc = null;
    if (typeof item === 'string') {
      acc = makeOfflineAccount(item);
    } else if (item && typeof item === 'object' && item.name) {
      acc = {
        ...item,
        id: item.id || (item.type === 'msa' ? `msa:${item.uuid || item.name}` : `offline:${item.name.toLowerCase()}`),
        type: item.type === 'msa' ? 'msa' : 'offline'
      };
    }
    if (acc && !seenIds.has(acc.id)) {
      seenIds.add(acc.id);
      normalized.push(acc);
    }
  }

  if (normalized.length === 0) {
    normalized.push(makeOfflineAccount(fallbackUsername));
  }
  return normalized;
}

function normalizeInstances(rawInstances) {
  if (!Array.isArray(rawInstances)) return [];
  const out = [];
  const seen = new Set();
  for (const inst of rawInstances) {
    if (!inst?.id || !inst?.versionId || seen.has(inst.id)) continue;
    seen.add(inst.id);
    out.push({
      id: inst.id,
      name: inst.name || inst.versionId,
      versionId: inst.versionId,
      gameDir: inst.gameDir || '',
      ramMb: inst.ramMb || null,
      javaPath: inst.javaPath || '',
      jvmArgs: inst.jvmArgs || '',
      iconUrl: inst.iconUrl || '',
      playtimeSec: Math.max(0, Number(inst.playtimeSec) || 0),
      lastPlayed: inst.lastPlayed || null,
      createdAt: inst.createdAt || new Date().toISOString()
    });
  }
  return out;
}

function normalizeSavedSkins(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s) => s?.id && s?.dataUrl)
    .map((s) => ({
      id: s.id,
      name: s.name || 'Custom Skin',
      variant: s.variant === 'slim' ? 'slim' : 'classic',
      dataUrl: s.dataUrl,
      createdAt: s.createdAt || ''
    }));
}

function getDefaultConfig() {
  const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  const defaultRamMb = Math.min(4096, Math.max(2048, Math.floor(totalRamMb / 4 / 512) * 512));
  const minecraftDir = getDefaultMinecraftDir();
  const defaultAcc = makeOfflineAccount('Player');

  return {
    minecraftDir,
    selectedVersionId: '',
    activeAccountId: defaultAcc.id,
    accounts: [defaultAcc],
    instances: [],
    savedSkins: [],
    ramMb: defaultRamMb,
    jvmPreset: 'g1gc',
    customJvmArgs: '',
    useCustomResolution: false,
    customWidth: 1280,
    customHeight: 720,
    launchBehavior: 'minimize',
    pinnedVersions: [],
    profileOverrides: {},
    customJavaPaths: [],
    lastPlayed: {},
    playtimeSec: {}
  };
}

class ConfigStore {
  constructor(userDataDir) {
    this.filePath = path.join(userDataDir, 'glaunch-config.json');
    this.data = this._load();
  }

  _load() {
    const defaults = getDefaultConfig();
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        const merged = { ...defaults, ...parsed };
        delete merged.gclientDir;
        if (merged.selectedVersionId === 'gclient-1.8.9') {
          merged.selectedVersionId = '';
        }
        if (Array.isArray(merged.pinnedVersions)) {
          merged.pinnedVersions = merged.pinnedVersions.filter((id) => id !== 'gclient-1.8.9');
        }

        const fallbackUser = merged.activeUsername || 'Player';
        merged.accounts = normalizeAccounts(merged.accounts, fallbackUser);
        merged.instances = normalizeInstances(merged.instances);
        merged.savedSkins = normalizeSavedSkins(merged.savedSkins);
        merged.playtimeSec = merged.playtimeSec && typeof merged.playtimeSec === 'object' ? merged.playtimeSec : {};

        if (!merged.activeAccountId || !merged.accounts.some((a) => a.id === merged.activeAccountId)) {
          const matchByName = merged.accounts.find((a) => a.name === merged.activeUsername);
          merged.activeAccountId = (matchByName || merged.accounts[0]).id;
        }
        delete merged.activeUsername;
        return merged;
      }
    } catch {
      // Fall back to defaults on corrupt config
    }
    return defaults;
  }

  save() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf8');
  }

  get() {
    return this.data;
  }

  update(patch) {
    this.data = { ...this.data, ...patch };
    this.save();
    return this.data;
  }
}

module.exports = { ConfigStore, getDefaultConfig, makeOfflineAccount };
