import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import { X, Download, Printer, AlertTriangle, Package, Binary, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ImageElement, LabelScene, PrinterStatus, RenderedTile } from '../types/studio';
import {
  canvasToBlob,
  computeDivideLayout,
  encodeGsV0,
  makeThumbnailDataUrl,
  renderDivideTiles,
  renderScene,
  resolveCounterText,
} from '../engine/thermalEngine';
import { downloadBlob } from '../utils/storage';
import { printerClient } from '../utils/printerClient';
import {
  buildDensityPacketHex,
  buildGsV0HeaderHex,
  buildSpeedPacketHex,
  estimateInkCoveragePct,
  formatHex,
  type PacketTelemetry,
  type StudioLogLevel,
  type StudioLogSource,
} from '../utils/studioLog';

interface PrintReviewModalProps {
  open: boolean;
  scene: LabelScene;
  printer: PrinterStatus;
  initialMode?: 'label' | 'divide';
  onClose: () => void;
  onUpdateQuality: (patch: { density?: number; speed?: number }) => void;
  onLogJob: (job: {
    copies: number;
    mode: 'single' | 'nup' | 'divide' | 'batch';
    status: 'queued' | 'sent' | 'exported' | 'failed';
    widthDots: number;
    heightDots: number;
    note?: string;
    thumbUrl?: string;
  }) => void;
  onLog?: (level: StudioLogLevel, source: StudioLogSource, message: string, detail?: string) => void;
  onTelemetry?: (t: PacketTelemetry) => void;
  onToast: (msg: string) => void;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export const PrintReviewModal: React.FC<PrintReviewModalProps> = ({
  open,
  scene,
  printer,
  initialMode = 'label',
  onClose,
  onUpdateQuality,
  onLogJob,
  onLog,
  onTelemetry,
  onToast,
}) => {
  const [copies, setCopies] = useState(1);
  const [previewCopyIdx, setPreviewCopyIdx] = useState(0);
  const [mode, setMode] = useState<'label' | 'divide'>(initialMode);
  const [busy, setBusy] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [nativeCanvas, setNativeCanvas] = useState<HTMLCanvasElement | null>(null);
  const [divideTiles, setDivideTiles] = useState<RenderedTile[]>([]);
  const [dims, setDims] = useState({ w: 0, h: 0, gsBytes: 0, wBytes: 0 });

  const divideImage = useMemo(
    () => scene.elements.find((e): e is ImageElement => e.type === 'image' && Boolean(e.image.divide?.enabled)) || null,
    [scene.elements]
  );
  const counterEl = useMemo(
    () => scene.elements.find((e) => e.type === 'counter') || null,
    [scene.elements]
  );

  useEffect(() => {
    if (open) {
      setMode(initialMode === 'divide' && divideImage ? 'divide' : 'label');
      setPreviewCopyIdx(0);
    }
  }, [open, initialMode, divideImage]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBusy(true);

    const run = async () => {
      const t0 = performance.now();
      try {
        if (mode === 'divide' && divideImage) {
          const { tiles, contactSheet } = await renderDivideTiles(divideImage, scene.dither, scene.density);
          if (cancelled) return;
          setDivideTiles(tiles);
          setNativeCanvas(contactSheet);
          setPreviewDataUrl(contactSheet.toDataURL('image/png'));
          const totalBytes = tiles.reduce((sum, t) => sum + encodeGsV0(t.canvas).bytes.length, 0);
          const wDots = tiles[0]?.widthDots || 0;
          const hDots = tiles[0]?.heightDots || 0;
          const wBytes = Math.ceil(wDots / 8);
          setDims({ w: wDots, h: hDots, gsBytes: totalBytes, wBytes });
          onTelemetry?.({
            ts: Date.now(),
            label: `${tiles.length} divide tiles`,
            widthDots: wDots,
            heightDots: hDots,
            wBytes,
            totalBytes,
            durationMs: Math.round(performance.now() - t0),
            density: scene.density,
            speed: scene.speed,
            commands: [
              { name: 'Density (10 FF 10 00 d)', hex: buildDensityPacketHex(scene.density) },
              { name: 'Speed (10 FF 40 00 s)', hex: buildSpeedPacketHex(scene.speed) },
              { name: 'GS v 0 tile header', hex: buildGsV0HeaderHex(wBytes, hDots) },
            ],
            rasterHexHead: tiles[0] ? formatHex(encodeGsV0(tiles[0].canvas).bytes, 48) : '',
          });
        } else {
          const res = await renderScene(scene, {
            scaleFactor: 1.0,
            copyIndex: Math.min(previewCopyIdx, Math.max(0, copies - 1)),
            serialNumber: printer.serial,
          });
          if (cancelled) return;
          setDivideTiles([]);
          setNativeCanvas(res.canvas);
          setPreviewDataUrl(res.canvas.toDataURL('image/png'));
          const gs = encodeGsV0(res.canvas);
          const durationMs = Math.round(performance.now() - t0);
          setDims({
            w: res.canvas.width,
            h: res.canvas.height,
            gsBytes: gs.bytes.length,
            wBytes: gs.widthBytes,
          });
          onTelemetry?.({
            ts: Date.now(),
            label: `${scene.label.w}×${scene.label.h} mm native`,
            widthDots: res.canvas.width,
            heightDots: res.canvas.height,
            wBytes: gs.widthBytes,
            totalBytes: gs.bytes.length,
            durationMs,
            inkCoveragePct: estimateInkCoveragePct(res.canvas),
            density: scene.density,
            speed: scene.speed,
            commands: [
              { name: 'Density (10 FF 10 00 d)', hex: buildDensityPacketHex(scene.density) },
              { name: 'Speed (10 FF 40 00 s)', hex: buildSpeedPacketHex(scene.speed) },
              { name: 'GS v 0 raster header', hex: buildGsV0HeaderHex(gs.widthBytes, gs.heightDots) },
            ],
            rasterHexHead: formatHex(gs.bytes, 48),
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        onLog?.('error', 'print', 'Print preview render failed', msg);
        onToast(`Preview render failed: ${msg}`);
      } finally {
        if (!cancelled) setBusy(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [open, mode, scene, previewCopyIdx, copies, divideImage, printer.serial, onToast, onLog, onTelemetry]);

  if (!open) return null;

  const isLowBattery = printer.connected && printer.batteryPct !== null && printer.batteryPct <= printer.lowBatteryThreshold;
  const densitySpeedWarn = scene.density >= 8 && scene.speed <= 2;
  const faintWarn = scene.density <= 3 && scene.speed >= 4;
  const divideInfo = divideImage?.image.divide ? computeDivideLayout(divideImage, divideImage.image.divide) : null;

  const handleDownloadPng = async () => {
    if (!nativeCanvas) return;
    if (mode === 'divide' && divideTiles.length > 0) {
      const zip = new JSZip();
      for (const tile of divideTiles) {
        const blob = await canvasToBlob(tile.canvas);
        zip.file(`tile_R${tile.row + 1}_C${tile.col + 1}.png`, blob);
      }
      zip.file('contact_sheet.png', await canvasToBlob(nativeCanvas));
      const out = await zip.generateAsync({ type: 'blob' });
      downloadBlob(out, `fichero_divide_${divideTiles.length}tiles.zip`);
      onLogJob({
        copies: 1,
        mode: 'divide',
        status: 'exported',
        widthDots: dims.w,
        heightDots: dims.h,
        note: `${divideTiles.length} tiles ZIP exported`,
        thumbUrl: makeThumbnailDataUrl(nativeCanvas),
      });
      onToast(`Exported ${divideTiles.length}-tile ZIP archive`);
      return;
    }

    if (counterEl && copies > 1) {
      const zip = new JSZip();
      for (let i = 0; i < copies; i++) {
        const res = await renderScene(scene, {
          scaleFactor: 1.0,
          copyIndex: i,
          serialNumber: printer.serial,
        });
        zip.file(`label_${String(i + 1).padStart(3, '0')}.png`, await canvasToBlob(res.canvas));
      }
      const out = await zip.generateAsync({ type: 'blob' });
      downloadBlob(out, `fichero_batch_${copies}copies.zip`);
      onLogJob({
        copies,
        mode: 'batch',
        status: 'exported',
        widthDots: dims.w,
        heightDots: dims.h,
        note: `${copies} stamped PNGs exported`,
        thumbUrl: makeThumbnailDataUrl(nativeCanvas),
      });
      onToast(`Exported ${copies} stamped labels as ZIP`);
      return;
    }

    const blob = await canvasToBlob(nativeCanvas);
    downloadBlob(blob, `fichero_${scene.label.w}x${scene.label.h}mm_${dims.w}x${dims.h}.png`);
    onLogJob({
      copies,
      mode: scene.nup.enabled ? 'nup' : 'single',
      status: 'exported',
      widthDots: dims.w,
      heightDots: dims.h,
      note: '1-bit PNG exported',
      thumbUrl: makeThumbnailDataUrl(nativeCanvas),
    });
    onToast('Exported native 1-bit PNG');
  };

  const handleDownloadGsV0 = async () => {
    if (!nativeCanvas) return;
    if (mode === 'divide' && divideTiles.length > 0) {
      const zip = new JSZip();
      divideTiles.forEach((tile) => {
        const gs = encodeGsV0(tile.canvas);
        zip.file(`tile_R${tile.row + 1}_C${tile.col + 1}.bin`, gs.bytes);
      });
      const out = await zip.generateAsync({ type: 'blob' });
      downloadBlob(out, `fichero_gsv0_${divideTiles.length}tiles.zip`);
      onToast('Exported GS v 0 raster tiles');
      return;
    }
    const gs = encodeGsV0(nativeCanvas);
    downloadBlob(
      new Blob([new Uint8Array(gs.bytes)], { type: 'application/octet-stream' }),
      `fichero_${dims.w}x${dims.h}_d${scene.density}.bin`
    );
    onLogJob({
      copies,
      mode: scene.nup.enabled ? 'nup' : 'single',
      status: 'exported',
      widthDots: dims.w,
      heightDots: dims.h,
      note: `GS v 0 binary (${Math.round(gs.bytes.length / 1024)} KB)`,
      thumbUrl: makeThumbnailDataUrl(nativeCanvas),
    });
    onToast(`Exported raw GS v 0 raster (${(gs.bytes.length / 1024).toFixed(1)} KB)`);
  };

  // Our bridge's /print-pages takes the RAW 1-bit raster (wBytes*height,
  // MSB-first, 1=black) and builds the GS v 0 header itself. encodeGsV0()
  // returns header+payload, so strip the 8-byte header before base64.
  const rasterPage = (canvas: HTMLCanvasElement): [string, number, number] => {
    const gs = encodeGsV0(canvas);
    if (gs.widthBytes !== Math.ceil(canvas.width / 8) || gs.heightDots !== canvas.height) {
      throw new Error('Raster geometry mismatch');
    }
    return [bytesToBase64(gs.bytes.slice(8)), gs.widthBytes, gs.heightDots];
  };

  // The Studio slider is 0..10 (render threshold); the printer's burn register
  // accepts 0..5 only (probe, 2026-12-25: 6..8 -> ER). Map one onto the other.
  const hardwareDensity = (d: number): number =>
    Math.max(0, Math.min(5, Math.round((d * 5) / 10)));

  const handleSendToBridge = async () => {
    const thumbUrl = nativeCanvas ? makeThumbnailDataUrl(nativeCanvas) : undefined;
    const transportKind = printerClient.getTransportKind();
    const webbleConnected = printerClient.isWebBleConnected();
    const ready = transportKind === 'webble' ? webbleConnected : Boolean(printer.bridgeUrl.trim()) && printer.connected;
    if (!ready) {
      onLogJob({
        copies,
        mode: mode === 'divide' ? 'divide' : scene.nup.enabled ? 'nup' : copies > 1 && counterEl ? 'batch' : 'single',
        status: 'queued',
        widthDots: dims.w,
        heightDots: dims.h,
        note: 'Staged in local queue (printer offline)',
        thumbUrl,
      });
      onToast(
        transportKind === 'webble'
          ? 'Not connected — tap Connect (Printer) then try again, or download 1-bit PNG / GS v 0'
          : 'Added to print queue — configure a bridge URL or download 1-bit PNG / GS v 0'
      );
      onClose();
      return;
    }

    try {
      setBusy(true);
      let pages: Array<[string, number, number]>;
      if (mode === 'divide' && divideTiles.length > 0) {
        pages = divideTiles.map((t) => rasterPage(t.canvas));
      } else if (counterEl && copies > 1) {
        // The bridge has no counter concept: stamp each copy client-side.
        pages = [];
        for (let i = 0; i < copies; i++) {
          const res = await renderScene(scene, {
            scaleFactor: 1.0,
            copyIndex: i,
            serialNumber: printer.serial,
          });
          pages.push(rasterPage(res.canvas));
        }
      } else {
        const res = await renderScene(scene, {
          scaleFactor: 1.0,
          copyIndex: previewCopyIdx,
          serialNumber: printer.serial,
        });
        const page = rasterPage(res.canvas);
        pages = Array.from({ length: copies }, () => page);
      }

      const endpoint = "printerClient.sendPages";
      const payload = { pages, copies: 1 };
      const totalBytes = pages.reduce((sum, p) => sum + p[1] * p[2], 0);

      onLog?.(
        'packet',
        'print',
        `print → ${printerClient.getTransportKind()} (${pages.length} page(s))`,
        `D${scene.density} S${scene.speed} · ${buildDensityPacketHex(scene.density)} · ${pages.length} page(s) · ${dims.wBytes}B×${dims.h} (${totalBytes.toLocaleString()} B)`
      );
      const res = await printerClient.sendPages(pages, 1, hardwareDensity(scene.density));
      if (!res.ok) throw new Error(res.error || 'print job failed');
      onLog?.('info', 'print', 'Print job accepted', `${pages.length} page(s)`);
      onLogJob({
        copies,
        mode: mode === 'divide' ? 'divide' : scene.nup.enabled ? 'nup' : 'single',
        status: 'sent',
        widthDots: dims.w,
        heightDots: dims.h,
        note: `Sent via ${transportKind} (density ${scene.density})`,
        thumbUrl,
      });
      onToast(`Sent ${mode === 'divide' ? `${divideTiles.length} tiles` : `${copies} label(s)`} to printer`);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onLog?.('error', 'print', 'Print send failed', msg);
      onLogJob({
        copies,
        mode: mode === 'divide' ? 'divide' : 'single',
        status: 'failed',
        widthDots: dims.w,
        heightDots: dims.h,
        note: msg,
        thumbUrl,
      });
      onToast(`Print send failed: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/75 md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-t-2xl md:rounded-xl bg-[#17181c] border border-[#2f333d] shadow-2xl overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#292c34]">
          <div>
            <h2 className="text-[15px] font-semibold text-[#eceef2]">
              {mode === 'divide' ? 'Tile-Print Contact Sheet & Review' : 'Print Review'}
            </h2>
            <p className="text-[12px] text-[#98a0ae] font-mono tabular-nums">
              {mode === 'divide' && divideInfo
                ? `${divideInfo.cols}×${divideInfo.rows} tiles · ${dims.w}×${dims.h} dots per tile · ${Math.round(divideInfo.totalWmm)}×${Math.round(divideInfo.totalHmm)} mm stitched`
                : `${dims.w} × ${dims.h} dots · ${dims.wBytes} bytes/row · ${(dims.gsBytes / 1024).toFixed(1)} KB GS v 0`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {divideImage && (
              <div className="flex items-center p-0.5 rounded-md bg-[#111214] border border-[#292c34]">
                <button
                  type="button"
                  onClick={() => setMode('label')}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors ${mode === 'label' ? 'bg-[#262932] text-white' : 'text-[#98a0ae] hover:text-white'}`}
                >
                  Single Label
                </button>
                <button
                  type="button"
                  onClick={() => setMode('divide')}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors ${mode === 'divide' ? 'bg-[#e85d2a] text-white' : 'text-[#98a0ae] hover:text-white'}`}
                >
                  Divide Sheet ({divideInfo?.cols}×{divideInfo?.rows})
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#98a0ae] hover:text-white hover:bg-[#262932]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden grid grid-cols-1 md:grid-cols-[1fr_280px]">
          {/* Native 1-bit preview well */}
          <div className="md:overflow-auto bg-[#111214] p-4 md:p-6 flex flex-col items-center justify-center gap-3 min-h-[210px] md:min-h-[300px]">
            {busy && !previewDataUrl ? (
              <span className="text-[12px] text-[#98a0ae]">Rendering native 1-bit raster…</span>
            ) : previewDataUrl ? (
              <img
                src={previewDataUrl}
                alt="Native 1-bit burn preview"
                className="max-w-full max-h-[38dvh] md:max-h-[58vh] bg-white shadow-2xl border border-[#2b2e37] ink-crisp"
              />
            ) : null}

            {/* Stamped copy scrubber when counter exists */}
            {mode === 'label' && counterEl && copies > 1 && (
              <div className="flex items-center gap-3 text-[12px] text-[#d5d9e2]">
                <button
                  type="button"
                  disabled={previewCopyIdx === 0}
                  onClick={() => setPreviewCopyIdx((i) => Math.max(0, i - 1))}
                  className="p-1 rounded bg-[#1e2026] hover:bg-[#2a2d36] disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono tabular-nums">
                  Copy {previewCopyIdx + 1} / {copies}: {resolveCounterText(counterEl, previewCopyIdx, printer.serial)}
                </span>
                <button
                  type="button"
                  disabled={previewCopyIdx >= copies - 1}
                  onClick={() => setPreviewCopyIdx((i) => Math.min(copies - 1, i + 1))}
                  className="p-1 rounded bg-[#1e2026] hover:bg-[#2a2d36] disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Right control column */}
          <div className="border-t md:border-t-0 md:border-l border-[#292c34] p-4 flex flex-col gap-4 overflow-y-auto">
            {/* Pre-print hardware status warning (FR-3) */}
            {!printer.connected ? (
              <div className="p-2.5 rounded-lg bg-[#231d19] border border-[#5a3926] text-[11px] text-[#f0c7a8] flex gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#e85d2a]" />
                <div>
                  <div className="font-medium text-[#ffd8be]">Printer bridge offline</div>
                  <div className="opacity-85 mt-0.5">
                    You can stage in the local queue, or download the exact 1-bit PNG or raw GS v 0 raster below.
                  </div>
                </div>
              </div>
            ) : isLowBattery ? (
              <div className="p-2.5 rounded-lg bg-[#2a1c1c] border border-[#6e3333] text-[11px] text-[#f5b7b7] flex gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                <div>
                  <div className="font-medium">Low battery ({printer.batteryPct}%)</div>
                  <div className="opacity-85 mt-0.5">Charge before printing multi-copy or tile runs to avoid mid-label drop.</div>
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-[#98a0ae] font-mono tabular-nums">
                Bridge connected · Battery {printer.batteryPct ?? '—'}% · SN {printer.serial || '—'}
              </div>
            )}

            {/* Copies */}
            {mode === 'label' && (
              <label className="space-y-1">
                <span className="text-[11px] text-[#98a0ae]">Copies</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={copies}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(200, Number(e.target.value) || 1));
                    setCopies(n);
                    if (previewCopyIdx >= n) setPreviewCopyIdx(n - 1);
                  }}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
            )}

            {/* Print density (FR-1) */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#98a0ae]">Burn density</span>
                <span className="font-mono tabular-nums text-[#eceef2]">{scene.density} / 10</span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={scene.density}
                onChange={(e) => onUpdateQuality({ density: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>

            {/* Print speed (FR-11) */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#98a0ae]">Feed speed</span>
                <span className="font-mono tabular-nums text-[#eceef2]">{scene.speed} / 5</span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                value={scene.speed}
                onChange={(e) => onUpdateQuality({ speed: Number(e.target.value) })}
                className="w-full studio-slider"
              />
              {densitySpeedWarn && (
                <p className="text-[11px] text-amber-400">Slow feed + high density may bleed on coated thermal stock.</p>
              )}
              {faintWarn && (
                <p className="text-[11px] text-amber-400">Fast feed + low density may print faint.</p>
              )}
            </div>

            <div className="mt-auto pt-3 border-t border-[#292c34] flex flex-col gap-2">
              <button
                type="button"
                disabled={busy || !nativeCanvas}
                onClick={handleSendToBridge}
                className="w-full min-h-[44px] py-2.5 px-3 rounded-lg bg-[#e85d2a] hover:bg-[#f26c3b] text-white text-[13px] md:text-[12px] font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                {printer.connected
                  ? mode === 'divide'
                    ? `Print ${divideTiles.length} Tiles`
                    : `Print ${copies} ${copies === 1 ? 'Label' : 'Labels'}`
                  : 'Stage in Local Queue'}
              </button>

              <button
                type="button"
                disabled={busy || !nativeCanvas}
                onClick={handleDownloadPng}
                className="w-full min-h-[44px] py-2.5 px-3 rounded-lg bg-[#1e2026] hover:bg-[#292d36] border border-[#323642] text-[#eceef2] text-[13px] md:text-[12px] font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                {mode === 'divide' || (counterEl && copies > 1) ? (
                  <>
                    <Package className="w-4 h-4" />
                    {mode === 'divide' ? `Download ${divideTiles.length} Tiles ZIP` : `Download ${copies} Labels ZIP`}
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Download 1-bit PNG
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={busy || !nativeCanvas}
                onClick={handleDownloadGsV0}
                className="w-full min-h-[44px] py-2.5 px-3 rounded-lg bg-[#1e2026] hover:bg-[#292d36] border border-[#323642] text-[#d5d9e2] text-[13px] md:text-[12px] font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <Binary className="w-4 h-4" />
                Download GS v 0 (.bin)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
