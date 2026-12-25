import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas as FabricCanvas, FabricObject, Rect } from 'fabric';
import {
  Copy,
  Crosshair,
  Crop,
  Eraser,
  Layers,
  Trash2,
  BookmarkPlus,
  ArrowUpToLine,
  ArrowDownToLine,
  SlidersHorizontal,
  Maximize2,
  Plus,
  Minus,
} from 'lucide-react';
import type { ImageElement, LabelScene, SceneElement } from '../types/studio';
import { computeDivideLayout } from '../engine/thermalEngine';
import { clamp, round1 } from '../utils/storage';
import { DraftingRulers } from './DraftingRulers';

export const MIN_ZOOM = 0.15;
export const MAX_ZOOM = 6.0;
const ZOOM_STEP_FACTOR = 1.25;

interface LabelStageProps {
  scene: LabelScene;
  zoom: number;
  pan: { x: number; y: number };
  pxPerMm: number;
  showGrid: boolean;
  lockDrag: boolean;
  selectedId: string | null;
  inkCanvas: HTMLCanvasElement | null;
  cropMode: boolean;
  eraserMode: boolean;
  eraserSizePx: number;
  eraserRestore: boolean;
  onZoomPanChange: (zoom: number, pan: { x: number; y: number }) => void;
  onFitView: () => void;
  onSelect: (id: string | null) => void;
  onChangeElement: (id: string, patch: Partial<SceneElement>, commit?: boolean, historyLabel?: string) => void;
  onDuplicateElement: (id: string, offsetMm?: { dx: number; dy: number }) => void;
  onDuplicateAtPosition: (id: string, x: number, y: number) => void;
  onDeleteElement: (id: string) => void;
  onReorderElement: (id: string, dir: 'front' | 'back') => void;
  onCenterElement: (id: string, axis: 'h' | 'v') => void;
  onSaveSnippet: (id: string) => void;
  onCopyElement: (id: string) => void;
  onToggleCrop: (v: boolean) => void;
  onToggleEraser: (v: boolean) => void;
  onExitNup?: () => void;
  onOpenMobileInspector?: () => void;
  stageRef?: React.RefObject<HTMLDivElement | null>;
}

interface LiveReadout {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  mode: 'move' | 'scale' | 'rotate';
  screenX: number;
  screenY: number;
  distLeft: number;
  distTop: number;
  distRight: number;
  distBottom: number;
  snapX: number | null;
  snapY: number | null;
  nearestGapLabel?: string;
}

interface ContextMenuState {
  x: number;
  y: number;
  elementId: string;
}

function getElementHeightMm(el: SceneElement): number {
  if (el.type === 'text') {
    if (el.h && el.h > 0) return round1(el.h);
    const size = el.size || 4;
    const lh = el.lineHeight || 1.2;
    const pad = el.padding ?? (el.border || el.invert ? Math.max(0.6, size * 0.16) : 0);
    const innerW = Math.max(2, (el.w || 20) - pad * 2);
    const avgCharW = size * 0.56;
    const maxCharsPerLine = Math.max(1, Math.floor(innerW / Math.max(0.5, avgCharW)));
    const paragraphs = (el.text || '').split('\n');
    let totalLines = 0;
    for (const p of paragraphs) {
      if (el.wrap === false) {
        totalLines += 1;
      } else {
        totalLines += Math.max(1, Math.ceil(Math.max(1, p.length) / maxCharsPerLine));
      }
    }
    return round1(Math.max(size, totalLines * size * lh + pad * 2));
  }
  if (el.type === 'counter') {
    if (el.h && el.h > 0) return round1(el.h);
    const size = el.size || 4;
    const lh = el.lineHeight || 1.2;
    const pad = el.padding ?? (el.border || el.invert ? Math.max(0.6, size * 0.16) : 0);
    return round1(Math.max(size, size * lh + pad * 2));
  }
  if (el.type === 'shape' && el.kind === 'line') {
    return round1(Math.max(1.8, el.h || 0.5));
  }
  if (el.type === 'markdown') {
    return round1(Math.max(6, el.h || 20));
  }
  if (el.type === 'svg') {
    return round1(Math.max(4, el.h || 18));
  }
  return round1(Math.max(1, el.h ?? 8));
}

