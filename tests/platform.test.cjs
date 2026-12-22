const assert = require('node:assert/strict');
const path = require('node:path');
const {
  getMojangOsName,
  getMojangJavaPlatformCandidates,
  getDefaultMinecraftDir,
  getJavaExeName,
  resolveMacAppBundlePath,
  pickPreferredReleaseAsset,
  isAllowedUpdateFileName,
  escapeDesktopExecArg
} = require('../electron/services/platform.cjs');
const { offlineUuid, mavenToPath, rulesMatch } = require('../electron/services/minecraftEngine.cjs');

// OS name mapping
assert.equal(getMojangOsName('win32'), 'windows');
assert.equal(getMojangOsName('darwin'), 'osx');
assert.equal(getMojangOsName('linux'), 'linux');

// Mojang Java runtime candidates
assert.deepEqual(getMojangJavaPlatformCandidates('win32', 'x64'), ['windows-x64', 'windows-x86']);
assert.deepEqual(getMojangJavaPlatformCandidates('darwin', 'arm64'), ['mac-os-arm64', 'mac-os']);
assert.deepEqual(getMojangJavaPlatformCandidates('darwin', 'x64'), ['mac-os']);
assert.deepEqual(getMojangJavaPlatformCandidates('linux', 'x64'), ['linux']);
assert.deepEqual(getMojangJavaPlatformCandidates('linux', 'ia32'), ['linux-i386']);

// Default Minecraft directory
assert.equal(getDefaultMinecraftDir('linux', {}, '/home/alice'), path.join('/home/alice', '.minecraft'));
assert.equal(
  getDefaultMinecraftDir('darwin', {}, '/Users/alice'),
  path.join('/Users/alice', 'Library', 'Application Support', 'minecraft')
);
assert.equal(
  getDefaultMinecraftDir('win32', { APPDATA: 'C:\\Users\\alice\\AppData\\Roaming' }, 'C:\\Users\\alice'),
  path.join('C:\\Users\\alice\\AppData\\Roaming', '.minecraft')
);

// Java executable name
assert.equal(getJavaExeName('win32'), 'java.exe');
assert.equal(getJavaExeName('darwin'), 'java');
assert.equal(getJavaExeName('linux'), 'java');

// macOS .app bundle resolution
if (process.platform !== 'win32') {
  assert.equal(
    resolveMacAppBundlePath('/Applications/GLaunch.app/Contents/MacOS/GLaunch'),
    '/Applications/GLaunch.app'
  );
} else {
  assert.equal(resolveMacAppBundlePath('C:\\Program Files\\GLaunch\\GLaunch.exe'), null);
}

// Release asset picker across all 3 platforms & architectures
const sampleAssets = [
  { name: 'GLaunch-2.1.0-Setup.exe', browser_download_url: 'https://github.com/a/setup.exe' },
  { name: 'GLaunch-2.1.0-Portable.exe', browser_download_url: 'https://github.com/a/portable.exe' },
  { name: 'GLaunch-2.1.0-macOS-arm64.dmg', browser_download_url: 'https://github.com/a/arm64.dmg' },
  { name: 'GLaunch-2.1.0-macOS-x64.dmg', browser_download_url: 'https://github.com/a/x64.dmg' },
  { name: 'GLaunch-2.1.0-Linux-x86_64.AppImage', browser_download_url: 'https://github.com/a/linux.AppImage' },
  { name: 'GLaunch-2.1.0-Linux-amd64.deb', browser_download_url: 'https://github.com/a/linux.deb' }
];
assert.equal(pickPreferredReleaseAsset(sampleAssets, { platform: 'win32', arch: 'x64', isPortable: false }).name, 'GLaunch-2.1.0-Setup.exe');
assert.equal(pickPreferredReleaseAsset(sampleAssets, { platform: 'win32', arch: 'x64', isPortable: true }).name, 'GLaunch-2.1.0-Portable.exe');
assert.equal(pickPreferredReleaseAsset(sampleAssets, { platform: 'darwin', arch: 'arm64' }).name, 'GLaunch-2.1.0-macOS-arm64.dmg');
assert.equal(pickPreferredReleaseAsset(sampleAssets, { platform: 'darwin', arch: 'x64' }).name, 'GLaunch-2.1.0-macOS-x64.dmg');
assert.equal(pickPreferredReleaseAsset(sampleAssets, { platform: 'linux', arch: 'x64' }).name, 'GLaunch-2.1.0-Linux-x86_64.AppImage');

// Update extension allowlist
assert.equal(isAllowedUpdateFileName('GLaunch-Setup.exe', 'win32'), true);
assert.equal(isAllowedUpdateFileName('GLaunch.dmg', 'win32'), false);
assert.equal(isAllowedUpdateFileName('GLaunch-macOS-arm64.dmg', 'darwin'), true);
assert.equal(isAllowedUpdateFileName('GLaunch-macOS-x64.zip', 'darwin'), true);
assert.equal(isAllowedUpdateFileName('GLaunch-Setup.exe', 'darwin'), false);
assert.equal(isAllowedUpdateFileName('GLaunch-Linux-x86_64.AppImage', 'linux'), true);
assert.equal(isAllowedUpdateFileName('GLaunch-Linux-amd64.deb', 'linux'), true);
assert.equal(isAllowedUpdateFileName('GLaunch-Setup.exe', 'linux'), false);

// Desktop Exec escaping
assert.equal(escapeDesktopExecArg('/opt/My Apps/GLaunch.AppImage'), '"/opt/My Apps/GLaunch.AppImage"');
assert.equal(escapeDesktopExecArg('/home/a$b/g'), '"/home/a\\$b/g"');

// Mojang engine rules matching current host OS
const hostOs = getMojangOsName();
const otherOs = hostOs === 'windows' ? 'linux' : 'windows';
assert.equal(rulesMatch([{ action: 'allow', os: { name: hostOs } }]), true);
assert.equal(rulesMatch([{ action: 'allow', os: { name: otherOs } }]), false);
assert.equal(rulesMatch([{ action: 'allow' }, { action: 'disallow', os: { name: hostOs } }]), false);

// Maven & offline UUID sanity
assert.equal(mavenToPath('org.lwjgl:lwjgl:3.3.3:natives-linux'), 'org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-linux.jar');
assert.equal(offlineUuid('Player'), 'a01e3843-e521-3998-958a-f459800e4d11');

console.log(`ALL CROSS-PLATFORM TESTS PASSED (${process.platform}/${process.arch})`);
