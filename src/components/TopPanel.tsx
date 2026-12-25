import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ChevronUp,
  Copy,
  History,
  ListOrdered,
  Maximize2,
  Minimize2,
  Repeat,
  RotateCcw,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type { HistoryNode, PrintJob, TopPanelTab } from '../types/studio';
import type { PacketTelemetry, StudioLogEntry } from '../utils/studioLog';

type TerminalSubTab = 'console' | 'cli' | 'hex';
type LogFilter = 'all' | 'warn' | 'error';

interface TopPanelProps {
  open: boolean;
  activeTab: TopPanelTab;
  height: number;
  expandedMobile: boolean;
  logs: StudioLogEntry[];
  telemetry: PacketTelemetry | null;
  cliHistory: string[];
  historyNodes: HistoryNode[];
  activeHistoryId: string | null;
  jobs: PrintJob[];
  terminalAlert: boolean;
  onTabChange: (tab: TopPanelTab) => void;
  onResize: (height: number) => void;
  onToggleExpandMobile: () => void;
  onClose: () => void;
  onClearLogs: () => void;
  onRunCommand: (cmd: string) => void;
  onRestoreHistoryNode: (node: HistoryNode) => void;
  onRepeatJob: (job: PrintJob) => void;
  onDeleteJob: (id: string) => void;
  onClearJobs: () => void;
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

export const TopPanel: React.FC<TopPanelProps> = ({
  open,
  activeTab,
  height,
  expandedMobile,
  logs,
  telemetry,
  cliHistory,
  historyNodes,
  activeHistoryId,
  jobs,
  terminalAlert,
  onTabChange,
  onResize,
  onToggleExpandMobile,
  onClose,
  onClearLogs,
  onRunCommand,
  onRestoreHistoryNode,
  onRepeatJob,
  onDeleteJob,
  onClearJobs,
  onToast,
}) => {
  const [termTab, setTermTab] = useState<TerminalSubTab>('console');
  const [filter, setFilter] = useState<LogFilter>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [cmdInput, setCmdInput] = useState('');
  const [histIdx, setHistIdx] = useState(-1);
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
  const orderedHistory = useMemo(() => [...historyNodes].reverse(), [historyNodes]);

  useEffect(() => {
    if (!open || activeTab !== 'terminal' || !autoScroll || termTab === 'hex') return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [filteredLogs.length, open, activeTab, autoScroll, termTab]);

  useEffect(() => {
    if (open && activeTab === 'terminal' && termTab === 'cli') {
      const t = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [open, activeTab, termTab]);

  if (!open) return null;

  const handlePointerDownResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragStartRef.current = { y: e.clientY, h: height };
  };

  const handlePointerMoveResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const delta = e.clientY - dragStartRef.current.y;
    const maxH = Math.max(240, Math.floor(window.innerHeight * 0.68));
    onResize(Math.max(130, Math.min(maxH, dragStartRef.current.h + delta)));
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
        const t = new Date(l.ts).toLocaleTimeString([], {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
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

  const computedHeight = expandedMobile ? '68dvh' : `${height}px`;

  return (
    <section
      style={{ height: computedHeight }}
      className="shrink-0 flex flex-col border-b border-[#2f333d] bg-[#111216] text-[#d5d9e2] z-30 shadow-xl"
      aria-label="Device Panel"
    >
      {/* Top Panel Header: History | Queue | Terminal + contextual actions + collapse/close */}
      <div className="h-9 shrink-0 px-2.5 sm:px-3 border-b border-[#23262e] bg-[#141519] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onTabChange('history')}
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
              activeTab === 'history' ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-white'
            }`}
          >
            <History className="w-3 h-3" />
            <span>History</span>
            <span className="font-mono text-[10px] text-[#7f8796]">({historyNodes.length})</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('queue')}
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
              activeTab === 'queue' ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-white'
            }`}
          >
            <ListOrdered className="w-3 h-3" />
            <span>Queue</span>
            <span className={`font-mono text-[10px] ${jobs.length > 0 ? 'text-[#e85d2a]' : 'text-[#7f8796]'}`}>
              ({jobs.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('terminal')}
            className={`relative px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
              activeTab === 'terminal' ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-white'
            }`}
          >
            <Terminal className="w-3 h-3" />
            <span>Terminal</span>
            {(errorCount > 0 || warnCount > 0) && (
              <span
                className={`ml-0.5 font-mono text-[9px] px-1 rounded ${
                  errorCount > 0 ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {errorCount > 0 ? `${errorCount}E` : `${warnCount}W`}
              </span>
            )}
            {terminalAlert && activeTab !== 'terminal' && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'terminal' && (
            <>
              <div className="flex items-center p-0.5 rounded bg-[#0e0f12] border border-[#262932] text-[10px]">
                {(['console', 'cli', 'hex'] as TerminalSubTab[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTermTab(st)}
                    className={`px-1.5 py-0.5 rounded capitalize transition-colors ${
                      termTab === st ? 'bg-[#262932] text-white' : 'text-[#7f8796] hover:text-white'
                    }`}
                  >
                    {st === 'cli' ? 'CLI' : st === 'hex' ? 'Hex' : 'Log'}
                  </button>
                ))}
              </div>
              {termTab === 'console' && (
                <div className="hidden sm:flex items-center p-0.5 rounded bg-[#0e0f12] border border-[#262932] text-[10px]">
                  {(['all', 'warn', 'error'] as LogFilter[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFilter(f)}
                      className={`px-1.5 py-0.5 rounded capitalize ${
                        filter === f ? 'bg-[#262932] text-white' : 'text-[#7f8796] hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              )}
              {termTab !== 'hex' && (
                <>
                  <button
                    type="button"
                    onClick={() => setAutoScroll((v) => !v)}
                    title={autoScroll ? 'Auto-scroll ON' : 'Auto-scroll OFF'}
                    className={`p-1 rounded ${autoScroll ? 'text-[#e85d2a] bg-[#e85d2a]/10' : 'text-[#7f8796] hover:text-white'}`}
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
                    title="Clear log"
                    className="p-1 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onToggleExpandMobile}
            title={expandedMobile ? 'Restore height' : 'Maximize panel'}
            className="min-[900px]:hidden p-1.5 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731]"
          >
            {expandedMobile ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Collapse top panel"
            aria-label="Collapse top panel"
            className="p-1.5 rounded text-[#c5cbd6] hover:text-white hover:bg-[#242731] flex items-center justify-center"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close top panel"
            aria-label="Close top panel"
            className="p-1.5 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731] flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* PANEL CONTENT */}
      {activeTab === 'history' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 bg-[#141519]">
          {orderedHistory.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-[#7f8796]">Edit the label to capture snapshots.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
              {orderedHistory.map((node) => {
                const isActive = node.id === activeHistoryId;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => onRestoreHistoryNode(node)}
                    className={`p-2 rounded-lg border flex items-center gap-2.5 text-left transition-colors ${
                      isActive
                        ? 'bg-[#e85d2a]/15 border-[#e85d2a]/60'
                        : 'bg-[#1c1e24] border-[#292c34] hover:border-[#3b404d]'
                    }`}
                  >
                    <div className="w-11 h-9 shrink-0 rounded bg-white border border-[#3a3e49] overflow-hidden flex items-center justify-center">
                      {node.thumbUrl ? (
                        <img src={node.thumbUrl} alt="" className="max-w-full max-h-full ink-crisp" />
                      ) : (
                        <RotateCcw className="w-3 h-3 text-[#7f8796]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-[#eceef2] truncate">{node.label}</div>
                      <div className="text-[10px] font-mono tabular-nums text-[#7f8796]">
                        {new Date(node.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                        {isActive ? ' · current' : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'queue' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 bg-[#141519]">
          <div className="space-y-2.5">
            {jobs.length > 0 && (
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onRepeatJob(jobs[0])}
                  className="px-2.5 py-1 rounded bg-[#e85d2a] hover:bg-[#f26c3b] text-white text-[11px] font-medium flex items-center gap-1"
                >
                  <Repeat className="w-3 h-3" /> Repeat last
                </button>
                <button
                  type="button"
                  onClick={onClearJobs}
                  className="text-[11px] text-[#7f8796] hover:text-[#e85d2a]"
                >
                  Clear queue
                </button>
              </div>
            )}
            {jobs.length === 0 ? (
              <div className="py-6 text-center text-[12px] text-[#7f8796]">
                No print or export jobs yet. Click Print to stage or export a raster.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="p-2.5 rounded-lg bg-[#1c1e24] border border-[#292c34] space-y-1.5"
                  >
                    <div className="flex items-center gap-2">
                      {job.thumbUrl && (
                        <img
                          src={job.thumbUrl}
                          alt=""
                          className="w-10 h-8 rounded bg-white border border-[#323642] object-contain shrink-0 ink-crisp"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-medium text-[#eceef2] truncate capitalize">
                          {job.mode} · {job.copies} {job.copies === 1 ? 'copy' : 'copies'}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-[#7f8796]">
                          {job.widthDots}×{job.heightDots} · D{job.density} S{job.speed}
                        </div>
                      </div>
                      <button
                        type="button"
                        title="Repeat job"
                        onClick={() => onRepeatJob(job)}
                        className="p-1 rounded text-[#98a0ae] hover:text-white hover:bg-[#2a2d36]"
                      >
                        <Repeat className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete job"
                        onClick={() => onDeleteJob(job.id)}
                        className="p-1 rounded text-[#7f8796] hover:text-[#e85d2a]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="text-[10px] text-[#98a0ae] flex items-center justify-between">
                      <span className="truncate">{job.note || job.status}</span>
                      <span className="font-mono uppercase text-[9px] text-[#7f8796] ml-2">{job.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'terminal' && (
        termTab === 'hex' ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-3 font-mono text-[11px] space-y-3 bg-[#0e0f12]">
            {!telemetry ? (
              <div className="text-[#6e7685] py-3">
                No raster telemetry yet. Edit the label or open Print to capture GS v 0 byte counts and packet headers.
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
                <div className="p-2.5 rounded bg-[#14161b] border border-[#23262e] space-y-1">
                  {telemetry.commands.map((c, i) => (
                    <div key={i} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#98a0ae]">{c.name}</span>
                      <span className="text-[#e85d2a]">{c.hex}</span>
                    </div>
                  ))}
                </div>
                <div className="p-2.5 rounded bg-[#14161b] border border-[#23262e] text-[#c5cbd6] break-all">
                  {telemetry.rasterHexHead || '—'}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col bg-[#0e0f12]">
            <div
              ref={listRef}
              className="flex-1 min-h-0 overflow-y-auto px-3 py-2 font-mono text-[11px] leading-relaxed space-y-0.5 select-text"
            >
              {filteredLogs.length === 0 ? (
                <div className="text-[#6e7685] py-2">
                  {termTab === 'cli'
                    ? 'Type "help" for studio commands (status, density, speed, preset, print, ls, set).'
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
                        entry.level === 'error' ? 'bg-red-500/10' : entry.level === 'warn' ? 'bg-amber-500/5' : ''
                      }`}
                    >
                      <span className="text-[#5c6370] shrink-0 tabular-nums">{timeStr}</span>
                      <span className={`shrink-0 uppercase text-[10px] w-11 ${LEVEL_BADGE[entry.level]}`}>
                        {entry.level === 'packet' ? 'pkt' : entry.level}
                      </span>
                      <span className={`shrink-0 w-14 ${SOURCE_COLOR[entry.source]}`}>[{entry.source}]</span>
                      <span className="text-[#e4e7ee] break-words min-w-0">
                        {entry.message}
                        {entry.detail && <span className="text-[#8e96a6]"> · {entry.detail}</span>}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
            {termTab === 'cli' && (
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
                  placeholder="help · status · density 7 · preset save Shipping · ls · set"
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
        )
      )}

      {/* Bottom Drag Resize Handle */}
      <div
        onPointerDown={handlePointerDownResize}
        onPointerMove={handlePointerMoveResize}
        onPointerUp={handlePointerUpResize}
        onPointerCancel={handlePointerUpResize}
        title="Drag to resize top panel"
        className="h-1.5 w-full cursor-row-resize hover:bg-[#e85d2a]/60 transition-colors flex items-center justify-center shrink-0 touch-none bg-[#111216]"
      >
        <div className="w-10 h-0.5 rounded-full bg-[#323642]" />
      </div>
    </section>
  );
};
