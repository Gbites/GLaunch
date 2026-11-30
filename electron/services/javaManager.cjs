const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { Readable } = require('node:stream');

const execFileAsync = promisify(execFile);

const MOJANG_JAVA_MANIFEST_URL =
  'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json';

const COMPONENT_FOR_MAJOR = {
  8: 'jre-legacy',
  16: 'java-runtime-alpha',
  17: 'java-runtime-gamma',
  21: 'java-runtime-delta',
  25: 'java-runtime-epsilon'
};

const probeCache = new Map();

function parseJavaVersion(output) {
  const match = output.match(/version\s+"([^"]+)"/);
  const rawVersion = match ? match[1] : '';
  let major = 0;
  if (rawVersion.startsWith('1.')) {
    major = Number.parseInt(rawVersion.split('.')[1], 10) || 0;
  } else if (rawVersion) {
    major = Number.parseInt(rawVersion.split(/[._+-]/)[0], 10) || 0;
  }
  const arch = /64-Bit|amd64|x86_64/i.test(output) ? 'x64' : 'x86';
  let vendor = 'OpenJDK';
  if (/Temurin/i.test(output)) vendor = 'Eclipse Temurin';
  else if (/Java\(TM\)/i.test(output)) vendor = 'Oracle HotSpot';
  else if (/Zulu/i.test(output)) vendor = 'Azul Zulu';
  else if (/Microsoft/i.test(output)) vendor = 'Microsoft OpenJDK';
  else if (/Corretto/i.test(output)) vendor = 'Amazon Corretto';

  return { rawVersion, major, arch, vendor };
}

async function probeJavaExecutable(javaExe) {
  const normalized = path.resolve(javaExe);
  if (!fs.existsSync(normalized)) return null;
  if (probeCache.has(normalized)) {
    return probeCache.get(normalized);
  }
  try {
    const { stdout, stderr } = await execFileAsync(normalized, ['-version'], {
      timeout: 5000,
      windowsHide: true
    });
    const info = parseJavaVersion(`${stdout}\n${stderr}`);
    if (!info.major) return null;
    const entry = {
      path: normalized,
      ...info
    };
    probeCache.set(normalized, entry);
    return entry;
  } catch {
    return null;
  }
}

function collectJavaCandidates(minecraftDir, customPaths = []) {
  const candidates = new Set();
  const addIfExists = (p) => {
    if (p && fs.existsSync(p)) candidates.add(path.resolve(p));
  };

  for (const p of customPaths) addIfExists(p);

  if (process.env.JAVA_HOME) {
    addIfExists(path.join(process.env.JAVA_HOME, 'bin', 'java.exe'));
  }

  // Scan Mojang runtimes in .minecraft/runtime
  const runtimeRoots = [
    path.join(minecraftDir, 'runtime'),
    'C:\\Program Files (x86)\\Minecraft Launcher\\runtime'
  ];
  for (const root of runtimeRoots) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const compDir = path.join(root, entry.name);
      addIfExists(path.join(compDir, 'windows-x64', 'bin', 'java.exe'));
      addIfExists(path.join(compDir, 'windows-x64', entry.name, 'bin', 'java.exe'));
      addIfExists(path.join(compDir, 'windows-x86', 'bin', 'java.exe'));
      addIfExists(path.join(compDir, 'bin', 'java.exe'));
    }
  }

  // Scan standard JDK vendor directories
  const vendorRoots = [
    'C:\\Program Files\\Eclipse Adoptium',
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Microsoft',
    'C:\\Program Files\\Zulu',
    'C:\\Program Files\\Amazon Corretto',
    'C:\\Program Files\\BellSoft',
    'C:\\Program Files\\Semeru'
  ];
  for (const root of vendorRoots) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      addIfExists(path.join(root, entry.name, 'bin', 'java.exe'));
    }
  }

  // Scan PATH
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    addIfExists(path.join(dir, 'java.exe'));
  }

  return Array.from(candidates);
}

async function scanJavaRuntimes(minecraftDir, customPaths = []) {
  const candidates = collectJavaCandidates(minecraftDir, customPaths);
  const results = await Promise.all(candidates.map((c) => probeJavaExecutable(c)));
  const valid = results.filter(Boolean);
  valid.sort((a, b) => b.major - a.major || (b.arch === 'x64' ? 1 : -1));
  return valid;
}

