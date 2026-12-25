import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import {
  BarcodeElement,
  CounterElement,
  DitherMode,
  DOTS_PER_MM,
  ImageDivideConfig,
  ImageElement,
  LabelScene,
  MarkdownElement,
  MAX_WIDTH_DOTS,
  MAX_WIDTH_MM,
  RenderedTile,
  RenderResult,
  ShapeElement,
  SvgElement,
  TextElement,
  VerticalAlign,
} from '../types/studio';
import { buildCurveLut } from './curveMath';
import { renderMarkdownElementToCanvas } from './markdownCanvas';
import { applySvgRenderOverrides } from '../utils/svgSanitizer';

// Cache decoded HTMLImageElements so debounced previews stay instantaneous
const imgCache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  const existing = imgCache.get(src);
  if (existing) return existing;
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => {
      imgCache.delete(src);
      reject(err);
    };
    img.src = src;
  });
  imgCache.set(src, p);
  return p;
}

export function clearImageCacheFor(src: string): void {
  imgCache.delete(src);
}

export function resolveCounterText(
  el: CounterElement,
  copyIndex: number,
  serialNumber?: string | null
): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');

  const nVal = el.start + copyIndex * el.step;
  const nStr = String(Math.max(0, nVal)).padStart(Math.max(1, el.padWidth || 1), '0');
  const sn = serialNumber && serialNumber.trim() ? serialNumber.trim() : 'FC6181-LOCAL';

  const core = (el.template || '{n}')
    .replaceAll('{n}', nStr)
    .replaceAll('{serial}', sn)
    .replaceAll('{date}', `${yyyy}-${mm}-${dd}`)
    .replaceAll('{time}', `${hh}:${mi}:${ss}`);

  return `${el.prefix || ''}${core}${el.suffix || ''}`;
}

/**
 * FR-1 density render-match:
 * Density 1 = lightest burn (higher luminance required to turn black -> fewer dots)
 * Density 6 = neutral default (threshold 128)
 * Density 10 = heaviest burn (lower threshold -> darker/fatter blacks)
 */
function densityToThreshold(density: number, bias = 0): number {
  const d = Math.max(1, Math.min(10, density || 6));
  const base = 128 + (d - 6) * 14;
  return Math.max(16, Math.min(240, base + bias));
}

function densityToFloydGain(density: number, bias = 0): number {
  const d = Math.max(1, Math.min(10, density || 6));
  return (d - 6) * 11 + bias * 0.7;
}

function applySharpen(luma: Float32Array<ArrayBuffer>, w: number, h: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(luma.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        out[idx] = luma[idx];
        continue;
      }
      const val =
        5 * luma[idx] -
        luma[idx - 1] -
        luma[idx + 1] -
        luma[idx - w] -
        luma[idx + w];
      out[idx] = Math.max(0, Math.min(255, val));
    }
  }
  return out;
}

function ditherImageData(
  imgData: ImageData,
  mode: DitherMode,
  density: number,
  thresholdBias = 0,
  skipWhiteAlpha = false,
  explicitThreshold?: number
): void {
  const { data, width: w, height: h } = imgData;
  const n = w * h;
  const luma = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const a = data[p + 3] / 255;
    if (skipWhiteAlpha && a < 0.05) {
      luma[i] = 255;
    } else {
      const r = data[p] * a + 255 * (1 - a);
      const g = data[p + 1] * a + 255 * (1 - a);
      const b = data[p + 2] * a + 255 * (1 - a);
      luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }

  if (mode === 'threshold') {
    const th = explicitThreshold ?? densityToThreshold(density, thresholdBias);
    for (let i = 0; i < n; i++) {
      const v = luma[i] < th ? 0 : 255;
      const p = i * 4;
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
      data[p + 3] = 255;
    }
    return;
  }

  const gain = densityToFloydGain(density, thresholdBias);
  for (let i = 0; i < n; i++) {
    luma[i] = Math.max(0, Math.min(255, luma[i] - gain));
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const oldP = luma[i];
      const newP = oldP < 128 ? 0 : 255;
      luma[i] = newP;
      const err = oldP - newP;
      if (x + 1 < w) luma[i + 1] += (err * 7) / 16;
      if (y + 1 < h) {
        if (x > 0) luma[i + w - 1] += (err * 3) / 16;
        luma[i + w] += (err * 5) / 16;
        if (x + 1 < w) luma[i + w + 1] += (err * 1) / 16;
      }
      const p = i * 4;
      data[p] = newP;
      data[p + 1] = newP;
      data[p + 2] = newP;
      data[p + 3] = 255;
    }
  }
}

function buildInkLayerFromMono(monoCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = monoCanvas.width;
  out.height = monoCanvas.height;
  const ctx = out.getContext('2d')!;
  const srcCtx = monoCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, monoCanvas.width, monoCanvas.height);
  const dstData = ctx.createImageData(monoCanvas.width, monoCanvas.height);
  const s = srcData.data;
  const d = dstData.data;
  for (let i = 0; i < s.length; i += 4) {
    if (s[i] < 128) {
      d[i] = 17;
      d[i + 1] = 17;
      d[i + 2] = 17;
      d[i + 3] = 255;
    } else {
      d[i + 3] = 0;
    }
  }
  ctx.putImageData(dstData, 0, 0);
  return out;
}

