import React, { useEffect, useRef, useState } from 'react';
import { Download, Film, FileArchive, Video, X } from 'lucide-react';
import { Chunk, KeywordsMap } from '../engine/core';
import { AspectRatioOption } from '../engine/demos';
import { CaptionTemplate } from '../engine/templates';
import {
  checkWebMAlphaSupport,
  estimateExportStats,
  exportBurnIntoVideo,
  exportPngZip,
  exportWebMAlpha,
  ExportProgress,
  getBurnInSupportedMimeType,
  WebMAlphaSupport,
} from '../export/exporter';
import { ensureCaptionFontsLoaded } from './fonts';

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  aspectRatio: AspectRatioOption;
  chunks: Chunk[];
  duration: number;
  currentChunk: Chunk | null;
  template: CaptionTemplate;
  keywords: KeywordsMap;
  videoEl: HTMLVideoElement | null;
  hasVideo: boolean;
}

type ExportFormat = 'png-zip' | 'webm-alpha' | 'burn-video';

export const ExportDialog: React.FC<ExportDialogProps> = ({
  open,
  onClose,
  aspectRatio,
  chunks,
  duration,
  currentChunk,
  template,
  keywords,
  videoEl,
  hasVideo,
}) => {
  const [format, setFormat] = useState<ExportFormat>('png-zip');
  const [fps, setFps] = useState<24 | 25 | 30 | 60>(30);
  const [rangeMode, setRangeMode] = useState<'full' | 'chunk'>('full');
  const [webmSupport, setWebmSupport] = useState<WebMAlphaSupport | null>(null);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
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
    if (!hasVideo && format === 'burn-video') {
      setFormat('png-zip');
    }
  }, [hasVideo, format]);

  if (!open) return null;

  const activeChunk = currentChunk ?? chunks[0] ?? null;
  const effectiveRange =
    rangeMode === 'chunk' && activeChunk
      ? {
          startSec: activeChunk.start,
          endSec: activeChunk.end + Math.max(0.05, template.holdSec),
        }
      : {
          startSec: 0,
          endSec: Math.max(0.2, duration + template.holdSec),
        };

  const rangeDuration = Math.max(0.05, effectiveRange.endSec - effectiveRange.startSec);
  const stats = estimateExportStats({
    format,
    width: aspectRatio.width,
    height: aspectRatio.height,
    fps,
    durationSec: rangeDuration,
  });

  const burnSupported = hasVideo && Boolean(getBurnInSupportedMimeType());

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
    setExporting(true);
    setProgress({ currentFrame: 0, totalFrames: stats.totalFrames, phase: 'rendering' });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await ensureCaptionFontsLoaded();

      if (format === 'png-zip') {
        const zipBlob = await exportPngZip({
          width: aspectRatio.width,
          height: aspectRatio.height,
          fps,
          range: effectiveRange,
          chunks,
          template,
          keywords,
          signal: controller.signal,
          onProgress: setProgress,
        });
        triggerDownload(zipBlob, `captions_${aspectRatio.id.replace(':', 'x')}_${fps}fps.zip`);
        setDoneMessage(`Exported ${stats.totalFrames} transparent PNG frames.`);
      } else if (format === 'webm-alpha') {
        const webmBlob = await exportWebMAlpha({
          width: aspectRatio.width,
          height: aspectRatio.height,
          fps,
          range: effectiveRange,
          chunks,
          template,
          keywords,
          signal: controller.signal,
          onProgress: setProgress,
        });
        triggerDownload(webmBlob, `captions_alpha_${aspectRatio.id.replace(':', 'x')}_${fps}fps.webm`);
        setDoneMessage('Exported WebM video with alpha channel.');
      } else if (format === 'burn-video') {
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
          signal: controller.signal,
          onProgress: setProgress,
        });
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        triggerDownload(blob, `captions_burned_${aspectRatio.id.replace(':', 'x')}.${ext}`);
        setDoneMessage('Exported composite video with burned-in captions.');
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

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-lg bg-[#121620] border border-white/15 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Export Captions</h2>
            <p className="text-xs text-slate-400 font-mono-tabular mt-0.5">
              {aspectRatio.width} × {aspectRatio.height} · {rangeDuration.toFixed(2)}s ·{' '}
              {stats.totalFrames} frames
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

        <div className="p-5 space-y-4">
          {/* Format choices */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-300">Export Format</span>
            <div className="space-y-2">
              <button
                type="button"
                disabled={exporting}
                onClick={() => setFormat('png-zip')}
                className={`w-full p-3 rounded border text-left transition-colors flex items-start gap-3 ${
                  format === 'png-zip'
                    ? 'border-amber-400 bg-amber-400/10'
                    : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                }`}
              >
                <FileArchive className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white">
                    PNG Sequence (.zip, transparent alpha)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Lossless RGBA frame_00000.png archive. Deterministic, universal NLE support.
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={exporting}
                onClick={() => setFormat('webm-alpha')}
                className={`w-full p-3 rounded border text-left transition-colors flex items-start gap-3 ${
                  format === 'webm-alpha'
                    ? 'border-amber-400 bg-amber-400/10'
                    : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                }`}
              >
                <Film className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white">
                    WebM with Alpha (VP9 WebCodecs)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {webmSupport === null
                      ? 'Checking browser WebCodecs VP9 alpha support...'
                      : webmSupport.supported
                      ? `Supported (${webmSupport.codec}). Deterministic frame-stepped encode.`
                      : webmSupport.reason}
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={exporting || !burnSupported}
                onClick={() => setFormat('burn-video')}
                className={`w-full p-3 rounded border text-left transition-colors flex items-start gap-3 ${
                  !burnSupported
                    ? 'border-white/5 bg-white/[0.01] opacity-50 cursor-not-allowed'
                    : format === 'burn-video'
                    ? 'border-amber-400 bg-amber-400/10'
                    : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                }`}
              >
                <Video className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white">
                    Burn into Video (Composite · real-time, quality-limited)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {hasVideo
                      ? 'Records loaded video + animated captions + audio track via MediaRecorder.'
                      : 'Upload a video file first to enable burned-in composite export.'}
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* FPS & Range */}
          <div className="grid grid-cols-2 gap-3">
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
                  Full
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

          {/* Estimates */}
          <div className="flex items-center justify-between text-xs bg-[#090B0F] border border-white/10 rounded px-3 py-2 font-mono-tabular text-slate-300">
            <span>Est. size: {stats.estimatedMb}</span>
            <span>Est. time: {stats.estimatedSec}</span>
          </div>

          {/* ProRes ffmpeg note */}
          <div className="p-3 rounded bg-white/[0.03] border border-white/10 text-[11px] text-slate-300 leading-relaxed">
            For ProRes 4444 with alpha (DaVinci Resolve), use the PNG zip with ffmpeg:{' '}
            <code className="block mt-1.5 font-mono-tabular text-amber-200 bg-[#090B0F] px-2 py-1.5 rounded border border-white/10 select-all">
              ffmpeg -framerate {fps} -i frame_%05d.png -c:v prores_ks -profile:v 4444 -pix_fmt
              yuva444p10le out.mov
            </code>
          </div>

          {/* Progress / Error / Done */}
          {exporting && progress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-300">
                <span>
                  {progress.phase === 'finalizing'
                    ? 'Finalizing archive...'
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
            <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded px-3 py-2">
              {doneMessage}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 bg-[#0D1017] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleCancel}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded transition-colors"
          >
            {exporting ? 'Cancel Export' : 'Close'}
          </button>
          <button
            type="button"
            disabled={
              exporting ||
              (format === 'webm-alpha' && webmSupport !== null && !webmSupport.supported)
            }
            onClick={handleStartExport}
            className="px-4 py-2 text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed rounded transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : 'Start Export'}
          </button>
        </div>
      </div>
    </div>
  );
};
