import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Download,
  Copy,
  AlertCircle,
  Sparkles,
  Tag,
  Trash2,
  Columns,
  Eye,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BlockStyleOverride,
  ContainerStyleRule,
  ElementStyleRule,
  MarkdownPreset,
  MarkdownStyleConfig,
  StyleTargetKey,
} from './types';
import {
  blocksToSafeHtml,
  detectMarkdownSyntax,
  escapeHtml,
  extractPlainTextFromInline,
  parseMarkdown,
  SAMPLE_MARKDOWN,
} from './parser';
import {
  BUILTIN_PRESETS,
  cloneStyleConfig,
  loadCustomPresets,
  MD_STORAGE_KEYS,
  saveCustomPresets,
} from './themes';
import { MarkdownRenderer } from './MarkdownRenderer';
import { MarkdownStylePanel } from './MarkdownStylePanel';
import { downloadBlob, uid } from '../utils/storage';

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB limit
const ALLOWED_EXTS = ['.md', '.txt'];

interface MarkdownStudioProps {
  onSendToLabel: (lines: string[]) => void;
  onToast: (msg: string) => void;
}

type ViewPaneMode = 'split' | 'source' | 'preview' | 'style';

export const MarkdownStudio: React.FC<MarkdownStudioProps> = ({
  onSendToLabel,
  onToast,
}) => {
  // Content and Style rules are stored SEPARATELY so theme/slider edits never mutate source Markdown
  const [sourceText, setSourceText] = useState<string>(() => {
    try {
      return localStorage.getItem(MD_STORAGE_KEYS.source) ?? SAMPLE_MARKDOWN;
    } catch {
      return SAMPLE_MARKDOWN;
    }
  });

  const [customPresets, setCustomPresets] = useState<MarkdownPreset[]>(() => loadCustomPresets());

  const [styleConfig, setStyleConfig] = useState<MarkdownStyleConfig>(() => {
    try {
      const raw = localStorage.getItem(MD_STORAGE_KEYS.style);
      if (raw) return JSON.parse(raw);
    } catch {
      // fall through
    }
    return cloneStyleConfig(BUILTIN_PRESETS[0].config);
  });

  const [blockOverrides, setBlockOverrides] = useState<Record<string, BlockStyleOverride>>(() => {
    try {
      const raw = localStorage.getItem(MD_STORAGE_KEYS.overrides);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [selectedTarget, setSelectedTarget] = useState<StyleTargetKey>('h1');
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [desktopSplit, setDesktopSplit] = useState(true);
  const [mobilePane, setMobilePane] = useState<ViewPaneMode>('preview');
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [autoConvertBanner, setAutoConvertBanner] = useState<{ features: string[]; dismissed: boolean } | null>(null);
  const [convertEnabled, setConvertEnabled] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Separate persistence effects
  useEffect(() => {
    try {
      localStorage.setItem(MD_STORAGE_KEYS.source, sourceText);
    } catch {
      // ignore quota
    }
  }, [sourceText]);

  useEffect(() => {
    try {
      localStorage.setItem(MD_STORAGE_KEYS.style, JSON.stringify(styleConfig));
    } catch {
      // ignore quota
    }
  }, [styleConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(MD_STORAGE_KEYS.overrides, JSON.stringify(blockOverrides));
    } catch {
      // ignore quota
    }
  }, [blockOverrides]);

  // Parse Markdown AST safely (or plain text paragraphs if user toggled conversion off)
  const blocks = useMemo(() => {
    if (!sourceText.trim()) return [];
    if (!convertEnabled) {
      return sourceText
        .replace(/\r\n/g, '\n')
        .split(/\n{2,}/)
        .filter((p) => p.trim())
        .map((p, idx) => ({
          id: `plain_${idx}`,
          type: 'paragraph' as const,
          children: [{ type: 'text' as const, value: p.trim() }],
          raw: p,
        }));
    }
    return parseMarkdown(sourceText);
  }, [sourceText, convertEnabled]);

  const allPresets = useMemo(
    () => [...BUILTIN_PRESETS, ...customPresets],
    [customPresets]
  );

  // Validate and import .md / .txt file
  const handleFile = useCallback(
    async (file: File) => {
      setFileError(null);
      const lowerName = file.name.toLowerCase();
      const hasValidExt = ALLOWED_EXTS.some((ext) => lowerName.endsWith(ext));
      if (!hasValidExt) {
        setFileError(`Unsupported file type "${file.name}". Upload a .md or .txt file.`);
        return;
      }
      if (file.size === 0) {
        setFileError(`"${file.name}" is empty.`);
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setFileError(`"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Maximum supported size is 2.0 MB.`);
        return;
      }
      try {
        const text = await file.text();
        if (!text.trim()) {
          setFileError(`"${file.name}" contains only whitespace.`);
          return;
        }
        setSourceText(text);
        setBlockOverrides({});
        setSelectedBlockId(null);
        const det = detectMarkdownSyntax(text);
        if (det.hasMarkdown) {
          setConvertEnabled(true);
          setAutoConvertBanner({ features: det.features, dismissed: false });
        } else {
          setAutoConvertBanner(null);
        }
        onToast(`Imported ${file.name}`);
      } catch {
        setFileError(`Could not read "${file.name}".`);
      }
    },
    [onToast]
  );

  // Auto-detect Markdown syntax on paste
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData('text');
    const det = detectMarkdownSyntax(pasted);
    if (det.hasMarkdown) {
      setAutoConvertBanner({ features: det.features, dismissed: false });
    }
  };

  // Style update handlers (never touch sourceText)
  const handleUpdateContainer = (patch: Partial<ContainerStyleRule>) => {
    setStyleConfig((prev) => ({
      ...prev,
      themeId: prev.themeId.startsWith('custom_') ? prev.themeId : 'modified',
      container: { ...prev.container, ...patch },
    }));
  };

  const handleUpdateElement = (
    key: Exclude<StyleTargetKey, 'container'>,
    patch: Partial<ElementStyleRule>
  ) => {
    if (selectedBlockId) {
      setBlockOverrides((prev) => ({
        ...prev,
        [selectedBlockId]: { ...(prev[selectedBlockId] || {}), ...patch },
      }));
      return;
    }
    setStyleConfig((prev) => ({
      ...prev,
      themeId: prev.themeId.startsWith('custom_') ? prev.themeId : 'modified',
      elements: {
        ...prev.elements,
        [key]: { ...prev.elements[key], ...patch },
      },
    }));
  };

  const handleSaveCustomPreset = (name: string) => {
    const id = uid('custom');
    const nextPreset: MarkdownPreset = {
      id,
      name,
      description: 'Saved custom theme',
      isCustom: true,
      config: cloneStyleConfig({ ...styleConfig, themeId: id }),
    };
    const next = [...customPresets, nextPreset];
    setCustomPresets(next);
    saveCustomPresets(next);
    setStyleConfig((prev) => ({ ...prev, themeId: id }));
    onToast(`Saved theme "${name}"`);
  };

  const handleDeleteCustomPreset = (id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    saveCustomPresets(next);
    if (styleConfig.themeId === id) {
      setStyleConfig(cloneStyleConfig(BUILTIN_PRESETS[0].config));
    }
    onToast('Deleted custom theme');
  };

  const handleResetAll = () => {
    setStyleConfig(cloneStyleConfig(BUILTIN_PRESETS[0].config));
    setBlockOverrides({});
    setSelectedBlockId(null);
    onToast('Styles reset to Minimal default');
  };

  const handleCopySafeHtml = async () => {
    const html = blocksToSafeHtml(blocks);
    try {
      await navigator.clipboard.writeText(html);
      onToast('Copied sanitized HTML to clipboard');
    } catch {
      onToast('Clipboard access blocked by browser');
    }
  };

  const handleDownloadHtml = () => {
    const bodyHtml = blocksToSafeHtml(blocks);
    const safeNum = (v: unknown, fallback: number, min: number, max: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const safeBorderStyle = (v: string) =>
      ['solid', 'dashed', 'dotted', 'double', 'none'].includes(v) ? v : 'none';
    const safeAlign = (v: string) =>
      ['left', 'center', 'right', 'justify'].includes(v) ? v : 'left';
    const safeCssColor = (v: string, fallback: string) =>
      /^(#[0-9a-fA-F]{3,8}|transparent|rgba?\([\d\s.,%]+\))$/.test((v || '').trim()) ? v.trim() : fallback;
    const safeFont = (v: string) => escapeHtml(String(v || 'system-ui').replace(/["'\\;{}<>]/g, ''));

    const c = styleConfig.container;
    const h1 = styleConfig.elements.h1;
    const body = styleConfig.elements.body;
    const bq = styleConfig.elements.blockquote;
    const code = styleConfig.elements.code;
    const borderStyle = safeBorderStyle(c.borderStyle);
    const doc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Styled Markdown Export</title>
<style>
  body { margin: 0; padding: 32px 16px; background: #111214; font-family: "${safeFont(c.baseFontFamily)}", system-ui, sans-serif; }
  article { max-width: ${safeNum(c.maxWidth, 720, 280, 1400)}px; margin: 0 auto; padding: ${safeNum(c.paddingY, 32, 0, 160)}px ${safeNum(c.paddingX, 32, 0, 160)}px; background: ${safeCssColor(c.backgroundColor, '#ffffff')}; border: ${borderStyle === 'none' ? 'none' : `${safeNum(c.borderWidth, 1, 0, 16)}px ${borderStyle} ${safeCssColor(c.borderColor, '#d0d7de')}`}; border-radius: ${safeNum(c.borderRadius, 8, 0, 64)}px; color: ${safeCssColor(body.color, '#18181b')}; }
  h1 { font-size: ${safeNum(h1.fontSize, 28, 10, 96)}px; font-weight: ${safeNum(h1.fontWeight, 700, 100, 900)}; color: ${safeCssColor(h1.color, '#111214')}; text-align: ${safeAlign(h1.textAlign)}; }
  p { font-size: ${safeNum(body.fontSize, 15, 10, 48)}px; line-height: ${safeNum(body.lineHeight, 1.6, 1, 3)}; margin-bottom: ${safeNum(c.paragraphGap, 14, 0, 64)}px; }
  blockquote { border-left: ${safeNum(bq.accentWidth, 3, 0, 16)}px solid ${safeCssColor(bq.accentColor, '#e85d2a')}; padding: ${safeNum(bq.paddingY, 10, 0, 64)}px ${safeNum(bq.paddingX, 14, 0, 64)}px; background: ${safeCssColor(bq.backgroundColor, 'transparent')}; color: ${safeCssColor(bq.color, '#3f3f46')}; margin: ${safeNum(bq.marginTop, 14, 0, 64)}px 0; }
  pre { background: ${safeCssColor(code.backgroundColor, '#17181c')}; color: ${safeCssColor(code.color, '#eceef2')}; padding: ${safeNum(code.paddingY, 12, 0, 64)}px ${safeNum(code.paddingX, 14, 0, 64)}px; border-radius: ${safeNum(code.borderRadius, 6, 0, 32)}px; overflow-x: auto; font-size: ${safeNum(code.fontSize, 13, 10, 32)}px; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; }
  th, td { border: 1px solid #d0d7de; padding: 8px 10px; }
</style>
</head>
<body><article>${bodyHtml}</article></body>
</html>`;
    downloadBlob(new Blob([doc], { type: 'text/html;charset=utf-8' }), 'markdown_styled.html');
    onToast('Downloaded styled HTML');
  };

  const handlePushToLabel = () => {
    const lines: string[] = [];
    for (const b of blocks) {
      if (b.type === 'heading') lines.push(extractPlainTextFromInline(b.children));
      else if (b.type === 'paragraph') lines.push(extractPlainTextFromInline(b.children).slice(0, 80));
      else if (b.type === 'list') {
        b.items.slice(0, 3).forEach((it) => lines.push(`• ${extractPlainTextFromInline(it).slice(0, 48)}`));
      }
      if (lines.length >= 4) break;
    }
    if (lines.length === 0) {
      onToast('Add Markdown content before sending to a label');
      return;
    }
    onSendToLabel(lines);
  };

  const handleSelectBlock = (blockId: string, elementKey: Exclude<StyleTargetKey, 'container'>) => {
    if (!blockId) {
      setSelectedBlockId(null);
      return;
    }
    setSelectedBlockId(blockId);
    setSelectedTarget(elementKey);
  };

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-[#111214] overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleFile(file);
      }}
    >
      {/* Sub-toolbar */}
      <div className="h-11 shrink-0 px-3 lg:px-4 border-b border-[#23262e] bg-[#141519] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.txt,text/markdown,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-md bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[12px] text-[#eceef2] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-[#e85d2a]" />
            Import .md/.txt
          </button>

          <button
            type="button"
            onClick={() => setConvertEnabled((v) => !v)}
            className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap transition-colors ${
              convertEnabled
                ? 'bg-[#e85d2a]/15 border-[#e85d2a]/60 text-[#f5b49b]'
                : 'bg-[#1e2026] border-[#2f333d] text-[#98a0ae]'
            }`}
          >
            {convertEnabled ? 'Markdown: On' : 'Plain Text'}
          </button>

          <button
            type="button"
            onClick={() => setDesktopSplit((s) => !s)}
            className="hidden lg:flex px-2 py-1.5 rounded-md bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2] items-center gap-1 whitespace-nowrap"
          >
            <Columns className="w-3.5 h-3.5" />
            {desktopSplit ? 'Split View' : 'Preview Only'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopySafeHtml}
            className="px-2.5 py-1.5 rounded-md bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2] flex items-center gap-1 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Copy HTML</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="px-2.5 py-1.5 rounded-md bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2] flex items-center gap-1 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
          <button
            type="button"
            onClick={handlePushToLabel}
            className="px-2.5 py-1.5 rounded-md bg-[#e85d2a] hover:bg-[#f26c3b] text-white text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
          >
            <Tag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Send to Label</span>
          </button>
        </div>
      </div>

      {/* File validation error alert */}
      {fileError && (
        <div className="px-4 py-2 bg-[#2a1c1c] border-b border-[#6e3333] text-[12px] text-[#f5b7b7] flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            {fileError}
          </span>
          <button type="button" onClick={() => setFileError(null)} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Auto-detected Markdown syntax banner */}
      {autoConvertBanner && !autoConvertBanner.dismissed && (
        <div className="px-4 py-2 bg-[#1c2028] border-b border-[#323846] text-[12px] text-[#d5d9e2] flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-[#e85d2a]" />
            Markdown detected: <span className="text-[#eceef2] font-medium">{autoConvertBanner.features.join(', ')}</span>
          </span>
          <div className="flex items-center gap-2">
            {!convertEnabled && (
              <button
                type="button"
                onClick={() => {
                  setConvertEnabled(true);
                  setAutoConvertBanner(null);
                  onToast('Converted to structured elements');
                }}
                className="px-2.5 py-0.5 rounded bg-[#e85d2a] text-white text-[11px] font-medium"
              >
                Convert now
              </button>
            )}
            <button
              type="button"
              onClick={() => setAutoConvertBanner({ ...autoConvertBanner, dismissed: true })}
              className="text-[11px] text-[#98a0ae] hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Mobile View Switcher (< lg) */}
      <div className="lg:hidden grid grid-cols-3 border-b border-[#292c34] bg-[#141519]">
        {(
          [
            { id: 'source', label: 'Source', icon: FileText },
            { id: 'preview', label: 'Preview', icon: Eye },
            { id: 'style', label: 'Style', icon: SlidersHorizontal },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = mobilePane === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setMobilePane(t.id)}
              className={`h-11 flex items-center justify-center gap-1.5 text-[12px] font-medium border-b-2 transition-colors ${
                active ? 'border-[#e85d2a] text-white' : 'border-transparent text-[#98a0ae]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Main Split-Pane Body */}
      <div className="relative flex-1 min-h-0 flex">
        {/* SOURCE EDITOR PANE */}
        <section
          className={`${
            mobilePane === 'source' ? 'flex' : 'hidden'
          } ${desktopSplit ? 'lg:flex' : 'lg:hidden'} w-full lg:w-[34%] lg:min-w-[290px] lg:max-w-[480px] flex-col border-r border-[#292c34] bg-[#141519]`}
        >
          <div className="px-3.5 py-2 border-b border-[#23262e] flex items-center justify-between text-[11px] text-[#98a0ae]">
            <span>Source Markdown / Plain Text</span>
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums">{blocks.length} blocks</span>
              {sourceText && (
                <button
                  type="button"
                  title="Clear text"
                  onClick={() => {
                    setSourceText('');
                    setBlockOverrides({});
                    setSelectedBlockId(null);
                  }}
                  className="p-1 rounded hover:text-[#e85d2a]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
          <textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            onPaste={handlePaste}
            placeholder="Paste raw Markdown or plain text here, or drag & drop a .md / .txt file…"
            spellCheck={false}
            className="flex-1 w-full p-4 bg-[#111214] text-[#eceef2] font-mono text-[16px] lg:text-[13px] leading-relaxed resize-none outline-none placeholder:text-[#5c6372]"
          />
        </section>

        {/* LIVE STYLED PREVIEW PANE */}
        <section
          className={`${
            mobilePane === 'preview' ? 'flex' : 'hidden'
          } lg:flex flex-1 min-w-0 flex-col bg-[#0e0f12]`}
        >
          <div className="px-4 py-2 border-b border-[#23262e] bg-[#141519] flex items-center justify-between text-[11px] text-[#98a0ae]">
            <span>Live Preview · click any element to override its style</span>
            {selectedBlockId && (
              <button
                type="button"
                onClick={() => setSelectedBlockId(null)}
                className="text-[#e85d2a] hover:text-[#f26c3b]"
              >
                Clear selection
              </button>
            )}
          </div>
          <div
            className="flex-1 overflow-auto p-4 sm:p-8"
            onClick={() => setSelectedBlockId(null)}
          >
            <MarkdownRenderer
              blocks={blocks}
              styleConfig={styleConfig}
              blockOverrides={blockOverrides}
              selectedBlockId={selectedBlockId}
              onSelectBlock={(id, key) => {
                handleSelectBlock(id, key);
                if (typeof window !== 'undefined' && window.innerWidth < 1024 && id) {
                  setMobilePane('style');
                }
              }}
            />
          </div>
        </section>

        {/* DYNAMIC STYLING CONTROLS PANE */}
        <aside
          className={`${
            mobilePane === 'style' ? 'flex' : 'hidden'
          } lg:flex w-full lg:w-[292px] shrink-0 flex-col border-l border-[#292c34] min-h-0`}
        >
          <MarkdownStylePanel
            styleConfig={styleConfig}
            presets={allPresets}
            selectedTarget={selectedTarget}
            selectedBlockId={selectedBlockId}
            selectedBlockOverride={selectedBlockId ? blockOverrides[selectedBlockId] || null : null}
            onSelectTarget={setSelectedTarget}
            onClearSelectedBlock={() => setSelectedBlockId(null)}
            onUpdateContainer={handleUpdateContainer}
            onUpdateElement={handleUpdateElement}
            onResetBlockOverride={(id) => {
              setBlockOverrides((prev) => {
                const next = { ...prev };
                delete next[id];
                return next;
              });
              onToast('Reset block style to global');
            }}
            onApplyPreset={(preset) => {
              setStyleConfig(cloneStyleConfig(preset.config));
              onToast(`Applied "${preset.name}" theme`);
            }}
            onSaveCustomPreset={handleSaveCustomPreset}
            onDeleteCustomPreset={handleDeleteCustomPreset}
            onResetAll={handleResetAll}
          />
        </aside>

        {/* Drag-and-drop visual target */}
        {isDragging && (
          <div className="absolute inset-0 z-40 bg-[#111214]/85 border-2 border-dashed border-[#e85d2a] flex flex-col items-center justify-center pointer-events-none">
            <Upload className="w-8 h-8 text-[#e85d2a] mb-2" />
            <div className="text-[15px] font-semibold text-white">Drop .md or .txt file to import</div>
            <div className="text-[12px] text-[#98a0ae] mt-1">Maximum file size 2 MB</div>
          </div>
        )}
      </div>
    </div>
  );
};
