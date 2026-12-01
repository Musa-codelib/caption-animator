import React, { useRef } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { DecorationType } from '../engine/core';
import {
  ArrowDirection,
  CaptionTemplate,
  ChunkAnimType,
  DecorationRule,
  LayoutMode,
  PRESET_TEMPLATES,
  StaggerAlign,
  WordAnimType,
} from '../engine/templates';
import { TemplateThumbnail } from './TemplateThumbnail';

interface RightPanelProps {
  template: CaptionTemplate;
  fontsReady: boolean;
  maxWords: number;
  onSelectPreset: (preset: CaptionTemplate) => void;
  onUpdateTemplate: (next: CaptionTemplate) => void;
  onMaxWordsChange: (maxWords: number) => void;
  onResetPreset: () => void;
}

const LATIN_FONTS = [
  { value: 'Anton', label: 'Anton (Display)', defaultWeight: 400 },
  { value: 'Bebas Neue', label: 'Bebas Neue (Tall)', defaultWeight: 400 },
  { value: 'Montserrat', label: 'Montserrat (Bold)', defaultWeight: 800 },
  { value: 'Playfair Display', label: 'Playfair Display (Serif)', defaultWeight: 700 },
  { value: 'Pacifico', label: 'Pacifico (Brush Script)', defaultWeight: 400 },
  { value: 'Caveat', label: 'Caveat (Handwritten)', defaultWeight: 700 },
  { value: 'JetBrains Mono', label: 'JetBrains Mono', defaultWeight: 700 },
];

function safeHexColor(color: string, fallback = '#F59E0B'): string {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color;
  return fallback;
}

