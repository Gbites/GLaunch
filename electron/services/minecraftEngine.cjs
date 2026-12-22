const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { Readable } = require('node:stream');
const APP_VERSION = require('../../package.json').version || '1.1.0';
let AdmZipClass = null;
const getAdmZip = () => (AdmZipClass ||= require('adm-zip'));

const execFileAsync = promisify(execFile);
const {
  scanJavaRuntimes,
  selectJavaForRequirement,
  installMojangJavaRuntime,
  COMPONENT_FOR_MAJOR
} = require('./javaManager.cjs');
const { getMojangOsName } = require('./platform.cjs');

const VERSION_MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FABRIC_GAME_VERSIONS_URL = 'https://meta.fabricmc.net/v2/versions/game';
const FABRIC_LOADER_VERSIONS_URL = 'https://meta.fabricmc.net/v2/versions/loader';
const QUILT_GAME_VERSIONS_URL = 'https://meta.quiltmc.org/v3/versions/game';
const QUILT_LOADER_VERSIONS_URL = 'https://meta.quiltmc.org/v3/versions/loader';
const FORGE_PROMOS_URL = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const NEOFORGE_MAVEN_META_URL = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';

function offlineUuid(username) {
  const md5 = crypto.createHash('md5').update(`OfflinePlayer:${username}`, 'utf8').digest();
  md5[6] = (md5[6] & 0x0f) | 0x30;
  md5[8] = (md5[8] & 0x3f) | 0x80;
  const hex = md5.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function mavenToPath(coords) {
  const [mainPart, extPart] = coords.split('@');
  const ext = extPart || 'jar';
  const parts = mainPart.split(':');
  const [group, artifact, version, classifier] = parts;
  const groupPath = group.replace(/\./g, '/');
  const fileName = classifier
    ? `${artifact}-${version}-${classifier}.${ext}`
    : `${artifact}-${version}.${ext}`;
  return `${groupPath}/${artifact}/${version}/${fileName}`;
}

function getNativeClassifierTemplate(lib, osName = getMojangOsName()) {
  if (!lib?.natives) return null;
  if (osName === 'osx') return lib.natives.osx || lib.natives.macos || null;
  return lib.natives[osName] || null;
}

function resolveNativeClassifierInfo(lib, template) {
  const classifiers = lib?.downloads?.classifiers;
  if (!classifiers || !template) return null;
  const archBits = process.arch === 'x64' || process.arch === 'arm64' ? '64' : '32';
  const base = template.replace('${arch}', archBits);
  const candidates = process.arch === 'arm64'
    ? [`${base}-arm64`, `${base}-aarch64`, base]
    : [base];
  for (const key of candidates) {
    if (classifiers[key]?.path) return { classifier: key, info: classifiers[key] };
  }
  return null;
}

function libraryKey(lib) {
  if (!lib?.name) return JSON.stringify(lib);
  const [mainPart] = lib.name.split('@');
  const [group, artifact, , classifier] = mainPart.split(':');
  const isNative = Boolean(getNativeClassifierTemplate(lib));
  return `${group}:${artifact}:${classifier || ''}:${isNative ? 'native' : 'lib'}`;
}

function rulesMatch(rules, features = {}) {
  if (!Array.isArray(rules) || rules.length === 0) return true;
  const osName = getMojangOsName();
  let allowed = false;
  for (const rule of rules) {
    let matches = true;
    if (rule.os) {
      if (rule.os.name && rule.os.name !== osName) matches = false;
      if (rule.os.arch) {
        const ruleArch = String(rule.os.arch).toLowerCase();
        if (ruleArch === 'x86' && process.arch !== 'ia32') matches = false;
        if ((ruleArch === 'x64' || ruleArch === 'amd64') && process.arch !== 'x64') matches = false;
        if ((ruleArch === 'arm64' || ruleArch === 'aarch64') && process.arch !== 'arm64') matches = false;
      }
      if (rule.os.version) {
        try {
          if (!new RegExp(rule.os.version).test(os.release())) matches = false;
        } catch {
          // Ignore malformed regex
        }
      }
    }
    if (matches && rule.features) {
      for (const [k, v] of Object.entries(rule.features)) {
        if (Boolean(features[k]) !== Boolean(v)) {
          matches = false;
          break;
        }
      }
    }
    if (matches) {
      allowed = rule.action === 'allow';
    }
  }
  return allowed;
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const current = idx++;
      await worker(items[current], current);
    }
  }
  const count = Math.min(concurrency, Math.max(1, items.length));
  await Promise.all(Array.from({ length: count }, () => next()));
}

