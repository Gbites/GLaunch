const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { Readable } = require('node:stream');
const AdmZip = require('adm-zip');
const { ensureMinecraftAndLoader } = require('./minecraftEngine.cjs');

const MODRINTH_API = 'https://api.modrinth.com/v2';
const HEADERS = {
  'User-Agent': 'GLaunch/1.0.0 (desktop-minecraft-launcher)'
};
const META_FILENAME = '.glaunch-mods.json';
const MAX_JAR_META_CACHE = 400;
const jarMetaCache = new Map();

const CONTENT_CONFIG = {
  mod: { subdir: 'mods', ext: '.jar' },
  shader: { subdir: 'shaderpacks', ext: '.zip' },
  resourcepack: { subdir: 'resourcepacks', ext: '.zip' }
};

function readContentMeta(targetDir) {
  const metaPath = path.join(targetDir, META_FILENAME);
  try {
    if (fs.existsSync(metaPath)) {
      return JSON.parse(fs.readFileSync(metaPath, 'utf8')) || {};
    }
  } catch {
    // Ignore malformed metadata cache
  }
  return {};
}

function writeContentMeta(targetDir, meta) {
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, META_FILENAME), JSON.stringify(meta, null, 2), 'utf8');
}

function baseFilename(name) {
  return name.endsWith('.disabled') ? name.slice(0, -'.disabled'.length) : name;
}

function sha1File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha1');
    const stream = fs.createReadStream(filePath, { highWaterMark: 64 * 1024 });
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

// Reads only matching ZIP entries via Central Directory without loading the full JAR into RAM
function readSingleMetadataEntryFromJar(jarPath, candidateNames) {
  const targetSet = new Set(candidateNames);
  let fd = null;
  try {
    fd = fs.openSync(jarPath, 'r');
    const fileSize = fs.fstatSync(fd).size;
    if (fileSize < 22) return null;

    const tailSize = Math.min(fileSize, 65557);
    const tailBuf = Buffer.allocUnsafe(tailSize);
    fs.readSync(fd, tailBuf, 0, tailSize, fileSize - tailSize);

    let eocdOffset = -1;
    for (let i = tailSize - 22; i >= 0; i--) {
      if (tailBuf.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) return null;

    const cdSize = tailBuf.readUInt32LE(eocdOffset + 12);
    const cdOffset = tailBuf.readUInt32LE(eocdOffset + 16);
    if (cdOffset + cdSize > fileSize || cdSize > 8 * 1024 * 1024) return null;

    const cdBuf = Buffer.allocUnsafe(cdSize);
    fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

    let pos = 0;
    while (pos + 46 <= cdSize) {
      if (cdBuf.readUInt32LE(pos) !== 0x02014b50) break;
      const compMethod = cdBuf.readUInt16LE(pos + 10);
      const compSize = cdBuf.readUInt32LE(pos + 20);
      const nameLen = cdBuf.readUInt16LE(pos + 28);
      const extraLen = cdBuf.readUInt16LE(pos + 30);
      const commentLen = cdBuf.readUInt16LE(pos + 32);
      const localHeaderOffset = cdBuf.readUInt32LE(pos + 42);
      const entryName = cdBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
      pos += 46 + nameLen + extraLen + commentLen;

      if (!targetSet.has(entryName) || compSize > 512 * 1024) continue;

      const lhBuf = Buffer.allocUnsafe(30);
      fs.readSync(fd, lhBuf, 0, 30, localHeaderOffset);
      if (lhBuf.readUInt32LE(0) !== 0x04034b50) continue;
      const lhNameLen = lhBuf.readUInt16LE(26);
      const lhExtraLen = lhBuf.readUInt16LE(28);
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;

      const compBuf = Buffer.allocUnsafe(compSize);
      fs.readSync(fd, compBuf, 0, compSize, dataStart);
      const rawText =
        compMethod === 0
          ? compBuf.toString('utf8')
          : compMethod === 8
            ? zlib.inflateRawSync(compBuf).toString('utf8')
            : '';
      if (rawText) return { entryName, text: rawText };
    }
  } catch {
    // Ignore corrupt or zip64 archives
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
  return null;
}

function inspectJarMetadata(jarPath, stat = null) {
  const cacheKey = stat ? `${jarPath}:${stat.size}:${stat.mtimeMs}` : '';
  if (cacheKey && jarMetaCache.has(cacheKey)) {
    return jarMetaCache.get(cacheKey);
  }

  let result = null;
  try {
    const found = readSingleMetadataEntryFromJar(jarPath, [
      'fabric.mod.json',
      'mcmod.info',
      'META-INF/mods.toml',
      'META-INF/neoforge.mods.toml'
    ]);
    if (found?.entryName === 'fabric.mod.json') {
      const json = JSON.parse(found.text);
      result = {
        modId: json.id || '',
        name: json.name || json.id || '',
        version: json.version || '',
        description: json.description || ''
      };
    } else if (found?.entryName === 'mcmod.info') {
      const parsed = JSON.parse(found.text);
      const info = Array.isArray(parsed) ? parsed[0] : parsed?.modList?.[0];
      if (info) {
        result = {
          modId: info.modid || '',
          name: info.name || info.modid || '',
          version: info.version || '',
          description: info.description || ''
        };
      }
    } else if (found) {
      const text = found.text;
      const nameMatch = text.match(/displayName\s*=\s*"([^"]+)"/);
      const idMatch = text.match(/modId\s*=\s*"([^"]+)"/);
      const verMatch = text.match(/version\s*=\s*"([^"]+)"/);
      result = {
        modId: idMatch?.[1] || '',
        name: nameMatch?.[1] || idMatch?.[1] || '',
        version: verMatch?.[1] && !verMatch[1].includes('${') ? verMatch[1] : '',
        description: ''
      };
    }
  } catch {
    // Ignore unreadable metadata JSON
  }

  if (cacheKey) {
    if (jarMetaCache.size >= MAX_JAR_META_CACHE) {
      const firstKey = jarMetaCache.keys().next().value;
      jarMetaCache.delete(firstKey);
    }
    jarMetaCache.set(cacheKey, result);
  }
  return result;
}

