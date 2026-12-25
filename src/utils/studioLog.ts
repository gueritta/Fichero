export type StudioLogLevel = 'info' | 'warn' | 'error' | 'packet';
export type StudioLogSource = 'preview' | 'print' | 'printer' | 'assets' | 'scene' | 'cli' | 'engine';

export interface StudioLogEntry {
  id: string;
  ts: number;
  level: StudioLogLevel;
  source: StudioLogSource;
  message: string;
  detail?: string;
}

export interface PacketTelemetry {
  ts: number;
  label: string;
  widthDots: number;
  heightDots: number;
  wBytes: number;
  totalBytes: number;
  durationMs: number;
  inkCoveragePct?: number;
  density: number;
  speed: number;
  commands: Array<{ name: string; hex: string }>;
  rasterHexHead: string;
}

export function formatHex(bytes: Uint8Array | number[], maxBytes = 64): string {
  const len = Math.min(bytes.length, maxBytes);
  const parts: string[] = [];
  for (let i = 0; i < len; i++) {
    parts.push(bytes[i].toString(16).toUpperCase().padStart(2, '0'));
  }
  return parts.join(' ') + (bytes.length > maxBytes ? ` … (+${bytes.length - maxBytes} B)` : '');
}

export function buildDensityPacketHex(density: number): string {
  const d = Math.max(1, Math.min(10, Math.round(density)));
  return formatHex([0x10, 0xff, 0x10, 0x00, d]);
}

export function buildSpeedPacketHex(speed: number): string {
  const s = Math.max(1, Math.min(5, Math.round(speed)));
  return formatHex([0x10, 0xff, 0x40, 0x00, s]);
}

export function buildGsV0HeaderHex(wBytes: number, heightDots: number): string {
  const xL = wBytes & 0xff;
  const xH = (wBytes >> 8) & 0xff;
  const yL = heightDots & 0xff;
  const yH = (heightDots >> 8) & 0xff;
  return formatHex([0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH]);
}

export function estimateInkCoveragePct(canvas: HTMLCanvasElement): number {
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return 0;
    const { width, height } = canvas;
    if (width === 0 || height === 0) return 0;
    const data = ctx.getImageData(0, 0, width, height).data;
    const step = Math.max(1, Math.floor((width * height) / 16000));
    let dark = 0;
    let total = 0;
    for (let i = 0; i < data.length; i += 4 * step) {
      total++;
      const a = data[i + 3];
      const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (a > 127 && lum < 128) dark++;
    }
    return total > 0 ? Math.round((dark / total) * 1000) / 10 : 0;
  } catch {
    return 0;
  }
}

export function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\' && i + 1 < input.length) {
        cur += input[++i];
      } else if (ch === quote) {
        quote = null;
      } else {
        cur += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

export const CLI_HELP_LINES = [
  'Printer:   status | battery | sn | version | poll | density <1-10> | speed <1-5>',
  'Presets:   preset | preset save <name> | preset load <name> | preset del <name>',
  'Jobs:      preview | print [--copies N] | fit | assets | assets gc | export json',
  'Scene:     ls | select <id|none> | set <id> x=5 y=10 w=30 h=12 | add text "Hello"',
  '           add counter | add qr "data" | add barcode "data" | del <id> | reset',
  'Console:   clear | help',
];
