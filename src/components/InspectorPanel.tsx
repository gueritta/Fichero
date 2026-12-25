import React from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpToLine,
  BookmarkPlus,
  Copy,
  Crop,
  Database,
  Eraser,
  Eye,
  EyeOff,
  Grid2x2,
  Layers,
  Lock,
  PanelRightClose,
  Pin,
  PinOff,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type {
  BarcodeElement,
  BarcodeFormat,
  CounterElement,
  FontRef,
  ImageDivideConfig,
  ImageElement,
  ImageFilterPreset,
  ImageToolTab,
  InspectorMode,
  InspectorTab,
  LabelScene,
  MarkdownElement,
  MissingAssetFlag,
  SceneElement,
  ServerAssetRecord,
  ShapeElement,
  SvgElement,
  TextAlign,
  TextElement,
  VerticalAlign,
} from '../types/studio';
import { DOTS_PER_MM, MAX_WIDTH_MM, MM_TO_PT } from '../types/studio';
import { computeDivideLayout, resolveCounterText } from '../engine/thermalEngine';
import { DEFAULT_CURVE } from '../engine/curveMath';
import { CurvesEditor } from './CurvesEditor';
import { MarkdownElementInspector } from './MarkdownElementInspector';
import { SvgElementInspector } from './SvgElementInspector';

interface InspectorPanelProps {
  scene: LabelScene;
  selectedElement: SceneElement | null;
  inspectorMode?: InspectorMode;
  onInspectorModeChange?: (mode: InspectorMode) => void;
  activeTab?: InspectorTab;
  onActiveTabChange?: (tab: InspectorTab) => void;
  onSelectElement: (id: string | null) => void;
  serialNumber: string | null;
  histogram?: number[];
  elementWarnings?: string[];
  missingAssets?: MissingAssetFlag[];
  serverAssets?: ServerAssetRecord[];
  serverFonts?: ServerAssetRecord[];
  unreferencedAssetCount?: number;
  onRunAssetGc?: () => void;
  imageToolTab: ImageToolTab;
  cropMode: boolean;
  eraserMode: boolean;
  eraserSizePx: number;
  eraserRestore: boolean;
  onImageToolTabChange: (tab: ImageToolTab) => void;
  onUpdateScene?: (patch: Partial<LabelScene>, historyLabel?: string) => void;
  onTrimHeight?: () => void;
  onChangeElement: (id: string, patch: Partial<SceneElement>, commit?: boolean, historyLabel?: string) => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
  onReorderElement: (id: string, dir: 'front' | 'back') => void;
  onCenterElement: (id: string, axis: 'h' | 'v') => void;
  onSaveSnippet: (id: string) => void;
  onCopyElement: (id: string) => void;
  onToggleCrop: (v: boolean) => void;
  onToggleEraser: (v: boolean) => void;
  onChangeEraserSize: (v: number) => void;
  onChangeEraserRestore: (v: boolean) => void;
  onPromoteOverlayToText: (imgEl: ImageElement) => void;
  onReplaceImage: (id: string, file: File) => void;
  onUploadFont?: (file: File) => Promise<FontRef | null>;
  onOpenDivideSheet: () => void;
  onCollapse?: () => void;
  pinned?: boolean;
  onTogglePin?: () => void;
  onToast: (msg: string) => void;
  isSheet?: boolean;
}

const BUILTIN_FONTS = [
  'Plus Jakarta Sans',
  'Helvetica',
  'IBM Plex Mono',
  'Georgia',
  'Courier New',
  'Arial Black',
];

