const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

function getMojangOsName(platform = process.platform) {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'osx';
  return 'linux';
}

function getMojangJavaPlatformCandidates(platform = process.platform, arch = process.arch) {
  if (platform === 'win32') {
    if (arch === 'arm64') return ['windows-arm64', 'windows-x64', 'windows-x86'];
    if (arch === 'ia32') return ['windows-x86'];
    return ['windows-x64', 'windows-x86'];
  }
  if (platform === 'darwin') {
    // Legacy Java 8 (jre-legacy) is only published under mac-os (x64, runs via Rosetta 2 on Apple Silicon)
    if (arch === 'arm64') return ['mac-os-arm64', 'mac-os'];
    return ['mac-os'];
  }
  if (arch === 'ia32') return ['linux-i386'];
  return ['linux'];
}

function getDefaultMinecraftDir(platform = process.platform, env = process.env, homeDir = os.homedir()) {
  if (platform === 'win32') {
    return path.join(env.APPDATA || path.join(homeDir, 'AppData', 'Roaming'), '.minecraft');
  }
  if (platform === 'darwin') {
    return path.join(homeDir, 'Library', 'Application Support', 'minecraft');
  }
  return path.join(homeDir, '.minecraft');
}

function getJavaExeName(platform = process.platform) {
  return platform === 'win32' ? 'java.exe' : 'java';
}

function killProcessTree(child) {
  if (!child?.pid) return false;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    return true;
  }
  try {
    // Negative PID kills the entire detached process group on POSIX
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      return false;
    }
  }
  const timer = setTimeout(() => {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        // Already exited
      }
    }
  }, 1500);
  if (typeof timer.unref === 'function') timer.unref();
  return true;
}

function resolveMacAppBundlePath(execPath = process.execPath) {
  const normalized = path.resolve(execPath);
  const parts = normalized.split(path.sep);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (parts[i].endsWith('.app')) {
      return parts.slice(0, i + 1).join(path.sep) || path.sep;
    }
  }
  return null;
}

function pickPreferredReleaseAsset(assets = [], { platform = process.platform, arch = process.arch, isPortable = false } = {}) {
  const list = Array.isArray(assets) ? assets : [];
  if (platform === 'win32') {
    return isPortable
      ? list.find((a) => /portable\.exe$/i.test(a.name || '')) || list.find((a) => /setup\.exe$/i.test(a.name || ''))
      : list.find((a) => /setup\.exe$/i.test(a.name || '')) || list.find((a) => /\.exe$/i.test(a.name || ''));
  }
  if (platform === 'darwin') {
    const dmgs = list.filter((a) => /\.dmg$/i.test(a.name || ''));
    const zips = list.filter((a) => /mac.*\.zip$/i.test(a.name || '') || /darwin.*\.zip$/i.test(a.name || ''));
    const matchArch = (items) => {
      if (arch === 'arm64') {
        return (
          items.find((a) => /arm64|aarch64/i.test(a.name || '')) ||
          items.find((a) => !/x64|x86_64|amd64|intel/i.test(a.name || '')) ||
          null
        );
      }
      return (
        items.find((a) => /x64|x86_64|amd64|intel/i.test(a.name || '')) ||
        items.find((a) => !/arm64|aarch64/i.test(a.name || '')) ||
        null
      );
    };
    return matchArch(dmgs) || matchArch(zips) || null;
  }
  // Linux
  const appImages = list.filter((a) => /\.AppImage$/i.test(a.name || ''));
  const debs = list.filter((a) => /\.deb$/i.test(a.name || ''));
  const matchLinuxArch = (items) => {
    if (arch === 'arm64') {
      return items.find((a) => /arm64|aarch64/i.test(a.name || '')) || null;
    }
    return (
      items.find((a) => /x86_64|x64|amd64/i.test(a.name || '')) ||
      items.find((a) => !/arm64|aarch64/i.test(a.name || '')) ||
      null
    );
  };
  return matchLinuxArch(appImages) || matchLinuxArch(debs) || null;
}

function isAllowedUpdateFileName(fileName, platform = process.platform) {
  const lower = String(fileName || '').toLowerCase();
  if (platform === 'win32') return lower.endsWith('.exe');
  if (platform === 'darwin') return lower.endsWith('.dmg') || lower.endsWith('.zip');
  return lower.endsWith('.appimage') || lower.endsWith('.deb') || lower.endsWith('.tar.gz');
}

function escapeDesktopExecArg(filePath) {
  const str = String(filePath || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$').replace(/`/g, '\\`');
  return `"${str}"`;
}

function ensureExecutable(filePath) {
  if (process.platform === 'win32') return;
  try {
    fs.chmodSync(filePath, 0o755);
  } catch {
    // Ignore chmod errors on read-only mounts
  }
}

module.exports = {
  getMojangOsName,
  getMojangJavaPlatformCandidates,
  getDefaultMinecraftDir,
  getJavaExeName,
  killProcessTree,
  resolveMacAppBundlePath,
  pickPreferredReleaseAsset,
  isAllowedUpdateFileName,
  escapeDesktopExecArg,
  ensureExecutable
};