export const RightPanel: React.FC<RightPanelProps> = ({
  template,
  fontsReady,
  maxWords,
  onSelectPreset,
  onUpdateTemplate,
  onMaxWordsChange,
  onResetPreset,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveJson = () => {
    const blob = new Blob([JSON.stringify(template, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${template.id || 'caption-template'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<CaptionTemplate>;
      if (!parsed || typeof parsed !== 'object' || !parsed.fontLatin) {
        return;
      }
      onUpdateTemplate({
        ...template,
        ...parsed,
        shadow: { ...template.shadow, ...(parsed.shadow || {}) },
        chunkAnim: { ...template.chunkAnim, ...(parsed.chunkAnim || {}) },
        wordAnim: { ...template.wordAnim, ...(parsed.wordAnim || {}) },
        activeBox: { ...template.activeBox, ...(parsed.activeBox || {}) },
        decorations: Array.isArray(parsed.decorations)
          ? parsed.decorations
          : template.decorations,
      });
    } finally {
      e.target.value = '';
    }
  };

  const primaryDec: DecorationRule | undefined = template.decorations[0];

  const updatePrimaryDec = (patch: Partial<DecorationRule>) => {
    const base: DecorationRule = primaryDec ?? {
      target: 'keywords',
      type: 'underline',
      color: '#F59E0B',
      widthEm: 0.08,
      startOffsetSec: 0,
      durationSec: 0.25,
      wobble: 0.4,
      behind: false,
      arrowFrom: 'topLeft',
    };
    const nextRule = { ...base, ...patch };
    const rest = template.decorations.slice(1);
    onUpdateTemplate({ ...template, decorations: [nextRule, ...rest] });
  };

  const togglePrimaryDec = (enabled: boolean) => {
    if (!enabled) {
      onUpdateTemplate({ ...template, decorations: [] });
    } else if (template.decorations.length === 0) {
      onUpdateTemplate({
        ...template,
        decorations: [
          {
            target: 'keywords',
            type: 'underline',
            color: '#F59E0B',
            widthEm: 0.08,
            startOffsetSec: 0,
            durationSec: 0.26,
            wobble: 0.4,
            behind: false,
            arrowFrom: 'topLeft',
          },
        ],
      });
    }
  };

  return (
    <aside className="w-full lg:w-[360px] xl:w-[380px] shrink-0 bg-[#10131A] border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col lg:h-full overflow-hidden">
      {/* Presets Header */}
      <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-slate-300 tracking-wide">
          Template Presets
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSaveJson}
            className="px-2 py-1 text-xs text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded transition-colors flex items-center gap-1 whitespace-nowrap"
            title="Save template JSON"
          >
            <Download className="w-3 h-3" />
            Save
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2 py-1 text-xs text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded transition-colors flex items-center gap-1 whitespace-nowrap"
            title="Load template JSON"
          >
            <Upload className="w-3 h-3" />
            Load
          </button>
          <button
            type="button"
            onClick={onResetPreset}
            className="px-2 py-1 text-xs text-slate-300 hover:text-amber-300 bg-white/5 hover:bg-white/10 rounded transition-colors flex items-center gap-1 whitespace-nowrap"
            title="Reset current preset to defaults"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleLoadJson}
            className="hidden"
          />
        </div>
      </div>

      {/* Scrollable Presets + Editor */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div className="grid grid-cols-2 gap-2">
          {PRESET_TEMPLATES.map((preset) => {
            const active = template.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className={`p-1.5 rounded border text-left transition-colors ${
                  active
                    ? 'border-amber-400 bg-amber-400/10'
                    : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                }`}
              >
                <TemplateThumbnail template={preset} fontsReady={fontsReady} />
                <div className="mt-1.5 px-1 flex items-center justify-between text-xs">
                  <span className={`font-medium truncate ${active ? 'text-amber-200' : 'text-slate-200'}`}>
                    {preset.name}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    {preset.maxWords}w
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Typography & Sizing */}
        <section className="pt-4 border-t border-white/10 space-y-3">
          <h3 className="text-xs font-semibold text-slate-300">Typography & Layout</h3>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-xs">
              <span className="text-slate-400">Latin Font</span>
              <select
                value={template.fontLatin}
                onChange={(e) => {
                  const found = LATIN_FONTS.find((f) => f.value === e.target.value);
                  onUpdateTemplate({
                    ...template,
                    fontLatin: e.target.value,
                    fontWeight: found ? found.defaultWeight : template.fontWeight,
                  });
                }}
                className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
              >
                {LATIN_FONTS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Font Size</span>
                <span className="font-mono-tabular text-slate-200">{template.fontSize}px</span>
              </div>
              <input
                type="range"
                min={28}
                max={150}
                step={2}
                value={template.fontSize}
                onChange={(e) =>
                  onUpdateTemplate({ ...template, fontSize: Number(e.target.value) })
                }
                className="w-full mt-1"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Vertical Pos</span>
                <span className="font-mono-tabular text-slate-200">
                  {Math.round(template.yFrac * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.9}
                step={0.01}
                value={template.yFrac}
                onChange={(e) =>
                  onUpdateTemplate({ ...template, yFrac: Number(e.target.value) })
                }
                className="w-full"
              />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Words / Chunk</span>
                <span className="font-mono-tabular text-slate-200">{maxWords}</span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                step={1}
                value={maxWords}
                onChange={(e) => onMaxWordsChange(Number(e.target.value))}
                className="w-full"
              />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Stroke Width</span>
                <span className="font-mono-tabular text-slate-200">
                  {template.strokeWidthEm.toFixed(2)}em
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.25}
                step={0.01}
                value={template.strokeWidthEm}
                onChange={(e) =>
                  onUpdateTemplate({ ...template, strokeWidthEm: Number(e.target.value) })
                }
                className="w-full"
              />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Max Lines</span>
                <span className="font-mono-tabular text-slate-200">{template.maxLines}</span>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={1}
                value={template.maxLines}
                onChange={(e) =>
                  onUpdateTemplate({ ...template, maxLines: Number(e.target.value) })
                }
                className="w-full"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Layout Mode</span>
              <select
                value={template.layoutMode ?? 'inline'}
                onChange={(e) =>
                  onUpdateTemplate({
                    ...template,
                    layoutMode: e.target.value as LayoutMode,
                  })
                }
                className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
              >
                <option value="inline">Inline Flow</option>
                <option value="editorialStagger">Editorial Stagger</option>
              </select>
            </label>

            {template.layoutMode === 'editorialStagger' ? (
              <label className="space-y-1">
                <span className="text-slate-400">Stagger Position</span>
                <select
                  value={template.staggerAlign ?? 'split'}
                  onChange={(e) =>
                    onUpdateTemplate({
                      ...template,
                      staggerAlign: e.target.value as StaggerAlign,
                    })
                  }
                  className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
                >
                  <option value="topRight">Top-Right</option>
                  <option value="topLeft">Top-Left</option>
                  <option value="split">Split (TL / BR)</option>
                </select>
              </label>
            ) : (
              <div />
            )}

            <div className="col-span-2 flex items-center justify-between gap-4 pt-1 text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={template.uppercase}
                  onChange={(e) =>
                    onUpdateTemplate({ ...template, uppercase: e.target.checked })
                  }
                  className="accent-amber-400"
                />
                <span>Uppercase Latin</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={template.showAllWordsInChunk}
                  onChange={(e) =>
                    onUpdateTemplate({
                      ...template,
                      showAllWordsInChunk: e.target.checked,
                    })
                  }
                  className="accent-amber-400"
                />
                <span>Show all words</span>
              </label>
            </div>
          </div>
        </section>

        {/* Colors & Active Box */}
        <section className="pt-4 border-t border-white/10 space-y-3">
          <h3 className="text-xs font-semibold text-slate-300">Colors & Highlight Box</h3>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <label className="flex items-center justify-between bg-[#090B0F] border border-white/10 rounded px-2 py-1.5 cursor-pointer">
              <span className="text-slate-400">Text</span>
              <input
                type="color"
                value={safeHexColor(template.fill, '#FFFFFF')}
                onChange={(e) => onUpdateTemplate({ ...template, fill: e.target.value })}
                className="w-5 h-5 bg-transparent border-0 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between bg-[#090B0F] border border-white/10 rounded px-2 py-1.5 cursor-pointer">
              <span className="text-slate-400">Active</span>
              <input
                type="color"
                value={safeHexColor(template.activeFill, '#FFE600')}
                onChange={(e) =>
                  onUpdateTemplate({
                    ...template,
                    activeFill: e.target.value,
                    alternateActiveFills: undefined,
                  })
                }
                className="w-5 h-5 bg-transparent border-0 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between bg-[#090B0F] border border-white/10 rounded px-2 py-1.5 cursor-pointer">
              <span className="text-slate-400">Stroke</span>
              <input
                type="color"
                value={safeHexColor(template.stroke, '#000000')}
                onChange={(e) => onUpdateTemplate({ ...template, stroke: e.target.value })}
                className="w-5 h-5 bg-transparent border-0 cursor-pointer"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={template.activeBox.enabled}
                onChange={(e) =>
                  onUpdateTemplate({
                    ...template,
                    activeBox: { ...template.activeBox, enabled: e.target.checked },
                  })
                }
                className="accent-amber-400"
              />
              <span>Active highlight box</span>
            </label>

            {template.activeBox.enabled && (
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={safeHexColor(template.activeBox.color, '#2563EB')}
                  onChange={(e) =>
                    onUpdateTemplate({
                      ...template,
                      activeBox: { ...template.activeBox, color: e.target.value },
                    })
                  }
                  className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                />
                <input
                  type="range"
                  min={0.08}
                  max={0.4}
                  step={0.02}
                  value={template.activeBox.paddingEm}
                  onChange={(e) =>
                    onUpdateTemplate({
                      ...template,
                      activeBox: {
                        ...template.activeBox,
                        paddingEm: Number(e.target.value),
                      },
                    })
                  }
                  className="w-20"
                  title="Box padding"
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(template.glow && template.glow.blur > 0)}
                onChange={(e) =>
                  onUpdateTemplate({
                    ...template,
                    glow: e.target.checked
                      ? { color: 'rgba(255, 255, 255, 0.8)', blur: 16 }
                      : undefined,
                  })
                }
                className="accent-amber-400"
              />
              <span>Outer text glow</span>
            </label>

            {template.glow && template.glow.blur > 0 && (
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={safeHexColor(template.glow.color, '#FFFFFF')}
                  onChange={(e) =>
                    onUpdateTemplate({
                      ...template,
                      glow: { ...template.glow!, color: e.target.value },
                    })
                  }
                  className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                />
                <input
                  type="range"
                  min={4}
                  max={32}
                  step={1}
                  value={template.glow.blur}
                  onChange={(e) =>
                    onUpdateTemplate({
                      ...template,
                      glow: { ...template.glow!, blur: Number(e.target.value) },
                    })
                  }
                  className="w-20"
                  title="Glow blur"
                />
              </div>
            )}
          </div>
        </section>

        {/* Animations */}
        <section className="pt-4 border-t border-white/10 space-y-3">
          <h3 className="text-xs font-semibold text-slate-300">Motion & Timing</h3>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Chunk Enter</span>
              <select
                value={template.chunkAnim.type}
                onChange={(e) =>
                  onUpdateTemplate({
                    ...template,
                    chunkAnim: {
                      ...template.chunkAnim,
                      type: e.target.value as ChunkAnimType,
                    },
                  })
                }
                className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
              >
                <option value="pop">Pop</option>
                <option value="slideUp">Slide Up</option>
                <option value="fade">Fade</option>
                <option value="none">None</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">Word Animation</span>
              <select
                value={template.wordAnim.type}
                onChange={(e) =>
                  onUpdateTemplate({
                    ...template,
                    wordAnim: {
                      ...template.wordAnim,
                      type: e.target.value as WordAnimType,
                    },
                  })
                }
                className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
              >
                <option value="pop">Pop</option>
                <option value="bounce">Bounce Overshoot</option>
                <option value="colorOnly">Color Only</option>
                <option value="typewriter">Typewriter</option>
                <option value="karaokeSweep">Karaoke Sweep</option>
                <option value="blurFade">Blur Fade</option>
                <option value="riseFade">Rise Fade</option>
                <option value="charFade">Char Fade</option>
              </select>
            </label>

            <label className="space-y-1">
              <div className="flex justify-between text-slate-400">
                <span>Active Scale</span>
                <span className="font-mono-tabular text-slate-200">
                  {template.wordAnim.activeScale.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={1.35}
                step={0.01}
                value={template.wordAnim.activeScale}
                onChange={(e) =>
                  onUpdateTemplate({
                    ...template,
                    wordAnim: {
                      ...template.wordAnim,
                      activeScale: Number(e.target.value),
                    },
                  })
                }
                className="w-full"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between text-slate-400">
                <span>Hold Tail</span>
                <span className="font-mono-tabular text-slate-200">
                  {template.holdSec.toFixed(2)}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.8}
                step={0.02}
                value={template.holdSec}
                onChange={(e) =>
                  onUpdateTemplate({ ...template, holdSec: Number(e.target.value) })
                }
                className="w-full"
              />
            </label>
          </div>
        </section>

        {/* Scribble Animations */}
        <section className="pt-4 border-t border-white/10 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-semibold text-slate-300">Scribble Animations</h3>
            <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(primaryDec)}
                onChange={(e) => togglePrimaryDec(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Enabled</span>
            </label>
          </div>

          {primaryDec && (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400">Target</span>
                <select
                  value={primaryDec.target}
                  onChange={(e) =>
                    updatePrimaryDec({
                      target: e.target.value as DecorationRule['target'],
                    })
                  }
                  className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="keywords">Selected words</option>
                  <option value="all">All words</option>
                  <option value="every-nth">Every 2nd word</option>
                  <option value="chunk">Chunk span</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-400">Scribble Style</span>
                <select
                  value={primaryDec.type}
                  onChange={(e) =>
                    updatePrimaryDec({
                      type: e.target.value as DecorationType,
                      behind: e.target.value === 'marker',
                      widthEm: e.target.value === 'marker' ? 1.1 : 0.08,
                    })
                  }
                  className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="underline">Underline</option>
                  <option value="circle">Circle</option>
                  <option value="marker">Marker</option>
                  <option value="arrow">Arrow</option>
                  <option value="strike">Strike</option>
                  <option value="dottedSwirl">Dotted Swirl</option>
                </select>
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>Reveal (s)</span>
                  <span className="font-mono-tabular text-slate-200">
                    {primaryDec.durationSec.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.08}
                  max={0.8}
                  step={0.02}
                  value={primaryDec.durationSec}
                  onChange={(e) =>
                    updatePrimaryDec({ durationSec: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>Wobble</span>
                  <span className="font-mono-tabular text-slate-200">
                    {primaryDec.wobble.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={primaryDec.wobble}
                  onChange={(e) => updatePrimaryDec({ wobble: Number(e.target.value) })}
                  className="w-full"
                />
              </label>

              <label className="flex items-center justify-between bg-[#090B0F] border border-white/10 rounded px-2 py-1.5 cursor-pointer">
                <span className="text-slate-400">Color</span>
                <input
                  type="color"
                  value={safeHexColor(primaryDec.color, '#F59E0B')}
                  onChange={(e) => updatePrimaryDec({ color: e.target.value })}
                  className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                />
              </label>

              {primaryDec.type === 'arrow' ? (
                <label className="space-y-1">
                  <span className="text-slate-400">Arrow From</span>
                  <select
                    value={primaryDec.arrowFrom ?? 'topLeft'}
                    onChange={(e) =>
                      updatePrimaryDec({
                        arrowFrom: e.target.value as ArrowDirection,
                      })
                    }
                    className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200"
                  >
                    <option value="topLeft">Top Left</option>
                    <option value="topRight">Top Right</option>
                    <option value="bottomLeft">Bottom Left</option>
                    <option value="bottomRight">Bottom Right</option>
                  </select>
                </label>
              ) : (
                <label className="flex items-center justify-between px-2 py-1.5 text-slate-300 cursor-pointer">
                  <span>Behind text</span>
                  <input
                    type="checkbox"
                    checked={primaryDec.behind}
                    onChange={(e) => updatePrimaryDec({ behind: e.target.checked })}
                    className="accent-amber-400"
                  />
                </label>
              )}
            </div>
          )}
        </section>

        {/* Word Styling */}
        <section className="pt-4 border-t border-white/10 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-semibold text-slate-300">Word Styling</h3>
            <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(template.keywordStyle?.enabled)}
                onChange={(e) => {
                  const base = template.keywordStyle ?? {
                    enabled: true,
                    applyTo: 'keywords' as const,
                    fontLatin: 'Anton',
                    fontWeight: 400,
                    fontStyle: 'normal' as const,
                    uppercase: true,
                    scale: 1.85,
                    fill: '#C81E1E',
                  };
                  onUpdateTemplate({
                    ...template,
                    keywordStyle: { ...base, enabled: e.target.checked },
                  });
                }}
                className="accent-amber-400"
              />
              <span>Enabled</span>
            </label>
          </div>

          {template.keywordStyle?.enabled && (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400">Apply To</span>
                <select
                  value={template.keywordStyle.applyTo ?? 'keywords'}
                  onChange={(e) =>
                    onUpdateTemplate({
                      ...template,
                      keywordStyle: {
                        ...template.keywordStyle!,
                        applyTo: e.target.value as 'keywords' | 'firstWord',
                      },
                    })
                  }
                  className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="keywords">Selected words</option>
                  <option value="firstWord">First word</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-400">Font</span>
                <select
                  value={template.keywordStyle.fontLatin ?? template.fontLatin}
                  onChange={(e) => {
                    const found = LATIN_FONTS.find((f) => f.value === e.target.value);
                    onUpdateTemplate({
                      ...template,
                      keywordStyle: {
                        ...template.keywordStyle!,
                        fontLatin: e.target.value,
                        fontWeight: found ? found.defaultWeight : 700,
                      },
                    });
                  }}
                  className="w-full bg-[#090B0F] border border-white/15 rounded px-2 py-1.5 text-xs text-slate-200"
                >
                  {LATIN_FONTS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>Scale</span>
                  <span className="font-mono-tabular text-slate-200">
                    {(template.keywordStyle.scale ?? 1).toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={2.6}
                  step={0.05}
                  value={template.keywordStyle.scale ?? 1}
                  onChange={(e) =>
                    onUpdateTemplate({
                      ...template,
                      keywordStyle: {
                        ...template.keywordStyle!,
                        scale: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full"
                />
              </label>

              <label className="flex items-center justify-between bg-[#090B0F] border border-white/10 rounded px-2 py-1.5 cursor-pointer self-end">
                <span className="text-slate-400">Color</span>
                <input
                  type="color"
                  value={safeHexColor(template.keywordStyle.fill ?? '#C81E1E', '#C81E1E')}
                  onChange={(e) =>
                    onUpdateTemplate({
                      ...template,
                      keywordStyle: {
                        ...template.keywordStyle!,
                        fill: e.target.value,
                        fillGradient: undefined,
                      },
                    })
                  }
                  className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                />
              </label>

              <div className="col-span-2 flex items-center justify-between gap-4 pt-1 text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.keywordStyle.uppercase ?? template.uppercase}
                    onChange={(e) =>
                      onUpdateTemplate({
                        ...template,
                        keywordStyle: {
                          ...template.keywordStyle!,
                          uppercase: e.target.checked,
                        },
                      })
                    }
                    className="accent-amber-400"
                  />
                  <span>Uppercase</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={(template.keywordStyle.fontStyle ?? 'normal') === 'italic'}
                    onChange={(e) =>
                      onUpdateTemplate({
                        ...template,
                        keywordStyle: {
                          ...template.keywordStyle!,
                          fontStyle: e.target.checked ? 'italic' : 'normal',
                        },
                      })
                    }
                    className="accent-amber-400"
                  />
                  <span>Italic</span>
                </label>
              </div>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};
