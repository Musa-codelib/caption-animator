/**
 * Deterministic frame-stepped exporters:
 * - Tier 1a: Transparent PNG sequence (.zip)
 * - Tier 1b: Transparent WebM with alpha (WebCodecs VP9 + webm-muxer)
 * - Tier 2: Real-time composite burn-into-video (MediaRecorder + audio track)
 */

import { ArrayBufferTarget, Muxer } from 'webm-muxer';
import { Chunk, KeywordsMap } from '../engine/core';
import { renderFrame } from '../engine/draw';
import { CaptionTemplate } from '../engine/templates';
import { buildStoreZip, ZipEntryInput } from './zip';

export interface ExportProgress {
  currentFrame: number;
  totalFrames: number;
  phase: 'rendering' | 'finalizing';
}

export interface ExportRange {
  startSec: number;
  endSec: number;
}

export interface WebMAlphaSupport {
  supported: boolean;
  codec?: string;
  reason?: string;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function createExportCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
} {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: true });
    if (ctx) return { canvas, ctx };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) throw new Error('Unable to acquire 2D canvas context for export.');
  return { canvas, ctx };
}

async function canvasToPngUint8Array(
  canvas: HTMLCanvasElement | OffscreenCanvas
): Promise<Uint8Array> {
  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return new Uint8Array(await blob.arrayBuffer());
  }
  const htmlCanvas = canvas as HTMLCanvasElement;
  const blob = await new Promise<Blob>((resolve, reject) => {
    htmlCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Canvas toBlob failed'))),
      'image/png'
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function exportPngZip(params: {
  width: number;
  height: number;
  fps: number;
  range: ExportRange;
  chunks: readonly Chunk[];
  template: CaptionTemplate;
  keywords: KeywordsMap;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}): Promise<Blob> {
  const { width, height, fps, range, chunks, template, keywords, signal, onProgress } = params;
  const duration = Math.max(0.05, range.endSec - range.startSec);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const { canvas, ctx } = createExportCanvas(width, height);

  const entries: ZipEntryInput[] = [];

  for (let i = 0; i < totalFrames; i++) {
    if (signal.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    const t = range.startSec + i / fps;
    renderFrame(ctx, width, height, t, chunks, template, keywords, { clear: true });

    const pngBytes = await canvasToPngUint8Array(canvas);
    entries.push({
      name: `frame_${String(i).padStart(5, '0')}.png`,
      data: pngBytes,
    });

    onProgress({ currentFrame: i + 1, totalFrames, phase: 'rendering' });

    if (i % 3 === 2) {
      await yieldFrame();
    }
  }

  if (signal.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  onProgress({ currentFrame: totalFrames, totalFrames, phase: 'finalizing' });
  await yieldFrame();
  return buildStoreZip(entries);
}

export async function checkWebMAlphaSupport(
  width: number,
  height: number,
  fps: number
): Promise<WebMAlphaSupport> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return {
      supported: false,
      reason: 'WebCodecs VideoEncoder is not available in this browser. Use PNG Zip export instead.',
    };
  }

  const codecs = ['vp09.00.41.08', 'vp09.00.50.08', 'vp09.00.10.08'];
  for (const codec of codecs) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: 8_000_000,
        framerate: fps,
        alpha: 'keep',
      });
      if (support.supported) {
        return { supported: true, codec };
      }
    } catch {
      // Try next codec profile
    }
  }

  return {
    supported: false,
    reason:
      'VP9 alpha encoding ("alpha: keep") is not supported by VideoEncoder on this browser/GPU. Use the PNG Sequence Zip export (lossless alpha) instead.',
  };
}

export async function exportWebMAlpha(params: {
  width: number;
  height: number;
  fps: number;
  range: ExportRange;
  chunks: readonly Chunk[];
  template: CaptionTemplate;
  keywords: KeywordsMap;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}): Promise<Blob> {
  const { width, height, fps, range, chunks, template, keywords, signal, onProgress } = params;
  const support = await checkWebMAlphaSupport(width, height, fps);
  if (!support.supported || !support.codec) {
    throw new Error(support.reason || 'WebM alpha export is unsupported in this browser.');
  }

  const duration = Math.max(0.05, range.endSec - range.startSec);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const { canvas, ctx } = createExportCanvas(width, height);

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: 'V_VP9',
      width,
      height,
      frameRate: fps,
      alpha: true,
    },
    firstTimestampBehavior: 'offset',
  });

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec: support.codec,
    width,
    height,
    bitrate: 8_000_000,
    framerate: fps,
    alpha: 'keep',
  });

  const frameDurationUs = Math.round(1_000_000 / fps);

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        throw new DOMException('Export cancelled', 'AbortError');
      }
      if (encoderError) {
        throw encoderError;
      }

      const t = range.startSec + i / fps;
      renderFrame(ctx, width, height, t, chunks, template, keywords, { clear: true });

      const timestampUs = i * frameDurationUs;
      const frame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
        alpha: 'keep',
      } as VideoFrameInit & { alpha?: 'keep' | 'discard' });

      try {
        encoder.encode(frame, { keyFrame: i % Math.max(1, fps * 2) === 0 });
      } finally {
        frame.close();
      }

      onProgress({ currentFrame: i + 1, totalFrames, phase: 'rendering' });

      // Backpressure + UI responsiveness
      if (encoder.encodeQueueSize > 8) {
        await encoder.flush();
      }
      if (i % 4 === 3) {
        await yieldFrame();
      }
    }

    if (signal.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    onProgress({ currentFrame: totalFrames, totalFrames, phase: 'finalizing' });
    await encoder.flush();
    if (encoderError) {
      throw encoderError;
    }
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/webm' });
  } finally {
    if (encoder.state !== 'closed') {
      encoder.close();
    }
  }
}