async function downloadFile(url, destPath, expectedSha1 = '', retries = 3) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  for (let attempt = 1; attempt <= retries; attempt++) {
    const tmpPath = `${destPath}.${process.pid}.${attempt}.tmp`;
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      const hasher = expectedSha1 ? crypto.createHash('sha1') : null;
      if (res.body) {
        await new Promise((resolve, reject) => {
          const readable = Readable.fromWeb(res.body);
          const out = fs.createWriteStream(tmpPath, { highWaterMark: 64 * 1024 });
          readable.on('data', (chunk) => {
            if (hasher) hasher.update(chunk);
          });
          readable.on('error', reject);
          out.on('error', reject);
          out.on('finish', resolve);
          readable.pipe(out);
        });
      } else {
        const buf = Buffer.from(await res.arrayBuffer());
        if (hasher) hasher.update(buf);
        fs.writeFileSync(tmpPath, buf);
      }

      if (hasher) {
        const actual = hasher.digest('hex');
        if (actual.toLowerCase() !== expectedSha1.toLowerCase()) {
          throw new Error(`SHA1 mismatch for ${path.basename(destPath)}`);
        }
      }
      fs.renameSync(tmpPath, destPath);
      return;
    } catch (err) {
      try { fs.unlinkSync(tmpPath); } catch {}
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, attempt * 350));
    }
  }
}

function classifyVersion(id, json, rootParentId) {
  const lowerId = id.toLowerCase();
  const main = (json.mainClass || '').toLowerCase();
  if (lowerId.includes('quilt') || main.includes('quiltmc')) {
    return { kind: 'quilt', loader: 'Quilt', mcVersion: rootParentId || id };
  }
  if (lowerId.includes('fabric') || main.includes('fabricmc')) {
    return { kind: 'fabric', loader: 'Fabric', mcVersion: rootParentId || id };
  }
  if (lowerId.includes('optifine') || main.includes('optifine')) {
    return { kind: 'optifine', loader: 'OptiFine', mcVersion: rootParentId || id };
  }
  if (lowerId.includes('neoforge')) {
    return { kind: 'forge', loader: 'NeoForge', mcVersion: rootParentId || id };
  }
  if (lowerId.includes('forge') || main.includes('fml') || main.includes('cpw.mods')) {
    return { kind: 'forge', loader: 'Forge', mcVersion: rootParentId || id };
  }
  if (json.type === 'snapshot') {
    return { kind: 'snapshot', loader: 'Snapshot', mcVersion: rootParentId || id };
  }
  return { kind: 'release', loader: 'Vanilla', mcVersion: rootParentId || id };
}

function readVersionJson(minecraftDir, versionId) {
  const jsonPath = path.join(minecraftDir, 'versions', versionId, `${versionId}.json`);
  if (!fs.existsSync(jsonPath)) return null;
  return JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
}

function resolveVersionChain(minecraftDir, versionId) {
  const visited = new Set();
  const chain = [];
  let currentId = versionId;

  while (currentId) {
    if (visited.has(currentId)) {
      throw new Error(`Circular inheritsFrom detected at ${currentId}`);
    }
    visited.add(currentId);
    const json = readVersionJson(minecraftDir, currentId);
    if (!json) {
      throw new Error(`Missing version JSON for "${currentId}" in ${path.join(minecraftDir, 'versions')}`);
    }
    chain.unshift(json);
    currentId = json.inheritsFrom || null;
  }

  const merged = {
    id: versionId,
    type: chain[chain.length - 1].type || 'release',
    mainClass: '',
    minecraftArguments: null,
    arguments: { jvm: [], game: [] },
    assetIndex: null,
    assets: null,
    javaVersion: null,
    downloads: null,
    jarId: null,
    libraries: []
  };

  for (const node of chain) {
    if (node.mainClass) merged.mainClass = node.mainClass;
    if (node.assetIndex) merged.assetIndex = node.assetIndex;
    if (node.assets) merged.assets = node.assets;
    if (node.javaVersion) merged.javaVersion = node.javaVersion;
    if (node.downloads?.client) merged.downloads = node.downloads;
    if (node.minecraftArguments) merged.minecraftArguments = node.minecraftArguments;
    if (node.arguments?.jvm) merged.arguments.jvm.push(...node.arguments.jvm);
    if (node.arguments?.game) merged.arguments.game.push(...node.arguments.game);
  }

  const seenLibs = new Set();
  for (let i = chain.length - 1; i >= 0; i--) {
    const libs = chain[i].libraries || [];
    for (const lib of libs) {
      const key = libraryKey(lib);
      if (!seenLibs.has(key)) {
        seenLibs.add(key);
        merged.libraries.push(lib);
      }
    }
  }

  for (let i = chain.length - 1; i >= 0; i--) {
    const candidateId = chain[i].jar || chain[i].id;
    const candidateJar = path.join(minecraftDir, 'versions', candidateId, `${candidateId}.jar`);
    const hasRealJar = fs.existsSync(candidateJar) && fs.statSync(candidateJar).size > 1024;
    if (hasRealJar || chain[i].downloads?.client) {
      merged.jarId = candidateId;
      break;
    }
  }
  if (!merged.jarId) merged.jarId = chain[0].id;

  return merged;
}

