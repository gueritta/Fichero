import React from 'react';
import {
  Type,
  Hash,
  Barcode,
  Minus,
  Square,
  Circle,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  Plus,
  RotateCcw,
  Scissors,
  Repeat,
  FileText,
  PenTool,
  Database,
} from 'lucide-react';
import type {
  HistoryNode,
  LabelScene,
  LeftTab,
  PrintJob,
  ServerAssetRecord,
  Snippet,
} from '../types/studio';
import { DOTS_PER_MM, MAX_WIDTH_MM } from '../types/studio';

interface LeftSidebarProps {
  activeTab: LeftTab;
  scene: LabelScene;
  snippets: Snippet[];
  historyNodes: HistoryNode[];
  activeHistoryId: string | null;
  jobs: PrintJob[];
  onTabChange: (tab: LeftTab) => void;
  onAddElement: (kind: 'text' | 'counter' | 'barcode' | 'qr' | 'line' | 'rect' | 'ellipse' | 'markdown' | 'svg') => void;
  onUploadImage: (file: File) => void;
  onUploadSvgFile?: (file: File) => void;
  onUploadMarkdownFile?: (file: File) => void;
  onUploadFontFile?: (file: File) => void;
  serverAssets?: ServerAssetRecord[];
  unreferencedAssetCount?: number;
  onRunAssetGc?: () => void;
  onInsertSamplePhoto: () => void;
  onUpdateScene: (patch: Partial<LabelScene>, historyLabel?: string) => void;
  onTrimHeight: () => void;
  onInsertSnippet: (snippet: Snippet) => void;
  onDeleteSnippet: (id: string) => void;
  onRestoreHistoryNode: (node: HistoryNode) => void;
  onRepeatJob: (job: PrintJob) => void;
  onDeleteJob: (id: string) => void;
  onClearJobs: () => void;
  isSheet?: boolean;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  activeTab,
  scene,
  snippets,
  historyNodes,
  activeHistoryId,
  jobs,
  onTabChange,
  onAddElement,
  onUploadImage,
  onUploadSvgFile,
  onUploadMarkdownFile,
  onUploadFontFile,
  serverAssets = [],
  unreferencedAssetCount = 0,
  onRunAssetGc,
  onInsertSamplePhoto,
  onUpdateScene,
  onTrimHeight,
  onInsertSnippet,
  onDeleteSnippet,
  onRestoreHistoryNode,
  onRepeatJob,
  onDeleteJob,
  onClearJobs,
  isSheet = false,
}) => {
  const tabs: Array<{ id: LeftTab; label: string }> = [
    { id: 'add', label: 'Add' },
    { id: 'label', label: 'Label' },
    { id: 'snippets', label: 'Snippets' },
    { id: 'history', label: 'History' },
    { id: 'queue', label: 'Queue' },
  ];

  const densitySpeedWarn = scene.density >= 8 && scene.speed <= 2;
  const faintWarn = scene.density <= 3 && scene.speed >= 4;

  // Compute branch-safe history listing (most recent first)
  const orderedHistory = [...historyNodes].reverse();

  return (
    <aside
      className={
        isSheet
          ? 'w-full flex-1 flex flex-col min-h-0 bg-[#17181c]'
          : 'w-[258px] shrink-0 border-r border-[#292c34] bg-[#17181c] flex flex-col min-h-0'
      }
    >
      {/* Compact segmented tab bar */}
      <div className="p-2.5 border-b border-[#292c34]">
        <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-md bg-[#111214] border border-[#262932]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              className={`${
                isSheet ? 'py-2.5 text-[11px]' : 'py-1.5 text-[10px]'
              } font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-[#262932] text-white'
                  : 'text-[#8e96a6] hover:text-[#eceef2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        {/* ADD TAB */}
        {activeTab === 'add' && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#98a0ae]">Elements</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onAddElement('text')}
                  className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-start gap-1.5 text-left transition-colors"
                >
                  <Type className="w-4 h-4 text-[#eceef2]" />
                  <span className="text-[12px] font-medium text-[#eceef2]">Text</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddElement('counter')}
                  className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-start gap-1.5 text-left transition-colors"
                >
                  <Hash className="w-4 h-4 text-[#e85d2a]" />
                  <span className="text-[12px] font-medium text-[#eceef2]">Counter</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddElement('barcode')}
                  className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-start gap-1.5 text-left transition-colors"
                >
                  <Barcode className="w-4 h-4 text-[#eceef2]" />
                  <span className="text-[12px] font-medium text-[#eceef2]">Barcode</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddElement('qr')}
                  className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-start gap-1.5 text-left transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-[#eceef2]" />
                  <span className="text-[12px] font-medium text-[#eceef2]">QR Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddElement('markdown')}
                  className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-start gap-1.5 text-left transition-colors"
                >
                  <FileText className="w-4 h-4 text-[#e85d2a]" />
                  <span className="text-[12px] font-medium text-[#eceef2]">Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddElement('svg')}
                  className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-start gap-1.5 text-left transition-colors"
                >
                  <PenTool className="w-4 h-4 text-[#e85d2a]" />
                  <span className="text-[12px] font-medium text-[#eceef2]">Vector SVG</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#98a0ae]">Shapes</div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onAddElement('line')}
                  className="py-2 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-center gap-1 text-[11px] text-[#d5d9e2]"
                >
                  <Minus className="w-3.5 h-3.5" /> Line
                </button>
                <button
                  type="button"
                  onClick={() => onAddElement('rect')}
                  className="py-2 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-center gap-1 text-[11px] text-[#d5d9e2]"
                >
                  <Square className="w-3.5 h-3.5" /> Rect
                </button>
                <button
                  type="button"
                  onClick={() => onAddElement('ellipse')}
                  className="py-2 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-center gap-1 text-[11px] text-[#d5d9e2]"
                >
                  <Circle className="w-3.5 h-3.5" /> Oval
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-[#292c34]">
              <div className="text-[11px] font-medium text-[#98a0ae]">Raster Image</div>
              <label className="w-full py-2.5 px-3 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex items-center justify-center gap-2 text-[12px] font-medium text-[#eceef2] cursor-pointer transition-colors">
                <ImageIcon className="w-4 h-4 text-[#e85d2a]" />
                Upload image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadImage(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={onInsertSamplePhoto}
                className="w-full py-2 px-3 rounded-lg bg-[#111214] hover:bg-[#1e2026] border border-dashed border-[#343844] text-[11px] text-[#98a0ae] hover:text-[#eceef2] transition-colors"
              >
                Insert tonal calibration photo
              </button>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {onUploadSvgFile && (
                  <label className="py-1.5 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] text-[11px] text-[#d5d9e2] flex items-center justify-center gap-1 cursor-pointer">
                    <PenTool className="w-3 h-3 text-[#e85d2a]" />
                    .svg file
                    <input
                      type="file"
                      accept=".svg,image/svg+xml"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onUploadSvgFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
                {onUploadMarkdownFile && (
                  <label className="py-1.5 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] text-[11px] text-[#d5d9e2] flex items-center justify-center gap-1 cursor-pointer">
                    <FileText className="w-3 h-3 text-[#e85d2a]" />
                    .md / .txt
                    <input
                      type="file"
                      accept=".md,.txt,text/markdown,text/plain"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onUploadMarkdownFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>

              <p className="text-[10px] text-[#7f8796] leading-snug">
                Images and fonts deduplicate on the server via SHA-256. Markdown and SVG rasterize cleanly at exact head DPI.
              </p>
            </div>
          </div>
        )}

        {/* LABEL TAB (Geometry + FR-1 Density + FR-11 Speed + FR-4 N-Up) */}
        {activeTab === 'label' && (
          <div className="space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-[#eceef2]">Dimensions</span>
                <span className="text-[10px] font-mono tabular-nums text-[#7f8796]">
                  {Math.round(scene.label.w * DOTS_PER_MM)}×{Math.round(scene.label.h * DOTS_PER_MM)} dots
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#98a0ae]">Width (max 50 mm)</span>
                  <span className="font-mono tabular-nums text-[#eceef2]">{scene.label.w} mm</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={MAX_WIDTH_MM}
                  step={1}
                  value={scene.label.w}
                  onChange={(e) => onUpdateScene({ label: { ...scene.label, w: Number(e.target.value) } })}
                  className="w-full studio-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#98a0ae]">Height</span>
                  <span className="font-mono tabular-nums text-[#eceef2]">{scene.label.h} mm</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={200}
                  step={1}
                  value={scene.label.h}
                  onChange={(e) => onUpdateScene({ label: { ...scene.label, h: Number(e.target.value) } })}
                  className="w-full studio-slider"
                />
              </div>

              <button
                type="button"
                onClick={onTrimHeight}
                className="w-full py-1.5 px-3 rounded-md bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2] flex items-center justify-center gap-1.5"
              >
                <Scissors className="w-3.5 h-3.5" />
                Fit height to ink
              </button>

              <div className="grid grid-cols-2 gap-1 pt-1">
                {[
                  { label: '50×40', w: 50, h: 40 },
                  { label: '50×30', w: 50, h: 30 },
                  { label: '50×80', w: 50, h: 80 },
                  { label: '16×40', w: 16, h: 40 },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => onUpdateScene({ label: { w: p.w, h: p.h } }, `Preset ${p.label} mm`)}
                    className="py-1 rounded bg-[#111214] hover:bg-[#1e2026] border border-[#262932] text-[10px] font-mono text-[#98a0ae] hover:text-[#eceef2]"
                  >
                    {p.label} mm
                  </button>
                ))}
              </div>
            </div>

            {/* Print Quality (FR-1 Density + FR-11 Speed) */}
            <div className="space-y-3 pt-4 border-t border-[#292c34]">
              <div className="text-[12px] font-medium text-[#eceef2]">Print Quality</div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#98a0ae]">Burn density</span>
                  <span className="font-mono tabular-nums text-[#eceef2]">{scene.density} / 10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={scene.density}
                  onChange={(e) => onUpdateScene({ density: Number(e.target.value) })}
                  className="w-full studio-slider"
                />
                <div className="flex justify-between text-[9px] text-[#7f8796]">
                  <span>Lighter</span>
                  <span>Heavier burn</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#98a0ae]">Feed speed</span>
                  <span className="font-mono tabular-nums text-[#eceef2]">{scene.speed} / 5</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={scene.speed}
                  onChange={(e) => onUpdateScene({ speed: Number(e.target.value) })}
                  className="w-full studio-slider"
                />
              </div>

              {densitySpeedWarn && (
                <p className="text-[11px] text-amber-400 leading-snug">
                  Slow feed + high density may bleed on thermal stock.
                </p>
              )}
              {faintWarn && (
                <p className="text-[11px] text-amber-400 leading-snug">
                  Fast feed + low density may print faint.
                </p>
              )}

              <div className="space-y-1.5 pt-1 text-[12px]">
                <label className="flex items-center justify-between text-[#d5d9e2] cursor-pointer">
                  <span>Floyd-Steinberg dither</span>
                  <input
                    type="checkbox"
                    checked={scene.dither === 'floyd'}
                    onChange={(e) => onUpdateScene({ dither: e.target.checked ? 'floyd' : 'threshold' }, 'Toggle dither')}
                    className="accent-[#e85d2a]"
                  />
                </label>
                <label className="flex items-center justify-between text-[#d5d9e2] cursor-pointer">
                  <span>Bleed margin guide</span>
                  <input
                    type="checkbox"
                    checked={scene.bleed}
                    onChange={(e) => onUpdateScene({ bleed: e.target.checked })}
                    className="accent-[#e85d2a]"
                  />
                </label>
              </div>
            </div>

            {/* FR-4 N-Up Multi-Label Sheet */}
            <div className="space-y-3 pt-4 border-t border-[#292c34]">
              <label className="flex items-center justify-between text-[12px] font-medium text-[#eceef2] cursor-pointer">
                <span>N-up sheet layout</span>
                <input
                  type="checkbox"
                  checked={scene.nup.enabled}
                  onChange={(e) => onUpdateScene({ nup: { ...scene.nup, enabled: e.target.checked } }, 'Toggle N-up')}
                  className="accent-[#e85d2a]"
                />
              </label>

              {scene.nup.enabled && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[10px] text-[#98a0ae]">Cols</span>
                      <input
                        type="number"
                        min={1}
                        max={4}
                        value={scene.nup.cols}
                        onChange={(e) => onUpdateScene({ nup: { ...scene.nup, cols: Math.max(1, Math.min(4, Number(e.target.value) || 1)) } })}
                        className="studio-input font-mono tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-[#98a0ae]">Rows</span>
                      <input
                        type="number"
                        min={1}
                        max={8}
                        value={scene.nup.rows}
                        onChange={(e) => onUpdateScene({ nup: { ...scene.nup, rows: Math.max(1, Math.min(8, Number(e.target.value) || 1)) } })}
                        className="studio-input font-mono tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-[#98a0ae]">Tile W (mm)</span>
                      <input
                        type="number"
                        min={8}
                        max={MAX_WIDTH_MM}
                        value={scene.nup.tileW}
                        onChange={(e) => onUpdateScene({ nup: { ...scene.nup, tileW: Math.max(8, Math.min(MAX_WIDTH_MM, Number(e.target.value) || 16)) } })}
                        className="studio-input font-mono tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-[#98a0ae]">Tile H (mm)</span>
                      <input
                        type="number"
                        min={8}
                        max={100}
                        value={scene.nup.tileH}
                        onChange={(e) => onUpdateScene({ nup: { ...scene.nup, tileH: Math.max(8, Math.min(100, Number(e.target.value) || 20)) } })}
                        className="studio-input font-mono tabular-nums"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#98a0ae]">Gutter (mm)</span>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={8}
                      value={scene.nup.gutterMm}
                      onChange={(e) => onUpdateScene({ nup: { ...scene.nup, gutterMm: Math.max(0, Math.min(8, Number(e.target.value) || 0)) } })}
                      className="studio-input font-mono tabular-nums"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-[12px] text-[#d5d9e2] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={scene.nup.cutLines}
                      onChange={(e) => onUpdateScene({ nup: { ...scene.nup, cutLines: e.target.checked } })}
                      className="accent-[#e85d2a]"
                    />
                    Dashed cut lines
                  </label>
                </div>
              )}
            </div>

            {/* Server Asset Store & Garbage Collection (§5) */}
            <div className="space-y-2.5 pt-4 border-t border-[#292c34]">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-[#eceef2] flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-[#e85d2a]" /> Server Assets
                </span>
                <span className="text-[10px] font-mono tabular-nums text-[#7f8796]">
                  {serverAssets.length} stored
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-[#98a0ae]">
                <span>Images / Fonts</span>
                <span className="font-mono text-[#eceef2]">
                  {serverAssets.filter((a) => a.kind === 'image').length} / {serverAssets.filter((a) => a.kind === 'font').length}
                </span>
              </div>
              {onUploadFontFile && (
                <label className="w-full py-1.5 px-2.5 rounded-md bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#eceef2] flex items-center justify-center gap-1.5 cursor-pointer">
                  Upload font (.ttf / .otf / .woff2)
                  <input
                    type="file"
                    accept=".ttf,.otf,.woff2"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onUploadFontFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
              {onRunAssetGc && (
                <button
                  type="button"
                  onClick={onRunAssetGc}
                  className="w-full py-1.5 px-2.5 rounded-md bg-[#111214] hover:bg-[#1e2026] border border-[#292c34] text-[11px] text-[#98a0ae] hover:text-[#eceef2] flex items-center justify-between"
                >
                  <span>Clean unused assets</span>
                  <span className="font-mono text-[10px] text-[#e85d2a]">{unreferencedAssetCount}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* SNIPPETS TAB (FR-9) */}
        {activeTab === 'snippets' && (
          <div className="space-y-3">
            <p className="text-[11px] text-[#98a0ae] leading-snug">
              Select any element on the canvas and click the bookmark icon to save reusable label blocks locally.
            </p>
            {snippets.length === 0 ? (
              <div className="py-8 text-center text-[12px] text-[#7f8796]">No saved snippets yet.</div>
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
        )}

        {/* HISTORY TAB (FR-5 Branch-Safe Snapshot Tree) */}
        {activeTab === 'history' && (
          <div className="space-y-2.5">
            <p className="text-[11px] text-[#98a0ae] leading-snug">
              Branch-safe snapshots. Restoring an earlier state never erases newer branches.
            </p>
            {orderedHistory.length === 0 ? (
              <div className="py-8 text-center text-[12px] text-[#7f8796]">Edit the label to create snapshots.</div>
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
                        <div className="text-[11px] font-medium text-[#eceef2] truncate">
                          {node.label}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-[#7f8796]">
                          {new Date(node.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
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

        {/* QUEUE TAB (FR-14 Print Job Queue & Repeat-Last) */}
        {activeTab === 'queue' && (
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
              <div className="py-8 text-center text-[12px] text-[#7f8796]">
                No print or export jobs yet. Open Print Review to stage or export a raster.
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
    </aside>
  );
};
