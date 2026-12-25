import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ROOT_DIR = path.resolve(process.cwd());
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const ASSETS_DIR = path.resolve(DATA_DIR, 'assets');
const IMAGES_DIR = path.resolve(ASSETS_DIR, 'images');
const FONTS_DIR = path.resolve(ASSETS_DIR, 'fonts');
const SCENE_FILE = path.resolve(DATA_DIR, 'scene.json');
const JOBS_FILE = path.resolve(DATA_DIR, 'jobs.json');
const META_FILE = path.resolve(ASSETS_DIR, 'meta.json');

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_FONT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_SCENE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_WIDTH_MM = 50;
const MAX_WIDTH_DOTS = 1648;
const DOTS_PER_MM = MAX_WIDTH_DOTS / MAX_WIDTH_MM;

const SAFE_FILENAME_RE = /^[a-f0-9]{64}\.(png|jpg|jpeg|webp|gif|ttf|otf|woff2)$/;

interface AssetMetaEntry {
  id: string;
  path: string;
  kind: 'image' | 'font';
  originalName: string;
  mimeType: string;
  size: number;
  hash: string;
  ext: string;
  createdAt: number;
}

type AssetMetaMap = Record<string, AssetMetaEntry>;

function ensureStorageDirs(): void {
  fs.mkdirSync(IMAGES_DIR, { recursive: true });
  fs.mkdirSync(FONTS_DIR, { recursive: true });
}

ensureStorageDirs();

function sanitizeOriginalName(raw: unknown, fallback: string): string {
  const str = String(raw || '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  const base = path.basename(str.replace(/\\/g, '/'));
  const cleaned = base.replace(/[^a-zA-Z0-9._\- ]+/g, '_').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned.slice(0, 120);
}

function resolveConfined(baseDir: string, filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\') || filename.includes('\0')) {
    return null;
  }
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function resolveAssetRelativePath(relPath: unknown): { absPath: string; kind: 'image' | 'font'; filename: string } | null {
  if (typeof relPath !== 'string') return null;
  const cleaned = relPath.trim().replace(/^\/+/, '');
  const match = cleaned.match(/^(?:api\/)?assets\/(images|fonts)\/([a-f0-9]{64}\.(?:png|jpg|jpeg|webp|gif|ttf|otf|woff2))$/);
  if (!match) return null;
  const dirKey = match[1];
  const filename = match[2];
  const baseDir = dirKey === 'images' ? IMAGES_DIR : FONTS_DIR;
  const absPath = resolveConfined(baseDir, filename);
  if (!absPath) return null;
  return { absPath, kind: dirKey === 'images' ? 'image' : 'font', filename };
}

function atomicWriteFile(targetPath: string, data: Buffer | string): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.resolve(dir, `.tmp_${crypto.randomBytes(8).toString('hex')}`);
  fs.writeFileSync(tmpPath, data);
  fs.renameSync(tmpPath, targetPath);
}

