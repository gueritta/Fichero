import React, { useRef, useState } from 'react';
import { AlertCircle, RotateCcw, Sparkles, Upload } from 'lucide-react';
import type { FontRef, MarkdownElement, ServerAssetRecord } from '../types/studio';
import { detectMarkdownSyntax } from '../markdown/parser';
import { BUILTIN_PRESETS, cloneStyleConfig, MD_FONT_OPTIONS, TARGET_LABELS } from '../markdown/themes';
import type { ElementStyleRule, StyleTargetKey, TextAlignKind } from '../markdown/types';

interface MarkdownElementInspectorProps {
  el: MarkdownElement;
  serverFonts: ServerAssetRecord[];
  onChange: (patch: Partial<MarkdownElement>, commit?: boolean, label?: string) => void;
  onUploadFont?: (file: File) => Promise<FontRef | null>;
  onToast: (msg: string) => void;
}

const ROLE_ORDER: StyleTargetKey[] = [
  'container',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'body',
  'blockquote',
  'code',
  'list',
  'table',
  'hr',
];

const MAX_MD_BYTES = 2 * 1024 * 1024;

export const MarkdownElementInspector: React.FC<MarkdownElementInspectorProps> = ({
  el,
  serverFonts,
  onChange,
  onUploadFont,
  onToast,
}) => {
  const [activeRole, setActiveRole] = useState<StyleTargetKey>('h1');
  const [detected, setDetected] = useState<string[] | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const importFile = async (file: File) => {
    setFileError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.md') && !lower.endsWith('.txt')) {
      setFileError('Only .md or .txt files are supported.');
      return;
    }
    if (file.size === 0) {
      setFileError('Selected file is empty.');
      return;
    }
    if (file.size > MAX_MD_BYTES) {
      setFileError('File exceeds 2 MB limit.');
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) {
        setFileError('File contains only whitespace.');
        return;
      }
      const det = detectMarkdownSyntax(text);
      setDetected(det.hasMarkdown ? det.features : null);
      onChange({ source: text, originalName: file.name }, true, 'Import Markdown file');
      onToast(`Loaded ${file.name}`);
    } catch {
      setFileError('Could not read file.');
    }
  };

  const updateContainer = (patch: Partial<MarkdownElement['styles']['container']>, commit = false) => {
    onChange(
      {
        styles: {
          ...el.styles,
          themeId: 'modified',
          container: { ...el.styles.container, ...patch },
        },
      },
      commit,
      'Style Markdown container'
    );
  };

  const updateRoleRule = (
    role: Exclude<StyleTargetKey, 'container'>,
    patch: Partial<ElementStyleRule>,
    commit = false
  ) => {
    onChange(
      {
        styles: {
          ...el.styles,
          themeId: 'modified',
          elements: {
            ...el.styles.elements,
            [role]: { ...el.styles.elements[role], ...patch },
          },
        },
      },
      commit,
      `Style Markdown ${role.toUpperCase()}`
    );
  };

  const updateRoleFont = (role: Exclude<StyleTargetKey, 'container'>, family: string) => {
    const matchedServer = serverFonts.find(
      (f) => f.originalName.replace(/\.(ttf|otf|woff2)$/i, '').replace(/[^a-zA-Z0-9\- ]+/g, ' ').trim() === family
    );
    const nextRoleFonts = {
      ...(el.roleFonts || {}),
      [role]: {
        family,
        assetId: matchedServer?.id,
        path: matchedServer?.path,
        fallback: 'Plus Jakarta Sans',
      },
    };
    onChange(
      {
        roleFonts: nextRoleFonts,
        styles: {
          ...el.styles,
          themeId: 'modified',
          elements: {
            ...el.styles.elements,
            [role]: { ...el.styles.elements[role], fontFamily: family },
          },
        },
      },
      true,
      `Set ${role.toUpperCase()} font`
    );
  };

  const fontChoices = [
    ...MD_FONT_OPTIONS,
    ...serverFonts
      .map((f) => f.originalName.replace(/\.(ttf|otf|woff2)$/i, '').replace(/[^a-zA-Z0-9\- ]+/g, ' ').trim())
      .filter((name) => name && !MD_FONT_OPTIONS.includes(name)),
  ];

  const c = el.styles.container;
  const isContainer = activeRole === 'container';
  const roleKey = isContainer ? 'body' : activeRole;
  const rule = el.styles.elements[roleKey];

  return (
    <div
      className={`space-y-3 ${isDragging ? 'ring-1 ring-[#e85d2a] rounded-md p-1 -m-1 bg-[#e85d2a]/5' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) importFile(f);
      }}
    >
      {/* Source Input */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#eceef2]">Markdown Source</span>
          <input
            ref={fileRef}
            type="file"
            accept=".md,.txt,text/markdown,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="px-2 py-0.5 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[10px] text-[#d5d9e2] flex items-center gap-1"
          >
            <Upload className="w-3 h-3 text-[#e85d2a]" />
            Import .md/.txt
          </button>
        </div>

        {el.originalName && (
          <div className="text-[10px] font-mono text-[#7f8796] truncate">
            Source: {el.originalName}
          </div>
        )}

        <textarea
          rows={5}
          value={el.source}
          onChange={(e) => onChange({ source: e.target.value }, false)}
          onBlur={() => onChange({ source: el.source }, true, 'Edit Markdown')}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text');
            const det = detectMarkdownSyntax(pasted);
            setDetected(det.hasMarkdown ? det.features : null);
          }}
          placeholder="Paste Markdown or drop a .md / .txt file…"
          spellCheck={false}
          className="studio-input font-mono text-[11px] leading-relaxed resize-y"
        />

        {fileError && (
          <div className="text-[10px] text-red-400 flex items-center gap-1">
            <AlertCircle className="w-3 h-3 shrink-0" /> {fileError}
          </div>
        )}

        {detected && (
          <div className="text-[10px] text-[#d5d9e2] bg-[#1e2026] border border-[#323642] rounded px-2 py-1 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 truncate">
              <Sparkles className="w-3 h-3 text-[#e85d2a] shrink-0" />
              Detected: {detected.join(', ')}
            </span>
            <button type="button" onClick={() => setDetected(null)} className="text-[#7f8796] hover:text-white">
              OK
            </button>
          </div>
        )}
      </div>

      {/* Theme Presets (non-destructive) */}
      <div className="pt-2.5 border-t border-[#292c34] space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#eceef2]">Theme Preset</span>
          <button
            type="button"
            onClick={() => {
              onChange({ styles: cloneStyleConfig(BUILTIN_PRESETS[0].config) }, true, 'Reset Markdown style');
              onToast('Reset Markdown styles');
            }}
            className="text-[10px] text-[#98a0ae] hover:text-[#e85d2a] flex items-center gap-1"
          >
            <RotateCcw className="w-2.5 h-2.5" /> Reset
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {BUILTIN_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange({ styles: cloneStyleConfig(preset.config) }, true, `Theme: ${preset.name}`)}
              className={`py-1 px-2 rounded text-[11px] border transition-colors ${
                el.styles.themeId === preset.id
                  ? 'bg-[#e85d2a] border-[#e85d2a] text-white'
                  : 'bg-[#1e2026] border-[#2f333d] text-[#d5d9e2] hover:bg-[#2a2d36]'
              }`}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      {/* Target Role Picker */}
      <div className="pt-2.5 border-t border-[#292c34] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#eceef2]">Element Style</span>
          <select
            value={activeRole}
            onChange={(e) => setActiveRole(e.target.value as StyleTargetKey)}
            className="studio-input w-[132px] py-1 text-[11px]"
          >
            {ROLE_ORDER.map((r) => (
              <option key={r} value={r}>
                {TARGET_LABELS.find((t) => t.key === r)?.label ?? r.toUpperCase()}
              </option>
            ))}
          </select>
        </div>

        {isContainer ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Pad X</span>
                <input
                  type="number"
                  min={0}
                  max={64}
                  value={c.paddingX}
                  onChange={(e) => updateContainer({ paddingX: Number(e.target.value) || 0 }, false)}
                  onBlur={() => updateContainer({ paddingX: c.paddingX }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Pad Y</span>
                <input
                  type="number"
                  min={0}
                  max={64}
                  value={c.paddingY}
                  onChange={(e) => updateContainer({ paddingY: Number(e.target.value) || 0 }, false)}
                  onBlur={() => updateContainer({ paddingY: c.paddingY }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Para gap</span>
                <input
                  type="number"
                  min={0}
                  max={48}
                  value={c.paragraphGap}
                  onChange={(e) => updateContainer({ paragraphGap: Number(e.target.value) || 0 }, false)}
                  onBlur={() => updateContainer({ paragraphGap: c.paragraphGap }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Radius</span>
                <input
                  type="number"
                  min={0}
                  max={32}
                  value={c.borderRadius}
                  onChange={(e) => updateContainer({ borderRadius: Number(e.target.value) || 0 }, false)}
                  onBlur={() => updateContainer({ borderRadius: c.borderRadius }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Border style</span>
                <select
                  value={c.borderStyle}
                  onChange={(e) => updateContainer({ borderStyle: e.target.value as 'none' | 'solid' | 'dashed' | 'dotted' }, true)}
                  className="studio-input text-[11px]"
                >
                  <option value="none">None</option>
                  <option value="solid">Solid</option>
                  <option value="dashed">Dashed</option>
                  <option value="dotted">Dotted</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Border W</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.5}
                  value={c.borderWidth}
                  onChange={(e) => updateContainer({ borderWidth: Number(e.target.value) || 0 }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
            </div>
            <label className="flex items-center justify-between text-[11px] text-[#d5d9e2] cursor-pointer">
              <span>Inverted dark block</span>
              <input
                type="checkbox"
                checked={c.backgroundColor === '#000000' || c.backgroundColor === '#111214'}
                onChange={(e) => updateContainer({ backgroundColor: e.target.checked ? '#000000' : '#ffffff' }, true)}
                className="accent-[#e85d2a]"
              />
            </label>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-[#98a0ae]">Font</span>
                {onUploadFont && (
                  <label className="text-[10px] text-[#e85d2a] hover:text-[#f26c3b] cursor-pointer">
                    + Upload font
                    <input
                      type="file"
                      accept=".ttf,.otf,.woff2"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const fontRef = await onUploadFont(f);
                          if (fontRef) updateRoleFont(roleKey, fontRef.family);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
              <select
                value={el.roleFonts?.[roleKey]?.family || rule.fontFamily}
                onChange={(e) => updateRoleFont(roleKey, e.target.value)}
                className="studio-input text-[11px]"
              >
                {fontChoices.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Size (pt/px)</span>
                <input
                  type="number"
                  min={6}
                  max={48}
                  step={1}
                  value={rule.fontSize}
                  onChange={(e) => updateRoleRule(roleKey, { fontSize: Number(e.target.value) || 12 }, false)}
                  onBlur={() => updateRoleRule(roleKey, { fontSize: rule.fontSize }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Weight</span>
                <select
                  value={rule.fontWeight}
                  onChange={(e) => updateRoleRule(roleKey, { fontWeight: Number(e.target.value) }, true)}
                  className="studio-input text-[11px] font-mono"
                >
                  {[400, 500, 600, 700, 800].map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Line height</span>
                <input
                  type="number"
                  min={0.9}
                  max={2.6}
                  step={0.05}
                  value={rule.lineHeight}
                  onChange={(e) => updateRoleRule(roleKey, { lineHeight: Number(e.target.value) || 1.2 }, false)}
                  onBlur={() => updateRoleRule(roleKey, { lineHeight: rule.lineHeight }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Tracking</span>
                <input
                  type="number"
                  min={-2}
                  max={6}
                  step={0.2}
                  value={rule.letterSpacing}
                  onChange={(e) => updateRoleRule(roleKey, { letterSpacing: Number(e.target.value) || 0 }, false)}
                  onBlur={() => updateRoleRule(roleKey, { letterSpacing: rule.letterSpacing }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Align</span>
                <select
                  value={rule.textAlign}
                  onChange={(e) => updateRoleRule(roleKey, { textAlign: e.target.value as TextAlignKind }, true)}
                  className="studio-input text-[11px]"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Accent bar</span>
                <select
                  value={rule.accentPosition}
                  onChange={(e) => updateRoleRule(roleKey, { accentPosition: e.target.value as ElementStyleRule['accentPosition'] }, true)}
                  className="studio-input text-[11px]"
                >
                  <option value="none">None</option>
                  <option value="left">Left</option>
                  <option value="bottom">Bottom</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Margin T</span>
                <input
                  type="number"
                  min={0}
                  max={48}
                  value={rule.marginTop}
                  onChange={(e) => updateRoleRule(roleKey, { marginTop: Number(e.target.value) || 0 }, false)}
                  onBlur={() => updateRoleRule(roleKey, { marginTop: rule.marginTop }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Margin B</span>
                <input
                  type="number"
                  min={0}
                  max={48}
                  value={rule.marginBottom}
                  onChange={(e) => updateRoleRule(roleKey, { marginBottom: Number(e.target.value) || 0 }, false)}
                  onBlur={() => updateRoleRule(roleKey, { marginBottom: rule.marginBottom }, true)}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
            </div>

            <label className="flex items-center justify-between text-[11px] text-[#d5d9e2] cursor-pointer">
              <span>Filled / inverted role block</span>
              <input
                type="checkbox"
                checked={rule.backgroundColor === '#000000' || rule.backgroundColor === '#111214'}
                onChange={(e) => updateRoleRule(roleKey, { backgroundColor: e.target.checked ? '#000000' : 'transparent' }, true)}
                className="accent-[#e85d2a]"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