function listInstalledVersions(minecraftDir, lastPlayed = {}, playtimeSec = {}) {
  const results = [];
  const versionsDir = path.join(minecraftDir, 'versions');
  if (!fs.existsSync(versionsDir)) return results;

  for (const entry of fs.readdirSync(versionsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const id = entry.name;
    const jsonPath = path.join(versionsDir, id, `${id}.json`);
    if (!fs.existsSync(jsonPath)) continue;

    try {
      const json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      let rootJson = json;
      let parentId = json.inheritsFrom;
      const seen = new Set([id]);
      while (parentId && !seen.has(parentId)) {
        seen.add(parentId);
        const parent = readVersionJson(minecraftDir, parentId);
        if (!parent) break;
        rootJson = parent;
        parentId = parent.inheritsFrom;
      }

      const info = classifyVersion(id, json, rootJson.id);
      const requiredJava = json.javaVersion?.majorVersion || rootJson.javaVersion?.majorVersion || 8;
      const javaComponent =
        json.javaVersion?.component ||
        rootJson.javaVersion?.component ||
        COMPONENT_FOR_MAJOR[requiredJava] ||
        'jre-legacy';

      results.push({
        id,
        name: id,
        mcVersion: info.mcVersion,
        loader: info.loader,
        kind: info.kind,
        requiredJava,
        javaComponent,
        releaseTime: json.releaseTime || json.time || '',
        lastPlayed: lastPlayed[id] || null,
        playtimeSec: Math.max(0, Number(playtimeSec[id]) || 0),
        dirPath: path.join(versionsDir, id),
        gameDir: minecraftDir
      });
    } catch {
      // Skip malformed JSON
    }
  }

  const orderWeight = { fabric: 0, quilt: 1, optifine: 2, forge: 3, release: 4, snapshot: 5 };
  results.sort((a, b) => {
    const wa = orderWeight[a.kind] ?? 9;
    const wb = orderWeight[b.kind] ?? 9;
    if (wa !== wb) return wa - wb;
    return (b.releaseTime || '').localeCompare(a.releaseTime || '');
  });

  return results;
}

function resolveForgeMap(promosJson) {
  const promos = promosJson?.promos || {};
  const map = new Map();
  for (const [k, ver] of Object.entries(promos)) {
    if (k.endsWith('-recommended')) {
      map.set(k.slice(0, -'-recommended'.length), ver);
    } else if (k.endsWith('-latest')) {
      const mc = k.slice(0, -'-latest'.length);
      if (!map.has(mc)) map.set(mc, ver);
    }
  }
  return map;
}

function resolveNeoForgeMap(versionsJson) {
  const list = Array.isArray(versionsJson?.versions) ? versionsJson.versions : [];
  const map = new Map();
  // Versions look like 21.1.77 for MC 1.21.1 or 20.4.237 for MC 1.20.4
  for (const v of list) {
    if (typeof v !== 'string') continue;
    const parts = v.split('.');
    if (parts.length < 2) continue;
    const major = Number.parseInt(parts[0], 10);
    const minor = Number.parseInt(parts[1], 10);
    if (Number.isNaN(major) || Number.isNaN(minor)) continue;
    const mcVer = minor === 0 ? `1.${major}` : `1.${major}.${minor}`;
    const isBeta = v.includes('-beta') || v.includes('-alpha');
    if (isBeta && map.has(mcVer) && !String(map.get(mcVer)).includes('-beta')) {
      continue;
    }
    map.set(mcVer, v);
  }
  return map;
}

async function fetchRemoteVersions() {
  const [mojangRes, fabricGameRes, fabricLoaderRes, quiltGameRes, quiltLoaderRes, forgeRes, neoRes] =
    await Promise.all([
      fetch(VERSION_MANIFEST_URL),
      fetch(FABRIC_GAME_VERSIONS_URL).catch(() => null),
      fetch(FABRIC_LOADER_VERSIONS_URL).catch(() => null),
      fetch(QUILT_GAME_VERSIONS_URL).catch(() => null),
      fetch(QUILT_LOADER_VERSIONS_URL).catch(() => null),
      fetch(FORGE_PROMOS_URL).catch(() => null),
      fetch(NEOFORGE_MAVEN_META_URL).catch(() => null)
    ]);

  if (!mojangRes.ok) {
    throw new Error(`Failed to fetch Mojang version manifest (${mojangRes.status})`);
  }

  const mojang = await mojangRes.json();
  const fabricSupportedSet = new Set();
  const quiltSupportedSet = new Set();
  let latestFabricLoader = null;
  let latestQuiltLoader = null;
  let forgeMap = new Map();
  let neoMap = new Map();

  if (fabricGameRes?.ok) {
    for (const g of await fabricGameRes.json()) {
      if (g.version) fabricSupportedSet.add(g.version);
    }
  }
  if (fabricLoaderRes?.ok) {
    const loaders = await fabricLoaderRes.json();
    const stable = loaders.find((l) => l.stable) || loaders[0];
    if (stable) latestFabricLoader = stable.version;
  }
  if (quiltGameRes?.ok) {
    for (const g of await quiltGameRes.json()) {
      if (g.version) quiltSupportedSet.add(g.version);
    }
  }
  if (quiltLoaderRes?.ok) {
    const loaders = await quiltLoaderRes.json();
    const stable = loaders.find((l) => !l.version?.includes('beta')) || loaders[0];
    if (stable) latestQuiltLoader = stable.version;
  }
  if (forgeRes?.ok) {
    forgeMap = resolveForgeMap(await forgeRes.json().catch(() => null));
  }
  if (neoRes?.ok) {
    neoMap = resolveNeoForgeMap(await neoRes.json().catch(() => null));
  }

  return {
    latest: mojang.latest,
    latestFabricLoader,
    latestQuiltLoader,
    versions: (mojang.versions || []).map((v) => ({
      id: v.id,
      type: v.type,
      url: v.url,
      releaseTime: v.releaseTime,
      fabricSupported: fabricSupportedSet.has(v.id),
      quiltSupported: quiltSupportedSet.has(v.id),
      forgeVersion: forgeMap.get(v.id) || '',
      neoforgeVersion: neoMap.get(v.id) || ''
    }))
  };
}

async function ensureVersionFiles(minecraftDir, versionId, gameDir, onProgress) {
  const merged = resolveVersionChain(minecraftDir, versionId);
  const librariesDir = path.join(minecraftDir, 'libraries');
  const nativesDir = path.join(minecraftDir, 'bin', `${versionId}-natives`);
  fs.mkdirSync(nativesDir, { recursive: true });

  const jarPath = path.join(minecraftDir, 'versions', merged.jarId, `${merged.jarId}.jar`);
  if (!fs.existsSync(jarPath) || fs.statSync(jarPath).size <= 1024) {
    const clientUrl = merged.downloads?.client?.url;
    if (!clientUrl) {
      throw new Error(`Missing client JAR (${jarPath}) and no download URL in manifest`);
    }
    onProgress?.({ stage: 'download', message: `Downloading ${merged.jarId}.jar...`, percent: 5 });
    await downloadFile(clientUrl, jarPath, merged.downloads.client.sha1 || '');
  }

  const classpath = [];
  const cpSet = new Set();
  const pendingDownloads = [];
  const pendingNatives = [];

  for (const lib of merged.libraries) {
    if (!rulesMatch(lib.rules)) continue;

    const nativeClassifierTemplate = getNativeClassifierTemplate(lib);
    const hasExplicitNativesOnly = Boolean(nativeClassifierTemplate) && !lib.downloads?.artifact;
    if (!hasExplicitNativesOnly) {
      const relPath = lib.downloads?.artifact?.path || mavenToPath(lib.name);
      const localJar = path.join(librariesDir, relPath);
      if (!cpSet.has(localJar)) {
        cpSet.add(localJar);
        classpath.push(localJar);
      }

      if (!fs.existsSync(localJar)) {
        let url = lib.downloads?.artifact?.url;
        if (!url && lib.url) {
          url = `${lib.url.replace(/\/$/, '')}/${relPath}`;
        }
        if (!url) {
          url = `https://libraries.minecraft.net/${relPath}`;
        }
        pendingDownloads.push({
          url,
          dest: localJar,
          sha1: lib.downloads?.artifact?.sha1 || '',
          label: lib.name
        });
      }
    }

    if (nativeClassifierTemplate) {
      const resolved = resolveNativeClassifierInfo(lib, nativeClassifierTemplate);
      if (resolved) {
        const { classifier, info: nativeInfo } = resolved;
        const nativeJar = path.join(librariesDir, nativeInfo.path);
        if (!fs.existsSync(nativeJar) && nativeInfo.url) {
          pendingDownloads.push({
            url: nativeInfo.url,
            dest: nativeJar,
            sha1: nativeInfo.sha1 || '',
            label: `${lib.name}:${classifier}`
          });
        }
        pendingNatives.push({
          jarPath: nativeJar,
          excludes: lib.extract?.exclude || ['META-INF/']
        });
      }
    }
  }

  classpath.push(jarPath);

  if (pendingDownloads.length > 0) {
    let done = 0;
    const total = pendingDownloads.length;
    onProgress?.({ stage: 'libraries', message: `Downloading ${total} libraries...`, percent: 10 });
    await runPool(pendingDownloads, 10, async (item) => {
      await downloadFile(item.url, item.dest, item.sha1);
      done++;
      if (done % 3 === 0 || done === total) {
        onProgress?.({
          stage: 'libraries',
          message: `Libraries ${done}/${total}`,
          percent: 10 + Math.round((done / total) * 35)
        });
      }
    });
  }

  if (pendingNatives.length > 0) {
    onProgress?.({ stage: 'natives', message: 'Extracting native libraries...', percent: 48 });
    for (const item of pendingNatives) {
      if (!fs.existsSync(item.jarPath)) continue;
      const AdmZip = getAdmZip();
      const zip = new AdmZip(item.jarPath);
      for (const entry of zip.getEntries()) {
        if (entry.isDirectory) continue;
        const skip = item.excludes.some((ex) => entry.entryName.startsWith(ex));
        if (skip) continue;
        const outPath = path.join(nativesDir, entry.entryName);
        if (!fs.existsSync(outPath)) {
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(outPath, entry.getData());
        }
      }
    }
  }

  const assetsDir = path.join(minecraftDir, 'assets');
  const assetIndexId = merged.assetIndex?.id || merged.assets || 'legacy';
  const indexPath = path.join(assetsDir, 'indexes', `${assetIndexId}.json`);
  if (!fs.existsSync(indexPath) && merged.assetIndex?.url) {
    onProgress?.({ stage: 'assets', message: `Fetching asset index ${assetIndexId}...`, percent: 52 });
    await downloadFile(merged.assetIndex.url, indexPath, merged.assetIndex.sha1 || '');
  }

  let effectiveAssetsRoot = assetsDir;
  if (fs.existsSync(indexPath)) {
    const indexJson = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const objects = Object.entries(indexJson.objects || {});
    const missingAssets = [];
    for (const [name, meta] of objects) {
      const hash = meta.hash;
      const prefix = hash.slice(0, 2);
      const objPath = path.join(assetsDir, 'objects', prefix, hash);
      if (!fs.existsSync(objPath)) {
        missingAssets.push({
          name,
          hash,
          url: `https://resources.download.minecraft.net/${prefix}/${hash}`,
          dest: objPath
        });
      }
    }

    if (missingAssets.length > 0) {
      let done = 0;
      const total = missingAssets.length;
      onProgress?.({ stage: 'assets', message: `Downloading ${total} game assets...`, percent: 55 });
      await runPool(missingAssets, 16, async (asset) => {
        await downloadFile(asset.url, asset.dest, asset.hash);
        done++;
        if (done % 25 === 0 || done === total) {
          onProgress?.({
            stage: 'assets',
            message: `Assets ${done}/${total}`,
            percent: 55 + Math.round((done / total) * 40)
          });
        }
      });
    }

    if (indexJson.virtual || indexJson.map_to_resources) {
      const targetRoot = indexJson.map_to_resources
        ? path.join(gameDir, 'resources')
        : path.join(assetsDir, 'virtual', assetIndexId);
      for (const [name, meta] of objects) {
        const src = path.join(assetsDir, 'objects', meta.hash.slice(0, 2), meta.hash);
        const dest = path.join(targetRoot, name);
        if (fs.existsSync(src) && !fs.existsSync(dest)) {
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.copyFileSync(src, dest);
        }
      }
      if (indexJson.virtual) effectiveAssetsRoot = targetRoot;
    }
  }

  onProgress?.({ stage: 'ready', message: 'Files verified', percent: 98 });
  return { merged, classpath, nativesDir, assetsDir: effectiveAssetsRoot, assetIndexId };
}

async function installMetaLoaderProfile({
  minecraftDir,
  mcVersion,
  loaderLabel,
  metaBaseUrl,
  loaderListUrl,
  loaderVersion = '',
  idPrefix,
  onProgress
}) {
  let ver = loaderVersion;
  if (!ver) {
    const lRes = await fetch(loaderListUrl);
    if (!lRes.ok) throw new Error(`Failed to fetch ${loaderLabel} loader versions`);
    const loaders = await lRes.json();
    ver = (loaders.find((l) => l.stable || !String(l.version || '').includes('beta')) || loaders[0])?.version;
  }
  if (!ver) throw new Error(`No ${loaderLabel} version found`);

  onProgress?.({ stage: 'manifest', message: `Fetching ${loaderLabel} ${ver}...`, percent: 4 });
  const profRes = await fetch(
    `${metaBaseUrl}/versions/loader/${encodeURIComponent(mcVersion)}/${encodeURIComponent(ver)}/profile/json`
  );
  if (!profRes.ok) {
    throw new Error(`${loaderLabel} profile unavailable for ${mcVersion} (${profRes.status})`);
  }
  const profJson = await profRes.json();
  const finalId = profJson.id || `${idPrefix}-${ver}-${mcVersion}`;
  const loaderDir = path.join(minecraftDir, 'versions', finalId);
  fs.mkdirSync(loaderDir, { recursive: true });
  fs.writeFileSync(path.join(loaderDir, `${finalId}.json`), JSON.stringify(profJson, null, 2), 'utf8');
  return finalId;
}

async function installRemoteVersion({
  minecraftDir,
  versionId,
  versionUrl,
  loaderType = '',
  loaderVersion = '',
  withFabric = false,
  fabricLoaderVersion = '',
  onProgress
}) {
  const effectiveLoader = (loaderType || (withFabric ? 'fabric' : 'vanilla')).toLowerCase();

  if (effectiveLoader === 'neoforge' || effectiveLoader === 'forge') {
    if (!loaderVersion) {
      throw new Error(`No compatible ${effectiveLoader} build version supplied for Minecraft ${versionId}.`);
    }
    return ensureMinecraftAndLoader({
      minecraftDir,
      mcVersion: versionId,
      loaderType: effectiveLoader,
      loaderVersion,
      onProgress
    });
  }

  onProgress?.({ stage: 'manifest', message: `Fetching ${versionId} metadata...`, percent: 2 });
  const vRes = await fetch(versionUrl);
  if (!vRes.ok) throw new Error(`Failed to fetch version JSON for ${versionId}`);
  const vJson = await vRes.json();

  const targetDir = path.join(minecraftDir, 'versions', versionId);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, `${versionId}.json`), JSON.stringify(vJson, null, 2), 'utf8');

  let finalVersionId = versionId;

  if (effectiveLoader === 'fabric') {
    finalVersionId = await installMetaLoaderProfile({
      minecraftDir,
      mcVersion: versionId,
      loaderLabel: 'Fabric',
      metaBaseUrl: 'https://meta.fabricmc.net/v2',
      loaderListUrl: FABRIC_LOADER_VERSIONS_URL,
      loaderVersion: loaderVersion || fabricLoaderVersion,
      idPrefix: 'fabric-loader',
      onProgress
    });
  } else if (effectiveLoader === 'quilt') {
    finalVersionId = await installMetaLoaderProfile({
      minecraftDir,
      mcVersion: versionId,
      loaderLabel: 'Quilt',
      metaBaseUrl: 'https://meta.quiltmc.org/v3',
      loaderListUrl: QUILT_LOADER_VERSIONS_URL,
      loaderVersion,
      idPrefix: 'quilt-loader',
      onProgress
    });
  }

  await ensureVersionFiles(minecraftDir, finalVersionId, minecraftDir, onProgress);
  onProgress?.({ stage: 'complete', message: `Installed ${finalVersionId}`, percent: 100 });
  return finalVersionId;
}

