import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Trash2, X, Check, Bug } from 'lucide-react';

export default function ConsoleDrawer({ open, logs, onCopyDebugReport, onClear, onClose }) {
  const endRef = useRef(null);
  const [levelFilter, setLevelFilter] = useState('all'); // 'all' | 'error' | 'warn'
  const [query, setQuery] = useState('');
  const [copiedReport, setCopiedReport] = useState(false);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((line) => {
      if (levelFilter === 'error' && !/\[ERROR\]|\[STDERR\]|Exception|FATAL/i.test(line)) return false;
      if (levelFilter === 'warn' && !/\[WARN\]|WARN/i.test(line)) return false;
      if (q && !line.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, levelFilter, query]);

  useEffect(() => {
    if (open && endRef.current) {
      endRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [filteredLogs.length, open]);

  if (!open) return null;

  const copyLogs = () => {
    navigator.clipboard?.writeText(filteredLogs.join('\n'));
  };

  const handleDebugReport = async () => {
    const report = await onCopyDebugReport?.();
    if (report) {
      await navigator.clipboard?.writeText(report);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 1800);
    }
  };

  return (
    <div className="h-[220px] shrink-0 bg-[#09090B] border-t border-white/[0.1] flex flex-col animate-drawer-up">
      <div className="h-9 px-4 bg-[#111113] border-b border-white/[0.06] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] tracking-[0.14em] text-zinc-400 uppercase shrink-0">
            <span>Console</span>
            <span className="text-zinc-600">({filteredLogs.length})</span>
          </div>

          <div className="flex items-center gap-1 bg-[#09090B] p-0.5 rounded-[4px] border border-white/[0.08]">
            {[
              { id: 'all', label: 'All' },
              { id: 'error', label: 'Errors' },
              { id: 'warn', label: 'Warn' }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setLevelFilter(f.id)}
                className={`px-2 py-0.5 rounded-[3px] font-mono text-[10px] transition-colors ${
                  levelFilter === f.id ? 'accent-bg font-semibold' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter logs..."
            className="w-32 sm:w-44 bg-[#09090B] border border-white/[0.08] rounded-[4px] px-2 py-0.5 text-[11px] font-mono text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleDebugReport}
            title="Copy anonymized support bundle for Discord (gbite) / GitHub Issues"
            className="px-2 py-1 rounded-[4px] border border-white/10 text-[10.5px] font-mono text-zinc-300 hover:bg-white/[0.05] flex items-center gap-1"
          >
            {copiedReport ? <Check className="w-3 h-3 accent-text" /> : <Bug className="w-3 h-3" />}
            <span>{copiedReport ? 'Copied Bundle!' : 'Debug Report'}</span>
          </button>
          <button
            type="button"
            onClick={copyLogs}
            title="Copy filtered logs"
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
        {filteredLogs.length === 0 ? (
          <div className="text-zinc-600">
            {logs.length === 0 ? 'Waiting for launch output...' : 'No logs match current filter.'}
          </div>
        ) : (
          filteredLogs.map((line, i) => {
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
