import React, { useEffect, useRef } from 'react';
import { Copy, Trash2, X } from 'lucide-react';

export default function ConsoleDrawer({ open, logs, onClear, onClose }) {
  const endRef = useRef(null);

  useEffect(() => {
    if (open && endRef.current) {
      endRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [logs, open]);

  if (!open) return null;

  const copyLogs = () => {
    navigator.clipboard?.writeText(logs.join('\n'));
  };

  return (
    <div className="h-[200px] shrink-0 bg-[#09090B] border-t border-white/[0.1] flex flex-col animate-drawer-up">
      <div className="h-8 px-4 bg-[#111113] border-b border-white/[0.06] flex items-center justify-between">
        <div className="flex items-center gap-2 font-mono text-[10.5px] tracking-[0.14em] text-zinc-400 uppercase">
          <span>Console Output</span>
          <span className="text-zinc-600">({logs.length})</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={copyLogs}
            title="Copy all logs"
            className="p-1 rounded text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClear}
            title="Clear logs"
            className="p-1 rounded text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close console"
            className="p-1 rounded text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-2 font-mono text-[11px] leading-relaxed select-text">
        {logs.length === 0 ? (
          <div className="text-zinc-600">Waiting for launch output...</div>
        ) : (
          logs.map((line, i) => {
            const isErr = /\[ERROR\]|\[STDERR\]|Exception|FATAL/i.test(line);
            const isWarn = /\[WARN\]|WARN/i.test(line);
            return (
              <div
                key={i}
                className={
                  isErr ? 'text-red-400' : isWarn ? 'text-amber-300' : 'text-zinc-400'
                }
              >
                {line}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
}
