import React, { useState } from 'react';
import { BookmarkPlus, Database, Scissors, Trash2, Upload, X } from 'lucide-react';
import type { FontRef, LabelScene, ServerAssetRecord, SheetPreset } from '../types/studio';
import { DOTS_PER_MM, MAX_WIDTH_MM } from '../types/studio';

interface SheetSetupPanelProps {
  scene: LabelScene;
  sheetPresets: SheetPreset[];
  serverAssets: ServerAssetRecord[];
  unreferencedAssetCount: number;
  onUpdateScene: (patch: Partial<LabelScene>, historyLabel?: string) => void;
  onTrimHeight: () => void;
  onApplyPreset: (preset: SheetPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onUploadFont: (file: File) => Promise<FontRef | null>;
  onRunAssetGc: () => void;
  onClose?: () => void;
  isSheet?: boolean;
}

export const SheetSetupPanel: React.FC<SheetSetupPanelProps> = ({
  scene,
  sheetPresets,
  serverAssets,
  unreferencedAssetCount,
  onUpdateScene,
  onTrimHeight,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onUploadFont,
  onRunAssetGc,
  onClose,
  isSheet = false,
}) => {
  const [presetName, setPresetName] = useState('');
  const densitySpeedWarn = scene.density >= 8 && scene.speed <= 2;
  const faintWarn = scene.density <= 3 && scene.speed >= 4;
  const imageCount = serverAssets.filter((a) => a.kind === 'image').length;
  const fontCount = serverAssets.filter((a) => a.kind === 'font').length;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setPresetName('');
  };

