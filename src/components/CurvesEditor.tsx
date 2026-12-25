import React, { useMemo, useRef, useState } from 'react';
import { CURVE_PRESETS, buildCurveLut, sortAndClampCurve } from '../engine/curveMath';
import type { CurvePoint } from '../types/studio';

interface CurvesEditorProps {
  curve: CurvePoint[];
  histogram?: number[];
  onChange: (next: CurvePoint[]) => void;
  onCommit?: (next: CurvePoint[]) => void;
}

const SIZE = 224;

export const CurvesEditor: React.FC<CurvesEditorProps> = ({
  curve,
  histogram,
  onChange,
  onCommit,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

  const pts = useMemo(() => sortAndClampCurve(curve), [curve]);
  const lut = useMemo(() => buildCurveLut(pts), [pts]);

  const splinePath = useMemo(() => {
    const parts: string[] = [];
    for (let i = 0; i < 256; i += 2) {
      const x = (i / 255) * SIZE;
      const y = (1 - lut[i] / 255) * SIZE;
      parts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const lastY = (1 - lut[255] / 255) * SIZE;
    parts.push(`L${SIZE},${lastY.toFixed(1)}`);
    return parts.join(' ');
  }, [lut]);

  const histogramPath = useMemo(() => {
    if (!histogram || histogram.length !== 256) return null;
    // Slight log/percentile cap so one spike doesn't crush the rest
    const maxVal = Math.max(1, ...histogram);
    const parts = [`M0,${SIZE}`];
    for (let i = 0; i < 256; i += 2) {
      const v = Math.min(1, Math.pow(histogram[i] / maxVal, 0.55));
      const x = (i / 255) * SIZE;
      const y = SIZE - v * (SIZE * 0.72);
      parts.push(`L${x.toFixed(1)},${y.toFixed(1)}`);
    }
    parts.push(`L${SIZE},${SIZE} Z`);
    return parts.join(' ');
  }, [histogram]);

  const clientToNorm = (clientX: number, clientY: number): CurvePoint => {
    const rect = svgRef.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    return [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    // Add a new anchor at click location if not clicking an existing node
    const target = e.target as SVGElement;
    if (target.dataset.nodeIdx !== undefined) return;
    const [nx, ny] = clientToNorm(e.clientX, e.clientY);
    const next = sortAndClampCurve([...pts, [nx, ny]]);
    const addedIdx = next.findIndex((p) => Math.abs(p[0] - nx) < 0.01 && Math.abs(p[1] - ny) < 0.01);
    onChange(next);
    const idx = addedIdx >= 0 ? addedIdx : 0;
    setActiveIdx(idx);
    setDraggingIdx(idx);
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const handleNodePointerDown = (e: React.PointerEvent<SVGCircleElement>, idx: number) => {
    e.stopPropagation();
    if (e.button === 2) {
      // Right-click removes interior anchor
      if (pts.length > 2 && idx > 0 && idx < pts.length - 1) {
        const next = pts.filter((_, i) => i !== idx);
        onChange(next);
        onCommit?.(next);
        setActiveIdx(null);
      }
      return;
    }
    setActiveIdx(idx);
    setDraggingIdx(idx);
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx === null) return;
    const [nx, ny] = clientToNorm(e.clientX, e.clientY);
    const next = pts.map((p): CurvePoint => [p[0], p[1]]);
    // Keep x strictly ordered relative to neighbors so the curve never folds
    const minX = draggingIdx === 0 ? 0 : next[draggingIdx - 1][0] + 0.01;
    const maxX = draggingIdx === next.length - 1 ? 1 : next[draggingIdx + 1][0] - 0.01;
    next[draggingIdx] = [Math.max(minX, Math.min(maxX, nx)), ny];
    onChange(next);
  };

  const handlePointerUp = () => {
    if (draggingIdx !== null) {
      setDraggingIdx(null);
      onCommit?.(pts);
    }
  };

  const removeActiveAnchor = () => {
    if (activeIdx === null || pts.length <= 2 || activeIdx === 0 || activeIdx === pts.length - 1) {
      return;
    }
    const next = pts.filter((_, i) => i !== activeIdx);
    onChange(next);
    onCommit?.(next);
    setActiveIdx(null);
  };

  const activePt = activeIdx !== null ? pts[activeIdx] : null;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[11px] text-[#98a0ae]">
        <span>Tone Curve</span>
        <span className="font-mono tabular-nums text-[#eceef2]">
          {activePt
            ? `In ${Math.round(activePt[0] * 255)} · Out ${Math.round(activePt[1] * 255)}`
            : `${pts.length} nodes`}
        </span>
      </div>

      <div className="relative rounded-md overflow-hidden border border-[#323642] select-none touch-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="block w-full h-auto cursor-crosshair"
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          <defs>
            <linearGradient id="ficheroToneRamp" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0e0f12" />
              <stop offset="50%" stopColor="#6c717d" />
              <stop offset="100%" stopColor="#f3f4f6" />
            </linearGradient>
          </defs>

          {/* Left-to-right black -> grey -> white ramp */}
          <rect x={0} y={0} width={SIZE} height={SIZE} fill="url(#ficheroToneRamp)" />

          {/* Input tone histogram behind the curve */}
          {histogramPath && (
            <path d={histogramPath} fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.35)" strokeWidth="0.75" />
          )}

          {/* Subtle quarter grid */}
          {[0.25, 0.5, 0.75].map((t) => (
            <g key={t} opacity="0.28">
              <line x1={t * SIZE} y1={0} x2={t * SIZE} y2={SIZE} stroke="#e85d2a" strokeWidth="0.6" strokeDasharray="2 3" />
              <line x1={0} y1={t * SIZE} x2={SIZE} y2={t * SIZE} stroke="#9ca3af" strokeWidth="0.6" strokeDasharray="2 3" />
            </g>
          ))}

          {/* Identity diagonal reference */}
          <line x1={0} y1={SIZE} x2={SIZE} y2={0} stroke="rgba(255,255,255,0.45)" strokeWidth="1" strokeDasharray="4 4" />

          {/* Monotone cubic spline */}
          <path d={splinePath} fill="none" stroke="#111214" strokeWidth="4" strokeLinecap="round" opacity="0.7" />
          <path d={splinePath} fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />

          {/* Draggable anchor nodes with expanded touch hitbox */}
          {pts.map(([x, y], idx) => {
            const cx = x * SIZE;
            const cy = (1 - y) * SIZE;
            const isSelected = activeIdx === idx;
            return (
              <g key={`${idx}-${pts.length}`}>
                <circle
                  data-node-idx={idx}
                  cx={cx}
                  cy={cy}
                  r={14}
                  fill="transparent"
                  className="cursor-grab active:cursor-grabbing touch-none"
                  onPointerDown={(e) => handleNodePointerDown(e, idx)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (pts.length > 2 && idx > 0 && idx < pts.length - 1) {
                      const next = pts.filter((_, i) => i !== idx);
                      onChange(next);
                      onCommit?.(next);
                      setActiveIdx(null);
                    }
                  }}
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 7 : 5.5}
                  fill={isSelected ? '#e85d2a' : '#111214'}
                  stroke="#ffffff"
                  strokeWidth="2"
                  className="pointer-events-none"
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Bottom axis cues */}
      <div className="flex items-center justify-between text-[10px] font-mono text-[#98a0ae]">
        <span>Black 0</span>
        <span>Mid 128</span>
        <span>White 255</span>
      </div>

      {/* Preset curves */}
      <div className="grid grid-cols-3 gap-1">
        {CURVE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              const next = preset.points.map(([x, y]): CurvePoint => [x, y]);
              onChange(next);
              onCommit?.(next);
              setActiveIdx(null);
            }}
            className="px-2 py-1 text-[11px] rounded bg-[#1e2026] hover:bg-[#2a2d36] text-[#d5d9e2] border border-[#292c34] transition-colors whitespace-nowrap truncate"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between text-[11px] text-[#98a0ae]">
        <span>Click to add · Double-click to remove</span>
        {activeIdx !== null && activeIdx > 0 && activeIdx < pts.length - 1 && (
          <button
            type="button"
            onClick={removeActiveAnchor}
            className="text-[#e85d2a] hover:text-[#f26c3b] font-medium whitespace-nowrap"
          >
            Remove node
          </button>
        )}
      </div>
    </div>
  );
};