function readMeta(): AssetMetaMap {
  try {
    if (!fs.existsSync(META_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as AssetMetaMap) : {};
  } catch {
    return {};
  }
}

function writeMeta(meta: AssetMetaMap): void {
  atomicWriteFile(META_FILE, JSON.stringify(meta, null, 2));
}

function sniffImageFormat(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return { ext: 'gif', mime: 'image/gif' };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function sniffFontFormat(buf: Buffer, extHint: string): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // WOFF2: 'wOF2'
  if (buf[0] === 0x77 && buf[1] === 0x4f && buf[2] === 0x46 && buf[3] === 0x32) {
    return { ext: 'woff2', mime: 'font/woff2' };
  }
  // OTF: 'OTTO'
  if (buf[0] === 0x4f && buf[1] === 0x54 && buf[2] === 0x54 && buf[3] === 0x4f) {
    return { ext: 'otf', mime: 'font/otf' };
  }
  // TTF: 0x00010000 or 'true' or 'typ1'
  const sig = buf.subarray(0, 4).toString('ascii');
  if (
    (buf[0] === 0x00 && buf[1] === 0x01 && buf[2] === 0x00 && buf[3] === 0x00) ||
    sig === 'true' ||
    sig === 'typ1'
  ) {
    return { ext: extHint === 'otf' ? 'otf' : 'ttf', mime: extHint === 'otf' ? 'font/otf' : 'font/ttf' };
  }
  return null;
}

function parseUploadPayload(req: Request): { buffer: Buffer; originalName: string } | null {
  if (Buffer.isBuffer(req.body)) {
    const originalName = sanitizeOriginalName(req.headers['x-original-name'], 'upload');
    return { buffer: req.body, originalName };
  }
  const body = req.body as Record<string, unknown> | undefined;
  if (body && typeof body.dataBase64 === 'string') {
    const raw = body.dataBase64.trim();
    const commaIdx = raw.indexOf(',');
    const b64 = commaIdx !== -1 && raw.startsWith('data:') ? raw.slice(commaIdx + 1) : raw;
    if (!b64) return null;
    try {
      const buffer = Buffer.from(b64, 'base64');
      const originalName = sanitizeOriginalName(body.originalName, 'upload');
      return { buffer, originalName };
    } catch {
      return null;
    }
  }
  return null;
}

function readSceneFromDisk(): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(SCENE_FILE)) return null;
    return JSON.parse(fs.readFileSync(SCENE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function collectReferencedAssetIds(scene: Record<string, unknown> | null): Set<string> {
  const refs = new Set<string>();
  if (!scene || !Array.isArray(scene.elements)) return refs;
  for (const rawEl of scene.elements) {
    if (!rawEl || typeof rawEl !== 'object') continue;
    const el = rawEl as Record<string, unknown>;
    const asset = el.asset as Record<string, unknown> | undefined;
    if (asset && typeof asset.id === 'string' && /^[a-f0-9]{64}$/.test(asset.id)) {
      refs.add(asset.id);
    }
    if (asset && typeof asset.path === 'string') {
      const r = resolveAssetRelativePath(asset.path);
      if (r) refs.add(r.filename.slice(0, 64));
    }
    const font = el.font as Record<string, unknown> | undefined;
    if (font && typeof font.assetId === 'string' && /^[a-f0-9]{64}$/.test(font.assetId)) {
      refs.add(font.assetId);
    }
    const mdStyles = el.styles as Record<string, unknown> | undefined;
    if (mdStyles && typeof mdStyles.elements === 'object' && mdStyles.elements) {
      const els = mdStyles.elements as Record<string, unknown>;
      for (const roleVal of Object.values(els)) {
        if (roleVal && typeof roleVal === 'object') {
          const roleFont = (roleVal as Record<string, unknown>).font as Record<string, unknown> | undefined;
          if (roleFont && typeof roleFont.assetId === 'string' && /^[a-f0-9]{64}$/.test(roleFont.assetId)) {
            refs.add(roleFont.assetId);
          }
        }
      }
    }
  }
  return refs;
}

function checkMissingAssetsInScene(scene: Record<string, unknown> | null): Array<{ elementId: string; field: string; assetId?: string; path?: string; kind: string }> {
  const missing: Array<{ elementId: string; field: string; assetId?: string; path?: string; kind: string }> = [];
  if (!scene || !Array.isArray(scene.elements)) return missing;

  for (const rawEl of scene.elements) {
    if (!rawEl || typeof rawEl !== 'object') continue;
    const el = rawEl as Record<string, unknown>;
    const elementId = typeof el.id === 'string' ? el.id : 'unknown';

    const asset = el.asset as Record<string, unknown> | undefined;
    if (asset && typeof asset.path === 'string' && asset.kind !== 'markdown' && asset.kind !== 'svg') {
      const resolved = resolveAssetRelativePath(asset.path);
      if (!resolved || !fs.existsSync(resolved.absPath)) {
        missing.push({
          elementId,
          field: 'asset',
          assetId: typeof asset.id === 'string' ? asset.id : undefined,
          path: asset.path,
          kind: String(asset.kind || 'image'),
        });
      }
    }

    const font = el.font as Record<string, unknown> | undefined;
    if (font && typeof font.path === 'string' && font.path) {
      const resolved = resolveAssetRelativePath(font.path);
      if (!resolved || !fs.existsSync(resolved.absPath)) {
        missing.push({
          elementId,
          field: 'font',
          assetId: typeof font.assetId === 'string' ? font.assetId : undefined,
          path: font.path,
          kind: 'font',
        });
      }
    }
  }
  return missing;
}

function stripEmbeddedImageBlobsForDisk(scene: Record<string, unknown>): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(scene)) as Record<string, unknown>;
  if (!Array.isArray(copy.elements)) return copy;
  copy.elements = copy.elements.map((rawEl) => {
    if (!rawEl || typeof rawEl !== 'object') return rawEl;
    const el = rawEl as Record<string, unknown>;
    // Keep scene JSON lean by removing huge base64 data URLs when backed by a managed server asset
    if (el.type === 'image') {
      const asset = el.asset as Record<string, unknown> | undefined;
      if (asset && typeof asset.path === 'string' && asset.path.startsWith('assets/images/')) {
        el.src = `/api/${asset.path}`;
      }
    }
    return el;
  });
  return copy;
}

