import React from 'react';
import {
  Barcode,
  Circle,
  FileText,
  Hash,
  Image as ImageIcon,
  Minus,
  PenTool,
  Sparkles,
  Square,
  Type,
  X,
} from 'lucide-react';

interface AddPaletteProps {
  onAddElement: (
    kind: 'text' | 'counter' | 'barcode' | 'qr' | 'line' | 'rect' | 'ellipse' | 'markdown' | 'svg'
  ) => void;
  onUploadImage: (file: File) => void;
  onUploadSvgFile: (file: File) => void;
  onUploadMarkdownFile: (file: File) => void;
  onInsertSamplePhoto: () => void;
  onClose?: () => void;
  isSheet?: boolean;
}

export const AddPalette: React.FC<AddPaletteProps> = ({
  onAddElement,
  onUploadImage,
  onUploadSvgFile,
  onUploadMarkdownFile,
  onInsertSamplePhoto,
  onClose,
  isSheet = false,
}) => {
  return (
    <div
      className={
        isSheet
          ? 'w-full flex-1 overflow-y-auto p-4 space-y-4 bg-[#17181c]'
          : 'w-[264px] rounded-xl border border-[#2f333d] bg-[#17181c] shadow-2xl p-3.5 space-y-4'
      }
    >
      {!isSheet && onClose && (
        <div className="flex items-center justify-between pb-2 border-b border-[#262932]">
          <span className="text-[12px] font-semibold text-[#eceef2]">Add Element</span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#8e96a6] hover:text-white hover:bg-[#262932]"
            aria-label="Close Add menu"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="text-[10px] font-medium uppercase tracking-wide text-[#7f8796]">Elements</div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onAddElement('text')}
            className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex items-center gap-2 text-left transition-colors"
          >
            <Type className="w-4 h-4 text-[#eceef2] shrink-0" />
            <span className="text-[12px] font-medium text-[#eceef2]">Text</span>
          </button>
          <button
            type="button"
            onClick={() => onAddElement('counter')}
            className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex items-center gap-2 text-left transition-colors"
          >
            <Hash className="w-4 h-4 text-[#e85d2a] shrink-0" />
            <span className="text-[12px] font-medium text-[#eceef2]">Counter</span>
          </button>
          <button
            type="button"
            onClick={() => onAddElement('barcode')}
            className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex items-center gap-2 text-left transition-colors"
          >
            <Barcode className="w-4 h-4 text-[#eceef2] shrink-0" />
            <span className="text-[12px] font-medium text-[#eceef2]">Barcode</span>
          </button>
          <button
            type="button"
            onClick={() => onAddElement('qr')}
            className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex items-center gap-2 text-left transition-colors"
          >
            <Sparkles className="w-4 h-4 text-[#eceef2] shrink-0" />
            <span className="text-[12px] font-medium text-[#eceef2]">QR Code</span>
          </button>
          <button
            type="button"
            onClick={() => onAddElement('markdown')}
            className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex items-center gap-2 text-left transition-colors"
          >
            <FileText className="w-4 h-4 text-[#e85d2a] shrink-0" />
            <span className="text-[12px] font-medium text-[#eceef2]">Markdown</span>
          </button>
          <button
            type="button"
            onClick={() => onAddElement('svg')}
            className="p-2.5 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex items-center gap-2 text-left transition-colors"
          >
            <PenTool className="w-4 h-4 text-[#e85d2a] shrink-0" />
            <span className="text-[12px] font-medium text-[#eceef2]">SVG</span>
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[10px] font-medium uppercase tracking-wide text-[#7f8796]">Shapes</div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onAddElement('line')}
            className="py-2 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-center gap-1 text-[11px] text-[#d5d9e2]"
          >
            <Minus className="w-3.5 h-3.5" /> Line
          </button>
          <button
            type="button"
            onClick={() => onAddElement('rect')}
            className="py-2 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-center gap-1 text-[11px] text-[#d5d9e2]"
          >
            <Square className="w-3.5 h-3.5" /> Rect
          </button>
          <button
            type="button"
            onClick={() => onAddElement('ellipse')}
            className="py-2 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex flex-col items-center gap-1 text-[11px] text-[#d5d9e2]"
          >
            <Circle className="w-3.5 h-3.5" /> Oval
          </button>
        </div>
      </div>

      <div className="space-y-2 pt-3 border-t border-[#262932]">
        <div className="text-[10px] font-medium uppercase tracking-wide text-[#7f8796]">Media & Import</div>
        <label className="w-full py-2.5 px-3 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] flex items-center justify-center gap-2 text-[12px] font-medium text-[#eceef2] cursor-pointer transition-colors">
          <ImageIcon className="w-4 h-4 text-[#e85d2a]" />
          Upload image
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadImage(f);
              e.target.value = '';
            }}
          />
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="py-1.5 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] text-[11px] text-[#d5d9e2] flex items-center justify-center gap-1 cursor-pointer">
            <PenTool className="w-3 h-3 text-[#e85d2a]" />
            .svg file
            <input
              type="file"
              accept=".svg,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadSvgFile(f);
                e.target.value = '';
              }}
            />
          </label>
          <label className="py-1.5 px-2 rounded-lg bg-[#1e2026] hover:bg-[#272a33] border border-[#2b2e37] text-[11px] text-[#d5d9e2] flex items-center justify-center gap-1 cursor-pointer">
            <FileText className="w-3 h-3 text-[#e85d2a]" />
            .md / .txt
            <input
              type="file"
              accept=".md,.txt,text/markdown,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadMarkdownFile(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        <button
          type="button"
          onClick={onInsertSamplePhoto}
          className="w-full py-1.5 px-3 rounded-lg bg-[#111214] hover:bg-[#1e2026] border border-dashed border-[#343844] text-[11px] text-[#98a0ae] hover:text-[#eceef2] transition-colors"
        >
          Insert tonal calibration photo
        </button>
      </div>
    </div>
  );
};
