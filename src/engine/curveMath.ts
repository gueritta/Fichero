import type { CurvePoint } from '../types/studio';

export const DEFAULT_CURVE: CurvePoint[] = [
  [0, 0],
  [1, 1],
];

export const CURVE_PRESETS: Array<{ id: string; label: string; points: CurvePoint[] }> = [
  { id: 'linear', label: 'Linear', points: [[0, 0], [1, 1]] },
  { id: 'contrast', label: 'Contrast', points: [[0, 0], [0.25, 0.14], [0.75, 0.86], [1, 1]] },
  { id: 'lift', label: 'Lift blacks', points: [[0, 0.12], [0.35, 0.52], [1, 1]] },
  { id: 'crush', label: 'Deep blacks', points: [[0, 0], [0.2, 0.05], [0.65, 0.55], [1, 0.96]] },
  { id: 'highkey', label: 'High key', points: [[0, 0], [0.4, 0.65], [1, 1]] },
  { id: 'invert', label: 'Invert', points: [[0, 1], [1, 0]] },
];

export function sortAndClampCurve(points: CurvePoint[]): CurvePoint[] {
  if (!points || points.length < 2) return DEFAULT_CURVE.map((p) => [p[0], p[1]]);
  const sorted = points
    .map(([x, y]): CurvePoint => [
      Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0)),
      Math.max(0, Math.min(1, Number.isFinite(y) ? y : 0)),
    ])
    .sort((a, b) => a[0] - b[0]);

  // Deduplicate identical x coordinates slightly so spline denominators stay non-zero
  const out: CurvePoint[] = [];
  for (const pt of sorted) {
    if (out.length === 0) {
      out.push(pt);
    } else {
      const prev = out[out.length - 1];
      if (Math.abs(pt[0] - prev[0]) < 0.005) {
        out[out.length - 1] = [prev[0], pt[1]];
      } else {
        out.push(pt);
      }
    }
  }
  if (out.length < 2) return DEFAULT_CURVE.map((p) => [p[0], p[1]]);
  return out;
}

/**
 * Fritsch-Carlson monotone cubic spline interpolation for tone curves.
 * Guarantees smooth interpolation without overshoot or unintended folding.
 */
export function buildCurveLut(rawPoints: CurvePoint[]): Uint8ClampedArray {
  const pts = sortAndClampCurve(rawPoints);
  const n = pts.length;
  const lut = new Uint8ClampedArray(256);

  if (n === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 1 && pts[1][1] === 1) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    dy.push(pts[i + 1][1] - pts[i][1]);
    m.push(dy[i] / dx[i]);
  }

  const tangents = new Array<number>(n);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) / 2;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        tangents[i] = tau * a * m[i];
        tangents[i + 1] = tau * b * m[i];
      }
    }
  }

  const evalSpline = (x: number): number => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let idx = 0;
    for (let i = 0; i < n - 1; i++) {
      if (x >= pts[i][0] && x <= pts[i + 1][0]) {
        idx = i;
        break;
      }
    }
    const h = dx[idx];
    const t = (x - pts[idx][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    return h00 * pts[idx][1] + h10 * h * tangents[idx] + h01 * pts[idx + 1][1] + h11 * h * tangents[idx + 1];
  };

  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    const y = evalSpline(x);
    lut[i] = Math.round(Math.max(0, Math.min(1, y)) * 255);
  }
  return lut;
}

export function sampleCurveNormalized(rawPoints: CurvePoint[], x: number): number {
  const lut = buildCurveLut(rawPoints);
  const idx = Math.max(0, Math.min(255, Math.round(x * 255)));
  return lut[idx] / 255;
}
