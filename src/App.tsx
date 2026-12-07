import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  autoPickKeywords,
  chunk,
  ChunkOptions,
  DEFAULT_CHUNK_OPTIONS,
  KeywordConfig,
  KeywordsMap,
  normalize,
  parseTranscriptInput,
  toBareWord,
  Word,
  containsArabicScript,
} from './engine/core';
import {
  ARABIC_MIXED_DEMO_RAW,
  ASPECT_RATIOS,
  AspectRatioOption,
  ENGLISH_DEMO_RAW,
} from './engine/demos';
import { renderFrame } from './engine/draw';
import { LayoutSelfTestReport, runLayoutSelfTest } from './engine/layout';
import { getCaptionState } from './engine/state';
import {
  CaptionTemplate,
  cloneTemplate,
  getPresetById,
  PRESET_TEMPLATES,
} from './engine/templates';
import { ExportDialog } from './ui/ExportDialog';
import { ensureCaptionFontsLoaded, loadTemplateFonts } from './ui/fonts';
import { LeftPanel } from './ui/LeftPanel';
import { RightPanel } from './ui/RightPanel';

const STORAGE_KEY = 'caption_animator_state_v1';

interface PersistedState {
  words: Word[];
  rawInput: string;
  approximateTimings: boolean;
  chunkOptions: ChunkOptions;
  aspectRatioId: AspectRatioOption['id'];
  template: CaptionTemplate;
  keywords: KeywordsMap;
  wordStylingEnabled: boolean;
  scribbleAnimationsEnabled: boolean;
  keywordStylesEnabled?: boolean;
}

