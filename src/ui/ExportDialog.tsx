import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Film,
  FileArchive,
  Laptop,
  Terminal,
  Video,
  X,
} from 'lucide-react';
import { Chunk, KeywordsMap } from '../engine/core';
import { AspectRatioOption } from '../engine/demos';
import { ImageOverlay } from '../engine/draw';
import { CaptionTemplate } from '../engine/templates';
import {
  checkWebMAlphaSupport,
  estimateExportStats,
  exportBurnIntoVideo,
  exportPngZip,
  exportWebMAlpha,
  ExportProgress,
  ExportRange,
  getBurnInSupportedMimeType,
  WebMAlphaSupport,
} from '../export/exporter';
import {
  buildLocalOsCommand,
  detectDefaultOs,
  LocalOutputCodec,
  TargetOs,
} from '../export/localCommands';
import { ensureCaptionFontsLoaded } from './fonts';

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  aspectRatio: AspectRatioOption;
  chunks: Chunk[];
  /** Whole clip, or the trimmed In/Out section. */
  fullRange: ExportRange;
  trimmed: boolean;
  currentChunk: Chunk | null;
  template: CaptionTemplate;
  keywords: KeywordsMap;
  /** Logo/image drawn on every exported frame. */
  overlay: ImageOverlay | null;
  videoEl: HTMLVideoElement | null;
  hasVideo: boolean;
  mediaName: string | null;
  mediaKind: 'audio' | 'video' | null;
}

type ExportCategory = 'web' | 'local';
type WebExportFormat = 'webm-alpha' | 'burn-video';

