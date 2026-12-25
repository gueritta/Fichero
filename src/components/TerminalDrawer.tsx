import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ChevronDown,
  Copy,
  Maximize2,
  Minimize2,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type { PacketTelemetry, StudioLogEntry } from '../utils/studioLog';

export type TerminalTab = 'console' | 'cli' | 'hex';
type LogFilter = 'all' | 'warn' | 'error';

interface TerminalDrawerProps {
  open: boolean;
  height: number;
  expandedMobile: boolean;
  logs: StudioLogEntry[];
  telemetry: PacketTelemetry | null;
  cliHistory: string[];
  onClose: () => void;
  onResize: (height: number) => void;
  onToggleExpandMobile: () => void;
  onClearLogs: () => void;
  onRunCommand: (cmd: string) => void;
  onToast: (msg: string) => void;
}

const LEVEL_BADGE: Record<StudioLogEntry['level'], string> = {
  info: 'text-[#8e96a6]',
  warn: 'text-amber-400',
  error: 'text-red-400',
  packet: 'text-[#e85d2a]',
};

const SOURCE_COLOR: Record<StudioLogEntry['source'], string> = {
  preview: 'text-sky-400',
  print: 'text-[#e85d2a]',
  printer: 'text-emerald-400',
  assets: 'text-violet-400',
  scene: 'text-cyan-400',
  cli: 'text-amber-300',
  engine: 'text-[#c5cbd6]',
};

