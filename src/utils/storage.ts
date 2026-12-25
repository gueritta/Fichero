import { LabelScene, PrinterStatus, PrintJob, SceneElement, Snippet } from '../types/studio';

export const STORAGE_KEYS = {
  scene: 'fichero_studio_scene_v2',
  snippets: 'fichero_studio_snippets_v1',
  clipboard: 'fichero_studio_clipboard_v1',
  jobs: 'fichero_studio_jobs_v1',
  bridgeUrl: 'fichero_studio_bridge_url_v1',
  lowBattery: 'fichero_studio_low_battery_v1',
  inspectorOpen: 'fichero_studio_inspector_open_v1',
  terminalOpen: 'fichero_studio_terminal_open_v1',
  terminalHeight: 'fichero_studio_terminal_height_v1',
  terminalHistory: 'fichero_studio_terminal_history_v1',
  bottomPanelOpen: 'fichero_studio_bottom_open_v1',
  bottomPanelTab: 'fichero_studio_bottom_tab_v1',
  bottomPanelJobsSubTab: 'fichero_studio_bottom_jobs_sub_v1',
  bottomPanelHeight: 'fichero_studio_bottom_height_v1',
  sheetPresets: 'fichero_studio_sheet_presets_v1',
  inspectorPinned: 'fichero_studio_inspector_pinned_v1',
  inspectorTab: 'fichero_studio_inspector_tab_v1',
  topPanelOpen: 'fichero_studio_top_open_v1',
  topPanelTab: 'fichero_studio_top_tab_v1',
  topPanelHeight: 'fichero_studio_top_height_v1',
};

export function uid(prefix = 'el'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function createDefaultScene(): LabelScene {
  return {
    label: { w: 50, h: 40 },
    bleed: false,
    dither: 'threshold',
    density: 6,
    speed: 3,
    nup: {
      enabled: false,
      cols: 2,
      rows: 2,
      tileW: 24,
      tileH: 18,
      gutterMm: 2,
      cutLines: true,
    },
    elements: [
      {
        id: 'el_title',
        type: 'text',
        x: 4,
        y: 3,
        w: 42,
        text: 'FICHERO STUDIO',
        size: 4.6,
        font: 'Plus Jakarta Sans',
        align: 'center',
        bold: true,
        wrap: true,
        border: false,
        invert: false,
      },
      {
        id: 'el_subtitle',
        type: 'text',
        x: 4,
        y: 9.4,
        w: 42,
        text: '1-bit thermal label · 50 × 40 mm',
        size: 2.1,
        font: 'Plus Jakarta Sans',
        align: 'center',
        bold: false,
        wrap: true,
      },
      {
        id: 'el_rule',
        type: 'shape',
        kind: 'line',
        x: 4,
        y: 13.2,
        w: 42,
        h: 0.5,
        stroke: 0.35,
      },
      {
        id: 'el_counter',
        type: 'counter',
        x: 4,
        y: 15,
        w: 42,
        template: 'BATCH {n} · {date}',
        prefix: '',
        suffix: '',
        start: 1,
        step: 1,
        padWidth: 4,
        size: 2.6,
        font: 'IBM Plex Mono',
        align: 'center',
        bold: false,
        wrap: true,
      },
      {
        id: 'el_barcode',
        type: 'barcode',
        x: 4,
        y: 20,
        w: 32,
        h: 15,
        data: '6181',
        format: 'code128',
        showText: true,
      },
      {
        id: 'el_qr',
        type: 'barcode',
        x: 38,
        y: 20,
        w: 8,
        h: 8,
        data: 'FICHERO-6181',
        format: 'qr',
        showText: false,
      },
      {
        id: 'el_footer',
        type: 'text',
        x: 4,
        y: 35.4,
        w: 42,
        text: 'com.lj.fichero · 1648 dots @ 203 dpi',
        size: 1.6,
        font: 'IBM Plex Mono',
        align: 'center',
        bold: false,
        wrap: true,
      },
    ],
  };
}

export function createDefaultPrinterStatus(): PrinterStatus {
  let bridgeUrl = '';
  let lowBatteryThreshold = 20;
  try {
    bridgeUrl = localStorage.getItem(STORAGE_KEYS.bridgeUrl) || '';
    const saved = Number(localStorage.getItem(STORAGE_KEYS.lowBattery));
    if (Number.isFinite(saved) && saved >= 5 && saved <= 50) lowBatteryThreshold = saved;
  } catch {
    // ignore storage errors
  }
  return {
    bridgeUrl,
    connected: false,
    lastChecked: 0,
    lastError: null,
    model: null,
    firmware: null,
    serial: null,
    batteryPct: null,
    density: null,
    speed: null,
    shutTimeMin: null,
    batteryHistory: [],
    lowBatteryThreshold,
  };
}

export function loadSnippets(): Snippet[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.snippets);
    if (!raw) {
      return [
        {
          id: 'snip_header',
          name: 'Lot Header + Rule',
          createdAt: Date.now() - 86400000,
          elements: [
            {
              id: 's1',
              type: 'text',
              x: 4,
              y: 3,
              w: 42,
              text: 'INSPECTED',
              size: 4,
              font: 'Plus Jakarta Sans',
              align: 'center',
              bold: true,
              invert: true,
            },
            {
              id: 's2',
              type: 'counter',
              x: 4,
              y: 10.5,
              w: 42,
              template: 'LOT #{n} · {date}',
              prefix: '',
              suffix: '',
              start: 100,
              step: 1,
              padWidth: 4,
              size: 2.5,
              font: 'IBM Plex Mono',
              align: 'center',
            },
          ],
        },
        {
          id: 'snip_qr_tag',
          name: 'Asset QR Stamp',
          createdAt: Date.now() - 43200000,
          elements: [
            {
              id: 's3',
              type: 'barcode',
              x: 4,
              y: 4,
              w: 16,
              h: 16,
              data: 'ASSET-6181',
              format: 'qr',
              showText: false,
            },
            {
              id: 's4',
              type: 'counter',
              x: 22,
              y: 6,
              w: 24,
              template: 'ID-{n}',
              prefix: '',
              suffix: '',
              start: 1,
              step: 1,
              padWidth: 4,
              size: 3.4,
              font: 'IBM Plex Mono',
              align: 'left',
              bold: true,
            },
          ],
        },
      ];
    }
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveSnippets(snippets: Snippet[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.snippets, JSON.stringify(snippets));
  } catch {
    // ignore quota errors
  }
}