export const LabelStage: React.FC<LabelStageProps> = ({
  scene,
  zoom,
  pan,
  pxPerMm,
  showGrid,
  lockDrag,
  selectedId,
  inkCanvas,
  cropMode,
  eraserMode,
  eraserSizePx,
  eraserRestore,
  onZoomPanChange,
  onFitView,
  onSelect,
  onChangeElement,
  onDuplicateElement,
  onDuplicateAtPosition,
  onDeleteElement,
  onReorderElement,
  onCenterElement,
  onSaveSnippet,
  onCopyElement,
  onToggleCrop,
  onToggleEraser,
  onExitNup,
  onOpenMobileInspector,
  stageRef,
}) => {
  const internalStageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = stageRef || internalStageRef;
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const fabricRef = useRef<FabricCanvas | null>(null);
  const inkDisplayRef = useRef<HTMLCanvasElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const objMapRef = useRef<Map<string, FabricObject>>(new Map());
  const sceneRef = useRef<LabelScene>(scene);
  const pxRef = useRef<number>(pxPerMm);
  const zoomRef = useRef<number>(zoom);
  const panRef = useRef<{ x: number; y: number }>(pan);
  const interactiveDisabledRef = useRef<boolean>(cropMode || eraserMode || scene.nup.enabled);
  const isPinchingRef = useRef<boolean>(false);
  const isTransformingRef = useRef<boolean>(false);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const bgPanRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);
  const altCloneRef = useRef<{ active: boolean; sourceId: string; origX: number; origY: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const isUpdatingFromReactRef = useRef(false);

  const [liveReadout, setLiveReadout] = useState<LiveReadout | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);

  // Latest callbacks & gesture state refs so event handlers never go stale
  const cbRef = useRef({
    onSelect,
    onChangeElement,
    onDuplicateAtPosition,
    onZoomPanChange,
  });
  cbRef.current = { onSelect, onChangeElement, onDuplicateAtPosition, onZoomPanChange };
  sceneRef.current = scene;
  pxRef.current = pxPerMm;
  zoomRef.current = zoom;
  panRef.current = pan;
  interactiveDisabledRef.current = cropMode || eraserMode || scene.nup.enabled;

  const widthPx = Math.round(scene.label.w * pxPerMm);
  const heightPx = Math.round(scene.label.h * pxPerMm);

  const displayWmm = scene.nup.enabled
    ? Math.min(50, scene.nup.cols * scene.nup.tileW + Math.max(0, scene.nup.cols - 1) * scene.nup.gutterMm)
    : scene.label.w;
  const displayHmm = scene.nup.enabled
    ? Math.min(200, scene.nup.rows * scene.nup.tileH + Math.max(0, scene.nup.rows - 1) * scene.nup.gutterMm)
    : scene.label.h;
  const displayWPx = Math.round(displayWmm * pxPerMm);
  const displayHPx = Math.round(displayHmm * pxPerMm);

  // Paint authoritative 1-bit #ink layer from thermalEngine output
  useEffect(() => {
    const dest = inkDisplayRef.current;
    if (!dest) return;
    dest.width = displayWPx;
    dest.height = displayHPx;
    const ctx = dest.getContext('2d')!;
    ctx.clearRect(0, 0, displayWPx, displayHPx);
    if (inkCanvas) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(inkCanvas, 0, 0, displayWPx, displayHPx);
    }
  }, [inkCanvas, displayWPx, displayHPx]);

  // Dismiss context menu on outside click
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, [contextMenu]);

  // zoomToPoint helper shared by pinch, wheel, and stacked + / - controls
  const applyZoomAtClientPoint = useCallback((nextZoom: number, clientX: number, clientY: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const prevZ = zoomRef.current;
    const clampedZ = Math.round(clamp(nextZoom, MIN_ZOOM, MAX_ZOOM) * 1000) / 1000;
    const sheetX = (localX - panRef.current.x) / prevZ;
    const sheetY = (localY - panRef.current.y) / prevZ;
    const nextPan = {
      x: localX - sheetX * clampedZ,
      y: localY - sheetY * clampedZ,
    };
    zoomRef.current = clampedZ;
    panRef.current = nextPan;
    cbRef.current.onZoomPanChange(clampedZ, nextPan);
  }, [viewportRef]);

  const zoomAtViewportCenter = useCallback(
    (factor: number) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      applyZoomAtClientPoint(zoomRef.current * factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
    },
    [viewportRef, applyZoomAtClientPoint]
  );

  // Prevent browser hijack: passive:false wheel (Ctrl/Cmd+wheel zoom, regular wheel pan) & multi-touch guard
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0028);
        applyZoomAtClientPoint(zoomRef.current * factor, e.clientX, e.clientY);
      } else {
        e.preventDefault();
        const nextPan = {
          x: panRef.current.x - e.deltaX,
          y: panRef.current.y - e.deltaY,
        };
        panRef.current = nextPan;
        cbRef.current.onZoomPanChange(zoomRef.current, nextPan);
      }
    };

    const handleTouchGuard = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    };

    vp.addEventListener('wheel', handleWheel, { passive: false });
    vp.addEventListener('touchstart', handleTouchGuard, { passive: false });
    vp.addEventListener('touchmove', handleTouchGuard, { passive: false });
    return () => {
      vp.removeEventListener('wheel', handleWheel);
      vp.removeEventListener('touchstart', handleTouchGuard);
      vp.removeEventListener('touchmove', handleTouchGuard);
    };
  }, [viewportRef, applyZoomAtClientPoint]);

  // Two-finger pinch-to-zoom + pan & background single-pointer pan
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const map = activePointersRef.current;
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (map.size === 2) {
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      bgPanRef.current = null;
      isPinchingRef.current = true;
      const fc = fabricRef.current;
      if (fc) {
        fc.selection = false;
        fc.skipTargetFind = true;
        fc.requestRenderAll();
      }
      return;
    }

    // Single-pointer drag on empty dark viewport area pans the canvas
    const target = e.target as HTMLElement;
    const isBgTap = target === e.currentTarget || target.dataset?.viewportBg === 'true';
    if (map.size === 1 && isBgTap) {
      bgPanRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const map = activePointersRef.current;
    if (!map.has(e.pointerId)) return;

    const prevPt = map.get(e.pointerId)!;
    const nextPt = { x: e.clientX, y: e.clientY };

    if (map.size === 2) {
      e.preventDefault();
      const entries = Array.from(map.entries());
      const otherEntry = entries.find(([id]) => id !== e.pointerId);
      if (!otherEntry) return;
      const otherPt = otherEntry[1];

      const prevDist = Math.hypot(prevPt.x - otherPt.x, prevPt.y - otherPt.y);
      const currDist = Math.hypot(nextPt.x - otherPt.x, nextPt.y - otherPt.y);
      const prevMidX = (prevPt.x + otherPt.x) / 2;
      const prevMidY = (prevPt.y + otherPt.y) / 2;
      const currMidX = (nextPt.x + otherPt.x) / 2;
      const currMidY = (nextPt.y + otherPt.y) / 2;

      map.set(e.pointerId, nextPt);

      const vp = viewportRef.current;
      if (!vp || prevDist < 8) return;
      const rect = vp.getBoundingClientRect();
      const prevZ = zoomRef.current;
      const ratio = currDist / prevDist;
      const nextZ = Math.round(clamp(prevZ * ratio, MIN_ZOOM, MAX_ZOOM) * 1000) / 1000;

      const prevLocalX = prevMidX - rect.left;
      const prevLocalY = prevMidY - rect.top;
      const currLocalX = currMidX - rect.left;
      const currLocalY = currMidY - rect.top;

      // Keep pinch midpoint locked in sheet space while applying midpoint delta pan
      const sheetX = (prevLocalX - panRef.current.x) / prevZ;
      const sheetY = (prevLocalY - panRef.current.y) / prevZ;
      const nextPan = {
        x: currLocalX - sheetX * nextZ,
        y: currLocalY - sheetY * nextZ,
      };
      zoomRef.current = nextZ;
      panRef.current = nextPan;
      cbRef.current.onZoomPanChange(nextZ, nextPan);
      return;
    }

    map.set(e.pointerId, nextPt);

    if (bgPanRef.current && bgPanRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - bgPanRef.current.lastX;
      const dy = e.clientY - bgPanRef.current.lastY;
      bgPanRef.current.lastX = e.clientX;
      bgPanRef.current.lastY = e.clientY;
      const nextPan = { x: panRef.current.x + dx, y: panRef.current.y + dy };
      panRef.current = nextPan;
      cbRef.current.onZoomPanChange(zoomRef.current, nextPan);
    }
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const map = activePointersRef.current;
    map.delete(e.pointerId);
    if (bgPanRef.current?.pointerId === e.pointerId) {
      bgPanRef.current = null;
    }
    if (isPinchingRef.current && map.size < 2) {
      isPinchingRef.current = false;
      const fc = fabricRef.current;
      if (fc) {
        fc.skipTargetFind = interactiveDisabledRef.current;
        fc.requestRenderAll();
      }
    }
  };

  // Initialize Fabric.js interactive canvas ONCE
  useEffect(() => {
    if (!canvasElRef.current) return;
    const fc = new FabricCanvas(canvasElRef.current, {
      width: widthPx,
      height: heightPx,
      backgroundColor: 'transparent',
      selection: false,
      preserveObjectStacking: true,
      stopContextMenu: true,
      fireRightClick: true,
    });
    fabricRef.current = fc;

    const computeSnapAndReadout = (
      target: FabricObject,
      el: SceneElement,
      mode: 'move' | 'scale' | 'rotate'
    ): LiveReadout => {
      const s = pxRef.current;
      const sc = sceneRef.current;
      const sx = target.scaleX || 1;
      const sy = target.scaleY || 1;
      const boxW = (target.width || 1) * sx;
      const boxH = (target.height || 1) * sy;
      const wMm = round1(Math.max(1, boxW / s));
      const hMm = round1(Math.max(0.5, boxH / s));
      // Target uses center origin to match thermalEngine.ts rotation pivot
      let xMm = round1(((target.left || 0) - boxW / 2) / s);
      let yMm = round1(((target.top || 0) - boxH / 2) / s);
      const angle = round1(((target.angle || 0) % 360 + 360) % 360);

      let snapX: number | null = null;
      let snapY: number | null = null;
      let nearestGapLabel: string | undefined;

      if (mode === 'move') {
        const tol = 0.7; // mm snap tolerance
        const labelCX = sc.label.w / 2;
        const labelCY = sc.label.h / 2;
        const objCX = xMm + wMm / 2;
        const objCY = yMm + hMm / 2;

        if (Math.abs(objCX - labelCX) < tol) {
          xMm = round1(labelCX - wMm / 2);
          target.set('left', (xMm + wMm / 2) * s);
          snapX = labelCX;
        }
        if (Math.abs(objCY - labelCY) < tol) {
          yMm = round1(labelCY - hMm / 2);
          target.set('top', (yMm + hMm / 2) * s);
          snapY = labelCY;
        }

        // Check alignment with neighbor elements
        let bestDist = Infinity;
        for (const other of sc.elements) {
          if (other.id === el.id) continue;
          const oh = getElementHeightMm(other);
          const otherCX = other.x + other.w / 2;
          const otherCY = other.y + oh / 2;
          if (snapX === null && Math.abs(xMm - other.x) < tol) {
            xMm = other.x;
            target.set('left', (xMm + wMm / 2) * s);
            snapX = other.x;
          } else if (snapX === null && Math.abs(objCX - otherCX) < tol) {
            xMm = round1(otherCX - wMm / 2);
            target.set('left', (xMm + wMm / 2) * s);
            snapX = otherCX;
          }
          if (snapY === null && Math.abs(yMm - other.y) < tol) {
            yMm = other.y;
            target.set('top', (yMm + hMm / 2) * s);
            snapY = other.y;
          } else if (snapY === null && Math.abs(objCY - otherCY) < tol) {
            yMm = round1(otherCY - hMm / 2);
            target.set('top', (yMm + hMm / 2) * s);
            snapY = otherCY;
          }
          const vGap = yMm >= other.y + oh ? yMm - (other.y + oh) : other.y >= yMm + hMm ? other.y - (yMm + hMm) : -1;
          if (vGap >= 0 && vGap < bestDist) {
            bestDist = vGap;
            nearestGapLabel = `${round1(vGap)} mm gap`;
          }
        }
      }

      const distLeft = round1(xMm);
      const distTop = round1(yMm);
      const distRight = round1(sc.label.w - (xMm + wMm));
      const distBottom = round1(sc.label.h - (yMm + hMm));

      return {
        x: xMm,
        y: yMm,
        w: wMm,
        h: hMm,
        angle,
        mode,
        screenX: target.left || 0,
        screenY: Math.max(0, (target.top || 0) - boxH / 2),
        distLeft,
        distTop,
        distRight,
        distBottom,
        snapX,
        snapY,
        nearestGapLabel,
      };
    };

    const getElByObj = (obj?: FabricObject | null): SceneElement | null => {
      if (!obj) return null;
      const id = (obj as FabricObject & { __elId?: string }).__elId;
      if (!id) return null;
      return sceneRef.current.elements.find((e) => e.id === id) || null;
    };

    fc.on('selection:created', (e) => {
      if (isUpdatingFromReactRef.current || isPinchingRef.current) return;
      const el = getElByObj(e.selected?.[0]);
      cbRef.current.onSelect(el ? el.id : null);
    });
    fc.on('selection:updated', (e) => {
      if (isUpdatingFromReactRef.current || isPinchingRef.current) return;
      const el = getElByObj(e.selected?.[0]);
      cbRef.current.onSelect(el ? el.id : null);
    });
    fc.on('selection:cleared', () => {
      if (isUpdatingFromReactRef.current || isPinchingRef.current) return;
      cbRef.current.onSelect(null);
      setLiveReadout(null);
    });

    fc.on('mouse:down', (opt) => {
      if (isPinchingRef.current) return;
      const e = opt.e as MouseEvent;
      const el = getElByObj(opt.target);

      // Right-click opens context menu (FR-10)
      if (e.button === 2 && el) {
        cbRef.current.onSelect(el.id);
        setContextMenu({ x: e.clientX, y: e.clientY, elementId: el.id });
        return;
      }

      // FR-8 Alt/Option + drag prepares duplicate-on-drop
      if (e.altKey && el) {
        altCloneRef.current = { active: true, sourceId: el.id, origX: el.x, origY: el.y };
      } else {
        altCloneRef.current = null;
      }

      // Long-press touch context menu (FR-10)
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      if (el && (opt.e as PointerEvent).pointerType === 'touch') {
        const cx = (opt.e as TouchEvent).touches?.[0]?.clientX ?? e.clientX;
        const cy = (opt.e as TouchEvent).touches?.[0]?.clientY ?? e.clientY;
        longPressTimerRef.current = window.setTimeout(() => {
          if (isPinchingRef.current) return;
          setContextMenu({ x: cx, y: cy, elementId: el.id });
        }, 550);
      }

      if (!opt.target) {
        cbRef.current.onSelect(null);
      }
    });

    fc.on('mouse:move', (opt) => {
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      const el = getElByObj(opt.target);
      setHoverId(el ? el.id : null);
    });

    fc.on('mouse:up', () => {
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      isTransformingRef.current = false;
      altCloneRef.current = null;
      setLiveReadout(null);
    });

    fc.on('object:moving', (opt) => {
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      isTransformingRef.current = true;
      const obj = opt.target;
      const el = getElByObj(obj);
      if (!obj || !el) return;
      const readout = computeSnapAndReadout(obj, el, 'move');
      setLiveReadout(readout);
      if (!altCloneRef.current?.active) {
        cbRef.current.onChangeElement(el.id, { x: readout.x, y: readout.y }, false);
      }
    });

    fc.on('object:scaling', (opt) => {
      isTransformingRef.current = true;
      const obj = opt.target;
      const el = getElByObj(obj);
      if (!obj || !el) return;
      const readout = computeSnapAndReadout(obj, el, 'scale');
      setLiveReadout(readout);
    });

    fc.on('object:rotating', (opt) => {
      isTransformingRef.current = true;
      const obj = opt.target;
      const el = getElByObj(obj);
      if (!obj || !el) return;
      const readout = computeSnapAndReadout(obj, el, 'rotate');
      setLiveReadout(readout);
    });

    fc.on('object:modified', (opt) => {
      isTransformingRef.current = false;
      const obj = opt.target;
      const el = getElByObj(obj);
      if (!obj || !el) return;
      const s = pxRef.current;
      const sx = obj.scaleX || 1;
      const sy = obj.scaleY || 1;
      const boxW = (obj.width || 1) * sx;
      const boxH = (obj.height || 1) * sy;
      const sc = sceneRef.current;
      const nx = round1(clamp(((obj.left || 0) - boxW / 2) / s, 0, sc.label.w - 1));
      const ny = round1(clamp(((obj.top || 0) - boxH / 2) / s, 0, sc.label.h - 1));
      const nw = round1(clamp(boxW / s, 2, sc.label.w));
      const nh = round1(clamp(boxH / s, 0.5, sc.label.h));
      const angle = round1((((obj.angle || 0) % 360) + 360) % 360);

      // Handle Alt+drag clone drop (FR-8)
      if (altCloneRef.current?.active && altCloneRef.current.sourceId === el.id) {
        altCloneRef.current = null;
        const origH = getElementHeightMm(el) * s;
        obj.set({ scaleX: 1, scaleY: 1, left: (el.x + el.w / 2) * s, top: el.y * s + origH / 2 });
        obj.setCoords();
        cbRef.current.onDuplicateAtPosition(el.id, nx, ny);
        setLiveReadout(null);
        return;
      }

      if (el.type === 'text' || el.type === 'counter') {
        const nextSize = round1(clamp((el.size || 6) * Math.sqrt(sx * sy), 1.5, 22));
        cbRef.current.onChangeElement(
          el.id,
          { x: nx, y: ny, w: nw, size: nextSize, angle },
          true,
          `Transform ${el.type}`
        );
      } else if (el.type === 'shape' && el.kind === 'line') {
        cbRef.current.onChangeElement(
          el.id,
          { x: nx, y: ny, w: nw, angle },
          true,
          'Move line'
        );
      } else {
        cbRef.current.onChangeElement(
          el.id,
          { x: nx, y: ny, w: nw, h: nh, angle },
          true,
          `Transform ${el.type}`
        );
      }
      obj.set({ scaleX: 1, scaleY: 1 });
      setLiveReadout(null);
    });

    return () => {
      fc.dispose();
      fabricRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recalculate Fabric offset whenever viewport zoom/pan, canvas size, or container layout changes
  useEffect(() => {
    const fc = fabricRef.current;
    if (!fc) return;
    fc.calcOffset();
  }, [zoom, pan.x, pan.y, widthPx, heightPx]);

  useEffect(() => {
    const vp = viewportRef.current;
    const fc = fabricRef.current;
    if (!vp || !fc) return;
    const ro = new ResizeObserver(() => {
      fc.calcOffset();
    });
    ro.observe(vp);
    const refreshOffset = () => {
      fc.calcOffset();
    };
    fc.on('mouse:down:before', refreshOffset);
    window.addEventListener('resize', refreshOffset);
    return () => {
      ro.disconnect();
      fc.off('mouse:down:before', refreshOffset);
      window.removeEventListener('resize', refreshOffset);
    };
  }, []);

  // Sync Fabric canvas dimensions & objects whenever scene, zoom, lockDrag, or selectedId changes
  useEffect(() => {
    const fc = fabricRef.current;
    if (!fc) return;
    isUpdatingFromReactRef.current = true;

    // Only call setDimensions when actual canvas size changes so active drags/clicks are never reset
    if (fc.getWidth() !== widthPx || fc.getHeight() !== heightPx) {
      fc.setDimensions({ width: widthPx, height: heightPx });
    }
    fc.calcOffset();

    // Remove stale objects
    const activeIds = new Set(scene.elements.map((e) => e.id));
    for (const [id, obj] of objMapRef.current.entries()) {
      if (!activeIds.has(id)) {
        fc.remove(obj);
        objMapRef.current.delete(id);
      }
    }

    // Add or update transparent hit-proxies matching scene elements in exact mm coordinates (center-origin)
    const interactiveDisabled = cropMode || eraserMode || scene.nup.enabled;
    fc.skipTargetFind = interactiveDisabled || isPinchingRef.current;

    // Toggle pointer-events on Fabric's wrapper so N-up preview never swallows dead clicks
    if (fc.wrapperEl) {
      fc.wrapperEl.style.pointerEvents = interactiveDisabled ? 'none' : 'auto';
      fc.wrapperEl.style.display = scene.nup.enabled ? 'none' : 'block';
    }

    const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
    const effCornerSize = Math.round(clamp((isTouch ? 15 : 9) / Math.max(0.2, zoom), 5, 22));
    const effBorderScale = clamp(1.5 / Math.max(0.2, zoom), 0.6, 3.5);

    scene.elements.forEach((el, idx) => {
      const hMm = getElementHeightMm(el);
      const x = el.x * pxPerMm;
      const y = el.y * pxPerMm;
      const w = Math.max(8, el.w * pxPerMm);
      const h = Math.max(8, hMm * pxPerMm);
      const cx = x + w / 2;
      const cy = y + h / 2;
      const isHovered = hoverId === el.id && selectedId !== el.id;

      let obj = objMapRef.current.get(el.id) as (Rect & { __elId?: string }) | undefined;
      if (!obj) {
        obj = new Rect({
          left: cx,
          top: cy,
          width: w,
          height: h,
          originX: 'center',
          originY: 'center',
          angle: el.angle || 0,
          fill: 'rgba(0,0,0,0)',
          stroke: 'rgba(0,0,0,0)',
          strokeWidth: 0,
          borderColor: '#e85d2a',
          cornerColor: '#ffffff',
          cornerStrokeColor: '#e85d2a',
          cornerStyle: 'rect',
          cornerSize: effCornerSize,
          touchCornerSize: Math.round(clamp(28 / Math.max(0.2, zoom), 12, 42)),
          transparentCorners: false,
          padding: isTouch ? 3 : 1,
          borderScaleFactor: effBorderScale,
          objectCaching: false,
        }) as Rect & { __elId?: string };
        obj.__elId = el.id;
        fc.add(obj);
        objMapRef.current.set(el.id, obj);
      } else {
        obj.set({
          cornerSize: effCornerSize,
          touchCornerSize: Math.round(clamp(28 / Math.max(0.2, zoom), 12, 42)),
          borderScaleFactor: effBorderScale,
          stroke: isHovered ? 'rgba(232,93,42,0.55)' : 'rgba(0,0,0,0)',
          strokeWidth: isHovered ? Math.max(0.8, 1.2 / Math.max(0.2, zoom)) : 0,
          strokeDashArray: isHovered ? [4, 3] : undefined,
        });
        // Avoid overwriting geometry mid-drag/scale/rotate
        if (!(isTransformingRef.current && selectedId === el.id)) {
          obj.set({
            left: cx,
            top: cy,
            width: w,
            height: h,
            scaleX: 1,
            scaleY: 1,
            angle: el.angle || 0,
          });
        }
      }

      const locked = interactiveDisabled || Boolean(el.locked) || (lockDrag && selectedId === el.id);
      obj.set({
        visible: el.visible !== false,
        selectable: !interactiveDisabled && el.visible !== false,
        evented: !interactiveDisabled && el.visible !== false,
        lockMovementX: locked,
        lockMovementY: locked,
        lockScalingX: locked || (el.type === 'image' && (cropMode || eraserMode)),
        lockScalingY: locked || (el.type === 'shape' && el.kind === 'line'),
        lockRotation: locked || (el.type === 'image' && (cropMode || eraserMode)),
      });
      if (!(isTransformingRef.current && selectedId === el.id)) {
        obj.setCoords();
      }
      fc.moveObjectTo(obj, idx);
    });

    if (selectedId && objMapRef.current.has(selectedId) && !interactiveDisabled) {
      if (fc.getActiveObject() !== objMapRef.current.get(selectedId)) {
        fc.setActiveObject(objMapRef.current.get(selectedId)!);
      }
    } else if (!selectedId || interactiveDisabled) {
      if (fc.getActiveObject()) fc.discardActiveObject();
    }

    fc.requestRenderAll();
    isUpdatingFromReactRef.current = false;
  }, [scene, pxPerMm, widthPx, heightPx, zoom, selectedId, lockDrag, cropMode, eraserMode, hoverId]);

  const selectedEl = scene.elements.find((e) => e.id === selectedId) || null;
  const selectedImg = selectedEl?.type === 'image' ? (selectedEl as ImageElement) : null;

  // Quick selection toolbar position (FR-8 touch-friendly duplicate/crop/delete handle)
  const toolbarPos = selectedEl && !cropMode && !eraserMode && !liveReadout && !scene.nup.enabled
    ? {
        left: clamp(selectedEl.x * pxPerMm, 0, Math.max(0, widthPx - 168)),
        top: selectedEl.y * pxPerMm > 38 ? selectedEl.y * pxPerMm - 34 : Math.min(heightPx + 8, (selectedEl.y + getElementHeightMm(selectedEl)) * pxPerMm + 8),
      }
    : null;

  const activeRulerRect = selectedEl
    ? { x: selectedEl.x, y: selectedEl.y, w: selectedEl.w, h: getElementHeightMm(selectedEl) }
    : null;

  return (
    <div
      ref={viewportRef}
      data-viewport-bg="true"
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={handleViewportPointerUp}
      onPointerCancel={handleViewportPointerUp}
      style={{ touchAction: 'none' }}
      className="relative flex-1 overflow-hidden touch-none select-none bg-[#111214]"
    >
      <div
        className="absolute top-0 left-0 will-change-transform"
        style={{
          width: Math.round(displayWmm * pxPerMm),
          height: Math.round(displayHmm * pxPerMm),
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
      >
        {/* Precision mm drafting rulers (FR-6) */}
        <DraftingRulers
          widthMm={displayWmm}
          heightMm={displayHmm}
          pxPerMm={pxPerMm}
          activeRect={scene.nup.enabled ? null : activeRulerRect}
        />

        {/* Tactile thermal paper sheet */}
        <div
          ref={paperRef}
          className="relative bg-[#fcfcfa] shadow-[0_22px_60px_rgba(0,0,0,0.65),0_0_0_1px_rgba(255,255,255,0.08)]"
          style={{
            width: Math.round(displayWmm * pxPerMm),
            height: Math.round(displayHmm * pxPerMm),
          }}
        >
          {/* Optional 5 mm drafting grid */}
          {showGrid && (
            <div
              className="absolute inset-0 pointer-events-none z-10 opacity-60"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(30,64,175,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(30,64,175,0.09) 1px, transparent 1px)',
                backgroundSize: `${5 * pxPerMm}px ${5 * pxPerMm}px`,
              }}
            />
          )}

          {/* Bleed margin guide */}
          {scene.bleed && (
            <div
              className="absolute pointer-events-none z-10 border border-dashed border-[#e85d2a]/60"
              style={{ inset: Math.round(1.5 * pxPerMm) }}
            />
          )}

          {/* Authoritative 1-bit thermal ink layer (FR-16 single render path) */}
          <canvas
            ref={inkDisplayRef}
            className="absolute inset-0 w-full h-full pointer-events-none z-[12] ink-crisp"
            style={{ width: '100%', height: '100%' }}
          />

          {/* Non-persisted Divide cut-grid overlay on image (FR-17) */}
          {!scene.nup.enabled &&
            scene.elements
              .filter((e): e is ImageElement => e.type === 'image' && Boolean(e.image.divide?.enabled))
              .map((imgEl) => {
                const div = imgEl.image.divide!;
                const { cols, rows } = computeDivideLayout(imgEl, div);
                const cells = [];
                for (let r = 0; r < rows; r++) {
                  for (let c = 0; c < cols; c++) {
                    cells.push(
                      <div
                        key={`${r}-${c}`}
                        className="absolute border border-dashed border-[#e85d2a] bg-[#e85d2a]/[0.04] flex items-start justify-start p-0.5"
                        style={{
                          left: `${(c / cols) * 100}%`,
                          top: `${(r / rows) * 100}%`,
                          width: `${100 / cols}%`,
                          height: `${100 / rows}%`,
                        }}
                      >
                        <span className="text-[9px] font-mono font-semibold text-[#e85d2a] bg-[#fcfcfa]/90 px-1 leading-tight">
                          {r + 1},{c + 1}
                        </span>
                      </div>
                    );
                  }
                }
                return (
                  <div
                    key={`div-${imgEl.id}`}
                    className="absolute pointer-events-none z-[18]"
                    style={{
                      left: imgEl.x * pxPerMm,
                      top: imgEl.y * pxPerMm,
                      width: imgEl.w * pxPerMm,
                      height: imgEl.h * pxPerMm,
                    }}
                  >
                    {cells}
                  </div>
                );
              })}

          {/* Fabric.js interactive layer (wrapped by Fabric inside .canvas-container at top:0 left:0) */}
          <canvas ref={canvasElRef} width={widthPx} height={heightPx} />

          {/* FR-6 Snap alignment guides while moving */}
          {liveReadout && liveReadout.snapX !== null && (
            <div
              className="absolute top-0 bottom-0 w-px bg-[#e85d2a] pointer-events-none z-30"
              style={{ left: liveReadout.snapX * pxPerMm }}
            />
          )}
          {liveReadout && liveReadout.snapY !== null && (
            <div
              className="absolute left-0 right-0 h-px bg-[#e85d2a] pointer-events-none z-30"
              style={{ top: liveReadout.snapY * pxPerMm }}
            />
          )}

          {/* FR-6 Floating live mm readout tooltip */}
          {liveReadout && (
            <div
              className="absolute z-40 pointer-events-none -translate-x-1/2 -translate-y-full px-2 py-1 rounded bg-[#14161a]/95 border border-[#3a3e49] text-[10px] font-mono tabular-nums text-[#eceef2] whitespace-nowrap shadow-lg"
              style={{
                left: liveReadout.screenX,
                top: Math.max(-8, liveReadout.screenY - 10),
              }}
            >
              {liveReadout.mode === 'rotate'
                ? `${liveReadout.angle}°`
                : `${liveReadout.x}, ${liveReadout.y} mm · ${liveReadout.w} × ${liveReadout.h} mm`}
              {liveReadout.nearestGapLabel && (
                <span className="text-[#e85d2a] ml-1.5">· {liveReadout.nearestGapLabel}</span>
              )}
            </div>
          )}

          {/* FR-8 Quick floating action toolbar near selected element */}
          {toolbarPos && selectedEl && (
            <div
              className="absolute z-40 flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-[#17181c] border border-[#323642] shadow-xl"
              style={{ left: toolbarPos.left, top: toolbarPos.top }}
            >
              {onOpenMobileInspector && (
                <button
                  type="button"
                  title="Edit properties"
                  onClick={onOpenMobileInspector}
                  className="lg:hidden px-2 py-1.5 rounded text-[11px] font-medium text-white bg-[#e85d2a] hover:bg-[#f26c3b] flex items-center gap-1"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Edit
                </button>
              )}
              <button
                type="button"
                title="Duplicate (Alt+Drag)"
                onClick={() => onDuplicateElement(selectedEl.id)}
                className="p-2 lg:p-1 rounded text-[#d5d9e2] hover:text-white hover:bg-[#2a2d36]"
              >
                <Copy className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
              </button>
              <button
                type="button"
                title="Center horizontally"
                onClick={() => onCenterElement(selectedEl.id, 'h')}
                className="p-2 lg:p-1 rounded text-[#d5d9e2] hover:text-white hover:bg-[#2a2d36]"
              >
                <Crosshair className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
              </button>
              {selectedEl.type === 'image' && (
                <>
                  <button
                    type="button"
                    title="Crop image"
                    onClick={() => onToggleCrop(true)}
                    className="p-2 lg:p-1 rounded text-[#d5d9e2] hover:text-white hover:bg-[#2a2d36]"
                  >
                    <Crop className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Eraser mask"
                    onClick={() => onToggleEraser(true)}
                    className="p-2 lg:p-1 rounded text-[#d5d9e2] hover:text-white hover:bg-[#2a2d36]"
                  >
                    <Eraser className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                title="Delete element"
                onClick={() => onDeleteElement(selectedEl.id)}
                className="p-2 lg:p-1 rounded text-[#e85d2a] hover:bg-[#e85d2a]/15"
              >
                <Trash2 className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
              </button>
            </div>
          )}

          {/* FR-18 Interactive on-canvas Crop Box overlay */}
          {cropMode && selectedImg && (
            <CropOverlay
              el={selectedImg}
              pxPerMm={pxPerMm}
              onApply={(crop) => {
                onChangeElement(selectedImg.id, { crop }, true, 'Crop image');
                onToggleCrop(false);
              }}
              onCancel={() => onToggleCrop(false)}
            />
          )}

          {/* FR-22 Interactive on-canvas Eraser Brush overlay */}
          {eraserMode && selectedImg && (
            <EraserOverlay
              el={selectedImg}
              pxPerMm={pxPerMm}
              brushSize={eraserSizePx}
              restore={eraserRestore}
              onCommitMask={(mask) => {
                onChangeElement(selectedImg.id, { mask }, true, eraserRestore ? 'Restore image mask' : 'Erase image mask');
              }}
              onDone={() => onToggleEraser(false)}
            />
          )}

          {/* Notice overlay when N-up sheet preview is active */}
          {scene.nup.enabled && (
            <div className="absolute inset-0 z-30 flex items-end justify-center p-2 pointer-events-none">
              <div className="pointer-events-auto flex items-center gap-2 px-2.5 py-1 rounded bg-[#14161a]/92 border border-[#3a3e49] text-[10px] text-[#eceef2] font-mono shadow-lg">
                <span>N-up {scene.nup.cols}×{scene.nup.rows} sheet preview</span>
                {onExitNup && (
                  <button
                    type="button"
                    onClick={onExitNup}
                    className="px-1.5 py-0.5 rounded bg-[#e85d2a] hover:bg-[#f26c3b] text-white font-sans font-medium"
                  >
                    Exit N-up to edit
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Stacked Zoom Controls: Fit -> + -> − */}
      <div
        className="absolute right-3 bottom-3 z-30 flex flex-col items-center rounded-xl bg-[#141519]/92 backdrop-blur border border-[#2f333d] shadow-xl overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onFitView}
          title="Fit sheet to viewport"
          aria-label="Fit to screen"
          className="w-9 h-9 flex items-center justify-center text-[#d5d9e2] hover:text-white hover:bg-[#242731] active:bg-[#2f333d] border-b border-[#262932] transition-colors"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={zoom >= MAX_ZOOM - 0.001}
          onClick={() => zoomAtViewportCenter(ZOOM_STEP_FACTOR)}
          title="Zoom in (+25%)"
          aria-label="Zoom in"
          className="w-9 h-9 flex items-center justify-center text-[#d5d9e2] hover:text-white hover:bg-[#242731] active:bg-[#2f333d] disabled:opacity-35 disabled:cursor-not-allowed border-b border-[#262932] transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={zoom <= MIN_ZOOM + 0.001}
          onClick={() => zoomAtViewportCenter(1 / ZOOM_STEP_FACTOR)}
          title="Zoom out (-25%)"
          aria-label="Zoom out"
          className="w-9 h-9 flex items-center justify-center text-[#d5d9e2] hover:text-white hover:bg-[#242731] active:bg-[#2f333d] disabled:opacity-35 disabled:cursor-not-allowed border-b border-[#262932] transition-colors"
        >
          <Minus className="w-4 h-4" />
        </button>
        <span className="w-9 py-1 text-center text-[9px] font-mono tabular-nums text-[#98a0ae] select-none">
          {Math.round(zoom * 100)}%
        </span>
      </div>

      {/* FR-10 Right-click / Long-press context menu */}
      {contextMenu && (
        <div
          className="fixed z-50 min-w-[168px] py-1 rounded-lg bg-[#1b1d23] border border-[#323642] shadow-2xl text-[12px]"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              onDuplicateElement(contextMenu.elementId);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[#eceef2] hover:bg-[#2a2d36]"
          >
            <Copy className="w-3.5 h-3.5 text-[#98a0ae]" /> Duplicate
          </button>
          <button
            type="button"
            onClick={() => {
              onCopyElement(contextMenu.elementId);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[#eceef2] hover:bg-[#2a2d36]"
          >
            <Layers className="w-3.5 h-3.5 text-[#98a0ae]" /> Copy element
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveSnippet(contextMenu.elementId);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[#eceef2] hover:bg-[#2a2d36]"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-[#98a0ae]" /> Save as snippet
          </button>
          <div className="my-1 border-t border-[#292c34]" />
          <button
            type="button"
            onClick={() => {
              onCenterElement(contextMenu.elementId, 'h');
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[#eceef2] hover:bg-[#2a2d36]"
          >
            <Crosshair className="w-3.5 h-3.5 text-[#98a0ae]" /> Center horizontally
          </button>
          <button
            type="button"
            onClick={() => {
              onReorderElement(contextMenu.elementId, 'front');
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[#eceef2] hover:bg-[#2a2d36]"
          >
            <ArrowUpToLine className="w-3.5 h-3.5 text-[#98a0ae]" /> Bring to front
          </button>
          <button
            type="button"
            onClick={() => {
              onReorderElement(contextMenu.elementId, 'back');
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[#eceef2] hover:bg-[#2a2d36]"
          >
            <ArrowDownToLine className="w-3.5 h-3.5 text-[#98a0ae]" /> Send to back
          </button>
          <div className="my-1 border-t border-[#292c34]" />
          <button
            type="button"
            onClick={() => {
              onDeleteElement(contextMenu.elementId);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[#e85d2a] hover:bg-[#e85d2a]/15"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete element
          </button>
        </div>
      )}
    </div>
  );
};

/* ----------------------------------------------------- FR-18 Crop Overlay */

interface CropOverlayProps {
  el: ImageElement;
  pxPerMm: number;
  onApply: (crop: { x: number; y: number; w: number; h: number }) => void;
  onCancel: () => void;
}

const CropOverlay: React.FC<CropOverlayProps> = ({ el, pxPerMm, onApply, onCancel }) => {
  const natW = el.naturalW || 640;
  const natH = el.naturalH || 480;
  const init = el.crop || { x: 0, y: 0, w: natW, h: natH };

  // Store normalized crop box [0..1] in source-pixel space
  const [box, setBox] = useState({
    x: init.x / natW,
    y: init.y / natH,
    w: init.w / natW,
    h: init.h / natH,
  });

  const dragRef = useRef<{
    handle: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    orig: typeof box;
  } | null>(null);

  const areaW = el.w * pxPerMm;
  const areaH = el.h * pxPerMm;

  const startDrag = (e: React.PointerEvent, handle: 'move' | 'nw' | 'ne' | 'sw' | 'se') => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { handle, startX: e.clientX, startY: e.clientY, orig: { ...box } };
  };

  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / areaW;
    const dy = (e.clientY - d.startY) / areaH;
    const o = d.orig;
    let next = { ...o };
    const min = 0.08;
    if (d.handle === 'move') {
      next.x = clamp(o.x + dx, 0, 1 - o.w);
      next.y = clamp(o.y + dy, 0, 1 - o.h);
    } else if (d.handle === 'nw') {
      next.x = clamp(o.x + dx, 0, o.x + o.w - min);
      next.y = clamp(o.y + dy, 0, o.y + o.h - min);
      next.w = o.x + o.w - next.x;
      next.h = o.y + o.h - next.y;
    } else if (d.handle === 'ne') {
      next.y = clamp(o.y + dy, 0, o.y + o.h - min);
      next.w = clamp(o.w + dx, min, 1 - o.x);
      next.h = o.y + o.h - next.y;
    } else if (d.handle === 'sw') {
      next.x = clamp(o.x + dx, 0, o.x + o.w - min);
      next.w = o.x + o.w - next.x;
      next.h = clamp(o.h + dy, min, 1 - o.y);
    } else if (d.handle === 'se') {
      next.w = clamp(o.w + dx, min, 1 - o.x);
      next.h = clamp(o.h + dy, min, 1 - o.y);
    }
    setBox(next);
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  return (
    <div
      className="absolute z-40 select-none"
      style={{
        left: el.x * pxPerMm,
        top: el.y * pxPerMm,
        width: areaW,
        height: areaH,
      }}
      onPointerMove={onMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {/* Dimmed full original image reference */}
      <img
        src={el.src}
        alt="Crop source"
        className="absolute inset-0 w-full h-full object-fill opacity-40 pointer-events-none"
      />
      {/* Active keep box */}
      <div
        className="absolute border-2 border-[#e85d2a] bg-transparent cursor-move shadow-[0_0_0_9999px_rgba(17,18,20,0.52)] overflow-hidden"
        style={{
          left: `${box.x * 100}%`,
          top: `${box.y * 100}%`,
          width: `${box.w * 100}%`,
          height: `${box.h * 100}%`,
        }}
        onPointerDown={(e) => startDrag(e, 'move')}
      >
        <div className="w-full h-full grid grid-cols-3 grid-rows-3 pointer-events-none">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="border border-white/25" />
          ))}
        </div>
      </div>

      {/* Corner handles */}
      {(['nw', 'ne', 'sw', 'se'] as const).map((h) => {
        const left = h.includes('e') ? (box.x + box.w) * 100 : box.x * 100;
        const top = h.includes('s') ? (box.y + box.h) * 100 : box.y * 100;
        return (
          <div
            key={h}
            onPointerDown={(e) => startDrag(e, h)}
            className="absolute w-6 h-6 -ml-3 -mt-3 lg:w-3.5 lg:h-3.5 lg:-ml-[7px] lg:-mt-[7px] bg-white border-2 border-[#e85d2a] rounded-sm cursor-pointer z-10 touch-none"
            style={{ left: `${left}%`, top: `${top}%` }}
          />
        );
      })}

      {/* Floating confirm bar */}
      <div className="absolute left-1/2 -translate-x-1/2 -bottom-12 flex items-center gap-1.5 bg-[#17181c] border border-[#323642] rounded-lg px-2.5 py-1.5 shadow-xl whitespace-nowrap">
        <span className="text-[11px] font-mono tabular-nums text-[#98a0ae] mr-1">
          {Math.round(box.w * natW)}×{Math.round(box.h * natH)} px
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="px-2.5 py-1 text-[12px] rounded text-[#d5d9e2] hover:bg-[#2a2d36]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() =>
            onApply({
              x: Math.round(box.x * natW),
              y: Math.round(box.y * natH),
              w: Math.max(8, Math.round(box.w * natW)),
              h: Math.max(8, Math.round(box.h * natH)),
            })
          }
          className="px-3 py-1 text-[12px] font-medium rounded bg-[#e85d2a] text-white hover:bg-[#f26c3b]"
        >
          Apply
        </button>
      </div>
    </div>
  );
};

/* --------------------------------------------------- FR-22 Eraser Overlay */

interface EraserOverlayProps {
  el: ImageElement;
  pxPerMm: number;
  brushSize: number;
  restore: boolean;
  onCommitMask: (maskDataUrl: string) => void;
  onDone: () => void;
}

const EraserOverlay: React.FC<EraserOverlayProps> = ({
  el,
  pxPerMm,
  brushSize,
  restore,
  onCommitMask,
  onDone,
}) => {
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const natW = el.naturalW || 640;
  const natH = el.naturalH || 480;

  useEffect(() => {
    const c = maskCanvasRef.current;
    if (!c) return;
    c.width = natW;
    c.height = natH;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, natW, natH);
    if (el.mask) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, natW, natH);
      img.src = el.mask;
    }
  }, [el.id, el.mask, natW, natH]);

  const paintAt = useCallback(
    (clientX: number, clientY: number) => {
      const c = maskCanvasRef.current;
      if (!c) return;
      const rect = c.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * natW;
      const y = ((clientY - rect.top) / rect.height) * natH;
      const ctx = c.getContext('2d')!;
      ctx.save();
      ctx.globalCompositeOperation = restore ? 'destination-out' : 'source-over';
      ctx.fillStyle = 'rgba(232,93,42,0.85)';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(4, brushSize * (natW / 240)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
    [brushSize, natW, restore]
  );

  const commit = () => {
    const c = maskCanvasRef.current;
    if (!c) return;
    onCommitMask(c.toDataURL('image/png'));
  };

  return (
    <div
      className="absolute z-40"
      style={{
        left: el.x * pxPerMm,
        top: el.y * pxPerMm,
        width: el.w * pxPerMm,
        height: el.h * pxPerMm,
      }}
    >
      <canvas
        ref={maskCanvasRef}
        className="w-full h-full border-2 border-[#e85d2a] cursor-crosshair touch-none opacity-65"
        onPointerDown={(e) => {
          drawingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          paintAt(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (drawingRef.current) paintAt(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          if (drawingRef.current) {
            drawingRef.current = false;
            commit();
          }
        }}
        onPointerCancel={() => {
          if (drawingRef.current) {
            drawingRef.current = false;
            commit();
          }
        }}
      />
      <div className="absolute left-1/2 -translate-x-1/2 -bottom-10 flex items-center gap-2 bg-[#17181c] border border-[#323642] rounded-md px-2.5 py-1 shadow-xl whitespace-nowrap">
        <span className="text-[11px] text-[#d5d9e2]">
          {restore ? 'Restore brush active' : 'Erase brush active'}
        </span>
        <button
          type="button"
          onClick={onDone}
          className="px-2 py-0.5 text-[11px] font-medium rounded bg-[#e85d2a] text-white hover:bg-[#f26c3b]"
        >
          Done
        </button>
      </div>
    </div>
  );
};
