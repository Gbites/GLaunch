import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Camera,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Package,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import InstanceIcon from './InstanceIcon';
import { joinPath } from '../utils/pathJoin';

const CONTENT_TABS = {
  mods: {
    label: 'Mods',
    dirName: 'mods',
    projectType: 'mod',
    addLabel: 'Add .jar',
    emptyText: 'No mods installed in this instance yet. Add a .jar file or browse Modrinth.'
  },
  shaders: {
    label: 'Shaders',
    dirName: 'shaderpacks',
    projectType: 'shader',
    addLabel: 'Add .zip',
    emptyText: 'No shader packs in this instance yet.'
  },
  resourcepacks: {
    label: 'Packs',
    dirName: 'resourcepacks',
    projectType: 'resourcepack',
    addLabel: 'Add .zip',
    emptyText: 'No resource packs in this instance yet.'
  }
};

function formatDateMs(ms) {
  if (!ms) return 'Unknown';
  try {
    return new Date(ms).toLocaleDateString();
  } catch {
    return 'Unknown';
  }
}

export default function InstanceContentDrawer({
  displayName,
  effectiveIconUrl,
  effectiveGameDir,
  selectedId,
  isRunning,
  isBusy,
  mods,
  modsLoading,
  onModsChange,
  onAddLocalMod,
  onToggleMod,
  onDeleteMod,
  quickPlayWorlds = [],
  onOpenFolder,
  onOpenMods,
  onLaunchWorld,
  onClose
}) {
  const [drawerTab, setDrawerTab] = useState('mods'); // 'mods' | 'shaders' | 'resourcepacks' | 'worlds' | 'screenshots'
  const [filter, setFilter] = useState('');
  const [tabItems, setTabItems] = useState({ shaders: [], resourcepacks: [] });
  const [tabLoading, setTabLoading] = useState(false);

  const [backingUpWorld, setBackingUpWorld] = useState('');
  const [backupBanner, setBackupBanner] = useState(null);

  const [screenshots, setScreenshots] = useState([]);
  const [thumbs, setThumbs] = useState({});
  const [shotsLoading, setShotsLoading] = useState(false);

  const activeContentMeta = CONTENT_TABS[drawerTab] || null;
  const activeFolderDir = useMemo(() => {
    if (!effectiveGameDir) return '';
    if (activeContentMeta) return joinPath(effectiveGameDir, activeContentMeta.dirName);
    if (drawerTab === 'worlds') return joinPath(effectiveGameDir, 'saves');
    if (drawerTab === 'screenshots') return joinPath(effectiveGameDir, 'screenshots');
    return effectiveGameDir;
  }, [effectiveGameDir, activeContentMeta, drawerTab]);

  useEffect(() => {
    setBackupBanner(null);
    setThumbs({});
  }, [effectiveGameDir]);

  const loadContentTab = async (tabKey) => {
    const meta = CONTENT_TABS[tabKey];
    if (!meta || !effectiveGameDir || tabKey === 'mods') return;
    setTabLoading(true);
    try {
      const list = await window.glaunch.listInstalledContent({
        targetDir: joinPath(effectiveGameDir, meta.dirName),
        projectType: meta.projectType
      });
      setTabItems((prev) => ({ ...prev, [tabKey]: list || [] }));
    } catch {
      setTabItems((prev) => ({ ...prev, [tabKey]: [] }));
    } finally {
      setTabLoading(false);
    }
  };

  const loadScreenshots = async () => {
    if (!effectiveGameDir) {
      setScreenshots([]);
      return;
    }
    setShotsLoading(true);
    try {
      const list = (await window.glaunch.listScreenshots(effectiveGameDir)) || [];
      setScreenshots(list);
      const loaded = {};
      for (const item of list.slice(0, 12)) {
        try {
          const dataUrl = await window.glaunch.readScreenshot(item.fullPath);
          if (dataUrl) loaded[item.fileName] = dataUrl;
        } catch {
          // Skip unreadable screenshot
        }
      }
      setThumbs(loaded);
    } catch {
      setScreenshots([]);
    } finally {
      setShotsLoading(false);
    }
  };

  useEffect(() => {
    setFilter('');
    if (drawerTab === 'shaders' || drawerTab === 'resourcepacks') {
      loadContentTab(drawerTab);
    } else if (drawerTab === 'screenshots') {
      loadScreenshots();
    }
  }, [drawerTab, effectiveGameDir]);

  const currentItems = useMemo(() => {
    const raw =
      drawerTab === 'mods' ? mods : activeContentMeta ? tabItems[drawerTab] || [] : [];
    const q = filter.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter(
      (m) => m.name.toLowerCase().includes(q) || m.fileName.toLowerCase().includes(q)
    );
  }, [drawerTab, mods, tabItems, activeContentMeta, filter]);

  const handleAddLocal = async () => {
    if (drawerTab === 'mods') {
      await onAddLocalMod?.();
      return;
    }
    if (!activeContentMeta || !effectiveGameDir) return;
    const res = await window.glaunch.addLocalContent({
      targetDir: joinPath(effectiveGameDir, activeContentMeta.dirName),
      projectType: activeContentMeta.projectType
    });
    if (!res?.canceled && res?.items) {
      setTabItems((prev) => ({ ...prev, [drawerTab]: res.items }));
    }
  };

  const handleToggleItem = async (fileName) => {
    if (drawerTab === 'mods') {
      await onToggleMod?.(fileName);
      return;
    }
    if (!activeContentMeta || !effectiveGameDir) return;
    const next = await window.glaunch.toggleContent({
      targetDir: joinPath(effectiveGameDir, activeContentMeta.dirName),
      fileName,
      projectType: activeContentMeta.projectType
    });
    setTabItems((prev) => ({ ...prev, [drawerTab]: next || [] }));
  };

  const handleDeleteItem = async (fileName) => {
    if (drawerTab === 'mods') {
      await onDeleteMod?.(fileName);
      onModsChange?.();
      return;
    }
    if (!activeContentMeta || !effectiveGameDir) return;
    const next = await window.glaunch.deleteContent({
      targetDir: joinPath(effectiveGameDir, activeContentMeta.dirName),
      fileName,
      projectType: activeContentMeta.projectType
    });
    setTabItems((prev) => ({ ...prev, [drawerTab]: next || [] }));
  };

  const handleBackupWorld = async (folder) => {
    if (!effectiveGameDir || !folder) return;
    setBackingUpWorld(folder);
    setBackupBanner(null);
    try {
      const res = await window.glaunch.backupWorld({ gameDir: effectiveGameDir, folder });
      setBackupBanner(res);
    } catch (err) {
      setBackupBanner({ error: err?.message || 'World backup failed.' });
    } finally {
      setBackingUpWorld('');
    }
  };

  const handleDeleteScreenshot = async (fileName) => {
    if (!effectiveGameDir || !fileName) return;
    await window.glaunch.deleteScreenshot({ gameDir: effectiveGameDir, fileName });
    setScreenshots((prev) => prev.filter((s) => s.fileName !== fileName));
    setThumbs((prev) => {
      const next = { ...prev };
      delete next[fileName];
      return next;
    });
  };

  const tabs = [
    { id: 'mods', label: `Mods (${mods.length})`, icon: Package },
    { id: 'shaders', label: 'Shaders', icon: Sparkles },
    { id: 'resourcepacks', label: 'Packs', icon: Layers },
    { id: 'worlds', label: `Worlds (${quickPlayWorlds.length})`, icon: Archive },
    { id: 'screenshots', label: 'Shots', icon: Camera }
  ];

  const isLoadingList = drawerTab === 'mods' ? modsLoading : tabLoading;

  return (
    <div className="p-4 rounded-[6px] bg-[#111113] border border-white/15 space-y-3 max-w-2xl animate-dropdown-in">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <InstanceIcon iconUrl={effectiveIconUrl} name={displayName} size={22} />
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-zinc-100 truncate">
              {displayName} · Instance Content
            </div>
            <div className="font-mono text-[10px] text-zinc-500 truncate">
              {activeFolderDir}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onOpenFolder?.(activeFolderDir)}
            title="Open active content folder"
            className="p-1.5 rounded-[4px] border border-white/10 text-zinc-400 hover:text-zinc-100"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close instance content"
            className="p-1.5 text-zinc-500 hover:text-zinc-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1 bg-[#09090B] p-1 rounded-[4px] border border-white/[0.08] overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = drawerTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDrawerTab(tab.id)}
              className={`px-2.5 py-1 rounded-[3px] text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                active
                  ? 'accent-bg font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeContentMeta && (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] bg-[#09090B] border border-white/10 flex-1 min-w-0">
              <Search className="w-3 h-3 text-zinc-500 shrink-0" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={`Filter ${activeContentMeta.label.toLowerCase()}...`}
                className="w-full bg-transparent text-[11.5px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleAddLocal}
              className="px-2.5 py-1.5 rounded-[4px] border border-white/15 bg-[#09090B] hover:bg-white/[0.06] text-[11.5px] font-medium text-zinc-200 flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>{activeContentMeta.addLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenMods?.(selectedId, 'browse')}
              className="px-2.5 py-1.5 rounded-[4px] accent-bg text-[11.5px] font-semibold flex items-center gap-1 shrink-0"
            >
              <span>Browse Modrinth</span>
            </button>
          </div>

          <div className="max-h-52 overflow-y-auto rounded-[4px] bg-[#09090B] border border-white/[0.08] divide-y divide-white/[0.06]">
            {isLoadingList && currentItems.length === 0 ? (
              <div className="py-6 text-center font-mono text-[11px] text-zinc-500">
                Scanning {activeContentMeta.dirName}...
              </div>
            ) : currentItems.length === 0 ? (
              <div className="py-6 px-4 text-center text-[11.5px] text-zinc-500">
                {filter ? 'No matching files found.' : activeContentMeta.emptyText}
              </div>
            ) : (
              currentItems.map((item) => (
                <div
                  key={item.fileName}
                  className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.iconUrl ? (
                      <img
                        src={item.iconUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className={`w-7 h-7 rounded-[4px] border border-white/10 object-cover shrink-0 ${
                          item.enabled ? '' : 'opacity-40 grayscale'
                        }`}
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-[4px] border border-white/10 bg-[#111113] flex items-center justify-center shrink-0">
                        <Package className="w-3.5 h-3.5 text-zinc-500" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[12px] font-medium truncate ${
                            item.enabled ? 'text-zinc-100' : 'text-zinc-500 line-through'
                          }`}
                        >
                          {item.name}
                        </span>
                        {item.version && (
                          <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                            {item.version}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-500 truncate">
                        {item.fileName}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleItem(item.fileName)}
                      title={item.enabled ? `Disable ${activeContentMeta.projectType}` : `Enable ${activeContentMeta.projectType}`}
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                        item.enabled ? 'accent-bg' : 'bg-zinc-800'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: item.enabled ? 'var(--accent-fg)' : undefined }}
                        className={`w-4 h-4 rounded-full transition-transform ${
                          item.enabled ? 'translate-x-4' : 'bg-zinc-500 translate-x-0'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.fileName)}
                      title={`Remove ${item.fileName}`}
                      aria-label={`Remove ${item.name}`}
                      className="p-1 rounded text-zinc-500 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {drawerTab === 'worlds' && (
        <div className="space-y-2">
          {backupBanner && (
            <div
              className={`px-3 py-2 rounded-[4px] border text-[11px] flex items-center justify-between gap-2 ${
                backupBanner.error
                  ? 'bg-red-500/10 border-red-500/30 text-red-300'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              }`}
            >
              <span className="truncate font-mono">
                {backupBanner.error || `Backed up: ${backupBanner.fileName}`}
              </span>
              {backupBanner.backupsDir && (
                <button
                  type="button"
                  onClick={() => onOpenFolder?.(backupBanner.backupsDir)}
                  className="text-[10.5px] font-semibold underline shrink-0"
                >
                  Open Backups
                </button>
              )}
            </div>
          )}

          <div className="max-h-52 overflow-y-auto rounded-[4px] bg-[#09090B] border border-white/[0.08] divide-y divide-white/[0.06]">
            {quickPlayWorlds.length === 0 ? (
              <div className="py-6 px-4 text-center text-[11.5px] text-zinc-500">
                No singleplayer worlds found in this instance&apos;s saves folder yet.
              </div>
            ) : (
              quickPlayWorlds.map((w) => (
                <div
                  key={w.folder}
                  className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-white/[0.02]"
                >
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium text-zinc-100 truncate">{w.name}</div>
                    <div className="font-mono text-[10px] text-zinc-500 truncate">
                      {w.folder} · Updated {formatDateMs(w.lastPlayed)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={backingUpWorld === w.folder}
                      onClick={() => handleBackupWorld(w.folder)}
                      className="px-2.5 py-1 rounded-[4px] border border-white/15 bg-[#111113] hover:bg-white/[0.06] text-[11px] font-medium text-zinc-200 flex items-center gap-1 disabled:opacity-50"
                    >
                      <Archive className="w-3 h-3" />
                      <span>{backingUpWorld === w.folder ? 'Zipping...' : 'Backup .zip'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRunning || isBusy}
                      onClick={() => onLaunchWorld?.(w.folder)}
                      className="px-2.5 py-1 rounded-[4px] accent-bg text-[11px] font-semibold flex items-center gap-1 disabled:opacity-40"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {drawerTab === 'screenshots' && (
        <div className="max-h-60 overflow-y-auto rounded-[4px] bg-[#09090B] border border-white/[0.08] p-2.5">
          {shotsLoading && screenshots.length === 0 ? (
            <div className="py-6 text-center font-mono text-[11px] text-zinc-500">
              Loading screenshots...
            </div>
          ) : screenshots.length === 0 ? (
            <div className="py-6 px-4 text-center text-[11.5px] text-zinc-500">
              No screenshots saved yet. Press F2 in-game and they will appear here.
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {screenshots.map((shot) => (
                <div
                  key={shot.fileName}
                  className="group relative rounded-[4px] border border-white/10 bg-[#111113] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onOpenFolder?.(shot.fullPath)}
                    title={`Open ${shot.fileName}`}
                    className="block w-full aspect-video bg-black/50 overflow-hidden"
                  >
                    {thumbs[shot.fileName] ? (
                      <img
                        src={thumbs[shot.fileName]}
                        alt={shot.fileName}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-600">
                        <ImageIcon className="w-5 h-5" />
                      </div>
                    )}
                  </button>
                  <div className="px-1.5 py-1 flex items-center justify-between gap-1">
                    <span className="font-mono text-[9.5px] text-zinc-400 truncate">
                      {shot.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteScreenshot(shot.fileName)}
                      aria-label={`Delete ${shot.fileName}`}
                      className="text-zinc-500 hover:text-red-400 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
