const fs = require('node:fs');
const path = require('node:path');

function readRecentCrashReport(gameDir, startedAtMs) {
  if (!gameDir) return '';
  const dir = path.join(gameDir, 'crash-reports');
  if (!fs.existsSync(dir)) return '';
  try {
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.txt'))
      .map((f) => {
        const p = path.join(dir, f);
        return { p, mtime: fs.statSync(p).mtimeMs };
      })
      .filter((x) => x.mtime >= startedAtMs - 5000)
      .sort((a, b) => b.mtime - a.mtime);
    if (files.length > 0) {
      return fs.readFileSync(files[0].p, 'utf8').slice(0, 12000);
    }
  } catch {
    // Ignore unreadable crash report
  }
  return '';
}

function analyzeCrash({ exitCode, logs = [], gameDir = '', startedAtMs = 0 }) {
  const reportText = readRecentCrashReport(gameDir, startedAtMs);
  const combined = `${logs.slice(-150).join('\n')}\n${reportText}`;
  if (!combined.trim() && exitCode === 0) return null;

  // 1. Missing Fabric / Mod dependency
  const fabricDepMatch =
    combined.match(/Mod '([^']+)'[^\n]*requires[^\n]*'([^']+)'/i) ||
    combined.match(/Could not find required mod:[^\n]*requires\s*\{([^}\s]+)/i) ||
    combined.match(/Missing or unsupported mandatory dependencies:\s*[\r\n]+\s*Mod ID:\s*'([^']+)'/i);

  if (fabricDepMatch) {
    const missingMod = fabricDepMatch[2] || fabricDepMatch[1];
    return {
      code: 'missing-dep',
      title: `Missing required dependency: ${missingMod}`,
      detail: 'One of your installed mods requires this library mod to start.',
      actionType: 'search-mod',
      actionLabel: `Search "${missingMod}"`,
      actionData: { query: missingMod }
    };
  }

  // 2. Java class version mismatch
  const classVerMatch = combined.match(/class file version\s+(\d+)\.\d+/i);
  if (classVerMatch || /UnsupportedClassVersionError/i.test(combined)) {
    const classMajor = classVerMatch ? Number.parseInt(classVerMatch[1], 10) : 0;
    const javaMajor = classMajor ? Math.max(8, classMajor - 44) : 21;
    return {
      code: 'java-mismatch',
      title: `Java version mismatch (needs Java ${javaMajor})`,
      detail: 'The selected Java runtime is incompatible with this Minecraft version or mod.',
      actionType: 'open-settings',
      actionLabel: 'Open Java Settings',
      actionData: { javaMajor }
    };
  }

  // 3. Out of Memory
  if (/java\.lang\.OutOfMemoryError/i.test(combined)) {
    return {
      code: 'oom',
      title: 'Out of memory (OutOfMemoryError)',
      detail: 'Minecraft ran out of allocated heap memory.',
      actionType: 'bump-ram',
      actionLabel: 'Increase RAM (+1 GB)',
      actionData: { addMb: 1024 }
    };
  }

  // 4. Duplicate mods
  const dupMatch = combined.match(/Duplicate mod\s+([a-z0-9_-]+)/i) ||
    combined.match(/Mod ID\s+'([^']+)'\s+from[^\n]*conflicts/i);
  if (dupMatch) {
    return {
      code: 'duplicate-mod',
      title: `Duplicate or conflicting mod: ${dupMatch[1]}`,
      detail: 'Two JARs in your mods folder provide the same mod ID.',
      actionType: 'open-mods',
      actionLabel: 'Manage Mods',
      actionData: { filter: dupMatch[1] }
    };
  }

  // 5. Graphics / GLFW / Driver issue
  if (/GLFW error|Pixel format not accelerated|WGL: The driver does not appear to support OpenGL/i.test(combined)) {
    return {
      code: 'gpu-driver',
      title: 'Graphics / OpenGL initialization failed',
      detail: 'Update your GPU driver or check display scaling / custom resolution settings.',
      actionType: 'open-console',
      actionLabel: 'View Logs',
      actionData: {}
    };
  }

  // 6. Generic non-zero crash
  if (exitCode && exitCode !== 0 && exitCode !== 130 && exitCode !== 143) {
    return {
      code: 'crash',
      title: `Minecraft exited unexpectedly (code ${exitCode})`,
      detail: reportText ? 'A crash report was saved to crash-reports/.' : 'Inspect console output for details.',
      actionType: 'open-console',
      actionLabel: 'Inspect Console',
      actionData: {}
    };
  }

  return null;
}

module.exports = { analyzeCrash, readRecentCrashReport };