export function loadJobs(): PrintJob[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.jobs);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveJobs(jobs: PrintJob[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.jobs, JSON.stringify(jobs.slice(0, 40)));
  } catch {
    // ignore quota errors
  }
}

export async function writeClipboardElements(elements: SceneElement[]): Promise<void> {
  const payload = JSON.stringify({ kind: 'fichero_elements', elements });
  try {
    localStorage.setItem(STORAGE_KEYS.clipboard, payload);
  } catch {
    // ignore
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(payload);
    }
  } catch {
    // OS clipboard may be blocked in iframe
  }
}

export async function readClipboardElements(): Promise<SceneElement[] | null> {
  try {
    if (navigator.clipboard?.readText) {
      const text = await navigator.clipboard.readText();
      if (text && text.includes('fichero_elements')) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed.elements) && parsed.elements.length > 0) {
          return parsed.elements;
        }
      }
    }
  } catch {
    // fall back to localStorage cross-tab clipboard
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.clipboard);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.elements) && parsed.elements.length > 0) {
      return parsed.elements;
    }
  } catch {
    // ignore
  }
  return null;
}

export function getClipboardElementCount(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.clipboard);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.elements) ? parsed.elements.length : 0;
  } catch {
    return 0;
  }
}

export function ensureElementIds(scene: LabelScene): LabelScene {
  if (!scene || !Array.isArray(scene.elements)) return scene;
  let changed = false;
  const elements = scene.elements.map((el) => {
    if (el && typeof el.id === 'string' && el.id) return el;
    changed = true;
    return { ...(el as object), id: uid((el as SceneElement)?.type || 'el') } as SceneElement;
  });
  return changed ? { ...scene, elements } : scene;
}

export function loadPersistedScene(): LabelScene {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.scene);
    if (!raw) return createDefaultScene();
    const parsed = JSON.parse(raw);
    if (!parsed?.label?.w || !Array.isArray(parsed?.elements)) return createDefaultScene();
    return ensureElementIds({
      ...createDefaultScene(),
      ...parsed,
      nup: { ...createDefaultScene().nup, ...(parsed.nup || {}) },
    } as LabelScene);
  } catch {
    return createDefaultScene();
  }
}

/** Drop the persisted scene so the next boot (or the caller) gets the built-in default. */
export function resetPersistedScene(): LabelScene {
  try {
    localStorage.removeItem(STORAGE_KEYS.scene);
  } catch {
    // ignore storage errors
  }
  return createDefaultScene();
}

export function persistScene(scene: LabelScene): void {
  try {
    const lean: LabelScene = {
      ...scene,
      elements: scene.elements.map((el) => {
        if (el.type === 'image' && el.asset?.path && el.asset.path.startsWith('assets/images/')) {
          return { ...el, src: `/api/${el.asset.path}` };
        }
        return el;
      }),
    };
    localStorage.setItem(STORAGE_KEYS.scene, JSON.stringify(lean));
  } catch {
    // ignore quota errors when large images are present
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const DEFAULT_NUP = {
  enabled: false,
  cols: 2,
  rows: 2,
  tileW: 24,
  tileH: 18,
  gutterMm: 2,
  cutLines: true,
};

export const BUILTIN_SHEET_PRESETS: Array<import('../types/studio').SheetPreset> = [
  { id: 'sp_50x40', name: 'Shipping 50×40', w: 50, h: 40, density: 6, speed: 3, dither: 'threshold', bleed: false, nup: { ...DEFAULT_NUP }, builtin: true, createdAt: 0 },
  { id: 'sp_50x30', name: 'Compact 50×30', w: 50, h: 30, density: 6, speed: 3, dither: 'threshold', bleed: false, nup: { ...DEFAULT_NUP }, builtin: true, createdAt: 0 },
  { id: 'sp_50x80', name: 'Photo 50×80', w: 50, h: 80, density: 5, speed: 2, dither: 'floyd', bleed: false, nup: { ...DEFAULT_NUP }, builtin: true, createdAt: 0 },
  { id: 'sp_16x40', name: 'Cable 16×40', w: 16, h: 40, density: 7, speed: 3, dither: 'threshold', bleed: false, nup: { ...DEFAULT_NUP }, builtin: true, createdAt: 0 },
];

export function loadSheetPresets(): Array<import('../types/studio').SheetPreset> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.sheetPresets);
    const custom = raw ? JSON.parse(raw) : [];
    const safeCustom = Array.isArray(custom) ? custom.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && !p.builtin) : [];
    return [...BUILTIN_SHEET_PRESETS, ...safeCustom];
  } catch {
    return [...BUILTIN_SHEET_PRESETS];
  }
}

export function saveSheetPresets(presets: Array<import('../types/studio').SheetPreset>): void {
  try {
    const custom = presets.filter((p) => !p.builtin);
    localStorage.setItem(STORAGE_KEYS.sheetPresets, JSON.stringify(custom.slice(0, 40)));
  } catch {
    // ignore quota errors
  }
}
