import { parseMarkdown } from '../markdown/parser';
import type { ElementStyleRule, InlineNode, MdBlockNode, StyleTargetKey } from '../markdown/types';
import type { MarkdownElement } from '../types/studio';

function inlineToPlain(nodes: InlineNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text' || n.type === 'code') return n.value;
      if (n.type === 'link') return inlineToPlain(n.label);
      return inlineToPlain(n.children);
    })
    .join('');
}

function measureTrackedText(ctx: CanvasRenderingContext2D, text: string, trackingPx: number): number {
  if (!trackingPx || Math.abs(trackingPx) < 0.01) return ctx.measureText(text).width;
  return ctx.measureText(text).width + Math.max(0, text.length - 1) * trackingPx;
}

function fillTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  trackingPx: number,
  align: CanvasTextAlign
) {
  if (!trackingPx || Math.abs(trackingPx) < 0.01) {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    return;
  }
  const totalW = measureTrackedText(ctx, text, trackingPx);
  let cursor = align === 'center' ? x - totalW / 2 : align === 'right' ? x - totalW : x;
  ctx.textAlign = 'left';
  for (const ch of text) {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + trackingPx;
  }
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, trackingPx: number): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (cur && measureTrackedText(ctx, candidate, trackingPx) > maxW) {
      lines.push(cur);
      cur = w;
    } else {
      cur = candidate;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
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

function resolveFont(
  el: MarkdownElement,
  role: Exclude<StyleTargetKey, 'container'>,
  rule: ElementStyleRule
): string {
  const roleFont = el.roleFonts?.[role];
  if (roleFont?.family) return `"${roleFont.family}", "${rule.fontFamily}", system-ui, sans-serif`;
  return `"${rule.fontFamily}", system-ui, sans-serif`;
}

function isDarkColor(color: string): boolean {
  const c = (color || '').trim().toLowerCase();
  if (!c || c === 'transparent' || c === 'none') return false;
  if (c === '#000' || c === '#000000' || c === 'black') return true;
  const m = c.match(/^#([0-9a-f]{6})$/i);
  if (!m) return false;
  const r = parseInt(m[1].slice(0, 2), 16);
  const g = parseInt(m[1].slice(2, 4), 16);
  const b = parseInt(m[1].slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 110;
}

/**
 * Renders a MarkdownElement into a 1-bit-ready canvas at exact native scaleFactor dots/mm.
 * Respects styles (H1-H6, body, code, blockquote, list, table, hr), spacing, accent bars, borders, and invert.
 */
export function renderMarkdownElementToCanvas(
  el: MarkdownElement,
  wPx: number,
  hPx: number,
  effScale: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(8, Math.round(wPx));
  canvas.height = Math.max(8, Math.round(hPx));
  const ctx = canvas.getContext('2d')!;

  const styleCfg = el.styles;
  const c = styleCfg.container;
  // pxFactor converts CSS style-unit px (~14px body) to thermal label mm/dots cleanly
  const pxFactor = Math.max(0.18, effScale / 5.2);

  // Container background & border
  const containerDark = isDarkColor(c.backgroundColor) || Boolean(el.invert);
  ctx.fillStyle = containerDark ? '#000000' : '#ffffff';
  const radiusPx = (c.borderRadius || 0) * pxFactor * 0.6;
  if (radiusPx > 0.5) {
    drawRoundedRectPath(ctx, 0, 0, canvas.width, canvas.height, radiusPx);
    ctx.fill();
  } else {
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (c.borderStyle !== 'none' && c.borderWidth > 0) {
    ctx.strokeStyle = containerDark ? '#ffffff' : '#000000';
    ctx.lineWidth = Math.max(1, c.borderWidth * pxFactor * 0.5);
    if (c.borderStyle === 'dashed') ctx.setLineDash([ctx.lineWidth * 4, ctx.lineWidth * 3]);
    else if (c.borderStyle === 'dotted') ctx.setLineDash([ctx.lineWidth * 1.5, ctx.lineWidth * 2]);
    else ctx.setLineDash([]);
    const half = ctx.lineWidth / 2;
    drawRoundedRectPath(ctx, half, half, canvas.width - ctx.lineWidth, canvas.height - ctx.lineWidth, radiusPx);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const padX = Math.max(2, Math.min(canvas.width * 0.25, (c.paddingX || 8) * pxFactor * 0.35));
  const padY = Math.max(2, Math.min(canvas.height * 0.25, (c.paddingY || 6) * pxFactor * 0.35));
  const contentW = Math.max(8, canvas.width - padX * 2);
  const gapPx = Math.max(1, (c.paragraphGap || 8) * pxFactor * 0.35);

  const blocks = parseMarkdown(el.source || '');
  let cursorY = padY;

  const drawBlock = (block: MdBlockNode, bx: number, bw: number, inQuote = false) => {
    if (cursorY > canvas.height) return;

    if (block.type === 'heading') {
      const role = `h${block.level}` as Exclude<StyleTargetKey, 'container'>;
      const rule = styleCfg.elements[role];
      const fSize = Math.max(5, rule.fontSize * pxFactor * 0.52);
      const track = (rule.letterSpacing || 0) * pxFactor * 0.5;
      const mTop = inQuote ? 0 : (rule.marginTop || 0) * pxFactor * 0.28;
      const mBot = (rule.marginBottom || 4) * pxFactor * 0.28;
      const pX = (rule.paddingX || 0) * pxFactor * 0.35;
      const pY = (rule.paddingY || 0) * pxFactor * 0.35;
      const accentW = rule.accentPosition !== 'none' ? Math.max(0, (rule.accentWidth || 0) * pxFactor * 0.5) : 0;

      cursorY += mTop;
      ctx.font = `${Math.max(400, rule.fontWeight || 700)} ${fSize}px ${resolveFont(el, role, rule)}`;
      ctx.textBaseline = 'top';
      const innerW = Math.max(8, bw - pX * 2 - (rule.accentPosition === 'left' ? accentW + pX * 0.5 : 0));
      const lines = wrapLines(ctx, inlineToPlain(block.children), innerW, track);
      const lineH = fSize * Math.max(1.0, rule.lineHeight || 1.2);
      const blockH = lines.length * lineH + pY * 2;
      const blockDark = !containerDark && isDarkColor(rule.backgroundColor);

      if (blockDark) {
        ctx.fillStyle = '#000000';
        drawRoundedRectPath(ctx, bx, cursorY, bw, blockH, (rule.borderRadius || 0) * pxFactor * 0.4);
        ctx.fill();
      }
      if (rule.borderStyle !== 'none' && rule.borderWidth > 0) {
        ctx.strokeStyle = containerDark || blockDark ? '#ffffff' : '#000000';
        ctx.lineWidth = Math.max(1, rule.borderWidth * pxFactor * 0.45);
        drawRoundedRectPath(ctx, bx, cursorY, bw, blockH, (rule.borderRadius || 0) * pxFactor * 0.4);
        ctx.stroke();
      }
      if (rule.accentPosition === 'left' && accentW > 0) {
        ctx.fillStyle = containerDark || blockDark ? '#ffffff' : '#000000';
        ctx.fillRect(bx, cursorY, accentW, blockH);
      } else if (rule.accentPosition === 'bottom' && accentW > 0) {
        ctx.fillStyle = containerDark || blockDark ? '#ffffff' : '#000000';
        ctx.fillRect(bx, cursorY + blockH - accentW, bw, accentW);
      }

      ctx.fillStyle = containerDark || blockDark ? '#ffffff' : '#000000';
      const align = rule.textAlign === 'justify' ? 'left' : (rule.textAlign || 'left');
      const leftOffset = rule.accentPosition === 'left' ? accentW + pX * 0.5 : 0;
      const anchorX =
        align === 'center'
          ? bx + leftOffset + innerW / 2
          : align === 'right'
          ? bx + bw - pX
          : bx + pX + leftOffset;
      lines.forEach((ln, idx) => fillTrackedText(ctx, ln, anchorX, cursorY + pY + idx * lineH, track, align));
      cursorY += blockH + mBot;
      return;
    }

    if (block.type === 'paragraph') {
      const rule = styleCfg.elements.body;
      const fSize = Math.max(4.5, rule.fontSize * pxFactor * 0.5);
      const track = (rule.letterSpacing || 0) * pxFactor * 0.5;
      const mTop = inQuote ? 0 : (rule.marginTop || 0) * pxFactor * 0.25;
      const mBot = (rule.marginBottom || 4) * pxFactor * 0.25;
      cursorY += mTop;
      ctx.font = `${rule.fontWeight || 400} ${fSize}px ${resolveFont(el, 'body', rule)}`;
      ctx.textBaseline = 'top';
      ctx.fillStyle = containerDark ? '#ffffff' : '#000000';
      const lines = wrapLines(ctx, inlineToPlain(block.children), bw, track);
      const lineH = fSize * Math.max(1.05, rule.lineHeight || 1.35);
      const align = rule.textAlign === 'justify' ? 'left' : (rule.textAlign || 'left');
      const anchorX = align === 'center' ? bx + bw / 2 : align === 'right' ? bx + bw : bx;
      lines.forEach((ln, idx) => fillTrackedText(ctx, ln, anchorX, cursorY + idx * lineH, track, align));
      cursorY += lines.length * lineH + mBot;
      return;
    }

    if (block.type === 'blockquote') {
      const rule = styleCfg.elements.blockquote;
      const accentW = Math.max(2, (rule.accentWidth || 3) * pxFactor * 0.5);
      const pX = Math.max(4, (rule.paddingX || 10) * pxFactor * 0.45);
      const pY = Math.max(2, (rule.paddingY || 6) * pxFactor * 0.35);
      const startY = cursorY + (rule.marginTop || 4) * pxFactor * 0.25;
      cursorY = startY + pY;
      for (const ch of block.children) drawBlock(ch, bx + accentW + pX, Math.max(8, bw - accentW - pX), true);
      cursorY += pY;
      ctx.fillStyle = containerDark ? '#ffffff' : '#000000';
      ctx.fillRect(bx, startY, accentW, Math.max(6, cursorY - startY));
      cursorY += (rule.marginBottom || 4) * pxFactor * 0.25;
      return;
    }

    if (block.type === 'list') {
      const rule = styleCfg.elements.list;
      const fSize = Math.max(4.5, rule.fontSize * pxFactor * 0.48);
      const lineH = fSize * Math.max(1.05, rule.lineHeight || 1.32);
      const indent = fSize * 1.35;
      ctx.font = `${rule.fontWeight || 400} ${fSize}px ${resolveFont(el, 'list', rule)}`;
      ctx.fillStyle = containerDark ? '#ffffff' : '#000000';
      ctx.textBaseline = 'top';
      block.items.forEach((item, idx) => {
        const marker = block.ordered ? `${idx + 1}.` : '•';
        fillTrackedText(ctx, marker, bx, cursorY, 0, 'left');
        const lines = wrapLines(ctx, inlineToPlain(item), Math.max(8, bw - indent), 0);
        lines.forEach((ln, li) => fillTrackedText(ctx, ln, bx + indent, cursorY + li * lineH, 0, 'left'));
        cursorY += lines.length * lineH + Math.max(1, fSize * 0.18);
      });
      cursorY += gapPx * 0.4;
      return;
    }

    if (block.type === 'code_block') {
      const rule = styleCfg.elements.code;
      const fSize = Math.max(4, rule.fontSize * pxFactor * 0.45);
      const lineH = fSize * Math.max(1.1, rule.lineHeight || 1.35);
      const pX = Math.max(4, (rule.paddingX || 10) * pxFactor * 0.38);
      const pY = Math.max(3, (rule.paddingY || 8) * pxFactor * 0.38);
      const lines = (block.value || '').split('\n');
      const boxH = lines.length * lineH + pY * 2;
      const darkBox = !containerDark && isDarkColor(rule.backgroundColor);

      if (darkBox) {
        ctx.fillStyle = '#000000';
        drawRoundedRectPath(ctx, bx, cursorY, bw, boxH, (rule.borderRadius || 4) * pxFactor * 0.35);
        ctx.fill();
      } else {
        ctx.strokeStyle = containerDark ? '#ffffff' : '#000000';
        ctx.lineWidth = Math.max(1, pxFactor * 0.35);
        drawRoundedRectPath(ctx, bx, cursorY, bw, boxH, (rule.borderRadius || 4) * pxFactor * 0.35);
        ctx.stroke();
      }
      ctx.font = `500 ${fSize}px ${resolveFont(el, 'code', rule)}`;
      ctx.fillStyle = containerDark || darkBox ? '#ffffff' : '#000000';
      ctx.textBaseline = 'top';
      lines.forEach((ln, idx) => fillTrackedText(ctx, ln, bx + pX, cursorY + pY + idx * lineH, 0, 'left'));
      cursorY += boxH + gapPx * 0.6;
      return;
    }

    if (block.type === 'hr') {
      const rule = styleCfg.elements.hr;
      cursorY += (rule.marginTop || 6) * pxFactor * 0.3;
      ctx.strokeStyle = containerDark ? '#ffffff' : '#000000';
      ctx.lineWidth = Math.max(1, (rule.borderWidth || 1) * pxFactor * 0.45);
      if (rule.borderStyle === 'dashed') ctx.setLineDash([ctx.lineWidth * 4, ctx.lineWidth * 3]);
      ctx.beginPath();
      ctx.moveTo(bx, cursorY);
      ctx.lineTo(bx + bw, cursorY);
      ctx.stroke();
      ctx.setLineDash([]);
      cursorY += ctx.lineWidth + (rule.marginBottom || 6) * pxFactor * 0.3;
      return;
    }

    if (block.type === 'table') {
      const rule = styleCfg.elements.table;
      const cols = Math.max(1, block.headers.length);
      const colW = bw / cols;
      const fSize = Math.max(4, rule.fontSize * pxFactor * 0.44);
      const cellPad = Math.max(2, (rule.paddingX || 6) * pxFactor * 0.25);
      const rowH = fSize * 1.4 + cellPad * 2;

      ctx.strokeStyle = containerDark ? '#ffffff' : '#000000';
      ctx.lineWidth = Math.max(1, (rule.borderWidth || 1) * pxFactor * 0.3);
      ctx.textBaseline = 'middle';

      const drawRow = (cells: InlineNode[][], isHeader: boolean) => {
        ctx.font = `${isHeader ? 700 : 400} ${fSize}px ${resolveFont(el, 'table', rule)}`;
        if (isHeader) {
          ctx.fillStyle = containerDark ? '#ffffff' : '#000000';
          ctx.fillRect(bx, cursorY, bw, rowH);
        }
        cells.forEach((cell, ci) => {
          const cx = bx + ci * colW;
          ctx.strokeRect(cx, cursorY, colW, rowH);
          ctx.fillStyle = isHeader ? (containerDark ? '#000000' : '#ffffff') : (containerDark ? '#ffffff' : '#000000');
          const align = block.alignments[ci] || 'left';
          const ax = align === 'center' ? cx + colW / 2 : align === 'right' ? cx + colW - cellPad : cx + cellPad;
          fillTrackedText(ctx, inlineToPlain(cell), ax, cursorY + rowH / 2, 0, align);
        });
        cursorY += rowH;
      };

      drawRow(block.headers, true);
      block.rows.forEach((r) => drawRow(r, false));
      cursorY += gapPx * 0.6;
    }
  };

  for (const block of blocks) {
    drawBlock(block, padX, contentW);
  }

  return canvas;
}