export const TerminalDrawer: React.FC<TerminalDrawerProps> = ({
  open,
  height,
  expandedMobile,
  logs,
  telemetry,
  cliHistory,
  onClose,
  onResize,
  onToggleExpandMobile,
  onClearLogs,
  onRunCommand,
  onToast,
}) => {
  const [tab, setTab] = useState<TerminalTab>('console');
  const [filter, setFilter] = useState<LogFilter>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [cmdInput, setCmdInput] = useState('');
  const [histIdx, setHistIdx] = useState<number>(-1);
  const [draftBeforeHist, setDraftBeforeHist] = useState('');

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragStartRef = useRef<{ y: number; h: number } | null>(null);

  const filteredLogs = useMemo(() => {
    if (filter === 'all') return logs;
    if (filter === 'warn') return logs.filter((l) => l.level === 'warn' || l.level === 'error');
    return logs.filter((l) => l.level === 'error');
  }, [logs, filter]);

  const warnCount = useMemo(() => logs.filter((l) => l.level === 'warn').length, [logs]);
  const errorCount = useMemo(() => logs.filter((l) => l.level === 'error').length, [logs]);

  useEffect(() => {
    if (!open || !autoScroll || tab === 'hex') return;
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [filteredLogs.length, open, autoScroll, tab]);

  useEffect(() => {
    if (open && tab === 'cli') {
      const t = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [open, tab]);

  if (!open) return null;

  const handlePointerDownResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragStartRef.current = { y: e.clientY, h: height };
  };

  const handlePointerMoveResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const delta = dragStartRef.current.y - e.clientY;
    const maxH = Math.max(220, Math.floor(window.innerHeight * 0.65));
    const nextH = Math.max(120, Math.min(maxH, dragStartRef.current.h + delta));
    onResize(nextH);
  };

  const handlePointerUpResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragStartRef.current = null;
  };

  const handleCopyLog = async () => {
    const text = filteredLogs
      .map((l) => {
        const t = new Date(l.ts).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
        return `[${t}] [${l.level.toUpperCase()}] [${l.source}] ${l.message}${l.detail ? ` — ${l.detail}` : ''}`;
      })
      .join('\n');
    try {
      await navigator.clipboard.writeText(text || '(empty log)');
      onToast('Copied console log');
    } catch {
      onToast('Clipboard unavailable');
    }
  };

  const submitCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = cmdInput.trim();
    if (!raw) return;
    onRunCommand(raw);
    setCmdInput('');
    setHistIdx(-1);
    setDraftBeforeHist('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cliHistory.length === 0) return;
      if (histIdx === -1) {
        setDraftBeforeHist(cmdInput);
        setHistIdx(0);
        setCmdInput(cliHistory[0]);
      } else if (histIdx < cliHistory.length - 1) {
        const next = histIdx + 1;
        setHistIdx(next);
        setCmdInput(cliHistory[next]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx === -1) return;
      if (histIdx === 0) {
        setHistIdx(-1);
        setCmdInput(draftBeforeHist);
      } else {
        const next = histIdx - 1;
        setHistIdx(next);
        setCmdInput(cliHistory[next]);
      }
    }
  };

  const panelStyle = expandedMobile
    ? { height: '72dvh' }
    : { height: `${height}px` };

  return (
    <section
      style={panelStyle}
      className="shrink-0 flex flex-col border-t border-[#2f333d] bg-[#0e0f12] text-[#d5d9e2] select-text z-20"
      aria-label="Studio Terminal"
    >
      {/* Drag Resize Handle */}
      <div
        onPointerDown={handlePointerDownResize}
        onPointerMove={handlePointerMoveResize}
        onPointerUp={handlePointerUpResize}
        onPointerCancel={handlePointerUpResize}
        title="Drag to resize terminal"
        className="h-1.5 w-full cursor-row-resize hover:bg-[#e85d2a]/60 transition-colors flex items-center justify-center shrink-0 touch-none"
      >
        <div className="w-10 h-0.5 rounded-full bg-[#323642]" />
      </div>

      {/* Header bar */}
      <div className="h-9 shrink-0 px-2.5 sm:px-3 border-b border-[#23262e] bg-[#141519] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 shrink-0">
          <Terminal className="w-3.5 h-3.5 text-[#e85d2a] mr-1 hidden sm:block" />
          {(
            [
              { id: 'console', label: 'Console' },
              { id: 'cli', label: 'Command' },
              { id: 'hex', label: 'Output / Hex' },
            ] as Array<{ id: TerminalTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-[#262932] text-white'
                  : 'text-[#8e96a6] hover:text-[#eceef2]'
              }`}
            >
              {t.label}
              {t.id === 'console' && (errorCount > 0 || warnCount > 0) && (
                <span
                  className={`ml-1.5 font-mono text-[9px] px-1 rounded ${
                    errorCount > 0 ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {errorCount > 0 ? `${errorCount}E` : `${warnCount}W`}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {tab === 'console' && (
            <div className="flex items-center p-0.5 rounded bg-[#0e0f12] border border-[#262932] text-[10px]">
              {(['all', 'warn', 'error'] as LogFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`px-1.5 py-0.5 rounded capitalize transition-colors ${
                    filter === f ? 'bg-[#262932] text-white' : 'text-[#7f8796] hover:text-[#eceef2]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {tab !== 'hex' && (
            <>
              <button
                type="button"
                onClick={() => setAutoScroll((v) => !v)}
                title={autoScroll ? 'Auto-scroll ON' : 'Auto-scroll OFF'}
                className={`p-1 rounded transition-colors ${
                  autoScroll ? 'text-[#e85d2a] bg-[#e85d2a]/10' : 'text-[#7f8796] hover:text-white'
                }`}
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleCopyLog}
                title="Copy log output"
                className="p-1 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731]"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onClearLogs}
                title="Clear console"
                className="p-1 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleExpandMobile}
            title={expandedMobile ? 'Restore height' : 'Maximize drawer'}
            className="min-[900px]:hidden p-1 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731]"
          >
            {expandedMobile ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onResize(128)}
            title="Snap minimize"
            className="hidden min-[900px]:flex p-1 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731]"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close terminal (Ctrl+`)"
            className="p-1 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      {tab === 'hex' ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 font-mono text-[11px] space-y-3">
          {!telemetry ? (
            <div className="text-[#6e7685] py-4">
              No raster telemetry captured yet. Edit the label or open Print Review to inspect GS v 0 byte counts and ESC/POS packet headers.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2 rounded bg-[#14161b] border border-[#23262e]">
                  <div className="text-[9px] uppercase text-[#7f8796]">Raster Size</div>
                  <div className="text-[#eceef2] tabular-nums">{telemetry.wBytes}B × {telemetry.heightDots}px</div>
                </div>
                <div className="p-2 rounded bg-[#14161b] border border-[#23262e]">
                  <div className="text-[9px] uppercase text-[#7f8796]">Total Bytes</div>
                  <div className="text-[#eceef2] tabular-nums">{telemetry.totalBytes.toLocaleString()} B</div>
                </div>
                <div className="p-2 rounded bg-[#14161b] border border-[#23262e]">
                  <div className="text-[9px] uppercase text-[#7f8796]">Render Time</div>
                  <div className="text-[#eceef2] tabular-nums">{telemetry.durationMs} ms</div>
                </div>
                <div className="p-2 rounded bg-[#14161b] border border-[#23262e]">
                  <div className="text-[9px] uppercase text-[#7f8796]">Ink Coverage</div>
                  <div className="text-[#eceef2] tabular-nums">
                    {telemetry.inkCoveragePct !== undefined ? `${telemetry.inkCoveragePct}%` : '—'}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-[10px] uppercase tracking-wide text-[#7f8796]">
                  FICHERO_6181 Control Packets ({telemetry.label})
                </div>
                <div className="p-2.5 rounded bg-[#14161b] border border-[#23262e] space-y-1.5">
                  {telemetry.commands.map((c, idx) => (
                    <div key={idx} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#98a0ae]">{c.name}</span>
                      <span className="text-[#e85d2a] tracking-wide">{c.hex}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-[10px] uppercase tracking-wide text-[#7f8796]">
                  GS v 0 Raster Payload Head
                </div>
                <div className="p-2.5 rounded bg-[#14161b] border border-[#23262e] text-[#c5cbd6] break-all leading-relaxed">
                  {telemetry.rasterHexHead || '—'}
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          <div
            ref={listRef}
            className="flex-1 min-h-0 overflow-y-auto px-3 py-2 font-mono text-[11px] leading-relaxed space-y-0.5"
          >
            {filteredLogs.length === 0 ? (
              <div className="text-[#6e7685] py-2">
                {tab === 'cli'
                  ? 'Type "help" to list available studio & printer commands.'
                  : 'No log entries matching current filter.'}
              </div>
            ) : (
              filteredLogs.map((entry) => {
                const timeStr = new Date(entry.ts).toLocaleTimeString([], {
                  hour12: false,
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });
                return (
                  <div
                    key={entry.id}
                    className={`flex items-start gap-2 px-1 -mx-1 rounded ${
                      entry.level === 'error'
                        ? 'bg-red-500/10'
                        : entry.level === 'warn'
                        ? 'bg-amber-500/5'
                        : ''
                    }`}
                  >
                    <span className="text-[#5c6370] shrink-0 tabular-nums">{timeStr}</span>
                    <span className={`shrink-0 uppercase text-[10px] w-12 ${LEVEL_BADGE[entry.level]}`}>
                      {entry.level === 'packet' ? 'pkt' : entry.level}
                    </span>
                    <span className={`shrink-0 w-14 ${SOURCE_COLOR[entry.source]}`}>
                      [{entry.source}]
                    </span>
                    <span className="text-[#e4e7ee] break-words min-w-0">
                      {entry.message}
                      {entry.detail && (
                        <span className="text-[#8e96a6]"> · {entry.detail}</span>
                      )}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {tab === 'cli' && (
            <form
              onSubmit={submitCommand}
              className="shrink-0 px-3 py-1.5 border-t border-[#23262e] bg-[#141519] flex items-center gap-2 font-mono text-[12px]"
            >
              <span className="text-[#e85d2a] select-none shrink-0">fichero&gt;</span>
              <input
                ref={inputRef}
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder='help · ls · status · density 7 · add text "Hello" · preview'
                spellCheck={false}
                autoComplete="off"
                className="flex-1 bg-transparent outline-none text-[#eceef2] placeholder:text-[#565d6a]"
              />
              <button
                type="submit"
                className="px-2 py-0.5 rounded bg-[#262932] hover:bg-[#e85d2a] text-[10px] text-white transition-colors shrink-0"
              >
                Run
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
};
