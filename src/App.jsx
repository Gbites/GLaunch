import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import TitleBar from './components/TitleBar';
import Sidebar from './components/Sidebar';
import PlayView from './components/PlayView';
import ClickPulse from './components/ClickPulse';
import BackdropLayer from './components/BackdropLayer';
import { clearTextureCache } from './utils/textureLoader';
import { useAppearance } from './utils/appearance';
import { joinPath } from './utils/pathJoin';

const VersionsView = lazy(() => import('./components/VersionsView'));
const ModsView = lazy(() => import('./components/ModsView'));
const CustomizeView = lazy(() => import('./components/CustomizeView'));
const SettingsView = lazy(() => import('./components/SettingsView'));
const ConsoleDrawer = lazy(() => import('./components/ConsoleDrawer'));
const SkinModal = lazy(() => import('./components/SkinModal'));

const MAX_LOG_LINES = 200;

export default function App() {
  const { appearance } = useAppearance();
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState('play');
  const [isMaximized, setIsMaximized] = useState(false);
  const [status, setStatus] = useState('idle');
  const [progress, setProgress] = useState(null);
  const [logs, setLogs] = useState([]);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [crashReport, setCrashReport] = useState(null);
  const [modsInitialQuery, setModsInitialQuery] = useState('');
  const [modsInitialSubTab, setModsInitialSubTab] = useState('browse');
  const [modsInitialTargetId, setModsInitialTargetId] = useState('');
  const [skinAccount, setSkinAccount] = useState(null);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);

  const logBufferRef = useRef([]);
  const consoleOpenRef = useRef(false);
  const logFlushTimerRef = useRef(0);

  useEffect(() => {
    consoleOpenRef.current = consoleOpen;
    if (consoleOpen) {
      setLogs([...logBufferRef.current]);
    } else {
      // Drop React log array reference while drawer is closed
      setLogs([]);
    }
  }, [consoleOpen]);

  useEffect(() => {
    window.glaunch.getState().then((initial) => {
      setState(initial);
      setStatus(initial.status || 'idle');
    });
    window.glaunch.isMaximized().then(setIsMaximized);
    window.glaunch.checkAppUpdate?.().then(setUpdateInfo).catch(() => { });

    const offProgress = window.glaunch.onProgress((prog) => setProgress(prog));
    const offLog = window.glaunch.onLog((line) => {
      const buf = logBufferRef.current;
      buf.push(line);
      if (buf.length > MAX_LOG_LINES) {
        buf.splice(0, buf.length - MAX_LOG_LINES);
      }
      if (consoleOpenRef.current && !logFlushTimerRef.current) {
        logFlushTimerRef.current = window.setTimeout(() => {
          logFlushTimerRef.current = 0;
          if (consoleOpenRef.current) {
            setLogs([...logBufferRef.current]);
          }
        }, 80);
      }
    });
    const offStatus = window.glaunch.onStatus((st) => {
      setStatus(st.status);
      if (st.status === 'idle') setProgress(null);
      if (st.error) {
        setErrorBanner(st.error);
        setConsoleOpen(true);
      }
      if (st.crashReport) {
        setCrashReport(st.crashReport);
      }
      window.glaunch.getState().then(setState);
    });
    const offWin = window.glaunch.onWindowState(setIsMaximized);
    const offTrim = window.glaunch.onTrimMemory?.(() => clearTextureCache());

    return () => {
      if (logFlushTimerRef.current) clearTimeout(logFlushTimerRef.current);
      offProgress();
      offLog();
      offStatus();
      offWin();
      offTrim?.();
    };
  }, []);

  if (!state) {
    return (
      <div className="h-screen w-screen bg-[#09090B] flex items-center justify-center font-mono text-xs tracking-[0.2em] text-zinc-500 uppercase">
        Loading GLaunch...
      </div>
    );
  }

  const updateConfig = async (patch) => {
    const next = await window.glaunch.updateConfig(patch);
    setState(next);
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const info = await window.glaunch.checkAppUpdate?.();
      if (info) setUpdateInfo({ ...info, checkedManually: true });
    } catch (err) {
      setErrorBanner(err.message || 'Could not check GitHub Releases for updates.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo?.asset?.url) {
      window.glaunch.openExternal?.(updateInfo?.releaseUrl || 'https://github.com/Gbites/GLaunch/releases/latest');
      return;
    }
    setInstallingUpdate(true);
    setErrorBanner('');
    try {
      await window.glaunch.installAppUpdate?.({
        url: updateInfo.asset.url,
        fileName: updateInfo.asset.name
      });
    } catch (err) {
      setErrorBanner(err.message || 'Failed downloading update.');
    } finally {
      setInstallingUpdate(false);
    }
  };

  const buildDebugReport = async () => {
    const selectedId = state?.config?.selectedVersionId;
    const inst = (state?.instances || []).find((i) => i.id === selectedId);
    const ver = inst
      ? (state?.versions || []).find((v) => v.id === inst.versionId)
      : (state?.versions || []).find((v) => v.id === selectedId);
    const gDir = inst?.gameDir || state?.config?.minecraftDir || '';
    let mods = [];
    try {
      if (gDir) mods = await window.glaunch.listInstalledContent({ targetDir: joinPath(gDir, 'mods'), projectType: 'mod' });
    } catch { }
    return [
      `=== GLaunch Support Bundle ===`,
      `App Version: v${updateInfo?.currentVersion || '2.0.0'}`,
      `OS: ${window.glaunch?.platform || 'unknown'} (${window.glaunch?.arch || 'unknown'})`,
      `Profile: ${inst?.name || ver?.name || 'None'} (${inst ? 'Instance' : 'Version'})`,
      `Minecraft: ${inst?.mcVersion || ver?.mcVersion || '?'} | Loader: ${inst?.loader || ver?.loader || '?'}`,
      `RAM: ${inst?.ramMb || state?.config?.ramMb || 4096} MB | System RAM: ${state?.systemRamMb || '?'} MB`,
      `Mods (${mods.length}): ${mods.slice(0, 35).map((m) => `${m.fileName}${m.enabled ? '' : ' [disabled]'}`).join(', ') || 'None'}`,
      ``,
      `--- Recent Console Logs (last 50) ---`,
      ...logBufferRef.current.slice(-50)
    ].join('\n');
  };

  const handleLaunch = async (versionId, quickPlay = null) => {
    setErrorBanner('');
    setCrashReport(null);
    logBufferRef.current = [];
    setLogs([]);
    try {
      const res = await window.glaunch.launch({ versionId, quickPlay });
      if (res?.state) setState(res.state);
    } catch (err) {
      setErrorBanner(err.message || 'Failed to launch game.');
      setConsoleOpen(true);
    }
  };

  const handleInstallRemote = async (payload) => {
    setErrorBanner('');
    try {
      const res = await window.glaunch.installVersion(payload);
      if (res?.state) setState(res.state);
    } catch (err) {
      setErrorBanner(err.message || 'Installation failed.');
      setConsoleOpen(true);
    }
  };

  const handleDeleteVersion = async (versionId) => {
    const next = await window.glaunch.deleteVersion(versionId);
    setState(next);
  };

  const handleCreateInstance = async (payload) => {
    setErrorBanner('');
    try {
      const next = await window.glaunch.createInstance(payload);
      setState(next);
      setActiveTab('play');
    } catch (err) {
      setErrorBanner(err.message || 'Failed to create instance.');
    }
  };

  const handleUpdateInstance = async (id, patch) => {
    try {
      const next = await window.glaunch.updateInstance({ id, patch });
      setState(next);
    } catch (err) {
      setErrorBanner(err.message || 'Failed to update instance.');
    }
  };

  const handleDeleteInstance = async (id, deleteFiles) => {
    try {
      const next = await window.glaunch.deleteInstance({ id, deleteFiles });
      setState(next);
    } catch (err) {
      setErrorBanner(err.message || 'Failed to delete instance.');
    }
  };

  const handleImportMrpack = async () => {
    setErrorBanner('');
    try {
      const res = await window.glaunch.importMrpack();
      if (res?.state) {
        setState(res.state);
        setActiveTab('play');
      }
    } catch (err) {
      setErrorBanner(err.message || 'Failed importing .mrpack');
    }
  };

  const handleCrashAction = async (report) => {
    setCrashReport(null);
    switch (report.actionType) {
      case 'search-mod':
        setModsInitialQuery(report.actionData?.query || '');
        setModsInitialSubTab('browse');
        setActiveTab('mods');
        break;
      case 'open-mods':
        setModsInitialSubTab('installed');
        setActiveTab('mods');
        break;
      case 'open-settings':
        setActiveTab('settings');
        break;
      case 'bump-ram': {
        const nextRam = Math.min(16384, (state.config.ramMb || 2048) + (report.actionData?.addMb || 1024));
        await updateConfig({ ramMb: nextRam });
        break;
      }
      case 'open-console':
      default:
        setConsoleOpen(true);
        break;
    }
  };

  const handleLoginMicrosoft = async () => {
    setErrorBanner('');
    setAuthLoading(true);
    try {
      const next = await window.glaunch.loginMicrosoft();
      setState(next);
      return true;
    } catch (err) {
      if (!/cancelled/i.test(err.message || '')) {
        setErrorBanner(err.message || 'Microsoft sign-in failed.');
      }
      return false;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSwitchAccount = async (accountId) => {
    const next = await window.glaunch.switchAccount(accountId);
    setState(next);
  };

  const handleAddOfflineAccount = async (username) => {
    const next = await window.glaunch.addOfflineAccount(username);
    setState(next);
  };

  const handleRemoveAccount = async (accountId) => {
    const next = await window.glaunch.removeAccount(accountId);
    setState(next);
  };

  return (
    <div className="relative h-screen w-screen flex flex-col bg-[#09090B] text-[#FAFAFA] border border-white/[0.08] overflow-hidden">
      <BackdropLayer appearance={appearance} />
      <div className="relative z-10 flex-1 flex flex-col min-h-0">
        {!appearance.reducedMotion && <ClickPulse />}
        <TitleBar
          status={status}
          isMaximized={isMaximized}
          updateInfo={updateInfo}
          onOpenUpdate={() => setActiveTab('settings')}
          onToggleMaximize={async () => {
            const max = await window.glaunch.maximize();
            setIsMaximized(max);
          }}
        />

        {errorBanner && (
          <div className="px-4 py-2 bg-red-500/10 border-b border-red-500/30 flex items-center justify-between text-xs text-red-300 shrink-0">
            <span className="truncate">{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner('')}
              className="ml-4 font-mono text-[10px] uppercase tracking-wider text-red-400 hover:text-red-200"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="flex-1 flex min-h-0">
          <Sidebar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            config={state.config}
            instances={state.instances}
            versions={state.versions}
            authLoading={authLoading}
            onSelectVersion={(id) => updateConfig({ selectedVersionId: id })}
            onLoginMicrosoft={handleLoginMicrosoft}
            onSwitchAccount={handleSwitchAccount}
            onAddOfflineAccount={handleAddOfflineAccount}
            onRemoveAccount={handleRemoveAccount}
            onOpenSkinModal={(acc) => setSkinAccount(acc)}
          />

          <main className="flex-1 flex flex-col min-w-0 bg-transparent">
            <div key={activeTab} className="flex-1 flex flex-col min-h-0 animate-view-enter">
            {activeTab === 'play' && (
              <PlayView
                config={state.config}
                instances={state.instances}
                versions={state.versions}
                runtimes={state.runtimes}
                status={status}
                progress={progress}
                consoleOpen={consoleOpen}
                crashReport={crashReport}
                onDismissCrash={() => setCrashReport(null)}
                onCrashAction={handleCrashAction}
                onToggleConsole={() => setConsoleOpen((o) => !o)}
                onSelectVersion={(id) => updateConfig({ selectedVersionId: id })}
                onLaunch={handleLaunch}
                onKill={() => window.glaunch.kill()}
                onUpdateConfig={updateConfig}
                onCreateInstance={handleCreateInstance}
                onUpdateInstance={handleUpdateInstance}
                onDeleteInstance={handleDeleteInstance}
                onExportInstance={(id) => window.glaunch.exportInstance(id)}
                onPickInstanceIcon={() => window.glaunch.pickInstanceIcon()}
                onOpenMods={(profileId, subTab = 'browse') => {
                  setModsInitialTargetId(profileId);
                  setModsInitialSubTab(subTab);
                  setActiveTab('mods');
                }}
                onOpenFolder={(p) => window.glaunch.openFolder(p)}
              />
            )}

            {activeTab !== 'play' && (
              <Suspense fallback={null}>
                {activeTab === 'versions' && (
                  <VersionsView
                    config={state.config}
                    versions={state.versions}
                    status={status}
                    progress={progress}
                    onSelectAndLaunch={(id) => {
                      updateConfig({ selectedVersionId: id });
                      setActiveTab('play');
                      handleLaunch(id);
                    }}
                    onInstallRemote={handleInstallRemote}
                    onDeleteVersion={handleDeleteVersion}
                    onCreateInstanceFromVersion={(ver) =>
                      handleCreateInstance({
                        name: `${ver.name} Instance`,
                        versionId: ver.id
                      })
                    }
                    onImportMrpack={handleImportMrpack}
                    onUpdateConfig={updateConfig}
                    onOpenFolder={(p) => window.glaunch.openFolder(p)}
                  />
                )}

                {activeTab === 'mods' && (
                  <ModsView
                    config={state.config}
                    instances={state.instances}
                    versions={state.versions}
                    progress={progress}
                    initialQuery={modsInitialQuery}
                    initialSubTab={modsInitialSubTab}
                    initialTargetId={modsInitialTargetId}
                    onClearInitialQuery={() => setModsInitialQuery('')}
                    onClearInitialTarget={() => setModsInitialTargetId('')}
                    onStateUpdated={setState}
                    onOpenFolder={(p) => window.glaunch.openFolder(p)}
                    onJumpToPlay={() => setActiveTab('play')}
                  />
                )}

                {activeTab === 'customize' && <CustomizeView />}

                {activeTab === 'settings' && (
                  <SettingsView
                    config={state.config}
                    runtimes={state.runtimes}
                    systemRamMb={state.systemRamMb}
                    progress={progress}
                    updateInfo={updateInfo}
                    checkingUpdate={checkingUpdate}
                    installingUpdate={installingUpdate}
                    onCheckUpdate={handleCheckUpdate}
                    onInstallUpdate={handleInstallUpdate}
                    onUpdateConfig={updateConfig}
                    onScanJava={async () => {
                      await window.glaunch.scanJava();
                      setState(await window.glaunch.getState());
                    }}
                    onPickJava={async () => {
                      try {
                        const next = await window.glaunch.pickJava();
                        if (next) setState(next);
                      } catch (err) {
                        setErrorBanner(err.message);
                      }
                    }}
                    onInstallJavaRuntime={async (comp) => {
                      try {
                        const next = await window.glaunch.installJavaRuntime(comp);
                        setState(next);
                      } catch (err) {
                        setErrorBanner(err.message);
                      }
                    }}
                    onPickDirectory={(def) => window.glaunch.pickDirectory(def)}
                    onOpenFolder={(p) => window.glaunch.openFolder(p)}
                    onCreateShortcut={(loc) => window.glaunch.createShortcut(loc)}
                    onOpenCustomize={() => setActiveTab('customize')}
                  />
                )}
              </Suspense>
            )}
          </div>

          {consoleOpen && (
            <Suspense fallback={null}>
              <ConsoleDrawer
                open={consoleOpen}
                logs={logs}
                onCopyDebugReport={buildDebugReport}
                onClear={() => {
                  logBufferRef.current = [];
                  setLogs([]);
                }}
                onClose={() => setConsoleOpen(false)}
              />
            </Suspense>
          )}
        </main>
      </div>

      {skinAccount && (
        <Suspense fallback={null}>
          <SkinModal
            account={skinAccount}
            savedSkins={state.config.savedSkins || []}
            onClose={() => setSkinAccount(null)}
            onStateUpdated={setState}
          />
        </Suspense>
      )}
      </div>
    </div>
  );
}