function listInstalledContent(targetDir, projectType = 'mod') {
  if (!targetDir || !fs.existsSync(targetDir)) return [];

  const ext = (CONTENT_CONFIG[projectType] || CONTENT_CONFIG.mod).ext;
  const disabledExt = `${ext}.disabled`;
  const meta = readContentMeta(targetDir);
  const items = [];

  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const fileName = entry.name;
    const isEnabled = fileName.toLowerCase().endsWith(ext);
    const isDisabled = fileName.toLowerCase().endsWith(disabledExt);
    if (!isEnabled && !isDisabled) continue;

    const fullPath = path.join(targetDir, fileName);
    const stat = fs.statSync(fullPath);
    const baseKey = baseFilename(fileName);
    const tracked = meta[baseKey] || meta[fileName] || null;
    const jarMeta = projectType === 'mod' ? inspectJarMetadata(fullPath, stat) : null;

    items.push({
      fileName,
      enabled: isEnabled,
      sizeBytes: stat.size,
      name: tracked?.title || jarMeta?.name || baseKey.replace(new RegExp(`\\${ext}$`, 'i'), ''),
      version: tracked?.versionNumber || jarMeta?.version || '',
      modId: jarMeta?.modId || '',
      description: tracked?.description || jarMeta?.description || '',
      projectId: tracked?.projectId || '',
      iconUrl: tracked?.iconUrl || '',
      source: tracked ? 'modrinth' : 'local',
      modifiedAt: stat.mtime.toISOString()
    });
  }

  items.sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return items;
}

function toggleContent(targetDir, fileName, projectType = 'mod') {
  const srcPath = path.join(targetDir, fileName);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`File not found: ${fileName}`);
  }
  const nextName = fileName.endsWith('.disabled')
    ? fileName.slice(0, -'.disabled'.length)
    : `${fileName}.disabled`;
  fs.renameSync(srcPath, path.join(targetDir, nextName));
  return listInstalledContent(targetDir, projectType);
}