function mimeForExt(ext: string): string {
  switch (ext) {
    case 'png': return 'image/png';
    case 'jpg':
    case 'jpeg': return 'image/jpeg';
    case 'webp': return 'image/webp';
    case 'gif': return 'image/gif';
    case 'woff2': return 'font/woff2';
    case 'otf': return 'font/otf';
    case 'ttf': return 'font/ttf';
    default: return 'application/octet-stream';
  }
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use(express.json({ limit: '14mb' }));

  // Raw binary upload support for images and fonts
  app.use(
    ['/api/assets/image', '/api/assets/font'],
    express.raw({
      type: ['image/*', 'font/*', 'application/octet-stream', 'application/x-font-ttf', 'application/font-woff2'],
      limit: '10mb',
    })
  );

  // POST /api/assets/image — Validate, deduplicate (SHA-256), and persist raster image on disk
  app.post('/api/assets/image', (req: Request, res: Response) => {
    const parsed = parseUploadPayload(req);
    if (!parsed || parsed.buffer.length === 0) {
      res.status(400).json({ error: 'Empty or invalid image payload.' });
      return;
    }
    if (parsed.buffer.length > MAX_IMAGE_BYTES) {
      res.status(413).json({ error: 'Image exceeds the 8 MB server upload limit.' });
      return;
    }
    const fmt = sniffImageFormat(parsed.buffer);
    if (!fmt) {
      res.status(415).json({ error: 'Unsupported image format. Upload a valid PNG, JPEG, WebP, or GIF file.' });
      return;
    }

    const hash = crypto.createHash('sha256').update(parsed.buffer).digest('hex');
    const filename = `${hash}.${fmt.ext}`;
    const targetPath = resolveConfined(IMAGES_DIR, filename);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid target path.' });
      return;
    }

    const deduplicated = fs.existsSync(targetPath);
    if (!deduplicated) {
      atomicWriteFile(targetPath, parsed.buffer);
    }

    const relPath = `assets/images/${filename}`;
    const meta = readMeta();
    const entry: AssetMetaEntry = {
      id: hash,
      path: relPath,
      kind: 'image',
      originalName: parsed.originalName,
      mimeType: fmt.mime,
      size: parsed.buffer.length,
      hash,
      ext: fmt.ext,
      createdAt: meta[hash]?.createdAt || Date.now(),
    };
    meta[hash] = entry;
    writeMeta(meta);

    res.status(deduplicated ? 200 : 201).json({
      id: entry.id,
      path: entry.path,
      url: `/api/${entry.path}`,
      originalName: entry.originalName,
      hash: entry.hash,
      kind: 'image',
      mimeType: entry.mimeType,
      size: entry.size,
      deduplicated,
    });
  });

  // POST /api/assets/font — Validate, deduplicate (SHA-256), and persist font (.ttf/.otf/.woff2)
  app.post('/api/assets/font', (req: Request, res: Response) => {
    const parsed = parseUploadPayload(req);
    if (!parsed || parsed.buffer.length === 0) {
      res.status(400).json({ error: 'Empty or invalid font payload.' });
      return;
    }
    if (parsed.buffer.length > MAX_FONT_BYTES) {
      res.status(413).json({ error: 'Font exceeds the 5 MB server upload limit.' });
      return;
    }
    const extHint = path.extname(parsed.originalName).toLowerCase().replace(/^\./, '');
    if (!['ttf', 'otf', 'woff2'].includes(extHint)) {
      res.status(415).json({ error: 'Unsupported font extension. Upload a .ttf, .otf, or .woff2 file.' });
      return;
    }
    const fmt = sniffFontFormat(parsed.buffer, extHint);
    if (!fmt) {
      res.status(415).json({ error: 'Invalid font file header. File must be a valid TTF, OTF, or WOFF2 font.' });
      return;
    }

    const hash = crypto.createHash('sha256').update(parsed.buffer).digest('hex');
    const filename = `${hash}.${fmt.ext}`;
    const targetPath = resolveConfined(FONTS_DIR, filename);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid target path.' });
      return;
    }

    const deduplicated = fs.existsSync(targetPath);
    if (!deduplicated) {
      atomicWriteFile(targetPath, parsed.buffer);
    }

    const relPath = `assets/fonts/${filename}`;
    const meta = readMeta();
    const entry: AssetMetaEntry = {
      id: hash,
      path: relPath,
      kind: 'font',
      originalName: parsed.originalName,
      mimeType: fmt.mime,
      size: parsed.buffer.length,
      hash,
      ext: fmt.ext,
      createdAt: meta[hash]?.createdAt || Date.now(),
    };
    meta[hash] = entry;
    writeMeta(meta);

    res.status(deduplicated ? 200 : 201).json({
      id: entry.id,
      path: entry.path,
      url: `/api/${entry.path}`,
      originalName: entry.originalName,
      hash: entry.hash,
      kind: 'font',
      mimeType: entry.mimeType,
      size: entry.size,
      deduplicated,
    });
  });

  // GET /api/assets/:kind/:filename — Serve managed asset strictly confined to base directory
  app.get('/api/assets/:kind/:filename', (req: Request, res: Response) => {
    const kind = String(req.params.kind || '');
    const filename = String(req.params.filename || '');
    if (kind !== 'images' && kind !== 'fonts') {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    if (!SAFE_FILENAME_RE.test(filename)) {
      res.status(400).json({ error: 'Invalid asset filename' });
      return;
    }
    const baseDir = kind === 'images' ? IMAGES_DIR : FONTS_DIR;
    const absPath = resolveConfined(baseDir, filename);
    if (!absPath || !fs.existsSync(absPath)) {
      res.status(404).json({ error: 'Asset not found on disk' });
      return;
    }
    const ext = path.extname(filename).toLowerCase().replace(/^\./, '');
    res.setHeader('Content-Type', mimeForExt(ext));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    fs.createReadStream(absPath).pipe(res);
  });

  // GET /api/assets — List stored assets with reference counts against active scene
  app.get('/api/assets', (_req: Request, res: Response) => {
    ensureStorageDirs();
    const meta = readMeta();
    const scene = readSceneFromDisk();
    const refs = collectReferencedAssetIds(scene);
    const items: Array<AssetMetaEntry & { url: string; referenced: boolean }> = [];

    for (const dirInfo of [
      { dir: IMAGES_DIR, kind: 'image' as const, folder: 'images' },
      { dir: FONTS_DIR, kind: 'font' as const, folder: 'fonts' },
    ]) {
      for (const file of fs.readdirSync(dirInfo.dir)) {
        if (!SAFE_FILENAME_RE.test(file)) continue;
        const abs = resolveConfined(dirInfo.dir, file);
        if (!abs) continue;
        const stat = fs.statSync(abs);
        const hash = file.slice(0, 64);
        const ext = path.extname(file).slice(1);
        const m = meta[hash];
        items.push({
          id: hash,
          path: `assets/${dirInfo.folder}/${file}`,
          url: `/api/assets/${dirInfo.folder}/${file}`,
          kind: dirInfo.kind,
          originalName: m?.originalName || file,
          mimeType: m?.mimeType || mimeForExt(ext),
          size: stat.size,
          hash,
          ext,
          createdAt: m?.createdAt || stat.mtimeMs,
          referenced: refs.has(hash),
        });
      }
    }

    items.sort((a, b) => b.createdAt - a.createdAt);
    res.json({
      assets: items,
      totalBytes: items.reduce((sum, i) => sum + i.size, 0),
      unreferencedCount: items.filter((i) => !i.referenced).length,
    });
  });

  // POST /api/assets/gc — Garbage-collect unreferenced assets on disk
  app.post('/api/assets/gc', (req: Request, res: Response) => {
    ensureStorageDirs();
    const body = req.body as Record<string, unknown> | undefined;
    const extraRefs = new Set<string>();
    if (body && Array.isArray(body.keepIds)) {
      for (const id of body.keepIds) {
        if (typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)) extraRefs.add(id);
      }
    }
    const sceneRefs = collectReferencedAssetIds(readSceneFromDisk());
    const active = new Set<string>([...sceneRefs, ...extraRefs]);
    const meta = readMeta();
    let deleted = 0;
    let freedBytes = 0;

    for (const dir of [IMAGES_DIR, FONTS_DIR]) {
      for (const file of fs.readdirSync(dir)) {
        if (!SAFE_FILENAME_RE.test(file)) continue;
        const hash = file.slice(0, 64);
        if (active.has(hash)) continue;
        const abs = resolveConfined(dir, file);
        if (!abs || !fs.existsSync(abs)) continue;
        const stat = fs.statSync(abs);
        fs.unlinkSync(abs);
        delete meta[hash];
        deleted++;
        freedBytes += stat.size;
      }
    }

    writeMeta(meta);
    res.json({ deleted, freedBytes });
  });

  // GET /api/scene — Load persisted scene JSON and report missing asset references
  app.get('/api/scene', (_req: Request, res: Response) => {
    const scene = readSceneFromDisk();
    if (!scene) {
      res.json({ scene: null, missingAssets: [] });
      return;
    }
    const missingAssets = checkMissingAssetsInScene(scene);
    res.json({ scene, missingAssets });
  });

  // PUT /api/scene — Save scene elements JSON referencing managed asset paths (no giant base64 blobs)
  app.put('/api/scene', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const scene = (body?.scene ?? body) as Record<string, unknown> | undefined;
    if (!scene || typeof scene !== 'object' || !Array.isArray(scene.elements) || !scene.label) {
      res.status(400).json({ error: 'Invalid scene JSON payload.' });
      return;
    }
    const cleaned = stripEmbeddedImageBlobsForDisk(scene);
    const json = JSON.stringify(cleaned);
    if (Buffer.byteLength(json, 'utf8') > MAX_SCENE_BYTES) {
      res.status(413).json({ error: 'Scene JSON exceeds 4 MB limit. Upload large images via /api/assets/image.' });
      return;
    }
    atomicWriteFile(SCENE_FILE, json);
    const missingAssets = checkMissingAssetsInScene(cleaned);
    const elementCount = Array.isArray(cleaned.elements) ? cleaned.elements.length : 0;
    res.json({ ok: true, savedAt: Date.now(), elementCount, missingAssets });
  });

  // POST /api/preview — Validate scene & resolve server-stored asset paths for single-renderer parity
  app.post('/api/preview', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const scene = body?.scene as Record<string, unknown> | undefined;
    const seq = typeof body?.previewSeq === 'number' ? body.previewSeq : 0;
    if (!scene || typeof scene !== 'object' || !scene.label || typeof scene.label !== 'object') {
      res.status(400).json({ error: 'Invalid scene payload.' });
      return;
    }
    const label = scene.label as Record<string, unknown>;
    const wMm = Math.max(10, Math.min(MAX_WIDTH_MM, Number(label.w) || 50));
    const hMm = Math.max(10, Math.min(200, Number(label.h) || 40));
    const missingAssets = checkMissingAssetsInScene(scene);

    res.json({
      ok: true,
      previewSeq: seq,
      widthMm: wMm,
      heightMm: hMm,
      widthDots: Math.min(MAX_WIDTH_DOTS, Math.round(wMm * DOTS_PER_MM)),
      heightDots: Math.round(hMm * DOTS_PER_MM),
      dotsPerMm: DOTS_PER_MM,
      elementCount: Array.isArray(scene.elements) ? scene.elements.length : 0,
      missingAssets,
      resolvedAt: Date.now(),
    });
  });

  // POST /api/print — Stage print payload check & record job history on disk
  app.post('/api/print', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const scene = body?.scene as Record<string, unknown> | undefined;
    if (!scene || typeof scene !== 'object' || !scene.label) {
      res.status(400).json({ error: 'Invalid scene payload.' });
      return;
    }
    const missingAssets = checkMissingAssetsInScene(scene);
    const label = scene.label as Record<string, unknown>;
    const wMm = Math.max(10, Math.min(MAX_WIDTH_MM, Number(label.w) || 50));
    const hMm = Math.max(10, Math.min(200, Number(label.h) || 40));
    const jobId = `srv_${crypto.randomBytes(6).toString('hex')}`;
    const record = {
      id: jobId,
      timestamp: Date.now(),
      copies: Math.max(1, Math.min(500, Number(body?.copies) || 1)),
      mode: String(body?.mode || 'single'),
      widthDots: Math.min(MAX_WIDTH_DOTS, Math.round(wMm * DOTS_PER_MM)),
      heightDots: Math.round(hMm * DOTS_PER_MM),
      missingAssets,
    };

    try {
      const existing = fs.existsSync(JOBS_FILE) ? JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8')) : [];
      const next = [record, ...(Array.isArray(existing) ? existing : [])].slice(0, 50);
      atomicWriteFile(JOBS_FILE, JSON.stringify(next, null, 2));
    } catch {
      // non-fatal job log
    }

    res.json({ ok: true, ...record });
  });

  // Mount Vite middlewares in development, static dist/ in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Fichero Studio server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start Fichero Studio server:', err);
  process.exit(1);
});
