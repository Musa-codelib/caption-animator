import React, { useRef, useState } from 'react';
import {
  Check,
  Edit3,
  FileText,
  Film,
  ImagePlus,
  PenTool,
  Redo2,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  Chunk,
  ChunkOptions,
  DecorationType,
  KeywordConfig,
  KeywordsMap,
  Word,
} from '../engine/core';
import { ASPECT_RATIOS, AspectRatioOption } from '../engine/demos';
import { ImageOverlay, OverlayPosition } from '../engine/draw';
import { CaptionTemplate } from '../engine/templates';
import { CollapsiblePanel } from './CollapsiblePanel';
import { getFontEntry, LATIN_FONT_CATALOG, snapFontWeight } from './fonts';
import { SttEngine, SttLanguage, transcribeMedia } from '../transcribe';

interface LeftPanelProps {
  rawInput: string;
  onRawInputChange: (value: string) => void;
  onApplyRawInput: (text: string) => void;
  inputError: string | null;
  approximateTimings: boolean;
  aspectRatio: AspectRatioOption;
  onAspectRatioChange: (ar: AspectRatioOption) => void;
  chunkOptions: ChunkOptions;
  onChunkOptionsChange: (next: ChunkOptions) => void;
  chunks: Chunk[];
  words: Word[];
  template: CaptionTemplate;
  keywords: KeywordsMap;
  wordStylingEnabled: boolean;
  onWordStylingEnabledChange: (enabled: boolean) => void;
  scribbleAnimationsEnabled: boolean;
  onScribbleAnimationsEnabledChange: (enabled: boolean) => void;
  onAutoPickKeywords: () => void;
  onClearKeywords: () => void;
  onSetWordKeyword: (wordId: string, config: KeywordConfig | null) => void;
  onEditWord: (wordId: string, newText: string, start: number, end: number) => void;
  onUndoWordEdit: () => void;
  onRedoWordEdit: () => void;
  canUndoWordEdit: boolean;
  canRedoWordEdit: boolean;
  activeWordId: string | null;
  onSeek: (t: number) => void;
  mediaInfo: { name: string; kind: 'audio' | 'video'; url: string } | null;
  onUploadMedia: (file: File) => void;
  onClearMedia: () => void;
  logo: LogoOverlay | null;
  onLogoChange: (next: LogoOverlay | null) => void;
  showVideoBehind: boolean;
  onShowVideoBehindChange: (show: boolean) => void;
}

const SCRIBBLE_TYPES: { id: DecorationType; label: string }[] = [
  { id: 'underline', label: 'Underline' },
  { id: 'circle', label: 'Circle' },
  { id: 'marker', label: 'Marker' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'strike', label: 'Strike' },
  { id: 'dottedSwirl', label: 'Swirl' },
];

type LogoOverlay = ImageOverlay & { name: string };

const LOGO_POSITIONS: { id: OverlayPosition; icon: string; label: string }[] = [
  { id: 'top-left', icon: '↖', label: 'Top left' },
  { id: 'top-right', icon: '↗', label: 'Top right' },
  { id: 'center', icon: '●', label: 'Center' },
  { id: 'bottom-left', icon: '↙', label: 'Bottom left' },
  { id: 'bottom-right', icon: '↘', label: 'Bottom right' },
];

const QUICK_COLORS = ['#F59E0B', '#C81E1E', '#FFE600', '#38BDF8', '#4ADE80', '#A78BFA'];

function hasCustomWordStyle(kw?: KeywordConfig): boolean {
  if (!kw) return false;
  return (
    kw.styleColor !== undefined ||
    kw.styleFontLatin !== undefined ||
    kw.styleFontWeight !== undefined ||
    kw.styleScale !== undefined ||
    kw.styleFontStyle !== undefined ||
    kw.styleUppercase !== undefined
  );
}

