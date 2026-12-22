import React, { useState } from 'react';
import { FolderOpen, RefreshCw, Plus, Download, Palette, ArrowRight } from 'lucide-react';

const MOJANG_RUNTIMES = [
  { major: 8, component: 'jre-legacy', label: 'Java 8 (1.8.9 / Forge)' },
  { major: 17, component: 'java-runtime-gamma', label: 'Java 17 (1.18 – 1.20.4)' },
  { major: 21, component: 'java-runtime-delta', label: 'Java 21 (1.20.5 – 1.21.x)' },
  { major: 25, component: 'java-runtime-epsilon', label: 'Java 25 (26.x)' }
];

export default function SettingsView({
  config,
  runtimes,
  systemRamMb,
  progress,
  updateInfo,
  checkingUpdate,
  installingUpdate,
  onCheckUpdate,
  onInstallUpdate,
  onUpdateConfig,
  onScanJava,
  onPickJava,
  onInstallJavaRuntime,
  onPickDirectory,
  onOpenFolder,
  onCreateShortcut,
  onOpenCustomize
}) {
  const [installingComp, setInstallingComp] = useState('');
  const [shortcutNotice, setShortcutNotice] = useState('');
  const maxSliderRam = Math.min(16384, Math.max(4096, Math.floor(systemRamMb / 1024) * 1024));

  const handleInstallRuntime = async (comp) => {
    setInstallingComp(comp);
    try {
      await onInstallJavaRuntime(comp);
    } finally {
      setInstallingComp('');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-8">
      <div className="max-w-2xl space-y-8 pb-8">
        <div className="border-b border-white/[0.08] pb-4 flex items-end justify-between gap-4">
          <div>
            <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
              Configuration
            </div>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-zinc-50">
              Settings
            </h2>
          </div>
          <span className="font-mono text-[10.5px] tracking-[0.12em] text-zinc-500 uppercase">
            GLaunch v{updateInfo?.currentVersion || '2.0.0'} · Made by Gbites
          </span>
        </div>

        {/* Visual Customization shortcut */}
        {onOpenCustomize && (
          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/[0.08] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-[5px] accent-bg-soft border accent-border flex items-center justify-center shrink-0">
                <Palette className="w-4 h-4 accent-text" />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-zinc-100">
                  Backgrounds, Wallpapers &amp; Appearance
                </div>
                <div className="text-[11.5px] text-zinc-500 truncate">
                  Moved to the dedicated Customize Studio tab in the left navigation bar
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenCustomize}
              className="px-3.5 py-2 rounded-[4px] border border-white/[0.1] hover:border-white/[0.22] text-xs font-medium text-zinc-100 flex items-center gap-1.5 shrink-0"
            >
              <span>Customize</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Memory & JVM */}
        <section className="space-y-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            Memory & JVM
          </div>

          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/[0.08] space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[13px] font-medium text-zinc-100">Allocated Memory</div>
                <div className="text-[11.5px] text-zinc-500">
                  System detected: {(systemRamMb / 1024).toFixed(1)} GB
                </div>
              </div>
              <div className="font-mono text-[14px] text-zinc-100 tabular-nums">
                {(config.ramMb / 1024).toFixed(1)} GB{' '}
                <span className="text-zinc-500 text-[11px]">({config.ramMb} MB)</span>
              </div>
            </div>

            <input
              type="range"
              min={512}
              max={maxSliderRam}
              step={512}
              value={config.ramMb}
              onChange={(e) => onUpdateConfig({ ramMb: Number.parseInt(e.target.value, 10) })}
              className="w-full swiss-slider"
            />

            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-4">
              <div>
                <div className="text-[13px] font-medium text-zinc-100">GC Tuning Preset</div>
                <div className="text-[11.5px] text-zinc-500">
                  G1GC reduces frame hitches on modern & modded versions
                </div>
              </div>
              <div className="flex items-center gap-1 bg-[#09090B] p-1 rounded-[4px] border border-white/[0.08]">
                {[
                  { id: 'g1gc', label: 'G1GC' },
                  { id: 'clean', label: 'Minimal' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateConfig({ jvmPreset: opt.id })}
                    className={`px-2.5 py-1 rounded-[3px] text-[11.5px] font-medium transition-colors ${config.jvmPreset === opt.id
                      ? 'accent-bg'
                      : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.06]">
              <label className="block text-[12px] font-medium text-zinc-200 mb-1.5">
                Custom JVM Flags
              </label>
              <input
                type="text"
                value={config.customJvmArgs || ''}
                onChange={(e) => onUpdateConfig({ customJvmArgs: e.target.value })}
                placeholder="-XX:+UnlockExperimentalVMOptions ..."
                className="w-full bg-[#09090B] border border-white/10 rounded-[4px] px-3 py-2 text-[12px] font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
              />
            </div>
          </div>
        </section>

        {/* Java Runtimes */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
              Java Runtimes
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onScanJava}
                className="px-2.5 py-1 rounded-[4px] border border-white/[0.08] text-[11.5px] text-zinc-300 hover:bg-white/[0.04] flex items-center gap-1.5"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Rescan</span>
              </button>
              <button
                type="button"
                onClick={onPickJava}
                className="px-2.5 py-1 rounded-[4px] border border-white/[0.08] text-[11.5px] text-zinc-300 hover:bg-white/[0.04] flex items-center gap-1.5"
              >
                <Plus className="w-3 h-3" />
                <span>{window.glaunch?.platform === 'win32' || !window.glaunch?.platform ? 'Add java.exe' : 'Add java'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-[6px] bg-[#111113] border border-white/[0.08] divide-y divide-white/[0.06]">
            {runtimes.map((r) => (
              <div key={r.path} className="px-4 py-2.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] font-medium text-zinc-100">
                      Java {r.major}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {r.rawVersion} · {r.vendor} ({r.arch})
                    </span>
                  </div>
                  <div className="font-mono text-[10.5px] text-zinc-500 truncate mt-0.5">
                    {r.path}
                  </div>
                </div>
              </div>
            ))}
            {runtimes.length === 0 && (
              <div className="px-4 py-4 text-xs text-zinc-500">
                No Java runtimes detected locally.
              </div>
            )}
          </div>

          {/* Quick Official Mojang Runtime Installer */}
          <div className="flex flex-wrap gap-2">
            {MOJANG_RUNTIMES.map((rt) => {
              const hasMajor = runtimes.some((r) => r.major === rt.major);
              if (hasMajor) return null;
              const isBusy = installingComp === rt.component;
              return (
                <button
                  key={rt.component}
                  type="button"
                  disabled={Boolean(installingComp)}
                  onClick={() => handleInstallRuntime(rt.component)}
                  className="px-3 py-1.5 rounded-[4px] border border-white/10 bg-[#111113] hover:bg-white/[0.05] text-[11.5px] text-zinc-300 flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Download className="w-3 h-3" />
                  <span>
                    {isBusy
                      ? `Installing ${rt.component} (${progress?.percent ?? 0}%)`
                      : `Install ${rt.label}`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Window & Behavior */}
        <section className="space-y-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            Window & Behavior
          </div>

          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/[0.08] space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[13px] font-medium text-zinc-100">On Game Launch</div>
                <div className="text-[11.5px] text-zinc-500">
                  Control GLaunch window visibility while playing
                </div>
              </div>
              <select
                value={config.launchBehavior || 'minimize'}
                onChange={(e) => onUpdateConfig({ launchBehavior: e.target.value })}
                className="bg-[#09090B] border border-white/10 rounded-[4px] px-3 py-1.5 text-[12px] text-zinc-100 focus:outline-none"
              >
                <option value="minimize">Minimize to taskbar</option>
                <option value="hide">Hide until game closes</option>
                <option value="tray">Tray mode (lowest RAM while playing)</option>
                <option value="keep">Keep open</option>
              </select>
            </div>

            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-4">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(config.useCustomResolution)}
                  onChange={(e) => onUpdateConfig({ useCustomResolution: e.target.checked })}
                  className="accent-white"
                />
                <span className="text-[13px] font-medium text-zinc-100">
                  Custom Game Resolution
                </span>
              </label>
              <div className="flex items-center gap-2 font-mono text-[12px]">
                <input
                  type="number"
                  disabled={!config.useCustomResolution}
                  value={config.customWidth || 1280}
                  onChange={(e) =>
                    onUpdateConfig({ customWidth: Number.parseInt(e.target.value, 10) || 1280 })
                  }
                  className="w-20 bg-[#09090B] border border-white/10 rounded-[4px] px-2 py-1 text-zinc-100 disabled:opacity-40"
                />
                <span className="text-zinc-500">×</span>
                <input
                  type="number"
                  disabled={!config.useCustomResolution}
                  value={config.customHeight || 720}
                  onChange={(e) =>
                    onUpdateConfig({ customHeight: Number.parseInt(e.target.value, 10) || 720 })
                  }
                  className="w-20 bg-[#09090B] border border-white/10 rounded-[4px] px-2 py-1 text-zinc-100 disabled:opacity-40"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Directories */}
        <section className="space-y-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            Directories
          </div>

          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/[0.08] space-y-3">
            {[
              { key: 'minecraftDir', label: 'Minecraft Data Directory (.minecraft)' }
            ].map((item) => (
              <div key={item.key} className="space-y-1">
                <div className="text-[12px] font-medium text-zinc-300">{item.label}</div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={config[item.key] || ''}
                    onChange={(e) => onUpdateConfig({ [item.key]: e.target.value })}
                    className="flex-1 bg-[#09090B] border border-white/10 rounded-[4px] px-3 py-1.5 font-mono text-[11.5px] text-zinc-200 focus:outline-none focus:border-white/30"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const picked = await onPickDirectory(config[item.key]);
                      if (picked) onUpdateConfig({ [item.key]: picked });
                    }}
                    className="px-3 py-1.5 rounded-[4px] border border-white/10 text-[11.5px] text-zinc-300 hover:bg-white/[0.04]"
                  >
                    Browse
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFolder(config[item.key])}
                    title="Open folder"
                    className="p-1.5 rounded-[4px] border border-white/10 text-zinc-400 hover:text-zinc-100"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Shortcuts */}
        <section className="space-y-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            {window.glaunch?.platform === 'darwin'
              ? 'Desktop & Applications'
              : window.glaunch?.platform === 'linux'
                ? 'Desktop & App Menu'
                : 'Desktop & Start Menu'}
          </div>

          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/[0.08] flex items-center justify-between gap-4">
            <div>
              <div className="text-[13px] font-medium text-zinc-100">
                {window.glaunch?.platform === 'darwin'
                  ? 'macOS Shortcuts'
                  : window.glaunch?.platform === 'linux'
                    ? 'Linux Desktop Entry'
                    : 'Windows Shortcuts'}
              </div>
              <div className="text-[11.5px] text-zinc-500">
                {shortcutNotice ||
                  (window.glaunch?.platform === 'darwin'
                    ? 'Add a GLaunch shortcut to your Desktop or Applications folder'
                    : window.glaunch?.platform === 'linux'
                      ? 'Create a .desktop launcher icon on your Desktop or App Menu'
                      : 'Pin GLaunch with its icon to your Desktop or Start Menu')}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const p = await onCreateShortcut('desktop');
                    if (p) setShortcutNotice('Desktop shortcut created.');
                  } catch (err) {
                    setShortcutNotice(err?.message || 'Could not create shortcut.');
                  }
                }}
                className="px-3 py-1.5 rounded-[4px] border border-white/10 text-[11.5px] text-zinc-200 hover:bg-white/[0.05]"
              >
                Pin to Desktop
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const p = await onCreateShortcut('startmenu');
                    if (p) {
                      setShortcutNotice(
                        window.glaunch?.platform === 'darwin'
                          ? 'Applications shortcut created.'
                          : window.glaunch?.platform === 'linux'
                            ? 'App Menu entry created.'
                            : 'Start Menu shortcut created.'
                      );
                    }
                  } catch (err) {
                    setShortcutNotice(err?.message || 'Could not create shortcut.');
                  }
                }}
                className="px-3 py-1.5 rounded-[4px] border border-white/10 text-[11.5px] text-zinc-200 hover:bg-white/[0.05]"
              >
                {window.glaunch?.platform === 'darwin'
                  ? 'Applications'
                  : window.glaunch?.platform === 'linux'
                    ? 'App Menu'
                    : 'Start Menu'}
              </button>
            </div>
          </div>
        </section>

        {/* App Updates */}
        <section className="space-y-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            Launcher Updates
          </div>

          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[13px] font-medium text-zinc-100">
                  {updateInfo?.hasUpdate
                    ? `Update Available: v${updateInfo.latestVersion}`
                    : `GLaunch v${updateInfo?.currentVersion || '2.0.0'}`}
                </div>
                <div className="text-[11.5px] text-zinc-500">
                  {installingUpdate && progress?.stage === 'update'
                    ? progress.message
                    : updateInfo?.hasUpdate
                      ? updateInfo.asset
                        ? `Ready for 1-click install (${updateInfo.asset.name}${updateInfo.asset.size ? `, ${(updateInfo.asset.size / (1024 * 1024)).toFixed(1)} MB` : ''}).`
                        : 'A newer release is published on GitHub.'
                      : updateInfo?.error
                        ? 'Could not reach GitHub Releases right now.'
                        : updateInfo?.checkedManually
                          ? `Up to date — running latest release (v${updateInfo.currentVersion || '2.0.0'}).`
                          : 'Checks github.com/Gbites/GLaunch and installs updates in 1 click.'}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {updateInfo?.hasUpdate && (
                  <>
                    <button
                      type="button"
                      disabled={installingUpdate}
                      onClick={onInstallUpdate}
                      className="px-3 py-1.5 rounded-[4px] accent-bg text-[11.5px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {installingUpdate
                          ? `Downloading ${progress?.stage === 'update' ? `${progress.percent ?? 0}%` : '...'}`
                          : updateInfo.asset?.isSetup
                            ? 'Install Update'
                            : updateInfo.asset
                              ? `Download ${updateInfo.asset.name?.match(/\.(dmg|zip|AppImage|deb|exe)$/i)?.[0] || 'Update'}`
                              : 'Open Release'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.glaunch.openExternal(updateInfo.releaseUrl)}
                      className="px-2.5 py-1.5 rounded-[4px] border border-white/10 text-[11.5px] text-zinc-300 hover:bg-white/[0.05]"
                    >
                      Release Notes
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={checkingUpdate || installingUpdate}
                  onClick={onCheckUpdate}
                  className="px-3 py-1.5 rounded-[4px] border border-white/10 text-[11.5px] text-zinc-200 hover:bg-white/[0.05] disabled:opacity-50"
                >
                  {checkingUpdate ? 'Checking...' : 'Check Updates'}
                </button>
              </div>
            </div>
            {installingUpdate && progress?.stage === 'update' && (
              <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className="h-full accent-bar transition-all duration-150"
                  style={{ width: `${Math.max(4, Math.min(100, progress.percent || 0))}%` }}
                />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
