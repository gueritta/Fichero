import React, { useRef, useState } from 'react';
import { AlertTriangle, Lock, Unlock, Upload } from 'lucide-react';
import type { SvgColorMode, SvgElement } from '../types/studio';
import { renderSvgElementToCanvas } from '../engine/thermalEngine';
import { DOTS_PER_MM } from '../types/studio';
import { sanitizeSvgMarkup } from '../utils/svgSanitizer';

interface SvgElementInspectorProps {
  el: SvgElement;
  labelDither: 'threshold' | 'floyd';
  density: number;
  onChange: (patch: Partial<SvgElement>, commit?: boolean, label?: string) => void;
  onToast: (msg: string) => void;
}

const MAX_SVG_BYTES = 1024 * 1024; // 1 MB

export const SvgElementInspector: React.FC<SvgElementInspectorProps> = ({
  el,
  labelDither,
  density,
  onChange,
  onToast,
}) => {
  const [rawDraft, setRawDraft] = useState<string>(el.markup);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const applyMarkup = (raw: string, originalName?: string) => {
    setError(null);
    const res = sanitizeSvgMarkup(raw);
    if (res.error) {
      setError(res.error);
      return;
    }
    setWarnings(res.warnings);
    setRawDraft(res.markup);
    onChange(
      {
        markup: res.markup,
        viewBox: res.viewBox,
        originalName: originalName ?? el.originalName,
        rasterizeLock: false,
        rasterDataUrl: undefined,
      },
      true,
      originalName ? 'Import SVG file' : 'Update SVG markup'
    );
    if (res.strippedCount > 0) {
      onToast(`Sanitized SVG (${res.strippedCount} unsafe item${res.strippedCount === 1 ? '' : 's'} removed)`);
    } else if (originalName) {
      onToast(`Imported ${originalName}`);
    }
  };

  const handleFile = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.svg')) {
      setError('Only .svg files are supported.');
      return;
    }
    if (file.size === 0) {
      setError('SVG file is empty.');
      return;
    }
    if (file.size > MAX_SVG_BYTES) {
      setError('SVG exceeds 1 MB limit.');
      return;
    }
    try {
      const text = await file.text();
      applyMarkup(text, file.name);
    } catch {
      setError('Could not read SVG file.');
    }
  };

  const toggleRasterizeLock = async () => {
    if (el.rasterizeLock) {
      onChange({ rasterizeLock: false, rasterDataUrl: undefined }, true, 'Unlock SVG vector');
      onToast('Unlocked vector SVG editing');
      return;
    }
    try {
      const c = await renderSvgElementToCanvas(
        el,
        Math.round(el.w * DOTS_PER_MM),
        Math.round((el.h || 20) * DOTS_PER_MM),
        labelDither,
        density
      );
      const dataUrl = c.toDataURL('image/png');
      onChange({ rasterizeLock: true, rasterDataUrl: dataUrl }, true, 'Rasterize SVG lock');
      onToast('Flattened SVG to crisp 1-bit raster lock');
    } catch {
      onToast('Could not rasterize SVG');
    }
  };

  const vb = el.viewBox || { x: 0, y: 0, w: 100, h: 100 };
  const thinStrokeWarn = el.strokeWidthMm !== undefined && el.strokeWidthMm > 0 && el.strokeWidthMm < 0.2;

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
        if (f) handleFile(f);
      }}
    >
      {/* Import / Markup */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#eceef2]">Vector SVG Source</span>
          <input
            ref={fileRef}
            type="file"
            accept=".svg,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="px-2 py-0.5 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[10px] text-[#d5d9e2] flex items-center gap-1"
          >
            <Upload className="w-3 h-3 text-[#e85d2a]" />
            Import .svg
          </button>
        </div>

        {el.originalName && (
          <div className="text-[10px] font-mono text-[#7f8796] truncate">File: {el.originalName}</div>
        )}

        <textarea
          rows={4}
          value={rawDraft}
          disabled={Boolean(el.rasterizeLock)}
          onChange={(e) => setRawDraft(e.target.value)}
          onBlur={() => {
            if (rawDraft !== el.markup) applyMarkup(rawDraft);
          }}
          placeholder="Paste raw <svg> markup or drop a .svg file…"
          spellCheck={false}
          className="studio-input font-mono text-[10px] leading-relaxed resize-y disabled:opacity-50"
        />
        <button
          type="button"
          disabled={Boolean(el.rasterizeLock)}
          onClick={() => applyMarkup(rawDraft)}
          className="w-full py-1 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[11px] text-[#d5d9e2] disabled:opacity-40"
        >
          Sanitize & Apply SVG
        </button>

        {error && <div className="text-[10px] text-red-400">{error}</div>}
        {warnings.length > 0 && (
          <div className="p-2 rounded bg-[#2a2216] border border-amber-500/40 text-[10px] text-amber-200 space-y-0.5">
            {warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        )}
      </div>

      {/* ViewBox / Aspect */}
      <div className="pt-2.5 border-t border-[#292c34] space-y-2">
        <label className="flex items-center justify-between text-[11px] text-[#d5d9e2] cursor-pointer">
          <span>Preserve aspect ratio</span>
          <input
            type="checkbox"
            checked={el.preserveAspectRatio !== false}
            onChange={(e) => onChange({ preserveAspectRatio: e.target.checked }, true, 'SVG aspect ratio')}
            className="accent-[#e85d2a]"
          />
        </label>

        <div className="text-[10px] text-[#98a0ae]">viewBox crop bounds</div>
        <div className="grid grid-cols-2 gap-2">
          {(['x', 'y', 'w', 'h'] as const).map((k) => (
            <label key={k} className="space-y-0.5">
              <span className="text-[9px] font-mono uppercase text-[#7f8796]">{k}</span>
              <input
                type="number"
                step={1}
                min={k === 'w' || k === 'h' ? 1 : undefined}
                value={vb[k]}
                disabled={Boolean(el.rasterizeLock)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onChange(
                    {
                      viewBox: {
                        ...vb,
                        [k]: k === 'w' || k === 'h' ? Math.max(1, val || 1) : (Number.isFinite(val) ? val : 0),
                      },
                    },
                    false
                  );
                }}
                onBlur={() => onChange({ viewBox: el.viewBox }, true, 'Edit SVG viewBox')}
                className="studio-input font-mono tabular-nums text-[11px]"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Stroke & Thermal 1-bit Mapping */}
      <div className="pt-2.5 border-t border-[#292c34] space-y-2.5">
        <label className="block space-y-1">
          <div className="flex justify-between text-[10px]">
            <span className="text-[#98a0ae]">Uniform stroke width (mm)</span>
            <span className="font-mono text-[#eceef2]">{el.strokeWidthMm ? `${el.strokeWidthMm} mm` : 'original'}</span>
          </div>
          <input
            type="number"
            min={0}
            max={4}
            step={0.05}
            value={el.strokeWidthMm ?? 0}
            disabled={Boolean(el.rasterizeLock)}
            onChange={(e) => onChange({ strokeWidthMm: Math.max(0, Number(e.target.value) || 0) }, false)}
            onBlur={() => onChange({ strokeWidthMm: el.strokeWidthMm }, true, 'SVG stroke width')}
            className="studio-input font-mono tabular-nums"
          />
        </label>

        {thinStrokeWarn && (
          <div className="p-2 rounded bg-[#2a2216] border border-amber-500/40 text-[10px] text-amber-300 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>Stroke below 0.20 mm may break up on the thermal print head.</span>
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-[10px] text-[#98a0ae]">Fill / stroke handling</span>
          <select
            value={el.colorMode}
            disabled={Boolean(el.rasterizeLock)}
            onChange={(e) => onChange({ colorMode: e.target.value as SvgColorMode }, true, 'SVG color mode')}
            className="studio-input text-[11px]"
          >
            <option value="auto">Auto (preserve original)</option>
            <option value="fill-only">Fill only</option>
            <option value="stroke-only">Stroke only</option>
            <option value="outline">Outline (crisp edge)</option>
          </select>
        </label>

        <div className="space-y-1">
          <div className="flex justify-between text-[10px]">
            <span className="text-[#98a0ae]">1-bit threshold cutoff</span>
            <span className="font-mono tabular-nums text-[#eceef2]">{el.threshold}</span>
          </div>
          <input
            type="range"
            min={16}
            max={240}
            value={el.threshold}
            disabled={Boolean(el.rasterizeLock)}
            onChange={(e) => onChange({ threshold: Number(e.target.value) }, false)}
            onMouseUp={(e) => onChange({ threshold: Number((e.target as HTMLInputElement).value) }, true, 'SVG threshold')}
            onTouchEnd={(e) => onChange({ threshold: Number((e.target as HTMLInputElement).value) }, true, 'SVG threshold')}
            className="w-full studio-slider"
          />
        </div>

        <label className="block space-y-1">
          <span className="text-[10px] text-[#98a0ae]">Per-element dither</span>
          <select
            value={el.dither || 'inherit'}
            disabled={Boolean(el.rasterizeLock)}
            onChange={(e) => onChange({ dither: e.target.value as 'inherit' | 'threshold' | 'floyd' }, true, 'SVG dither')}
            className="studio-input text-[11px]"
          >
            <option value="inherit">Use label default ({labelDither})</option>
            <option value="threshold">Threshold (razor-sharp vector)</option>
            <option value="floyd">Floyd-Steinberg (gradients)</option>
          </select>
        </label>

        <button
          type="button"
          onClick={toggleRasterizeLock}
          className={`w-full py-2 px-3 rounded-md text-[11px] font-medium flex items-center justify-center gap-1.5 border transition-colors ${
            el.rasterizeLock
              ? 'bg-[#e85d2a]/20 border-[#e85d2a] text-[#f5b49b]'
              : 'bg-[#1e2026] hover:bg-[#2a2d36] border-[#2f333d] text-[#eceef2]'
          }`}
        >
          {el.rasterizeLock ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          {el.rasterizeLock ? 'Rasterized lock active (unlock)' : 'Rasterize-to-image lock'}
        </button>
      </div>
    </div>
  );
};
