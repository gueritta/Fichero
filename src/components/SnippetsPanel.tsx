import React from 'react';
import { ClipboardCopy, ClipboardPaste, Plus, Trash2, X } from 'lucide-react';
import type { Snippet } from '../types/studio';

interface SnippetsPanelProps {
  snippets: Snippet[];
  hasSelection: boolean;
  onCopySelected: () => void;
  onPasteClipboard: () => void;
  onInsertSnippet: (snippet: Snippet) => void;
  onDeleteSnippet: (id: string) => void;
  onClose?: () => void;
  isSheet?: boolean;
}

export const SnippetsPanel: React.FC<SnippetsPanelProps> = ({
  snippets,
  hasSelection,
  onCopySelected,
  onPasteClipboard,
  onInsertSnippet,
  onDeleteSnippet,
  onClose,
  isSheet = false,
}) => {
  return (
    <aside
      className={
        isSheet
          ? 'w-full flex-1 flex flex-col min-h-0 bg-[#17181c]'
          : 'w-[264px] shrink-0 border-r border-[#292c34] bg-[#17181c] flex flex-col min-h-0'
      }
    >
      {!isSheet && (
        <div className="px-3.5 py-2.5 border-b border-[#292c34] flex items-center justify-between gap-2">
          <h2 className="text-[12px] font-semibold text-[#eceef2]">Snippets & Clipboard</h2>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded text-[#8e96a6] hover:text-white hover:bg-[#262932]"
              aria-label="Close Snippets"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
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
            Saved Element Blocks
          </div>
          <p className="text-[11px] text-[#8e96a6] leading-snug">
            Select any element and click the bookmark icon in its properties to save it here.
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
    </aside>
  );
};