const BARCODE_FORMATS: BarcodeFormat[] = ['code128', 'code39', 'ean13', 'ean8', 'upca', 'itf', 'qr'];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  scene,
  selectedElement: el,
  inspectorMode,
  onInspectorModeChange,
  activeTab = 'inspector',
  onActiveTabChange,
  onSelectElement,
  serialNumber,
  histogram,
  elementWarnings = [],
  missingAssets = [],
  serverAssets = [],
  serverFonts = [],
  unreferencedAssetCount = 0,
  onRunAssetGc,
  imageToolTab,
  cropMode,
  eraserMode,
  eraserSizePx,
  eraserRestore,
  onImageToolTabChange,
  onUpdateScene,
  onTrimHeight,
  onChangeElement,
  onDuplicateElement,
  onDeleteElement,
  onReorderElement,
  onCenterElement,
  onSaveSnippet,
  onCopyElement,
  onToggleCrop,
  onToggleEraser,
  onChangeEraserSize,
  onChangeEraserRestore,
  onPromoteOverlayToText,
  onReplaceImage,
  onUploadFont,
  onOpenDivideSheet,
  onCollapse,
  pinned = false,
  onTogglePin,
  onToast,
  isSheet = false,
}) => {
  const asideCls = isSheet
    ? 'w-full flex-1 bg-[#17181c] flex flex-col overflow-y-auto'
    : 'w-[304px] shrink-0 border-l border-[#292c34] bg-[#17181c] flex flex-col overflow-y-auto';

  const uploadedFontNames = serverFonts
    .map((f) => f.originalName.replace(/\.(ttf|otf|woff2)$/i, '').replace(/[^a-zA-Z0-9\- ]+/g, ' ').trim())
    .filter((n) => n && !BUILTIN_FONTS.includes(n));
  const allFontOptions = [...BUILTIN_FONTS, ...uploadedFontNames];

  const renderHeaderActions = () =>
    !isSheet ? (
      <div className="flex items-center gap-0.5 shrink-0">
        {onTogglePin && (
          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? 'Unpin inspector (auto-close on deselect)' : 'Pin inspector open when deselecting'}
            className={`p-1.5 rounded transition-colors ${
              pinned ? 'text-[#e85d2a] bg-[#e85d2a]/15' : 'text-[#98a0ae] hover:text-white hover:bg-[#262932]'
            }`}
            aria-label={pinned ? 'Unpin inspector' : 'Pin inspector'}
          >
            {pinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
          </button>
        )}
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            title="Collapse inspector (I or Ctrl+\)"
            className="p-1.5 rounded text-[#98a0ae] hover:text-white hover:bg-[#262932]"
            aria-label="Collapse inspector"
          >
            <PanelRightClose className="w-4 h-4" />
          </button>
        )}
      </div>
    ) : null;

  const renderDesktopMenuBar = () =>
    !isSheet ? (
      <div className="px-2.5 py-2 border-b border-[#292c34] bg-[#141519] flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#0e0f12] border border-[#262932] min-w-0">
          <button
            type="button"
            onClick={() => onActiveTabChange?.('inspector')}
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
              activeTab === 'inspector' ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Inspector</span>
          </button>
          <button
            type="button"
            onClick={() => onActiveTabChange?.('layers')}
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
              activeTab === 'layers' ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-white'
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>Layers</span>
            <span className="font-mono text-[10px] text-[#7f8796]">({scene.elements.length})</span>
          </button>
        </div>
        {renderHeaderActions()}
      </div>
    ) : null;

  const renderLayersView = () => (
    <div className="p-3 space-y-2 flex-1 overflow-y-auto">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-[#7f8796] px-0.5">
        <span>Stacking Order (top to bottom)</span>
        <span className="font-mono">{scene.elements.length}</span>
      </div>
      {scene.elements.length === 0 ? (
        <div className="py-8 text-center text-[11px] text-[#7f8796]">
          No elements on this label yet. Use the + rail button to add one.
        </div>
      ) : (
        <div className="space-y-1.5">
          {[...scene.elements].reverse().map((item, revIdx) => {
            const isSel = item.id === el?.id;
            const isTop = revIdx === 0;
            const isBottom = revIdx === scene.elements.length - 1;
            const typeBadge =
              item.type === 'counter'
                ? 'CTR'
                : item.type === 'barcode'
                ? item.format === 'qr'
                  ? 'QR'
                  : 'BAR'
                : item.type === 'markdown'
                ? 'MD'
                : item.type === 'svg'
                ? 'SVG'
                : item.type === 'image'
                ? 'IMG'
                : item.type === 'shape'
                ? 'SHP'
                : 'TXT';
            const label =
              item.type === 'text'
                ? item.text.slice(0, 26) || 'Text'
                : item.type === 'counter'
                ? item.template.slice(0, 26) || 'Counter'
                : item.type === 'barcode'
                ? item.data.slice(0, 22) || item.format.toUpperCase()
                : item.type === 'svg'
                ? item.originalName || 'Vector SVG'
                : item.type === 'markdown'
                ? item.originalName || 'Markdown'
                : item.type === 'image'
                ? item.asset?.originalName || 'Image'
                : item.kind;
            return (
              <div
                key={item.id}
                onClick={() => onSelectElement(item.id)}
                className={`p-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isSel
                    ? 'bg-[#e85d2a]/15 border-[#e85d2a]/60 text-white'
                    : 'bg-[#111214] border-[#262932] text-[#c5cbd6] hover:border-[#3a3e49] hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#1d2027] text-[#98a0ae] shrink-0">
                    {typeBadge}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium truncate capitalize">{label}</div>
                    <div className="text-[9px] font-mono tabular-nums text-[#7f8796]">
                      {item.x}, {item.y} · {item.w} mm
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={isTop}
                    onClick={() => onReorderElement(item.id, 'front')}
                    className="p-1 rounded hover:bg-[#242731] hover:text-white disabled:opacity-25"
                    title="Bring to front"
                  >
                    <ArrowUpToLine className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={isBottom}
                    onClick={() => onReorderElement(item.id, 'back')}
                    className="p-1 rounded hover:bg-[#242731] hover:text-white disabled:opacity-25"
                    title="Send to back"
                  >
                    <ArrowDownToLine className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeElement(item.id, { visible: item.visible === false }, true)}
                    className="p-1 rounded hover:bg-[#242731] hover:text-white"
                    title={item.visible === false ? 'Show layer' : 'Hide layer'}
                  >
                    {item.visible === false ? <EyeOff className="w-3 h-3 text-amber-400" /> : <Eye className="w-3 h-3 opacity-70" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeElement(item.id, { locked: !item.locked }, true)}
                    className="p-1 rounded hover:bg-[#242731] hover:text-white"
                    title={item.locked ? 'Unlock layer' : 'Lock layer'}
                  >
                    {item.locked ? <Lock className="w-3 h-3 text-[#e85d2a]" /> : <Unlock className="w-3 h-3 opacity-70" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateElement(item.id)}
                    className="p-1 rounded hover:bg-[#242731] hover:text-white"
                    title="Duplicate layer"
                  >
                    <Copy className="w-3 h-3 opacity-70" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteElement(item.id)}
                    className="p-1 rounded hover:bg-[#e85d2a]/15 text-[#e85d2a]/80 hover:text-[#e85d2a]"
                    title="Delete layer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (activeTab === 'layers') {
    return (
      <aside className={asideCls}>
        {renderDesktopMenuBar()}
        {renderLayersView()}
      </aside>
    );
  }

  // Canvas-first selection rule: auto-close when unpinned; show subtle 1-line status strip when pinned
  if (!el) {
    if (!isSheet && pinned) {
      return (
        <aside className={asideCls}>
          {renderDesktopMenuBar()}
          <div className="px-4 py-2.5 border-b border-[#292c34]">
            <span className="text-[11px] font-mono tabular-nums text-[#8e96a6]">
              Nothing selected · {scene.label.w}×{scene.label.h} mm
            </span>
          </div>
          <div className="p-4 text-[11px] text-[#7f8796]">
            Select an element on the canvas or switch to Layers above. Unpin to auto-hide when deselected.
          </div>
        </aside>
      );
    }
    return null;
  }

  const elMissing = missingAssets.filter((m) => m.elementId === el.id);
  const updateImageConfig = (imgEl: ImageElement, patch: Partial<ImageElement['image']>, commit = true, label?: string) => {
    onChangeElement(imgEl.id, { image: { ...imgEl.image, ...patch } }, commit, label || 'Edit image');
  };

  const applyFontSelection = (target: TextElement | CounterElement, family: string) => {
    const serverFont = serverFonts.find(
      (f) => f.originalName.replace(/\.(ttf|otf|woff2)$/i, '').replace(/[^a-zA-Z0-9\- ]+/g, ' ').trim() === family
    );
    onChangeElement(
      target.id,
      {
        font: family,
        fontRef: {
          family,
          assetId: serverFont?.id,
          path: serverFont?.path,
          weight: target.weight ?? (target.bold ? 700 : 400),
          fallback: 'Plus Jakarta Sans',
        },
      },
      true,
      'Change font'
    );
  };

  const renderThermalTextWarning = (sizeMm: number, weight: number) => {
    if (sizeMm < 1.8 || (sizeMm < 2.4 && weight < 500)) {
      return (
        <div className="p-2 rounded bg-[#2a2216] border border-amber-500/40 text-[10px] text-amber-300 flex items-start gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>Small x-height ({sizeMm.toFixed(1)} mm) or light stroke may blur on the 32.96 dots/mm print head.</span>
        </div>
      );
    }
    return null;
  };

  return (
    <aside className={asideCls}>
      {renderDesktopMenuBar()}
      {/* Contextual Element Header */}
      <div className="px-4 py-2.5 border-b border-[#292c34] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold text-[#eceef2] capitalize truncate">
              {el.type === 'counter' ? 'Smart Counter' : el.type === 'svg' ? 'Vector SVG' : el.type}
            </h2>
            <p className="text-[10px] font-mono tabular-nums text-[#7f8796]">
              {el.x}, {el.y} mm · {el.w} mm wide
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1 pt-0.5">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              title={el.visible === false ? 'Show element' : 'Hide element'}
              onClick={() => onChangeElement(el.id, { visible: el.visible === false }, true, el.visible === false ? 'Show' : 'Hide')}
              className="p-1.5 rounded text-[#98a0ae] hover:text-white hover:bg-[#262932]"
            >
              {el.visible === false ? <EyeOff className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              title={el.locked ? 'Unlock element' : 'Lock element'}
              onClick={() => onChangeElement(el.id, { locked: !el.locked }, true, el.locked ? 'Unlock' : 'Lock')}
              className="p-1.5 rounded text-[#98a0ae] hover:text-white hover:bg-[#262932]"
            >
              {el.locked ? <Lock className="w-3.5 h-3.5 text-[#e85d2a]" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              title="Save as snippet"
              onClick={() => onSaveSnippet(el.id)}
              className="p-1.5 rounded text-[#98a0ae] hover:text-white hover:bg-[#262932]"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Copy element"
              onClick={() => onCopyElement(el.id)}
              className="p-1.5 rounded text-[#98a0ae] hover:text-white hover:bg-[#262932]"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            title="Delete element"
            onClick={() => onDeleteElement(el.id)}
            className="p-1.5 rounded text-[#e85d2a] hover:bg-[#e85d2a]/15"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Missing asset alert / Relink action */}
        {elMissing.length > 0 && (
          <div className="p-2.5 rounded-lg bg-[#2a1c1c] border border-red-500/50 space-y-2">
            <div className="flex items-start gap-1.5 text-[11px] text-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
              <span>
                Referenced {elMissing.map((m) => m.kind).join(', ')} asset is missing on the server.
                {el.type === 'image' ? ' Showing placeholder.' : ' Using fallback font.'}
              </span>
            </div>
            {el.type === 'image' && (
              <label className="w-full py-1.5 px-2.5 rounded bg-[#e85d2a] hover:bg-[#f26c3b] text-white text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Relink / Replace image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onReplaceImage(el.id, f);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
        )}

        {/* Overflow / engine warnings */}
        {elementWarnings.length > 0 && (
          <div className="p-2 rounded bg-[#2a2216] border border-amber-500/40 text-[10px] text-amber-300 space-y-0.5">
            {elementWarnings.map((w, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {/* TEXT ELEMENT */}
        {el.type === 'text' && (() => {
          const t = el as TextElement;
          const weight = t.weight ?? (t.bold ? 700 : 400);
          return (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#98a0ae]">Text</span>
                <textarea
                  rows={2}
                  value={t.text}
                  onChange={(e) => onChangeElement(t.id, { text: e.target.value }, false)}
                  onBlur={() => onChangeElement(t.id, { text: t.text }, true, 'Edit text')}
                  className="studio-input resize-y"
                />
              </label>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#98a0ae]">Font</span>
                  {onUploadFont && (
                    <label className="text-[10px] text-[#e85d2a] hover:text-[#f26c3b] cursor-pointer">
                      + Upload .ttf/.otf/.woff2
                      <input
                        type="file"
                        accept=".ttf,.otf,.woff2"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const ref = await onUploadFont(f);
                            if (ref) onChangeElement(t.id, { font: ref.family, fontRef: ref }, true, 'Upload font');
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>
                <select
                  value={t.fontRef?.family || t.font}
                  onChange={(e) => applyFontSelection(t, e.target.value)}
                  className="studio-input"
                >
                  {allFontOptions.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Size (mm)</span>
                  <input
                    type="number"
                    step={0.2}
                    min={1}
                    max={28}
                    value={t.size}
                    onChange={(e) => onChangeElement(t.id, { size: Math.max(1, Number(e.target.value) || 3) }, false)}
                    onBlur={() => onChangeElement(t.id, { size: t.size }, true, 'Resize text')}
                    className="studio-input font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Size (pt)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={3}
                    max={80}
                    value={Math.round(t.size * MM_TO_PT * 10) / 10}
                    onChange={(e) => {
                      const mm = Math.round(((Number(e.target.value) || 10) / MM_TO_PT) * 10) / 10;
                      onChangeElement(t.id, { size: Math.max(1, Math.min(28, mm)) }, false);
                    }}
                    onBlur={() => onChangeElement(t.id, { size: t.size }, true, 'Resize text pt')}
                    className="studio-input font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Weight</span>
                  <select
                    value={weight}
                    onChange={(e) => {
                      const w = Number(e.target.value);
                      onChangeElement(t.id, { weight: w, bold: w >= 600 }, true, 'Font weight');
                    }}
                    className="studio-input font-mono"
                  >
                    {[400, 500, 600, 700, 800].map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Tracking (mm)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={-0.5}
                    max={3}
                    value={t.tracking ?? 0}
                    onChange={(e) => onChangeElement(t.id, { tracking: Number(e.target.value) || 0 }, false)}
                    onBlur={() => onChangeElement(t.id, { tracking: t.tracking }, true, 'Tracking')}
                    className="studio-input font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Line height</span>
                  <input
                    type="number"
                    step={0.05}
                    min={0.9}
                    max={2.6}
                    value={t.lineHeight ?? 1.2}
                    onChange={(e) => onChangeElement(t.id, { lineHeight: Math.max(0.9, Number(e.target.value) || 1.2) }, false)}
                    onBlur={() => onChangeElement(t.id, { lineHeight: t.lineHeight }, true, 'Line height')}
                    className="studio-input font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Padding (mm)</span>
                  <input
                    type="number"
                    step={0.2}
                    min={0}
                    max={8}
                    value={t.padding ?? 0}
                    onChange={(e) => onChangeElement(t.id, { padding: Math.max(0, Number(e.target.value) || 0) }, false)}
                    onBlur={() => onChangeElement(t.id, { padding: t.padding }, true, 'Padding')}
                    className="studio-input font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Align H</span>
                  <select
                    value={t.align}
                    onChange={(e) => onChangeElement(t.id, { align: e.target.value as TextAlign }, true, 'Align text')}
                    className="studio-input"
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Align V</span>
                  <select
                    value={t.vAlign || 'top'}
                    onChange={(e) => onChangeElement(t.id, { vAlign: e.target.value as VerticalAlign }, true, 'Vertical align')}
                    className="studio-input"
                  >
                    <option value="top">Top</option>
                    <option value="middle">Middle</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </label>
              </div>

              {renderThermalTextWarning(t.size, weight)}

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="flex items-center gap-2 text-[#d5d9e2] cursor-pointer">
                  <input type="checkbox" checked={t.wrap !== false} onChange={(e) => onChangeElement(t.id, { wrap: e.target.checked }, true, 'Wrap')} className="accent-[#e85d2a]" />
                  Wrap text
                </label>
                <label className="flex items-center gap-2 text-[#d5d9e2] cursor-pointer">
                  <input type="checkbox" checked={Boolean(t.shrinkToFit)} onChange={(e) => onChangeElement(t.id, { shrinkToFit: e.target.checked }, true, 'Shrink to fit')} className="accent-[#e85d2a]" />
                  Shrink to fit
                </label>
                <label className="flex items-center gap-2 text-[#d5d9e2] cursor-pointer">
                  <input type="checkbox" checked={Boolean(t.italic)} onChange={(e) => onChangeElement(t.id, { italic: e.target.checked }, true, 'Toggle italic')} className="accent-[#e85d2a]" />
                  Italic
                </label>
                <label className="flex items-center gap-2 text-[#d5d9e2] cursor-pointer">
                  <input type="checkbox" checked={Boolean(t.border)} onChange={(e) => onChangeElement(t.id, { border: e.target.checked }, true, 'Toggle border')} className="accent-[#e85d2a]" />
                  Border box
                </label>
              </div>

              {t.border && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#98a0ae]">Border W (mm)</span>
                    <input type="number" step={0.1} min={0.1} max={3} value={t.borderWidth ?? 0.25} onChange={(e) => onChangeElement(t.id, { borderWidth: Math.max(0.1, Number(e.target.value) || 0.25) }, true)} className="studio-input font-mono tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#98a0ae]">Radius (mm)</span>
                    <input type="number" step={0.2} min={0} max={8} value={t.borderRadius ?? 0} onChange={(e) => onChangeElement(t.id, { borderRadius: Math.max(0, Number(e.target.value) || 0) }, true)} className="studio-input font-mono tabular-nums" />
                  </label>
                </div>
              )}
            </div>
          );
        })()}

        {/* SMART COUNTER */}
        {el.type === 'counter' && (() => {
          const c = el as CounterElement;
          const weight = c.weight ?? (c.bold ? 700 : 400);
          return (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#98a0ae]">Template</span>
                <input
                  type="text"
                  value={c.template}
                  onChange={(e) => onChangeElement(c.id, { template: e.target.value }, false)}
                  onBlur={() => onChangeElement(c.id, { template: c.template }, true, 'Edit counter template')}
                  className="studio-input font-mono text-[11px]"
                />
              </label>

              <div className="flex flex-wrap gap-1">
                {['{n}', '{serial}', '{date}', '{time}'].map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => onChangeElement(c.id, { template: `${c.template}${c.template ? ' ' : ''}${tok}` }, true, 'Insert token')}
                    className="px-2 py-0.5 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[10px] font-mono text-[#d5d9e2]"
                  >
                    +{tok}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Start</span>
                  <input type="number" value={c.start} onChange={(e) => onChangeElement(c.id, { start: Number(e.target.value) || 0 }, true, 'Edit start')} className="studio-input font-mono tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Step</span>
                  <input type="number" min={1} value={c.step} onChange={(e) => onChangeElement(c.id, { step: Math.max(1, Number(e.target.value) || 1) }, true, 'Edit step')} className="studio-input font-mono tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Zero-pad</span>
                  <input type="number" min={1} max={10} value={c.padWidth} onChange={(e) => onChangeElement(c.id, { padWidth: Math.max(1, Math.min(10, Number(e.target.value) || 1)) }, true, 'Edit padding')} className="studio-input font-mono tabular-nums" />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Prefix</span>
                  <input type="text" value={c.prefix} onChange={(e) => onChangeElement(c.id, { prefix: e.target.value }, true, 'Edit prefix')} className="studio-input font-mono text-[11px]" />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Suffix</span>
                  <input type="text" value={c.suffix} onChange={(e) => onChangeElement(c.id, { suffix: e.target.value }, true, 'Edit suffix')} className="studio-input font-mono text-[11px]" />
                </label>
              </div>

              <div className="p-2 rounded-md bg-[#111214] border border-[#292c34] space-y-0.5 text-[10px] font-mono tabular-nums">
                <div className="text-[#7f8796]">Per-copy preview</div>
                <div className="text-[#eceef2]">#1 → {resolveCounterText(c, 0, serialNumber)}</div>
                <div className="text-[#98a0ae]">#2 → {resolveCounterText(c, 1, serialNumber)}</div>
              </div>

              <select value={c.fontRef?.family || c.font} onChange={(e) => applyFontSelection(c, e.target.value)} className="studio-input text-[11px]">
                {allFontOptions.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Size (mm)</span>
                  <input type="number" step={0.2} min={1} max={22} value={c.size} onChange={(e) => onChangeElement(c.id, { size: Math.max(1, Number(e.target.value) || 2.6) }, true, 'Resize counter')} className="studio-input font-mono tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Weight</span>
                  <select value={weight} onChange={(e) => onChangeElement(c.id, { weight: Number(e.target.value), bold: Number(e.target.value) >= 600 }, true)} className="studio-input font-mono">
                    {[400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Tracking (mm)</span>
                  <input type="number" step={0.05} min={-0.5} max={3} value={c.tracking ?? 0} onChange={(e) => onChangeElement(c.id, { tracking: Number(e.target.value) || 0 }, true)} className="studio-input font-mono tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Align</span>
                  <select value={c.align} onChange={(e) => onChangeElement(c.id, { align: e.target.value as TextAlign }, true, 'Align counter')} className="studio-input">
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>
              </div>
              {renderThermalTextWarning(c.size, weight)}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="flex items-center gap-2 text-[#d5d9e2] cursor-pointer">
                  <input type="checkbox" checked={Boolean(c.shrinkToFit)} onChange={(e) => onChangeElement(c.id, { shrinkToFit: e.target.checked }, true)} className="accent-[#e85d2a]" />
                  Shrink to fit
                </label>
                <label className="flex items-center gap-2 text-[#d5d9e2] cursor-pointer">
                  <input type="checkbox" checked={Boolean(c.border)} onChange={(e) => onChangeElement(c.id, { border: e.target.checked }, true)} className="accent-[#e85d2a]" />
                  Border box
                </label>
              </div>
            </div>
          );
        })()}

        {/* BARCODE */}
        {el.type === 'barcode' && (() => {
          const b = el as BarcodeElement;
          return (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#98a0ae]">Encoded data</span>
                <input type="text" value={b.data} onChange={(e) => onChangeElement(b.id, { data: e.target.value }, true, 'Edit barcode')} className="studio-input font-mono" />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#98a0ae]">Format</span>
                <select value={b.format} onChange={(e) => onChangeElement(b.id, { format: e.target.value as BarcodeFormat }, true, 'Change barcode format')} className="studio-input font-mono">
                  {BARCODE_FORMATS.map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
                </select>
              </label>
              {b.format !== 'qr' && (
                <label className="flex items-center gap-2 text-[12px] text-[#d5d9e2] cursor-pointer">
                  <input type="checkbox" checked={b.showText !== false} onChange={(e) => onChangeElement(b.id, { showText: e.target.checked }, true, 'Toggle barcode text')} className="accent-[#e85d2a]" />
                  Show human-readable digits
                </label>
              )}
            </div>
          );
        })()}

        {/* SHAPE */}
        {el.type === 'shape' && (() => {
          const s = el as ShapeElement;
          return (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-[#98a0ae]">Stroke (mm)</span>
                  <input type="number" step={0.1} min={0.1} max={5} value={s.stroke} onChange={(e) => onChangeElement(s.id, { stroke: Math.max(0.1, Number(e.target.value) || 0.3) }, true, 'Change stroke')} className="studio-input font-mono tabular-nums" />
                </label>
                {s.kind === 'rect' && (
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#98a0ae]">Radius (mm)</span>
                    <input type="number" step={0.2} min={0} max={12} value={s.radius ?? 0} onChange={(e) => onChangeElement(s.id, { radius: Math.max(0, Number(e.target.value) || 0) }, true, 'Corner radius')} className="studio-input font-mono tabular-nums" />
                  </label>
                )}
              </div>
              <div className="flex items-center gap-4 text-[12px]">
                {s.kind !== 'line' && (
                  <label className="flex items-center gap-2 text-[#d5d9e2] cursor-pointer">
                    <input type="checkbox" checked={Boolean(s.fill)} onChange={(e) => onChangeElement(s.id, { fill: e.target.checked }, true, 'Toggle fill')} className="accent-[#e85d2a]" />
                    Filled
                  </label>
                )}
                <label className="flex items-center gap-2 text-[#d5d9e2] cursor-pointer">
                  <input type="checkbox" checked={Boolean(s.dashed)} onChange={(e) => onChangeElement(s.id, { dashed: e.target.checked }, true, 'Toggle dashed')} className="accent-[#e85d2a]" />
                  Dashed
                </label>
              </div>
            </div>
          );
        })()}

        {/* MARKDOWN ELEMENT (§3) */}
        {el.type === 'markdown' && (
          <MarkdownElementInspector
            el={el as MarkdownElement}
            serverFonts={serverFonts}
            onChange={(patch, commit, label) => onChangeElement(el.id, patch, commit, label)}
            onUploadFont={onUploadFont}
            onToast={onToast}
          />
        )}

        {/* VECTOR SVG ELEMENT (§4) */}
        {el.type === 'svg' && (
          <SvgElementInspector
            el={el as SvgElement}
            labelDither={scene.dither}
            density={scene.density}
            onChange={(patch, commit, label) => onChangeElement(el.id, patch, commit, label)}
            onToast={onToast}
          />
        )}

        {/* IMAGE ELEMENT */}
        {el.type === 'image' && (() => {
          const img = el as ImageElement;
          const div: ImageDivideConfig = img.image.divide || {
            enabled: false,
            mode: 'grid',
            cols: 2,
            rows: 2,
            tileWmm: 48,
            tileHmm: 38,
            overlapMm: 2,
            regMarks: true,
            tileLabels: true,
          };
          const divInfo = computeDivideLayout(img, div);
          const tabs: Array<{ id: ImageToolTab; label: string }> = [
            { id: 'transform', label: 'Rotate' },
            { id: 'crop', label: 'Crop' },
            { id: 'adjust', label: 'Curves' },
            { id: 'filter', label: 'Filter' },
            { id: 'divide', label: 'Divide' },
            { id: 'more', label: 'Mask' },
          ];

          return (
            <div className="space-y-3">
              {img.asset && (
                <div className="px-2 py-1 rounded bg-[#111214] border border-[#262932] text-[10px] font-mono text-[#7f8796] flex items-center justify-between gap-2">
                  <span className="truncate">{img.asset.originalName}</span>
                  <span className="shrink-0">{img.asset.hash.slice(0, 8)}</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#111214] border border-[#292c34]">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onImageToolTabChange(t.id)}
                    className={`px-1.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      imageToolTab === t.id ? 'bg-[#e85d2a] text-white' : 'text-[#98a0ae] hover:text-white hover:bg-[#1e2026]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {imageToolTab === 'transform' && (
                <div className="space-y-3">
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => onChangeElement(img.id, { angle: Math.round(((img.angle || 0) - 90 + 360) % 360) }, true, 'Rotate -90°')} className="flex-1 py-1.5 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] flex items-center justify-center gap-1">
                      <RotateCcw className="w-3.5 h-3.5" /> -90°
                    </button>
                    <button type="button" onClick={() => onChangeElement(img.id, { angle: Math.round(((img.angle || 0) + 90) % 360) }, true, 'Rotate +90°')} className="flex-1 py-1.5 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] flex items-center justify-center gap-1">
                      <RotateCw className="w-3.5 h-3.5" /> +90°
                    </button>
                    <button type="button" onClick={() => onChangeElement(img.id, { angle: 0 }, true, 'Reset rotation')} className="px-2.5 py-1.5 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px]">0°</button>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#98a0ae]">Fit mode</span>
                    <select value={img.image.fit || 'contain'} onChange={(e) => updateImageConfig(img, { fit: e.target.value as 'contain' | 'cover' | 'stretch' }, true, 'Change image fit')} className="studio-input">
                      <option value="contain">Contain (preserve aspect)</option>
                      <option value="cover">Cover (fill box)</option>
                      <option value="stretch">Stretch</option>
                    </select>
                  </label>
                  <label className="w-full py-1.5 px-3 rounded-md bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#eceef2] flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Replace image file
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onReplaceImage(img.id, f); e.target.value = ''; }} />
                  </label>
                </div>
              )}

              {imageToolTab === 'crop' && (
                <div className="space-y-3">
                  <button type="button" onClick={() => onToggleCrop(!cropMode)} className={`w-full py-2 px-3 rounded-md text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors ${cropMode ? 'bg-[#e85d2a] text-white' : 'bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[#eceef2]'}`}>
                    <Crop className="w-3.5 h-3.5" />
                    {cropMode ? 'Editing crop box on canvas…' : 'Open on-canvas crop box'}
                  </button>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    {(['x', 'y', 'w', 'h'] as const).map((k) => {
                      const base = img.crop || { x: 0, y: 0, w: img.naturalW, h: img.naturalH };
                      return (
                        <label key={k} className="space-y-1">
                          <span className="text-[#98a0ae] uppercase">{k} (px)</span>
                          <input type="number" value={base[k]} onChange={(e) => onChangeElement(img.id, { crop: { ...base, [k]: Math.max(k === 'w' || k === 'h' ? 8 : 0, Number(e.target.value) || 0) } }, true, 'Adjust crop')} className="studio-input font-mono tabular-nums" />
                        </label>
                      );
                    })}
                  </div>
                  {img.crop && (
                    <button type="button" onClick={() => onChangeElement(img.id, { crop: undefined }, true, 'Reset crop')} className="w-full py-1.5 rounded bg-[#1e2026] hover:bg-[#2a2d36] text-[11px] text-[#d5d9e2]">Reset crop</button>
                  )}
                </div>
              )}

              {imageToolTab === 'adjust' && (
                <CurvesEditor
                  curve={img.image.curve || DEFAULT_CURVE}
                  histogram={histogram}
                  onChange={(curve) => updateImageConfig(img, { curve }, false)}
                  onCommit={(curve) => updateImageConfig(img, { curve }, true, 'Adjust tone curve')}
                />
              )}

              {imageToolTab === 'filter' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['none', 'bw', 'sharpen', 'posterize'] as ImageFilterPreset[]).map((preset) => (
                      <button key={preset} type="button" onClick={() => updateImageConfig(img, { filter: preset }, true, `Filter: ${preset}`)} className={`py-1.5 rounded text-[11px] font-medium capitalize border transition-colors ${(img.image.filter || 'none') === preset ? 'bg-[#e85d2a] border-[#e85d2a] text-white' : 'bg-[#1e2026] border-[#2f333d] text-[#d5d9e2] hover:bg-[#2a2d36]'}`}>
                        {preset === 'bw' ? 'High B&W' : preset}
                      </button>
                    ))}
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#98a0ae]">Per-image dither</span>
                    <select value={img.image.dither || 'inherit'} onChange={(e) => updateImageConfig(img, { dither: e.target.value as 'inherit' | 'threshold' | 'floyd' }, true, 'Per-image dither')} className="studio-input">
                      <option value="inherit">Use label default ({scene.dither})</option>
                      <option value="threshold">Threshold (crisp logo)</option>
                      <option value="floyd">Floyd-Steinberg (photo)</option>
                    </select>
                  </label>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#98a0ae]">Threshold bias</span>
                      <span className="font-mono tabular-nums text-[#eceef2]">{img.image.thresholdBias || 0}</span>
                    </div>
                    <input type="range" min={-60} max={60} value={img.image.thresholdBias || 0} onChange={(e) => updateImageConfig(img, { thresholdBias: Number(e.target.value) }, false)} onMouseUp={(e) => updateImageConfig(img, { thresholdBias: Number((e.target as HTMLInputElement).value) }, true, 'Threshold bias')} className="w-full studio-slider" />
                  </div>
                </div>
              )}

              {imageToolTab === 'divide' && (
                <div className="space-y-3">
                  <label className="flex items-center justify-between text-[12px] text-[#eceef2] cursor-pointer">
                    <span className="flex items-center gap-1.5 font-medium"><Grid2x2 className="w-3.5 h-3.5 text-[#e85d2a]" /> Enable tile-print</span>
                    <input type="checkbox" checked={div.enabled} onChange={(e) => updateImageConfig(img, { divide: { ...div, enabled: e.target.checked } }, true, 'Toggle divide')} className="accent-[#e85d2a]" />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[10px] text-[#98a0ae]">Cols</span>
                      <input type="number" min={1} max={6} value={div.cols} onChange={(e) => updateImageConfig(img, { divide: { ...div, cols: Math.max(1, Math.min(6, Number(e.target.value) || 2)) } }, true)} className="studio-input font-mono tabular-nums" />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-[#98a0ae]">Rows</span>
                      <input type="number" min={1} max={6} value={div.rows} onChange={(e) => updateImageConfig(img, { divide: { ...div, rows: Math.max(1, Math.min(6, Number(e.target.value) || 2)) } }, true)} className="studio-input font-mono tabular-nums" />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-[#98a0ae]">Max Tile W</span>
                      <input type="number" min={10} max={MAX_WIDTH_MM} value={div.tileWmm} onChange={(e) => updateImageConfig(img, { divide: { ...div, tileWmm: Math.max(10, Math.min(MAX_WIDTH_MM, Number(e.target.value) || 48)) } }, true)} className="studio-input font-mono tabular-nums" />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-[#98a0ae]">Overlap mm</span>
                      <input type="number" step={0.5} min={0} max={8} value={div.overlapMm} onChange={(e) => updateImageConfig(img, { divide: { ...div, overlapMm: Math.max(0, Math.min(8, Number(e.target.value) || 0)) } }, true)} className="studio-input font-mono tabular-nums" />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-[#d5d9e2] cursor-pointer">
                    <input type="checkbox" checked={div.regMarks} onChange={(e) => updateImageConfig(img, { divide: { ...div, regMarks: e.target.checked } }, true)} className="accent-[#e85d2a]" />
                    Registration marks
                  </label>
                  <div className="p-2 rounded bg-[#111214] border border-[#292c34] text-[10px] font-mono text-[#d5d9e2]">
                    {divInfo.cols}×{divInfo.rows} tiles · {Math.round(divInfo.totalWmm)}×{Math.round(divInfo.totalHmm)} mm
                  </div>
                  {div.enabled && (
                    <button type="button" onClick={onOpenDivideSheet} className="w-full py-1.5 rounded bg-[#e85d2a] text-white text-[11px] font-medium">Open Contact Sheet</button>
                  )}
                </div>
              )}

              {imageToolTab === 'more' && (
                <div className="space-y-3">
                  <button type="button" onClick={() => onToggleEraser(!eraserMode)} className={`w-full py-2 px-3 rounded-md text-[12px] font-medium flex items-center justify-center gap-1.5 ${eraserMode ? 'bg-[#e85d2a] text-white' : 'bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[#eceef2]'}`}>
                    <Eraser className="w-3.5 h-3.5" /> {eraserMode ? 'Brushing mask…' : 'Open eraser brush'}
                  </button>
                  <div className="flex p-0.5 rounded bg-[#111214] border border-[#292c34] text-[11px]">
                    <button type="button" onClick={() => onChangeEraserRestore(false)} className={`flex-1 py-1 rounded ${!eraserRestore ? 'bg-[#262932] text-white' : 'text-[#98a0ae]'}`}>Erase</button>
                    <button type="button" onClick={() => onChangeEraserRestore(true)} className={`flex-1 py-1 rounded ${eraserRestore ? 'bg-[#262932] text-white' : 'text-[#98a0ae]'}`}>Restore</button>
                  </div>
                  <input type="range" min={6} max={48} value={eraserSizePx} onChange={(e) => onChangeEraserSize(Number(e.target.value))} className="w-full studio-slider" />
                  {img.mask && (
                    <button type="button" onClick={() => onChangeElement(img.id, { mask: undefined }, true, 'Clear mask')} className="w-full py-1 rounded bg-[#1e2026] text-[11px] text-[#d5d9e2]">Clear mask</button>
                  )}
                  <label className="flex items-center justify-between text-[11px] text-[#eceef2] pt-2 border-t border-[#292c34] cursor-pointer">
                    <span>Flattened text caption</span>
                    <input
                      type="checkbox"
                      checked={Boolean(img.image.textOverlay?.enabled)}
                      onChange={(e) => updateImageConfig(img, { textOverlay: { enabled: e.target.checked, text: img.image.textOverlay?.text || 'CAPTION', sizeMm: img.image.textOverlay?.sizeMm || 3.5, yPct: img.image.textOverlay?.yPct ?? 82, color: img.image.textOverlay?.color || 'white', bgBox: img.image.textOverlay?.bgBox ?? true } }, true)}
                      className="accent-[#e85d2a]"
                    />
                  </label>
                  {img.image.textOverlay?.enabled && (
                    <div className="space-y-2">
                      <input type="text" value={img.image.textOverlay.text} onChange={(e) => updateImageConfig(img, { textOverlay: { ...img.image.textOverlay!, text: e.target.value } }, true)} className="studio-input" />
                      <button type="button" onClick={() => onPromoteOverlayToText(img)} className="text-[11px] text-[#e85d2a]">Promote to live text</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* UNIVERSAL COMMON CONTROLS (§2: x, y, w, h, angle, opacity, invert, lock, visibility, z-order) */}
        <div className="pt-4 border-t border-[#292c34] space-y-2.5">
          <div className="text-[11px] font-medium text-[#eceef2]">Common & Transform</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">X (mm)</span>
              <input type="number" step={0.5} value={el.x} onChange={(e) => onChangeElement(el.id, { x: Number(e.target.value) || 0 }, false)} onBlur={() => onChangeElement(el.id, { x: el.x }, true, 'Move X')} className="studio-input font-mono tabular-nums" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">Y (mm)</span>
              <input type="number" step={0.5} value={el.y} onChange={(e) => onChangeElement(el.id, { y: Number(e.target.value) || 0 }, false)} onBlur={() => onChangeElement(el.id, { y: el.y }, true, 'Move Y')} className="studio-input font-mono tabular-nums" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">W (mm)</span>
              <input type="number" step={0.5} min={1} max={scene.label.w} value={el.w} onChange={(e) => onChangeElement(el.id, { w: Math.max(1, Number(e.target.value) || 1) }, false)} onBlur={() => onChangeElement(el.id, { w: el.w }, true, 'Resize W')} className="studio-input font-mono tabular-nums" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">H (mm)</span>
              <input type="number" step={0.5} min={0.2} value={el.h ?? ''} placeholder="auto" onChange={(e) => { const v = e.target.value; onChangeElement(el.id, { h: v === '' ? undefined : Math.max(0.2, Number(v) || 1) }, false); }} onBlur={() => onChangeElement(el.id, { h: el.h }, true, 'Resize H')} className="studio-input font-mono tabular-nums" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">Angle (°)</span>
              <input type="number" step={1} value={el.angle || 0} onChange={(e) => onChangeElement(el.id, { angle: Number(e.target.value) || 0 }, true, 'Rotate')} className="studio-input font-mono tabular-nums" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">Opacity ({Math.round((el.opacity ?? 1) * 100)}%)</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={el.opacity ?? 1}
                onChange={(e) => onChangeElement(el.id, { opacity: Number(e.target.value) }, false)}
                onMouseUp={(e) => onChangeElement(el.id, { opacity: Number((e.target as HTMLInputElement).value) }, true, 'Opacity')}
                className="w-full studio-slider mt-2"
              />
            </label>
          </div>

          <label className="flex items-center justify-between text-[11px] text-[#d5d9e2] cursor-pointer">
            <span>Invert / reverse-video</span>
            <input
              type="checkbox"
              checked={Boolean(el.invert)}
              onChange={(e) => onChangeElement(el.id, { invert: e.target.checked }, true, 'Toggle invert')}
              className="accent-[#e85d2a]"
            />
          </label>
        </div>

        {/* ARRANGE & LAYERS */}
        <div className="pt-4 border-t border-[#292c34] space-y-2.5">
          <div className="text-[11px] font-medium text-[#eceef2]">Arrange</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => onCenterElement(el.id, 'h')} className="py-1.5 px-2 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2]">Center H</button>
            <button type="button" onClick={() => onCenterElement(el.id, 'v')} className="py-1.5 px-2 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2]">Center V</button>
            <button type="button" onClick={() => onReorderElement(el.id, 'front')} className="py-1.5 px-2 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2] flex items-center justify-center gap-1"><ArrowUpToLine className="w-3 h-3" /> Front</button>
            <button type="button" onClick={() => onReorderElement(el.id, 'back')} className="py-1.5 px-2 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2] flex items-center justify-center gap-1"><ArrowDownToLine className="w-3 h-3" /> Back</button>
          </div>
          <button type="button" onClick={() => onDuplicateElement(el.id)} className="w-full py-1.5 px-2 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#eceef2] flex items-center justify-center gap-1.5">
            <Copy className="w-3.5 h-3.5" /> Duplicate element
          </button>
        </div>
      </div>
    </aside>
  );
};
