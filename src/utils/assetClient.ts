import type { AssetRef, LabelScene, MissingAssetFlag, ServerAssetRecord } from '../types/studio';

const loadedFonts = new Set<string>();

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadImageAsset(file: File): Promise<{
  asset: AssetRef;
  url: string;
  dataUrl: string;
  naturalW: number;
  naturalH: number;
  deduplicated: boolean;
}> {
  if (file.size === 0) throw new Error('Image file is empty.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Image exceeds the 8 MB upload limit.');

  const dataUrl = await fileToDataUrl(file);
  const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
    img.onerror = () => reject(new Error('Unsupported or corrupt image file.'));
    img.src = dataUrl;
  });

  const resp = await fetch('/api/assets/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      originalName: file.name,
      mimeType: file.type,
      dataBase64: dataUrl,
    }),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data?.error || `Upload failed (HTTP ${resp.status})`);

  return {
    asset: {
      id: data.id,
      path: data.path,
      originalName: data.originalName,
      kind: 'image',
      hash: data.hash,
      fallback: 'placeholder',
    },
    url: data.url,
    dataUrl,
    naturalW: dims.w,
    naturalH: dims.h,
    deduplicated: Boolean(data.deduplicated),
  };
}

export async function uploadFontAsset(file: File): Promise<{
  asset: AssetRef;
  familyName: string;
  url: string;
  deduplicated: boolean;
}> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.ttf') && !lower.endsWith('.otf') && !lower.endsWith('.woff2')) {
    throw new Error('Only .ttf, .otf, or .woff2 font files are supported.');
  }
  if (file.size === 0) throw new Error('Font file is empty.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Font exceeds the 5 MB upload limit.');

  const dataUrl = await fileToDataUrl(file);
  const resp = await fetch('/api/assets/font', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      originalName: file.name,
      mimeType: file.type,
      dataBase64: dataUrl,
    }),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data?.error || `Font upload failed (HTTP ${resp.status})`);

  const familyName = file.name
    .replace(/\.(ttf|otf|woff2)$/i, '')
    .replace(/[^a-zA-Z0-9\- ]+/g, ' ')
    .trim()
    .slice(0, 48) || `Font_${String(data.id).slice(0, 6)}`;

  await registerUploadedFontFace(familyName, data.url);

  return {
    asset: {
      id: data.id,
      path: data.path,
      originalName: data.originalName,
      kind: 'font',
      hash: data.hash,
      fallback: 'Plus Jakarta Sans',
    },
    familyName,
    url: data.url,
    deduplicated: Boolean(data.deduplicated),
  };
}

export async function registerUploadedFontFace(familyName: string, url: string): Promise<boolean> {
  const key = `${familyName}::${url}`;
  if (loadedFonts.has(key)) return true;
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return false;
  try {
    const face = new FontFace(familyName, `url("${url}")`);
    const loaded = await face.load();
    document.fonts.add(loaded);
    loadedFonts.add(key);
    return true;
  } catch {
    return false;
  }
}

export async function fetchServerAssets(): Promise<{
  assets: ServerAssetRecord[];
  totalBytes: number;
  unreferencedCount: number;
}> {
  const resp = await fetch('/api/assets');
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

export async function runAssetGc(keepIds: string[] = []): Promise<{ deleted: number; freedBytes: number }> {
  const resp = await fetch('/api/assets/gc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keepIds }),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

export async function loadServerScene(): Promise<{
  scene: LabelScene | null;
  missingAssets: MissingAssetFlag[];
}> {
  const resp = await fetch('/api/scene');
  if (!resp.ok) return { scene: null, missingAssets: [] };
  return resp.json();
}

export async function saveServerScene(scene: LabelScene): Promise<{
  ok: boolean;
  missingAssets: MissingAssetFlag[];
}> {
  const resp = await fetch('/api/scene', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scene }),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

export async function requestServerPreview(
  scene: LabelScene,
  previewSeq: number,
  signal: AbortSignal
): Promise<{
  ok: boolean;
  previewSeq: number;
  missingAssets: MissingAssetFlag[];
  widthDots: number;
  heightDots: number;
}> {
  const resp = await fetch('/api/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scene, previewSeq }),
    signal,
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}