async function ensureMinecraftAndLoader({
  minecraftDir,
  mcVersion,
  loaderType = 'vanilla',
  loaderVersion = '',
  onProgress
}) {
  const installed = listInstalledVersions(minecraftDir, {});

  if (loaderType === 'fabric' && loaderVersion) {
    const expectedId = `fabric-loader-${loaderVersion}-${mcVersion}`;
    if (installed.some((v) => v.id === expectedId)) return expectedId;
    const remote = await fetchRemoteVersions();
    const target = remote.versions.find((v) => v.id === mcVersion);
    if (!target) throw new Error(`Minecraft version ${mcVersion} not found in Mojang manifest.`);
    return installRemoteVersion({
      minecraftDir,
      versionId: mcVersion,
      versionUrl: target.url,
      withFabric: true,
      fabricLoaderVersion: loaderVersion,
      onProgress
    });
  }

  if (loaderType === 'neoforge' && loaderVersion) {
    const expectedId = `neoforge-${loaderVersion}`;
    if (installed.some((v) => v.id === expectedId)) return expectedId;

    // Ensure vanilla base exists first
    if (!installed.some((v) => v.id === mcVersion)) {
      const remote = await fetchRemoteVersions();
      const target = remote.versions.find((v) => v.id === mcVersion);
      if (!target) throw new Error(`Minecraft version ${mcVersion} not found in Mojang manifest.`);
      await installRemoteVersion({
        minecraftDir,
        versionId: mcVersion,
        versionUrl: target.url,
        withFabric: false,
        onProgress
      });
    }

    const profilesFile = path.join(minecraftDir, 'launcher_profiles.json');
    if (!fs.existsSync(profilesFile)) {
      fs.writeFileSync(profilesFile, JSON.stringify({ profiles: {} }, null, 2), 'utf8');
    }

    const installerUrl = `https://maven.neoforged.net/releases/net/neoforged/neoforge/${loaderVersion}/neoforge-${loaderVersion}-installer.jar`;
    const installerPath = path.join(os.tmpdir(), `neoforge-${loaderVersion}-installer.jar`);
    onProgress?.({ stage: 'loader', message: `Downloading NeoForge ${loaderVersion}...`, percent: 35 });
    await downloadFile(installerUrl, installerPath);

    const runtimes = await scanJavaRuntimes(minecraftDir, []);
    const javaSel = selectJavaForRequirement(runtimes, 21);
    const javaExe = javaSel.found?.path || 'java';
    onProgress?.({ stage: 'loader', message: `Running NeoForge ${loaderVersion} installer...`, percent: 55 });
    await execFileAsync(javaExe, ['-jar', installerPath, '--installClient', minecraftDir], {
      windowsHide: true,
      timeout: 180000
    });
    try { fs.unlinkSync(installerPath); } catch {}
    return expectedId;
  }

  if (loaderType === 'forge' && loaderVersion) {
    const match = installed.find((v) => v.mcVersion === mcVersion && v.kind === 'forge' && v.id.includes(loaderVersion));
    if (match) return match.id;

    if (!installed.some((v) => v.id === mcVersion)) {
      const remote = await fetchRemoteVersions();
      const target = remote.versions.find((v) => v.id === mcVersion);
      if (!target) throw new Error(`Minecraft version ${mcVersion} not found in Mojang manifest.`);
      await installRemoteVersion({
        minecraftDir,
        versionId: mcVersion,
        versionUrl: target.url,
        withFabric: false,
        onProgress
      });
    }

    const profilesFile = path.join(minecraftDir, 'launcher_profiles.json');
    if (!fs.existsSync(profilesFile)) {
      fs.writeFileSync(profilesFile, JSON.stringify({ profiles: {} }, null, 2), 'utf8');
    }

    const forgeVer = `${mcVersion}-${loaderVersion}`;
    const installerUrl = `https://maven.minecraftforge.net/net/minecraftforge/forge/${forgeVer}/forge-${forgeVer}-installer.jar`;
    const installerPath = path.join(os.tmpdir(), `forge-${forgeVer}-installer.jar`);
    onProgress?.({ stage: 'loader', message: `Downloading Forge ${forgeVer}...`, percent: 35 });
    await downloadFile(installerUrl, installerPath);

    const runtimes = await scanJavaRuntimes(minecraftDir, []);
    const javaSel = selectJavaForRequirement(runtimes, 17);
    const javaExe = javaSel.found?.path || 'java';
    onProgress?.({ stage: 'loader', message: `Running Forge ${forgeVer} installer...`, percent: 55 });
    await execFileAsync(javaExe, ['-jar', installerPath, '--installClient', minecraftDir], {
      windowsHide: true,
      timeout: 180000
    });
    try { fs.unlinkSync(installerPath); } catch {}

    const after = listInstalledVersions(minecraftDir, {});
    const newlyInstalled = after.find((v) => v.mcVersion === mcVersion && v.kind === 'forge' && v.id.includes(loaderVersion));
    if (!newlyInstalled) throw new Error(`Forge ${forgeVer} finished installing, but version profile was not detected.`);
    return newlyInstalled.id;
  }

  if (installed.some((v) => v.id === mcVersion)) return mcVersion;
  const remote = await fetchRemoteVersions();
  const target = remote.versions.find((v) => v.id === mcVersion);
  if (!target) throw new Error(`Minecraft version ${mcVersion} not found in Mojang manifest.`);
  return installRemoteVersion({
    minecraftDir,
    versionId: mcVersion,
    versionUrl: target.url,
    withFabric: false,
    onProgress
  });
}

