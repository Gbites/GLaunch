import React, { useState, useRef, useEffect } from 'react';
import { Play, Layers, Package, Palette, Settings, ChevronUp, Plus, Trash2, Check } from 'lucide-react';
import PlayerAvatar from './PlayerAvatar';
import InstanceIcon from './InstanceIcon';

const NAV_ITEMS = [
  { id: 'play', label: 'Play', icon: Play },
  { id: 'versions', label: 'Versions', icon: Layers },
  { id: 'mods', label: 'Mods', icon: Package },
  { id: 'customize', label: 'Customize', icon: Palette },
  { id: 'settings', label: 'Settings', icon: Settings }
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  config,
  instances,
  versions,
  authLoading,
  onSelectVersion,
  onLoginMicrosoft,
  onSwitchAccount,
  onAddOfflineAccount,
  onRemoveAccount,
  onOpenSkinModal
}) {
  const [accountOpen, setAccountOpen] = useState(false);
  const [newUser, setNewUser] = useState('');
  const popRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const accounts = config.accounts || [];
  const activeAccount =
    accounts.find((a) => a.id === config.activeAccountId) ||
    accounts[0] || { id: 'offline:player', type: 'offline', name: 'Player' };

  const allTargets = [...(instances || []), ...(versions || [])];
  const pinned = (config.pinnedVersions || [])
    .map((id) => allTargets.find((v) => v.id === id))
    .filter(Boolean)
    .slice(0, 5);

  const handleAddSubmit = (e) => {
    e.preventDefault();
    const cleaned = newUser.trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 16);
    if (!cleaned) return;
    onAddOfflineAccount(cleaned);
    setNewUser('');
  };

  return (
    <aside className="w-[208px] shrink-0 bg-[#111113] border-r border-white/[0.08] flex flex-col justify-between p-3">
      <div className="space-y-6">
        <nav className="space-y-1">
          <div className="px-2.5 pb-1.5 text-[10px] font-medium tracking-[0.16em] text-zinc-500 uppercase">
            Workspace
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`group w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[4px] text-[13px] font-medium relative ${
                  active
                    ? 'bg-[#18181B] text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] accent-bar rounded-r animate-nav-bar" />
                )}
                <Icon className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 group-hover:scale-110 ${active ? 'accent-text' : ''}`} />
                <span className="transition-transform duration-150 group-hover:translate-x-0.5">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {pinned.length > 0 && (
          <div className="space-y-1">
            <div className="px-2.5 pb-1.5 text-[10px] font-medium tracking-[0.16em] text-zinc-500 uppercase">
              Pinned
            </div>
            {pinned.map((ver) => {
              const selected = config.selectedVersionId === ver.id && activeTab === 'play';
              return (
                <button
                  key={ver.id}
                  type="button"
                  onClick={() => {
                    onSelectVersion(ver.id);
                    onSelectTab('play');
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-left transition-colors ${
                    selected
                      ? 'bg-white/[0.07] text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <InstanceIcon
                      iconUrl={ver.iconUrl || config.profileOverrides?.[ver.id]?.iconUrl}
                      name={ver.name}
                      size={16}
                    />
                    <span className="text-[12px] truncate">{ver.name}</span>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                    {ver.mcVersion}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Account Switcher (Microsoft + Offline) */}
      <div className="relative pt-3 border-t border-white/[0.08]" ref={popRef}>
        {accountOpen && (
          <div className="absolute bottom-full left-0 right-0 mb-2 bg-[#141417] border border-white/15 rounded-[6px] p-2 shadow-2xl z-30 space-y-2 animate-popover-in">
            <button
              type="button"
              disabled={authLoading}
              onClick={async () => {
                const ok = await onLoginMicrosoft();
                if (ok) setAccountOpen(false);
              }}
              className="w-full flex items-center justify-center gap-2 py-1.5 px-2.5 rounded-[4px] accent-bg disabled:opacity-60 text-[11.5px] font-semibold"
            >
              <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
                <rect x="0" y="0" width="5.3" height="5.3" fill="currentColor" />
                <rect x="6.7" y="0" width="5.3" height="5.3" fill="currentColor" />
                <rect x="0" y="6.7" width="5.3" height="5.3" fill="currentColor" />
                <rect x="6.7" y="6.7" width="5.3" height="5.3" fill="currentColor" />
              </svg>
              <span>{authLoading ? 'Signing in...' : 'Sign in with Microsoft'}</span>
            </button>

            {activeAccount.type === 'msa' && (
              <button
                type="button"
                onClick={() => {
                  setAccountOpen(false);
                  onOpenSkinModal(activeAccount);
                }}
                className="w-full py-1.5 px-2.5 rounded-[4px] border border-white/15 text-zinc-200 hover:bg-white/[0.06] text-[11.5px] font-medium transition-colors"
              >
                Manage Skin & Capes
              </button>
            )}

            <div className="border-t border-white/[0.08] pt-2">
              <div className="px-1.5 pb-1 text-[10px] font-medium tracking-[0.14em] text-zinc-500 uppercase">
                Accounts
              </div>
              <div className="max-h-36 overflow-y-auto space-y-0.5">
                {accounts.map((acc) => {
                  const isCurrent = acc.id === activeAccount.id;
                  return (
                    <div
                      key={acc.id}
                      className={`flex items-center justify-between gap-1.5 px-1.5 py-1 rounded-[4px] ${
                        isCurrent ? 'bg-white/10 text-white' : 'text-zinc-300 hover:bg-white/[0.05]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchAccount(acc.id);
                          setAccountOpen(false);
                        }}
                        className="flex items-center gap-2 flex-1 min-w-0 text-left"
                      >
                        <PlayerAvatar username={acc.name} skinUrl={acc.skinUrl} size={20} />
                        <div className="min-w-0 flex-1">
                          <div className="text-[12px] truncate leading-tight">{acc.name}</div>
                          <div className="font-mono text-[9px] text-zinc-500 uppercase">
                            {acc.type === 'msa' ? 'Microsoft' : 'Offline'}
                          </div>
                        </div>
                        {isCurrent && <Check className="w-3 h-3 text-zinc-300 shrink-0" />}
                      </button>
                      {(accounts.length > 1 || acc.type === 'msa') && (
                        <button
                          type="button"
                          onClick={() => onRemoveAccount(acc.id)}
                          aria-label={`Remove ${acc.name}`}
                          className="p-1 text-zinc-500 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleAddSubmit} className="flex items-center gap-1 pt-1 border-t border-white/[0.08]">
              <input
                type="text"
                value={newUser}
                onChange={(e) => setNewUser(e.target.value)}
                placeholder="Offline username..."
                maxLength={16}
                className="flex-1 min-w-0 bg-[#09090B] border border-white/10 rounded-[4px] px-2 py-1 text-[11.5px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/30 font-mono"
              />
              <button
                type="submit"
                aria-label="Add offline profile"
                className="p-1.5 rounded-[4px] bg-white/[0.08] border border-white/10 text-zinc-200 hover:bg-white/15 transition-colors"
              >
                <Plus className="w-3 h-3" />
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={() => setAccountOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2.5 p-2 rounded-[5px] hover:bg-white/[0.04] transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <PlayerAvatar username={activeAccount.name} skinUrl={activeAccount.skinUrl} size={28} />
            <div className="text-left min-w-0">
              <div className="text-[12.5px] font-medium text-zinc-100 truncate">
                {activeAccount.name}
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.08em] text-zinc-500 uppercase">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    activeAccount.type === 'msa' ? 'bg-emerald-400' : 'bg-zinc-600'
                  }`}
                />
                <span>{activeAccount.type === 'msa' ? 'Microsoft' : 'Offline'}</span>
              </div>
            </div>
          </div>
          <ChevronUp
            className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${
              accountOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>
    </aside>
  );
}
