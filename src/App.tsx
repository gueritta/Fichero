import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Undo2,
  Redo2,
  Grid,
  Lock,
  Unlock,
  ZoomIn,
  ZoomOut,
  ClipboardCopy,
  ClipboardPaste,
  Printer,
  WifiOff,
  Battery,
  Maximize2,
  Plus,
  Bookmark,
  X,
  PanelRightOpen,
  PanelRightClose,
  FileSpreadsheet,
  Ban,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react';
import {
  DOTS_PER_MM,
  FontRef,
  HistoryNode,
  ImageElement,
  ImageToolTab,
  InspectorTab,
  LabelScene,
  MarkdownElement,
  MissingAssetFlag,
  PrinterStatus,
  PrintJob,
  SceneElement,
  SCREEN_PX_PER_MM,
  ServerAssetRecord,
  SheetPreset,
  Snippet,
  SvgElement,
  TopPanelTab,
} from './types/studio';
import {
  clearImageCacheFor,
  computeTrimmedHeightMm,
  encodeGsV0,
  makeThumbnailDataUrl,
  renderScene,
} from './engine/thermalEngine';
import { DEFAULT_CURVE } from './engine/curveMath';
import { generateSamplePhotoDataUrl } from './engine/sampleAssets';
import {
  clamp,
  createDefaultPrinterStatus,
  downloadBlob,
  ensureElementIds,
  getClipboardElementCount,
  loadJobs,
  loadPersistedScene,
  resetPersistedScene,
  loadSheetPresets,
  loadSnippets,
  persistScene,
  readClipboardElements,
  round1,
  saveJobs,
  saveSheetPresets,
  saveSnippets,
  STORAGE_KEYS,
  uid,
  writeClipboardElements,
} from './utils/storage';
import {
  fetchServerAssets,
  loadServerScene,
  registerUploadedFontFace,
  requestServerPreview,
  runAssetGc,
  saveServerScene,
  uploadFontAsset,
  uploadImageAsset,
} from './utils/assetClient';
import {
  buildDensityPacketHex,
  buildGsV0HeaderHex,
  buildSpeedPacketHex,
  CLI_HELP_LINES,
  estimateInkCoveragePct,
  formatHex,
  type PacketTelemetry,
  type StudioLogEntry,
  type StudioLogLevel,
  type StudioLogSource,
  tokenizeCommand,
} from './utils/studioLog';
import { SAMPLE_SVG_MARKUP, sanitizeSvgMarkup } from './utils/svgSanitizer';
import { BUILTIN_PRESETS, cloneStyleConfig } from './markdown/themes';
import { AddPalette } from './components/AddPalette';
import { SheetSetupPanel } from './components/SheetSetupPanel';
import { SnippetsPanel } from './components/SnippetsPanel';
import { BottomPanel } from './components/BottomPanel';
import { TopPanel } from './components/TopPanel';
import { LabelStage, MAX_ZOOM, MIN_ZOOM } from './components/LabelStage';
import { InspectorPanel } from './components/InspectorPanel';
import { PrintReviewModal } from './components/PrintReviewModal';
import { PrinterInfoModal } from './components/PrinterInfoModal';
import { printerClient } from './utils/printerClient';

