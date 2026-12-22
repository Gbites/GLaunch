import React from 'react';
import { Minus, Square, Copy, X, ArrowUpCircle } from 'lucide-react';
import { getPlatform } from '../utils/pathJoin';

export default function TitleBar({ status, isMaximized, updateInfo, onToggleMaximize, onOpenUpdate }) {
  const isMac = getPlatform() === 'darwin';
  const statusMap = {
    idle: { label: 'READY', dot: 'bg-zinc-500' },
    preparing: { label: 'PREPARING', dot: 'bg-amber-400 animate-pulse' },
    running: { label: 'RUNNING', dot: 'bg-emerald-400 animate-pulse' }
  };
  const st = statusMap[status] || statusMap.idle;

  return (
    <header
      onDoubleClick={isMac ? onToggleMaximize : undefined}
      className={`h-[38px] shrink-0 bg-[#09090B] border-b border-white/[0.08] flex items-center justify-between pr-3.5 drag-region ${isMac ? 'pl-[78px]' : 'pl-3.5'}`}
    >
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 group">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            style={{ color: 'rgb(var(--accent-rgb))' }}
            className="transition-transform duration-300 group-hover:rotate-90"
          >
            <rect x="1.5" y="1.5" width="13" height="13" rx="2" stroke="currentColor" strokeWidth="1.5" />
            <path d="M5.5 8H10.5V10.5H5.5V5.5H10.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
          </svg>
          <span className="text-[11px] font-semibold tracking-[0.22em] text-zinc-100 uppercase">
            GLaunch
          </span>
        </div>

        <span className="h-3 w-[1px] bg-white/10" />

        <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.12em] text-zinc-400">
          <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
          <span>{st.label}</span>
        </div>

        {updateInfo?.hasUpdate && (
          <button
            type="button"
            onClick={onOpenUpdate}
            className="no-drag px-2 py-0.5 rounded-[3px] accent-bg text-[10px] font-mono font-semibold flex items-center gap-1 animate-pulse"
          >
            <ArrowUpCircle className="w-3 h-3" />
            <span>Update v{updateInfo.latestVersion}</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-4 h-full">
        <span className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
          Made by Gbites
        </span>
        {!isMac && (
          <div className="flex items-center h-full no-drag -mr-2">
            <button
              type="button"
              onClick={() => window.glaunch.minimize()}
              aria-label="Minimize window"
              className="w-10 h-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] transition-colors"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMaximize}
              aria-label="Maximize window"
              className="w-10 h-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] transition-colors"
            >
              {isMaximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => window.glaunch.close()}
              aria-label="Close window"
              className="w-10 h-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-red-500/80 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