  return (
    <aside
      className={
        isSheet
          ? 'w-full flex-1 flex flex-col min-h-0 bg-[#17181c]'
          : 'w-[272px] shrink-0 border-r border-[#292c34] bg-[#17181c] flex flex-col min-h-0'
      }
    >
      {!isSheet && (
        <div className="px-3.5 py-2.5 border-b border-[#292c34] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[12px] font-semibold text-[#eceef2] truncate">Sheet Setup</h2>
            <p className="text-[10px] font-mono tabular-nums text-[#7f8796]">
              {scene.label.w}×{scene.label.h} mm · {Math.round(scene.label.w * DOTS_PER_MM)}×{Math.round(scene.label.h * DOTS_PER_MM)} dots
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded text-[#8e96a6] hover:text-white hover:bg-[#262932]"
              aria-label="Close Sheet Setup"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Saved & Built-in Sheet Setup Presets */}
        <div className="space-y-2">
          <div className="text-[10px] font-medium uppercase tracking-wide text-[#7f8796]">
            Sheet Presets
          </div>
          <div className="space-y-1">
            {sheetPresets.map((p) => {
              const isMatch =
                scene.label.w === p.w &&
                scene.label.h === p.h &&
                scene.density === p.density &&
                scene.speed === p.speed &&
                scene.dither === p.dither;
              return (
                <div
                  key={p.id}
                  className={`px-2 py-1.5 rounded-md border flex items-center justify-between gap-1.5 transition-colors ${
                    isMatch
                      ? 'bg-[#e85d2a]/15 border-[#e85d2a]/60 text-white'
                      : 'bg-[#111214] border-[#262932] text-[#c5cbd6] hover:border-[#3b404d]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onApplyPreset(p)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="text-[11px] font-medium truncate">{p.name}</div>
                    <div className="text-[9px] font-mono tabular-nums text-[#7f8796]">
                      {p.w}×{p.h}mm · D{p.density} S{p.speed} · {p.dither}
                    </div>
                  </button>
                  {!p.builtin && (
                    <button
                      type="button"
                      onClick={() => onDeletePreset(p.id)}
                      title="Delete saved preset"
                      className="p-1 rounded text-[#7f8796] hover:text-red-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleSave} className="flex gap-1.5 pt-1">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Save current setup…"
              className="studio-input flex-1 text-[11px] py-1"
            />
            <button
              type="submit"
              disabled={!presetName.trim()}
              title="Save sheet preset"
              className="px-2 py-1 rounded bg-[#e85d2a] hover:bg-[#f26c3b] disabled:opacity-40 text-white flex items-center justify-center"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Roll / Dimensions */}
        <div className="border-t border-[#292c34] pt-3.5 space-y-2.5">
          <div className="text-[10px] font-medium uppercase tracking-wide text-[#7f8796]">
            Roll / Dimensions
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">Width (≤ {MAX_WIDTH_MM} mm)</span>
              <input
                type="number"
                min={10}
                max={MAX_WIDTH_MM}
                value={scene.label.w}
                onChange={(e) =>
                  onUpdateScene(
                    { label: { ...scene.label, w: Math.max(10, Math.min(MAX_WIDTH_MM, Number(e.target.value) || 50)) } },
                    'Resize width'
                  )
                }
                className="studio-input font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">Height (mm)</span>
              <input
                type="number"
                min={10}
                max={200}
                value={scene.label.h}
                onChange={(e) =>
                  onUpdateScene(
                    { label: { ...scene.label, h: Math.max(10, Math.min(200, Number(e.target.value) || 40)) } },
                    'Resize height'
                  )
                }
                className="studio-input font-mono tabular-nums"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={onTrimHeight}
            className="w-full py-1.5 px-3 rounded-md bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2] flex items-center justify-center gap-1.5"
          >
            <Scissors className="w-3.5 h-3.5" />
            Fit height to ink
          </button>
        </div>

        {/* Print Quality */}
        <div className="border-t border-[#292c34] pt-3.5 space-y-2.5">
          <div className="text-[10px] font-medium uppercase tracking-wide text-[#7f8796]">
            Print Quality
          </div>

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
              onMouseUp={(e) => onUpdateScene({ density: Number((e.target as HTMLInputElement).value) }, 'Burn density')}
              className="w-full studio-slider"
            />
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
              onMouseUp={(e) => onUpdateScene({ speed: Number((e.target as HTMLInputElement).value) }, 'Feed speed')}
              className="w-full studio-slider"
            />
          </div>

          {densitySpeedWarn && (
            <p className="text-[10px] text-amber-400">Slow feed + high density may bleed on thermal stock.</p>
          )}
          {faintWarn && (
            <p className="text-[10px] text-amber-400">Fast feed + low density may print faint.</p>
          )}

          <label className="flex items-center justify-between text-[11px] text-[#d5d9e2] cursor-pointer">
            <span>Floyd-Steinberg dither</span>
            <input
              type="checkbox"
              checked={scene.dither === 'floyd'}
              onChange={(e) => onUpdateScene({ dither: e.target.checked ? 'floyd' : 'threshold' }, 'Toggle dither')}
              className="accent-[#e85d2a]"
            />
          </label>

          <label className="flex items-center justify-between text-[11px] text-[#d5d9e2] cursor-pointer">
            <span>Bleed margin guide</span>
            <input
              type="checkbox"
              checked={scene.bleed}
              onChange={(e) => onUpdateScene({ bleed: e.target.checked })}
              className="accent-[#e85d2a]"
            />
          </label>

          {/* N-Up Sheet Layout */}
          <div className="pt-2 border-t border-[#262932] space-y-2">
            <label className="flex items-center justify-between text-[11px] text-[#eceef2] cursor-pointer">
              <span>N-up sheet layout</span>
              <input
                type="checkbox"
                checked={scene.nup.enabled}
                onChange={(e) => onUpdateScene({ nup: { ...scene.nup, enabled: e.target.checked } }, 'Toggle N-up')}
                className="accent-[#e85d2a]"
              />
            </label>
            {scene.nup.enabled && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#98a0ae]">Cols</span>
                    <input type="number" min={1} max={4} value={scene.nup.cols} onChange={(e) => onUpdateScene({ nup: { ...scene.nup, cols: Math.max(1, Math.min(4, Number(e.target.value) || 1)) } })} className="studio-input font-mono tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#98a0ae]">Rows</span>
                    <input type="number" min={1} max={8} value={scene.nup.rows} onChange={(e) => onUpdateScene({ nup: { ...scene.nup, rows: Math.max(1, Math.min(8, Number(e.target.value) || 1)) } })} className="studio-input font-mono tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#98a0ae]">Tile W (mm)</span>
                    <input type="number" min={8} max={MAX_WIDTH_MM} value={scene.nup.tileW} onChange={(e) => onUpdateScene({ nup: { ...scene.nup, tileW: Math.max(8, Math.min(MAX_WIDTH_MM, Number(e.target.value) || 16)) } })} className="studio-input font-mono tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#98a0ae]">Tile H (mm)</span>
                    <input type="number" min={8} max={100} value={scene.nup.tileH} onChange={(e) => onUpdateScene({ nup: { ...scene.nup, tileH: Math.max(8, Math.min(100, Number(e.target.value) || 20)) } })} className="studio-input font-mono tabular-nums" />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-[#d5d9e2] cursor-pointer">
                    <input type="checkbox" checked={scene.nup.cutLines} onChange={(e) => onUpdateScene({ nup: { ...scene.nup, cutLines: e.target.checked } })} className="accent-[#e85d2a]" />
                    Cut lines
                  </label>
                  <label className="flex items-center gap-1.5 text-[10px] text-[#98a0ae]">
                    Gutter
                    <input type="number" step={0.5} min={0} max={8} value={scene.nup.gutterMm} onChange={(e) => onUpdateScene({ nup: { ...scene.nup, gutterMm: Math.max(0, Math.min(8, Number(e.target.value) || 0)) } })} className="studio-input w-14 py-0.5 font-mono tabular-nums" />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Server Assets */}
        <div className="border-t border-[#292c34] pt-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium uppercase tracking-wide text-[#7f8796] flex items-center gap-1.5">
              <Database className="w-3 h-3 text-[#e85d2a]" /> Server Assets
            </span>
            <span className="text-[10px] font-mono tabular-nums text-[#7f8796]">{serverAssets.length} stored</span>
          </div>
          <div className="flex justify-between text-[11px] text-[#98a0ae]">
            <span>Images / Fonts</span>
            <span className="font-mono text-[#eceef2]">{imageCount} / {fontCount}</span>
          </div>
          <label className="w-full py-1.5 px-2.5 rounded-md bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#eceef2] flex items-center justify-center gap-1.5 cursor-pointer">
            <Upload className="w-3 h-3" /> Upload font (.ttf/.otf/.woff2)
            <input
              type="file"
              accept=".ttf,.otf,.woff2"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onUploadFont(f);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={onRunAssetGc}
            className="w-full py-1.5 px-2.5 rounded-md bg-[#111214] hover:bg-[#1e2026] border border-[#292c34] text-[11px] text-[#98a0ae] hover:text-[#eceef2] flex items-center justify-between"
          >
            <span>Clean unused assets</span>
            <span className="font-mono text-[10px] text-[#e85d2a]">{unreferencedAssetCount}</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