function deleteContent(targetDir, fileName, projectType = 'mod') {
  const targetPath = path.join(targetDir, fileName);
  if (fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }
  const meta = readContentMeta(targetDir);
  const baseKey = baseFilename(fileName);
  if (meta[baseKey] || meta[fileName]) {
    delete meta[baseKey];
    delete meta[fileName];
    writeContentMeta(targetDir, meta);
  }
  return listInstalledContent(targetDir, projectType);
}

function addLocalContent(targetDir, filePaths = [], projectType = 'mod') {
  if (!targetDir) throw new Error('Target directory is required.');
  fs.mkdirSync(targetDir, { recursive: true });
  const ext = (CONTENT_CONFIG[projectType] || CONTENT_CONFIG.mod).ext;
  let addedCount = 0;

  for (const srcPath of filePaths || []) {
    if (!srcPath || !fs.existsSync(srcPath)) continue;
    const baseName = path.basename(srcPath);
    if (!baseName.toLowerCase().endsWith(ext) && !baseName.toLowerCase().endsWith(`${ext}.disabled`)) {
      continue;
    }
    fs.copyFileSync(srcPath, path.join(targetDir, baseName));
    addedCount++;
  }

  return {
    addedCount,
    items: listInstalledContent(targetDir, projectType)
  };
}

async function installFpsOptimizationPack({ targetDir, gameVersion, loader = 'fabric', onProgress }) {
  const l = (loader || 'fabric').toLowerCase();
  const slugs =
    l === 'forge' || l === 'neoforge'
      ? ['embeddium', 'ferritecore', 'entityculling']
      : ['sodium', 'lithium', 'ferrite-core', 'entityculling', 'modmenu'];

  const installed = [];
  for (let i = 0; i < slugs.length; i++) {
    const slug = slugs[i];
    onProgress?.({
      stage: 'modrinth',
      message: `Installing FPS pack (${i + 1}/${slugs.length}): ${slug}...`,
      percent: Math.round(((i + 1) / slugs.length) * 90)
    });
    try {
      const res = await installContent({
        projectId: slug,
        projectType: 'mod',
        projectTitle: slug,
        gameVersion,
        loader: l === 'quilt' ? 'fabric' : l,
        targetDir,
        installDeps: true,
        onProgress
      });
      if (res?.installed?.length) installed.push(...res.installed);
    } catch {
      // Skip any mod unavailable for the exact MC version/loader
    }
  }

  onProgress?.({ stage: 'complete', message: 'FPS pack ready', percent: 100 });
  return {
    installed,
    items: listInstalledContent(targetDir, 'mod')
  };
}

async function searchContent({
  query = '',
  projectType = 'mod',
  gameVersion = '',
  loader = '',
  sort = 'downloads',
  limit = 24,
  offset = 0
}) {
  const safeType = ['mod', 'shader', 'resourcepack', 'modpack'].includes(projectType)
    ? projectType
    : 'mod';
  const facets = [[`project_type:${safeType}`]];
  if (gameVersion) facets.push([`versions:${gameVersion}`]);

  const cleanLoader = (loader || '').toLowerCase();
  if (safeType === 'mod' && ['fabric', 'forge', 'neoforge', 'quilt'].includes(cleanLoader)) {
    facets.push([`categories:${cleanLoader}`]);
  }

  const params = new URLSearchParams({
    query: query.trim(),
    facets: JSON.stringify(facets),
    index: sort || 'downloads',
    limit: String(limit),
    offset: String(offset)
  });

  const res = await fetch(`${MODRINTH_API}/search?${params.toString()}`, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`Modrinth search failed (${res.status})`);
  }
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