function selectJavaForRequirement(runtimes, requiredMajor = 8, preferredPath = '') {
  if (preferredPath) {
    const exact = runtimes.find((r) => path.resolve(r.path) === path.resolve(preferredPath));
    if (exact) return { found: exact, compatible: true };
  }

  const x64 = runtimes.filter((r) => r.arch === 'x64');
  const pool = x64.length > 0 ? x64 : runtimes;

  const exactMajor = pool.find((r) => r.major === requiredMajor);
  if (exactMajor) return { found: exactMajor, compatible: true };

  // Java 8 is strictly required for Forge/OptiFine 1.8.9
  if (requiredMajor === 8) {
    return {
      found: null,
      compatible: false,
      missingMajor: 8,
      component: COMPONENT_FOR_MAJOR[8]
    };
  }

  // Minecraft 1.17-1.20.4 (Java 17) can generally run on Java 17-21
  if (requiredMajor === 17) {
    const compat = pool.find((r) => r.major >= 17 && r.major <= 21);
    if (compat) return { found: compat, compatible: true };
  }

  // Minecraft 1.20.5+ (Java 21) can run on Java 21+
  if (requiredMajor >= 21) {
    const compat = pool.find((r) => r.major >= requiredMajor);
    if (compat) return { found: compat, compatible: true };
  }

  return {
    found: null,
    compatible: false,
    missingMajor: requiredMajor,
    component: COMPONENT_FOR_MAJOR[requiredMajor] || 'java-runtime-delta'
  };
}

function sha1File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha1');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const current = idx++;
      await worker(items[current], current);
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, items.length || 1) }, () => next());
  await Promise.all(runners);
}

async function installMojangJavaRuntime(minecraftDir, component, onProgress) {
  onProgress?.({ stage: 'java', message: `Fetching Java runtime manifest (${component})...`, percent: 2 });
  const manifestRes = await fetch(MOJANG_JAVA_MANIFEST_URL);
  if (!manifestRes.ok) throw new Error(`Failed to fetch Mojang Java manifest: ${manifestRes.status}`);
  const manifest = await manifestRes.json();

  const win64 = manifest['windows-x64'] || {};
  const entries = win64[component];
  if (!entries || entries.length === 0) {
    throw new Error(`Mojang runtime component "${component}" is unavailable for windows-x64`);
  }

  const filesRes = await fetch(entries[0].manifest.url);
  if (!filesRes.ok) throw new Error(`Failed to fetch runtime file list: ${filesRes.status}`);
  const filesJson = await filesRes.json();
  const filesMap = filesJson.files || {};

  const targetBase = path.join(minecraftDir, 'runtime', component, 'windows-x64', component);
  fs.mkdirSync(targetBase, { recursive: true });

  const fileEntries = Object.entries(filesMap).filter(([, meta]) => meta.type === 'file');
  const dirEntries = Object.entries(filesMap).filter(([, meta]) => meta.type === 'directory');

  for (const [relPath] of dirEntries) {
    fs.mkdirSync(path.join(targetBase, relPath), { recursive: true });
  }

  let completed = 0;
  const total = fileEntries.length;

  await runPool(fileEntries, 12, async ([relPath, meta]) => {
    const dest = path.join(targetBase, relPath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });

    const dl = meta.downloads?.raw;
    if (!dl?.url) return;

    let valid = false;
    if (fs.existsSync(dest) && dl.sha1) {
      try {
        const existingHash = await sha1File(dest);
        if (existingHash.toLowerCase() === dl.sha1.toLowerCase()) valid = true;
      } catch {
        valid = false;
      }
    }

    if (!valid) {
      const res = await fetch(dl.url);
      if (!res.ok) throw new Error(`Failed downloading runtime file ${relPath}: ${res.status}`);
      const tmpDest = `${dest}.${process.pid}.tmp`;
      try {
        if (res.body) {
          await new Promise((resolve, reject) => {
            const readable = Readable.fromWeb(res.body);
            const out = fs.createWriteStream(tmpDest, { highWaterMark: 64 * 1024 });
            readable.on('error', reject);
            out.on('error', reject);
            out.on('finish', resolve);
            readable.pipe(out);
          });
        } else {
          fs.writeFileSync(tmpDest, Buffer.from(await res.arrayBuffer()));
        }
        fs.renameSync(tmpDest, dest);
      } catch (err) {
        try { fs.unlinkSync(tmpDest); } catch {}
        throw err;
      }
    }

    completed++;
    if (completed % 15 === 0 || completed === total) {
      const pct = Math.round((completed / total) * 100);
      onProgress?.({
        stage: 'java',
        message: `Installing ${component} (${completed}/${total})`,
        percent: pct
      });
    }
  });

  const javaExe = path.join(targetBase, 'bin', 'java.exe');
  probeCache.delete(path.resolve(javaExe));
  const probed = await probeJavaExecutable(javaExe);
  if (!probed) {
    throw new Error(`Installed runtime at ${javaExe} did not respond to -version`);
  }
  return probed;
}

module.exports = {
  COMPONENT_FOR_MAJOR,
  scanJavaRuntimes,
  selectJavaForRequirement,
  installMojangJavaRuntime,
  probeJavaExecutable
};