function applyInvertToCanvas(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255 - d[i];
    d[i + 1] = 255 - d[i + 1];
    d[i + 2] = 255 - d[i + 2];
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Draw a non-destructive placeholder box on canvas when a server asset is missing.
 */
function drawMissingAssetPlaceholder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  effScale: number
) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = Math.max(1.5, effScale * 0.25);
  ctx.setLineDash([Math.max(4, effScale * 0.8), Math.max(3, effScale * 0.6)]);
  ctx.strokeRect(x + 1, y + 1, Math.max(2, w - 2), Math.max(2, h - 2));
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x + 2, y + 2);
  ctx.lineTo(x + w - 2, y + h - 2);
  ctx.moveTo(x + w - 2, y + 2);
  ctx.lineTo(x + 2, y + h - 2);
  ctx.lineWidth = Math.max(1, effScale * 0.12);
  ctx.stroke();

  const fontSize = Math.max(8, Math.min(18, Math.min(w, h) * 0.18));
  ctx.fillStyle = '#ffffff';
  const tw = Math.min(w - 6, label.length * fontSize * 0.62 + 8);
  ctx.fillRect(x + (w - tw) / 2, y + h / 2 - fontSize * 0.7, tw, fontSize * 1.4);
  ctx.fillStyle = '#000000';
  ctx.font = `700 ${fontSize}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2, Math.max(8, w - 8));
  ctx.restore();
}

export async function processImageElementToCanvas(
  el: ImageElement,
  targetW: number,
  targetH: number,
  labelDither: DitherMode,
  density: number
): Promise<{ canvas: HTMLCanvasElement; histogram: number[] }> {
  const sourceUrl = el.src || (el.asset?.path ? `/api/${el.asset.path}` : '');
  if (!sourceUrl) throw new Error('Missing image source');
  const img = await loadImage(sourceUrl);

  const natW = img.naturalWidth || el.naturalW || 1;
  const natH = img.naturalHeight || el.naturalH || 1;
  const cx = el.crop ? Math.max(0, Math.min(natW - 1, Math.round(el.crop.x))) : 0;
  const cy = el.crop ? Math.max(0, Math.min(natH - 1, Math.round(el.crop.y))) : 0;
  const cw = el.crop ? Math.max(1, Math.min(natW - cx, Math.round(el.crop.w))) : natW;
  const ch = el.crop ? Math.max(1, Math.min(natH - cy, Math.round(el.crop.h))) : natH;

  const work = document.createElement('canvas');
  work.width = cw;
  work.height = ch;
  const wCtx = work.getContext('2d')!;
  wCtx.fillStyle = '#ffffff';
  wCtx.fillRect(0, 0, cw, ch);
  wCtx.drawImage(img, cx, cy, cw, ch, 0, 0, cw, ch);

  if (el.mask) {
    try {
      const maskImg = await loadImage(el.mask);
      const mCanvas = document.createElement('canvas');
      mCanvas.width = cw;
      mCanvas.height = ch;
      const mCtx = mCanvas.getContext('2d')!;
      mCtx.drawImage(maskImg, cx, cy, cw, ch, 0, 0, cw, ch);
      const mData = mCtx.getImageData(0, 0, cw, ch).data;
      const wImg = wCtx.getImageData(0, 0, cw, ch);
      const wd = wImg.data;
      for (let i = 0; i < mData.length; i += 4) {
        if (mData[i + 3] > 20) {
          const strength = mData[i + 3] / 255;
          wd[i] = Math.round(wd[i] * (1 - strength) + 255 * strength);
          wd[i + 1] = Math.round(wd[i + 1] * (1 - strength) + 255 * strength);
          wd[i + 2] = Math.round(wd[i + 2] * (1 - strength) + 255 * strength);
        }
      }
      wCtx.putImageData(wImg, 0, 0);
    } catch {
      // ignore invalid mask
    }
  }

  const rawImgData = wCtx.getImageData(0, 0, cw, ch);
  const histogram = new Array<number>(256).fill(0);
  const rd = rawImgData.data;
  for (let i = 0; i < rd.length; i += 4) {
    const l = Math.round(Math.max(0, Math.min(255, 0.299 * rd[i] + 0.587 * rd[i + 1] + 0.114 * rd[i + 2])));
    histogram[l]++;
  }

  const normAngle = (((el.angle || 0) % 360) + 360) % 360;
  let rotCanvas = work;
  if (normAngle !== 0) {
    const rad = (normAngle * Math.PI) / 180;
    const isRight = Math.abs(normAngle - 90) < 0.01 || Math.abs(normAngle - 270) < 0.01;
    const isHalf = Math.abs(normAngle - 180) < 0.01;
    let rw = cw;
    let rh = ch;
    if (isRight) {
      rw = ch;
      rh = cw;
    } else if (!isHalf) {
      rw = Math.ceil(Math.abs(cw * Math.cos(rad)) + Math.abs(ch * Math.sin(rad)));
      rh = Math.ceil(Math.abs(cw * Math.sin(rad)) + Math.abs(ch * Math.cos(rad)));
    }
    rotCanvas = document.createElement('canvas');
    rotCanvas.width = rw;
    rotCanvas.height = rh;
    const rCtx = rotCanvas.getContext('2d')!;
    rCtx.fillStyle = '#ffffff';
    rCtx.fillRect(0, 0, rw, rh);
    rCtx.imageSmoothingEnabled = false;
    rCtx.translate(rw / 2, rh / 2);
    rCtx.rotate(rad);
    rCtx.drawImage(work, -cw / 2, -ch / 2);
  }

  const tw = Math.max(1, Math.round(targetW));
  const th = Math.max(1, Math.round(targetH));
  const fitted = document.createElement('canvas');
  fitted.width = tw;
  fitted.height = th;
  const fCtx = fitted.getContext('2d')!;
  fCtx.fillStyle = '#ffffff';
  fCtx.fillRect(0, 0, tw, th);
  fCtx.imageSmoothingEnabled = true;
  fCtx.imageSmoothingQuality = 'medium';

  const fitMode = el.image.fit || 'contain';
  const srcRatio = rotCanvas.width / rotCanvas.height;
  const dstRatio = tw / th;
  let dx = 0, dy = 0, dw = tw, dh = th;
  if (fitMode === 'contain') {
    if (srcRatio > dstRatio) {
      dw = tw;
      dh = Math.round(tw / srcRatio);
      dy = Math.round((th - dh) / 2);
    } else {
      dh = th;
      dw = Math.round(th * srcRatio);
      dx = Math.round((tw - dw) / 2);
    }
  } else if (fitMode === 'cover') {
    if (srcRatio > dstRatio) {
      dh = th;
      dw = Math.round(th * srcRatio);
      dx = Math.round((tw - dw) / 2);
    } else {
      dw = tw;
      dh = Math.round(tw / srcRatio);
      dy = Math.round((th - dh) / 2);
    }
  }
  fCtx.drawImage(rotCanvas, dx, dy, dw, dh);

  const fImg = fCtx.getImageData(0, 0, tw, th);
  const fd = fImg.data;
  const lut = buildCurveLut(el.image.curve);
  const preset = el.image.filter || 'none';
  const n = tw * th;
  let luma = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const rawL = Math.round(Math.max(0, Math.min(255, 0.299 * fd[p] + 0.587 * fd[p + 1] + 0.114 * fd[p + 2])));
    let mapped = lut[rawL];
    if (preset === 'bw') {
      mapped = mapped < 128 ? 0 : 255;
    } else if (preset === 'posterize') {
      mapped = Math.round((mapped / 255) * 3) * 85;
    }
    luma[i] = mapped;
  }
  if (preset === 'sharpen') {
    luma = applySharpen(luma, tw, th);
  }
  for (let i = 0; i < n; i++) {
    const v = Math.round(Math.max(0, Math.min(255, luma[i])));
    const p = i * 4;
    fd[p] = v;
    fd[p + 1] = v;
    fd[p + 2] = v;
    fd[p + 3] = 255;
  }
  fCtx.putImageData(fImg, 0, 0);

  if (el.image.textOverlay?.enabled && el.image.textOverlay.text.trim()) {
    const ov = el.image.textOverlay;
    const fontPx = Math.max(10, Math.round(ov.sizeMm * (tw / Math.max(1, el.w))));
    fCtx.font = `700 ${fontPx}px "Plus Jakarta Sans", Helvetica, sans-serif`;
    fCtx.textAlign = 'center';
    fCtx.textBaseline = 'middle';
    const ty = Math.round((Math.max(0, Math.min(100, ov.yPct)) / 100) * th);
    if (ov.bgBox) {
      const m = fCtx.measureText(ov.text);
      const padX = Math.round(fontPx * 0.45);
      const padY = Math.round(fontPx * 0.25);
      fCtx.fillStyle = ov.color === 'white' ? '#000000' : '#ffffff';
      fCtx.fillRect(tw / 2 - m.width / 2 - padX, ty - fontPx / 2 - padY, m.width + padX * 2, fontPx + padY * 2);
    }
    fCtx.fillStyle = ov.color === 'white' ? '#ffffff' : '#000000';
    fCtx.fillText(ov.text, tw / 2, ty);
  }

  const effectiveDither: DitherMode =
    el.image.dither && el.image.dither !== 'inherit' ? el.image.dither : labelDither;
  const finalData = fCtx.getImageData(0, 0, tw, th);
  ditherImageData(finalData, effectiveDither, density, el.image.thresholdBias || 0);
  fCtx.putImageData(finalData, 0, 0);

  if (el.invert) {
    applyInvertToCanvas(fitted);
  }

  return { canvas: fitted, histogram };
}

/**
 * Rasterizes a sanitized SvgElement directly at exact target dot dimensions (never upscaled).
 */
export async function renderSvgElementToCanvas(
  el: SvgElement,
  targetW: number,
  targetH: number,
  labelDither: DitherMode,
  density: number
): Promise<HTMLCanvasElement> {
  const tw = Math.max(8, Math.round(targetW));
  const th = Math.max(8, Math.round(targetH));
  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = el.invert ? '#000000' : '#ffffff';
  ctx.fillRect(0, 0, tw, th);

  // If rasterize-to-image lock is enabled with a snapshot, draw locked bitmap
  if (el.rasterizeLock && el.rasterDataUrl) {
    const lockedImg = await loadImage(el.rasterDataUrl);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lockedImg, 0, 0, tw, th);
    return canvas;
  }

  const overridden = applySvgRenderOverrides(el.markup, {
    targetWmm: el.w,
    targetHmm: el.h || 20,
    viewBox: el.viewBox,
    preserveAspectRatio: el.preserveAspectRatio !== false,
    strokeWidthMm: el.strokeWidthMm,
    colorMode: el.colorMode || 'auto',
    invert: el.invert,
  });

  const blob = new Blob([overridden], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = (e) => reject(e);
      im.src = blobUrl;
    });
    ctx.drawImage(img, 0, 0, tw, th);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }

  const effDither: DitherMode = el.dither && el.dither !== 'inherit' ? el.dither : labelDither;
  const imgData = ctx.getImageData(0, 0, tw, th);
  ditherImageData(imgData, effDither, density, 0, false, effDither === 'threshold' ? el.threshold : undefined);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function measureWithTracking(ctx: CanvasRenderingContext2D, text: string, trackingPx: number): number {
  if (!trackingPx || Math.abs(trackingPx) < 0.01) return ctx.measureText(text).width;
  return ctx.measureText(text).width + Math.max(0, text.length - 1) * trackingPx;
}

function fillTextWithTracking(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorX: number,
  y: number,
  align: 'left' | 'center' | 'right',
  trackingPx: number
) {
  if (!trackingPx || Math.abs(trackingPx) < 0.01) {
    ctx.textAlign = align;
    ctx.fillText(text, anchorX, y);
    return;
  }
  const totalW = measureWithTracking(ctx, text, trackingPx);
  let cursor = align === 'center' ? anchorX - totalW / 2 : align === 'right' ? anchorX - totalW : anchorX;
  ctx.textAlign = 'left';
  for (const ch of text) {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + trackingPx;
  }
}

function roundRectCanvas(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

interface TextDrawOpts {
  fontSizePx: number;
  fontFamily: string;
  weight: number;
  italic?: boolean;
  align: 'left' | 'center' | 'right';
  vAlign: VerticalAlign;
  lineHeight: number;
  trackingPx: number;
  wrap: boolean;
  shrinkToFit: boolean;
  paddingPx: number;
  border?: boolean;
  borderWidthPx: number;
  borderRadiusPx: number;
  invert?: boolean;
  boxHPx?: number;
}

function drawStyledText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  opts: TextDrawOpts
): { overflow: boolean; warnings: string[] } {
  const warnings: string[] = [];
  let effSize = Math.max(5, opts.fontSizePx);
  const innerW = Math.max(6, maxW - opts.paddingPx * 2);

  const buildLines = (sz: number, trk: number) => {
    ctx.font = `${opts.italic ? 'italic ' : ''}${opts.weight} ${sz}px "${opts.fontFamily}", Helvetica, sans-serif`;
    const paragraphs = (text || '').split('\n');
    if (!opts.wrap) return paragraphs;
    const out: string[] = [];
    for (const para of paragraphs) {
      const words = para.split(' ');
      let line = '';
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (measureWithTracking(ctx, test, trk) > innerW && line) {
          out.push(line);
          line = word;
        } else {
          line = test;
        }
      }
      out.push(line);
    }
    return out;
  };

  let lines = buildLines(effSize, opts.trackingPx);
  const maxLineWidth = () =>
    lines.reduce((m, ln) => Math.max(m, measureWithTracking(ctx, ln, opts.trackingPx)), 0);

  if (opts.shrinkToFit) {
    let guard = 0;
    while (guard < 24 && effSize > 5) {
      const totalH = lines.length * effSize * opts.lineHeight + opts.paddingPx * 2;
      const tooWide = maxLineWidth() > innerW + 0.5;
      const tooTall = opts.boxHPx ? totalH > opts.boxHPx + 0.5 : false;
      if (!tooWide && !tooTall) break;
      effSize = Math.max(5, effSize * 0.92);
      lines = buildLines(effSize, opts.trackingPx * 0.92);
      guard++;
    }
  }

  ctx.font = `${opts.italic ? 'italic ' : ''}${opts.weight} ${effSize}px "${opts.fontFamily}", Helvetica, sans-serif`;
  ctx.textBaseline = 'top';

  const lineH = effSize * Math.max(0.95, opts.lineHeight);
  const contentH = Math.max(lineH, lines.length * lineH);
  const boxH = opts.boxHPx ? Math.max(opts.boxHPx, 1) : contentH + opts.paddingPx * 2;

  const overflow =
    maxLineWidth() > innerW + 1 || (opts.boxHPx ? contentH + opts.paddingPx * 2 > opts.boxHPx + 1 : false);
  if (overflow) warnings.push('Text overflows box bounds — enable wrap or shrink-to-fit.');

  if (opts.invert) {
    ctx.fillStyle = '#000000';
    roundRectCanvas(ctx, 0, 0, maxW, boxH, opts.borderRadiusPx);
    ctx.fill();
  }
  if (opts.border) {
    ctx.strokeStyle = opts.invert ? '#ffffff' : '#000000';
    ctx.lineWidth = Math.max(1, opts.borderWidthPx);
    const half = ctx.lineWidth / 2;
    roundRectCanvas(ctx, half, half, Math.max(1, maxW - ctx.lineWidth), Math.max(1, boxH - ctx.lineWidth), opts.borderRadiusPx);
    ctx.stroke();
  }

  ctx.fillStyle = opts.invert ? '#ffffff' : '#000000';
  const anchorX =
    opts.align === 'center'
      ? maxW / 2
      : opts.align === 'right'
      ? maxW - opts.paddingPx
      : opts.paddingPx;

  let startY = opts.paddingPx;
  if (opts.boxHPx) {
    if (opts.vAlign === 'middle') startY = (opts.boxHPx - contentH) / 2;
    else if (opts.vAlign === 'bottom') startY = opts.boxHPx - opts.paddingPx - contentH;
  }

  lines.forEach((ln, idx) => {
    fillTextWithTracking(ctx, ln, anchorX, startY + idx * lineH, opts.align, opts.trackingPx);
  });

  return { overflow, warnings };
}

async function renderBarcodeCanvas(el: BarcodeElement, wPx: number, hPx: number): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = Math.max(10, Math.round(wPx));
  c.height = Math.max(10, Math.round(hPx));
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);

  const data = (el.data || '').trim() || '6181';

  if (el.format === 'qr') {
    const size = Math.max(16, Math.min(c.width, c.height));
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, data, {
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
    const ox = Math.round((c.width - size) / 2);
    const oy = Math.round((c.height - size) / 2);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrCanvas, ox, oy, size, size);
    if (el.invert) applyInvertToCanvas(c);
    return c;
  }

  const tmp = document.createElement('canvas');
  const formatMap: Record<string, string> = {
    code128: 'CODE128',
    code39: 'CODE39',
    ean13: 'EAN13',
    ean8: 'EAN8',
    upca: 'UPC',
    itf: 'ITF',
  };
  try {
    JsBarcode(tmp, data, {
      format: formatMap[el.format] || 'CODE128',
      displayValue: el.showText !== false,
      background: '#ffffff',
      lineColor: '#000000',
      margin: 6,
      width: Math.max(2, Math.round(c.width / 100)),
      height: Math.max(20, Math.round(c.height * (el.showText !== false ? 0.72 : 0.9))),
      fontSize: Math.max(14, Math.round(c.height * 0.16)),
      font: 'IBM Plex Mono',
    });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, c.width, c.height);
  } catch {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(2, Math.round(c.width * 0.01));
    ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
    ctx.fillStyle = '#000000';
    ctx.font = `600 ${Math.max(12, Math.round(c.height * 0.14))}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Invalid ${el.format.toUpperCase()}`, c.width / 2, c.height / 2);
  }
  if (el.invert) applyInvertToCanvas(c);
  return c;
}

function drawShape(ctx: CanvasRenderingContext2D, el: ShapeElement, scale: number) {
  const w = Math.max(1, el.w * scale);
  const h = Math.max(1, (el.h ?? 0.5) * scale);
  const sw = Math.max(1, (el.stroke || 0.35) * scale);
  const fg = el.invert ? '#ffffff' : '#000000';
  if (el.invert) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.strokeStyle = fg;
  ctx.fillStyle = fg;
  ctx.lineWidth = sw;
  if (el.dashed) {
    ctx.setLineDash([Math.max(4, sw * 4), Math.max(3, sw * 3)]);
  } else {
    ctx.setLineDash([]);
  }

  if (el.kind === 'line') {
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
  } else if (el.kind === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, Math.max(1, w / 2 - sw / 2), Math.max(1, h / 2 - sw / 2), 0, 0, Math.PI * 2);
    if (el.fill) ctx.fill();
    else ctx.stroke();
  } else {
    const r = (el.radius || 0) * scale;
    if (el.fill) {
      roundRectCanvas(ctx, 0, 0, w, h, r);
      ctx.fill();
    } else {
      roundRectCanvas(ctx, sw / 2, sw / 2, Math.max(1, w - sw), Math.max(1, h - sw), r);
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
}

export function computeDivideLayout(el: ImageElement, div: ImageDivideConfig) {
  const cols =
    div.mode === 'grid'
      ? Math.max(1, Math.min(8, Math.round(div.cols || 2)))
      : Math.max(1, Math.ceil(el.w / Math.max(10, Math.min(MAX_WIDTH_MM, div.tileWmm || 50))));
  const rows =
    div.mode === 'grid'
      ? Math.max(1, Math.min(8, Math.round(div.rows || 2)))
      : Math.max(1, Math.ceil((el.h || 40) / Math.max(10, Math.min(200, div.tileHmm || 40))));

  const overlapMm = Math.max(0, Math.min(10, div.overlapMm || 0));
  const tileWmm = Math.min(MAX_WIDTH_MM, Math.max(10, div.tileWmm || MAX_WIDTH_MM));
  const tileHmm = Math.min(200, Math.max(10, div.tileHmm || 40));
  const totalWmm = cols * tileWmm - (cols - 1) * overlapMm;
  const totalHmm = rows * tileHmm - (rows - 1) * overlapMm;
  return { cols, rows, tileWmm, tileHmm, overlapMm, totalWmm, totalHmm };
}

export async function renderDivideTiles(
  el: ImageElement,
  labelDither: DitherMode,
  density: number
): Promise<{ tiles: RenderedTile[]; contactSheet: HTMLCanvasElement; histogram: number[] }> {
  const div = el.image.divide!;
  const { cols, rows, tileWmm, tileHmm, overlapMm } = computeDivideLayout(el, div);
  const scale = DOTS_PER_MM;
  const marginDots = div.regMarks || div.tileLabels ? Math.round(2.8 * scale) : 0;

  const tileTotalW = Math.min(MAX_WIDTH_DOTS, Math.round(tileWmm * scale));
  const tileTotalH = Math.round(tileHmm * scale);
  const printableW = Math.max(32, tileTotalW - marginDots * 2);
  const printableH = Math.max(32, tileTotalH - marginDots * 2);
  const overlapDots = Math.round(overlapMm * scale);

  const masterW = cols * printableW - (cols - 1) * overlapDots;
  const masterH = rows * printableH - (rows - 1) * overlapDots;

  const { canvas: masterCanvas, histogram } = await processImageElementToCanvas(
    el,
    Math.min(4000, masterW),
    Math.min(4000, masterH),
    labelDither,
    density
  );
  const ratioX = masterCanvas.width / masterW;
  const ratioY = masterCanvas.height / masterH;

  const tiles: RenderedTile[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = document.createElement('canvas');
      tile.width = tileTotalW;
      tile.height = tileTotalH;
      const tCtx = tile.getContext('2d')!;
      tCtx.fillStyle = '#ffffff';
      tCtx.fillRect(0, 0, tileTotalW, tileTotalH);

      const srcX = c * (printableW - overlapDots) * ratioX;
      const srcY = r * (printableH - overlapDots) * ratioY;
      tCtx.imageSmoothingEnabled = false;
      tCtx.drawImage(masterCanvas, srcX, srcY, printableW * ratioX, printableH * ratioY, marginDots, marginDots, printableW, printableH);

      if (div.regMarks && marginDots >= 14) {
        tCtx.strokeStyle = '#000000';
        tCtx.lineWidth = Math.max(2, Math.round(0.22 * scale));
        const len = Math.round(marginDots * 0.65);
        const corners = [
          [marginDots, marginDots, -1, -1],
          [tileTotalW - marginDots, marginDots, 1, -1],
          [marginDots, tileTotalH - marginDots, -1, 1],
          [tileTotalW - marginDots, tileTotalH - marginDots, 1, 1],
        ];
        for (const [cx, cy, dx, dy] of corners) {
          tCtx.beginPath();
          tCtx.moveTo(cx, cy);
          tCtx.lineTo(cx + dx * len, cy);
          tCtx.moveTo(cx, cy);
          tCtx.lineTo(cx, cy + dy * len);
          tCtx.stroke();
        }
      }

      if (div.tileLabels && marginDots >= 16) {
        tCtx.fillStyle = '#000000';
        tCtx.font = `700 ${Math.max(16, Math.round(marginDots * 0.56))}px "IBM Plex Mono", monospace`;
        tCtx.textAlign = 'center';
        tCtx.textBaseline = 'middle';
        tCtx.fillText(`R${r + 1},C${c + 1} · ${r * cols + c + 1}/${rows * cols}`, tileTotalW / 2, marginDots / 2);
      }

      tiles.push({ row: r, col: c, canvas: tile, widthDots: tileTotalW, heightDots: tileTotalH, wMm: tileWmm, hMm: tileHmm });
    }
  }

  const gap = Math.round(3 * scale);
  const sheetW = cols * tileTotalW + (cols + 1) * gap;
  const sheetH = rows * tileTotalH + (rows + 1) * gap;
  const maxSheetEdge = 1800;
  const ds = Math.min(1, maxSheetEdge / Math.max(sheetW, sheetH));
  const contactSheet = document.createElement('canvas');
  contactSheet.width = Math.max(1, Math.round(sheetW * ds));
  contactSheet.height = Math.max(1, Math.round(sheetH * ds));
  const sCtx = contactSheet.getContext('2d')!;
  sCtx.fillStyle = '#e5e7eb';
  sCtx.fillRect(0, 0, contactSheet.width, contactSheet.height);
  sCtx.imageSmoothingEnabled = false;

  for (const t of tiles) {
    const px = Math.round((gap + t.col * (tileTotalW + gap)) * ds);
    const py = Math.round((gap + t.row * (tileTotalH + gap)) * ds);
    const pw = Math.round(tileTotalW * ds);
    const ph = Math.round(tileTotalH * ds);
    sCtx.drawImage(t.canvas, px, py, pw, ph);
    sCtx.strokeStyle = '#6b7280';
    sCtx.lineWidth = 1;
    sCtx.strokeRect(px, py, pw, ph);
  }

  return { tiles, contactSheet, histogram };
}

/**
 * Single authoritative label rasterizer for Text, Counter, Barcode/QR, Shape, Image, Markdown, and Vector SVG.
 * Renders at exact effScale = DOTS_PER_MM * scaleFactor (never upscales vector/text/SVG).
 */
export async function renderScene(
  scene: LabelScene,
  options: {
    scaleFactor?: number;
    copyIndex?: number;
    serialNumber?: string | null;
    selectedImageId?: string | null;
  } = {}
): Promise<RenderResult> {
  const scaleFactor = options.scaleFactor ?? 0.5;
  const copyIndex = options.copyIndex ?? 0;
  const serialNumber = options.serialNumber ?? null;
  const effScale = DOTS_PER_MM * scaleFactor;
  const warnings: Record<string, string[]> = {};

  const renderSingleLabel = async (wMm: number, hMm: number) => {
    const wPx = Math.max(16, Math.round(wMm * effScale));
    const hPx = Math.max(16, Math.round(hMm * effScale));
    const canvas = document.createElement('canvas');
    canvas.width = wPx;
    canvas.height = hPx;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, wPx, hPx);

    let histogram: number[] | undefined;

    for (const el of scene.elements) {
      if (el.visible === false) continue;

      ctx.save();
      ctx.globalAlpha = typeof el.opacity === 'number' ? Math.max(0.05, Math.min(1, el.opacity)) : 1;

      const ex = (el.x || 0) * effScale;
      const ey = (el.y || 0) * effScale;
      const ew = Math.max(1, (el.w ?? 42) * effScale);
      const eh = Math.max(1, (el.h ?? 6) * effScale);
      const angle = ((el.angle || 0) * Math.PI) / 180;

      if (el.type === 'image') {
        try {
          const { canvas: imgCanvas, histogram: hist } = await processImageElementToCanvas(
            el,
            ew,
            eh,
            scene.dither,
            scene.density
          );
          if (options.selectedImageId === el.id) histogram = hist;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(imgCanvas, ex, ey, ew, eh);
        } catch {
          drawMissingAssetPlaceholder(ctx, ex, ey, ew, eh, el.asset?.missing ? 'MISSING IMG' : 'IMAGE ERR', effScale);
        }
        ctx.restore();
        continue;
      }

      if (angle !== 0) {
        const cx = ex + ew / 2;
        const cy = ey + (el.type === 'text' || el.type === 'counter' ? (((el.h || el.size || 6)) * effScale) / 2 : eh / 2);
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        ctx.translate(-cx + ex, -cy + ey);
      } else {
        ctx.translate(ex, ey);
      }

      if (el.type === 'text') {
        const t = el as TextElement;
        const padPx = (t.padding ?? (t.border || t.invert ? Math.max(0.6, t.size * 0.16) : 0)) * effScale;
        const res = drawStyledText(ctx, t.text, ew, {
          fontSizePx: (t.size || 4) * effScale,
          fontFamily: t.fontRef?.family || t.font || 'Plus Jakarta Sans',
          weight: t.weight ?? (t.bold ? 700 : 400),
          italic: t.italic,
          align: t.align || 'left',
          vAlign: t.vAlign || 'top',
          lineHeight: t.lineHeight || 1.2,
          trackingPx: (t.tracking || 0) * effScale,
          wrap: t.wrap !== false,
          shrinkToFit: Boolean(t.shrinkToFit),
          paddingPx: padPx,
          border: t.border,
          borderWidthPx: (t.borderWidth || 0.25) * effScale,
          borderRadiusPx: (t.borderRadius || 0) * effScale,
          invert: t.invert,
          boxHPx: t.h ? t.h * effScale : undefined,
        });
        if (res.warnings.length > 0) warnings[t.id] = res.warnings;
      } else if (el.type === 'counter') {
        const c = el as CounterElement;
        const stamped = resolveCounterText(c, copyIndex, serialNumber);
        const padPx = (c.padding ?? (c.border || c.invert ? Math.max(0.6, c.size * 0.16) : 0)) * effScale;
        const res = drawStyledText(ctx, stamped, ew, {
          fontSizePx: (c.size || 3) * effScale,
          fontFamily: c.fontRef?.family || c.font || 'IBM Plex Mono',
          weight: c.weight ?? (c.bold ? 700 : 400),
          italic: c.italic,
          align: c.align || 'center',
          vAlign: c.vAlign || 'top',
          lineHeight: c.lineHeight || 1.2,
          trackingPx: (c.tracking || 0) * effScale,
          wrap: c.wrap !== false,
          shrinkToFit: Boolean(c.shrinkToFit),
          paddingPx: padPx,
          border: c.border,
          borderWidthPx: (c.borderWidth || 0.25) * effScale,
          borderRadiusPx: (c.borderRadius || 0) * effScale,
          invert: c.invert,
          boxHPx: c.h ? c.h * effScale : undefined,
        });
        if (res.warnings.length > 0) warnings[c.id] = res.warnings;
      } else if (el.type === 'shape') {
        drawShape(ctx, el as ShapeElement, effScale);
      } else if (el.type === 'barcode') {
        const bc = await renderBarcodeCanvas(el as BarcodeElement, ew, eh);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bc, 0, 0, ew, eh);
      } else if (el.type === 'markdown') {
        const mdCanvas = renderMarkdownElementToCanvas(el as MarkdownElement, ew, eh, effScale);
        ctx.drawImage(mdCanvas, 0, 0, ew, eh);
      } else if (el.type === 'svg') {
        try {
          const svgCanvas = await renderSvgElementToCanvas(el as SvgElement, ew, eh, scene.dither, scene.density);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(svgCanvas, 0, 0, ew, eh);
        } catch {
          drawMissingAssetPlaceholder(ctx, 0, 0, ew, eh, 'SVG ERR', effScale);
        }
      }

      ctx.restore();
    }

    // Final label-level 1-bit quantization so text/markdown/shapes/barcodes/SVG match exact burn density
    const fullImg = ctx.getImageData(0, 0, wPx, hPx);
    ditherImageData(fullImg, 'threshold', scene.density, 0);
    ctx.putImageData(fullImg, 0, 0);

    return { canvas, histogram };
  };

  if (scene.nup?.enabled) {
    const nup = scene.nup;
    const cols = Math.max(1, Math.min(6, Math.round(nup.cols || 1)));
    const rows = Math.max(1, Math.min(10, Math.round(nup.rows || 1)));
    const tileW = Math.max(8, Math.min(MAX_WIDTH_MM, nup.tileW || 16));
    const tileH = Math.max(8, Math.min(200, nup.tileH || 25));
    const gutter = Math.max(0, Math.min(10, nup.gutterMm || 2));

    const sheetWmm = Math.min(MAX_WIDTH_MM, cols * tileW + (cols - 1) * gutter);
    const sheetHmm = Math.min(200, rows * tileH + (rows - 1) * gutter);

    const { canvas: tileCanvas, histogram } = await renderSingleLabel(scene.label.w, scene.label.h);
    const sheetCanvas = document.createElement('canvas');
    sheetCanvas.width = Math.max(16, Math.round(sheetWmm * effScale));
    sheetCanvas.height = Math.max(16, Math.round(sheetHmm * effScale));
    const sCtx = sheetCanvas.getContext('2d')!;
    sCtx.fillStyle = '#ffffff';
    sCtx.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height);

    const twPx = Math.round(tileW * effScale);
    const thPx = Math.round(tileH * effScale);
    const gPx = Math.round(gutter * effScale);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const dx = c * (twPx + gPx);
        const dy = r * (thPx + gPx);
        if (dx + twPx > sheetCanvas.width + 2) continue;
        sCtx.imageSmoothingEnabled = false;
        sCtx.drawImage(tileCanvas, dx, dy, twPx, thPx);

        if (nup.cutLines) {
          sCtx.strokeStyle = '#000000';
          sCtx.lineWidth = Math.max(1, Math.round(0.15 * effScale));
          sCtx.setLineDash([Math.max(4, Math.round(1.2 * effScale)), Math.max(4, Math.round(1.2 * effScale))]);
          sCtx.strokeRect(dx, dy, twPx, thPx);
          sCtx.setLineDash([]);
        }
      }
    }

    return {
      canvas: sheetCanvas,
      inkCanvas: buildInkLayerFromMono(sheetCanvas),
      widthDots: Math.round(sheetWmm * DOTS_PER_MM),
      heightDots: Math.round(sheetHmm * DOTS_PER_MM),
      isContactSheet: false,
      histogram,
      warnings,
    };
  }

  const { canvas, histogram } = await renderSingleLabel(scene.label.w, scene.label.h);
  return {
    canvas,
    inkCanvas: buildInkLayerFromMono(canvas),
    widthDots: Math.round(scene.label.w * DOTS_PER_MM),
    heightDots: Math.round(scene.label.h * DOTS_PER_MM),
    isContactSheet: false,
    histogram,
    warnings,
  };
}

export async function computeTrimmedHeightMm(scene: LabelScene): Promise<number> {
  const res = await renderScene({ ...scene, nup: { ...scene.nup, enabled: false } }, { scaleFactor: 0.25 });
  const ctx = res.canvas.getContext('2d')!;
  const { data, width, height } = ctx.getImageData(0, 0, res.canvas.width, res.canvas.height);
  let maxY = 0;
  for (let y = height - 1; y >= 0; y--) {
    let found = false;
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4] < 128) {
        maxY = y;
        found = true;
        break;
      }
    }
    if (found) break;
  }
  const padMm = 2.5;
  const hMm = maxY / (DOTS_PER_MM * 0.25) + padMm;
  return Math.max(10, Math.min(200, Math.round(hMm * 10) / 10));
}

export function makeThumbnailDataUrl(sourceCanvas: HTMLCanvasElement, maxSize = 72): string {
  const scale = Math.min(1, maxSize / Math.max(sourceCanvas.width, sourceCanvas.height));
  const w = Math.max(1, Math.round(sourceCanvas.width * scale));
  const h = Math.max(1, Math.round(sourceCanvas.height * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  return c.toDataURL('image/png');
}

export function encodeGsV0(canvas: HTMLCanvasElement): { bytes: Uint8Array; widthBytes: number; heightDots: number } {
  const w = canvas.width;
  const h = canvas.height;
  const widthBytes = Math.ceil(w / 8);
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, w, h).data;

  const header = new Uint8Array([
    0x1d,
    0x76,
    0x30,
    0x00,
    widthBytes & 0xff,
    (widthBytes >> 8) & 0xff,
    h & 0xff,
    (h >> 8) & 0xff,
  ]);
  const payload = new Uint8Array(widthBytes * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const lum = img[(y * w + x) * 4];
      if (lum < 128) {
        const byteIdx = y * widthBytes + (x >> 3);
        payload[byteIdx] |= 0x80 >> (x & 7);
      }
    }
  }

  const bytes = new Uint8Array(header.length + payload.length);
  bytes.set(header, 0);
  bytes.set(payload, header.length);
  return { bytes, widthBytes, heightDots: h };
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode canvas PNG'));
    }, 'image/png');
  });
}