function splitCommandArgs(str) {
  if (!str) return [];
  const args = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    args.push(m[1] !== undefined ? m[1] : m[2]);
  }
  return args;
}

function replaceVars(str, vars) {
  return str.replace(/\$\{([^}]+)\}/g, (full, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : full
  );
}

function collectArgValues(argList, features, vars) {
  const out = [];
  for (const item of argList || []) {
    if (typeof item === 'string') {
      out.push(replaceVars(item, vars));
    } else if (item && typeof item === 'object' && rulesMatch(item.rules, features)) {
      const vals = Array.isArray(item.value) ? item.value : [item.value];
      for (const v of vals) {
        if (typeof v === 'string') out.push(replaceVars(v, vars));
      }
    }
  }
  return out;
}

async function launchMinecraft({
  version,
  instanceConfig = null,
  config,
  authSession = null,
  quickPlay = null,
  onProgress,
  onLog,
  onExit
}) {
  const override = config.profileOverrides?.[version.id] || {};
  const ramMb = instanceConfig?.ramMb || override.ramMb || config.ramMb || 4096;
  const activeAcc = (config.accounts || []).find((a) => a.id === config.activeAccountId) || config.accounts?.[0];
  const username = (authSession?.name || activeAcc?.name || 'Player').trim() || 'Player';
  const isMsa = Boolean(authSession?.mcAccessToken);
  const customJvmArgs = splitCommandArgs(instanceConfig?.jvmArgs ?? override.jvmArgs ?? config.customJvmArgs ?? '');

  const minecraftDir = config.minecraftDir;
  const gameDir = instanceConfig?.gameDir || override.gameDir || minecraftDir;
  fs.mkdirSync(gameDir, { recursive: true });

  onProgress?.({ stage: 'java', message: 'Checking Java runtime...', percent: 2 });
  const runtimes = await scanJavaRuntimes(minecraftDir, config.customJavaPaths || []);
  let javaSelection = selectJavaForRequirement(
    runtimes,
    version.requiredJava,
    instanceConfig?.javaPath || override.javaPath || ''
  );

  if (!javaSelection.compatible) {
    const comp = javaSelection.component || COMPONENT_FOR_MAJOR[version.requiredJava] || 'java-runtime-delta';
    onLog?.(`[GLaunch] Missing Java ${version.requiredJava}; installing Mojang runtime (${comp})...`);
    const installed = await installMojangJavaRuntime(minecraftDir, comp, onProgress);
    javaSelection = { found: installed, compatible: true };
  }

  const javaExe = javaSelection.found.path;
  onLog?.(`[GLaunch] Using Java ${javaSelection.found.rawVersion} (${javaExe})`);

  const { merged, classpath, nativesDir, assetsDir, assetIndexId } = await ensureVersionFiles(
    minecraftDir,
    version.id,
    gameDir,
    onProgress
  );

  const uuid = authSession?.uuid || offlineUuid(username);
  const qpWorld = quickPlay?.type === 'world' ? quickPlay.value : '';
  const qpServer = quickPlay?.type === 'server' ? quickPlay.value : '';

  const features = {
    is_demo_user: false,
    has_custom_resolution: Boolean(config.useCustomResolution && config.customWidth > 0 && config.customHeight > 0),
    has_quick_plays_support: false,
    is_quick_play_singleplayer: Boolean(qpWorld),
    is_quick_play_multiplayer: Boolean(qpServer),
    is_quick_play_realms: false
  };

  const vars = {
    auth_player_name: username,
    version_name: version.id,
    game_directory: gameDir,
    assets_root: assetsDir,
    assets_index_name: assetIndexId,
    auth_uuid: uuid,
    auth_access_token: isMsa ? authSession.mcAccessToken : '0',
    clientid: '0',
    auth_xuid: isMsa ? (authSession.xuid || '0') : '0',
    user_properties: '{}',
    user_type: isMsa ? 'msa' : 'legacy',
    version_type: merged.type || 'release',
    natives_directory: nativesDir,
    launcher_name: 'GLaunch',
    launcher_version: APP_VERSION,
    classpath: classpath.join(path.delimiter),
    resolution_width: config.customWidth || 1280,
    resolution_height: config.customHeight || 720,
    quickPlaySingleplayer: qpWorld,
    quickPlayMultiplayer: qpServer
  };

  const jvmArgs = [
    `-Xmx${ramMb}M`,
    `-Xms${Math.min(ramMb, 512)}M`
  ];

  if (config.jvmPreset === 'g1gc') {
    jvmArgs.push('-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200');
  }
  jvmArgs.push(...customJvmArgs);

  if (merged.arguments?.jvm?.length > 0) {
    jvmArgs.push(...collectArgValues(merged.arguments.jvm, features, vars));
  } else {
    if (process.platform === 'darwin' && !jvmArgs.includes('-XstartOnFirstThread')) {
      jvmArgs.push('-XstartOnFirstThread');
    }
    jvmArgs.push(
      `-Djava.library.path=${nativesDir}`,
      '-Dminecraft.launcher.brand=GLaunch',
      `-Dminecraft.launcher.version=${APP_VERSION}`,
      '-cp',
      vars.classpath
    );
  }

  let gameArgs = [];
  if (merged.minecraftArguments) {
    gameArgs = splitCommandArgs(replaceVars(merged.minecraftArguments, vars));
    if (features.has_custom_resolution) {
      gameArgs.push('--width', String(vars.resolution_width), '--height', String(vars.resolution_height));
    }
    if (qpServer) {
      const [host, port] = qpServer.split(':');
      if (host) gameArgs.push('--server', host);
      if (port) gameArgs.push('--port', port);
    }
  } else if (merged.arguments?.game?.length > 0) {
    gameArgs = collectArgValues(merged.arguments.game, features, vars);
  }

  const finalArgs = [...jvmArgs, merged.mainClass, ...gameArgs];
  onProgress?.({ stage: 'launch', message: `Launching ${version.id}...`, percent: 100 });
  onLog?.(`[GLaunch] Launching ${version.id} (${merged.mainClass}) as ${username} (${ramMb} MB)`);

  const child = spawn(javaExe, finalArgs, {
    cwd: gameDir,
    detached: process.platform !== 'win32',
    windowsHide: false,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  child.stdout.on('data', (chunk) => {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) {
      if (line.trim()) onLog?.(line);
    }
  });
  child.stderr.on('data', (chunk) => {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) {
      if (line.trim()) onLog?.(`[STDERR] ${line}`);
    }
  });
  child.on('close', (code) => onExit?.(code));
  child.on('error', (err) => {
    onLog?.(`[ERROR] ${err.message}`);
    onExit?.(1);
  });

  return child;
}

module.exports = {
  offlineUuid,
  mavenToPath,
  rulesMatch,
  resolveVersionChain,
  listInstalledVersions,
  fetchRemoteVersions,
  installRemoteVersion,
  ensureMinecraftAndLoader,
  launchMinecraft
};
