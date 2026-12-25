import React, { useRef } from 'react';
import {
  ChevronDown,
  Layers,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { InspectorTab } from '../types/studio';

interface BottomPanelProps {
  open: boolean;
  activeTab: InspectorTab;
  elementCount: number;
  height: number;
  expandedMobile: boolean;
  hasSelection: boolean;
  renderContent: () => React.ReactNode;
  onTabChange: (tab: InspectorTab) => void;
  onResize: (height: number) => void;
  onToggleExpandMobile: () => void;
  onClose: () => void;
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  open,
  activeTab,
  elementCount,
  height,
  expandedMobile,
  hasSelection,
  renderContent,
  onTabChange,
  onResize,
  onToggleExpandMobile,
  onClose,
}) => {
  const dragStartRef = useRef<{ y: number; h: number } | null>(null);

  if (!open) return null;

  const handlePointerDownResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragStartRef.current = { y: e.clientY, h: height };
  };

  const handlePointerMoveResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const delta = dragStartRef.current.y - e.clientY;
    const maxH = Math.max(240, Math.floor(window.innerHeight * 0.68));
    onResize(Math.max(150, Math.min(maxH, dragStartRef.current.h + delta)));
  };

  const handlePointerUpResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragStartRef.current = null;
  };

  const computedHeight = expandedMobile
    ? '74dvh'
    : `min(54dvh, ${Math.max(height, 340)}px)`;

  return (
    <section
      style={{ height: computedHeight }}
      className="min-[900px]:hidden shrink-0 flex flex-col border-t border-[#2f333d] bg-[#111216] text-[#d5d9e2] z-20"
      aria-label="Inspector and Layers Panel"
    >
      {/* Top Drag Resize Handle */}
      <div
        onPointerDown={handlePointerDownResize}
        onPointerMove={handlePointerMoveResize}
        onPointerUp={handlePointerUpResize}
        onPointerCancel={handlePointerUpResize}
        title="Drag to resize panel"
        className="h-1.5 w-full cursor-row-resize hover:bg-[#e85d2a]/60 transition-colors flex items-center justify-center shrink-0 touch-none"
      >
        <div className="w-10 h-0.5 rounded-full bg-[#323642]" />
      </div>

      {/* Shared Inspector | Layers Menu Header */}
      <div className="h-9 shrink-0 px-2.5 border-b border-[#23262e] bg-[#141519] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onTabChange('inspector')}
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
              activeTab === 'inspector' ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-white'
            } ${!hasSelection && activeTab !== 'inspector' ? 'opacity-70' : ''}`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            Inspector
          </button>
          <button
            type="button"
            onClick={() => onTabChange('layers')}
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
              activeTab === 'layers' ? 'bg-[#262932] text-white' : 'text-[#8e96a6] hover:text-white'
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>Layers</span>
            <span className="font-mono text-[10px] text-[#7f8796]">({elementCount})</span>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleExpandMobile}
            title={expandedMobile ? 'Restore height' : 'Maximize panel'}
            className="p-1.5 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731]"
          >
            {expandedMobile ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Collapse panel"
            aria-label="Collapse panel"
            className="p-1.5 rounded text-[#c5cbd6] hover:text-white hover:bg-[#242731] flex items-center justify-center"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close panel"
            aria-label="Close panel"
            className="p-1.5 rounded text-[#8e96a6] hover:text-white hover:bg-[#242731] flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* PANEL CONTENT */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#17181c]">
        {activeTab === 'inspector' && !hasSelection ? (
          <div className="flex-1 flex items-center justify-center p-4 text-[12px] text-[#7f8796] text-center">
            Select an element on the canvas or switch to Layers to pick one.
          </div>
        ) : (
          renderContent()
        )}
      </div>
    </section>
  );
};
