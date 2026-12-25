import React from 'react';
import {
  ClipboardCopy,
  ClipboardPaste,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { HistoryNode, JobsSubTab, PrintJob, Snippet, ToolDrawerTab } from '../types/studio';

interface ToolsDrawerProps {
  activeTab: ToolDrawerTab;
  jobsSubTab: JobsSubTab;
  snippets: Snippet[];
  historyNodes: HistoryNode[];
  activeHistoryId: string | null;
  jobs: PrintJob[];
  hasSelection: boolean;
  onTabChange: (tab: ToolDrawerTab) => void;
  onJobsSubTabChange: (sub: JobsSubTab) => void;
  onCopySelected: () => void;
  onPasteClipboard: () => void;
  onInsertSnippet: (snippet: Snippet) => void;
  onDeleteSnippet: (id: string) => void;
  onRestoreHistoryNode: (node: HistoryNode) => void;
  onRepeatJob: (job: PrintJob) => void;
  onDeleteJob: (id: string) => void;
  onClearJobs: () => void;
  onClose?: () => void;
  isSheet?: boolean;
}

export const ToolsDrawer: React.FC<ToolsDrawerProps> = ({
  activeTab,
  jobsSubTab,
  snippets,
  historyNodes,
  activeHistoryId,
  jobs,
  hasSelection,
  onTabChange,
  onJobsSubTabChange,
  onCopySelected,
  onPasteClipboard,
  onInsertSnippet,
  onDeleteSnippet,
  onRestoreHistoryNode,
  onRepeatJob,
  onDeleteJob,
  onClearJobs,
  onClose,
  isSheet = false,
}) => {
  const orderedHistory = [...historyNodes].reverse();

  return (
    <aside
      className={
        isSheet
          ? 'w-full flex-1 flex flex-col min-h-0 bg-[#17181c]'
          : 'w-[264px] shrink-0 border-r border-[#292c34] bg-[#17181c] flex flex-col min-h-0'
      }
    >
      {/* Top header strictly for Snippets & Jobs */}
      <div className="p-2.5 border-b border-[#292c34] flex items-center gap-2">
        <div className="flex-1 grid grid-cols-2 gap-0.5 p-0.5 rounded-md bg-[#111214] border border-[#262932]">
          <button
            type="button"
            onClick={() => onTabChange('snippets')}
            className={`${
              isSheet ? 'py-2 text-[12px]' : 'py-1.5 text-[11px]'
            } font-medium rounded transition-colors ${
              activeTab === 'snippets' ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-[#eceef2]'
            }`}
          >
            Snippets
          </button>
          <button
            type="button"
            onClick={() => onTabChange('jobs')}
            className={`${
              isSheet ? 'py-2 text-[12px]' : 'py-1.5 text-[11px]'
            } font-medium rounded transition-colors ${
              activeTab === 'jobs' ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-[#eceef2]'
            }`}
          >
            Jobs
          </button>
        </div>
        {!isSheet && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-[#8e96a6] hover:text-white hover:bg-[#262932]"
            aria-label="Close drawer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* SNIPPETS + CROSS-PROJECT CLIPBOARD */}
        {activeTab === 'snippets' && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-[10px] font-medium uppercase tracking-wide text-[#7f8796]">
                Cross-Project Clipboard
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!hasSelection}
                  onClick={onCopySelected}
                  className="py-1.5 px-2 rounded-md bg-[#1e2026] hover:bg-[#272a33] disabled:opacity-40 disabled:cursor-not-allowed border border-[#2b2e37] text-[11px] text-[#eceef2] flex items-center justify-center gap-1.5"
                >
                  <ClipboardCopy className="w-3.5 h-3.5" /> Copy
                </button>
                <button
                  type="button"
                  onClick={onPasteClipboard}
                  className="py-1.5 px-2 rounded-md bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] text-[11px] text-[#eceef2] flex items-center justify-center gap-1.5"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#e85d2a]" /> Paste
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-[#262932]">
              <div className="text-[10px] font-medium uppercase tracking-wide text-[#7f8796]">
                Saved Snippets
              </div>
              <p className="text-[11px] text-[#8e96a6] leading-snug">
                Select any element on the canvas and click the bookmark icon in the Inspector to save reusable blocks.
              </p>
              {snippets.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-[#7f8796]">No saved snippets yet.</div>
              ) : (
                <div className="space-y-2">
                  {snippets.map((sn) => (
                    <div
                      key={sn.id}
                      className="p-2.5 rounded-lg bg-[#1e2026] border border-[#2b2e37] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[12px] font-medium text-[#eceef2] truncate">{sn.name}</div>
                        <div className="text-[10px] text-[#7f8796] font-mono">
                          {sn.elements.length} {sn.elements.length === 1 ? 'element' : 'elements'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onInsertSnippet(sn)}
                          className="p-1.5 rounded bg-[#2a2d36] hover:bg-[#e85d2a] text-white transition-colors"
                          title="Insert snippet"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSnippet(sn.id)}
                          className="p-1.5 rounded text-[#7f8796] hover:text-[#e85d2a] hover:bg-[#e85d2a]/10 transition-colors"
                          title="Delete snippet"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* JOBS (MERGED HISTORY | QUEUE TWO-SEGMENT DRAWER) */}
        {activeTab === 'jobs' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-md bg-[#111214] border border-[#262932]">
              <button
                type="button"
                onClick={() => onJobsSubTabChange('history')}
                className={`py-1 text-[11px] font-medium rounded transition-colors ${
                  jobsSubTab === 'history' ? 'bg-[#e85d2a] text-white' : 'text-[#8e96a6] hover:text-white'
                }`}
              >
                History ({historyNodes.length})
              </button>
              <button
                type="button"
                onClick={() => onJobsSubTabChange('queue')}
                className={`py-1 text-[11px] font-medium rounded transition-colors ${
                  jobsSubTab === 'queue' ? 'bg-[#e85d2a] text-white' : 'text-[#8e96a6] hover:text-white'
                }`}
              >
                Queue ({jobs.length})
              </button>
            </div>

            {jobsSubTab === 'history' ? (
              <div className="space-y-2">
                <p className="text-[11px] text-[#8e96a6] leading-snug">
                  Branch-safe snapshots. Restoring an earlier state never erases newer branches.
                </p>
                {orderedHistory.length === 0 ? (
                  <div className="py-6 text-center text-[12px] text-[#7f8796]">Edit the label to create snapshots.</div>
                ) : (
                  <div className="space-y-1.5">
                    {orderedHistory.map((node) => {
                      const isActive = node.id === activeHistoryId;
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => onRestoreHistoryNode(node)}
                          className={`w-full p-2 rounded-lg border flex items-center gap-2.5 text-left transition-colors ${
                            isActive
                              ? 'bg-[#e85d2a]/15 border-[#e85d2a]/60'
                              : 'bg-[#1e2026] border-[#292c34] hover:border-[#3b404d]'
                          }`}
                        >
                          <div className="w-10 h-8 shrink-0 rounded bg-white border border-[#3a3e49] overflow-hidden flex items-center justify-center">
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
            ) : (
              <div className="space-y-3">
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
                      Clear
                    </button>
                  </div>
                )}

                {jobs.length === 0 ? (
                  <div className="py-6 text-center text-[12px] text-[#7f8796]">
                    No print or export jobs yet. Open Print to stage or export a raster.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {jobs.map((job) => (
                      <div
                        key={job.id}
                        className="p-2.5 rounded-lg bg-[#1e2026] border border-[#292c34] space-y-1.5"
                      >
                        <div className="flex items-center gap-2">
                          {job.thumbUrl && (
                            <img
                              src={job.thumbUrl}
                              alt=""
                              className="w-9 h-7 rounded bg-white border border-[#323642] object-contain shrink-0 ink-crisp"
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
                            title="Load this job"
                            onClick={() => onRepeatJob(job)}
                            className="p-1 rounded text-[#98a0ae] hover:text-white hover:bg-[#2a2d36]"
                          >
                            <Repeat className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete entry"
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
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