const OS_OPTIONS: { id: TargetOs; label: string }[] = [
  { id: 'mac', label: 'macOS' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
];

export const ExportDialog: React.FC<ExportDialogProps> = ({
  open,
  onClose,
  aspectRatio,
  chunks,
  fullRange,
  trimmed,
  currentChunk,
  template,
  keywords,
  overlay,
  videoEl,
  hasVideo,
  mediaName,
  mediaKind,
}) => {
  const [category, setCategory] = useState<ExportCategory>('web');
  const [webFormat, setWebFormat] = useState<WebExportFormat>('webm-alpha');
  const [fps, setFps] = useState<24 | 25 | 30 | 60>(30);
  const [rangeMode, setRangeMode] = useState<'full' | 'chunk'>('full');

  // Local editor command builder state
  const [selectedOses, setSelectedOses] = useState<TargetOs[]>(() => [detectDefaultOs()]);
  const [localCodec, setLocalCodec] = useState<LocalOutputCodec>('prores');
  const [showPrereq, setShowPrereq] = useState(true);

  const [webmSupport, setWebmSupport] = useState<WebMAlphaSupport | null>(null);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [lastBurnedWebmFile, setLastBurnedWebmFile] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    checkWebMAlphaSupport(aspectRatio.width, aspectRatio.height, fps).then((res) => {
      if (!cancelled) setWebmSupport(res);
    });
    return () => {
      cancelled = true;
    };
  }, [open, aspectRatio.width, aspectRatio.height, fps]);

  useEffect(() => {
    if (!hasVideo && webFormat === 'burn-video') {
      setWebFormat('webm-alpha');
    }
  }, [hasVideo, webFormat]);

  // Default to an MP4 with captions burned in whenever there is a video to burn into.
  const canBurn = hasVideo && (typeof VideoEncoder !== 'undefined' || typeof MediaRecorder !== 'undefined');
  useEffect(() => {
    if (open && canBurn) {
      setCategory('web');
      setWebFormat('burn-video');
    }
  }, [open, canBurn]);

  const activeChunk = currentChunk ?? chunks[0] ?? null;
  const effectiveRange =
    rangeMode === 'chunk' && activeChunk
      ? {
          startSec: activeChunk.start,
          endSec: activeChunk.end + Math.max(0.05, template.holdSec),
        }
      : {
          startSec: fullRange.startSec,
          endSec: Math.max(fullRange.startSec + 0.2, fullRange.endSec),
        };

  const rangeDuration = Math.max(0.05, effectiveRange.endSec - effectiveRange.startSec);
  const ratioSlug = aspectRatio.id.replace(':', 'x');
  const zipFilename = `captions_${ratioSlug}_${fps}fps.zip`;
  const webmFilename = `captions_alpha_${ratioSlug}_${fps}fps.webm`;
  const burnMime = getBurnInSupportedMimeType(true) ?? getBurnInSupportedMimeType(false);
  // WebCodecs present → frame-accurate H.264 MP4 encoder is used (see exportBurnIntoVideo)
  const burnExt: 'mp4' | 'webm' =
    typeof VideoEncoder !== 'undefined' || burnMime?.includes('mp4') ? 'mp4' : 'webm';

  const effectiveFormat: 'png-zip' | 'webm-alpha' | 'burn-video' =
    category === 'local' ? 'png-zip' : webFormat;

  const osCommandBlocks = useMemo(
    () =>
      selectedOses.map((os) =>
        buildLocalOsCommand({
          os,
          codec: localCodec,
          width: aspectRatio.width,
          height: aspectRatio.height,
          fps,
          ratioSlug,
          zipFilename,
          mediaName,
          mediaKind,
          mediaStartSec: effectiveRange.startSec,
          durationSec: rangeDuration,
        })
      ),
    [
      selectedOses,
      localCodec,
      aspectRatio.width,
      aspectRatio.height,
      fps,
      ratioSlug,
      zipFilename,
      mediaName,
      mediaKind,
      effectiveRange.startSec,
      rangeDuration,
    ]
  );

  if (!open) return null;

  const stats = estimateExportStats({
    format: effectiveFormat,
    width: aspectRatio.width,
    height: aspectRatio.height,
    fps,
    durationSec: rangeDuration,
  });

  const burnSupported = hasVideo && (Boolean(burnMime) || typeof VideoEncoder !== 'undefined');

  const toggleOs = (os: TargetOs) => {
    setSelectedOses((prev) => {
      if (prev.includes(os)) {
        if (prev.length === 1) return prev; // keep at least 1 OS checked
        return prev.filter((item) => item !== os);
      }
      const order: TargetOs[] = ['mac', 'windows', 'linux'];
      return order.filter((item) => item === os || prev.includes(item));
    });
  };

  const handleCopyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleStartExport = async () => {
    if (chunks.length === 0) {
      setErrorMsg('Load a transcript with at least one word before exporting.');
      return;
    }

    setErrorMsg(null);
    setDoneMessage(null);
    setLastBurnedWebmFile(null);
    setExporting(true);
    setProgress({ currentFrame: 0, totalFrames: stats.totalFrames, phase: 'rendering' });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await ensureCaptionFontsLoaded();

      if (effectiveFormat === 'png-zip') {
        const zipBlob = await exportPngZip({
          width: aspectRatio.width,
          height: aspectRatio.height,
          fps,
          range: effectiveRange,
          chunks,
          template,
          keywords,
          overlay,
          signal: controller.signal,
          onProgress: setProgress,
        });
        triggerDownload(zipBlob, zipFilename);
        setDoneMessage(
          `Downloaded ${zipFilename} (${stats.totalFrames} frames). Run the all-in-one command above to render your final video.`
        );
      } else if (effectiveFormat === 'webm-alpha') {
        const webmBlob = await exportWebMAlpha({
          width: aspectRatio.width,
          height: aspectRatio.height,
          fps,
          range: effectiveRange,
          chunks,
          template,
          keywords,
          overlay,
          signal: controller.signal,
          onProgress: setProgress,
        });
        triggerDownload(webmBlob, webmFilename);
        setDoneMessage(`Downloaded ${webmFilename} with transparent alpha channel.`);
      } else {
        if (!videoEl) throw new Error('No video element loaded.');
        const { blob, mimeType } = await exportBurnIntoVideo({
          videoEl,
          width: aspectRatio.width,
          height: aspectRatio.height,
          fps,
          range: effectiveRange,
          chunks,
          template,
          keywords,
          overlay,
          signal: controller.signal,
          onProgress: setProgress,
        });
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const outFile = `captions_burned_${ratioSlug}.${ext}`;
        triggerDownload(blob, outFile);
        if (ext === 'mp4') {
          setDoneMessage(
            `Exported ${outFile} (H.264 MP4, ready for DaVinci Resolve, Premiere & CapCut).`
          );
        } else {
          setLastBurnedWebmFile(outFile);
          setDoneMessage(
            `Exported ${outFile}. This browser only records .webm, which DaVinci Resolve does not import natively — convert it below or use Local Editors (.zip + FFmpeg).`
          );
        }
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setErrorMsg('Export cancelled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    if (exporting && abortRef.current) {
      abortRef.current.abort();
    } else {
      onClose();
    }
  };

  const pct =
    progress && progress.totalFrames > 0
      ? Math.round((progress.currentFrame / progress.totalFrames) * 100)
      : 0;

  const onlyMacSelected =
    selectedOses.length === 1 && selectedOses[0] === 'mac';
  const compactLabel = onlyMacSelected
    ? 'H.265 Alpha (.mov · small size)'
    : selectedOses.includes('mac')
    ? 'Compact Alpha (H.265 .mov on Mac / VP9 .webm on Win & Linux)'
    : 'Compact VP9 Alpha (.webm · small size)';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-lg bg-[#121620] border border-white/15 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between shrink-0 bg-[#161B26]">
          <div>
            <h2 className="text-sm font-semibold text-white">Export Captions</h2>
            <p className="text-xs text-slate-400 font-mono-tabular mt-0.5">
              {aspectRatio.width} × {aspectRatio.height} · {rangeDuration.toFixed(2)}s ·{' '}
              {stats.totalFrames} frames · {fps} fps
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="p-1.5 text-slate-400 hover:text-white rounded transition-colors"
            aria-label="Close export dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {/* 2 Primary Export Modes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={exporting}
              onClick={() => setCategory('web')}
              className={`p-3 rounded-lg border text-left transition-colors flex items-start gap-3 ${
                category === 'web'
                  ? 'border-amber-400 bg-amber-400/10'
                  : 'border-white/10 bg-[#161B26] hover:border-white/25'
              }`}
            >
              <Film className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  1. Direct in Browser (Web)
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Instant WebM Alpha subtitles or burn captions directly onto your video.
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => setCategory('local')}
              className={`p-3 rounded-lg border text-left transition-colors flex items-start gap-3 ${
                category === 'local'
                  ? 'border-amber-400 bg-amber-400/10'
                  : 'border-white/10 bg-[#161B26] hover:border-white/25'
              }`}
            >
              <Laptop className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  2. Local Editors (Premiere, DaVinci, CapCut)
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Download lossless PNG zip + 1 copy-paste command for Mac, Windows &amp; Linux.
                </div>
              </div>
            </button>
          </div>

          {/* Shared FPS & Range */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Frame Rate</span>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#090B0F] rounded border border-white/10">
                {([24, 25, 30, 60] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    disabled={exporting}
                    onClick={() => setFps(val)}
                    className={`py-1 text-xs font-mono-tabular rounded transition-colors ${
                      fps === val
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Export Range</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#090B0F] rounded border border-white/10">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setRangeMode('full')}
                  className={`py-1 text-xs rounded transition-colors ${
                    rangeMode === 'full'
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {trimmed ? 'Trimmed' : 'Full'}
                </button>
                <button
                  type="button"
                  disabled={exporting || !activeChunk}
                  onClick={() => setRangeMode('chunk')}
                  className={`py-1 text-xs rounded transition-colors ${
                    rangeMode === 'chunk'
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white disabled:opacity-40'
                  }`}
                >
                  Current Chunk
                </button>
              </div>
            </div>
          </div>

          {/* MODE 1: IN-BROWSER WEB EXPORTS */}
          {category === 'web' && (
            <div className="space-y-2.5 pt-1">
              <span className="text-xs font-medium text-slate-300">
                Choose Web Export Type
              </span>
              <div className="space-y-2">
                <div
                  role="button"
                  tabIndex={exporting ? -1 : 0}
                  aria-disabled={exporting}
                  onClick={() => {
                    if (!exporting) setWebFormat('webm-alpha');
                  }}
                  onKeyDown={(e) => {
                    if (!exporting && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setWebFormat('webm-alpha');
                    }
                  }}
                  className={`w-full p-3 rounded border text-left transition-colors flex items-start gap-3 cursor-pointer ${
                    webFormat === 'webm-alpha'
                      ? 'border-amber-400 bg-amber-400/10'
                      : 'border-white/10 bg-[#0D1017] hover:border-white/25'
                  }`}
                >
                  <Film className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white">
                      a. Transparent Alpha Subtitles (.webm)
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {webmSupport === null
                        ? 'Checking browser VP9 transparent video support...'
                        : webmSupport.supported
                        ? `Ready (${webmSupport.codec}). Transparent overlay video for CapCut, OBS & Web.`
                        : webmSupport.reason}
                    </div>
                    {webmSupport && !webmSupport.supported && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCategory('local');
                        }}
                        className="mt-1.5 text-[11px] font-medium text-amber-300 hover:text-amber-200 underline"
                      >
                        Switch to Local Editors (.zip + FFmpeg)
                      </button>
                    )}
                  </div>
                </div>

                <div
                  role="button"
                  tabIndex={exporting || !burnSupported ? -1 : 0}
                  aria-disabled={exporting || !burnSupported}
                  onClick={() => {
                    if (!exporting && burnSupported) setWebFormat('burn-video');
                  }}
                  onKeyDown={(e) => {
                    if (!exporting && burnSupported && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setWebFormat('burn-video');
                    }
                  }}
                  className={`w-full p-3 rounded border text-left transition-colors flex items-start gap-3 ${
                    !burnSupported
                      ? 'border-white/5 bg-[#0D1017] opacity-55 cursor-not-allowed'
                      : webFormat === 'burn-video'
                      ? 'border-amber-400 bg-amber-400/10 cursor-pointer'
                      : 'border-white/10 bg-[#0D1017] hover:border-white/25 cursor-pointer'
                  }`}
                >
                  <Video className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white">
                      b. Burn into Video (.{burnExt} — Captions + Video + Audio)
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                      {!hasVideo
                        ? 'Attach a video file in the left panel ("Aspect Ratio & Media") to enable Burn into Video.'
                        : burnExt === 'mp4'
                        ? `Re-encodes "${mediaName ?? 'your video'}" + captions frame by frame into a high-bitrate H.264 .mp4 with original audio (DaVinci Resolve, Premiere & CapCut ready). File size may differ from the original clip; for lossless original-video burn-in, use Local Editors.`
                        : `This browser only records .webm, which DaVinci Resolve cannot import natively. Use Local Editors (.zip + FFmpeg) for full-quality .mp4 or ProRes .mov.`}
                    </div>
                    {hasVideo && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLocalCodec('burn-attached');
                          setCategory('local');
                        }}
                        className="mt-1.5 text-[11px] font-medium text-amber-300 hover:text-amber-200 underline"
                      >
                        Use Local Editors (FFmpeg burn onto original {mediaName ?? 'video'})
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MODE 2: LOCAL EDITORS (PREMIERE / DAVINCI / CAPCUT) */}
          {category === 'local' && (
            <div className="space-y-3.5 pt-1">
              {/* Summary card for PNG zip */}
              <div className="p-3 rounded border border-white/10 bg-[#0D1017] flex items-start gap-3">
                <FileArchive className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1 text-[11px] text-slate-300 leading-relaxed">
                  <div className="text-xs font-semibold text-white">
                    Step 1 — Download Lossless Frames ({zipFilename})
                  </div>
                  <p className="text-slate-400 mt-0.5">
                    Your browser renders every frame as a transparent PNG into a lightweight zip
                    file (no server limits, full quality). Next, pick your computer &amp; format
                    below and run the single command to turn that zip into an editor-ready video.
                  </p>
                </div>
              </div>

              {/* System & Format Checkboxes */}
              <div className="p-3.5 rounded border border-white/10 bg-[#0D1017] space-y-3 text-xs">
                {/* OS Checkbox List */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-200">
                      Your Computer (check system)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPrereq((v) => !v)}
                      className="text-[11px] text-amber-300 hover:text-amber-200 transition-colors"
                    >
                      {showPrereq ? 'Hide FFmpeg install' : 'Show FFmpeg install'}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {OS_OPTIONS.map((opt) => {
                      const checked = selectedOses.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          className={`px-2.5 py-2 rounded border cursor-pointer flex items-center gap-2 transition-colors select-none ${
                            checked
                              ? 'border-amber-400/70 bg-amber-400/10 text-white font-medium'
                              : 'border-white/10 bg-[#090B0F] text-slate-400 hover:border-white/25 hover:text-slate-200'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleOs(opt.id)}
                            className="accent-amber-400"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Output Codec Checkboxes */}
                <div className="space-y-1.5 pt-2 border-t border-white/[0.08]">
                  <span className="font-medium text-slate-200">
                    Transparent / Final Format
                  </span>
                  <div className="space-y-1.5">
                    <label
                      className={`p-2 rounded border cursor-pointer flex items-start gap-2.5 transition-colors ${
                        localCodec === 'prores'
                          ? 'border-amber-400/70 bg-amber-400/10 text-white'
                          : 'border-white/10 bg-[#090B0F] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={localCodec === 'prores'}
                        onChange={() => setLocalCodec('prores')}
                        className="accent-amber-400 mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="font-medium">
                          ProRes 4444 Alpha (.mov) — Recommended
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Best transparent video for Premiere Pro, DaVinci Resolve, Final Cut &amp;
                          CapCut on Mac, Windows &amp; Linux.
                        </div>
                      </div>
                    </label>

                    <label
                      className={`p-2 rounded border cursor-pointer flex items-start gap-2.5 transition-colors ${
                        localCodec === 'compact-alpha'
                          ? 'border-amber-400/70 bg-amber-400/10 text-white'
                          : 'border-white/10 bg-[#090B0F] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={localCodec === 'compact-alpha'}
                        onChange={() => setLocalCodec('compact-alpha')}
                        className="accent-amber-400 mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="font-medium">{compactLabel}</div>
                        <div className="text-[11px] text-slate-400">
                          Much smaller transparent file size. Uses H.265 Alpha on macOS; VP9 Alpha
                          (.webm) on Windows &amp; Linux.
                        </div>
                      </div>
                    </label>

                    <label
                      className={`p-2 rounded border cursor-pointer flex items-start gap-2.5 transition-colors ${
                        localCodec === 'burn-attached'
                          ? 'border-amber-400/70 bg-amber-400/10 text-white'
                          : 'border-white/10 bg-[#090B0F] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={localCodec === 'burn-attached'}
                        onChange={() => setLocalCodec('burn-attached')}
                        className="accent-amber-400 mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="font-medium">
                          {mediaKind === 'audio'
                            ? `Render MP4 with ${mediaName ?? 'attached audio'}`
                            : `Burn onto ${mediaName ?? 'your video'} (.mp4)`}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {mediaName
                            ? `Pre-filled for "${mediaName}" — outputs ready-to-post H.264 MP4 with audio.`
                            : 'Attach video/audio on the left to auto-fill filename (uses your_video.mp4 placeholder).'}
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              </div>

              {/* Generated OS-specific Install + All-in-One Commands */}
              <div className="space-y-3">
                {osCommandBlocks.map((block) => (
                  <div
                    key={block.os}
                    className="rounded-lg border border-white/10 bg-[#0D1017] overflow-hidden space-y-2.5 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <Terminal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>
                          {block.osLabel} · {block.shellLabel}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-slate-400 truncate">
                        → {block.outputFilename}
                      </span>
                    </div>

                    {/* Prerequisite FFmpeg install */}
                    {showPrereq && (
                      <div className="rounded border border-white/10 bg-[#090B0F] overflow-hidden">
                        <div className="px-2.5 py-1.5 bg-white/[0.03] border-b border-white/[0.07] flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-300 font-medium">
                            First time only: {block.prereqLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyCommand(`prereq-${block.os}`, block.prereqCommand)
                            }
                            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[10px] font-medium text-slate-200 flex items-center gap-1 shrink-0 transition-colors"
                          >
                            {copiedId === `prereq-${block.os}` ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-300">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                        <div className="p-2.5 space-y-1">
                          <code className="block font-mono-tabular text-[11px] text-sky-300 break-all select-all">
                            {block.prereqCommand}
                          </code>
                          <p className="text-[10px] text-slate-400">{block.prereqHint}</p>
                        </div>
                      </div>
                    )}

                    {/* Single All-in-One Command */}
                    <div className="rounded border border-amber-400/25 bg-[#090B0F] overflow-hidden">
                      <div className="px-2.5 py-1.5 bg-amber-400/[0.07] border-b border-amber-400/15 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-amber-200 font-medium">
                          {block.renderTitle}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyCommand(`run-${block.os}`, block.allInOneCommand)
                          }
                          className="px-2 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 text-[10px] font-semibold text-amber-200 flex items-center gap-1 shrink-0 transition-colors"
                        >
                          {copiedId === `run-${block.os}` ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span className="text-emerald-300">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy Command</span>
                            </>
                          )}
                        </button>
                      </div>
                      <div className="p-2.5 space-y-1.5">
                        <code className="block font-mono-tabular text-[11px] text-amber-200 break-all select-all leading-normal">
                          {block.allInOneCommand}
                        </code>
                        <p className="text-[10px] text-slate-400 leading-relaxed">
                          Extracts <span className="text-slate-300">{zipFilename}</span>,
                          renders frame-by-frame at {fps} fps into{' '}
                          <span className="text-slate-300">{block.outputFilename}</span>, and
                          deletes the temporary frames automatically. {block.compatibilityNote}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Simple NLE import instructions (including zero-terminal option) */}
              <div className="p-3 rounded border border-white/10 bg-[#090B0F] text-[11px] text-slate-300 space-y-1.5 leading-relaxed">
                <div className="font-semibold text-slate-100">
                  How to open in Premiere Pro, DaVinci Resolve &amp; CapCut
                </div>
                <p className="text-slate-400">
                  <strong className="text-slate-200">With the command above:</strong> Drag the
                  created transparent <code className="text-amber-200">.mov</code> or{' '}
                  <code className="text-amber-200">.webm</code> onto Track 2 above your video.
                </p>
                <p className="text-slate-400">
                  <strong className="text-slate-200">Without terminal:</strong> Unzip{' '}
                  <code className="text-slate-200">{zipFilename}</code>, import{' '}
                  <code className="text-slate-200">frame_00000.png</code> as an{' '}
                  <strong className="text-slate-200">Image Sequence ({fps} fps)</strong> in
                  Premiere Pro or DaVinci Resolve and drop it above your video clip.
                </p>
              </div>
            </div>
          )}

          {/* Estimates */}
          <div className="flex items-center justify-between text-xs bg-[#090B0F] border border-white/10 rounded px-3 py-2 font-mono-tabular text-slate-300">
            <span>Est. download size: {stats.estimatedMb}</span>
            <span>Est. render time: {stats.estimatedSec}</span>
          </div>

          {/* Progress / Error / Done */}
          {exporting && progress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-300">
                <span>
                  {progress.phase === 'finalizing'
                    ? 'Finalizing file...'
                    : `Rendering frame ${progress.currentFrame} / ${progress.totalFrames}`}
                </span>
                <span>{pct}%</span>
              </div>
              <div className="w-full h-2 bg-[#090B0F] rounded overflow-hidden border border-white/10">
                <div
                  className="h-full bg-amber-400 transition-all duration-75"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded px-3 py-2">
              {errorMsg}
            </div>
          )}

          {doneMessage && (
            <div className="space-y-2">
              <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded px-3 py-2">
                {doneMessage}
              </div>
              {lastBurnedWebmFile && (
                <div className="rounded border border-amber-400/25 bg-[#090B0F] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-amber-200 font-medium">
                      Convert {lastBurnedWebmFile} to DaVinci-ready .mp4
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyCommand(
                          'convert-webm-mp4',
                          `ffmpeg -y -i "${lastBurnedWebmFile}" -c:v libx264 -pix_fmt yuv420p -crf 18 -c:a aac -b:a 192k "captions_burned_${ratioSlug}.mp4"`
                        )
                      }
                      className="px-2 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 text-[10px] font-semibold text-amber-200 flex items-center gap-1 shrink-0 transition-colors"
                    >
                      {copiedId === 'convert-webm-mp4' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span className="text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <code className="block font-mono-tabular text-[11px] text-amber-200 break-all select-all">
                    {`ffmpeg -y -i "${lastBurnedWebmFile}" -c:v libx264 -pix_fmt yuv420p -crf 18 -c:a aac -b:a 192k "captions_burned_${ratioSlug}.mp4"`}
                  </code>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#0D1017] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCancel}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded transition-colors whitespace-nowrap shrink-0"
          >
            {exporting ? 'Cancel Export' : 'Close'}
          </button>
          <button
            type="button"
            disabled={
              exporting ||
              (effectiveFormat === 'webm-alpha' &&
                webmSupport !== null &&
                !webmSupport.supported) ||
              (effectiveFormat === 'burn-video' && !burnSupported)
            }
            onClick={handleStartExport}
            className="px-4 py-2 text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting
              ? 'Exporting...'
              : category === 'local'
              ? 'Download PNG Frames (.zip)'
              : webFormat === 'webm-alpha'
              ? 'Export Alpha WebM'
              : `Export Burned .${burnExt.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
};