export const LeftPanel: React.FC<LeftPanelProps> = ({
  rawInput,
  onRawInputChange,
  onApplyRawInput,
  inputError,
  approximateTimings,
  aspectRatio,
  onAspectRatioChange,
  chunkOptions,
  onChunkOptionsChange,
  chunks,
  words,
  template,
  keywords,
  wordStylingEnabled,
  onWordStylingEnabledChange,
  scribbleAnimationsEnabled,
  onScribbleAnimationsEnabledChange,
  onAutoPickKeywords,
  onClearKeywords,
  onSetWordKeyword,
  onEditWord,
  onUndoWordEdit,
  onRedoWordEdit,
  canUndoWordEdit,
  canRedoWordEdit,
  activeWordId,
  onSeek,
  mediaInfo,
  onUploadMedia,
  onClearMedia,
  logo,
  onLogoChange,
  showVideoBehind,
  onShowVideoBehindChange,
}) => {
  const transcriptFileRef = useRef<HTMLInputElement | null>(null);
  const mediaFileRef = useRef<HTMLInputElement | null>(null);
  const logoFileRef = useRef<HTMLInputElement | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [selectedWordId, setSelectedWordId] = useState<string | null>(null);
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [editingStart, setEditingStart] = useState('');
  const [editingEnd, setEditingEnd] = useState('');
  // Guards against double commits (blur + Enter/✓) and commits after Escape.
  const editSessionRef = useRef<string | null>(null);
  const [sttLanguage, setSttLanguage] = useState<SttLanguage>('ur');
  const [sttEngine, setSttEngine] = useState<SttEngine>('whisper');
  const [sttStatus, setSttStatus] = useState<string | null>(null);
  const [sttError, setSttError] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState({
    transcript: true,
    media: true,
    chunking: true,
    words: true,
  });

  const allExpanded = Object.values(openSections).every(Boolean);
  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const setAllSections = (open: boolean) =>
    setOpenSections({
      transcript: open,
      media: open,
      chunking: open,
      words: open,
    });

  const handleTranscriptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onRawInputChange(text);
    onApplyRawInput(text);
    setShowPasteBox(false);
    e.target.value = '';
  };

  const handleLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    try {
      const image = await createImageBitmap(file);
      onLogoChange({
        name: file.name,
        image,
        naturalWidth: image.width,
        naturalHeight: image.height,
        // Keep the current placement when replacing the image.
        position: logo?.position ?? 'top-right',
        size: logo?.size ?? 0.2,
        opacity: logo?.opacity ?? 1,
        xFrac: logo?.xFrac,
        yFrac: logo?.yFrac,
      });
    } catch {
      setLogoError('Could not read this image. Use a PNG, JPG or WebP file.');
    }
  };

  const handleMediaFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onUploadMedia(file);
    setSttError(null);
    e.target.value = '';
  };

  const handleTranscribe = async () => {
    if (!mediaInfo) return;
    setSttError(null);
    try {
      const media = await (await fetch(mediaInfo.url)).blob();
      const words = await transcribeMedia(media, sttLanguage, sttEngine, setSttStatus);
      const text = JSON.stringify(words, null, 2);
      onRawInputChange(text);
      onApplyRawInput(text);
    } catch (err) {
      setSttError(err instanceof Error ? err.message : 'Transcription failed.');
    } finally {
      setSttStatus(null);
    }
  };

  const presetUsesKeywordStyle = Boolean(
    template.keywordStyle?.enabled && template.keywordStyle.applyTo !== 'firstWord'
  );
  const presetUsesFirstWordStyle = Boolean(
    template.keywordStyle?.enabled && template.keywordStyle.applyTo === 'firstWord'
  );
  const presetUsesKeywordScribble = template.decorations.some(
    (d) => d.target === 'keywords'
  );
  const defaultScribbleRule = template.decorations.find((d) => d.target === 'keywords');

  const isWordStyleOn = (word: Word, wordIdxInChunk: number): boolean => {
    const kw = keywords[word.id];
    if (kw?.wordStyleEnabled === false) return false;
    if (presetUsesFirstWordStyle && wordIdxInChunk === 0) return true;
    if (!kw) return false;
    const enabledOnWord = kw.wordStyleEnabled ?? true;
    return enabledOnWord && (presetUsesKeywordStyle || hasCustomWordStyle(kw));
  };

  const isScribbleOn = (word: Word): boolean => {
    const kw = keywords[word.id];
    if (!kw || kw.scribbleEnabled === false) return false;
    return kw.followTemplate === false || presetUsesKeywordScribble;
  };

  const commitWordConfig = (
    wordId: string,
    wordIdxInChunk: number,
    next: KeywordConfig
  ) => {
    const isFirstWordException =
      presetUsesFirstWordStyle && wordIdxInChunk === 0 && next.wordStyleEnabled === false;
    if (!next.wordStyleEnabled && !next.scribbleEnabled && !isFirstWordException) {
      onSetWordKeyword(wordId, null);
    } else {
      onSetWordKeyword(wordId, next);
    }
  };

  const toggleWordStyleForWord = (word: Word, wordIdxInChunk: number) => {
    const currentlyOn = isWordStyleOn(word, wordIdxInChunk);
    const existing = keywords[word.id];
    const base: KeywordConfig = existing ?? {
      wordStyleEnabled: false,
      scribbleEnabled: false,
      type: defaultScribbleRule?.type ?? 'underline',
      color: defaultScribbleRule?.color ?? '#F59E0B',
      followTemplate: Boolean(defaultScribbleRule),
    };

    if (currentlyOn) {
      commitWordConfig(word.id, wordIdxInChunk, {
        ...base,
        wordStyleEnabled: false,
      });
    } else {
      const needsDefaultOverride = !template.keywordStyle?.enabled && !hasCustomWordStyle(base);
      const fallbackColor =
        template.activeFill !== template.fill ? template.activeFill : '#F59E0B';
      commitWordConfig(word.id, wordIdxInChunk, {
        ...base,
        wordStyleEnabled: true,
        ...(needsDefaultOverride
          ? {
              styleColor: fallbackColor,
              styleScale: 1.25,
            }
          : {}),
      });
    }
  };

  const toggleScribbleForWord = (word: Word, wordIdxInChunk: number) => {
    const currentlyOn = isScribbleOn(word);
    const existing = keywords[word.id];
    const base: KeywordConfig = existing ?? {
      wordStyleEnabled: presetUsesFirstWordStyle && wordIdxInChunk === 0,
      scribbleEnabled: false,
      type: defaultScribbleRule?.type ?? 'underline',
      color: defaultScribbleRule?.color ?? '#F59E0B',
      followTemplate: Boolean(defaultScribbleRule),
    };

    if (currentlyOn) {
      commitWordConfig(word.id, wordIdxInChunk, {
        ...base,
        scribbleEnabled: false,
      });
    } else {
      commitWordConfig(word.id, wordIdxInChunk, {
        ...base,
        scribbleEnabled: true,
        followTemplate: presetUsesKeywordScribble ? (existing?.followTemplate ?? true) : false,
      });
    }
  };

  const updateWordConfigPatch = (
    word: Word,
    wordIdxInChunk: number,
    patch: Partial<KeywordConfig>
  ) => {
    const existing = keywords[word.id];
    const base: KeywordConfig = existing ?? {
      wordStyleEnabled: isWordStyleOn(word, wordIdxInChunk),
      scribbleEnabled: isScribbleOn(word),
      type: defaultScribbleRule?.type ?? 'underline',
      color: defaultScribbleRule?.color ?? '#F59E0B',
      followTemplate: presetUsesKeywordScribble,
    };
    commitWordConfig(word.id, wordIdxInChunk, { ...base, ...patch });
  };

  const fmtSec = (v: number) => v.toFixed(2);

  const startEditingWord = (word: Word, e: React.MouseEvent) => {
    e.stopPropagation();
    // Chunk words may have punctuation stripped for display; edit the original.
    const raw = words.find((w) => w.id === word.id) ?? word;
    editSessionRef.current = raw.id;
    setEditingWordId(raw.id);
    setEditingValue(raw.text);
    setEditingStart(fmtSec(raw.start));
    setEditingEnd(fmtSec(raw.end));
    setSelectedWordId(null);
  };

  const closeWordEdit = () => {
    editSessionRef.current = null;
    setEditingWordId(null);
  };

  const commitWordEdit = (wordId: string, text = editingValue) => {
    if (editSessionRef.current !== wordId) return;
    const raw = words.find((w) => w.id === wordId);
    closeWordEdit();
    if (!raw) return;
    // Untouched (or invalid) time fields keep the exact original, not the 2-decimal display.
    const parseSec = (str: string, orig: number) => {
      if (str.trim() === '' || str === fmtSec(orig)) return orig;
      const n = Number(str);
      return Number.isFinite(n) ? n : orig;
    };
    onEditWord(wordId, text, parseSec(editingStart, raw.start), parseSec(editingEnd, raw.end));
  };

  const keywordCount = Object.keys(keywords).length;

  return (
    <aside className="w-full lg:w-[350px] xl:w-[370px] shrink-0 bg-[#0F1115] border-b lg:border-b-0 lg:border-r border-white/10 lg:h-full lg:min-h-0 overflow-y-auto p-2.5 space-y-2.5">
      <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
        <span className="font-medium uppercase tracking-wider text-slate-500">
          Input &amp; Words
        </span>
        <button
          type="button"
          onClick={() => setAllSections(!allExpanded)}
          className="text-slate-400 hover:text-white transition-colors"
        >
          {allExpanded ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      {/* 1. Transcript & Timing */}
      <CollapsiblePanel
        title="Transcript & Timing"
        summary={`${words.length}w`}
        tone="a"
        open={openSections.transcript}
        onToggle={() => toggleSection('transcript')}
        headerRight={
          <>
            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className="px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              <FileText className="w-3 h-3" />
              {showPasteBox ? 'Hide' : 'Paste'}
            </button>
            <button
              type="button"
              onClick={() => transcriptFileRef.current?.click()}
              className="px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              <Upload className="w-3 h-3" />
              File
            </button>
            <input
              ref={transcriptFileRef}
              type="file"
              accept=".json,.srt,.txt"
              onChange={handleTranscriptFile}
              className="hidden"
            />
          </>
        }
      >
        {showPasteBox && (
          <div className="space-y-2 pt-1">
            <textarea
              value={rawInput}
              onChange={(e) => onRawInputChange(e.target.value)}
              rows={5}
              spellCheck={false}
              placeholder='Paste JSON [{word, start, end}], Whisper {segments: [{words}]}, or .srt...'
              className="w-full rounded bg-[#090B0F] border border-white/15 p-2.5 text-xs font-mono-tabular text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="px-2.5 py-1 text-xs text-slate-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onApplyRawInput(rawInput)}
                className="px-3 py-1 text-xs font-semibold bg-amber-400 text-slate-950 rounded hover:bg-amber-300 transition-colors"
              >
                Apply Transcript
              </button>
            </div>
          </div>
        )}

        {inputError && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded px-2.5 py-2">
            {inputError}
          </div>
        )}

        {approximateTimings && (
          <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-2.5 py-2">
            SRT import: word timings were split evenly across each cue and are approximate.
          </div>
        )}
      </CollapsiblePanel>

      {/* 2. Aspect Ratio & Media */}
      <CollapsiblePanel
        title="Aspect Ratio & Media"
        summary={`${aspectRatio.id}${mediaInfo ? ` · ${mediaInfo.kind}` : ''}`}
        tone="b"
        open={openSections.media}
        onToggle={() => toggleSection('media')}
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Aspect Ratio</span>
            <span className="font-mono-tabular text-slate-400">
              {aspectRatio.width} × {aspectRatio.height}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 p-1 bg-[#090B0F] rounded border border-white/10">
            {ASPECT_RATIOS.map((ar) => {
              const active = ar.id === aspectRatio.id;
              return (
                <button
                  key={ar.id}
                  type="button"
                  onClick={() => onAspectRatioChange(ar)}
                  className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {ar.id}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-300">Audio / Video Media</span>
            <div className="flex items-center gap-1.5">
              {mediaInfo && (
                <button
                  type="button"
                  onClick={onClearMedia}
                  className="p-1 text-slate-400 hover:text-rose-400 rounded transition-colors"
                  title="Remove media"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => mediaFileRef.current?.click()}
                className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 rounded transition-colors whitespace-nowrap flex items-center gap-1.5"
              >
                <Film className="w-3.5 h-3.5" />
                {mediaInfo ? 'Replace' : 'Upload Media'}
              </button>
              <input
                ref={mediaFileRef}
                type="file"
                accept="audio/*,video/*"
                onChange={handleMediaFile}
                className="hidden"
              />
            </div>
          </div>

          {mediaInfo && (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-300 bg-white/[0.03] border border-white/10 rounded px-2.5 py-1.5">
              <span className="truncate">{mediaInfo.name}</span>
              {mediaInfo.kind === 'video' && (
                <label className="flex items-center gap-1.5 shrink-0 cursor-pointer select-none text-slate-300">
                  <input
                    type="checkbox"
                    checked={showVideoBehind}
                    onChange={(e) => onShowVideoBehindChange(e.target.checked)}
                    className="accent-amber-400 rounded"
                  />
                  <span>Show behind</span>
                </label>
              )}
            </div>
          )}

          {mediaInfo && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <select
                  value={sttLanguage}
                  onChange={(e) => setSttLanguage(e.target.value as SttLanguage)}
                  disabled={sttStatus !== null}
                  aria-label="Spoken language"
                  className="px-2 py-1.5 text-xs text-slate-200 bg-white/5 border border-white/10 rounded"
                >
                  <option value="ur">Urdu (اردو)</option>
                  <option value="roman">Roman Urdu</option>
                  <option value="en">English</option>
                  <option value="auto">Auto-detect</option>
                </select>
                <select
                  value={sttEngine}
                  onChange={(e) => setSttEngine(e.target.value as SttEngine)}
                  disabled={sttStatus !== null}
                  aria-label="Transcription engine"
                  className="px-2 py-1.5 text-xs text-slate-200 bg-white/5 border border-white/10 rounded"
                >
                  <option value="whisper">Whisper</option>
                  <option value="assembly">AssemblyAI</option>
                </select>
                <button
                  type="button"
                  onClick={handleTranscribe}
                  disabled={sttStatus !== null}
                  className="flex-1 px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 rounded transition-colors flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {sttStatus ?? 'Auto-generate captions'}
                </button>
              </div>
              {sttError && (
                <p role="alert" className="text-xs text-rose-400">
                  {sttError}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-300">Logo / Image</span>
            <div className="flex items-center gap-1.5">
              {logo && (
                <button
                  type="button"
                  onClick={() => onLogoChange(null)}
                  className="p-1 text-slate-400 hover:text-rose-400 rounded transition-colors"
                  title="Remove logo"
                  aria-label="Remove logo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => logoFileRef.current?.click()}
                className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 rounded transition-colors whitespace-nowrap flex items-center gap-1.5"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {logo ? 'Replace' : 'Add Logo'}
              </button>
              <input
                ref={logoFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleLogoFile}
                className="hidden"
              />
            </div>
          </div>

          {logoError && (
            <p role="alert" className="text-xs text-rose-400">
              {logoError}
            </p>
          )}

          {logo && (
            <div className="space-y-2.5">
              <div className="text-xs text-slate-300 bg-white/[0.03] border border-white/10 rounded px-2.5 py-1.5 truncate">
                {logo.name}
              </div>
              <div className="grid grid-cols-5 gap-1" role="group" aria-label="Logo position">
                {LOGO_POSITIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onLogoChange({ ...logo, position: p.id, xFrac: undefined, yFrac: undefined })}
                    aria-pressed={logo.position === p.id}
                    aria-label={p.label}
                    title={p.label}
                    className={`py-1 text-sm rounded transition-colors ${
                      logo.position === p.id
                        ? 'bg-amber-400 text-slate-900'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {p.icon}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-x-3">
                <label className="space-y-1 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>Size</span>
                    <span className="font-mono-tabular text-slate-200">{Math.round(logo.size * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.6}
                    step={0.01}
                    value={logo.size}
                    onChange={(e) => onLogoChange({ ...logo, size: Number(e.target.value) })}
                    className="w-full"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>Opacity</span>
                    <span className="font-mono-tabular text-slate-200">{Math.round(logo.opacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={logo.opacity}
                    onChange={(e) => onLogoChange({ ...logo, opacity: Number(e.target.value) })}
                    className="w-full"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </CollapsiblePanel>

      {/* 3. Chunking Controls */}
      <CollapsiblePanel
        title="Chunking"
        summary={`${chunks.length} chunks`}
        tone="a"
        open={openSections.chunking}
        onToggle={() => toggleSection('chunking')}
      >
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
          <label className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Max words</span>
              <span className="font-mono-tabular text-slate-200">{chunkOptions.maxWords}</span>
            </div>
            <input
              type="range"
              min={1}
              max={6}
              step={1}
              value={chunkOptions.maxWords}
              onChange={(e) =>
                onChunkOptionsChange({ ...chunkOptions, maxWords: Number(e.target.value) })
              }
              className="w-full"
            />
          </label>

          <label className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Max chars</span>
              <span className="font-mono-tabular text-slate-200">{chunkOptions.maxChars}</span>
            </div>
            <input
              type="range"
              min={10}
              max={40}
              step={1}
              value={chunkOptions.maxChars}
              onChange={(e) =>
                onChunkOptionsChange({ ...chunkOptions, maxChars: Number(e.target.value) })
              }
              className="w-full"
            />
          </label>

          <label className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Max gap (s)</span>
              <span className="font-mono-tabular text-slate-200">
                {chunkOptions.maxGapSec.toFixed(2)}s
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={2.0}
              step={0.05}
              value={chunkOptions.maxGapSec}
              onChange={(e) =>
                onChunkOptionsChange({ ...chunkOptions, maxGapSec: Number(e.target.value) })
              }
              className="w-full"
            />
          </label>

          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-3">
            <span>Punctuation break</span>
            <input
              type="checkbox"
              checked={chunkOptions.breakOnPunctuation}
              onChange={(e) =>
                onChunkOptionsChange({
                  ...chunkOptions,
                  breakOnPunctuation: e.target.checked,
                })
              }
              className="accent-amber-400"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2 border-t border-white/[0.08] text-xs">
          <label className="flex items-center justify-between gap-2 text-slate-300 cursor-pointer">
            <span>Remove punctuation</span>
            <input
              type="checkbox"
              checked={Boolean(chunkOptions.removePunctuation)}
              onChange={(e) =>
                onChunkOptionsChange({
                  ...chunkOptions,
                  removePunctuation: e.target.checked,
                })
              }
              className="accent-amber-400"
            />
          </label>

          <label className="flex items-center justify-between gap-2 text-slate-300 cursor-pointer">
            <span>Fill timestamp gaps</span>
            <input
              type="checkbox"
              checked={Boolean(chunkOptions.fillGaps)}
              onChange={(e) =>
                onChunkOptionsChange({
                  ...chunkOptions,
                  fillGaps: e.target.checked,
                })
              }
              className="accent-amber-400"
            />
          </label>
        </div>
      </CollapsiblePanel>

      {/* 4. Word Styling & Scribble Animations */}
      <CollapsiblePanel
        title="Word Styling & Scribbles"
        summary={`(${keywordCount})`}
        tone="b"
        open={openSections.words}
        onToggle={() => toggleSection('words')}
        bodyClassName="p-3 space-y-2.5"
        headerRight={
          <>
            <button
              type="button"
              onClick={onUndoWordEdit}
              disabled={!canUndoWordEdit}
              className="p-1 text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:text-slate-400 transition-colors"
              aria-label="Undo word edit"
              title="Undo word edit (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedoWordEdit}
              disabled={!canRedoWordEdit}
              className="p-1 text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:text-slate-400 transition-colors"
              aria-label="Redo word edit"
              title="Redo word edit (Ctrl+Shift+Z / Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onAutoPickKeywords}
              className="px-2 py-1 text-[11px] font-medium text-amber-300 bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/25 rounded transition-colors whitespace-nowrap flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              Auto
            </button>
            {keywordCount > 0 && (
              <button
                type="button"
                onClick={onClearKeywords}
                className="px-1.5 py-1 text-[11px] text-slate-400 hover:text-white transition-colors whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </>
        }
      >
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => onWordStylingEnabledChange(!wordStylingEnabled)}
            className={`px-2.5 py-1.5 rounded border text-left transition-colors flex items-center justify-between gap-1.5 ${
              wordStylingEnabled
                ? 'border-amber-400/40 bg-amber-400/10 text-amber-200'
                : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
            }`}
            title="Toggle selective Word Styling (font, weight, color, size)"
          >
            <span className="flex items-center gap-1.5 truncate">
              <Type className="w-3 h-3 shrink-0" />
              <span className="truncate">Word Styling</span>
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wide shrink-0">
              {wordStylingEnabled ? 'On' : 'Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onScribbleAnimationsEnabledChange(!scribbleAnimationsEnabled)}
            className={`px-2.5 py-1.5 rounded border text-left transition-colors flex items-center justify-between gap-1.5 ${
              scribbleAnimationsEnabled
                ? 'border-sky-400/40 bg-sky-400/10 text-sky-200'
                : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
            }`}
            title="Toggle Scribble Animations (underline, circle, marker, arrow)"
          >
            <span className="flex items-center gap-1.5 truncate">
              <PenTool className="w-3 h-3 shrink-0" />
              <span className="truncate">Scribbles</span>
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wide shrink-0">
              {scribbleAnimationsEnabled ? 'On' : 'Off'}
            </span>
          </button>
        </div>

        <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
          {chunks.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-6">
              No transcript words loaded. Choose a demo or paste JSON/SRT.
            </div>
          ) : (
            chunks.map((ch) => {
              const selectedIdx = ch.words.findIndex((w) => w.id === selectedWordId);
              const selectedWord = selectedIdx >= 0 ? ch.words[selectedIdx] : null;
              const selectedKw = selectedWord ? keywords[selectedWord.id] : undefined;
              const selWordStyleOn = selectedWord
                ? isWordStyleOn(selectedWord, selectedIdx)
                : false;
              const selScribbleOn = selectedWord ? isScribbleOn(selectedWord) : false;

              const selFontFamily =
                selectedKw?.styleFontLatin ??
                template.keywordStyle?.fontLatin ??
                template.fontLatin;
              const selFontEntry = getFontEntry(selFontFamily, 'latin');
              const selFontWeight = snapFontWeight(
                selFontFamily,
                selectedKw?.styleFontWeight ??
                  template.keywordStyle?.fontWeight ??
                  template.fontWeight,
                'latin'
              );
              const selFontStyle =
                selectedKw?.styleFontStyle ??
                template.keywordStyle?.fontStyle ??
                template.fontStyle ??
                'normal';

              return (
                <div
                  key={ch.id}
                  className="p-2.5 rounded bg-[#12151C] border border-white/[0.08] space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
                    <button
                      type="button"
                      onClick={() => onSeek(ch.start)}
                      className="hover:text-amber-300 transition-colors"
                    >
                      {ch.start.toFixed(2)}s – {ch.end.toFixed(2)}s
                    </button>
                    <span>{ch.rtl ? 'RTL' : 'LTR'}</span>
                  </div>

                  <div
                    dir={ch.rtl ? 'rtl' : 'ltr'}
                    className="flex flex-wrap gap-1.5 relative"
                  >
                    {ch.words.map((word, wordIdx) => {
                      const kw = keywords[word.id];
                      const wordStyleOn = isWordStyleOn(word, wordIdx);
                      const scribbleOn = isScribbleOn(word);
                      const hasAnyEffect = wordStyleOn || scribbleOn;
                      const isActive = word.id === activeWordId;
                      const isSelected = word.id === selectedWordId;
                      const isEditing = editingWordId === word.id;

                      const effectiveStyleColor =
                        kw?.styleColor ?? template.keywordStyle?.fill ?? '#F59E0B';
                      const effectiveScribbleColor =
                        kw?.followTemplate !== false
                          ? defaultScribbleRule?.color ?? kw?.color ?? '#F59E0B'
                          : kw?.color ?? '#38BDF8';

                      return (
                        <div key={word.id} className={`relative ${isEditing ? 'basis-full' : ''}`}>
                          {isEditing ? (
                            <div
                              dir="ltr"
                              onBlur={(e) => {
                                // Clicking away saves; moving between the fields of this box doesn't.
                                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                  commitWordEdit(word.id);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitWordEdit(word.id);
                                if (e.key === 'Escape') closeWordEdit();
                              }}
                              className="flex flex-wrap items-center gap-1.5 bg-[#090B0F] border border-amber-400 rounded px-1.5 py-1"
                            >
                              <input
                                type="text"
                                autoFocus
                                dir={word.rtl ? 'rtl' : 'ltr'}
                                value={editingValue}
                                onChange={(e) => setEditingValue(e.target.value)}
                                aria-label="Word text"
                                title="Use spaces to split into several words; leave empty to delete"
                                className="flex-1 min-w-[6rem] bg-transparent text-xs text-white focus:outline-none"
                              />
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editingStart}
                                onChange={(e) => setEditingStart(e.target.value)}
                                aria-label="Start time in seconds"
                                title="Start (s). Kept between the previous and next word."
                                className="w-16 bg-[#12151C] border border-white/10 rounded px-1 text-[11px] font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-400"
                              />
                              <span className="text-[11px] text-slate-500">–</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editingEnd}
                                onChange={(e) => setEditingEnd(e.target.value)}
                                aria-label="End time in seconds"
                                title="End (s). Kept between the previous and next word."
                                className="w-16 bg-[#12151C] border border-white/10 rounded px-1 text-[11px] font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-400"
                              />
                              <span className="text-[11px] text-slate-500">s</span>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => commitWordEdit(word.id, '')}
                                className="text-rose-400 hover:text-rose-300"
                                aria-label="Delete word"
                                title="Delete word"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => commitWordEdit(word.id)}
                                className="text-emerald-400 hover:text-emerald-300"
                                aria-label="Save word"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div
                              className={`group flex items-center rounded border text-xs transition-colors ${
                                isSelected
                                  ? 'border-amber-400 bg-amber-400/20 text-white'
                                  : isActive
                                  ? 'border-amber-400/80 bg-amber-400/15 text-amber-100'
                                  : hasAnyEffect
                                  ? 'border-amber-400/40 bg-amber-400/[0.08] text-slate-100'
                                  : 'border-white/10 bg-[#181C25] text-slate-200 hover:border-white/25'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onSeek(word.start);
                                  if (editingWordId) commitWordEdit(editingWordId);
                                  setSelectedWordId((prev) =>
                                    prev === word.id ? null : word.id
                                  );
                                }}
                                className="px-2 py-1 text-left"
                                title="Click to inspect or edit Word Styling & Scribble Animation"
                              >
                                <span dir={word.rtl ? 'rtl' : 'ltr'}>{word.text}</span>
                              </button>

                              {wordStyleOn && wordStylingEnabled && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleWordStyleForWord(word, wordIdx);
                                  }}
                                  className="px-1 py-0.5 mr-0.5 rounded text-[10px] font-bold hover:bg-white/10 transition-colors"
                                  style={{ color: effectiveStyleColor }}
                                  title="Click to disable Word Styling on this word"
                                >
                                  Aa
                                </button>
                              )}

                              {scribbleOn && scribbleAnimationsEnabled && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleScribbleForWord(word, wordIdx);
                                  }}
                                  className="p-1 mr-0.5 rounded hover:bg-white/10 transition-colors"
                                  style={{ color: effectiveScribbleColor }}
                                  title="Click to disable Scribble Animation on this word"
                                >
                                  <PenTool className="w-2.5 h-2.5" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={(e) => startEditingWord(word, e)}
                                className="pr-1.5 pl-0.5 py-1 text-slate-500 hover:text-slate-200 opacity-70 group-hover:opacity-100 transition-opacity"
                                title="Edit word spelling"
                                aria-label={`Edit ${word.text}`}
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Inline Word Editor (Word Styling vs Scribble Animation) */}
                  {selectedWord && (
                    <div
                      dir="ltr"
                      className="mt-2 p-2.5 rounded-md bg-[#0B0E14] border border-amber-400/35 space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                        <span className="font-semibold text-slate-100 truncate">
                          Word: &ldquo;{selectedWord.text}&rdquo;
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedWordId(null)}
                          className="text-slate-400 hover:text-white p-0.5"
                          aria-label="Close word editor"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Section A: Word Styling (Typography) */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-slate-200 flex items-center gap-1.5">
                            <Type className="w-3.5 h-3.5 text-amber-400" />
                            Word Styling
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              toggleWordStyleForWord(selectedWord, selectedIdx)
                            }
                            className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                              selWordStyleOn
                                ? 'border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                                : 'border-white/15 bg-white/5 text-slate-400 hover:text-white'
                            }`}
                          >
                            {selWordStyleOn ? 'Enabled' : 'Disabled'}
                          </button>
                        </div>

                        {selWordStyleOn && (
                          <div className="space-y-2 pt-1">
                            {!wordStylingEnabled && (
                              <div className="text-[11px] text-amber-300/90">
                                Global Word Styling is currently Off above.
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateWordConfigPatch(selectedWord, selectedIdx, {
                                      wordStyleEnabled: true,
                                      styleColor: undefined,
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[10px] border transition-colors ${
                                    selectedKw?.styleColor === undefined
                                      ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                                      : 'border-white/15 bg-white/5 text-slate-400 hover:text-white'
                                  }`}
                                  title="Use preset Word Styling color"
                                >
                                  Preset
                                </button>
                                {QUICK_COLORS.map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    onClick={() =>
                                      updateWordConfigPatch(selectedWord, selectedIdx, {
                                        wordStyleEnabled: true,
                                        styleColor: c,
                                      })
                                    }
                                    className={`w-4 h-4 rounded-sm border ${
                                      selectedKw?.styleColor === c
                                        ? 'border-white scale-110'
                                        : 'border-white/20'
                                    }`}
                                    style={{ backgroundColor: c }}
                                  />
                                ))}
                              </div>
                              <input
                                type="color"
                                value={
                                  selectedKw?.styleColor ??
                                  template.keywordStyle?.fill ??
                                  '#F59E0B'
                                }
                                onChange={(e) =>
                                  updateWordConfigPatch(selectedWord, selectedIdx, {
                                    wordStyleEnabled: true,
                                    styleColor: e.target.value,
                                  })
                                }
                                className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <label className="space-y-0.5">
                                <span className="text-[11px] text-slate-400">Font</span>
                                <select
                                  value={selectedKw?.styleFontLatin ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (!val) {
                                      updateWordConfigPatch(selectedWord, selectedIdx, {
                                        wordStyleEnabled: true,
                                        styleFontLatin: undefined,
                                        styleFontWeight: undefined,
                                        styleFontStyle: undefined,
                                      });
                                    } else {
                                      const found = getFontEntry(val, 'latin');
                                      updateWordConfigPatch(selectedWord, selectedIdx, {
                                        wordStyleEnabled: true,
                                        styleFontLatin: val,
                                        styleFontWeight: found.defaultWeight,
                                        styleFontStyle: found.hasItalic
                                          ? selectedKw?.styleFontStyle
                                          : 'normal',
                                      });
                                    }
                                  }}
                                  className="w-full bg-[#090B0F] border border-white/15 rounded px-1.5 py-1 text-[11px] text-slate-200"
                                >
                                  <option value="">Preset font</option>
                                  {LATIN_FONT_CATALOG.map((f) => (
                                    <option key={f.value} value={f.value}>
                                      {f.label}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <label className="space-y-0.5">
                                <span className="text-[11px] text-slate-400">Weight</span>
                                <select
                                  value={selFontWeight}
                                  disabled={selFontEntry.weights.length <= 1}
                                  onChange={(e) =>
                                    updateWordConfigPatch(selectedWord, selectedIdx, {
                                      wordStyleEnabled: true,
                                      styleFontWeight: Number(e.target.value),
                                    })
                                  }
                                  className="w-full bg-[#090B0F] border border-white/15 rounded px-1.5 py-1 text-[11px] text-slate-200 disabled:opacity-50"
                                >
                                  {selFontEntry.weights.map((w) => (
                                    <option key={w.value} value={w.value}>
                                      {w.label}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <label className="space-y-0.5 col-span-2">
                                <div className="flex items-center justify-between text-[11px] text-slate-400">
                                  <span>Scale</span>
                                  <span className="font-mono-tabular text-slate-200">
                                    {(
                                      selectedKw?.styleScale ??
                                      (template.keywordStyle?.enabled
                                        ? template.keywordStyle.scale ?? 1
                                        : 1)
                                    ).toFixed(2)}
                                    x
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.8}
                                  max={2.5}
                                  step={0.05}
                                  value={
                                    selectedKw?.styleScale ??
                                    (template.keywordStyle?.enabled
                                      ? template.keywordStyle.scale ?? 1
                                      : 1)
                                  }
                                  onChange={(e) =>
                                    updateWordConfigPatch(selectedWord, selectedIdx, {
                                      wordStyleEnabled: true,
                                      styleScale: Number(e.target.value),
                                    })
                                  }
                                  className="w-full"
                                />
                              </label>

                              {selFontEntry.hasItalic && (
                                <label className="col-span-2 flex items-center justify-between text-[11px] text-slate-300 cursor-pointer pt-0.5">
                                  <span>Italic style</span>
                                  <input
                                    type="checkbox"
                                    checked={selFontStyle === 'italic'}
                                    onChange={(e) =>
                                      updateWordConfigPatch(selectedWord, selectedIdx, {
                                        wordStyleEnabled: true,
                                        styleFontStyle: e.target.checked
                                          ? 'italic'
                                          : 'normal',
                                      })
                                    }
                                    className="accent-amber-400"
                                  />
                                </label>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Section B: Scribble Animation */}
                      <div className="space-y-2 pt-2 border-t border-white/10">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-slate-200 flex items-center gap-1.5">
                            <PenTool className="w-3.5 h-3.5 text-sky-400" />
                            Scribble Animation
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              toggleScribbleForWord(selectedWord, selectedIdx)
                            }
                            className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                              selScribbleOn
                                ? 'border-sky-400/50 bg-sky-400/15 text-sky-200 hover:bg-sky-400/25'
                                : 'border-white/15 bg-white/5 text-slate-400 hover:text-white'
                            }`}
                          >
                            {selScribbleOn ? 'Enabled' : 'Disabled'}
                          </button>
                        </div>

                        {selScribbleOn && (
                          <div className="space-y-2 pt-1">
                            {!scribbleAnimationsEnabled && (
                              <div className="text-[11px] text-sky-300/90">
                                Global Scribble Animations are currently Off above.
                              </div>
                            )}

                            <div className="grid grid-cols-3 gap-1">
                              {SCRIBBLE_TYPES.map((dt) => {
                                const selected =
                                  selectedKw?.type === dt.id &&
                                  selectedKw?.followTemplate === false;
                                return (
                                  <button
                                    key={dt.id}
                                    type="button"
                                    onClick={() =>
                                      updateWordConfigPatch(selectedWord, selectedIdx, {
                                        scribbleEnabled: true,
                                        type: dt.id,
                                        color:
                                          selectedKw?.color ||
                                          defaultScribbleRule?.color ||
                                          '#F59E0B',
                                        followTemplate: false,
                                      })
                                    }
                                    className={`px-1.5 py-1 rounded text-[11px] font-medium transition-colors ${
                                      selected
                                        ? 'bg-sky-400 text-slate-950'
                                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                                    }`}
                                  >
                                    {dt.label}
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1">
                                {presetUsesKeywordScribble && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateWordConfigPatch(selectedWord, selectedIdx, {
                                        scribbleEnabled: true,
                                        followTemplate: true,
                                      })
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[10px] border transition-colors ${
                                      selectedKw?.followTemplate !== false
                                        ? 'border-sky-400 bg-sky-400/15 text-sky-200'
                                        : 'border-white/15 bg-white/5 text-slate-400 hover:text-white'
                                    }`}
                                  >
                                    Preset
                                  </button>
                                )}
                                {QUICK_COLORS.map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    onClick={() =>
                                      updateWordConfigPatch(selectedWord, selectedIdx, {
                                        scribbleEnabled: true,
                                        type:
                                          selectedKw?.type ||
                                          defaultScribbleRule?.type ||
                                          'underline',
                                        color: c,
                                        followTemplate: false,
                                      })
                                    }
                                    className={`w-4 h-4 rounded-sm border ${
                                      selectedKw?.followTemplate === false &&
                                      selectedKw?.color === c
                                        ? 'border-white scale-110'
                                        : 'border-white/20'
                                    }`}
                                    style={{ backgroundColor: c }}
                                  />
                                ))}
                              </div>
                              <input
                                type="color"
                                value={
                                  selectedKw?.color ||
                                  defaultScribbleRule?.color ||
                                  '#F59E0B'
                                }
                                onChange={(e) =>
                                  updateWordConfigPatch(selectedWord, selectedIdx, {
                                    scribbleEnabled: true,
                                    type:
                                      selectedKw?.type ||
                                      defaultScribbleRule?.type ||
                                      'underline',
                                    color: e.target.value,
                                    followTemplate: false,
                                  })
                                }
                                className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {(selWordStyleOn || selScribbleOn) && (
                        <button
                          type="button"
                          onClick={() =>
                            commitWordConfig(selectedWord.id, selectedIdx, {
                              ...(selectedKw ?? {
                                type: 'underline',
                                color: '#F59E0B',
                                followTemplate: true,
                              }),
                              wordStyleEnabled: false,
                              scribbleEnabled: false,
                            })
                          }
                          className="w-full py-1 text-[11px] font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 rounded transition-colors"
                        >
                          Disable both on this word
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </CollapsiblePanel>
    </aside>
  );
};
