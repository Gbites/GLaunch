import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Download,
  Check,
  Trash2,
  FolderOpen,
  RefreshCw,
  Package,
  ChevronDown,
  ArrowUpCircle,
  FileArchive
} from 'lucide-react';
import { useAppearance } from '../utils/appearance';
import { getListContainerClass, getListItemClass } from '../utils/listLayout';
import ListLayoutSwitcher from './ListLayoutSwitcher';
import InstanceIcon from './InstanceIcon';
import { joinPath } from '../utils/pathJoin';

const CONTENT_TYPES = [
  { id: 'mod', label: 'Mods', subdir: 'mods' },
  { id: 'shader', label: 'Shaders', subdir: 'shaderpacks' },
  { id: 'resourcepack', label: 'Resource Packs', subdir: 'resourcepacks' },
  { id: 'modpack', label: 'Modpacks', subdir: null }
];

function formatDownloads(n) {
  if (!n) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function ModsView({
  config,
  instances,
  versions,
  progress,
  initialQuery = '',
  initialSubTab = 'browse',
  initialTargetId = '',
  onClearInitialQuery,
  onClearInitialTarget,
  onStateUpdated,
  onOpenFolder,
  onJumpToPlay
}) {
  const { appearance } = useAppearance();
  const listStyle = appearance.listStyle || 'compact';
  const isBlock = listStyle === 'card' || listStyle === 'grid';
  const isLarge = listStyle === 'expanded';

  const [contentType, setContentType] = useState('mod'); // 'mod' | 'shader' | 'resourcepack' | 'modpack'
  const [subTab, setSubTab] = useState(initialSubTab); // 'browse' | 'installed'
  const [targetId, setTargetId] = useState(
    () => initialTargetId || config.selectedVersionId || instances[0]?.id || versions[0]?.id || ''
  );

  const targets = useMemo(() => {
    const instList = (instances || []).map((i) => ({
      id: i.id,
      name: `${i.name} (Instance)`,
      mcVersion: i.mcVersion,
      loader: i.loader,
      iconUrl: i.iconUrl || '',
      gameDir: i.gameDir
    }));
    const verList = (versions || []).map((v) => ({
      id: v.id,
      name: `${v.name} (${v.loader})`,
      mcVersion: v.mcVersion,
      loader: v.loader,
      iconUrl: config.profileOverrides?.[v.id]?.iconUrl || '',
      gameDir: config.profileOverrides?.[v.id]?.gameDir || v.gameDir || config.minecraftDir
    }));
    return [...instList, ...verList];
  }, [instances, versions, config]);

  const target = useMemo(
    () => targets.find((t) => t.id === targetId) || targets[0] || null,
    [targets, targetId]
  );

  const activeMeta = CONTENT_TYPES.find((c) => c.id === contentType) || CONTENT_TYPES[0];
  const targetDir = useMemo(() => {
    if (!activeMeta.subdir) return joinPath(config.minecraftDir, 'instances');
    const baseDir = target?.gameDir || config.minecraftDir;
    return joinPath(baseDir, activeMeta.subdir);
  }, [config.minecraftDir, target, activeMeta.subdir]);

  const targetLoader = useMemo(() => {
    const l = (target?.loader || '').toLowerCase();
    if (['fabric', 'forge', 'neoforge', 'quilt'].includes(l)) return l;
    return 'fabric';
  }, [target]);

  const [matchProfileFilter, setMatchProfileFilter] = useState(true);
  const [installDeps, setInstallDeps] = useState(true);
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState('downloads');
  const [hits, setHits] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const [installedItems, setInstalledItems] = useState([]);
  const [installedFilter, setInstalledFilter] = useState('');
  const [confirmDeleteFile, setConfirmDeleteFile] = useState('');

  const [updates, setUpdates] = useState([]);
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  const [installingId, setInstallingId] = useState('');
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [verPickerFor, setVerPickerFor] = useState(null);
  const [verChoices, setVerChoices] = useState([]);
  const [verLoading, setVerLoading] = useState(false);

  useEffect(() => {
    if (initialQuery) {
      setContentType('mod');
      setSubTab('browse');
      setQuery(initialQuery);
      onClearInitialQuery?.();
    }
  }, [initialQuery]);

  useEffect(() => {
    if (initialTargetId) {
      setContentType('mod');
      setTargetId(initialTargetId);
      onClearInitialTarget?.();
    }
  }, [initialTargetId]);

  const loadInstalled = async () => {
    if (contentType === 'modpack') {
      setInstalledItems([]);
      return;
    }
    try {
      const list = await window.glaunch.listInstalledContent({
        targetDir,
        projectType: contentType
      });
      setInstalledItems(list);
      setUpdates([]);
    } catch {
      setInstalledItems([]);
    }
  };

  useEffect(() => {
    loadInstalled();
  }, [targetDir, contentType]);

  const runSearch = async (qOverride) => {
    setSearching(true);
    setSearchError('');
    try {
      const res = await window.glaunch.searchContent({
        query: qOverride !== undefined ? qOverride : query,
        projectType: contentType,
        gameVersion: matchProfileFilter && contentType !== 'modpack' ? target?.mcVersion || '' : '',
        loader: matchProfileFilter && contentType === 'mod' ? targetLoader : '',
        sort,
        limit: 20
      });
      setHits(res.hits || []);
    } catch (err) {
      setSearchError(err.message || 'Failed to query Modrinth.');
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (subTab !== 'browse') return;
    const timer = setTimeout(() => {
      runSearch();
    }, 240);
    return () => clearTimeout(timer);
  }, [subTab, contentType, query, sort, matchProfileFilter, target?.mcVersion, targetLoader]);

  const installedProjectIds = useMemo(
    () => new Set(installedItems.map((m) => m.projectId).filter(Boolean)),
    [installedItems]
  );

  const updatesByFile = useMemo(() => {
    const m = new Map();
    for (const u of updates) m.set(u.oldFileName, u);
    return m;
  }, [updates]);

  const filteredInstalled = useMemo(() => {
    const q = installedFilter.trim().toLowerCase();
    if (!q) return installedItems;
    return installedItems.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q) ||
        (m.modId || '').toLowerCase().includes(q)
    );
  }, [installedItems, installedFilter]);

  const handleInstall = async (hit, specificVersionId = '') => {
    setInstallingId(hit.projectId);
    setErrorMsg('');
    setNotice('');
    setVerPickerFor(null);
    try {
      if (contentType === 'modpack') {
        const res = await window.glaunch.installModpack({
          projectId: hit.projectId,
          versionId: specificVersionId,
          projectTitle: hit.title,
          iconUrl: hit.iconUrl
        });
        if (res?.state) onStateUpdated?.(res.state);
        setNotice(`Installed modpack "${res.instance?.name}" as an isolated instance.`);
        onJumpToPlay?.();
      } else {
        const res = await window.glaunch.installContent({
          projectId: hit.projectId,
          projectType: contentType,
          projectTitle: hit.title,
          iconUrl: hit.iconUrl,
          description: hit.description,
          versionId: specificVersionId,
          gameVersion: matchProfileFilter || !specificVersionId ? target?.mcVersion || '' : '',
          loader: matchProfileFilter || !specificVersionId ? targetLoader : '',
          targetDir,
          installDeps
        });
        setInstalledItems(res.items || []);
        const names = (res.installed || []).map((x) => `${x.title} ${x.versionNumber}`.trim());
        if (names.length > 0) setNotice(`Installed ${names.join(' + ')}`);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Installation failed.');
    } finally {
      setInstallingId('');
    }
  };

  const handleImportMrpack = async () => {
    setInstallingId('local-mrpack');
    setErrorMsg('');
    setNotice('');
    try {
      const res = await window.glaunch.importMrpack();
      if (res?.state) {
        onStateUpdated?.(res.state);
        setNotice(`Imported "${res.instance?.name}".`);
        onJumpToPlay?.();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed importing .mrpack');
    } finally {
      setInstallingId('');
    }
  };

  const openVersionChoices = async (hit) => {
    if (verPickerFor === hit.projectId) {
      setVerPickerFor(null);
      setVerChoices([]);
      return;
    }
    setVerPickerFor(hit.projectId);
    setVerLoading(true);
    setVerChoices([]);
    try {
      const list = await window.glaunch.getContentVersions({
        projectId: hit.projectId,
        projectType: contentType,
        gameVersion: matchProfileFilter && contentType !== 'modpack' ? target?.mcVersion || '' : '',
        loader: matchProfileFilter && contentType === 'mod' ? targetLoader : ''
      });
      setVerChoices((list || []).slice(0, 10));
    } catch (err) {
      setErrorMsg(err.message);
      setVerPickerFor(null);
    } finally {
      setVerLoading(false);
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    setErrorMsg('');
    setNotice('');
    try {
      const list = await window.glaunch.checkContentUpdates({
        targetDir,
        projectType: contentType,
        gameVersion: target?.mcVersion || '',
        loader: targetLoader
      });
      setUpdates(list);
      if (list.length === 0) {
        setNotice(`All ${activeMeta.label.toLowerCase()} are up to date.`);
      } else {
        setNotice(`${list.length} update${list.length === 1 ? '' : 's'} available.`);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Update check failed.');
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleApplyUpdates = async (subset) => {
    setInstallingId('updating');
    setErrorMsg('');
    try {
      const next = await window.glaunch.applyContentUpdates({
        targetDir,
        projectType: contentType,
        updates: subset
      });
      setInstalledItems(next);
      setUpdates((prev) => prev.filter((u) => !subset.some((s) => s.oldFileName === u.oldFileName)));
      setNotice(`Updated ${subset.length} item${subset.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setErrorMsg(err.message || 'Failed applying updates.');
    } finally {
      setInstallingId('');
    }
  };

  const handleToggle = async (fileName) => {
    const next = await window.glaunch.toggleContent({
      targetDir,
      fileName,
      projectType: contentType
    });
    setInstalledItems(next);
  };

  const handleDelete = async (fileName) => {
    const next = await window.glaunch.deleteContent({
      targetDir,
      fileName,
      projectType: contentType
    });
    setInstalledItems(next);
    setConfirmDeleteFile('');
  };

  const handleAddLocal = async () => {
    const res = await window.glaunch.addLocalContent({
      targetDir,
      projectType: contentType
    });
    if (!res?.canceled && res?.items) {
      setInstalledItems(res.items);
      if (res.addedCount > 0) {
        setNotice(`Added ${res.addedCount} local ${activeMeta.label.toLowerCase().slice(0, -1)} file(s).`);
      }
    }
  };

  const iconSizeClass = isLarge ? 'w-11 h-11' : isBlock ? 'w-10 h-10' : 'w-9 h-9';

  return (
    <div className="flex-1 flex flex-col overflow-hidden p-8 pb-4">
      {/* Header */}
      <div className="flex items-end justify-between border-b border-white/[0.08] pb-4 shrink-0 gap-4">
        <div className="min-w-0">
          <div className="font-mono text-[10px] tracking-[0.16em] text-zinc-500 uppercase">
            Modrinth Hub
          </div>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-zinc-50">
            {activeMeta.label}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {contentType === 'modpack' ? (
            <button
              type="button"
              disabled={Boolean(installingId)}
              onClick={handleImportMrpack}
              className="px-3 py-1.5 rounded-[4px] border border-white/15 bg-[#111113] text-zinc-200 hover:bg-white/[0.06] text-[12px] font-medium flex items-center gap-1.5"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>Import .mrpack</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenFolder(targetDir)}
              title={`Open ${targetDir}`}
              className="p-2 rounded-[4px] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
          )}

          {contentType !== 'modpack' && (
            <div className="flex items-center gap-1 bg-[#111113] p-1 rounded-[5px] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setSubTab('browse')}
                className={`px-3 py-1 rounded-[4px] text-[12px] font-medium transition-colors ${
                  subTab === 'browse' ? 'accent-bg' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Browse
              </button>
              <button
                type="button"
                onClick={() => setSubTab('installed')}
                className={`px-3 py-1 rounded-[4px] text-[12px] font-medium transition-colors ${
                  subTab === 'installed' ? 'accent-bg' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Installed ({installedItems.length})
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Category Pills + Target Profile */}
      <div className="flex items-center justify-between gap-4 py-2.5 shrink-0 border-b border-white/[0.06]">
        <div className="flex items-center gap-1">
          {CONTENT_TYPES.map((ct) => (
            <button
              key={ct.id}
              type="button"
              onClick={() => {
                setContentType(ct.id);
                setVerPickerFor(null);
                if (ct.id === 'modpack') setSubTab('browse');
              }}
              className={`px-2.5 py-1 rounded-[4px] text-[11.5px] font-medium border transition-colors ${
                contentType === ct.id
                  ? 'accent-border accent-bg-soft text-zinc-100'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {ct.label}
            </button>
          ))}
        </div>

        {contentType !== 'modpack' && (
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono text-[10px] tracking-[0.12em] text-zinc-500 uppercase shrink-0">
              Target
            </span>
            <InstanceIcon iconUrl={target?.iconUrl} name={target?.name || 'Target'} size={22} />
            <select
              value={target?.id || ''}
              onChange={(e) => setTargetId(e.target.value)}
              className="bg-[#111113] border border-white/10 rounded-[4px] px-2.5 py-1 text-[12px] text-zinc-100 focus:outline-none max-w-[220px]"
            >
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Search, Controls & Layout Switcher Row */}
      <div className="flex items-center justify-between gap-3 py-3 shrink-0">
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] bg-[#111113] border border-white/[0.08] flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <input
            type="text"
            value={subTab === 'browse' ? query : installedFilter}
            onChange={(e) =>
              subTab === 'browse' ? setQuery(e.target.value) : setInstalledFilter(e.target.value)
            }
            placeholder={
              subTab === 'browse'
                ? `Search Modrinth ${activeMeta.label.toLowerCase()}...`
                : `Filter installed ${activeMeta.label.toLowerCase()}...`
            }
            className="w-full bg-transparent text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
          />
        </div>

        {subTab === 'browse' ? (
          <div className="flex items-center gap-2.5 shrink-0">
            {contentType !== 'modpack' && (
              <label className="flex items-center gap-1.5 text-[11.5px] text-zinc-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={matchProfileFilter}
                  onChange={(e) => setMatchProfileFilter(e.target.checked)}
                />
                <span>
                  {target
                    ? contentType === 'mod'
                      ? `${target.mcVersion} · ${targetLoader}`
                      : `${target.mcVersion}`
                    : 'Match'}
                </span>
              </label>
            )}
            {contentType === 'mod' && (
              <label className="flex items-center gap-1.5 text-[11.5px] text-zinc-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={installDeps}
                  onChange={(e) => setInstallDeps(e.target.checked)}
                />
                <span>Auto deps</span>
              </label>
            )}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="bg-[#111113] border border-white/[0.08] rounded-[4px] px-2.5 py-1.5 text-[11.5px] text-zinc-200 focus:outline-none"
            >
              <option value="downloads">Most Downloaded</option>
              <option value="relevance">Relevance</option>
              <option value="updated">Recently Updated</option>
              <option value="newest">Newest</option>
            </select>
            <ListLayoutSwitcher />
            <button
              type="button"
              onClick={() => runSearch()}
              disabled={searching}
              title="Refresh results"
              className="p-2 rounded-[4px] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${searching ? 'animate-spin' : ''}`} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            <ListLayoutSwitcher />
            <button
              type="button"
              onClick={handleAddLocal}
              className="px-2.5 py-1.5 rounded-[4px] border border-white/15 bg-[#111113] hover:bg-white/[0.06] text-[11.5px] text-zinc-200 font-medium"
            >
              + Add File
            </button>
            {updates.length > 0 && (
              <button
                type="button"
                disabled={Boolean(installingId)}
                onClick={() => handleApplyUpdates(updates)}
                className="px-3 py-1.5 rounded-[4px] accent-bg text-[11.5px] font-semibold flex items-center gap-1.5"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>Update All ({updates.length})</span>
              </button>
            )}
            <button
              type="button"
              disabled={checkingUpdates || installedItems.length === 0}
              onClick={handleCheckUpdates}
              className="px-3 py-1.5 rounded-[4px] border border-white/[0.08] text-[11.5px] text-zinc-300 hover:bg-white/[0.04] disabled:opacity-40 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3 h-3 ${checkingUpdates ? 'animate-spin' : ''}`} />
              <span>Check Updates</span>
            </button>
          </div>
        )}
      </div>

      {/* Inline Progress / Notice / Error */}
      {(installingId || notice || errorMsg) && (
        <div className="mb-2.5 space-y-1.5 shrink-0 animate-dropdown-in">
          {installingId && (
            <div className="px-3 py-2 rounded-[4px] bg-[#111113] border border-white/15 space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[11px] text-zinc-300">
                <span>{progress?.message || 'Downloading from Modrinth...'}</span>
                <span className="tabular-nums">{progress?.percent ?? 15}%</span>
              </div>
              <div className="h-[2px] bg-white/10 overflow-hidden relative">
                <div
                  className="h-full accent-bar transition-all duration-200 relative progress-shimmer"
                  style={{ width: `${Math.max(8, progress?.percent ?? 20)}%` }}
                />
              </div>
            </div>
          )}
          {notice && !installingId && (
            <div className="px-3 py-1.5 rounded-[4px] bg-white/[0.05] border border-white/15 flex items-center justify-between text-[11.5px] text-zinc-200">
              <span className="truncate">{notice}</span>
              <button
                type="button"
                onClick={() => setNotice('')}
                className="font-mono text-[10px] text-zinc-500 hover:text-zinc-200 ml-3"
              >
                DISMISS
              </button>
            </div>
          )}
          {errorMsg && (
            <div className="px-3 py-1.5 rounded-[4px] bg-red-500/10 border border-red-500/30 flex items-center justify-between text-[11.5px] text-red-300">
              <span className="truncate">{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg('')}
                className="font-mono text-[10px] text-red-400 hover:text-red-200 ml-3"
              >
                DISMISS
              </button>
            </div>
          )}
        </div>
      )}

      {/* Results Scroll Area */}
      <div className="flex-1 overflow-y-auto">
        {subTab === 'browse' && searchError && (
          <div className="py-10 text-center space-y-2 border-t border-white/[0.06]">
            <div className="text-xs text-red-400">{searchError}</div>
            <button
              type="button"
              onClick={() => runSearch()}
              className="px-3 py-1.5 rounded-[4px] border border-white/15 text-xs text-zinc-200 hover:bg-white/[0.05]"
            >
              Retry
            </button>
          </div>
        )}

        {subTab === 'browse' && !searchError && searching && hits.length === 0 && (
          <div className="py-12 text-center font-mono text-xs text-zinc-500 border-t border-white/[0.06]">
            Searching Modrinth...
          </div>
        )}

        {subTab === 'browse' && !searchError && !searching && hits.length === 0 && (
          <div className="py-12 text-center text-xs text-zinc-500 border-t border-white/[0.06]">
            No matching {activeMeta.label.toLowerCase()} found for this filter.
          </div>
        )}

        {subTab === 'installed' && filteredInstalled.length === 0 && (
          <div className="py-12 text-center text-xs text-zinc-500 border-t border-white/[0.06]">
            No {activeMeta.label.toLowerCase()} found in {targetDir}
          </div>
        )}

        <div
          key={`${contentType}-${subTab}-${listStyle}`}
          className={`${getListContainerClass(listStyle)} animate-view-enter`}
        >
          {subTab === 'browse' &&
            hits.map((hit, idx) => {
              const isInstalled = contentType !== 'modpack' && installedProjectIds.has(hit.projectId);
              const isBusy = installingId === hit.projectId;
              const choicesOpen = verPickerFor === hit.projectId;

              const actionControls = (
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                    {formatDownloads(hit.downloads)}
                  </span>

                  <div className="flex items-center">
                    {isInstalled ? (
                      <button
                        type="button"
                        disabled={Boolean(installingId)}
                        onClick={() => handleInstall(hit)}
                        title="Reinstall latest compatible version"
                        className="px-2.5 py-1.5 rounded-l-[4px] border border-white/15 bg-white/[0.06] text-zinc-300 hover:bg-white/10 text-[11px] font-medium flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        <span>Installed</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(installingId)}
                        onClick={() => handleInstall(hit)}
                        className="px-3 py-1.5 rounded-l-[4px] accent-bg disabled:opacity-40 text-[11.5px] font-semibold flex items-center gap-1.5"
                      >
                        <Download className="w-3 h-3" />
                        <span>
                          {isBusy
                            ? 'Installing...'
                            : contentType === 'modpack'
                              ? 'Install Pack'
                              : 'Install'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(installingId)}
                      onClick={() => openVersionChoices(hit)}
                      title="Choose specific version"
                      className={`px-1.5 py-1.5 rounded-r-[4px] border-y border-r transition-colors ${
                        isInstalled
                          ? 'border-white/15 bg-white/[0.06] text-zinc-400 hover:text-zinc-100'
                          : 'border-white/20 accent-bg'
                      }`}
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          choicesOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>
              );

              return (
                <div
                  key={hit.projectId}
                  style={{ animationDelay: `${Math.min(idx * 16, 160)}ms` }}
                  className={`${getListItemClass(listStyle)} animate-row-in`}
                >
                  <div className={isBlock ? 'space-y-3 flex-1 flex flex-col justify-between' : 'flex items-center justify-between gap-4 w-full'}>
                    <div className={`flex items-start gap-3 min-w-0 ${isBlock ? 'w-full' : 'flex-1'}`}>
                      {hit.iconUrl ? (
                        <img
                          src={hit.iconUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className={`${iconSizeClass} rounded-[4px] border border-white/10 bg-[#111113] object-cover shrink-0`}
                        />
                      ) : (
                        <div
                          className={`${iconSizeClass} rounded-[4px] border border-white/10 bg-[#111113] flex items-center justify-center shrink-0`}
                        >
                          <Package className="w-4 h-4 text-zinc-500" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`font-medium text-zinc-100 truncate ${
                              isLarge ? 'text-[15px]' : 'text-[13px]'
                            }`}
                          >
                            {hit.title}
                          </span>
                          <span className="text-[11px] text-zinc-500 truncate">by {hit.author}</span>
                        </div>
                        <p
                          className={`text-zinc-400 mt-0.5 ${
                            isBlock
                              ? 'text-[11.5px] line-clamp-2'
                              : isLarge
                                ? 'text-[12.5px] line-clamp-2'
                                : 'text-[11.5px] truncate'
                          }`}
                        >
                          {hit.description}
                        </p>
                      </div>
                    </div>

                    {isBlock ? (
                      <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2 w-full">
                        {actionControls}
                      </div>
                    ) : (
                      actionControls
                    )}
                  </div>

                  {choicesOpen && (
                    <div
                      className={`p-2 rounded-[4px] bg-[#09090B] border border-white/10 space-y-1 animate-dropdown-in ${
                        isBlock ? 'w-full' : 'mt-2.5 ml-12'
                      }`}
                    >
                      {verLoading && (
                        <div className="px-2 py-1 font-mono text-[11px] text-zinc-500">
                          Loading versions...
                        </div>
                      )}
                      {!verLoading && verChoices.length === 0 && (
                        <div className="px-2 py-1 text-[11px] text-zinc-500">
                          No releases match the current filter.
                        </div>
                      )}
                      {!verLoading &&
                        verChoices.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between px-2 py-1 rounded hover:bg-white/[0.04]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-[11px] text-zinc-200 truncate">
                                {v.version_number}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-[3px] bg-white/[0.05] font-mono text-[9.5px] text-zinc-400 uppercase">
                                {v.version_type}
                              </span>
                              <span className="font-mono text-[10px] text-zinc-500 truncate">
                                {(v.game_versions || []).slice(-3).join(', ')}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleInstall(hit, v.id)}
                              className="px-2 py-0.5 rounded-[3px] accent-bg text-[10.5px] font-semibold shrink-0"
                            >
                              Install
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}

          {subTab === 'installed' &&
            filteredInstalled.map((item, idx) => {
              const isConfirming = confirmDeleteFile === item.fileName;
              const availUpdate = updatesByFile.get(item.fileName);

              const controls = (
                <div className="flex items-center gap-2.5 shrink-0">
                  {availUpdate && (
                    <button
                      type="button"
                      disabled={Boolean(installingId)}
                      onClick={() => handleApplyUpdates([availUpdate])}
                      className="px-2.5 py-1 rounded-[4px] accent-bg text-[11px] font-semibold flex items-center gap-1"
                    >
                      <ArrowUpCircle className="w-3 h-3" />
                      <span>{availUpdate.versionNumber}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleToggle(item.fileName)}
                    title={item.enabled ? 'Disable' : 'Enable'}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors duration-200 flex items-center ${
                      item.enabled ? 'accent-bg' : 'bg-zinc-800'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: item.enabled ? 'var(--accent-fg)' : undefined }}
                      className={`w-4 h-4 rounded-full transition-transform duration-200 ease-out ${
                        item.enabled ? 'translate-x-4' : 'bg-zinc-500 translate-x-0'
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isConfirming) {
                        handleDelete(item.fileName);
                      } else {
                        setConfirmDeleteFile(item.fileName);
                      }
                    }}
                    onBlur={() => setConfirmDeleteFile('')}
                    className={`px-2 py-1 rounded-[4px] text-[11px] font-medium transition-colors flex items-center gap-1 ${
                      isConfirming
                        ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                        : 'text-zinc-500 hover:text-red-400'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {isConfirming && <span>Confirm</span>}
                  </button>
                </div>
              );

              return (
                <div
                  key={item.fileName}
                  style={{ animationDelay: `${Math.min(idx * 16, 160)}ms` }}
                  className={`${getListItemClass(listStyle)} animate-row-in`}
                >
                  <div className={isBlock ? 'space-y-3 flex-1 flex flex-col justify-between' : 'flex items-center justify-between gap-4 w-full'}>
                    <div className={`flex items-center gap-3 min-w-0 ${isBlock ? 'w-full' : 'flex-1'}`}>
                      {item.iconUrl ? (
                        <img
                          src={item.iconUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className={`${iconSizeClass} rounded-[4px] border border-white/10 object-cover shrink-0 ${
                            item.enabled ? '' : 'opacity-40 grayscale'
                          }`}
                        />
                      ) : (
                        <div
                          className={`${iconSizeClass} rounded-[4px] border border-white/10 bg-[#111113] flex items-center justify-center shrink-0`}
                        >
                          <Package className="w-3.5 h-3.5 text-zinc-500" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`font-medium truncate ${
                              isLarge ? 'text-[15px]' : 'text-[13px]'
                            } ${item.enabled ? 'text-zinc-100' : 'text-zinc-500 line-through'}`}
                          >
                            {item.name}
                          </span>
                          {item.version && (
                            <span className="font-mono text-[10.5px] text-zinc-400">
                              {item.version}
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded-[3px] bg-white/[0.04] border border-white/[0.07] font-mono text-[9.5px] text-zinc-500 uppercase">
                            {item.source}
                          </span>
                        </div>
                        <div className="font-mono text-[10.5px] text-zinc-500 truncate mt-0.5">
                          {item.fileName} · {formatBytes(item.sizeBytes)}
                        </div>
                      </div>
                    </div>

                    {isBlock ? (
                      <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-end w-full">
                        {controls}
                      </div>
                    ) : (
                      controls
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
