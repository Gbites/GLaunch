const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { Readable } = require('node:stream');
const {
  getJavaExeName,
  getMojangJavaPlatformCandidates,
  ensureExecutable
} = require('./platform.cjs');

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
  let arch = 'x86';
  if (/aarch64|arm64/i.test(output)) arch = 'arm64';
  else if (/64-Bit|amd64|x86_64/i.test(output)) arch = 'x64';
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
  const exeName = getJavaExeName();
  const addIfExists = (p) => {
    if (!p || !fs.existsSync(p)) return;
    try {
      if (fs.statSync(p).isFile()) candidates.add(path.resolve(p));
    } catch {
      // Skip unreadable path
    }
  };
  const scanSubdirsForJava = (root, relParts) => {
    if (!root || !fs.existsSync(root)) return;
    let entries;
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      addIfExists(path.join(root, entry.name, ...relParts));
    }
  };

  for (const p of customPaths) addIfExists(p);

  if (process.env.JAVA_HOME) {
    addIfExists(path.join(process.env.JAVA_HOME, 'bin', exeName));
  }

  // Scan Mojang runtimes in minecraftDir/runtime (plus OS default launcher runtime dirs)
  const runtimeRoots = [path.join(minecraftDir, 'runtime')];
  if (process.platform === 'win32') {
    runtimeRoots.push('C:\\Program Files (x86)\\Minecraft Launcher\\runtime');
  } else if (process.platform === 'darwin') {
    runtimeRoots.push('/Applications/Minecraft.app/Contents/runtime');
  }

  const mojangPlatDirs = getMojangJavaPlatformCandidates();
  for (const root of runtimeRoots) {
    if (!fs.existsSync(root)) continue;
    let entries;
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const compDir = path.join(root, entry.name);
      for (const platDir of mojangPlatDirs) {
        addIfExists(path.join(compDir, platDir, 'bin', exeName));
        addIfExists(path.join(compDir, platDir, entry.name, 'bin', exeName));
        if (process.platform === 'darwin') {
          addIfExists(path.join(compDir, platDir, entry.name, 'jre.bundle', 'Contents', 'Home', 'bin', exeName));
          addIfExists(path.join(compDir, platDir, 'jre.bundle', 'Contents', 'Home', 'bin', exeName));
        }
      }
      addIfExists(path.join(compDir, 'bin', exeName));
      if (process.platform === 'darwin') {
        addIfExists(path.join(compDir, 'jre.bundle', 'Contents', 'Home', 'bin', exeName));
      }
    }
  }

  // Scan standard JDK vendor directories per OS
  if (process.platform === 'win32') {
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
      scanSubdirsForJava(root, ['bin', exeName]);
    }
  } else if (process.platform === 'darwin') {
    const jvmRoots = [
      '/Library/Java/JavaVirtualMachines',
      path.join(os.homedir(), 'Library', 'Java', 'JavaVirtualMachines')
    ];
    for (const root of jvmRoots) {
      scanSubdirsForJava(root, ['Contents', 'Home', 'bin', exeName]);
    }
    const brewRoots = ['/opt/homebrew/opt', '/usr/local/opt'];
    for (const root of brewRoots) {
      if (!fs.existsSync(root)) continue;
      try {
        for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
          if (!/^openjdk/i.test(entry.name)) continue;
          addIfExists(path.join(root, entry.name, 'bin', exeName));
          addIfExists(path.join(root, entry.name, 'libexec', 'openjdk.jdk', 'Contents', 'Home', 'bin', exeName));
        }
      } catch {
        // Ignore unreadable Homebrew dir
      }
    }
    addIfExists('/opt/homebrew/bin/java');
    addIfExists('/usr/local/bin/java');
  } else {
    const linuxRoots = [
      '/usr/lib/jvm',
      '/usr/lib64/jvm',
      '/usr/java',
      '/opt/java',
      '/opt/jdk',
      path.join(os.homedir(), '.sdkman', 'candidates', 'java'),
      path.join(os.homedir(), '.local', 'share', 'jdks')
    ];
    for (const root of linuxRoots) {
      scanSubdirsForJava(root, ['bin', exeName]);
    }
  }

  // Scan PATH
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    addIfExists(path.join(dir, exeName));
  }

  return Array.from(candidates);
}