async function getProjectVersions(projectId, gameVersion = '', loader = '', projectType = 'mod') {
  const params = new URLSearchParams();
  const cleanLoader = (loader || '').toLowerCase();
  if (projectType === 'mod' && ['fabric', 'forge', 'neoforge', 'quilt'].includes(cleanLoader)) {
    params.set('loaders', JSON.stringify([cleanLoader]));
  }
  if (gameVersion && projectType !== 'modpack') {
    params.set('game_versions', JSON.stringify([gameVersion]));
  }

  const query = params.toString();
  const url = `${MODRINTH_API}/project/${encodeURIComponent(projectId)}/version${query ? `?${query}` : ''}`;
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`Failed to fetch versions for project ${projectId} (${res.status})`);
  }
  return res.json();
}

async function getProjectInfo(projectId) {
  const res = await fetch(`${MODRINTH_API}/project/${encodeURIComponent(projectId)}`, {
    headers: HEADERS
  });
  if (!res.ok) return null;
  return res.json();
}

function pickBestVersion(versions) {
  if (!Array.isArray(versions) || versions.length === 0) return null;
  return (
    versions.find((v) => v.version_type === 'release') ||
    versions.find((v) => v.version_type === 'beta') ||
    versions[0]
  );
}

async function downloadAndVerify(url, destPath, hashes = {}) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`Failed downloading file (${res.status}) from ${url}`);
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`;
  const hashAlgo = hashes.sha512 ? 'sha512' : hashes.sha1 ? 'sha1' : '';
  const hasher = hashAlgo ? crypto.createHash(hashAlgo) : null;

  try {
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
      const expected = hashes[hashAlgo].toLowerCase();
      const actual = hasher.digest('hex').toLowerCase();
      if (actual !== expected) {
        throw new Error(`${hashAlgo.toUpperCase()} verification failed for ${path.basename(destPath)}`);
      }
    }
    fs.renameSync(tmpPath, destPath);
  } catch (err) {
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

async function installContent({
  projectId,
  projectType = 'mod',
  projectTitle = '',
  iconUrl = '',
  description = '',
  versionId = '',
  gameVersion = '',
  loader = '',
  targetDir,
  installDeps = true,
  onProgress
}) {
  if (!targetDir) throw new Error('Target directory is required.');
  fs.mkdirSync(targetDir, { recursive: true });

  const meta = readContentMeta(targetDir);
  const installedProjectIds = new Set(
    Object.values(meta).map((m) => m.projectId).filter(Boolean)
  );

  const visited = new Set();
  const queue = [{ projectId, versionId, title: projectTitle, iconUrl, description, isRoot: true }];
  const installed = [];
  const skipped = [];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current.projectId || visited.has(current.projectId)) continue;
    visited.add(current.projectId);

    if (!current.isRoot && installedProjectIds.has(current.projectId)) continue;

    onProgress?.({
      stage: 'modrinth',
      message: `Resolving ${current.title || current.projectId}...`,
      percent: 15
    });

    let targetVer = null;
    if (current.versionId) {
      const vRes = await fetch(`${MODRINTH_API}/version/${encodeURIComponent(current.versionId)}`, {
        headers: HEADERS
      });
      if (vRes.ok) targetVer = await vRes.json();
    } else {
      const candidates = await getProjectVersions(current.projectId, gameVersion, loader, projectType);
      targetVer = pickBestVersion(candidates);
    }

    if (!targetVer) {
      if (current.isRoot) {
        const ctx = [gameVersion, projectType === 'mod' ? loader : ''].filter(Boolean).join(' · ') || 'selected target';
        throw new Error(`No compatible Modrinth release found for ${current.title || current.projectId} (${ctx}).`);
      }
      skipped.push(current.projectId);
      continue;
    }

    const file = (targetVer.files || []).find((f) => f.primary) || targetVer.files?.[0];
    if (!file?.url || !file?.filename) {
      if (current.isRoot) throw new Error('Selected Modrinth version has no downloadable file.');
      continue;
    }

    let projTitle = current.title;
    let projIcon = current.iconUrl;
    let projDesc = current.description;
    if (!projTitle) {
      const info = await getProjectInfo(current.projectId);
      projTitle = info?.title || current.projectId;
      projIcon = info?.icon_url || '';
      projDesc = info?.description || '';
    }

    const destPath = path.join(targetDir, file.filename);
    if (!current.isRoot && fs.existsSync(destPath)) {
      skipped.push(projTitle);
    } else {
      onProgress?.({
        stage: 'modrinth',
        message: `Downloading ${file.filename}...`,
        percent: 55
      });
      await downloadAndVerify(file.url, destPath, file.hashes || {});

      meta[file.filename] = {
        projectId: current.projectId,
        versionId: targetVer.id,
        versionNumber: targetVer.version_number || '',
        title: projTitle,
        description: projDesc,
        iconUrl: projIcon,
        installedAt: new Date().toISOString()
      };
      installedProjectIds.add(current.projectId);
      installed.push({
        projectId: current.projectId,
        title: projTitle,
        fileName: file.filename,
        versionNumber: targetVer.version_number || ''
      });
    }

    if (projectType === 'mod' && installDeps && Array.isArray(targetVer.dependencies)) {
      for (const dep of targetVer.dependencies) {
        if (dep.dependency_type === 'required' && dep.project_id && !visited.has(dep.project_id)) {
          queue.push({
            projectId: dep.project_id,
            versionId: dep.version_id || '',
            title: '',
            iconUrl: '',
            description: '',
            isRoot: false
          });
        }
      }
    }
  }

  writeContentMeta(targetDir, meta);
  onProgress?.({ stage: 'modrinth', message: 'Installation complete', percent: 100 });

  return {
    installed,
    skipped,
    items: listInstalledContent(targetDir, projectType)
  };
}

async function checkContentUpdates({ targetDir, projectType = 'mod', gameVersion = '', loader = '' }) {
  if (!targetDir || !fs.existsSync(targetDir)) return [];
  const ext = (CONTENT_CONFIG[projectType] || CONTENT_CONFIG.mod).ext;

  const hashToFile = new Map();
  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (!entry.name.toLowerCase().endsWith(ext)) continue;
    const sha1 = await sha1File(path.join(targetDir, entry.name));
    hashToFile.set(sha1, entry.name);
  }
  if (hashToFile.size === 0) return [];

  let loaders = [];
  if (projectType === 'mod') {
    const l = (loader || 'fabric').toLowerCase();
    loaders = ['fabric', 'forge', 'neoforge', 'quilt'].includes(l) ? [l] : ['fabric'];
  } else if (projectType === 'shader') {
    loaders = ['iris', 'optifine', 'minecraft'];
  } else {
    loaders = ['minecraft'];
  }

  const body = {
    hashes: Array.from(hashToFile.keys()),
    algorithm: 'sha1',
    loaders,
    game_versions: gameVersion ? [gameVersion] : []
  };

  const res = await fetch(`${MODRINTH_API}/version_files/update`, {
    method: 'POST',
    headers: { ...HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    throw new Error(`Update check failed (${res.status})`);
  }
  const map = await res.json();
  const updates = [];

  for (const [oldHash, latestVer] of Object.entries(map || {})) {
    const fileName = hashToFile.get(oldHash);
    const primaryFile = (latestVer.files || []).find((f) => f.primary) || latestVer.files?.[0];
    if (!fileName || !primaryFile?.hashes?.sha1) continue;
    if (primaryFile.hashes.sha1.toLowerCase() !== oldHash.toLowerCase()) {
      updates.push({
        oldFileName: fileName,
        projectId: latestVer.project_id,
        versionId: latestVer.id,
        versionNumber: latestVer.version_number || '',
        newFileName: primaryFile.filename,
        url: primaryFile.url,
        hashes: primaryFile.hashes
      });
    }
  }
  return updates;
}

async function applyContentUpdates({ targetDir, projectType = 'mod', updates = [], onProgress }) {
  const meta = readContentMeta(targetDir);
  let done = 0;

  for (const upd of updates) {
    done++;
    onProgress?.({
      stage: 'modrinth',
      message: `Updating ${upd.oldFileName} (${done}/${updates.length})...`,
      percent: Math.round((done / updates.length) * 90)
    });

    const destPath = path.join(targetDir, upd.newFileName);
    await downloadAndVerify(upd.url, destPath, upd.hashes || {});

    const oldMeta = meta[upd.oldFileName] || {};
    if (upd.oldFileName !== upd.newFileName) {
      const oldPath = path.join(targetDir, upd.oldFileName);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      delete meta[upd.oldFileName];
    }

    let title = oldMeta.title;
    let iconUrl = oldMeta.iconUrl || '';
    let description = oldMeta.description || '';
    if (!title && upd.projectId) {
      const info = await getProjectInfo(upd.projectId);
      title = info?.title || upd.newFileName;
      iconUrl = info?.icon_url || '';
      description = info?.description || '';
    }

    meta[upd.newFileName] = {
      ...oldMeta,
      projectId: upd.projectId || oldMeta.projectId || '',
      versionId: upd.versionId,
      versionNumber: upd.versionNumber,
      title: title || upd.newFileName,
      iconUrl,
      description,
      installedAt: new Date().toISOString()
    };
  }

  writeContentMeta(targetDir, meta);
  onProgress?.({ stage: 'modrinth', message: `Updated ${updates.length} item(s)`, percent: 100 });
  return listInstalledContent(targetDir, projectType);
}

async function installModpack({
  mrpackPath = '',
  projectId = '',
  versionId = '',
  projectTitle = '',
  iconUrl = '',
  minecraftDir,
  onProgress
}) {
  let localArchivePath = mrpackPath;
  let tempDownloadedPath = '';
  let packFileName = 'modpack.mrpack';

  try {
    if (mrpackPath) {
      packFileName = path.basename(mrpackPath);
    } else if (projectId) {
      onProgress?.({ stage: 'modpack', message: `Fetching modpack metadata...`, percent: 5 });
      let targetVer = null;
      if (versionId) {
        const r = await fetch(`${MODRINTH_API}/version/${encodeURIComponent(versionId)}`, { headers: HEADERS });
        if (r.ok) targetVer = await r.json();
      } else {
        const list = await getProjectVersions(projectId, '', '', 'modpack');
        targetVer = pickBestVersion(list);
      }
      const file = (targetVer?.files || []).find((f) => f.primary) || targetVer?.files?.[0];
      if (!file?.url) throw new Error('Modpack has no downloadable .mrpack file.');
      packFileName = file.filename || packFileName;

      onProgress?.({ stage: 'modpack', message: `Downloading ${packFileName}...`, percent: 12 });
      tempDownloadedPath = path.join(os.tmpdir(), `glaunch-${Date.now()}.mrpack`);
      await downloadAndVerify(file.url, tempDownloadedPath, file.hashes || {});
      localArchivePath = tempDownloadedPath;
    } else {
      throw new Error('Provide either a Modrinth project or local .mrpack path.');
    }

    let zip = new AdmZip(localArchivePath);
    const indexEntry = zip.getEntry('modrinth.index.json');
    if (!indexEntry) throw new Error('Invalid .mrpack: missing modrinth.index.json');
    const index = JSON.parse(indexEntry.getData().toString('utf8'));

    const deps = index.dependencies || {};
    const mcVersion = deps.minecraft;
    if (!mcVersion) throw new Error('Invalid modpack: missing minecraft dependency version.');

    let loaderType = 'vanilla';
    let loaderVersion = '';
    if (deps['fabric-loader']) {
      loaderType = 'fabric';
      loaderVersion = deps['fabric-loader'];
    } else if (deps.neoforge) {
      loaderType = 'neoforge';
      loaderVersion = deps.neoforge;
    } else if (deps.forge) {
      loaderType = 'forge';
      loaderVersion = deps.forge;
    }

    onProgress?.({
      stage: 'modpack',
      message: `Preparing Minecraft ${mcVersion} (${loaderType})...`,
      percent: 20
    });
    const versionProfileId = await ensureMinecraftAndLoader({
      minecraftDir,
      mcVersion,
      loaderType,
      loaderVersion,
      onProgress
    });

    const displayName = (projectTitle || index.name || packFileName.replace(/\.mrpack$/i, '')).trim();
    const slugBase = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'modpack';
    const instanceId = `${slugBase}-${Date.now().toString(36).slice(-4)}`;
    const instanceDir = path.join(minecraftDir, 'instances', instanceId);
    fs.mkdirSync(instanceDir, { recursive: true });

    const files = (index.files || []).filter((f) => f.env?.client !== 'unsupported');
    let done = 0;
    const total = files.length;

    let idx = 0;
    const runWorker = async () => {
      while (idx < files.length) {
        const f = files[idx++];
        const rel = String(f.path || '').replace(/^[/\\]+/, '');
        if (!rel || rel.includes('..')) continue;
        const dest = path.join(instanceDir, rel);
        const url = f.downloads?.[0];
        if (!url) continue;
        await downloadAndVerify(url, dest, f.hashes || {});
        done++;
        if (done % 4 === 0 || done === total) {
          onProgress?.({
            stage: 'modpack',
            message: `Downloading pack files (${done}/${total})...`,
            percent: 40 + Math.round((done / Math.max(1, total)) * 48)
          });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, Math.max(1, files.length)) }, () => runWorker()));

    onProgress?.({ stage: 'modpack', message: 'Extracting pack overrides...', percent: 92 });
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      let relPath = null;
      if (entry.entryName.startsWith('overrides/')) {
        relPath = entry.entryName.slice('overrides/'.length);
      } else if (entry.entryName.startsWith('client-overrides/')) {
        relPath = entry.entryName.slice('client-overrides/'.length);
      }
      if (!relPath || relPath.includes('..')) continue;
      const out = path.join(instanceDir, relPath);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, entry.getData());
    }
    zip = null;

    onProgress?.({ stage: 'complete', message: `Installed ${displayName}`, percent: 100 });
    return {
      id: instanceId,
      name: displayName,
      versionId: versionProfileId,
      gameDir: instanceDir,
      iconUrl: iconUrl || '',
      createdAt: new Date().toISOString()
    };
  } finally {
    if (tempDownloadedPath) {
      try { fs.unlinkSync(tempDownloadedPath); } catch {}
    }
  }
}

function exportInstanceMrpack({ instanceName, version, gameDir, destPath }) {
  const zip = new AdmZip();
  const deps = { minecraft: version.mcVersion };
  const lowerLoader = (version.loader || '').toLowerCase();
  if (lowerLoader === 'fabric') {
    const m = version.id.match(/fabric-loader-([^-]+)-/);
    if (m) deps['fabric-loader'] = m[1];
  } else if (lowerLoader === 'neoforge') {
    deps.neoforge = version.id.replace(/^neoforge-/, '');
  }

  const indexObj = {
    formatVersion: 1,
    game: 'minecraft',
    versionId: '1.0.0',
    name: instanceName || version.name,
    dependencies: deps,
    files: []
  };

  zip.addFile('modrinth.index.json', Buffer.from(JSON.stringify(indexObj, null, 2), 'utf8'));

  const includeFolders = ['mods', 'resourcepacks', 'shaderpacks', 'config'];
  for (const folder of includeFolders) {
    const fullFolder = path.join(gameDir, folder);
    if (!fs.existsSync(fullFolder)) continue;
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === META_FILENAME) continue;
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(p);
        else {
          const rel = path.relative(gameDir, p).replace(/\\/g, '/');
          zip.addFile(`overrides/${rel}`, fs.readFileSync(p));
        }
      }
    };
    walk(fullFolder);
  }

  const optionsPath = path.join(gameDir, 'options.txt');
  if (fs.existsSync(optionsPath)) {
    zip.addFile('overrides/options.txt', fs.readFileSync(optionsPath));
  }

  zip.writeZip(destPath);
  return destPath;
}

module.exports = {
  CONTENT_CONFIG,
  searchContent,
  getProjectVersions,
  installContent,
  listInstalledContent,
  toggleContent,
  deleteContent,
  addLocalContent,
  installFpsOptimizationPack,
  checkContentUpdates,
  applyContentUpdates,
  installModpack,
  exportInstanceMrpack
};