export default function App() {
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.inspectorOpen);
      return saved === null ? false : saved === 'true';
    } catch {
      return false;
    }
  });
  const [inspectorPinned, setInspectorPinned] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.inspectorPinned) === 'true';
    } catch {
      return false;
    }
  });
  const [clipboardCount, setClipboardCount] = useState<number>(() => getClipboardElementCount());
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 : false
  );
  const [scene, setScene] = useState<LabelScene>(() => loadPersistedScene());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [leftRailTab, setLeftRailTab] = useState<'sheet' | 'add' | 'snippets' | null>(null);
  const [sheetPresets, setSheetPresets] = useState<SheetPreset[]>(() => loadSheetPresets());
  const [imageToolTab, setImageToolTab] = useState<ImageToolTab>('adjust');

  // Shared Inspector / Layers menu tab (desktop right panel & mobile bottom sheet)
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.inspectorTab) === 'layers' ? 'layers' : 'inspector';
    } catch {
      return 'inspector';
    }
  });

  // Mobile Bottom Sheet (Inspector | Layers)
  const [bottomOpen, setBottomOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.bottomPanelOpen) === 'true';
    } catch {
      return false;
    }
  });
  const [bottomHeight, setBottomHeight] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(STORAGE_KEYS.bottomPanelHeight));
      return Number.isFinite(n) && n >= 150 && n <= 560 ? n : 300;
    } catch {
      return 300;
    }
  });
  const [bottomExpandedMobile, setBottomExpandedMobile] = useState(false);

  // Device Top Panel (History | Queue | Terminal) toggled by clicking device name
  const [topPanelOpen, setTopPanelOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.topPanelOpen) === 'true';
    } catch {
      return false;
    }
  });
  const [topPanelTab, setTopPanelTab] = useState<TopPanelTab>(() => {
    try {
      const v = localStorage.getItem(STORAGE_KEYS.topPanelTab);
      return v === 'history' || v === 'queue' || v === 'terminal' ? v : 'queue';
    } catch {
      return 'queue';
    }
  });
  const [topPanelHeight, setTopPanelHeight] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(STORAGE_KEYS.topPanelHeight));
      return Number.isFinite(n) && n >= 130 && n <= 560 ? n : 220;
    } catch {
      return 220;
    }
  });
  const [topPanelExpandedMobile, setTopPanelExpandedMobile] = useState(false);

  const [logs, setLogs] = useState<StudioLogEntry[]>(() => [
    {
      id: uid('log'),
      ts: Date.now(),
      level: 'info',
      source: 'engine',
      message: 'Fichero Studio ready',
      detail: '32.96 dots/mm · max 50 mm (1648 dots)',
    },
  ]);
  const [unreadTerminalAlert, setUnreadTerminalAlert] = useState(false);
  const [packetTelemetry, setPacketTelemetry] = useState<PacketTelemetry | null>(null);
  const [cliHistory, setCliHistory] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.terminalHistory);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
    } catch {
      return [];
    }
  });

  const [zoom, setZoom] = useState<number>(1.2);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 40, y: 40 });
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [lockDrag, setLockDrag] = useState<boolean>(false);
  const [cropMode, setCropMode] = useState<boolean>(false);
  const [eraserMode, setEraserMode] = useState<boolean>(false);
  const [eraserSizePx, setEraserSizePx] = useState<number>(16);
  const [eraserRestore, setEraserRestore] = useState<boolean>(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // FR-16 authoritative 1-bit ink preview + FR-20 live histogram + server asset sync
  const [inkCanvas, setInkCanvas] = useState<HTMLCanvasElement | null>(null);
  const [selectedHistogram, setSelectedHistogram] = useState<number[] | undefined>(undefined);
  const [elementWarnings, setElementWarnings] = useState<Record<string, string[]>>({});
  const [serverAssets, setServerAssets] = useState<ServerAssetRecord[]>([]);
  const [unreferencedAssetCount, setUnreferencedAssetCount] = useState<number>(0);
  const [missingAssets, setMissingAssets] = useState<MissingAssetFlag[]>([]);
  const previewSeqRef = useRef(0);
  const previewTimerRef = useRef<number | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const serverSaveTimerRef = useRef<number | null>(null);
  const serverHydratedRef = useRef(false);

  // FR-5 Branch-safe history tree
  const [historyNodes, setHistoryNodes] = useState<HistoryNode[]>([]);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);

  // FR-9 Snippets & FR-14 Print Jobs
  const [snippets, setSnippets] = useState<Snippet[]>(() => loadSnippets());
  const [jobs, setJobs] = useState<PrintJob[]>(() => loadJobs());

  // FR-3 / FR-15 Live Printer Bridge status
  const [printer, setPrinter] = useState<PrinterStatus>(() => createDefaultPrinterStatus());
  const [printerModalOpen, setPrinterModalOpen] = useState(false);

  // FR-7 Print Review confirmation modal
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewInitialMode, setReviewInitialMode] = useState<'label' | 'divide'>('label');

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const fitZoomToStage = useCallback(() => {
    const el = stageRef.current;
    const vw = el?.clientWidth || window.innerWidth;
    const vh = el?.clientHeight || window.innerHeight - 160;
    const padX = vw < 640 ? 48 : 96;
    const padY = vh < 380 ? 52 : 96;
    const availW = Math.max(80, vw - padX);
    const availH = Math.max(80, vh - padY);
    const labelW = scene.nup.enabled
      ? Math.min(50, scene.nup.cols * scene.nup.tileW + Math.max(0, scene.nup.cols - 1) * scene.nup.gutterMm)
      : scene.label.w;
    const labelH = scene.nup.enabled
      ? Math.min(200, scene.nup.rows * scene.nup.tileH + Math.max(0, scene.nup.rows - 1) * scene.nup.gutterMm)
      : scene.label.h;
    const sheetW = Math.max(1, labelW * SCREEN_PX_PER_MM);
    const sheetH = Math.max(1, labelH * SCREEN_PX_PER_MM);
    const best = Math.round(clamp(Math.min(availW / sheetW, availH / sheetH), MIN_ZOOM, MAX_ZOOM) * 100) / 100;
    setZoom(best);
    setPan({
      x: Math.round((vw - sheetW * best) / 2),
      y: Math.round((vh - sheetH * best) / 2),
    });
  }, [scene.label.w, scene.label.h, scene.nup]);

  const handleZoomPanChange = useCallback((nextZ: number, nextPan: { x: number; y: number }) => {
    setZoom(nextZ);
    setPan(nextPan);
  }, []);

  const zoomUtilityTo = useCallback(
    (nextZoom: number) => {
      const el = stageRef.current;
      const vw = el?.clientWidth || window.innerWidth;
      const vh = el?.clientHeight || window.innerHeight - 160;
      const cx = vw / 2;
      const cy = vh / 2;
      const clampedZ = Math.round(clamp(nextZoom, MIN_ZOOM, MAX_ZOOM) * 1000) / 1000;
      setPan((prevPan) => {
        const sheetX = (cx - prevPan.x) / zoom;
        const sheetY = (cy - prevPan.y) / zoom;
        return {
          x: cx - sheetX * clampedZ,
          y: cy - sheetY * clampedZ,
        };
      });
      setZoom(clampedZ);
    },
    [zoom]
  );

  // Track narrow viewport breakpoint + auto-fit canvas once on mount
  useEffect(() => {
    const onResize = () => setIsNarrowViewport(window.innerWidth < 900);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.clipboard) setClipboardCount(getClipboardElementCount());
    };
    const onFocus = () => setClipboardCount(getClipboardElementCount());
    window.addEventListener('resize', onResize);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    const rafId = window.requestAnimationFrame(() => fitZoomToStage());
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
      window.cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const appendLog = useCallback(
    (level: StudioLogLevel, source: StudioLogSource, message: string, detail?: string) => {
      setLogs((prev) => {
        const next = [...prev, { id: uid('log'), ts: Date.now(), level, source, message, detail }];
        return next.length > 300 ? next.slice(next.length - 300) : next;
      });
      if ((level === 'error' || level === 'warn') && !(topPanelOpen && topPanelTab === 'terminal')) {
        setUnreadTerminalAlert(true);
      }
    },
    [topPanelOpen, topPanelTab]
  );

  // Persist right inspector & unified bottom panel state
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.inspectorOpen, String(inspectorOpen));
    } catch {
      // ignore
    }
  }, [inspectorOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.inspectorTab, inspectorTab);
    } catch {
      // ignore
    }
  }, [inspectorTab]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.bottomPanelOpen, String(bottomOpen));
    } catch {
      // ignore
    }
  }, [bottomOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.bottomPanelHeight, String(bottomHeight));
    } catch {
      // ignore
    }
  }, [bottomHeight]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.topPanelOpen, String(topPanelOpen));
    } catch {
      // ignore
    }
    if (topPanelOpen && topPanelTab === 'terminal') setUnreadTerminalAlert(false);
  }, [topPanelOpen, topPanelTab]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.topPanelTab, topPanelTab);
    } catch {
      // ignore
    }
  }, [topPanelTab]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.topPanelHeight, String(topPanelHeight));
    } catch {
      // ignore
    }
  }, [topPanelHeight]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.inspectorPinned, String(inspectorPinned));
    } catch {
      // ignore
    }
  }, [inspectorPinned]);

  // Canvas-first selection rule: auto-open on select; on deselect, auto-close unless pinned (or viewing Layers)
  const handleSelectElement = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      if (id) {
        setInspectorOpen(true);
        if (typeof window !== 'undefined' && window.innerWidth < 900) {
          setBottomOpen(true);
          if (inspectorTab !== 'layers') setInspectorTab('inspector');
        }
      } else if (!inspectorPinned && inspectorTab !== 'layers') {
        setInspectorOpen(false);
      }
    },
    [inspectorPinned, inspectorTab]
  );

  // Device Top Panel toggle (History | Queue | Terminal)
  const handleToggleDevicePanel = useCallback(
    (target?: TopPanelTab) => {
      if (!target) {
        setTopPanelOpen((v) => {
          if (v) setTopPanelExpandedMobile(false);
          return !v;
        });
        return;
      }
      if (topPanelOpen && topPanelTab === target) {
        setTopPanelOpen(false);
        setTopPanelExpandedMobile(false);
      } else {
        setTopPanelOpen(true);
        setTopPanelTab(target);
      }
    },
    [topPanelOpen, topPanelTab]
  );

  const refreshServerAssets = useCallback(async () => {
    try {
      const data = await fetchServerAssets();
      setServerAssets(data.assets);
      setUnreferencedAssetCount(data.unreferencedCount);
      for (const a of data.assets) {
        if (a.kind === 'font') {
          const fam = a.originalName.replace(/\.(ttf|otf|woff2)$/i, '').replace(/[^a-zA-Z0-9\- ]+/g, ' ').trim();
          if (fam) void registerUploadedFontFace(fam, a.url);
        }
      }
    } catch {
      // offline/transient
    }
  }, []);

  // Hydrate scene & stored fonts/assets from Express server once on boot
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ scene: srvScene, missingAssets: missing }] = await Promise.all([
          loadServerScene(),
          refreshServerAssets(),
        ]);
        if (!active) return;
        if (srvScene && srvScene.label?.w && Array.isArray(srvScene.elements)) {
          setScene(ensureElementIds(srvScene));
        }
        if (missing?.length) setMissingAssets(missing);
      } catch {
        // stay on localStorage scene
      } finally {
        serverHydratedRef.current = true;
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshServerAssets]);

  // Persist scene to localStorage + debounced server JSON sync
  useEffect(() => {
    persistScene(scene);
    if (!serverHydratedRef.current) return;
    if (serverSaveTimerRef.current) window.clearTimeout(serverSaveTimerRef.current);
    serverSaveTimerRef.current = window.setTimeout(() => {
      saveServerScene(scene)
        .then((res) => {
          if (Array.isArray(res.missingAssets)) setMissingAssets(res.missingAssets);
        })
        .catch(() => {
          // ignore transient sync error
        });
    }, 450);
    return () => {
      if (serverSaveTimerRef.current) window.clearTimeout(serverSaveTimerRef.current);
    };
  }, [scene]);

  // Seed initial history snapshot once
  useEffect(() => {
    if (historyNodes.length === 0) {
      const id = uid('h');
      const node: HistoryNode = {
        id,
        parentId: null,
        label: 'Initial label',
        timestamp: Date.now(),
        elementsJson: JSON.stringify(scene.elements),
        labelW: scene.label.w,
        labelH: scene.label.h,
        thumbUrl: null,
      };
      setHistoryNodes([node]);
      setActiveHistoryId(id);
      undoStackRef.current = [id];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push branch-safe history snapshot (FR-5)
  const pushHistory = useCallback(
    (nextScene: LabelScene, label: string, thumbUrl: string | null = null) => {
      const id = uid('h');
      const node: HistoryNode = {
        id,
        parentId: activeHistoryId,
        label,
        timestamp: Date.now(),
        elementsJson: JSON.stringify(nextScene.elements),
        labelW: nextScene.label.w,
        labelH: nextScene.label.h,
        thumbUrl,
      };
      setHistoryNodes((prev) => {
        const next = [...prev, node];
        return next.length > 60 ? next.slice(next.length - 60) : next;
      });
      setActiveHistoryId(id);
      undoStackRef.current.push(id);
      if (undoStackRef.current.length > 60) undoStackRef.current.shift();
      redoStackRef.current = [];
    },
    [activeHistoryId]
  );

  // FR-16 Shared debounced 1-bit thermal preview pipeline with AbortController + previewSeq
  useEffect(() => {
    if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    const delay = cropMode || eraserMode ? 120 : 65;
    previewTimerRef.current = window.setTimeout(async () => {
      previewAbortRef.current?.abort();
      const controller = new AbortController();
      previewAbortRef.current = controller;
      const seq = ++previewSeqRef.current;

      // Validate/resolve asset references on server in parallel
      requestServerPreview(scene, seq, controller.signal)
        .then((srv) => {
          if (seq !== previewSeqRef.current) return;
          if (Array.isArray(srv.missingAssets)) {
            setMissingAssets(srv.missingAssets);
            if (srv.missingAssets.length > 0) {
              appendLog(
                'warn',
                'assets',
                `${srv.missingAssets.length} missing asset reference(s)`,
                srv.missingAssets.map((m) => m.elementId).join(', ')
              );
            }
          }
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (seq === previewSeqRef.current) {
            appendLog('warn', 'preview', 'Server /api/preview offline', 'Using local 1-bit renderer');
          }
        });

      const t0 = performance.now();
      try {
        const res = await renderScene(scene, {
          scaleFactor: 0.5,
          copyIndex: 0,
          serialNumber: printer.serial,
          selectedImageId: selectedId,
        });
        if (seq !== previewSeqRef.current) return;
        const durationMs = Math.round(performance.now() - t0);
        setInkCanvas(res.inkCanvas);
        setSelectedHistogram(res.histogram);
        setElementWarnings(res.warnings || {});

        const wBytes = Math.ceil(res.widthDots / 8);
        const gsEst = encodeGsV0(res.canvas);
        setPacketTelemetry({
          ts: Date.now(),
          label: `${scene.label.w}×${scene.label.h} mm (preview 0.5×)`,
          widthDots: res.widthDots,
          heightDots: res.heightDots,
          wBytes,
          totalBytes: Math.round((res.widthDots * res.heightDots) / 8),
          durationMs,
          inkCoveragePct: estimateInkCoveragePct(res.canvas),
          density: scene.density,
          speed: scene.speed,
          commands: [
            { name: 'Density (10 FF 10 00 d)', hex: buildDensityPacketHex(scene.density) },
            { name: 'Speed (10 FF 40 00 s)', hex: buildSpeedPacketHex(scene.speed) },
            { name: 'GS v 0 header (full-res)', hex: buildGsV0HeaderHex(wBytes, res.heightDots) },
          ],
          rasterHexHead: formatHex(gsEst.bytes, 48),
        });

        const warnItems = Object.entries(res.warnings || {}).flatMap(([elId, list]) =>
          list.map((w) => `${elId}: ${w}`)
        );
        if (warnItems.length > 0) {
          appendLog('warn', 'engine', `${warnItems.length} thermal safety warning(s)`, warnItems[0]);
        }

        if (activeHistoryId) {
          const thumb = makeThumbnailDataUrl(res.canvas, 68);
          setHistoryNodes((prev) =>
            prev.map((n) => (n.id === activeHistoryId && !n.thumbUrl ? { ...n, thumbUrl: thumb } : n))
          );
        }
      } catch (err) {
        appendLog('error', 'preview', 'Preview render failed', err instanceof Error ? err.message : String(err));
      }
    }, delay);

    return () => {
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    };
  }, [scene, selectedId, printer.serial, cropMode, eraserMode, activeHistoryId, appendLog]);

  // Turn off crop/eraser overlays when switching selection
  useEffect(() => {
    setCropMode(false);
    setEraserMode(false);
  }, [selectedId]);

  // Platform-adaptive transport state (Web Bluetooth on phone / HTTP bridge on LAN)
  const [transportKind, setTransportKind] = useState<'webble' | 'bridge'>('bridge');
  const [, setWebBleTick] = useState(0);

  // Auto-detect the transport once on boot, then poll whichever backend is active.
  const pollPrinter = useCallback(async (explicitUrl?: string) => {
    const base = (explicitUrl ?? printer.bridgeUrl).trim().replace(/\/$/, '');
    const kind = printerClient.getTransportKind();
    setTransportKind(kind);

    const st = await printerClient.status(base || undefined);
    const batteryPct = st.battery;
    if (!st.online && !base && kind === 'bridge') {
      setPrinter((prev) => ({ ...prev, connected: false, lastChecked: Date.now(), lastError: null }));
      return;
    }
    setPrinter((prev) => ({
      ...prev,
      bridgeUrl: base,
      connected: st.online,
      lastChecked: Date.now(),
      lastError: st.lastError,
      model: st.model || prev.model || 'FICHERO_6181',
      firmware: st.version || prev.firmware,
      serial: st.serial || prev.serial,
      batteryPct,
      density: typeof st.density === 'number' ? st.density : prev.density,
      speed: typeof st.speed === 'number' ? st.speed : prev.speed,
      shutTimeMin: typeof st.shutTimeMin === 'number' ? st.shutTimeMin : null,
      batteryHistory:
        batteryPct !== null
          ? [...prev.batteryHistory.slice(-29), { t: Date.now(), pct: batteryPct }]
          : prev.batteryHistory,
    }));
    if (st.online) {
      appendLog(
        'info',
        'printer',
        `printer status via ${kind}`,
        `${st.model || 'FICHERO_6181'}${batteryPct !== null ? ` · ${batteryPct}%` : ''}`
      );
    } else if (st.lastError) {
      appendLog('warn', 'printer', `printer status failed via ${kind}`, st.lastError);
    }
  }, [printer.bridgeUrl, appendLog]);

  // Detect once: Web Bluetooth (phone) vs HTTP bridge (desktop/LAN), then poll.
  useEffect(() => {
    let stop = false;
    (async () => {
      const choice = await printerClient.detect();
      if (stop) return;
      setTransportKind(choice.kind);
      if (choice.kind === 'bridge') {
        setPrinter((prev) => ({ ...prev, bridgeUrl: choice.bridgeUrl || prev.bridgeUrl }));
      }
      appendLog('info', 'printer', `transport: ${choice.kind}`, choice.reason);
      await pollPrinter();
    })();
    const id = window.setInterval(() => pollPrinter(), 15000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [pollPrinter, appendLog]);

  // Restore history node (FR-5)
  const restoreHistoryNode = useCallback(
    (node: HistoryNode) => {
      try {
        const parsedElements = JSON.parse(node.elementsJson) as SceneElement[];
        setScene((prev) => ({
          ...prev,
          label: { w: node.labelW, h: node.labelH },
          elements: parsedElements,
        }));
        setActiveHistoryId(node.id);
        setSelectedId(null);
        showToast(`Restored: ${node.label}`);
      } catch {
        showToast('Could not restore snapshot');
      }
    },
    [showToast]
  );

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length <= 1) return;
    const currentId = undoStackRef.current.pop()!;
    redoStackRef.current.push(currentId);
    const prevId = undoStackRef.current[undoStackRef.current.length - 1];
    const node = historyNodes.find((n) => n.id === prevId);
    if (node) restoreHistoryNode(node);
  }, [historyNodes, restoreHistoryNode]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const nextId = redoStackRef.current.pop()!;
    undoStackRef.current.push(nextId);
    const node = historyNodes.find((n) => n.id === nextId);
    if (node) restoreHistoryNode(node);
  }, [historyNodes, restoreHistoryNode]);

  // Scene & Element mutations
  const handleUpdateScene = useCallback(
    (patch: Partial<LabelScene>, historyLabel?: string) => {
      setScene((prev) => {
        const next = { ...prev, ...patch };
        if (historyLabel) pushHistory(next, historyLabel);
        return next;
      });
      if (typeof patch.density === 'number' && historyLabel) {
        appendLog('packet', 'printer', `Set burn density ${patch.density}/10`, buildDensityPacketHex(patch.density));
      }
      if (typeof patch.speed === 'number' && historyLabel) {
        appendLog('packet', 'printer', `Set feed speed ${patch.speed}/5`, buildSpeedPacketHex(patch.speed));
      }
    },
    [pushHistory, appendLog]
  );

  const handleChangeElement = useCallback(
    (id: string, patch: Partial<SceneElement>, commit = false, historyLabel?: string) => {
      setScene((prev) => {
        const nextElements = prev.elements.map((el) =>
          el.id === id ? ({ ...el, ...patch } as SceneElement) : el
        );
        const next = { ...prev, elements: nextElements };
        if (commit) pushHistory(next, historyLabel || 'Edit element');
        return next;
      });
    },
    [pushHistory]
  );

  const handleAddElement = useCallback(
    (kind: 'text' | 'counter' | 'barcode' | 'qr' | 'line' | 'rect' | 'ellipse' | 'markdown' | 'svg') => {
      const id = uid(kind);
      let el: SceneElement;
      if (kind === 'text') {
        el = {
          id,
          type: 'text',
          x: 4,
          y: 4,
          w: Math.min(42, scene.label.w - 6),
          text: 'New Label Text',
          size: 4.5,
          font: 'Plus Jakarta Sans',
          align: 'center',
          bold: false,
          wrap: true,
        };
      } else if (kind === 'counter') {
        el = {
          id,
          type: 'counter',
          x: 4,
          y: 12,
          w: Math.min(42, scene.label.w - 6),
          template: 'NO. {n} · {date}',
          prefix: '',
          suffix: '',
          start: 1,
          step: 1,
          padWidth: 4,
          size: 2.8,
          font: 'IBM Plex Mono',
          align: 'center',
          bold: true,
          wrap: true,
        };
      } else if (kind === 'barcode') {
        el = {
          id,
          type: 'barcode',
          x: 6,
          y: 18,
          w: Math.min(36, scene.label.w - 8),
          h: 13,
          data: '123456789012',
          format: 'code128',
          showText: true,
        };
      } else if (kind === 'qr') {
        el = {
          id,
          type: 'barcode',
          x: 15,
          y: 10,
          w: 18,
          h: 18,
          data: 'https://fichero.local/6181',
          format: 'qr',
          showText: false,
        };
      } else if (kind === 'markdown') {
        el = {
          id,
          type: 'markdown',
          x: 2,
          y: 2,
          w: Math.min(46, scene.label.w - 4),
          h: Math.min(26, scene.label.h - 4),
          source: `# Label Title\n\n- Spec item **one**\n- Spec item \`02\`\n\n> Notes render at native head DPI.`,
          styles: cloneStyleConfig(BUILTIN_PRESETS[0].config),
        } as MarkdownElement;
      } else if (kind === 'svg') {
        const sanitized = sanitizeSvgMarkup(SAMPLE_SVG_MARKUP);
        el = {
          id,
          type: 'svg',
          x: round1((scene.label.w - 18) / 2),
          y: 4,
          w: 18,
          h: 18,
          markup: sanitized.markup,
          viewBox: sanitized.viewBox,
          preserveAspectRatio: true,
          colorMode: 'auto',
          threshold: 128,
          dither: 'inherit',
        } as SvgElement;
      } else if (kind === 'line') {
        el = {
          id,
          type: 'shape',
          kind: 'line',
          x: 4,
          y: round1(scene.label.h / 2),
          w: Math.min(42, scene.label.w - 6),
          h: 0.5,
          stroke: 0.35,
        };
      } else if (kind === 'rect') {
        el = {
          id,
          type: 'shape',
          kind: 'rect',
          x: 6,
          y: 6,
          w: 24,
          h: 14,
          stroke: 0.35,
          fill: false,
          radius: 0,
        };
      } else {
        el = {
          id,
          type: 'shape',
          kind: 'ellipse',
          x: 12,
          y: 8,
          w: 20,
          h: 20,
          stroke: 0.35,
          fill: false,
        };
      }
      setScene((prev) => {
        const next = { ...prev, elements: [...prev.elements, el] };
        pushHistory(next, `Add ${kind}`);
        return next;
      });
      setSelectedId(id);
      setInspectorOpen(true);
      appendLog('info', 'scene', `Added ${kind} (${id})`);
    },
    [scene.label.w, scene.label.h, pushHistory, appendLog]
  );

  const insertImageData = useCallback(
    (src: string, natW: number, natH: number, label = 'Add image') => {
      const id = uid('img');
      const maxW = Math.min(44, scene.label.w - 4);
      const ratio = natH / Math.max(1, natW);
      const w = round1(maxW);
      const h = round1(clamp(w * ratio, 10, Math.max(12, scene.label.h - 4)));
      const el: ImageElement = {
        id,
        type: 'image',
        x: round1((scene.label.w - w) / 2),
        y: round1(clamp((scene.label.h - h) / 2, 1, scene.label.h - 4)),
        w,
        h,
        src,
        naturalW: natW,
        naturalH: natH,
        image: {
          curve: DEFAULT_CURVE.map((p) => [p[0], p[1]]),
          dither: 'floyd',
          filter: 'none',
          fit: 'contain',
          thresholdBias: 0,
        },
      };
      setScene((prev) => {
        const next = { ...prev, elements: [...prev.elements, el] };
        pushHistory(next, label);
        return next;
      });
      setSelectedId(id);
      setImageToolTab('adjust');
      showToast('Image added — use Rotate, Crop, Curves, Filter, Divide, or Mask');
    },
    [scene.label.w, scene.label.h, pushHistory, showToast]
  );

  const handleUploadImage = useCallback(
    async (file: File) => {
      try {
        const up = await uploadImageAsset(file);
        const id = uid('img');
        const maxW = Math.min(44, scene.label.w - 4);
        const ratio = up.naturalH / Math.max(1, up.naturalW);
        const w = round1(maxW);
        const h = round1(clamp(w * ratio, 10, Math.max(12, scene.label.h - 4)));
        const el: ImageElement = {
          id,
          type: 'image',
          x: round1((scene.label.w - w) / 2),
          y: round1(clamp((scene.label.h - h) / 2, 1, scene.label.h - 4)),
          w,
          h,
          src: up.url,
          asset: up.asset,
          naturalW: up.naturalW,
          naturalH: up.naturalH,
          image: {
            curve: DEFAULT_CURVE.map((p) => [p[0], p[1]]),
            dither: 'floyd',
            filter: 'none',
            fit: 'contain',
            thresholdBias: 0,
          },
        };
        setScene((prev) => {
          const next = { ...prev, elements: [...prev.elements, el] };
          pushHistory(next, 'Upload image');
          return next;
        });
        setSelectedId(id);
        setImageToolTab('adjust');
        setInspectorOpen(true);
        void refreshServerAssets();
        showToast(up.deduplicated ? 'Image added (reused stored copy)' : 'Image stored on server & added');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Image upload failed');
      }
    },
    [scene.label.w, scene.label.h, pushHistory, showToast, refreshServerAssets]
  );

  const handleReplaceImage = useCallback(
    async (id: string, file: File) => {
      try {
        const up = await uploadImageAsset(file);
        clearImageCacheFor(up.url);
        handleChangeElement(
          id,
          { src: up.url, asset: up.asset, naturalW: up.naturalW, naturalH: up.naturalH, crop: undefined, mask: undefined },
          true,
          'Replace / relink image'
        );
        setMissingAssets((prev) => prev.filter((m) => m.elementId !== id));
        void refreshServerAssets();
        showToast(up.deduplicated ? 'Relinked to stored image' : 'Replaced image on server');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not replace image');
      }
    },
    [handleChangeElement, showToast, refreshServerAssets]
  );

  const handleUploadFontFile = useCallback(
    async (file: File): Promise<FontRef | null> => {
      try {
        const up = await uploadFontAsset(file);
        void refreshServerAssets();
        showToast(up.deduplicated ? `Font "${up.familyName}" ready (deduplicated)` : `Uploaded font "${up.familyName}"`);
        return {
          family: up.familyName,
          assetId: up.asset.id,
          path: up.asset.path,
          fallback: 'Plus Jakarta Sans',
        };
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Font upload failed');
        return null;
      }
    },
    [refreshServerAssets, showToast]
  );

  const handleUploadSvgFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.svg')) {
        showToast('Please select a .svg file');
        return;
      }
      if (file.size === 0 || file.size > 1024 * 1024) {
        showToast('SVG file must be between 1 byte and 1 MB');
        return;
      }
      try {
        const raw = await file.text();
        const res = sanitizeSvgMarkup(raw);
        if (res.error) {
          showToast(res.error);
          return;
        }
        const ratio = res.viewBox.h / Math.max(1, res.viewBox.w);
        const w = round1(Math.min(28, scene.label.w - 6));
        const h = round1(clamp(w * ratio, 6, scene.label.h - 4));
        const id = uid('svg');
        const el: SvgElement = {
          id,
          type: 'svg',
          x: round1((scene.label.w - w) / 2),
          y: 4,
          w,
          h,
          markup: res.markup,
          originalName: file.name,
          viewBox: res.viewBox,
          preserveAspectRatio: true,
          colorMode: 'auto',
          threshold: 128,
          dither: 'inherit',
        };
        setScene((prev) => {
          const next = { ...prev, elements: [...prev.elements, el] };
          pushHistory(next, `Import ${file.name}`);
          return next;
        });
        setSelectedId(id);
        setInspectorOpen(true);
        showToast(res.strippedCount > 0 ? `Imported & sanitized ${file.name}` : `Imported ${file.name}`);
      } catch {
        showToast('Could not read SVG file');
      }
    },
    [scene.label.w, scene.label.h, pushHistory, showToast]
  );

  const handleUploadMarkdownFile = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.md') && !lower.endsWith('.txt')) {
        showToast('Please select a .md or .txt file');
        return;
      }
      if (file.size === 0 || file.size > 2 * 1024 * 1024) {
        showToast('File must be between 1 byte and 2 MB');
        return;
      }
      try {
        const text = await file.text();
        if (!text.trim()) {
          showToast('File contains no text');
          return;
        }
        const id = uid('md');
        const el: MarkdownElement = {
          id,
          type: 'markdown',
          x: 2,
          y: 2,
          w: Math.min(46, scene.label.w - 4),
          h: Math.min(30, scene.label.h - 4),
          source: text,
          originalName: file.name,
          styles: cloneStyleConfig(BUILTIN_PRESETS[0].config),
        };
        setScene((prev) => {
          const next = { ...prev, elements: [...prev.elements, el] };
          pushHistory(next, `Import ${file.name}`);
          return next;
        });
        setSelectedId(id);
        setInspectorOpen(true);
        showToast(`Added Markdown from ${file.name}`);
      } catch {
        showToast('Could not read Markdown file');
      }
    },
    [scene.label.w, scene.label.h, pushHistory, showToast]
  );

  const handleRunAssetGc = useCallback(async () => {
    try {
      const res = await runAssetGc();
      await refreshServerAssets();
      showToast(
        res.deleted > 0
          ? `Cleaned ${res.deleted} unused asset(s) (${Math.round(res.freedBytes / 1024)} KB)`
          : 'All stored assets are in use'
      );
      appendLog('info', 'assets', 'POST /api/assets/gc', `deleted ${res.deleted}, freed ${Math.round(res.freedBytes / 1024)} KB`);
    } catch {
      showToast('Asset cleanup failed');
      appendLog('error', 'assets', 'POST /api/assets/gc failed');
    }
  }, [refreshServerAssets, showToast, appendLog]);

  const handleInsertSamplePhoto = useCallback(() => {
    const sample = generateSamplePhotoDataUrl();
    insertImageData(sample.src, sample.w, sample.h, 'Insert calibration photo');
  }, [insertImageData]);

  const handleDuplicateElement = useCallback(
    (id: string, offsetMm = { dx: 1.5, dy: 2 }) => {
      const src = scene.elements.find((e) => e.id === id);
      if (!src) return;
      const clone: SceneElement = {
        ...JSON.parse(JSON.stringify(src)),
        id: uid(src.type),
        x: round1(clamp(src.x + offsetMm.dx, 0, scene.label.w - 2)),
        y: round1(clamp(src.y + offsetMm.dy, 0, scene.label.h - 2)),
      };
      setScene((prev) => {
        const next = { ...prev, elements: [...prev.elements, clone] };
        pushHistory(next, `Duplicate ${src.type}`);
        return next;
      });
      setSelectedId(clone.id);
    },
    [scene.elements, scene.label.w, scene.label.h, pushHistory]
  );

  const handleDuplicateAtPosition = useCallback(
    (id: string, x: number, y: number) => {
      const src = scene.elements.find((e) => e.id === id);
      if (!src) return;
      const clone: SceneElement = {
        ...JSON.parse(JSON.stringify(src)),
        id: uid(src.type),
        x: round1(clamp(x, 0, scene.label.w - 2)),
        y: round1(clamp(y, 0, scene.label.h - 2)),
      };
      setScene((prev) => {
        const next = { ...prev, elements: [...prev.elements, clone] };
        pushHistory(next, `Alt-drag clone ${src.type}`);
        return next;
      });
      setSelectedId(clone.id);
      showToast('Duplicated element');
    },
    [scene.elements, scene.label.w, scene.label.h, pushHistory, showToast]
  );

  const handleDeleteElement = useCallback(
    (id: string) => {
      setScene((prev) => {
        const next = { ...prev, elements: prev.elements.filter((e) => e.id !== id) };
        pushHistory(next, 'Delete element');
        return next;
      });
      setSelectedId((prev) => (prev === id ? null : prev));
    },
    [pushHistory]
  );

  const handleReorderElement = useCallback(
    (id: string, dir: 'front' | 'back') => {
      setScene((prev) => {
        const el = prev.elements.find((e) => e.id === id);
        if (!el) return prev;
        const rest = prev.elements.filter((e) => e.id !== id);
        const nextElements = dir === 'front' ? [...rest, el] : [el, ...rest];
        const next = { ...prev, elements: nextElements };
        pushHistory(next, dir === 'front' ? 'Bring front' : 'Send back');
        return next;
      });
    },
    [pushHistory]
  );

  const handleCenterElement = useCallback(
    (id: string, axis: 'h' | 'v') => {
      setScene((prev) => {
        const nextElements = prev.elements.map((el) => {
          if (el.id !== id) return el;
          if (axis === 'h') return { ...el, x: round1((prev.label.w - el.w) / 2) };
          const h = el.type === 'text' || el.type === 'counter' ? el.size * 1.2 : el.h ?? 8;
          return { ...el, y: round1((prev.label.h - h) / 2) };
        });
        const next = { ...prev, elements: nextElements };
        pushHistory(next, axis === 'h' ? 'Center horizontally' : 'Center vertically');
        return next;
      });
    },
    [pushHistory]
  );

  // FR-9 Save / insert / delete snippets
  const handleSaveSnippet = useCallback(
    (id: string) => {
      const el = scene.elements.find((e) => e.id === id);
      if (!el) return;
      const defaultName =
        el.type === 'text'
          ? el.text.slice(0, 22) || 'Text snippet'
          : el.type === 'counter'
          ? `Counter ${el.template.slice(0, 14)}`
          : el.type === 'barcode'
          ? `${el.format.toUpperCase()} ${el.data.slice(0, 12)}`
          : `${el.type} block`;
      const snip: Snippet = {
        id: uid('snip'),
        name: defaultName,
        createdAt: Date.now(),
        elements: [JSON.parse(JSON.stringify(el))],
      };
      setSnippets((prev) => {
        const next = [snip, ...prev];
        saveSnippets(next);
        return next;
      });
      setLeftRailTab('snippets');
      showToast(`Saved snippet "${defaultName}"`);
    },
    [scene.elements, showToast]
  );

  const handleInsertSnippet = useCallback(
    (snippet: Snippet) => {
      const inserted = snippet.elements.map((el) => ({
        ...JSON.parse(JSON.stringify(el)),
        id: uid(el.type),
        x: round1(clamp(el.x + 1, 0, scene.label.w - 4)),
        y: round1(clamp(el.y + 1, 0, scene.label.h - 4)),
      })) as SceneElement[];
      setScene((prev) => {
        const next = { ...prev, elements: [...prev.elements, ...inserted] };
        pushHistory(next, `Insert "${snippet.name}"`);
        return next;
      });
      if (inserted[0]) setSelectedId(inserted[0].id);
      showToast(`Inserted "${snippet.name}"`);
    },
    [scene.label.w, scene.label.h, pushHistory, showToast]
  );

  const handleDeleteSnippet = useCallback((id: string) => {
    setSnippets((prev) => {
      const next = prev.filter((s) => s.id !== id);
      saveSnippets(next);
      return next;
    });
  }, []);

  // FR-13 Cross-label clipboard copy / paste
  const handleCopyElement = useCallback(
    async (id: string) => {
      const el = scene.elements.find((e) => e.id === id);
      if (!el) return;
      await writeClipboardElements([el]);
      setClipboardCount(getClipboardElementCount());
      showToast('Copied to cross-label clipboard');
    },
    [scene.elements, showToast]
  );

  const handlePasteElements = useCallback(async () => {
    const pasted = await readClipboardElements();
    if (!pasted || pasted.length === 0) {
      showToast('Clipboard empty');
      return;
    }
    const clones = pasted.map((el) => ({
      ...JSON.parse(JSON.stringify(el)),
      id: uid(el.type),
      x: round1(clamp((el.x || 2) + 1, 0, scene.label.w - 2)),
      y: round1(clamp((el.y || 2) + 1, 0, scene.label.h - 2)),
    })) as SceneElement[];
    setScene((prev) => {
      const next = { ...prev, elements: [...prev.elements, ...clones] };
      pushHistory(next, 'Paste elements');
      return next;
    });
    setSelectedId(clones[clones.length - 1].id);
    showToast(`Pasted ${clones.length} element(s)`);
  }, [scene.label.w, scene.label.h, pushHistory, showToast]);

  // FR-22 Promote image caption to live editable text element
  const handlePromoteOverlayToText = useCallback(
    (imgEl: ImageElement) => {
      const ov = imgEl.image.textOverlay;
      if (!ov) return;
      const newTextId = uid('txt');
      const liveText: SceneElement = {
        id: newTextId,
        type: 'text',
        x: imgEl.x,
        y: round1(imgEl.y + (imgEl.h * ov.yPct) / 100 - ov.sizeMm / 2),
        w: imgEl.w,
        text: ov.text,
        size: ov.sizeMm,
        font: 'Plus Jakarta Sans',
        align: 'center',
        bold: true,
        invert: ov.bgBox && ov.color === 'white',
      };
      setScene((prev) => {
        const nextElements = prev.elements
          .map((el) =>
            el.id === imgEl.id
              ? ({ ...el, image: { ...imgEl.image, textOverlay: { ...ov, enabled: false } } } as ImageElement)
              : el
          )
          .concat(liveText);
        const next = { ...prev, elements: nextElements };
        pushHistory(next, 'Promote caption to text');
        return next;
      });
      setSelectedId(newTextId);
      showToast('Promoted caption to live text element');
    },
    [pushHistory, showToast]
  );

  // Auto trim height to ink bounds
  const handleTrimHeight = useCallback(async () => {
    const h = await computeTrimmedHeightMm(scene);
    handleUpdateScene({ label: { ...scene.label, h } }, `Fit height ${h} mm`);
    showToast(`Trimmed label height to ${h} mm`);
  }, [scene, handleUpdateScene, showToast]);

  // Sheet Setup Presets (save / apply / delete)
  const handleApplySheetPreset = useCallback(
    (preset: SheetPreset) => {
      handleUpdateScene(
        {
          label: { w: preset.w, h: preset.h },
          density: preset.density,
          speed: preset.speed,
          dither: preset.dither,
          bleed: preset.bleed,
          nup: { ...preset.nup },
        },
        `Preset: ${preset.name}`
      );
      showToast(`Applied preset "${preset.name}"`);
    },
    [handleUpdateScene, showToast]
  );

  const handleSaveSheetPreset = useCallback(
    (name: string) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const newPreset: SheetPreset = {
        id: uid('preset'),
        name: cleanName,
        w: scene.label.w,
        h: scene.label.h,
        density: scene.density,
        speed: scene.speed,
        dither: scene.dither,
        bleed: scene.bleed,
        nup: { ...scene.nup },
        builtin: false,
        createdAt: Date.now(),
      };
      setSheetPresets((prev) => {
        const next = [...prev, newPreset];
        saveSheetPresets(next);
        return next;
      });
      appendLog('info', 'scene', `Saved sheet preset "${cleanName}"`, `${newPreset.w}×${newPreset.h}mm · D${newPreset.density} S${newPreset.speed}`);
      showToast(`Saved preset "${cleanName}"`);
    },
    [scene, appendLog, showToast]
  );

  const handleDeleteSheetPreset = useCallback(
    (id: string) => {
      setSheetPresets((prev) => {
        const target = prev.find((p) => p.id === id);
        if (!target || target.builtin) return prev;
        const next = prev.filter((p) => p.id !== id);
        saveSheetPresets(next);
        showToast(`Deleted preset "${target.name}"`);
        return next;
      });
    },
    [showToast]
  );

  // FR-14 Job logging & Repeat Last
  const handleLogJob = useCallback(
    (entry: {
      copies: number;
      mode: 'single' | 'nup' | 'divide' | 'batch';
      status: 'queued' | 'sent' | 'exported' | 'failed';
      widthDots: number;
      heightDots: number;
      note?: string;
      thumbUrl?: string;
    }) => {
      const job: PrintJob = {
        id: uid('job'),
        timestamp: Date.now(),
        labelName: `${scene.label.w}×${scene.label.h} mm`,
        copies: entry.copies,
        density: scene.density,
        speed: scene.speed,
        widthDots: entry.widthDots,
        heightDots: entry.heightDots,
        mode: entry.mode,
        status: entry.status,
        note: entry.note,
        sceneJson: JSON.stringify(scene),
        thumbUrl: entry.thumbUrl,
      };
      setJobs((prev) => {
        const next = [job, ...prev].slice(0, 40);
        saveJobs(next);
        return next;
      });
    },
    [scene]
  );

  const handleRepeatJob = useCallback(
    (job: PrintJob) => {
      try {
        const loaded = JSON.parse(job.sceneJson) as LabelScene;
        setScene(loaded);
        pushHistory(loaded, 'Reload queued job');
        setReviewInitialMode(job.mode === 'divide' ? 'divide' : 'label');
        setReviewOpen(true);
      } catch {
        showToast('Could not reload job scene');
      }
    },
    [pushHistory, showToast]
  );

  const [cancellingPrint, setCancellingPrint] = useState(false);

  const handleCancelPrint = useCallback(async () => {
    const hadActiveUi = reviewOpen || cropMode || eraserMode;
    if (previewTimerRef.current) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    previewAbortRef.current?.abort();
    if (reviewOpen) setReviewOpen(false);
    if (cropMode) setCropMode(false);
    if (eraserMode) setEraserMode(false);

    const kind = printerClient.getTransportKind();
    const base = printer.bridgeUrl.trim().replace(/\/$/, '');
    if (kind === 'bridge' && base) {
      setCancellingPrint(true);
      try {
        const res = await printerClient.cancel();
        if (!res.ok) throw new Error(res.error || 'cancel failed');
        appendLog('warn', 'print', 'POST /api/cancel OK', 'Print job cancelled');
        showToast('Print cancel sent to printer bridge');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        appendLog('error', 'print', 'POST /api/cancel failed', msg);
        showToast(`Cancel failed: ${msg}`);
      } finally {
        setCancellingPrint(false);
      }
      return;
    }

    if (hadActiveUi) {
      appendLog('warn', 'print', 'Cancelled active print review / tool');
      showToast('Cancelled');
    } else if (jobs.some((j) => j.status === 'queued')) {
      appendLog('warn', 'print', 'Cancel requested while bridge offline', 'Tap Fichero to open Queue and remove staged jobs');
      showToast('Bridge offline — tap Fichero to open Queue');
    } else {
      appendLog('info', 'print', 'Cancel requested — no active print job');
      showToast('No active print job');
    }
  }, [reviewOpen, cropMode, eraserMode, printer.bridgeUrl, jobs, appendLog, showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;

      if (mod && (e.key === '`' || e.code === 'Backquote')) {
        e.preventDefault();
        handleToggleDevicePanel('terminal');
        return;
      }

      if (mod && e.key === '\\') {
        e.preventDefault();
        setInspectorOpen((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        if (reviewOpen) setReviewOpen(false);
        else if (printerModalOpen) setPrinterModalOpen(false);
        else if (leftRailTab) setLeftRailTab(null);
        else if (cropMode) setCropMode(false);
        else if (eraserMode) setEraserMode(false);
        else if (topPanelOpen) setTopPanelOpen(false);
        return;
      }

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (typing) return;

      if (!mod && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setInspectorOpen((v) => !v);
        return;
      }

      if (mod && e.key.toLowerCase() === 'c' && selectedId) {
        e.preventDefault();
        handleCopyElement(selectedId);
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handlePasteElements();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd' && selectedId) {
        e.preventDefault();
        handleDuplicateElement(selectedId);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        handleDeleteElement(selectedId);
        return;
      }

      const step = e.shiftKey ? 1 : 0.5;
      const nudgeMap: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const delta = nudgeMap[e.key];
      if (delta && selectedId) {
        e.preventDefault();
        const el = scene.elements.find((x) => x.id === selectedId);
        if (!el) return;
        handleChangeElement(
          selectedId,
          {
            x: round1(clamp(el.x + delta[0], 0, scene.label.w)),
            y: round1(clamp(el.y + delta[1], 0, scene.label.h)),
          },
          true,
          'Nudge'
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    selectedId,
    scene,
    reviewOpen,
    printerModalOpen,
    leftRailTab,
    cropMode,
    eraserMode,
    topPanelOpen,
    handleToggleDevicePanel,
    handleUndo,
    handleRedo,
    handleCopyElement,
    handlePasteElements,
    handleDuplicateElement,
    handleDeleteElement,
    handleChangeElement,
  ]);

  const selectedElement = useMemo(
    () => scene.elements.find((e) => e.id === selectedId) || null,
    [scene.elements, selectedId]
  );

  const wDots = Math.round(scene.label.w * DOTS_PER_MM);
  const hDots = Math.round(scene.label.h * DOTS_PER_MM);

  // Strictly-scoped CLI command executor (invokes exact same client actions & /api/* endpoints; no OS shell)
  const handleRunCliCommand = useCallback(
    async (raw: string) => {
      const nextHist = [raw, ...cliHistory.filter((h) => h !== raw)].slice(0, 40);
      setCliHistory(nextHist);
      try {
        localStorage.setItem(STORAGE_KEYS.terminalHistory, JSON.stringify(nextHist));
      } catch {
        // ignore
      }
      appendLog('info', 'cli', `> ${raw}`);
      const args = tokenizeCommand(raw);
      if (args.length === 0) return;
      const cmd = args[0].toLowerCase();

      if (cmd === 'help' || cmd === '?') {
        CLI_HELP_LINES.forEach((line) => appendLog('info', 'cli', line));
        return;
      }
      if (cmd === 'clear') {
        setLogs([]);
        return;
      }
      if (cmd === 'status') {
        appendLog(
          printer.connected ? 'info' : 'warn',
          'printer',
          printer.connected ? `Connected (${printer.model || 'FICHERO_6181'})` : 'Bridge offline',
          `label ${scene.label.w}×${scene.label.h}mm · D${scene.density} S${scene.speed} · ${scene.elements.length} el(s)`
        );
        return;
      }
      if (cmd === 'battery') {
        appendLog(
          'info',
          'printer',
          printer.batteryPct !== null ? `Battery: ${printer.batteryPct}%` : 'Battery: unavailable (bridge offline)'
        );
        return;
      }
      if (cmd === 'sn' || cmd === 'serial') {
        appendLog('info', 'printer', `Serial: ${printer.serial || 'unavailable'}`);
        return;
      }
      if (cmd === 'version' || cmd === 'fw') {
        appendLog('info', 'printer', `Firmware: ${printer.firmware || 'unavailable'}`);
        return;
      }
      if (cmd === 'poll') {
        await pollPrinter();
        return;
      }
      if (cmd === 'density') {
        const val = Number(args[1]);
        if (!Number.isFinite(val) || val < 1 || val > 10) {
          appendLog('error', 'cli', 'Usage: density <1-10>');
          return;
        }
        handleUpdateScene({ density: Math.round(val) }, `CLI density ${Math.round(val)}`);
        return;
      }
      if (cmd === 'speed') {
        const val = Number(args[1]);
        if (!Number.isFinite(val) || val < 1 || val > 5) {
          appendLog('error', 'cli', 'Usage: speed <1-5>');
          return;
        }
        handleUpdateScene({ speed: Math.round(val) }, `CLI speed ${Math.round(val)}`);
        return;
      }
      if (cmd === 'preset') {
        const sub = (args[1] || '').toLowerCase();
        if (!sub || sub === 'list' || sub === 'ls') {
          sheetPresets.forEach((p) => {
            appendLog(
              'info',
              'scene',
              `${p.builtin ? '[builtin]' : '[saved]  '} ${p.name}`,
              `${p.w}×${p.h}mm · D${p.density} S${p.speed} · ${p.dither}`
            );
          });
          return;
        }
        if (sub === 'save') {
          const name = args.slice(2).join(' ').trim();
          if (!name) {
            appendLog('error', 'cli', 'Usage: preset save <name>');
            return;
          }
          handleSaveSheetPreset(name);
          return;
        }
        if (sub === 'del' || sub === 'delete' || sub === 'rm') {
          const name = args.slice(2).join(' ').trim().toLowerCase();
          const match = sheetPresets.find((p) => p.name.toLowerCase() === name || p.id === name);
          if (!match) {
            appendLog('error', 'cli', `Preset not found: ${args.slice(2).join(' ')}`);
            return;
          }
          if (match.builtin) {
            appendLog('warn', 'cli', `Cannot delete built-in preset "${match.name}"`);
            return;
          }
          handleDeleteSheetPreset(match.id);
          appendLog('info', 'scene', `Deleted preset "${match.name}"`);
          return;
        }
        const targetName = (sub === 'load' ? args.slice(2).join(' ') : args.slice(1).join(' ')).trim().toLowerCase();
        const match = sheetPresets.find((p) => p.name.toLowerCase() === targetName || p.id === targetName);
        if (!match) {
          appendLog('error', 'cli', `Preset not found: ${targetName || '(empty)'}. Try "preset list"`);
          return;
        }
        handleApplySheetPreset(match);
        appendLog('info', 'scene', `Loaded preset "${match.name}"`, `${match.w}×${match.h}mm · D${match.density} S${match.speed}`);
        return;
      }
      if (cmd === 'fit') {
        await handleTrimHeight();
        appendLog('info', 'scene', 'Fitted label height to ink bounds');
        return;
      }
      if (cmd === 'preview') {
        const seq = ++previewSeqRef.current;
        const controller = new AbortController();
        try {
          const srv = await requestServerPreview(scene, seq, controller.signal);
          appendLog('info', 'preview', `POST /api/preview seq=${seq}`, `${srv.widthDots}×${srv.heightDots} dots`);
        } catch (err) {
          appendLog('error', 'preview', 'POST /api/preview failed', err instanceof Error ? err.message : String(err));
        }
        return;
      }
      if (cmd === 'print') {
        setReviewInitialMode('label');
        setReviewOpen(true);
        const idx = args.indexOf('--copies');
        const copiesNote = idx !== -1 && args[idx + 1] ? ` (requested ${args[idx + 1]} copies)` : '';
        appendLog('info', 'print', `Opened Print Review confirm modal${copiesNote}`);
        return;
      }
      if (cmd === 'assets') {
        if (args[1] === 'gc') {
          await handleRunAssetGc();
          return;
        }
        await refreshServerAssets();
        appendLog(
          'info',
          'assets',
          `${serverAssets.length} stored asset(s)`,
          `${unreferencedAssetCount} unreferenced`
        );
        return;
      }
      if (cmd === 'export' && args[1] === 'json') {
        downloadBlob(
          new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' }),
          `fichero_scene_${scene.label.w}x${scene.label.h}.json`
        );
        appendLog('info', 'scene', 'Exported scene JSON');
        return;
      }
      if (cmd === 'ls') {
        if (scene.elements.length === 0) {
          appendLog('info', 'scene', '(no elements)');
          return;
        }
        scene.elements.forEach((e, i) => {
          const sel = e.id === selectedId ? '*' : ' ';
          appendLog('info', 'scene', `${sel}[${i}] ${e.id} (${e.type})`, `${e.x},${e.y}mm w=${e.w}`);
        });
        return;
      }
      if (cmd === 'select') {
        const target = args[1];
        if (!target || target === 'none') {
          handleSelectElement(null);
          appendLog('info', 'scene', 'Selection cleared (Sheet Setup)');
          return;
        }
        const found = scene.elements.find((e) => e.id === target);
        if (!found) {
          appendLog('error', 'cli', `Element not found: ${target}`);
          return;
        }
        handleSelectElement(found.id);
        setInspectorOpen(true);
        appendLog('info', 'scene', `Selected ${found.id}`);
        return;
      }
      if (cmd === 'set') {
        const target = args[1];
        const found = scene.elements.find((e) => e.id === target);
        if (!found) {
          appendLog('error', 'cli', 'Usage: set <id> x=5 y=10 w=30 h=12 [angle=0] [opacity=1]');
          return;
        }
        const patch: Record<string, unknown> = {};
        for (const pair of args.slice(2)) {
          const eq = pair.indexOf('=');
          if (eq === -1) continue;
          const k = pair.slice(0, eq).trim();
          const vRaw = pair.slice(eq + 1).trim();
          if (['x', 'y', 'w', 'h', 'angle', 'opacity', 'size'].includes(k)) {
            const num = Number(vRaw);
            if (!Number.isFinite(num)) {
              appendLog('error', 'cli', `Invalid number for ${k}: ${vRaw}`);
              return;
            }
            patch[k] = num;
          } else if (k === 'text' || k === 'data' || k === 'template') {
            patch[k] = vRaw;
          } else if (k === 'locked' || k === 'visible' || k === 'invert') {
            patch[k] = vRaw === 'true' || vRaw === '1';
          }
        }
        if (Object.keys(patch).length === 0) {
          appendLog('error', 'cli', 'No valid key=value pairs provided.');
          return;
        }
        handleChangeElement(found.id, patch as Partial<SceneElement>, true, `CLI set ${found.id}`);
        appendLog('info', 'scene', `Updated ${found.id}`, JSON.stringify(patch));
        return;
      }
      if (cmd === 'add') {
        const kind = (args[1] || '').toLowerCase();
        const textArg = args.slice(2).join(' ').trim();
        if (kind === 'text') {
          const id = uid('text');
          const el: SceneElement = {
            id,
            type: 'text',
            x: 4,
            y: 4,
            w: Math.min(42, scene.label.w - 6),
            text: textArg || 'New Label Text',
            size: 4,
            font: 'Plus Jakarta Sans',
            align: 'center',
            bold: false,
            wrap: true,
          };
          setScene((prev) => {
            const next = { ...prev, elements: [...prev.elements, el] };
            pushHistory(next, 'CLI add text');
            return next;
          });
          handleSelectElement(id);
          appendLog('info', 'scene', `Added text ${id}`, `"${el.text}"`);
          return;
        }
        if (kind === 'qr' || kind === 'barcode') {
          const id = uid(kind);
          const el: SceneElement = {
            id,
            type: 'barcode',
            x: kind === 'qr' ? 15 : 6,
            y: 12,
            w: kind === 'qr' ? 18 : Math.min(36, scene.label.w - 8),
            h: kind === 'qr' ? 18 : 13,
            data: textArg || (kind === 'qr' ? 'https://fichero.local/6181' : '123456789012'),
            format: kind === 'qr' ? 'qr' : 'code128',
            showText: kind !== 'qr',
          };
          setScene((prev) => {
            const next = { ...prev, elements: [...prev.elements, el] };
            pushHistory(next, `CLI add ${kind}`);
            return next;
          });
          handleSelectElement(id);
          appendLog('info', 'scene', `Added ${kind} ${id}`, el.data);
          return;
        }
        if (['counter', 'markdown', 'svg', 'line', 'rect', 'ellipse'].includes(kind)) {
          handleAddElement(kind as 'counter' | 'markdown' | 'svg' | 'line' | 'rect' | 'ellipse');
          return;
        }
        appendLog('error', 'cli', `Unknown element kind: ${kind}. Try: text, counter, qr, barcode, markdown, svg, line, rect, ellipse`);
        return;
      }
      if (cmd === 'del' || cmd === 'rm' || cmd === 'delete') {
        const target = args[1] || selectedId;
        if (!target || !scene.elements.some((e) => e.id === target)) {
          appendLog('error', 'cli', `Element not found: ${target || '(none selected)'}`);
          return;
        }
        handleDeleteElement(target);
        appendLog('info', 'scene', `Deleted ${target}`);
        return;
      }

      appendLog('error', 'cli', `Unknown command: "${cmd}". Type "help" for studio commands.`);
    },
    [
      cliHistory,
      appendLog,
      printer,
      scene,
      selectedId,
      sheetPresets,
      serverAssets.length,
      unreferencedAssetCount,
      pollPrinter,
      handleUpdateScene,
      handleTrimHeight,
      handleApplySheetPreset,
      handleSaveSheetPreset,
      handleDeleteSheetPreset,
      handleRunAssetGc,
      refreshServerAssets,
      handleSelectElement,
      handleChangeElement,
      handleAddElement,
      handleDeleteElement,
      pushHistory,
    ]
  );

  const serverFonts = useMemo(
    () => serverAssets.filter((a) => a.kind === 'font'),
    [serverAssets]
  );

  const renderAddPaletteContent = (isSheet: boolean) => (
    <AddPalette
      isSheet={isSheet}
      onAddElement={(kind) => {
        handleAddElement(kind);
        setLeftRailTab(null);
      }}
      onUploadImage={(file) => {
        void handleUploadImage(file);
        setLeftRailTab(null);
      }}
      onUploadSvgFile={(file) => {
        void handleUploadSvgFile(file);
        setLeftRailTab(null);
      }}
      onUploadMarkdownFile={(file) => {
        void handleUploadMarkdownFile(file);
        setLeftRailTab(null);
      }}
      onInsertSamplePhoto={() => {
        handleInsertSamplePhoto();
        setLeftRailTab(null);
      }}
      onClose={() => setLeftRailTab(null)}
    />
  );

  const renderSheetSetupContent = (isSheet: boolean) => (
    <SheetSetupPanel
      isSheet={isSheet}
      scene={scene}
      sheetPresets={sheetPresets}
      serverAssets={serverAssets}
      unreferencedAssetCount={unreferencedAssetCount}
      onUpdateScene={handleUpdateScene}
      onTrimHeight={() => void handleTrimHeight()}
      onApplyPreset={handleApplySheetPreset}
      onSavePreset={handleSaveSheetPreset}
      onDeletePreset={handleDeleteSheetPreset}
      onUploadFont={handleUploadFontFile}
      onRunAssetGc={() => void handleRunAssetGc()}
      onClose={() => setLeftRailTab(null)}
    />
  );

  const renderSnippetsContent = (isSheet: boolean) => (
    <SnippetsPanel
      isSheet={isSheet}
      snippets={snippets}
      hasSelection={Boolean(selectedId)}
      onCopySelected={() => {
        if (selectedId) void handleCopyElement(selectedId);
      }}
      onPasteClipboard={() => void handlePasteElements()}
      onInsertSnippet={(s) => {
        handleInsertSnippet(s);
        if (isSheet) setLeftRailTab(null);
      }}
      onDeleteSnippet={handleDeleteSnippet}
      onClose={() => setLeftRailTab(null)}
    />
  );

  const renderInspectorContent = (isSheet: boolean) => (
    <InspectorPanel
      isSheet={isSheet}
      scene={scene}
      selectedElement={selectedElement}
      activeTab={inspectorTab}
      onActiveTabChange={setInspectorTab}
      onSelectElement={handleSelectElement}
      serialNumber={printer.serial}
      histogram={selectedHistogram}
      elementWarnings={selectedElement ? elementWarnings[selectedElement.id] || [] : []}
      missingAssets={missingAssets}
      serverAssets={serverAssets}
      serverFonts={serverFonts}
      unreferencedAssetCount={unreferencedAssetCount}
      onRunAssetGc={() => void handleRunAssetGc()}
      imageToolTab={imageToolTab}
      cropMode={cropMode}
      eraserMode={eraserMode}
      eraserSizePx={eraserSizePx}
      eraserRestore={eraserRestore}
      onImageToolTabChange={setImageToolTab}
      onChangeElement={handleChangeElement}
      onDuplicateElement={handleDuplicateElement}
      onDeleteElement={handleDeleteElement}
      onReorderElement={handleReorderElement}
      onCenterElement={handleCenterElement}
      onSaveSnippet={handleSaveSnippet}
      onCopyElement={handleCopyElement}
      onToggleCrop={(v) => {
        setCropMode(v);
        if (v) {
          setEraserMode(false);
          if (isSheet) setBottomOpen(false);
        }
      }}
      onToggleEraser={(v) => {
        setEraserMode(v);
        if (v) {
          setCropMode(false);
          if (isSheet) setBottomOpen(false);
        }
      }}
      onChangeEraserSize={setEraserSizePx}
      onChangeEraserRestore={setEraserRestore}
      onPromoteOverlayToText={handlePromoteOverlayToText}
      onReplaceImage={(id, file) => void handleReplaceImage(id, file)}
      onUploadFont={handleUploadFontFile}
      onOpenDivideSheet={() => {
        setReviewInitialMode('divide');
        setReviewOpen(true);
      }}
      onCollapse={() => setInspectorOpen(false)}
      pinned={inspectorPinned}
      onTogglePin={() => setInspectorPinned((v) => !v)}
      onToast={showToast}
    />
  );

  const terminalHasAlert = unreadTerminalAlert || missingAssets.length > 0;

  return (
    <div className="h-dvh w-screen flex flex-col overflow-hidden bg-[#111214] text-[#eceef2]">
      {/* 1. TOP APP BAR — Device name (toggles Top Panel) + Network status glyph | Print + Red Abort glyph (all equal height h-7) */}
      <header className="h-11 shrink-0 px-2.5 sm:px-3.5 border-b border-[#292c34] bg-[#141519] flex items-center justify-between gap-2">
        {/* Left: Clickable device name + compact network/printer status glyph (same h-7 height) */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => handleToggleDevicePanel()}
            title="Toggle History, Queue & Terminal panel"
            aria-expanded={topPanelOpen}
            className={`relative h-7 px-2 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors border ${
              topPanelOpen
                ? 'bg-[#262932] border-[#3a3e49] text-white'
                : 'bg-transparent border-transparent hover:bg-[#1e2027] text-[#eceef2]'
            }`}
          >
            <span className="hidden sm:inline text-[14px] font-bold tracking-tight leading-none">
              Fichero Studio
            </span>
            <span className="sm:hidden text-[13px] font-bold tracking-tight leading-none">
              Fichero
            </span>
            {topPanelOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-[#98a0ae] shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[#98a0ae] shrink-0" />
            )}
            {terminalHasAlert && !topPanelOpen && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setPrinterModalOpen(true)}
            title={printer.lastError ? `Bridge error: ${printer.lastError}` : 'Printer bridge status'}
            className="h-7 px-2 rounded-md bg-[#1b1d23] hover:bg-[#242731] border border-[#2c303a] text-[10px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            {printer.connected ? (
              <>
                <Battery className={`w-3.5 h-3.5 ${printer.batteryPct !== null && printer.batteryPct <= printer.lowBatteryThreshold ? 'text-red-400' : 'text-emerald-400'}`} />
                <span className="font-mono tabular-nums text-[#eceef2] leading-none">
                  {printer.batteryPct !== null ? `${printer.batteryPct}%` : 'Online'}
                </span>
              </>
            ) : (
              <>
                <WifiOff className={`w-3.5 h-3.5 ${printer.lastError ? 'text-amber-400' : 'text-[#7f8796]'}`} />
                <span className="hidden min-[460px]:inline text-[#98a0ae] leading-none">Offline</span>
                {printer.lastError && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
              </>
            )}
          </button>
        </div>

        {/* Right: Equal-height Print + Red Abort glyph (no in-between buttons) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setReviewInitialMode('label');
              setReviewOpen(true);
            }}
            className="h-7 px-2.5 sm:px-3 rounded-md bg-[#e85d2a] hover:bg-[#f26c3b] text-white text-[12px] font-semibold leading-none inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden min-[380px]:inline">Print</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCancelPrint()}
            disabled={cancellingPrint}
            title="Abort / Cancel print"
            aria-label="Abort print"
            className="h-7 w-7 rounded-md bg-[#dc2626] hover:bg-[#ef4444] active:bg-[#b91c1c] disabled:opacity-50 text-white inline-flex items-center justify-center transition-colors shrink-0"
          >
            <Ban className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* NEW TOP PANEL (History | Queue | Terminal) toggled by clicking device name */}
      <TopPanel
        open={topPanelOpen}
        activeTab={topPanelTab}
        height={topPanelHeight}
        expandedMobile={topPanelExpandedMobile}
        logs={logs}
        telemetry={packetTelemetry}
        cliHistory={cliHistory}
        historyNodes={historyNodes}
        activeHistoryId={activeHistoryId}
        jobs={jobs}
        terminalAlert={terminalHasAlert}
        onTabChange={setTopPanelTab}
        onResize={setTopPanelHeight}
        onToggleExpandMobile={() => setTopPanelExpandedMobile((v) => !v)}
        onClose={() => {
          setTopPanelOpen(false);
          setTopPanelExpandedMobile(false);
        }}
        onClearLogs={() => setLogs([])}
        onRunCommand={(cmd) => void handleRunCliCommand(cmd)}
        onRestoreHistoryNode={restoreHistoryNode}
        onRepeatJob={handleRepeatJob}
        onDeleteJob={(id) => {
          setJobs((prev) => {
            const next = prev.filter((j) => j.id !== id);
            saveJobs(next);
            return next;
          });
        }}
        onClearJobs={() => {
          setJobs([]);
          saveJobs([]);
        }}
        onToast={showToast}
      />

      {/* MAIN WORKBENCH (Left Vertical Glyph Rail + Optional Drawer + Center [Utility Strip / Canvas / Bottom Panel] + Contextual Right Inspector) */}
      <div className="flex-1 min-h-0 flex relative">
        {/* 2. Left Vertical Glyph Rail (compact icon+tooltip glyphs: Sheet · Add · Snippets) */}
        <nav
          aria-label="Studio rail"
          className="w-12 shrink-0 flex flex-col items-center py-2.5 gap-1.5 border-r border-[#292c34] bg-[#141519] z-20"
        >
          <button
            type="button"
            onClick={() => setLeftRailTab((cur) => (cur === 'sheet' ? null : 'sheet'))}
            title="Sheet Setup & Presets"
            aria-label="Sheet Setup & Presets"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
              leftRailTab === 'sheet' ? 'bg-[#e85d2a] text-white' : 'text-[#98a0ae] hover:text-white hover:bg-[#22252e]'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setLeftRailTab((cur) => (cur === 'add' ? null : 'add'))}
            title="Add Element"
            aria-label="Add Element"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
              leftRailTab === 'add' ? 'bg-[#e85d2a] text-white' : 'text-[#98a0ae] hover:text-white hover:bg-[#22252e]'
            }`}
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setClipboardCount(getClipboardElementCount());
              setLeftRailTab((cur) => (cur === 'snippets' ? null : 'snippets'));
            }}
            title={
              clipboardCount > 0
                ? `Snippets & Clipboard (${clipboardCount} in clipboard)`
                : 'Snippets & Clipboard'
            }
            aria-label="Snippets & Clipboard"
            className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
              leftRailTab === 'snippets' ? 'bg-[#e85d2a] text-white' : 'text-[#98a0ae] hover:text-white hover:bg-[#22252e]'
            }`}
          >
            <Bookmark className="w-4 h-4" />
            {clipboardCount > 0 && (
              <span
                className={`absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full text-[8px] font-mono font-bold flex items-center justify-center leading-none border border-[#141519] ${
                  leftRailTab === 'snippets' ? 'bg-white text-[#e85d2a]' : 'bg-[#e85d2a] text-white'
                }`}
              >
                {clipboardCount}
              </span>
            )}
          </button>
        </nav>

        {/* Desktop Left Flyout Drawer (Sheet | Add | Snippets) */}
        {leftRailTab === 'add' && (
          <>
            <div
              className="hidden min-[900px]:block fixed inset-0 z-30"
              onClick={() => setLeftRailTab(null)}
            />
            <div className="hidden min-[900px]:block absolute left-[68px] top-2.5 z-40">
              {renderAddPaletteContent(false)}
            </div>
          </>
        )}
        {leftRailTab === 'sheet' && (
          <div className="hidden min-[900px]:flex z-10">{renderSheetSetupContent(false)}</div>
        )}
        {leftRailTab === 'snippets' && (
          <div className="hidden min-[900px]:flex z-10">{renderSnippetsContent(false)}</div>
        )}

        {/* Mobile/Narrow Left Rail Drawer Overlay (< 900px) */}
        {leftRailTab && (
          <div
            className="min-[900px]:hidden fixed inset-0 z-40 flex flex-col justify-end bg-black/60"
            onClick={() => setLeftRailTab(null)}
          >
            <div
              className="w-full max-h-[78dvh] flex flex-col rounded-t-2xl bg-[#17181c] border-t border-[#2f333d] shadow-2xl overflow-hidden pb-safe animate-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="shrink-0 pt-2 pb-1.5 px-4 border-b border-[#292c34]">
                <div className="w-10 h-1 rounded-full bg-[#3a3e49] mx-auto mb-2" />
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[#eceef2]">
                    {leftRailTab === 'sheet'
                      ? 'Sheet Setup'
                      : leftRailTab === 'add'
                      ? 'Add Element'
                      : 'Snippets & Clipboard'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLeftRailTab(null)}
                    className="p-1.5 -mr-1 rounded-md text-[#98a0ae] hover:text-white hover:bg-[#262932]"
                    aria-label="Close panel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {leftRailTab === 'sheet'
                ? renderSheetSetupContent(true)
                : leftRailTab === 'add'
                ? renderAddPaletteContent(true)
                : renderSnippetsContent(true)}
            </div>
          </div>
        )}

        {/* CENTER COLUMN: Single-Row Utility Strip + Canvas Stage + Unified Bottom Panel */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#111214]">
          {/* Canvas Utility Strip (Single Compact Non-Wrapping Row) */}
          <div className="h-10 shrink-0 px-2 sm:px-3.5 border-b border-[#23262e] bg-[#141519] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 whitespace-nowrap">
              <button
                type="button"
                title="Undo (⌘Z)"
                onClick={handleUndo}
                className="p-1.5 rounded text-[#c5cbd6] hover:text-white hover:bg-[#242731] transition-colors"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Redo (⇧⌘Z)"
                onClick={handleRedo}
                className="p-1.5 rounded text-[#c5cbd6] hover:text-white hover:bg-[#242731] transition-colors"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Copy selected element (⌘C)"
                disabled={!selectedId}
                onClick={() => selectedId && handleCopyElement(selectedId)}
                className="p-1.5 rounded text-[#c5cbd6] hover:text-white hover:bg-[#242731] disabled:opacity-35 transition-colors"
              >
                <ClipboardCopy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Paste from clipboard (⌘V)"
                onClick={handlePasteElements}
                className="p-1.5 rounded text-[#c5cbd6] hover:text-white hover:bg-[#242731] transition-colors"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
              </button>

              <div className="w-px h-4 bg-[#292c34] mx-1" />

              <button
                type="button"
                title="Toggle 5 mm grid / guides"
                onClick={() => setShowGrid((g) => !g)}
                className={`p-1.5 rounded transition-colors ${showGrid ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-white hover:bg-[#242731]'}`}
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Lock element drag"
                onClick={() => {
                  setLockDrag((l) => !l);
                  showToast(!lockDrag ? 'Drag locked' : 'Drag unlocked');
                }}
                className={`p-1.5 rounded transition-colors ${lockDrag ? 'bg-[#e85d2a]/20 text-[#e85d2a]' : 'text-[#8e96a6] hover:text-white hover:bg-[#242731]'}`}
              >
                {lockDrag ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                title="Fit label to viewport"
                onClick={fitZoomToStage}
                className="p-1.5 rounded text-[#c5cbd6] hover:text-white hover:bg-[#242731] transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>

              <div className="hidden sm:block w-px h-4 bg-[#292c34] mx-1" />

              <button
                type="button"
                title="Zoom out"
                disabled={zoom <= MIN_ZOOM + 0.001}
                onClick={() => zoomUtilityTo(zoom / 1.25)}
                className="hidden sm:flex p-1 rounded text-[#98a0ae] hover:text-white hover:bg-[#242731] disabled:opacity-35"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.05}
                value={zoom}
                onChange={(e) => zoomUtilityTo(Number(e.target.value))}
                className="hidden md:block w-16 studio-slider"
              />
              <button
                type="button"
                title="Zoom in"
                disabled={zoom >= MAX_ZOOM - 0.001}
                onClick={() => zoomUtilityTo(zoom * 1.25)}
                className="hidden sm:flex p-1 rounded text-[#98a0ae] hover:text-white hover:bg-[#242731] disabled:opacity-35"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono tabular-nums text-[#98a0ae] w-10 text-right">
                {Math.round(zoom * 100)}%
              </span>
            </div>

            {/* Right quick status + Inspector / Layers toggle */}
            <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
              <span className="hidden xl:inline text-[10px] font-mono tabular-nums text-[#7f8796]">
                {scene.label.w}×{scene.label.h}mm · {wDots}×{hDots} · D{scene.density}
              </span>
              {/* Mobile Inspector / Layers toggle */}
              <button
                type="button"
                onClick={() => {
                  if (bottomOpen && inspectorTab === 'layers') {
                    setBottomOpen(false);
                  } else {
                    setInspectorTab('layers');
                    setBottomOpen(true);
                  }
                }}
                title="Toggle Layers"
                className={`min-[900px]:hidden flex items-center gap-1 px-2 py-1 rounded text-[11px] border transition-colors ${
                  bottomOpen && inspectorTab === 'layers'
                    ? 'bg-[#e85d2a]/15 border-[#e85d2a]/60 text-white'
                    : 'bg-[#1b1d23] border-[#2c303a] text-[#98a0ae] hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="font-mono text-[10px]">{scene.elements.length}</span>
              </button>
              {/* Desktop Inspector / Layers panel toggle */}
              <button
                type="button"
                onClick={() => {
                  if (inspectorOpen) {
                    setInspectorOpen(false);
                  } else {
                    if (!selectedElement && !inspectorPinned) setInspectorTab('layers');
                    setInspectorOpen(true);
                  }
                }}
                title={inspectorOpen ? 'Hide Inspector & Layers panel (I / Ctrl+\\)' : 'Show Inspector & Layers panel (I / Ctrl+\\)'}
                className={`hidden min-[900px]:flex items-center gap-1 px-2 py-1 rounded text-[11px] border transition-colors ${
                  inspectorOpen
                    ? 'bg-[#e85d2a]/15 border-[#e85d2a]/60 text-white'
                    : 'bg-[#1b1d23] border-[#2c303a] text-[#98a0ae] hover:text-white'
                }`}
              >
                {inspectorOpen ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
                <span className="hidden lg:inline">{inspectorTab === 'layers' ? 'Layers' : 'Inspector'}</span>
              </button>
            </div>
          </div>

          {/* Interactive Fabric.js Label Canvas */}
          <LabelStage
            stageRef={stageRef}
            scene={scene}
            zoom={zoom}
            pan={pan}
            pxPerMm={SCREEN_PX_PER_MM}
            showGrid={showGrid}
            lockDrag={lockDrag}
            selectedId={selectedId}
            inkCanvas={inkCanvas}
            cropMode={cropMode}
            eraserMode={eraserMode}
            eraserSizePx={eraserSizePx}
            eraserRestore={eraserRestore}
            onZoomPanChange={handleZoomPanChange}
            onFitView={fitZoomToStage}
            onSelect={handleSelectElement}
            onChangeElement={handleChangeElement}
            onDuplicateElement={handleDuplicateElement}
            onDuplicateAtPosition={handleDuplicateAtPosition}
            onDeleteElement={handleDeleteElement}
            onReorderElement={handleReorderElement}
            onCenterElement={handleCenterElement}
            onSaveSnippet={handleSaveSnippet}
            onCopyElement={handleCopyElement}
            onToggleCrop={(v) => {
              setCropMode(v);
              if (v) setEraserMode(false);
            }}
            onToggleEraser={(v) => {
              setEraserMode(v);
              if (v) setCropMode(false);
            }}
            onExitNup={() => handleUpdateScene({ nup: { ...scene.nup, enabled: false } }, 'Exit N-up')}
            onOpenMobileInspector={() => {
              setInspectorTab('inspector');
              setBottomOpen(true);
            }}
          />

          {/* 4. MOBILE BOTTOM SHEET (Inspector | Layers — shares the exact same menu as Desktop Right Panel) */}
          <BottomPanel
            open={bottomOpen}
            activeTab={inspectorTab}
            elementCount={scene.elements.length}
            height={bottomHeight}
            expandedMobile={bottomExpandedMobile}
            hasSelection={Boolean(selectedElement)}
            renderContent={() => renderInspectorContent(true)}
            onTabChange={setInspectorTab}
            onResize={setBottomHeight}
            onToggleExpandMobile={() => setBottomExpandedMobile((v) => !v)}
            onClose={() => {
              setBottomOpen(false);
              setBottomExpandedMobile(false);
            }}
          />
        </main>

        {/* 3. CONTEXTUAL RIGHT PANEL (Inspector | Layers, Desktop ≥ 900px; auto-closes when deselected unless pinned or on Layers) */}
        {(selectedElement || inspectorPinned || inspectorTab === 'layers') && inspectorOpen && (
          <div className="hidden min-[900px]:flex z-10">{renderInspectorContent(false)}</div>
        )}
      </div>

      {/* FR-7 Print Review Modal */}
      <PrintReviewModal
        open={reviewOpen}
        scene={scene}
        printer={printer}
        initialMode={reviewInitialMode}
        onClose={() => setReviewOpen(false)}
        onUpdateQuality={(patch) => handleUpdateScene(patch)}
        onLogJob={handleLogJob}
        onLog={appendLog}
        onTelemetry={setPacketTelemetry}
        onToast={showToast}
      />

      {/* FR-15 Printer Bridge Info Modal */}
      <PrinterInfoModal
        open={printerModalOpen}
        status={printer}
        onClose={() => setPrinterModalOpen(false)}
        onSaveBridgeUrl={(url) => {
          try {
            localStorage.setItem(STORAGE_KEYS.bridgeUrl, url);
          } catch {
            // ignore
          }
          printerClient.setChoice('bridge', url);
          setTransportKind('bridge');
          setPrinter((prev) => ({ ...prev, bridgeUrl: url }));
          pollPrinter(url);
          showToast(url ? 'Updated bridge URL' : 'Switched to offline export mode');
        }}
        onSaveThreshold={(pct) => {
          try {
            localStorage.setItem(STORAGE_KEYS.lowBattery, String(pct));
          } catch {
            // ignore
          }
          setPrinter((prev) => ({ ...prev, lowBatteryThreshold: pct }));
        }}
        onPollNow={() => pollPrinter()}
        transportKind={transportKind}
        webBleSupported={printerClient.isWebBleSupported()}
        webBleConnected={printerClient.isWebBleConnected()}
        onConnectWebBle={async () => {
          try {
            await printerClient.connectWebBle();
            setWebBleTick((n) => n + 1);
            showToast('Printer connected (Web Bluetooth)');
            await pollPrinter();
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Web Bluetooth connect failed');
          }
        }}
        onUseWebBle={() => {
          printerClient.setChoice('webble');
          setTransportKind('webble');
          setWebBleTick((n) => n + 1);
          showToast('Transport: Web Bluetooth');
          void pollPrinter();
        }}
        onUseBridge={() => {
          printerClient.setChoice('bridge', printer.bridgeUrl);
          setTransportKind('bridge');
          showToast('Transport: HTTP bridge');
          void pollPrinter();
        }}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-20 lg:bottom-11 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#1d2027] border border-[#3a3e49] text-[12px] text-[#eceef2] shadow-2xl pointer-events-none whitespace-nowrap max-w-[92vw] truncate">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
