import type { SvgColorMode, SvgViewBox } from '../types/studio';

const FORBIDDEN_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'audio',
  'video',
  'canvas',
  'base',
  'animate',
  'set',
  'animatemotion',
  'animatetransform',
]);

const URL_ATTRS = new Set(['href', 'xlink:href', 'src', 'action', 'formaction']);

export interface SanitizedSvgResult {
  markup: string;
  viewBox: SvgViewBox;
  warnings: string[];
  strippedCount: number;
  error?: string;
}

export const SAMPLE_SVG_MARKUP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <rect x="8" y="8" width="104" height="104" rx="18" fill="none" stroke="#000000" stroke-width="5"/>
  <path d="M60 24 L92 78 L28 78 Z" fill="none" stroke="#000000" stroke-width="5" stroke-linejoin="round"/>
  <circle cx="60" cy="60" r="8" fill="#000000"/>
  <line x1="34" y1="92" x2="86" y2="92" stroke="#000000" stroke-width="4" stroke-linecap="round"/>
</svg>`;

function parseViewBoxString(vb: string | null): SvgViewBox | null {
  if (!vb) return null;
  const parts = vb.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  if (parts[2] <= 0 || parts[3] <= 0) return null;
  return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
}

function parseDim(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const m = raw.trim().match(/^([0-9.]+)/);
  const val = m ? Number(m[1]) : NaN;
  return Number.isFinite(val) && val > 0 ? val : fallback;
}

function sanitizeStyleString(style: string): { value: string; stripped: boolean } {
  let stripped = false;
  const cleaned = style
    .replace(/@import[^;]*;?/gi, () => {
      stripped = true;
      return '';
    })
    .replace(/expression\s*\([^)]*\)/gi, () => {
      stripped = true;
      return '';
    })
    .replace(/url\s*\(\s*(['"]?)(?!#)[^)]*\1\s*\)/gi, () => {
      stripped = true;
      return 'none';
    });
  return { value: cleaned, stripped };
}

/**
 * Strictly sanitizes raw SVG markup:
 * - Strips DOCTYPE/ENTITY declarations
 * - Strips <script>, <foreignObject>, external <image>, event handlers (on*), animation triggers
 * - Blocks javascript:/vbscript:/data:/http(s): hrefs and CSS url() pointing outside fragment refs
 */
export function sanitizeSvgMarkup(raw: string): SanitizedSvgResult {
  const warnings: string[] = [];
  let strippedCount = 0;

  if (!raw || !raw.trim()) {
    return {
      markup: '',
      viewBox: { x: 0, y: 0, w: 100, h: 100 },
      warnings: [],
      strippedCount: 0,
      error: 'SVG markup is empty.',
    };
  }

  // Strip DOCTYPE, XML entities, and processing instructions
  const preCleaned = raw
    .replace(/<!DOCTYPE[\s\S]*?>/gi, () => {
      strippedCount++;
      warnings.push('Removed DOCTYPE/ENTITY declaration.');
      return '';
    })
    .replace(/<!ENTITY[\s\S]*?>/gi, () => {
      strippedCount++;
      return '';
    })
    .replace(/<\?xml[\s\S]*?\?>/gi, '');

  const parser = new DOMParser();
  const doc = parser.parseFromString(preCleaned, 'image/svg+xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    return {
      markup: '',
      viewBox: { x: 0, y: 0, w: 100, h: 100 },
      warnings,
      strippedCount,
      error: 'Invalid SVG XML syntax.',
    };
  }

  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg') {
    return {
      markup: '',
      viewBox: { x: 0, y: 0, w: 100, h: 100 },
      warnings,
      strippedCount,
      error: 'Root element must be <svg>.',
    };
  }

  const walk = (node: Element) => {
    const children = Array.from(node.children);
    for (const child of children) {
      const tag = child.localName.toLowerCase();
      if (FORBIDDEN_TAGS.has(tag)) {
        child.remove();
        strippedCount++;
        warnings.push(`Removed unsafe <${tag}> element.`);
        continue;
      }

      // Remove external <image> references completely
      if (tag === 'image' || tag === 'feimage') {
        const href = child.getAttribute('href') || child.getAttribute('xlink:href') || '';
        if (href && !href.startsWith('#')) {
          child.remove();
          strippedCount++;
          warnings.push('Removed external <image> reference.');
          continue;
        }
      }

      // Sanitize <style> contents
      if (tag === 'style') {
        const css = child.textContent || '';
        const { value, stripped } = sanitizeStyleString(css);
        if (stripped) {
          strippedCount++;
          warnings.push('Sanitized unsafe CSS rules in <style>.');
        }
        child.textContent = value;
      }

      // Clean attributes
      for (const attr of Array.from(child.attributes)) {
        const nameLower = attr.name.toLowerCase();
        if (nameLower.startsWith('on')) {
          child.removeAttribute(attr.name);
          strippedCount++;
          warnings.push(`Removed event handler "${attr.name}".`);
          continue;
        }
        if (URL_ATTRS.has(nameLower)) {
          const val = attr.value.trim();
          if (!val.startsWith('#')) {
            child.removeAttribute(attr.name);
            strippedCount++;
            warnings.push(`Blocked external/unsafe URL on "${attr.name}".`);
            continue;
          }
        }
        if (nameLower === 'style') {
          const { value, stripped } = sanitizeStyleString(attr.value);
          if (stripped) {
            strippedCount++;
            child.setAttribute(attr.name, value);
          }
        }
        if (/url\s*\(\s*(['"]?)(?!#)[^)]*\1\s*\)/i.test(attr.value)) {
          child.setAttribute(attr.name, 'none');
          strippedCount++;
        }
      }

      walk(child);
    }
  };

  // Also strip event handlers / unsafe attrs on the root <svg>
  for (const attr of Array.from(root.attributes)) {
    const nameLower = attr.name.toLowerCase();
    if (nameLower.startsWith('on') || URL_ATTRS.has(nameLower)) {
      root.removeAttribute(attr.name);
      strippedCount++;
    }
  }
  walk(root);

  if (!root.getAttribute('xmlns')) {
    root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }

  let viewBox = parseViewBoxString(root.getAttribute('viewBox'));
  if (!viewBox) {
    const w = parseDim(root.getAttribute('width'), 100);
    const h = parseDim(root.getAttribute('height'), 100);
    viewBox = { x: 0, y: 0, w, h };
    root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  }

  const serializer = new XMLSerializer();
  const markup = serializer.serializeToString(root);
  return { markup, viewBox, warnings: Array.from(new Set(warnings)), strippedCount };
}

/**
 * Applies crisp rendering overrides (viewBox crop, preserveAspectRatio, stroke width in mm, fill/stroke handling)
 * onto already-sanitized SVG markup for native-resolution 1-bit rasterization.
 */
export function applySvgRenderOverrides(
  markup: string,
  options: {
    targetWmm: number;
    targetHmm: number;
    viewBox?: SvgViewBox;
    preserveAspectRatio: boolean;
    strokeWidthMm?: number;
    colorMode: SvgColorMode;
    invert?: boolean;
  }
): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(markup, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg') return markup;

  const vb =
    options.viewBox && options.viewBox.w > 0 && options.viewBox.h > 0
      ? options.viewBox
      : parseViewBoxString(root.getAttribute('viewBox')) || { x: 0, y: 0, w: 100, h: 100 };

  root.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  root.setAttribute('preserveAspectRatio', options.preserveAspectRatio ? 'xMidYMid meet' : 'none');

  const ink = options.invert ? '#ffffff' : '#000000';
  const unitsPerMm = Math.max(vb.w / Math.max(1, options.targetWmm), vb.h / Math.max(1, options.targetHmm));
  const overrideStrokeUnits =
    options.strokeWidthMm && options.strokeWidthMm > 0 ? options.strokeWidthMm * unitsPerMm : null;

  const shapes = Array.from(root.querySelectorAll('path, circle, ellipse, rect, line, polyline, polygon'));
  for (const el of shapes) {
    const tag = el.localName.toLowerCase();
    const curFill = (el.getAttribute('fill') || '').trim().toLowerCase();
    const curStroke = (el.getAttribute('stroke') || '').trim().toLowerCase();

    if (options.colorMode === 'fill-only') {
      el.setAttribute('fill', curFill === 'none' && tag === 'line' ? 'none' : ink);
      el.setAttribute('stroke', tag === 'line' ? ink : 'none');
    } else if (options.colorMode === 'stroke-only' || options.colorMode === 'outline') {
      el.setAttribute('fill', 'none');
      el.setAttribute('stroke', ink);
      if (!el.getAttribute('stroke-width') && !overrideStrokeUnits) {
        el.setAttribute('stroke-width', String(Math.max(0.25 * unitsPerMm, vb.w * 0.015)));
      }
    } else if (options.invert) {
      if (curFill && curFill !== 'none') el.setAttribute('fill', ink);
      if (curStroke && curStroke !== 'none') el.setAttribute('stroke', ink);
    }

    if (overrideStrokeUnits !== null) {
      if (el.getAttribute('stroke') !== 'none' || options.colorMode !== 'fill-only') {
        el.setAttribute('stroke-width', String(overrideStrokeUnits));
        if (options.colorMode !== 'fill-only' && (!curStroke || curStroke === 'none') && tag !== 'text') {
          el.setAttribute('stroke', ink);
        }
      }
    }
  }

  return new XMLSerializer().serializeToString(root);
}