async function scanJavaRuntimes(minecraftDir, customPaths = []) {
  const candidates = collectJavaCandidates(minecraftDir, customPaths);
  const results = await Promise.all(candidates.map((c) => probeJavaExecutable(c)));
  const valid = results.filter(Boolean);
  const preferredArch = process.arch === 'arm64' ? 'arm64' : process.arch === 'x64' ? 'x64' : 'x86';
  valid.sort((a, b) => b.major - a.major || (a.arch === preferredArch ? -1 : b.arch === preferredArch ? 1 : 0));
  return valid;
}

function selectJavaForRequirement(runtimes, requiredMajor = 8, preferredPath = '') {
  if (preferredPath) {
    const exact = runtimes.find((r) => path.resolve(r.path) === path.resolve(preferredPath));
    if (exact) return { found: exact, compatible: true };
  }

  const preferredArch = process.arch === 'arm64' ? 'arm64' : process.arch === 'x64' ? 'x64' : 'x86';
  const native = runtimes.filter((r) => r.arch === preferredArch);
  const x64 = runtimes.filter((r) => r.arch === 'x64');
  const pool = native.length > 0 ? native : x64.length > 0 ? x64 : runtimes;

  const exactMajor = pool.find((r) => r.major === requiredMajor) || runtimes.find((r) => r.major === requiredMajor);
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

  const platformCandidates = getMojangJavaPlatformCandidates();
  let selectedPlatform = '';
  let entries = null;
  for (const key of platformCandidates) {
    const list = manifest[key]?.[component];
    if (Array.isArray(list) && list.length > 0) {
      selectedPlatform = key;
      entries = list;
      break;
    }
  }
  if (!entries) {
    throw new Error(
      `Mojang runtime component "${component}" is unavailable for ${platformCandidates.join(' / ')}. Please install Java manually and select it in Settings.`
    );
  }

  const filesRes = await fetch(entries[0].manifest.url);
  if (!filesRes.ok) throw new Error(`Failed to fetch runtime file list: ${filesRes.status}`);
  const filesJson = await filesRes.json();
  const filesMap = filesJson.files || {};

  const targetBase = path.join(minecraftDir, 'runtime', component, selectedPlatform, component);
  const resolvedBase = path.resolve(targetBase);
  const safeJoin = (relPath) => {
    const full = path.resolve(targetBase, relPath);
    const rel = path.relative(resolvedBase, full);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error(`Unsafe runtime path detected: ${relPath}`);
    }
    return full;
  };
  fs.mkdirSync(targetBase, { recursive: true });

  const dirEntries = Object.entries(filesMap).filter(([, meta]) => meta.type === 'directory');
  const fileEntries = Object.entries(filesMap).filter(([, meta]) => meta.type === 'file');
  const linkEntries = Object.entries(filesMap).filter(([, meta]) => meta.type === 'link');

  for (const [relPath] of dirEntries) {
    fs.mkdirSync(safeJoin(relPath), { recursive: true });
  }

  let completed = 0;
  const total = fileEntries.length;

  await runPool(fileEntries, 12, async ([relPath, meta]) => {
    const dest = safeJoin(relPath);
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

    if (meta.executable) {
      ensureExecutable(dest);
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

  // Create symlinks after files/dirs (required for macOS jre.bundle & POSIX JDKs)
  for (const [relPath, meta] of linkEntries) {
    if (!meta.target) continue;
    try {
      const dest = safeJoin(relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      try {
        const st = fs.lstatSync(dest);
        if (st.isSymbolicLink() || st.isFile()) fs.unlinkSync(dest);
      } catch {
        // Does not exist yet
      }
      fs.symlinkSync(meta.target, dest);
    } catch {
      // Skip unsupported symlinks gracefully
    }
  }

  const exeName = getJavaExeName();
  const exeCandidates =
    process.platform === 'darwin'
      ? [
          path.join(targetBase, 'jre.bundle', 'Contents', 'Home', 'bin', exeName),
          path.join(targetBase, 'bin', exeName)
        ]
      : [path.join(targetBase, 'bin', exeName)];
  const javaExe = exeCandidates.find((p) => fs.existsSync(p)) || exeCandidates[0];
  ensureExecutable(javaExe);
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
