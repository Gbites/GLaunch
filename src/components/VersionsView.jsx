import React, { useState, useMemo, useEffect } from 'react';
import {
  Play,
  Download,
  FolderOpen,
  Trash2,
  Search,
  Pin,
  RefreshCw,
  Check,
  FileArchive,
  Plus
} from 'lucide-react';
import { useAppearance } from '../utils/appearance';
import { getListContainerClass, getListItemClass } from '../utils/listLayout';
import ListLayoutSwitcher from './ListLayoutSwitcher';

export default function VersionsView({
  config,
  versions,
  status,
  progress,
  onSelectAndLaunch,
  onInstallRemote,
  onDeleteVersion,
  onCreateInstanceFromVersion,
  onImportMrpack,
  onUpdateConfig,
  onOpenFolder
}) {
  const { appearance } = useAppearance();
  const listStyle = appearance.listStyle || 'compact';
  const isBlock = listStyle === 'card' || listStyle === 'grid';
  const isLarge = listStyle === 'expanded';

  const [subTab, setSubTab] = useState('installed'); // 'installed' | 'remote'
  const [filter, setFilter] = useState('all'); // 'all' | 'modded' | 'release' | 'snapshot'
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [remoteData, setRemoteData] = useState(null);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState('');
  const [remoteLoader, setRemoteLoader] = useState('vanilla'); // 'vanilla' | 'fabric' | 'quilt' | 'neoforge' | 'forge'
  const [installingId, setInstallingId] = useState('');

  const loadRemote = async () => {
    setRemoteLoading(true);
    setRemoteError('');
    try {
      const data = await window.glaunch.fetchRemoteVersions();
      setRemoteData(data);
    } catch (err) {
      setRemoteError(err.message || 'Failed to fetch Mojang version manifest.');
    } finally {
      setRemoteLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'remote' && !remoteData && !remoteLoading) {
      loadRemote();
    }
  }, [subTab]);

  const installedFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return versions.filter((v) => {
      if (filter === 'modded' && !['fabric', 'quilt', 'optifine', 'forge'].includes(v.kind)) {
        return false;
      }
      if (filter === 'release' && v.kind !== 'release') return false;
      if (filter === 'snapshot' && v.kind !== 'snapshot') return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.mcVersion.toLowerCase().includes(q) ||
        v.loader.toLowerCase().includes(q)
      );
    });
  }, [versions, filter, search]);

  const remoteFiltered = useMemo(() => {
    if (!remoteData?.versions) return [];
    const q = search.trim().toLowerCase();
    return remoteData.versions
      .filter((v) => {
        if (filter === 'release' && v.type !== 'release') return false;
        if (filter === 'snapshot' && v.type !== 'snapshot') return false;
        if (filter === 'modded' && !v.fabricSupported && !v.quiltSupported && !v.forgeVersion && !v.neoforgeVersion) {
          return false;
        }
        if (remoteLoader === 'fabric' && !v.fabricSupported) return false;
        if (remoteLoader === 'quilt' && !v.quiltSupported) return false;
        if (remoteLoader === 'forge' && !v.forgeVersion) return false;
        if (remoteLoader === 'neoforge' && !v.neoforgeVersion) return false;
        if (!q) return true;
        return v.id.toLowerCase().includes(q);
      })
      .slice(0, 100);
  }, [remoteData, filter, remoteLoader, search]);

  const installedIds = useMemo(() => new Set(versions.map((v) => v.id)), [versions]);

  const handleInstall = async (v) => {
    let loaderVersion = '';
    if (remoteLoader === 'fabric') loaderVersion = remoteData?.latestFabricLoader || '';
    else if (remoteLoader === 'quilt') loaderVersion = remoteData?.latestQuiltLoader || '';
    else if (remoteLoader === 'forge') loaderVersion = v.forgeVersion || '';
    else if (remoteLoader === 'neoforge') loaderVersion = v.neoforgeVersion || '';

    setInstallingId(v.id);
    try {
      await onInstallRemote({
        versionId: v.id,
        versionUrl: v.url,
        loaderType: remoteLoader,
        loaderVersion,
        withFabric: remoteLoader === 'fabric',
        fabricLoaderVersion: remoteData?.latestFabricLoader || ''
      });
      setSubTab('installed');
    } finally {
      setInstallingId('');
    }
  };

  const togglePin = (id) => {
    const current = config.pinnedVersions || [];
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    onUpdateConfig({ pinnedVersions: next });
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden p-8 pb-4">
      {/* Header & Tabs */}
      <div className="flex items-end justify-between border-b border-white/[0.08] pb-4 shrink-0">
        <div>
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            Library
          </div>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-zinc-50">
            Versions & Loaders
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={Boolean(installingId)}
            onClick={async () => {
              setInstallingId('mrpack');
              try {
                await onImportMrpack();
              } finally {
                setInstallingId('');
              }
            }}
            className="px-3 py-1.5 rounded-[4px] border border-white/15 bg-[#111113] text-zinc-200 hover:bg-white/[0.06] text-[12px] font-medium flex items-center gap-1.5"
          >
            <FileArchive className="w-3.5 h-3.5" />
            <span>Import .mrpack</span>
          </button>

          <div className="flex items-center gap-1 bg-[#111113] p-1 rounded-[5px] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setSubTab('installed')}
              className={`px-3 py-1 rounded-[4px] text-[12px] font-medium transition-colors ${
                subTab === 'installed' ? 'accent-bg' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Installed ({versions.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('remote')}
              className={`px-3 py-1 rounded-[4px] text-[12px] font-medium transition-colors ${
                subTab === 'remote' ? 'accent-bg' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Install New
            </button>
          </div>
        </div>
      </div>

      {/* Filter, Search & Layout Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-3.5 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'all', label: 'All' },
            { id: 'modded', label: subTab === 'remote' ? 'Mod Ready' : 'Modded' },
            { id: 'release', label: 'Releases' },
            { id: 'snapshot', label: 'Snapshots' }
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`px-2.5 py-1 rounded-[4px] text-[11.5px] font-medium border transition-colors ${
                filter === pill.id
                  ? 'accent-border accent-bg-soft text-zinc-100'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {pill.label}
            </button>
          ))}

          {subTab === 'remote' && (
            <div className="ml-2 flex items-center gap-1 bg-[#111113] p-0.5 rounded-[4px] border border-white/[0.08]">
              {[
                { id: 'vanilla', label: 'Vanilla' },
                { id: 'fabric', label: 'Fabric' },
                { id: 'quilt', label: 'Quilt' },
                { id: 'neoforge', label: 'NeoForge' },
                { id: 'forge', label: 'Forge' }
              ].map((ld) => (
                <button
                  key={ld.id}
                  type="button"
                  onClick={() => setRemoteLoader(ld.id)}
                  className={`px-2 py-0.5 rounded-[3px] font-mono text-[10.5px] font-medium transition-colors ${
                    remoteLoader === ld.id ? 'accent-bg font-semibold' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {ld.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] bg-[#111113] border border-white/[0.08] w-48">
            <Search className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search versions..."
              className="w-full bg-transparent text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
            />
          </div>
          <ListLayoutSwitcher />
          {subTab === 'remote' && (
            <button
              type="button"
              onClick={loadRemote}
              disabled={remoteLoading}
              title="Refresh Mojang manifest"
              className="p-2 rounded-[4px] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${remoteLoading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Install Progress Strip */}
      {installingId && (
        <div className="mb-3 px-3.5 py-2.5 rounded-[5px] bg-[#111113] border border-white/15 shrink-0 space-y-1.5 animate-dropdown-in">
          <div className="flex items-center justify-between font-mono text-[11px] text-zinc-300">
            <span>
              Installing {installingId}: {progress?.message || 'Downloading...'}
            </span>
            <span className="tabular-nums">{progress?.percent ?? 0}%</span>
          </div>
          <div className="h-[2px] bg-white/10 overflow-hidden relative">
            <div
              className="h-full accent-bar transition-all duration-200 relative progress-shimmer"
              style={{ width: `${Math.max(3, progress?.percent ?? 3)}%` }}
            />
          </div>
        </div>
      )}

      {/* Scroll Container */}
      <div className="flex-1 overflow-y-auto">
        {subTab === 'remote' && remoteError && (
          <div className="py-10 text-center space-y-2 border-t border-white/[0.06]">
            <div className="text-xs text-red-400">{remoteError}</div>
            <button
              type="button"
              onClick={loadRemote}
              className="px-3 py-1.5 rounded-[4px] border border-white/15 text-xs text-zinc-200 hover:bg-white/[0.05]"
            >
              Retry
            </button>
          </div>
        )}

        {subTab === 'remote' && remoteLoading && !remoteData && (
          <div className="py-12 text-center font-mono text-xs text-zinc-500 border-t border-white/[0.06]">
            Fetching Mojang version manifest...
          </div>
        )}

        <div
          key={`${subTab}-${listStyle}`}
          className={`${getListContainerClass(listStyle)} animate-view-enter`}
        >
          {subTab === 'installed' &&
            installedFiltered.map((ver, idx) => {
              const isPinned = (config.pinnedVersions || []).includes(ver.id);
              const isConfirming = confirmDeleteId === ver.id;

              const actions = (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onCreateInstanceFromVersion(ver)}
                    title="Create isolated instance from this version"
                    className="p-1.5 rounded-[4px] text-zinc-500 hover:text-zinc-200 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePin(ver.id)}
                    title="Pin to sidebar"
                    className={`p-1.5 rounded-[4px] transition-colors ${
                      isPinned ? 'accent-text accent-bg-soft' : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFolder(ver.dirPath)}
                    title="Open folder"
                    className="p-1.5 rounded-[4px] text-zinc-500 hover:text-zinc-200 transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isConfirming) {
                        onDeleteVersion(ver.id);
                        setConfirmDeleteId(null);
                      } else {
                        setConfirmDeleteId(ver.id);
                      }
                    }}
                    onBlur={() => setConfirmDeleteId(null)}
                    className={`px-2 py-1 rounded-[4px] text-[11px] font-medium transition-colors flex items-center gap-1 ${
                      isConfirming
                        ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                        : 'text-zinc-500 hover:text-red-400'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {isConfirming && <span>Confirm</span>}
                  </button>
                  <button
                    type="button"
                    disabled={status !== 'idle'}
                    onClick={() => onSelectAndLaunch(ver.id)}
                    className="ml-auto px-3 py-1.5 rounded-[4px] accent-bg disabled:opacity-40 text-[11.5px] font-semibold flex items-center gap-1.5"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>Launch</span>
                  </button>
                </div>
              );

              return (
                <div
                  key={ver.id}
                  style={{ animationDelay: `${Math.min(idx * 16, 160)}ms` }}
                  className={`${getListItemClass(listStyle)} animate-row-in`}
                >
                  <div className={isBlock ? 'space-y-3' : 'flex items-center justify-between gap-4 w-full'}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`font-medium text-zinc-100 truncate ${
                            isLarge ? 'text-[15px]' : 'text-[13px]'
                          }`}
                        >
                          {ver.name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[3px] bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-zinc-400 uppercase">
                          {ver.loader}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          J{ver.requiredJava}
                        </span>
                      </div>
                      {(isBlock || isLarge) && (
                        <div
                          className={`mt-1 font-mono text-zinc-500 truncate ${
                            isLarge ? 'text-[11.5px]' : 'text-[10.5px]'
                          }`}
                        >
                          Minecraft {ver.mcVersion} · {ver.releaseTime?.slice(0, 10) || 'Local'}
                        </div>
                      )}
                    </div>

                    {isBlock ? (
                      <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
                        {actions}
                      </div>
                    ) : (
                      actions
                    )}
                  </div>
                </div>
              );
            })}

          {subTab === 'remote' &&
            remoteFiltered.map((v, idx) => {
              const alreadyVanilla = installedIds.has(v.id);
              const loaderLabelMap = {
                vanilla: 'Vanilla',
                fabric: 'Fabric',
                quilt: 'Quilt',
                neoforge: `NeoForge ${v.neoforgeVersion || ''}`.trim(),
                forge: `Forge ${v.forgeVersion || ''}`.trim()
              };

              const controls = (
                <div className="flex items-center gap-3 shrink-0">
                  {alreadyVanilla && remoteLoader === 'vanilla' ? (
                    <span className="px-2.5 py-1 rounded-[4px] border border-white/10 text-[11px] text-zinc-500 flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      Installed
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(installingId)}
                      onClick={() => handleInstall(v)}
                      className="px-3 py-1.5 rounded-[4px] accent-bg disabled:opacity-40 text-[11.5px] font-semibold flex items-center gap-1.5"
                    >
                      <Download className="w-3 h-3" />
                      <span>
                        {remoteLoader === 'vanilla'
                          ? 'Install'
                          : `Install ${loaderLabelMap[remoteLoader].split(' ')[0]}`}
                      </span>
                    </button>
                  )}
                </div>
              );

              return (
                <div
                  key={v.id}
                  style={{ animationDelay: `${Math.min(idx * 12, 160)}ms` }}
                  className={`${getListItemClass(listStyle)} animate-row-in`}
                >
                  <div className={isBlock ? 'space-y-3' : 'flex items-center justify-between gap-4 w-full'}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span
                          className={`font-medium text-zinc-100 font-mono ${
                            isLarge ? 'text-[15px]' : 'text-[13px]'
                          }`}
                        >
                          {v.id}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[3px] bg-white/[0.04] border border-white/[0.07] font-mono text-[10px] text-zinc-400 uppercase">
                          {v.type}
                        </span>
                      </div>
                      <div
                        className={`font-mono text-zinc-600 ${
                          isBlock || isLarge ? 'mt-1 text-[11px]' : 'hidden'
                        }`}
                      >
                        Released {v.releaseTime?.slice(0, 10)}
                      </div>
                    </div>

                    {isBlock ? (
                      <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-end">
                        {controls}
                      </div>
                    ) : (
                      <div className="flex items-center gap-4">
                        <span className="font-mono text-[11px] text-zinc-600">
                          {v.releaseTime?.slice(0, 10)}
                        </span>
                        {controls}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