export function getBurnInSupportedMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

/**
 * Tier 2: Real-time composite burn-into-video using canvas.captureStream + MediaRecorder.
 */
export async function exportBurnIntoVideo(params: {
  videoEl: HTMLVideoElement;
  width: number;
  height: number;
  fps: number;
  range: ExportRange;
  chunks: readonly Chunk[];
  template: CaptionTemplate;
  keywords: KeywordsMap;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}): Promise<{ blob: Blob; mimeType: string }> {
  const { videoEl, width, height, fps, range, chunks, template, keywords, signal, onProgress } = params;
  const mimeType = getBurnInSupportedMimeType();
  if (!mimeType) {
    throw new Error('MediaRecorder is not supported in this browser.');
  }

  const duration = Math.max(0.1, range.endSec - range.startSec);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create composite 2D context.');

  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream(canvasStream.getVideoTracks());

  // Attempt to mix video audio track via captureStream if available
  const videoWithCapture = videoEl as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    mozCaptureStream?: () => MediaStream;
  };
  try {
    const mediaStream =
      videoWithCapture.captureStream?.() ?? videoWithCapture.mozCaptureStream?.();
    if (mediaStream) {
      for (const track of mediaStream.getAudioTracks()) {
        combinedStream.addTrack(track);
      }
    }
  } catch {
    // Proceed without audio track if browser restricts captureStream
  }

  const recordedChunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 6_000_000,
  });

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      recordedChunks.push(e.data);
    }
  };

  const prevTime = videoEl.currentTime;
  const prevMuted = videoEl.muted;
  const prevLoop = videoEl.loop;

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(recordedChunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      reject(new Error('MediaRecorder failed during composite recording.'));
    };
  });

  let rafId = 0;
  try {
    videoEl.pause();
    videoEl.loop = false;
    videoEl.muted = false;
    videoEl.currentTime = range.startSec;

    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        videoEl.removeEventListener('seeked', onSeeked);
        resolve();
      };
      videoEl.addEventListener('seeked', onSeeked);
      setTimeout(resolve, 250);
    });

    recorder.start(250);
    await videoEl.play();

    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal.aborted) {
          reject(new DOMException('Export cancelled', 'AbortError'));
          return;
        }

        const t = videoEl.currentTime;
        // Draw video cover-fitted onto canvas
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        const vw = videoEl.videoWidth || width;
        const vh = videoEl.videoHeight || height;
        const scale = Math.max(width / vw, height / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        ctx.drawImage(videoEl, (width - dw) / 2, (height - dh) / 2, dw, dh);

        renderFrame(ctx, width, height, t, chunks, template, keywords, { clear: false });

        const elapsed = Math.max(0, t - range.startSec);
        const approxFrame = Math.min(totalFrames, Math.floor(elapsed * fps));
        onProgress({ currentFrame: approxFrame, totalFrames, phase: 'rendering' });

        if (t >= range.endSec || videoEl.ended) {
          resolve();
          return;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    });

    onProgress({ currentFrame: totalFrames, totalFrames, phase: 'finalizing' });
    videoEl.pause();
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stopPromise;
    return { blob, mimeType };
  } finally {
    cancelAnimationFrame(rafId);
    videoEl.pause();
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    videoEl.currentTime = prevTime;
    videoEl.muted = prevMuted;
    videoEl.loop = prevLoop;
  }
}

export function estimateExportStats(params: {
  format: 'png-zip' | 'webm-alpha' | 'burn-video';
  width: number;
  height: number;
  fps: number;
  durationSec: number;
}): { estimatedMb: string; estimatedSec: string; totalFrames: number } {
  const totalFrames = Math.max(1, Math.ceil(Math.max(0.05, params.durationSec) * params.fps));
  const megapixels = (params.width * params.height) / 1_000_000;

  if (params.format === 'png-zip') {
    // Transparent captions PNGs compress reasonably well even inside PNG zlib (~80-160 KB per 1080p frame)
    const mb = (totalFrames * megapixels * 0.065);
    const sec = Math.max(1, Math.round(totalFrames * 0.025));
    return {
      totalFrames,
      estimatedMb: `~${Math.max(0.5, mb).toFixed(1)} MB`,
      estimatedSec: `~${sec}s`,
    };
  }
  if (params.format === 'webm-alpha') {
    const mb = (params.durationSec * 8) / 8; // ~8 Mbps
    const sec = Math.max(1, Math.round(totalFrames * 0.015));
    return {
      totalFrames,
      estimatedMb: `~${Math.max(0.3, mb).toFixed(1)} MB`,
      estimatedSec: `~${sec}s`,
    };
  }
  const mb = (params.durationSec * 6) / 8;
  return {
    totalFrames,
    estimatedMb: `~${Math.max(0.3, mb).toFixed(1)} MB`,
    estimatedSec: `~${Math.max(1, Math.ceil(params.durationSec))}s (real-time)`,
  };
}
