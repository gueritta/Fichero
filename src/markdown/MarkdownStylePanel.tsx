import React, { useState } from 'react';
import { RotateCcw, Save, Trash2, Layers } from 'lucide-react';
import type {
  BlockStyleOverride,
  BorderStyleKind,
  ContainerStyleRule,
  ElementStyleRule,
  MarkdownPreset,
  MarkdownStyleConfig,
  StyleTargetKey,
  TextAlignKind,
} from './types';
import { MD_FONT_OPTIONS, TARGET_LABELS } from './themes';

interface MarkdownStylePanelProps {
  styleConfig: MarkdownStyleConfig;
  presets: MarkdownPreset[];
  selectedTarget: StyleTargetKey;
  selectedBlockId: string | null;
  selectedBlockOverride: BlockStyleOverride | null;
  onSelectTarget: (target: StyleTargetKey) => void;
  onClearSelectedBlock: () => void;
  onUpdateContainer: (patch: Partial<ContainerStyleRule>) => void;
  onUpdateElement: (key: Exclude<StyleTargetKey, 'container'>, patch: Partial<ElementStyleRule>) => void;
  onResetBlockOverride: (blockId: string) => void;
  onApplyPreset: (preset: MarkdownPreset) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onResetAll: () => void;
}

export const MarkdownStylePanel: React.FC<MarkdownStylePanelProps> = ({
  styleConfig,
  presets,
  selectedTarget,
  selectedBlockId,
  selectedBlockOverride,
  onSelectTarget,
  onClearSelectedBlock,
  onUpdateContainer,
  onUpdateElement,
  onResetBlockOverride,
  onApplyPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onResetAll,
}) => {
  const [presetName, setPresetName] = useState('');
  const [showSaveRow, setShowSaveRow] = useState(false);

  const isIndividual = Boolean(selectedBlockId && selectedTarget !== 'container');
  const activeElementRule: ElementStyleRule | null =
    selectedTarget !== 'container'
      ? {
          ...styleConfig.elements[selectedTarget],
          ...(isIndividual && selectedBlockOverride ? selectedBlockOverride : {}),
        }
      : null;

  const updateActive = (patch: Partial<ElementStyleRule>) => {
    if (selectedTarget === 'container') return;
    onUpdateElement(selectedTarget, patch);
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-[#17181c] p-4 space-y-5">
      {/* PRESETS */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold text-[#eceef2]">Themes</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowSaveRow((s) => !s)}
              className="px-2 py-1 rounded bg-[#1e2026] hover:bg-[#2a2d36] border border-[#2f333d] text-[10px] text-[#d5d9e2] flex items-center gap-1"
            >
              <Save className="w-3 h-3" /> Save
            </button>
            <button
              type="button"
              onClick={onResetAll}
              title="Reset styles to default"
              className="p-1 rounded text-[#98a0ae] hover:text-white hover:bg-[#262932]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {showSaveRow && (
          <div className="flex gap-1.5">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Custom theme name"
              className="studio-input text-[12px]"
            />
            <button
              type="button"
              onClick={() => {
                const name = presetName.trim();
                if (!name) return;
                onSaveCustomPreset(name);
                setPresetName('');
                setShowSaveRow(false);
              }}
              className="px-3 py-1 rounded bg-[#e85d2a] hover:bg-[#f26c3b] text-white text-[11px] font-medium whitespace-nowrap"
            >
              Save
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          {presets.map((p) => {
            const active = styleConfig.themeId === p.id;
            return (
              <div key={p.id} className="relative group">
                <button
                  type="button"
                  onClick={() => onApplyPreset(p)}
                  className={`w-full px-2.5 py-2 rounded-lg border text-left transition-colors ${
                    active
                      ? 'bg-[#e85d2a]/15 border-[#e85d2a] text-white'
                      : 'bg-[#1e2026] border-[#2b2e37] text-[#d5d9e2] hover:bg-[#262932]'
                  }`}
                >
                  <div className="text-[11px] font-semibold truncate pr-4">{p.name}</div>
                  <div className="text-[10px] text-[#8e96a6] truncate">{p.isCustom ? 'Custom preset' : p.description.split('.')[0]}</div>
                </button>
                {p.isCustom && (
                  <button
                    type="button"
                    title="Delete custom preset"
                    onClick={() => onDeleteCustomPreset(p.id)}
                    className="absolute top-1.5 right-1.5 p-1 rounded text-[#7f8796] hover:text-[#e85d2a]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ELEMENT SCOPE PICKER */}
      <div className="pt-4 border-t border-[#292c34] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold text-[#eceef2] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#e85d2a]" />
            {isIndividual ? `Block Override (${selectedTarget.toUpperCase()})` : 'Global Element Style'}
          </span>
          {isIndividual && (
            <button
              type="button"
              onClick={onClearSelectedBlock}
              className="text-[10px] text-[#e85d2a] hover:text-[#f26c3b]"
            >
              Switch to global
            </button>
          )}
        </div>

        {isIndividual && selectedBlockId && (
          <div className="p-2 rounded bg-[#231d19] border border-[#5a3926] flex items-center justify-between gap-2 text-[10px] text-[#f0c7a8]">
            <span>Editing selected block only</span>
            {selectedBlockOverride && Object.keys(selectedBlockOverride).length > 0 && (
              <button
                type="button"
                onClick={() => onResetBlockOverride(selectedBlockId)}
                className="underline text-[#ffd8be] whitespace-nowrap"
              >
                Reset block
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-1">
          {TARGET_LABELS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onClearSelectedBlock();
                onSelectTarget(item.key);
              }}
              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                !isIndividual && selectedTarget === item.key
                  ? 'bg-[#e85d2a] text-white'
                  : 'bg-[#1e2026] text-[#98a0ae] hover:text-white hover:bg-[#2a2d36]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* CONTAINER CONTROLS */}
      {selectedTarget === 'container' && (
        <div className="space-y-4 pt-3 border-t border-[#292c34]">
          <label className="block space-y-1">
            <span className="text-[11px] text-[#98a0ae]">Base font family</span>
            <select
              value={styleConfig.container.baseFontFamily}
              onChange={(e) => onUpdateContainer({ baseFontFamily: e.target.value })}
              className="studio-input"
            >
              {MD_FONT_OPTIONS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>

          <SliderRow
            label="Max width"
            value={styleConfig.container.maxWidth}
            min={280}
            max={1040}
            step={10}
            unit="px"
            onChange={(maxWidth) => onUpdateContainer({ maxWidth })}
          />
          <SliderRow
            label="Horizontal padding"
            value={styleConfig.container.paddingX}
            min={8}
            max={72}
            step={2}
            unit="px"
            onChange={(paddingX) => onUpdateContainer({ paddingX })}
          />
          <SliderRow
            label="Vertical padding"
            value={styleConfig.container.paddingY}
            min={8}
            max={72}
            step={2}
            unit="px"
            onChange={(paddingY) => onUpdateContainer({ paddingY })}
          />
          <SliderRow
            label="Paragraph gap"
            value={styleConfig.container.paragraphGap}
            min={0}
            max={40}
            step={2}
            unit="px"
            onChange={(paragraphGap) => onUpdateContainer({ paragraphGap })}
          />

          <ColorRow
            label="Background color"
            value={styleConfig.container.backgroundColor}
            onChange={(backgroundColor) => onUpdateContainer({ backgroundColor })}
          />

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">Border style</span>
              <select
                value={styleConfig.container.borderStyle}
                onChange={(e) => onUpdateContainer({ borderStyle: e.target.value as BorderStyleKind })}
                className="studio-input"
              >
                <option value="none">None</option>
                <option value="solid">Solid</option>
                <option value="dashed">Dashed</option>
                <option value="dotted">Dotted</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#98a0ae]">Border width</span>
              <input
                type="number"
                min={0}
                max={8}
                value={styleConfig.container.borderWidth}
                onChange={(e) => onUpdateContainer({ borderWidth: Math.max(0, Number(e.target.value) || 0) })}
                className="studio-input font-mono tabular-nums"
              />
            </label>
          </div>
          <ColorRow
            label="Border color"
            value={styleConfig.container.borderColor}
            onChange={(borderColor) => onUpdateContainer({ borderColor })}
          />
          <SliderRow
            label="Corner radius"
            value={styleConfig.container.borderRadius}
            min={0}
            max={28}
            step={1}
            unit="px"
            onChange={(borderRadius) => onUpdateContainer({ borderRadius })}
          />
        </div>
      )}

      {/* PER-ELEMENT TYPOGRAPHY / SPACING / VISUALS */}
      {activeElementRule && (
        <div className="space-y-4 pt-3 border-t border-[#292c34]">
          {/* Typography */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-medium text-[#eceef2]">Typography</div>
            <label className="block space-y-1">
              <span className="text-[10px] text-[#98a0ae]">Font family</span>
              <select
                value={activeElementRule.fontFamily}
                onChange={(e) => updateActive({ fontFamily: e.target.value })}
                className="studio-input"
              >
                {MD_FONT_OPTIONS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>

            <SliderRow
              label="Font size"
              value={activeElementRule.fontSize}
              min={9}
              max={54}
              step={0.5}
              unit="px"
              onChange={(fontSize) => updateActive({ fontSize })}
            />
            <SliderRow
              label="Weight"
              value={activeElementRule.fontWeight}
              min={300}
              max={800}
              step={100}
              unit=""
              onChange={(fontWeight) => updateActive({ fontWeight })}
            />
            <SliderRow
              label="Line height"
              value={activeElementRule.lineHeight}
              min={1}
              max={2.4}
              step={0.05}
              unit=""
              onChange={(lineHeight) => updateActive({ lineHeight })}
            />
            <SliderRow
              label="Letter spacing"
              value={activeElementRule.letterSpacing}
              min={-0.06}
              max={0.2}
              step={0.005}
              unit="em"
              onChange={(letterSpacing) => updateActive({ letterSpacing })}
            />

            <ColorRow
              label="Text color"
              value={activeElementRule.color}
              onChange={(color) => updateActive({ color })}
            />

            <div className="grid grid-cols-4 gap-1">
              {(['left', 'center', 'right', 'justify'] as TextAlignKind[]).map((al) => (
                <button
                  key={al}
                  type="button"
                  onClick={() => updateActive({ textAlign: al })}
                  className={`py-1 rounded text-[11px] capitalize border transition-colors ${
                    activeElementRule.textAlign === al
                      ? 'bg-[#e85d2a] border-[#e85d2a] text-white'
                      : 'bg-[#1e2026] border-[#2f333d] text-[#98a0ae] hover:text-white'
                  }`}
                >
                  {al}
                </button>
              ))}
            </div>
          </div>

          {/* Spacing */}
          <div className="space-y-2.5 pt-3 border-t border-[#292c34]">
            <div className="text-[11px] font-medium text-[#eceef2]">Spacing</div>
            <SliderRow
              label="Top margin"
              value={activeElementRule.marginTop}
              min={0}
              max={56}
              step={2}
              unit="px"
              onChange={(marginTop) => updateActive({ marginTop })}
            />
            <SliderRow
              label="Bottom margin"
              value={activeElementRule.marginBottom}
              min={0}
              max={56}
              step={2}
              unit="px"
              onChange={(marginBottom) => updateActive({ marginBottom })}
            />
            <SliderRow
              label="Padding X"
              value={activeElementRule.paddingX}
              min={0}
              max={40}
              step={2}
              unit="px"
              onChange={(paddingX) => updateActive({ paddingX })}
            />
            <SliderRow
              label="Padding Y"
              value={activeElementRule.paddingY}
              min={0}
              max={32}
              step={2}
              unit="px"
              onChange={(paddingY) => updateActive({ paddingY })}
            />
          </div>

          {/* Visuals & Accent Bar */}
          <div className="space-y-2.5 pt-3 border-t border-[#292c34]">
            <div className="text-[11px] font-medium text-[#eceef2]">Visuals</div>
            <ColorRow
              label="Background"
              value={activeElementRule.backgroundColor}
              allowTransparent
              onChange={(backgroundColor) => updateActive({ backgroundColor })}
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Border style</span>
                <select
                  value={activeElementRule.borderStyle}
                  onChange={(e) => updateActive({ borderStyle: e.target.value as BorderStyleKind })}
                  className="studio-input"
                >
                  <option value="none">None</option>
                  <option value="solid">Solid</option>
                  <option value="dashed">Dashed</option>
                  <option value="dotted">Dotted</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#98a0ae]">Width (px)</span>
                <input
                  type="number"
                  min={0}
                  max={8}
                  value={activeElementRule.borderWidth}
                  onChange={(e) => updateActive({ borderWidth: Math.max(0, Number(e.target.value) || 0) })}
                  className="studio-input font-mono tabular-nums"
                />
              </label>
            </div>
            <ColorRow
              label="Border color"
              value={activeElementRule.borderColor}
              onChange={(borderColor) => updateActive({ borderColor })}
            />
            <SliderRow
              label="Border radius"
              value={activeElementRule.borderRadius}
              min={0}
              max={20}
              step={1}
              unit="px"
              onChange={(borderRadius) => updateActive({ borderRadius })}
            />

            {/* Accent Bar */}
            <div className="pt-2 space-y-2">
              <div className="text-[10px] text-[#98a0ae]">Accent bar</div>
              <div className="grid grid-cols-3 gap-1">
                {(['none', 'left', 'bottom'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => updateActive({ accentPosition: pos, accentWidth: pos === 'none' ? 0 : Math.max(2, activeElementRule.accentWidth) })}
                    className={`py-1 rounded text-[11px] capitalize border ${
                      activeElementRule.accentPosition === pos
                        ? 'bg-[#e85d2a] border-[#e85d2a] text-white'
                        : 'bg-[#1e2026] border-[#2f333d] text-[#98a0ae]'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
              {activeElementRule.accentPosition !== 'none' && (
                <>
                  <SliderRow
                    label="Accent width"
                    value={activeElementRule.accentWidth}
                    min={1}
                    max={10}
                    step={1}
                    unit="px"
                    onChange={(accentWidth) => updateActive({ accentWidth })}
                  />
                  <ColorRow
                    label="Accent color"
                    value={activeElementRule.accentColor}
                    onChange={(accentColor) => updateActive({ accentColor })}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ----------------------------------------------------- compact control helpers */

const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, unit, onChange }) => (
  <div className="space-y-1">
    <div className="flex justify-between text-[11px]">
      <span className="text-[#98a0ae]">{label}</span>
      <span className="font-mono tabular-nums text-[#eceef2]">
        {Number.isInteger(step) ? value : value.toFixed(step < 0.01 ? 3 : 2)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full studio-slider"
    />
  </div>
);

const ColorRow: React.FC<{
  label: string;
  value: string;
  allowTransparent?: boolean;
  onChange: (v: string) => void;
}> = ({ label, value, allowTransparent, onChange }) => {
  const isTransparent = value === 'transparent';
  const swatchHex = isTransparent ? '#ffffff' : value;
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] text-[#98a0ae] truncate">{label}</span>
      <div className="flex items-center gap-1.5 shrink-0">
        {allowTransparent && (
          <button
            type="button"
            onClick={() => onChange(isTransparent ? '#f3f4f6' : 'transparent')}
            className={`px-1.5 py-0.5 rounded text-[10px] border ${
              isTransparent
                ? 'border-[#e85d2a] text-[#e85d2a]'
                : 'border-[#2f333d] text-[#98a0ae]'
            }`}
          >
            None
          </button>
        )}
        <input
          type="color"
          value={swatchHex.startsWith('#') && swatchHex.length === 7 ? swatchHex : '#111827'}
          onChange={(e) => onChange(e.target.value)}
          className="w-7 h-6 rounded border border-[#323642] bg-transparent cursor-pointer p-0"
        />
        <span className="text-[10px] font-mono text-[#98a0ae] w-14 text-right truncate">
          {isTransparent ? 'none' : value}
        </span>
      </div>
    </div>
  );
};
