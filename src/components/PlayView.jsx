import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Play,
  Square,
  ChevronDown,
  FolderOpen,
  Terminal,
  SlidersHorizontal,
  Pin,
  Search,
  X,
  Plus,
  Share2,
  AlertTriangle,
  Globe,
  Server,
  Trash2,
  Package,
  Image as ImageIcon
} from 'lucide-react';
import InstanceIcon, { DEFAULT_BLOCK_ICON, InstanceIconPicker } from './InstanceIcon';

function formatRelativeTime(iso) {
  if (!iso) return 'Never';
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff) || diff < 60_000) return 'Just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function PlayView({
  config,
  instances,
  versions,
  runtimes,
  status,
  progress,
  consoleOpen,
  crashReport,
  onDismissCrash,
  onCrashAction,
  onToggleConsole,
  onSelectVersion,
  onLaunch,
  onKill,
  onUpdateConfig,
  onCreateInstance,
  onUpdateInstance,
  onDeleteInstance,
  onExportInstance,
  onPickInstanceIcon,
  onOpenMods,
  onOpenFolder
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [modsOpen, setModsOpen] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [newInstName, setNewInstName] = useState('');
  const [newInstBase, setNewInstBase] = useState('');
  const [newInstIcon, setNewInstIcon] = useState(DEFAULT_BLOCK_ICON);
  const [cloneFromCurrent, setCloneFromCurrent] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
  const [confirmDeleteInst, setConfirmDeleteInst] = useState(false);

  const [instanceMods, setInstanceMods] = useState([]);
  const [modsLoading, setModsLoading] = useState(false);
  const [modFilter, setModFilter] = useState('');

  const [quickPlayTargets, setQuickPlayTargets] = useState({ worlds: [], servers: [] });
  const [quickPlayValue, setQuickPlayValue] = useState(''); // '' | 'world:<folder>' | 'server:<ip>'

  const pickerRef = useRef(null);

  const selectedInstance = useMemo(
    () => (instances || []).find((i) => i.id === config.selectedVersionId) || null,
    [instances, config.selectedVersionId]
  );

  const selectedVersion = useMemo(() => {
    if (selectedInstance) {
      return versions.find((v) => v.id === selectedInstance.versionId) || null;
    }
    return versions.find((v) => v.id === config.selectedVersionId) || versions[0] || null;
  }, [instances, versions, selectedInstance, config.selectedVersionId]);

  const selectedId = selectedInstance?.id || selectedVersion?.id || '';
  const displayName = selectedInstance?.name || selectedVersion?.name || '';
  const effectiveLoader = selectedInstance?.loader || selectedVersion?.loader || 'Vanilla';
  const effectiveMcVersion = selectedInstance?.mcVersion || selectedVersion?.mcVersion || '';
  const effectiveRequiredJava = selectedInstance?.requiredJava || selectedVersion?.requiredJava || 21;
  const effectiveLastPlayed = selectedInstance?.lastPlayed || selectedVersion?.lastPlayed || null;
  const override = !selectedInstance ? config.profileOverrides?.[selectedId] || {} : {};
  const effectiveGameDir =
    selectedInstance?.gameDir || override.gameDir || selectedVersion?.gameDir || config.minecraftDir;
  const effectiveRamMb = selectedInstance?.ramMb || override.ramMb || config.ramMb || 4096;
  const effectiveJavaPath = selectedInstance?.javaPath || override.javaPath || '';
  const effectiveJvmArgs = selectedInstance?.jvmArgs ?? override.jvmArgs ?? '';
  const effectiveIconUrl = selectedInstance?.iconUrl || override.iconUrl || DEFAULT_BLOCK_ICON;
  const instanceModsDir = effectiveGameDir ? `${effectiveGameDir}\\mods` : '';

  const loadInstanceMods = async () => {
    if (!instanceModsDir) {
      setInstanceMods([]);
      return;
    }
    setModsLoading(true);
    try {
      const list = await window.glaunch.listInstalledContent({
        targetDir: instanceModsDir,
        projectType: 'mod'
      });
      setInstanceMods(list || []);
    } catch {
      setInstanceMods([]);
    } finally {
      setModsLoading(false);
    }
  };

  useEffect(() => {
    const onDocClick = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    setQuickPlayValue('');
    setModFilter('');
    loadInstanceMods();
    if (!effectiveGameDir) return;
    window.glaunch
      .listQuickPlay(effectiveGameDir)
      .then((res) => setQuickPlayTargets(res || { worlds: [], servers: [] }))
      .catch(() => setQuickPlayTargets({ worlds: [], servers: [] }));
  }, [effectiveGameDir]);

  const filteredInstances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (instances || []).filter(
      (i) =>
        !q ||
        i.name.toLowerCase().includes(q) ||
        i.mcVersion.toLowerCase().includes(q) ||
        i.loader.toLowerCase().includes(q)
    );
  }, [instances, search]);

  const filteredVersions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return versions;
    return versions.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.mcVersion.toLowerCase().includes(q) ||
        v.loader.toLowerCase().includes(q)
    );
  }, [versions, search]);

  if (!selectedId) {
    return (
      <div className="flex-1 flex items-center justify-center p-10">
        <div className="text-center space-y-2">
          <div className="text-sm font-medium text-zinc-200">No Minecraft versions found</div>
          <div className="text-xs text-zinc-500">
            Open Versions to install a release or set your .minecraft path in Settings.
          </div>
        </div>
      </div>
    );
  }

  const isPinned = (config.pinnedVersions || []).includes(selectedId);
  const matchingRuntime = runtimes.find((r) =>
    effectiveJavaPath ? r.path === effectiveJavaPath : r.major === effectiveRequiredJava
  );

  const togglePin = () => {
    const current = config.pinnedVersions || [];
    const next = isPinned
      ? current.filter((id) => id !== selectedId)
      : [...current, selectedId];
    onUpdateConfig({ pinnedVersions: next });
  };

  const updateOverride = (patch) => {
    if (selectedInstance) {
      onUpdateInstance(selectedInstance.id, patch);
      return;
    }
    const prev = config.profileOverrides || {};
    const nextEntry = { ...(prev[selectedId] || {}), ...patch };
    onUpdateConfig({
      profileOverrides: { ...prev, [selectedId]: nextEntry }
    });
  };

  const resetOverride = () => {
    if (selectedInstance) {
      onUpdateInstance(selectedInstance.id, { ramMb: null, javaPath: '', jvmArgs: '' });
      return;
    }
    const prev = { ...(config.profileOverrides || {}) };
    delete prev[selectedId];
    onUpdateConfig({ profileOverrides: prev });
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    const baseVer = newInstBase || selectedVersion?.id || versions[0]?.id;
    if (!baseVer) return;
    await onCreateInstance({
      name: newInstName.trim() || `${baseVer} Instance`,
      versionId: baseVer,
      copyFromGameDir: cloneFromCurrent ? effectiveGameDir : '',
      iconUrl: newInstIcon || DEFAULT_BLOCK_ICON
    });
    setNewInstName('');
    setNewInstIcon(DEFAULT_BLOCK_ICON);
    setCloneFromCurrent(false);
    setCreateOpen(false);
  };

  const handlePickCustomIcon = async (applyFn) => {
    try {
      const dataUrl = await onPickInstanceIcon?.();
      if (dataUrl) applyFn(dataUrl);
    } catch {
      // Ignore canceled/unreadable image
    }
  };

  const handleAddLocalMods = async () => {
    if (!instanceModsDir) return;
    const res = await window.glaunch.addLocalContent({
      targetDir: instanceModsDir,
      projectType: 'mod'
    });
    if (!res?.canceled && res?.items) {
      setInstanceMods(res.items);
    }
  };

  const handleToggleInstanceMod = async (fileName) => {
    const next = await window.glaunch.toggleContent({
      targetDir: instanceModsDir,
      fileName,
      projectType: 'mod'
    });
    setInstanceMods(next || []);
  };

  const handleDeleteInstanceMod = async (fileName) => {
    const next = await window.glaunch.deleteContent({
      targetDir: instanceModsDir,
      fileName,
      projectType: 'mod'
    });
    setInstanceMods(next || []);
  };

  const filteredInstanceMods = useMemo(() => {
    const q = modFilter.trim().toLowerCase();
    if (!q) return instanceMods;
    return instanceMods.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q)
    );
  }, [instanceMods, modFilter]);

  const handleTriggerLaunch = () => {
    let quickPlay = null;
    if (quickPlayValue.startsWith('world:')) {
      quickPlay = { type: 'world', value: quickPlayValue.slice('world:'.length) };
    } else if (quickPlayValue.startsWith('server:')) {
      quickPlay = { type: 'server', value: quickPlayValue.slice('server:'.length) };
    }
    onLaunch(selectedId, quickPlay);
  };

  const isBusy = status === 'preparing';
  const isRunning = status === 'running';
  const hasQuickPlay = quickPlayTargets.worlds.length > 0 || quickPlayTargets.servers.length > 0;

  return (
    <div className="flex-1 flex flex-col justify-between p-8 md:p-10 overflow-y-auto">
      {/* Top Meta & Actions */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-zinc-400 uppercase">
          {selectedInstance && (
            <span className="px-2 py-0.5 rounded-[3px] accent-bg font-semibold">
              INSTANCE
            </span>
          )}
          <span className="px-2 py-0.5 rounded-[3px] bg-white/[0.06] text-zinc-200 border border-white/10">
            {effectiveLoader}
          </span>
          <span>·</span>
          <span>MC {effectiveMcVersion}</span>
          <span>·</span>
          <span>JAVA {effectiveRequiredJava}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {exportNotice && (
            <span className="font-mono text-[10.5px] text-zinc-400 mr-2">{exportNotice}</span>
          )}
          <button
            type="button"
            onClick={togglePin}
            title={isPinned ? 'Unpin from sidebar' : 'Pin to sidebar'}
            className={`p-2 rounded-[4px] border transition-colors ${isPinned
              ? 'accent-border accent-bg-soft accent-text'
              : 'border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenFolder(effectiveGameDir)}
            title="Open game directory"
            className="p-2 rounded-[4px] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={async () => {
              const saved = await onExportInstance(selectedId);
              if (saved) {
                setExportNotice('Exported .mrpack');
                setTimeout(() => setExportNotice(''), 3000);
              }
            }}
            title="Export as .mrpack bundle"
            className="p-2 rounded-[4px] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setOverrideOpen((v) => !v);
              setCreateOpen(false);
              setModsOpen(false);
              setIconPickerOpen(false);
            }}
            title="Instance & JVM overrides"
            className={`p-2 rounded-[4px] border transition-colors ${overrideOpen
              ? 'border-white/25 bg-white/[0.08] text-white'
              : 'border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Hero Centerpiece */}
      <div className="my-auto py-5 space-y-5 max-w-2xl">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              setIconPickerOpen((v) => !v);
              setCreateOpen(false);
              setOverrideOpen(false);
              setModsOpen(false);
            }}
            title="Change instance block icon or image"
            className="group relative rounded-[6px] shrink-0 focus:outline-none"
          >
            <InstanceIcon
              iconUrl={effectiveIconUrl}
              name={displayName}
              size={54}
              className="rounded-[6px] border border-white/15 group-hover:border-white/40 transition-colors"
            />
            <span className="absolute inset-0 rounded-[6px] bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <ImageIcon className="w-4 h-4 text-zinc-100" />
            </span>
          </button>

          <div className="space-y-1 min-w-0">
            <h1 className="text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] text-zinc-50 leading-tight truncate">
              {displayName}
            </h1>
            <p className="text-[12.5px] text-zinc-400 font-mono truncate">
              Game Dir · {effectiveGameDir}
            </p>
          </div>
        </div>

        {iconPickerOpen && (
          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/15 space-y-3 max-w-lg animate-dropdown-in">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] tracking-[0.14em] text-zinc-400 uppercase">
                Instance Icon · {displayName}
              </span>
              <button
                type="button"
                onClick={() => setIconPickerOpen(false)}
                className="text-zinc-500 hover:text-zinc-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <InstanceIconPicker
              value={effectiveIconUrl}
              onChange={(iconUrl) => updateOverride({ iconUrl })}
              onPickCustom={() => handlePickCustomIcon((iconUrl) => updateOverride({ iconUrl }))}
            />
          </div>
        )}

        {/* Version / Instance Switcher + New Instance */}
        <div className="flex items-center gap-2 max-w-lg" ref={pickerRef}>
          <div className="relative flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              disabled={isBusy || isRunning}
              className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[5px] bg-[#111113] border border-white/10 hover:border-white/25 transition-colors disabled:opacity-50"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <InstanceIcon iconUrl={effectiveIconUrl} name={displayName} size={20} />
                <span className="text-[13px] font-medium text-zinc-100 truncate">
                  {displayName}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-[10px] text-zinc-500 uppercase">
                  {(instances?.length || 0) + versions.length} Profiles
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${pickerOpen ? 'rotate-180' : ''
                    }`}
                />
              </div>
            </button>

            {pickerOpen && (
              <div className="absolute left-0 right-0 mt-1.5 bg-[#111113] border border-white/15 rounded-[6px] shadow-2xl z-30 overflow-hidden animate-dropdown-in">
                <div className="flex items-center gap-2 px-3 py-2 border-b border-white/[0.08]">
                  <Search className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter instances & versions..."
                    className="w-full bg-transparent text-[12.5px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
                  />
                  {search && (
                    <button type="button" onClick={() => setSearch('')} className="text-zinc-500 hover:text-zinc-200">
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="max-h-60 overflow-y-auto py-1">
                  {filteredInstances.length > 0 && (
                    <div className="px-3 py-1 font-mono text-[9.5px] tracking-[0.14em] text-zinc-500 uppercase">
                      Instances
                    </div>
                  )}
                  {filteredInstances.map((inst) => (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => {
                        onSelectVersion(inst.id);
                        setPickerOpen(false);
                        setSearch('');
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-left transition-colors ${inst.id === selectedId ? 'bg-white/10 text-white' : 'text-zinc-300 hover:bg-white/[0.04]'
                        }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <InstanceIcon iconUrl={inst.iconUrl} name={inst.name} size={20} />
                        <span className="text-[12.5px] font-medium truncate">{inst.name}</span>
                      </div>
                      <span className="font-mono text-[10px] text-zinc-500 uppercase ml-3 shrink-0">
                        {inst.loader} · {inst.mcVersion}
                      </span>
                    </button>
                  ))}

                  {filteredVersions.length > 0 && (
                    <div className="px-3 pt-2 pb-1 font-mono text-[9.5px] tracking-[0.14em] text-zinc-500 uppercase">
                      Versions
                    </div>
                  )}
                  {filteredVersions.map((ver) => (
                    <button
                      key={ver.id}
                      type="button"
                      onClick={() => {
                        onSelectVersion(ver.id);
                        setPickerOpen(false);
                        setSearch('');
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-left transition-colors ${ver.id === selectedId ? 'bg-white/10 text-white' : 'text-zinc-300 hover:bg-white/[0.04]'
                        }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <InstanceIcon
                          iconUrl={config.profileOverrides?.[ver.id]?.iconUrl}
                          name={ver.name}
                          size={20}
                        />
                        <span className="text-[12.5px] font-medium truncate">{ver.name}</span>
                      </div>
                      <span className="font-mono text-[10px] text-zinc-500 uppercase ml-3 shrink-0">
                        {ver.loader} · {ver.mcVersion}
                      </span>
                    </button>
                  ))}

                  {filteredInstances.length === 0 && filteredVersions.length === 0 && (
                    <div className="px-3 py-4 text-center text-xs text-zinc-500">
                      No matching instances or versions.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isBusy || isRunning}
            onClick={() => {
              setCreateOpen((v) => !v);
              setOverrideOpen(false);
              setModsOpen(false);
              setIconPickerOpen(false);
              setNewInstIcon(DEFAULT_BLOCK_ICON);
              setNewInstBase(selectedVersion?.id || versions[0]?.id || '');
            }}
            title="Create new isolated instance"
            className={`h-[42px] px-3 rounded-[5px] border text-[12px] font-medium flex items-center gap-1.5 shrink-0 transition-colors ${createOpen
              ? 'accent-bg border-transparent'
              : 'bg-[#111113] border-white/10 text-zinc-300 hover:border-white/25'
              }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        {/* Create New Instance Drawer */}
        {createOpen && (
          <form
            onSubmit={handleCreateSubmit}
            className="p-4 rounded-[6px] bg-[#111113] border border-white/15 space-y-3 max-w-lg animate-dropdown-in"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] tracking-[0.14em] text-zinc-400 uppercase">
                New Isolated Instance
              </span>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-zinc-500 hover:text-zinc-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Instance Name</label>
                <input
                  type="text"
                  autoFocus
                  value={newInstName}
                  onChange={(e) => setNewInstName(e.target.value)}
                  placeholder="e.g. 1.21.4 · SMP"
                  className="w-full bg-[#09090B] border border-white/10 rounded-[4px] px-2.5 py-1.5 text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Base Version</label>
                <select
                  value={newInstBase}
                  onChange={(e) => setNewInstBase(e.target.value)}
                  className="w-full bg-[#09090B] border border-white/10 rounded-[4px] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:outline-none"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.loader})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="pt-1 border-t border-white/[0.06]">
              <label className="block text-[11px] text-zinc-400 mb-1.5">Instance Icon</label>
              <InstanceIconPicker
                value={newInstIcon}
                onChange={setNewInstIcon}
                onPickCustom={() => handlePickCustomIcon(setNewInstIcon)}
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-[11.5px] text-zinc-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cloneFromCurrent}
                  onChange={(e) => setCloneFromCurrent(e.target.checked)}
                  className="accent-white"
                />
                <span>Clone mods & configs from current profile</span>
              </label>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-[4px] accent-bg text-[11.5px] font-semibold"
              >
                Create
              </button>
            </div>
          </form>
        )}

        {/* Profile / Instance Override Drawer */}
        {overrideOpen && (
          <div className="p-4 rounded-[6px] bg-[#111113] border border-white/10 space-y-3 max-w-lg animate-dropdown-in">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] tracking-[0.14em] text-zinc-400 uppercase">
                {selectedInstance ? 'Instance Settings' : 'Profile Overrides'} · {displayName}
              </span>
              <button
                type="button"
                onClick={resetOverride}
                className="text-[11px] text-zinc-500 hover:text-zinc-200 transition-colors"
              >
                Reset
              </button>
            </div>

            {selectedInstance && (
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Instance Name</label>
                <input
                  type="text"
                  value={selectedInstance.name}
                  onChange={(e) => onUpdateInstance(selectedInstance.id, { name: e.target.value })}
                  className="w-full bg-[#09090B] border border-white/10 rounded-[4px] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:outline-none focus:border-white/30"
                />
              </div>
            )}

            <div className="pt-1 border-t border-white/[0.06]">
              <label className="block text-[11px] text-zinc-400 mb-1.5">Instance Icon</label>
              <InstanceIconPicker
                value={effectiveIconUrl}
                onChange={(iconUrl) => updateOverride({ iconUrl })}
                onPickCustom={() => handlePickCustomIcon((iconUrl) => updateOverride({ iconUrl }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Memory (MB)</label>
                <input
                  type="number"
                  min={512}
                  max={32768}
                  step={256}
                  value={selectedInstance ? selectedInstance.ramMb || '' : override.ramMb || ''}
                  placeholder={`${config.ramMb} (global)`}
                  onChange={(e) =>
                    updateOverride({
                      ramMb: e.target.value ? Number.parseInt(e.target.value, 10) : null
                    })
                  }
                  className="w-full bg-[#09090B] border border-white/10 rounded-[4px] px-2.5 py-1.5 text-[12px] font-mono text-zinc-100 focus:outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Java Runtime</label>
                <select
                  value={effectiveJavaPath}
                  onChange={(e) => updateOverride({ javaPath: e.target.value || '' })}
                  className="w-full bg-[#09090B] border border-white/10 rounded-[4px] px-2.5 py-1.5 text-[12px] text-zinc-100 focus:outline-none focus:border-white/30"
                >
                  <option value="">Auto (Java {effectiveRequiredJava})</option>
                  {runtimes.map((r) => (
                    <option key={r.path} value={r.path}>
                      Java {r.major} ({r.rawVersion})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Extra JVM Args</label>
              <input
                type="text"
                value={effectiveJvmArgs}
                placeholder="Optional flags for this profile..."
                onChange={(e) => updateOverride({ jvmArgs: e.target.value })}
                className="w-full bg-[#09090B] border border-white/10 rounded-[4px] px-2.5 py-1.5 text-[12px] font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
              />
            </div>

            {!selectedInstance ? (
              <div className="flex items-center justify-between pt-1 border-t border-white/[0.06]">
                <div className="min-w-0 pr-3">
                  <div className="text-[11px] text-zinc-300">Isolated Instance Folder</div>
                  <div className="font-mono text-[10px] text-zinc-500 truncate">
                    {override.gameDir || `${config.minecraftDir} (shared)`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateOverride({
                      gameDir: override.gameDir
                        ? undefined
                        : `${config.minecraftDir}\\instances\\${selectedId}`
                    })
                  }
                  className={`px-2.5 py-1 rounded-[4px] border text-[11px] font-medium shrink-0 transition-colors ${override.gameDir
                    ? 'bg-white text-black border-white'
                    : 'border-white/15 text-zinc-300 hover:bg-white/[0.04]'
                    }`}
                >
                  {override.gameDir ? 'Isolated' : 'Isolate'}
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                <span className="text-[11px] text-zinc-500">Remove this instance</span>
                <button
                  type="button"
                  onClick={() => {
                    if (confirmDeleteInst) {
                      onDeleteInstance(selectedInstance.id, true);
                      setOverrideOpen(false);
                      setConfirmDeleteInst(false);
                    } else {
                      setConfirmDeleteInst(true);
                    }
                  }}
                  onBlur={() => setConfirmDeleteInst(false)}
                  className={`px-2.5 py-1 rounded-[4px] text-[11px] font-medium flex items-center gap-1 ${confirmDeleteInst
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                    : 'text-zinc-400 hover:text-red-400'
                    }`}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{confirmDeleteInst ? 'Confirm Delete (+ files)' : 'Delete Instance'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Smart Crash Diagnosis Banner */}
        {crashReport && (
          <div className="p-3 rounded-[5px] bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-4 max-w-xl animate-dropdown-in">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-red-200 truncate">
                  {crashReport.title}
                </div>
                <div className="text-[11px] text-red-300/80 truncate">{crashReport.detail}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onCrashAction(crashReport)}
                className="px-2.5 py-1 rounded-[4px] bg-white text-black hover:bg-zinc-200 text-[11px] font-semibold"
              >
                {crashReport.actionLabel}
              </button>
              <button
                type="button"
                onClick={onDismissCrash}
                className="p-1 text-red-400 hover:text-red-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Primary Action Row + Quick-Play */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {isRunning ? (
              <button
                type="button"
                onClick={onKill}
                className="h-11 px-7 rounded-[5px] bg-[#18181B] border border-red-500/40 text-red-300 hover:bg-red-500/15 text-[13px] font-semibold tracking-[0.06em] uppercase flex items-center gap-2.5 transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop Game</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleTriggerLaunch}
                disabled={isBusy}
                className="h-11 px-8 rounded-[5px] accent-bg accent-glow disabled:opacity-60 text-[13px] font-semibold tracking-[0.08em] uppercase flex items-center gap-2.5"
              >
                <Play className={`w-3.5 h-3.5 fill-current ${isBusy ? 'animate-pulse' : ''}`} />
                <span>{isBusy ? 'Preparing...' : 'Launch'}</span>
              </button>
            )}

            {hasQuickPlay && (
              <div className="h-11 flex items-center gap-2 px-3 rounded-[5px] bg-[#111113] border border-white/[0.08]">
                {quickPlayValue.startsWith('server:') ? (
                  <Server className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                )}
                <select
                  value={quickPlayValue}
                  disabled={isBusy || isRunning}
                  onChange={(e) => setQuickPlayValue(e.target.value)}
                  className="bg-transparent text-[12px] text-zinc-200 focus:outline-none max-w-[180px]"
                >
                  <option value="" className="bg-[#111113]">
                    Quick Play: Title Screen
                  </option>
                  {quickPlayTargets.worlds.length > 0 && (
                    <optgroup label="Singleplayer Worlds" className="bg-[#111113]">
                      {quickPlayTargets.worlds.map((w) => (
                        <option key={`w:${w.folder}`} value={`world:${w.folder}`} className="bg-[#111113]">
                          World: {w.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {quickPlayTargets.servers.length > 0 && (
                    <optgroup label="Multiplayer Servers" className="bg-[#111113]">
                      {quickPlayTargets.servers.map((s, idx) => (
                        <option key={`s:${idx}`} value={`server:${s.ip}`} className="bg-[#111113]">
                          Server: {s.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setModsOpen((v) => !v);
                setCreateOpen(false);
                setOverrideOpen(false);
                setIconPickerOpen(false);
              }}
              className={`h-11 px-4 rounded-[5px] border text-[12px] font-medium flex items-center gap-2 transition-colors ${modsOpen
                ? 'accent-border accent-bg-soft text-zinc-100'
                : 'bg-[#111113] border-white/[0.08] text-zinc-300 hover:text-zinc-100 hover:border-white/20'
                }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Mods ({instanceMods.length})</span>
            </button>

            <button
              type="button"
              onClick={onToggleConsole}
              className={`h-11 px-4 rounded-[5px] border text-[12px] font-medium flex items-center gap-2 transition-colors ${consoleOpen
                ? 'bg-white/[0.08] border-white/25 text-zinc-100'
                : 'bg-[#111113] border-white/[0.08] text-zinc-400 hover:text-zinc-200 hover:border-white/20'
                }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Console</span>
            </button>
          </div>

          {modsOpen && (
            <div className="p-4 rounded-[6px] bg-[#111113] border border-white/15 space-y-3 max-w-xl animate-dropdown-in">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <InstanceIcon iconUrl={effectiveIconUrl} name={displayName} size={22} />
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-zinc-100 truncate">
                      {displayName} · Mod List ({instanceMods.length})
                    </div>
                    <div className="font-mono text-[10px] text-zinc-500 truncate">
                      {instanceModsDir}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenFolder(instanceModsDir)}
                    title="Open mods folder"
                    className="p-1.5 rounded-[4px] border border-white/10 text-zinc-400 hover:text-zinc-100"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setModsOpen(false)}
                    className="p-1.5 text-zinc-500 hover:text-zinc-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] bg-[#09090B] border border-white/10 flex-1 min-w-0">
                  <Search className="w-3 h-3 text-zinc-500 shrink-0" />
                  <input
                    type="text"
                    value={modFilter}
                    onChange={(e) => setModFilter(e.target.value)}
                    placeholder="Filter instance mods..."
                    className="w-full bg-transparent text-[11.5px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddLocalMods}
                  className="px-2.5 py-1.5 rounded-[4px] border border-white/15 bg-[#09090B] hover:bg-white/[0.06] text-[11.5px] font-medium text-zinc-200 flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add .jar</span>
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
                {modsLoading && instanceMods.length === 0 ? (
                  <div className="py-6 text-center font-mono text-[11px] text-zinc-500">
                    Scanning instance mods...
                  </div>
                ) : filteredInstanceMods.length === 0 ? (
                  <div className="py-6 px-4 text-center text-[11.5px] text-zinc-500">
                    {instanceMods.length === 0
                      ? 'No mods installed in this instance yet. Add a .jar file or browse Modrinth.'
                      : 'No mods match your search.'}
                  </div>
                ) : (
                  filteredInstanceMods.map((mod) => (
                    <div
                      key={mod.fileName}
                      className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-white/[0.02]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {mod.iconUrl ? (
                          <img
                            src={mod.iconUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className={`w-7 h-7 rounded-[4px] border border-white/10 object-cover shrink-0 ${
                              mod.enabled ? '' : 'opacity-40 grayscale'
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
                                mod.enabled ? 'text-zinc-100' : 'text-zinc-500 line-through'
                              }`}
                            >
                              {mod.name}
                            </span>
                            {mod.version && (
                              <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                                {mod.version}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-zinc-500 truncate">
                            {mod.fileName}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleInstanceMod(mod.fileName)}
                          title={mod.enabled ? 'Disable mod' : 'Enable mod'}
                          className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                            mod.enabled ? 'accent-bg' : 'bg-zinc-800'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: mod.enabled ? 'var(--accent-fg)' : undefined }}
                            className={`w-4 h-4 rounded-full transition-transform ${
                              mod.enabled ? 'translate-x-4' : 'bg-zinc-500 translate-x-0'
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteInstanceMod(mod.fileName)}
                          title={`Remove ${mod.fileName}`}
                          aria-label={`Remove ${mod.name}`}
                          className="p-1 rounded text-zinc-500 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {(isBusy || (progress && progress.percent > 0 && progress.percent < 100)) && (
            <div className="max-w-md space-y-1.5 pt-1 animate-view-enter">
              <div className="flex items-center justify-between font-mono text-[11px] text-zinc-400">
                <span className="truncate">{progress?.message || 'Preparing launch...'}</span>
                <span className="tabular-nums ml-2">{progress?.percent ?? 0}%</span>
              </div>
              <div className="h-[2px] w-full bg-white/10 overflow-hidden rounded-full relative">
                <div
                  className="h-full accent-bar transition-all duration-200 relative progress-shimmer"
                  style={{ width: `${Math.min(100, Math.max(2, progress?.percent ?? 5))}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Swiss 3-Column Spec Strip */}
      <div className="grid grid-cols-3 border-t border-white/[0.08] pt-4 gap-6">
        <div>
          <div className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
            Allocated RAM
          </div>
          <div className="mt-1 font-mono text-[13px] text-zinc-100 tabular-nums">
            {(effectiveRamMb / 1024).toFixed(1)} GB{' '}
            <span className="text-zinc-500 text-[11px]">({effectiveRamMb} MB)</span>
          </div>
        </div>

        <div className="border-l border-white/[0.08] pl-6">
          <div className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
            Java Runtime
          </div>
          <div className="mt-1 font-mono text-[13px] text-zinc-100 truncate">
            {matchingRuntime
              ? `Java ${matchingRuntime.major} (${matchingRuntime.vendor})`
              : `Auto-download Java ${effectiveRequiredJava}`}
          </div>
        </div>

        <div className="border-l border-white/[0.08] pl-6">
          <div className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
            Last Played
          </div>
          <div className="mt-1 font-mono text-[13px] text-zinc-100">
            {formatRelativeTime(effectiveLastPlayed)}
          </div>
        </div>
      </div>
    </div>
  );
}