function buildDefaultState(): PersistedState {
  const norm = normalize(ENGLISH_DEMO_RAW);
  const defaultTemplate = cloneTemplate(PRESET_TEMPLATES[0]); // Hormozi
  const chunkOptions: ChunkOptions = {
    ...DEFAULT_CHUNK_OPTIONS,
    maxWords: defaultTemplate.maxWords,
  };
  const initialChunks = chunk(norm.words, chunkOptions);
  const keywords = autoPickKeywords(initialChunks, 'underline', '#F59E0B', true);
  return {
    words: norm.words,
    rawInput: JSON.stringify(ENGLISH_DEMO_RAW, null, 2),
    approximateTimings: false,
    chunkOptions,
    aspectRatioId: '9:16',
    template: defaultTemplate,
    keywords,
    wordStylingEnabled: true,
    scribbleAnimationsEnabled: true,
  };
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildDefaultState();
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (!Array.isArray(parsed.words) || !parsed.template || !parsed.chunkOptions) {
      return buildDefaultState();
    }
    const legacyEnabled = parsed.keywordStylesEnabled ?? true;
    return {
      words: parsed.words,
      rawInput: typeof parsed.rawInput === 'string' ? parsed.rawInput : '',
      approximateTimings: Boolean(parsed.approximateTimings),
      chunkOptions: { ...DEFAULT_CHUNK_OPTIONS, ...parsed.chunkOptions },
      aspectRatioId: parsed.aspectRatioId ?? '9:16',
      template: {
        ...getPresetById(parsed.template.id || 'hormozi'),
        ...parsed.template,
      },
      keywords: parsed.keywords ?? {},
      wordStylingEnabled: parsed.wordStylingEnabled ?? legacyEnabled,
      scribbleAnimationsEnabled: parsed.scribbleAnimationsEnabled ?? legacyEnabled,
    };
  } catch {
    return buildDefaultState();
  }
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);

  const [words, setWords] = useState<Word[]>(initial.words);
  const [rawInput, setRawInput] = useState<string>(initial.rawInput);
  const [inputError, setInputError] = useState<string | null>(null);
  const [approximateTimings, setApproximateTimings] = useState<boolean>(
    initial.approximateTimings
  );
  const [chunkOptions, setChunkOptions] = useState<ChunkOptions>(initial.chunkOptions);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>(
    () => ASPECT_RATIOS.find((a) => a.id === initial.aspectRatioId) ?? ASPECT_RATIOS[0]
  );
  const [template, setTemplate] = useState<CaptionTemplate>(initial.template);
  const [keywords, setKeywords] = useState<KeywordsMap>(initial.keywords);
  const [wordStylingEnabled, setWordStylingEnabled] = useState<boolean>(
    initial.wordStylingEnabled
  );
  const [scribbleAnimationsEnabled, setScribbleAnimationsEnabled] = useState<boolean>(
    initial.scribbleAnimationsEnabled
  );

  const [fontsReady, setFontsReady] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [previewFps, setPreviewFps] = useState<number>(30);
  const [showLayoutBoxes, setShowLayoutBoxes] = useState(false);
  const [positionScope, setPositionScope] = useState<'all' | 'chunk'>('all');
  const [selfTestReport, setSelfTestReport] = useState<LayoutSelfTestReport | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  // Media state
  const [mediaInfo, setMediaInfo] = useState<{
    name: string;
    kind: 'audio' | 'video';
    url: string;
    duration: number;
  } | null>(null);
  const [showVideoBehind, setShowVideoBehind] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timeRef = useRef<number>(0);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const chunks = useMemo(() => chunk(words, chunkOptions), [words, chunkOptions]);

  const effectiveKeywords = useMemo<KeywordsMap>(() => {
    if (wordStylingEnabled && scribbleAnimationsEnabled) return keywords;
    const filtered: KeywordsMap = {};
    for (const [id, cfg] of Object.entries(keywords)) {
      filtered[id] = {
        ...cfg,
        wordStyleEnabled: wordStylingEnabled ? cfg.wordStyleEnabled : false,
        scribbleEnabled: scribbleAnimationsEnabled ? cfg.scribbleEnabled : false,
      };
    }
    return filtered;
  }, [wordStylingEnabled, scribbleAnimationsEnabled, keywords]);

  const effectiveTemplate = useMemo<CaptionTemplate>(() => {
    if (wordStylingEnabled && scribbleAnimationsEnabled) return template;
    return {
      ...template,
      keywordStyle: wordStylingEnabled
        ? template.keywordStyle
        : template.keywordStyle
        ? { ...template.keywordStyle, enabled: false }
        : undefined,
      decorations: scribbleAnimationsEnabled ? template.decorations : [],
    };
  }, [template, wordStylingEnabled, scribbleAnimationsEnabled]);

  const transcriptDuration = useMemo(() => {
    if (words.length === 0) return 0;
    return words[words.length - 1].end;
  }, [words]);

  const totalDuration = useMemo(() => {
    const captionEnd = transcriptDuration + Math.max(0.2, effectiveTemplate.holdSec);
    if (mediaInfo && Number.isFinite(mediaInfo.duration) && mediaInfo.duration > 0) {
      return Math.max(captionEnd, mediaInfo.duration);
    }
    return Math.max(1, captionEnd);
  }, [transcriptDuration, effectiveTemplate.holdSec, mediaInfo]);

  const currentState = useMemo(
    () => getCaptionState(currentTime, chunks, effectiveTemplate),
    [currentTime, chunks, effectiveTemplate]
  );

  const activeWordId = currentState
    ? currentState.chunk.words[currentState.activeWordIndex]?.id ?? null
    : null;

  // Persist settings and keywords in localStorage
  useEffect(() => {
    try {
      const payload: PersistedState = {
        words,
        rawInput,
        approximateTimings,
        chunkOptions,
        aspectRatioId: aspectRatio.id,
        template,
        keywords,
        wordStylingEnabled,
        scribbleAnimationsEnabled,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    words,
    rawInput,
    approximateTimings,
    chunkOptions,
    aspectRatio.id,
    template,
    keywords,
    wordStylingEnabled,
    scribbleAnimationsEnabled,
  ]);

  // Load Google Fonts on mount and whenever template fonts change
  useEffect(() => {
    let active = true;
    ensureCaptionFontsLoaded().then(() => {
      if (active) setFontsReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadTemplateFonts(
      template.fontLatin,
      template.fontRtl,
      template.fontWeight,
      template.fontStyle ?? 'normal',
      template.fontRtlWeight,
      template.keywordStyle?.enabled && template.keywordStyle.fontLatin
        ? {
            family: template.keywordStyle.fontLatin,
            weight: template.keywordStyle.fontWeight ?? template.fontWeight,
            style: template.keywordStyle.fontStyle ?? 'normal',
          }
        : undefined
    ).then(() => {
      if (active) {
        drawFrameAt(timeRef.current);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    template.fontLatin,
    template.fontRtl,
    template.fontWeight,
    template.fontRtlWeight,
    template.fontStyle,
    template.keywordStyle?.enabled,
    template.keywordStyle?.fontLatin,
    template.keywordStyle?.fontWeight,
    template.keywordStyle?.fontStyle,
  ]);

  const drawFrameAt = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = aspectRatio.width;
      const H = aspectRatio.height;
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;

      renderFrame(ctx, W, H, t, chunks, effectiveTemplate, effectiveKeywords, {
        clear: true,
        showLayoutBoxes,
      });
    },
    [
      aspectRatio.width,
      aspectRatio.height,
      chunks,
      effectiveTemplate,
      effectiveKeywords,
      showLayoutBoxes,
    ]
  );

  // Instant redraw whenever paused or when dependencies change
  useEffect(() => {
    drawFrameAt(timeRef.current);
  }, [drawFrameAt, fontsReady, currentTime]);

  const getActiveMediaElement = useCallback((): HTMLMediaElement | null => {
    if (!mediaInfo?.url) return null;
    return mediaInfo.kind === 'video' ? videoRef.current : audioRef.current;
  }, [mediaInfo?.kind, mediaInfo?.url]);

  const seekTo = useCallback(
    (nextT: number) => {
      const clamped = Math.max(0, Math.min(totalDuration, nextT));
      timeRef.current = clamped;
      setCurrentTime(clamped);

      const media = getActiveMediaElement();
      if (media && Number.isFinite(media.duration)) {
        media.currentTime = Math.min(clamped, Math.max(0, media.duration - 0.01));
      }
      drawFrameAt(clamped);
    },
    [totalDuration, getActiveMediaElement, drawFrameAt]
  );

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next && timeRef.current >= totalDuration - 0.02) {
        timeRef.current = 0;
        setCurrentTime(0);
        const media = getActiveMediaElement();
        if (media) media.currentTime = 0;
      }
      return next;
    });
  }, [totalDuration, getActiveMediaElement]);

  // Sync media element playback state & speed
  useEffect(() => {
    const media = getActiveMediaElement();
    if (!media) return;
    media.playbackRate = playbackSpeed;
    media.loop = loop;
    if (isPlaying) {
      media.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      media.pause();
    }
  }, [isPlaying, playbackSpeed, loop, getActiveMediaElement]);

  // Playback loop (media-driven when loaded, performance.now() otherwise)
  useEffect(() => {
    if (!isPlaying) return;

    let rafId = 0;
    let lastPerf = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastPerf) / 1000);
      lastPerf = now;

      const media = getActiveMediaElement();
      let nextT = timeRef.current;

      if (media && !media.paused) {
        nextT = media.currentTime;
        if (!loop && nextT >= totalDuration) {
          media.pause();
          nextT = totalDuration;
          timeRef.current = nextT;
          setCurrentTime(nextT);
          drawFrameAt(nextT);
          setIsPlaying(false);
          return;
        }
      } else if (!media) {
        nextT += dt * playbackSpeed;
        if (nextT >= totalDuration) {
          if (loop) {
            nextT = 0;
          } else {
            nextT = totalDuration;
            timeRef.current = nextT;
            setCurrentTime(nextT);
            drawFrameAt(nextT);
            setIsPlaying(false);
            return;
          }
        }
      }

      timeRef.current = nextT;
      setCurrentTime(nextT);
      drawFrameAt(nextT);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackSpeed, loop, totalDuration, getActiveMediaElement, drawFrameAt]);

  // Keyboard shortcuts: Space = play/pause, Left/Right = step 1 frame, Shift+Left/Right = 1s
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        const delta = e.shiftKey ? 1 : 1 / previewFps;
        seekTo(timeRef.current - delta);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        const delta = e.shiftKey ? 1 : 1 / previewFps;
        seekTo(timeRef.current + delta);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, seekTo, previewFps]);

  // Clean up object URLs only when the URL actually changes or unmounts
  useEffect(() => {
    const url = mediaInfo?.url;
    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [mediaInfo?.url]);

  // Measure available preview stage bounds for exact aspect-ratio box sizing
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setStageSize({ w: rect.width, h: rect.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const loadDemo = (raw: typeof ENGLISH_DEMO_RAW) => {
    const norm = normalize(raw);
    const nextChunks = chunk(norm.words, chunkOptions);
    const nextKeywords = autoPickKeywords(nextChunks, 'underline', '#F59E0B', true);
    setWords(norm.words);
    setRawInput(JSON.stringify(raw, null, 2));
    setApproximateTimings(false);
    setInputError(null);
    setKeywords(nextKeywords);
    setSelfTestReport(null);
    setIsPlaying(false);
    seekTo(0);
  };

  const handleApplyRawInput = (text: string) => {
    try {
      const res = parseTranscriptInput(text);
      if (res.transcript.words.length === 0) {
        setInputError('No valid timed words were found in that input.');
        return;
      }
      const nextChunks = chunk(res.transcript.words, chunkOptions);
      const nextKeywords = autoPickKeywords(nextChunks, 'underline', '#F59E0B', true);
      setWords(res.transcript.words);
      setApproximateTimings(res.approximateTimings);
      setKeywords(nextKeywords);
      setInputError(null);
      setSelfTestReport(null);
      setIsPlaying(false);
      seekTo(0);
    } catch (err) {
      setInputError(err instanceof Error ? err.message : 'Unable to parse transcript.');
    }
  };

  const handleSelectPreset = (preset: CaptionTemplate) => {
    const cloned = cloneTemplate(preset);
    setTemplate(cloned);
    setChunkOptions((prev) => ({ ...prev, maxWords: cloned.maxWords }));
    setSelfTestReport(null);
  };

  const handleMaxWordsChange = (maxWords: number) => {
    setChunkOptions((prev) => ({ ...prev, maxWords }));
    setTemplate((prev) => ({ ...prev, maxWords }));
    setSelfTestReport(null);
  };

  const handleSetWordKeyword = (wordId: string, config: KeywordConfig | null) => {
    setKeywords((prev) => {
      const next = { ...prev };
      if (!config) {
        delete next[wordId];
      } else {
        next[wordId] = config;
      }
      return next;
    });
  };

  const handleAutoPickKeywords = () => {
    const hasScribbleRule = template.decorations.some((d) => d.target === 'keywords');
    const hasWordStyleRule = Boolean(
      template.keywordStyle?.enabled && template.keywordStyle.applyTo !== 'firstWord'
    );
    const rule = template.decorations.find((d) => d.target === 'keywords');
    const picked = autoPickKeywords(
      chunks,
      rule?.type ?? 'underline',
      rule?.color ?? '#F59E0B',
      hasScribbleRule || !hasWordStyleRule,
      {
        wordStyleEnabled: hasWordStyleRule || !hasScribbleRule,
        scribbleEnabled: hasScribbleRule || !hasWordStyleRule,
      }
    );
    setKeywords(picked);
  };

  const handleUpdateWordText = (wordId: string, newText: string) => {
    setWords((prev) =>
      prev.map((w) =>
        w.id === wordId
          ? {
              ...w,
              text: newText,
              bare: toBareWord(newText),
              rtl: containsArabicScript(newText),
            }
          : w
      )
    );
    setSelfTestReport(null);
  };

  const handleUploadMedia = (file: File) => {
    if (mediaInfo?.url) URL.revokeObjectURL(mediaInfo.url);
    const url = URL.createObjectURL(file);
    const kind: 'audio' | 'video' = file.type.startsWith('video/') ? 'video' : 'audio';
    setIsPlaying(false);
    setMediaInfo({ name: file.name, kind, url, duration: 0 });
    seekTo(0);
  };

  const handleClearMedia = () => {
    setIsPlaying(false);
    setMediaInfo(null);
  };

  const handleRunSelfTest = async () => {
    await ensureCaptionFontsLoaded();
    const canvas = document.createElement('canvas');
    canvas.width = aspectRatio.width;
    canvas.height = aspectRatio.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const report = runLayoutSelfTest(
      ctx,
      aspectRatio.width,
      aspectRatio.height,
      words,
      chunk,
      {
        maxChars: chunkOptions.maxChars,
        maxGapSec: chunkOptions.maxGapSec,
        breakOnPunctuation: chunkOptions.breakOnPunctuation,
        removePunctuation: chunkOptions.removePunctuation,
        fillGaps: chunkOptions.fillGaps,
      },
      effectiveTemplate,
      effectiveKeywords
    );
    setSelfTestReport(report);
  };

  const handleResetAll = () => {
    localStorage.removeItem(STORAGE_KEY);
    const fresh = buildDefaultState();
    setWords(fresh.words);
    setRawInput(fresh.rawInput);
    setApproximateTimings(false);
    setInputError(null);
    setChunkOptions(fresh.chunkOptions);
    setAspectRatio(ASPECT_RATIOS[0]);
    setTemplate(fresh.template);
    setKeywords(fresh.keywords);
    setWordStylingEnabled(fresh.wordStylingEnabled);
    setScribbleAnimationsEnabled(fresh.scribbleAnimationsEnabled);
    setSelfTestReport(null);
    setMediaInfo(null);
    setIsPlaying(false);
    seekTo(0);
  };

  const previewBoxStyle = useMemo<React.CSSProperties>(() => {
    if (stageSize.w > 0 && stageSize.h > 0) {
      const scale = Math.min(
        stageSize.w / aspectRatio.width,
        stageSize.h / aspectRatio.height
      );
      return {
        width: `${Math.max(1, Math.floor(aspectRatio.width * scale))}px`,
        height: `${Math.max(1, Math.floor(aspectRatio.height * scale))}px`,
      };
    }
    return {
      aspectRatio: `${aspectRatio.width} / ${aspectRatio.height}`,
      width: aspectRatio.width >= aspectRatio.height ? '100%' : 'auto',
      height: aspectRatio.height > aspectRatio.width ? '100%' : 'auto',
      maxWidth: '100%',
      maxHeight: '100%',
    };
  }, [stageSize.w, stageSize.h, aspectRatio.width, aspectRatio.height]);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0A0B0E] text-[#E6E9EF] overflow-x-hidden lg:overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 shrink-0 px-5 border-b border-white/10 bg-[#12151B] flex items-center justify-between gap-8">
        <span className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          Caption Animator
        </span>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 font-mono-tabular whitespace-nowrap">
          <span>{template.name}</span>
          <span aria-hidden="true">·</span>
          <span>
            {aspectRatio.width}×{aspectRatio.height}
          </span>
          <span aria-hidden="true">·</span>
          <span>{words.length} words</span>
          <span aria-hidden="true">·</span>
          <span>{totalDuration.toFixed(2)}s</span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleResetAll}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset all
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setExportOpen(true);
            }}
            className="px-4 py-1.5 text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 rounded transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
        </div>
      </header>

      {/* Main 3-Column Studio Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <LeftPanel
          rawInput={rawInput}
          onRawInputChange={setRawInput}
          onApplyRawInput={handleApplyRawInput}
          inputError={inputError}
          approximateTimings={approximateTimings}
          onLoadEnglishDemo={() => loadDemo(ENGLISH_DEMO_RAW)}
          onLoadArabicDemo={() => loadDemo(ARABIC_MIXED_DEMO_RAW)}
          aspectRatio={aspectRatio}
          onAspectRatioChange={(ar) => {
            setAspectRatio(ar);
            setSelfTestReport(null);
          }}
          chunkOptions={chunkOptions}
          onChunkOptionsChange={(next) => {
            setChunkOptions(next);
            setTemplate((prev) => ({ ...prev, maxWords: next.maxWords }));
            setSelfTestReport(null);
          }}
          chunks={chunks}
          words={words}
          template={template}
          keywords={keywords}
          wordStylingEnabled={wordStylingEnabled}
          onWordStylingEnabledChange={(enabled) => {
            setWordStylingEnabled(enabled);
            setSelfTestReport(null);
          }}
          scribbleAnimationsEnabled={scribbleAnimationsEnabled}
          onScribbleAnimationsEnabledChange={(enabled) => {
            setScribbleAnimationsEnabled(enabled);
            setSelfTestReport(null);
          }}
          onAutoPickKeywords={handleAutoPickKeywords}
          onClearKeywords={() => setKeywords({})}
          onSetWordKeyword={handleSetWordKeyword}
          onUpdateWordText={handleUpdateWordText}
          activeWordId={activeWordId}
          onSeek={(t) => {
            setIsPlaying(false);
            seekTo(t);
          }}
          mediaInfo={mediaInfo ? { name: mediaInfo.name, kind: mediaInfo.kind } : null}
          onUploadMedia={handleUploadMedia}
          onClearMedia={handleClearMedia}
          showVideoBehind={showVideoBehind}
          onShowVideoBehindChange={setShowVideoBehind}
        />

        {/* Center Preview + Transport + Layout Tools */}
        <main className="flex-1 min-w-0 flex flex-col bg-[#090B0F] overflow-hidden">
          {/* Preview Stage */}
          <div className="flex-1 min-h-[340px] p-4 sm:p-6 flex items-center justify-center overflow-hidden">
            <div
              ref={stageRef}
              className="w-full h-full min-h-0 min-w-0 flex items-center justify-center"
            >
              <div
                style={previewBoxStyle}
                className="relative shrink-0 checkerboard-dark rounded border border-white/15 shadow-2xl overflow-hidden flex items-center justify-center"
              >
              {mediaInfo?.kind === 'video' && (
                <video
                  ref={videoRef}
                  src={mediaInfo.url}
                  playsInline
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur)) {
                      setMediaInfo((prev) => (prev ? { ...prev, duration: dur } : prev));
                    }
                  }}
                  onEnded={() => {
                    if (!loop) setIsPlaying(false);
                  }}
                  className={`absolute inset-0 w-full h-full object-cover ${
                    showVideoBehind ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                />
              )}

              {mediaInfo?.kind === 'audio' && (
                <audio
                  ref={audioRef}
                  src={mediaInfo.url}
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur)) {
                      setMediaInfo((prev) => (prev ? { ...prev, duration: dur } : prev));
                    }
                  }}
                  onEnded={() => {
                    if (!loop) setIsPlaying(false);
                  }}
                  className="hidden"
                />
              )}

              <canvas
                ref={canvasRef}
                width={aspectRatio.width}
                height={aspectRatio.height}
                className="relative z-10 w-full h-full object-contain block pointer-events-none"
              />
              </div>
            </div>
          </div>

          {/* Transport Controls */}
          <div className="px-5 py-3 border-t border-white/10 bg-[#0E1117] space-y-2.5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={togglePlay}
                className="w-9 h-9 rounded bg-amber-400 text-slate-950 hover:bg-amber-300 transition-colors flex items-center justify-center shrink-0"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                title="Space: Play / Pause"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    seekTo(timeRef.current - 1 / previewFps);
                  }}
                  className="p-1.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                  title="Step back 1 frame (Left Arrow)"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    seekTo(timeRef.current + 1 / previewFps);
                  }}
                  className="p-1.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                  title="Step forward 1 frame (Right Arrow)"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <input
                type="range"
                min={0}
                max={totalDuration}
                step={0.01}
                value={Math.min(currentTime, totalDuration)}
                onChange={(e) => {
                  setIsPlaying(false);
                  seekTo(Number(e.target.value));
                }}
                className="flex-1 min-w-[120px]"
                aria-label="Timeline scrubber"
              />

              <div className="font-mono-tabular text-xs text-slate-300 whitespace-nowrap shrink-0">
                {formatTimecode(currentTime)}{' '}
                <span className="text-slate-500">/ {formatTimecode(totalDuration)}</span>
              </div>

              <button
                type="button"
                onClick={() => setLoop((v) => !v)}
                className={`p-1.5 rounded border transition-colors shrink-0 ${
                  loop
                    ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                    : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                }`}
                title="Toggle loop"
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>

              <select
                value={playbackSpeed}
                onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                className="bg-[#090B0F] border border-white/10 rounded px-2 py-1 text-xs font-mono-tabular text-slate-200 shrink-0"
                title="Playback speed"
              >
                <option value={0.5}>0.5x</option>
                <option value={1}>1.0x</option>
                <option value={1.5}>1.5x</option>
                <option value={2}>2.0x</option>
              </select>

              <select
                value={previewFps}
                onChange={(e) => setPreviewFps(Number(e.target.value))}
                className="bg-[#090B0F] border border-white/10 rounded px-2 py-1 text-xs font-mono-tabular text-slate-200 shrink-0"
                title="Frame-step FPS"
              >
                <option value={24}>24 fps</option>
                <option value={25}>25 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>

            {/* Developer Layout Verification Bar */}
            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showLayoutBoxes}
                    onChange={(e) => setShowLayoutBoxes(e.target.checked)}
                    className="accent-amber-400"
                  />
                  <span>Show layout boxes</span>
                </label>

                <button
                  type="button"
                  onClick={handleRunSelfTest}
                  className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Run layout self-test
                </button>
              </div>

              <div className="text-[11px] text-slate-500 whitespace-nowrap">
                Space: Play/Pause · ←/→: 1 frame · Shift+←/→: 1s
              </div>
            </div>

            {selfTestReport && (
              <div
                className={`p-2.5 rounded border text-xs font-mono-tabular ${
                  selfTestReport.failureCount === 0
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>
                    Layout self-test ({template.name}, maxWords 1–6):{' '}
                    {selfTestReport.failureCount} failures across {selfTestReport.totalChecks}{' '}
                    word-start checks
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelfTestReport(null)}
                    className="text-slate-400 hover:text-white ml-2"
                  >
                    Dismiss
                  </button>
                </div>
                {selfTestReport.firstFailures.length > 0 && (
                  <ul className="mt-1.5 space-y-1 text-[11px]">
                    {selfTestReport.firstFailures.map((f, idx) => (
                      <li key={idx}>
                        [maxWords={f.maxWords}, t={f.t.toFixed(2)}s, &ldquo;{f.wordText}&rdquo;]{' '}
                        {f.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </main>

        <RightPanel
          template={template}
          fontsReady={fontsReady}
          maxWords={chunkOptions.maxWords}
          chunks={chunks}
          currentChunk={currentState?.chunk ?? null}
          currentTime={currentTime}
          positionScope={positionScope}
          onPositionScopeChange={setPositionScope}
          onSeek={(t) => {
            setIsPlaying(false);
            seekTo(t);
          }}
          onSelectPreset={handleSelectPreset}
          onUpdateTemplate={(next) => {
            setTemplate(next);
            setSelfTestReport(null);
          }}
          onMaxWordsChange={handleMaxWordsChange}
          onResetPreset={() => {
            const fresh = getPresetById(template.id);
            setTemplate(fresh);
            setChunkOptions((prev) => ({ ...prev, maxWords: fresh.maxWords }));
            setSelfTestReport(null);
          }}
        />
      </div>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        aspectRatio={aspectRatio}
        chunks={chunks}
        duration={totalDuration}
        currentChunk={currentState?.chunk ?? null}
        template={effectiveTemplate}
        keywords={effectiveKeywords}
        videoEl={videoRef.current}
        hasVideo={mediaInfo?.kind === 'video'}
        mediaName={mediaInfo?.name ?? null}
        mediaKind={mediaInfo?.kind ?? null}
      />
    </div>
  );
}
