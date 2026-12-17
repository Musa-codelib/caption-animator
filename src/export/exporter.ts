/**
 * Deterministic frame-stepped exporters:
 * - Tier 1a: Transparent PNG sequence (.zip)
 * - Tier 1b: Transparent WebM with alpha (WebCodecs VP9 + webm-muxer)
 * - Tier 2: Real-time composite burn-into-video (MediaRecorder + audio track, with stall recovery)
 */

import { ArrayBufferTarget, Muxer } from 'webm-muxer';
import { ArrayBufferTarget as Mp4Target, Muxer as Mp4Muxer } from 'mp4-muxer';
import { Chunk, KeywordsMap } from '../engine/core';
import { ImageOverlay, renderFrame } from '../engine/draw';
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

/**
 * Prefer standard HTMLCanvasElement when DOM is available so document.fonts are
 * always bound reliably and macOS/Safari avoids OffscreenCanvas.convertToBlob stalls.
 */
function createExportCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
} {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (ctx) return { canvas, ctx };
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: true });
    if (ctx) return { canvas, ctx };
  }
  throw new Error('Unable to acquire 2D canvas context for export.');
}

async function canvasToPngUint8Array(
  canvas: HTMLCanvasElement | OffscreenCanvas
): Promise<Uint8Array> {
  if (typeof HTMLCanvasElement !== 'undefined' && canvas instanceof HTMLCanvasElement) {
    const blob = await new Promise<Blob>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Canvas PNG encoding timed out.'));
        }
      }, 15_000);

      canvas.toBlob((b) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (b) resolve(b);
        else reject(new Error('Canvas toBlob returned empty image.'));
      }, 'image/png');
    });
    return new Uint8Array(await blob.arrayBuffer());
  }

  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return new Uint8Array(await blob.arrayBuffer());
  }

  throw new Error('Canvas PNG export is unavailable in this environment.');
}

export async function exportPngZip(params: {
  width: number;
  height: number;
  fps: number;
  range: ExportRange;
  chunks: readonly Chunk[];
  template: CaptionTemplate;
  keywords: KeywordsMap;
  overlay?: ImageOverlay | null;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}): Promise<Blob> {
  const { width, height, fps, range, chunks, template, keywords, overlay, signal, onProgress } = params;
  const duration = Math.max(0.05, range.endSec - range.startSec);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const { canvas, ctx } = createExportCanvas(width, height);

  const entries: ZipEntryInput[] = [];

  for (let i = 0; i < totalFrames; i++) {
    if (signal.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    const t = range.startSec + i / fps;
    renderFrame(ctx, width, height, t, chunks, template, keywords, { clear: true, overlay });

    const pngBytes = await canvasToPngUint8Array(canvas);
    entries.push({
      name: `frame_${String(i).padStart(5, '0')}.png`,
      data: pngBytes,
    });

    onProgress({ currentFrame: i + 1, totalFrames, phase: 'rendering' });

    if (i % 2 === 1) {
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
      reason: 'WebCodecs VideoEncoder is not available in this browser. Use Local Editors (.zip + FFmpeg) instead.',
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
      'VP9 alpha encoding ("alpha: keep") is not supported by VideoEncoder on this browser/GPU. Use Local Editors (.zip + FFmpeg) instead.',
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
  overlay?: ImageOverlay | null;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}): Promise<Blob> {
  const { width, height, fps, range, chunks, template, keywords, overlay, signal, onProgress } = params;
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
      renderFrame(ctx, width, height, t, chunks, template, keywords, { clear: true, overlay });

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

export function getBurnInSupportedMimeTypes(hasAudio = true): string[] {
  if (typeof MediaRecorder === 'undefined') return [];
  const candidates = hasAudio
    ? [
        'video/mp4;codecs=avc1.64002a,mp4a.40.2',
        'video/mp4;codecs=avc1.4d402a,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ]
    : [
        'video/mp4;codecs=avc1.64002a',
        'video/mp4;codecs=avc1.4d402a',
        'video/mp4;codecs=avc1',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
  return candidates.filter((mime) => {
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  });
}

export function getBurnInSupportedMimeType(hasAudio = true): string | null {
  return getBurnInSupportedMimeTypes(hasAudio)[0] ?? null;
}

function hasMp4MdatAtom(bytes: Uint8Array): boolean {
  // Scan bytes for 'mdat' (0x6d 0x64 0x61 0x74)
  for (let i = 0; i <= bytes.length - 4; i++) {
    if (
      bytes[i] === 0x6d &&
      bytes[i + 1] === 0x64 &&
      bytes[i + 2] === 0x61 &&
      bytes[i + 3] === 0x74
    ) {
      return true;
    }
  }
  return false;
}

const AVC_CODECS = ['avc1.640034', 'avc1.640033', 'avc1.4d0034', 'avc1.42e034'];

function burnBitrate(width: number, height: number, fps: number): number {
  // ~0.3 bits/pixel: visually lossless-ish for captions + footage (1080x1920@30 ≈ 18.7 Mbps)
  return Math.max(8_000_000, Math.round(width * height * fps * 0.3));
}

async function pickAvcCodec(width: number, height: number, fps: number): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  for (const codec of AVC_CODECS) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        framerate: fps,
        bitrate: burnBitrate(width, height, fps),
      });
      if (res.supported) return codec;
    } catch {
      // try next profile
    }
  }
  return null;
}

/** Decodes the media's audio track (null if none / undecodable). */
async function decodeMediaAudio(src: string): Promise<AudioBuffer | null> {
  if (!src || typeof OfflineAudioContext === 'undefined') return null;
  try {
    const bytes = await (await fetch(src)).arrayBuffer();
    return await new OfflineAudioContext(2, 1, 48_000).decodeAudioData(bytes);
  } catch {
    return null;
  }
}

/**
 * A decoder hiccup leaves the element in an error state until it is reloaded
 * (Chrome's hardware decoder does this on some phone clips). load() clears it.
 */
async function reloadVideo(videoEl: HTMLVideoElement): Promise<void> {
  videoEl.load();
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      videoEl.removeEventListener('loadeddata', done);
      videoEl.removeEventListener('error', done);
      resolve();
    };
    const timer = setTimeout(done, 10_000);
    videoEl.addEventListener('loadeddata', done);
    videoEl.addEventListener('error', done);
  });
}

/** Resolves true once the frame is ready, false if the seek errored or the browser never answered. */
function seekVideo(videoEl: HTMLVideoElement, t: number, timeoutMs = 4000): Promise<boolean> {
  if (Math.abs(videoEl.currentTime - t) < 1e-4 && videoEl.readyState >= 2) return Promise.resolve(true);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve(false);
    }, timeoutMs);
    const onSeeked = () => {
      cleanup();
      resolve(true);
    };
    const onError = () => {
      cleanup();
      resolve(false); // caller reloads the element and retries
    };
    const cleanup = () => {
      clearTimeout(timer);
      videoEl.removeEventListener('seeked', onSeeked);
      videoEl.removeEventListener('error', onError);
    };
    videoEl.addEventListener('seeked', onSeeked);
    videoEl.addEventListener('error', onError);
    videoEl.currentTime = t;
  });
}

/**
 * Frame-accurate burn-in: seeks the video to every frame, composites captions, and encodes
 * H.264 (+ AAC from the source audio) with WebCodecs into a constant-frame-rate MP4.
 * Slower than real time on long clips, but no dropped frames and no tab-throttling issues.
 * Returns null when this browser can't encode H.264/AAC, so the caller can fall back.
 */
async function exportBurnMp4WebCodecs(params: {
  videoEl: HTMLVideoElement;
  width: number;
  height: number;
  fps: number;
  range: ExportRange;
  chunks: readonly Chunk[];
  template: CaptionTemplate;
  keywords: KeywordsMap;
  overlay?: ImageOverlay | null;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}): Promise<{ blob: Blob; mimeType: string } | null> {
  const { videoEl, width, height, fps, range, chunks, template, keywords, overlay, signal, onProgress } = params;
  const codec = await pickAvcCodec(width, height, fps);
  if (!codec) return null;

  const audio = await decodeMediaAudio(videoEl.currentSrc || videoEl.src);
  const channels = audio ? Math.min(2, audio.numberOfChannels) : 0;
  const audioConfig: AudioEncoderConfig | null = audio
    ? { codec: 'mp4a.40.2', sampleRate: audio.sampleRate, numberOfChannels: channels, bitrate: 192_000 }
    : null;
  if (audioConfig) {
    const ok =
      typeof AudioEncoder !== 'undefined' &&
      (await AudioEncoder.isConfigSupported(audioConfig).catch(() => ({ supported: false }))).supported;
    // Can't encode AAC here: let the real-time recorder handle it rather than dropping audio
    if (!ok) return null;
  }

  const duration = Math.max(0.1, range.endSec - range.startSec);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create composite 2D context.');

  const muxer = new Mp4Muxer({
    target: new Mp4Target(),
    video: { codec: 'avc', width, height, frameRate: fps },
    audio: audioConfig ? { codec: 'aac', sampleRate: audioConfig.sampleRate, numberOfChannels: channels } : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encError: Error | null = null;
  const onEncError = (e: unknown) => {
    encError = e instanceof Error ? e : new Error(String(e));
  };
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: onEncError,
  });
  videoEncoder.configure({ codec, width, height, framerate: fps, bitrate: burnBitrate(width, height, fps), avc: { format: 'avc' } });
  const audioEncoder = audioConfig
    ? new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: onEncError })
    : null;
  audioEncoder?.configure(audioConfig!);

  const prevTime = videoEl.currentTime;
  const prevMuted = videoEl.muted;
  const checkAbort = () => {
    if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
    if (encError) throw encError;
  };

  try {
    videoEl.pause();
    videoEl.muted = true;

    // Audio: slice the export range out of the decoded track, encode in 1s blocks
    if (audio && audioEncoder) {
      const sr = audio.sampleRate;
      const startS = Math.floor(range.startSec * sr);
      const endS = Math.min(audio.length, Math.ceil(range.endSec * sr));
      const planes = Array.from({ length: channels }, (_, c) => audio.getChannelData(c));
      for (let s = startS; s < endS; s += sr) {
        checkAbort();
        const n = Math.min(sr, endS - s);
        const data = new Float32Array(n * channels);
        for (let c = 0; c < channels; c++) data.set(planes[c].subarray(s, s + n), c * n);
        const ad = new AudioData({
          format: 'f32-planar',
          sampleRate: sr,
          numberOfFrames: n,
          numberOfChannels: channels,
          timestamp: Math.round(((s - startS) / sr) * 1_000_000),
          data,
        });
        audioEncoder.encode(ad);
        ad.close();
      }
    }

    const videoDur = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : Infinity;
    const frameUs = 1_000_000 / fps;
    let stalledSeeks = 0;
    const videoLayer = document.createElement('canvas');
    videoLayer.width = width;
    videoLayer.height = height;
    const videoCtx = videoLayer.getContext('2d');
    if (!videoCtx) throw new Error('Unable to create video 2D context.');
    videoCtx.fillStyle = '#000000';
    videoCtx.fillRect(0, 0, width, height);

    for (let i = 0; i < totalFrames; i++) {
      checkAbort();
      const t = range.startSec + i / fps;
      // Past the end of the clip: hold the last frame while remaining captions finish
      const seekT = Math.min(t, videoDur - 0.001);
      // Variable-frame-rate clips (e.g. WhatsApp) or a background tab can leave a seek
      // unanswered: retry once slightly earlier, then hold the previous frame.
      const trySeek = async (time: number) => {
        if (videoEl.error) await reloadVideo(videoEl);
        return seekVideo(videoEl, time);
      };
      const ok = (await trySeek(seekT)) || (await trySeek(Math.max(0, seekT - 0.5 / fps)));
      stalledSeeks = ok ? 0 : stalledSeeks + 1;
      if (stalledSeeks >= 3) {
        throw new Error(
          `Video seek timed out at ${t.toFixed(2)}s. Keep this tab visible during export, or use Local Editors (FFmpeg).`
        );
      }

      // Only refresh the video layer from a good frame, so a failed seek repeats the last one.
      if (ok && videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        const scale = Math.max(width / videoEl.videoWidth, height / videoEl.videoHeight);
        const dw = videoEl.videoWidth * scale;
        const dh = videoEl.videoHeight * scale;
        videoCtx.drawImage(videoEl, (width - dw) / 2, (height - dh) / 2, dw, dh);
      }
      ctx.drawImage(videoLayer, 0, 0);
      renderFrame(ctx, width, height, t, chunks, template, keywords, { clear: false, overlay });

      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * frameUs), duration: Math.round(frameUs) });
      try {
        videoEncoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      } finally {
        frame.close();
      }
      onProgress({ currentFrame: i + 1, totalFrames, phase: 'rendering' });
      if (videoEncoder.encodeQueueSize > 8) await videoEncoder.flush();
    }

    onProgress({ currentFrame: totalFrames, totalFrames, phase: 'finalizing' });
    await videoEncoder.flush();
    await audioEncoder?.flush();
    checkAbort();
    muxer.finalize();
    return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), mimeType: 'video/mp4' };
  } finally {
    if (videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    videoEl.muted = prevMuted;
    videoEl.currentTime = prevTime;
  }
}

/**
 * Tier 2: Real-time composite burn-into-video using canvas.captureStream + MediaRecorder.
 * Prioritizes MP4 (H.264 High/Main L4.2 + AAC) for DaVinci Resolve / NLE compatibility,
 * starts finalization timeout strictly after stop(), and validates output integrity.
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
  overlay?: ImageOverlay | null;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}): Promise<{ blob: Blob; mimeType: string }> {
  const { videoEl, width, height, fps, range, chunks, template, keywords, overlay, signal, onProgress } = params;
  if (videoEl.error) await reloadVideo(videoEl);
  if (videoEl.error) {
    throw new Error('Loaded video cannot be decoded by this browser. Try Local Editors (.zip + FFmpeg) instead.');
  }
  const hq = await exportBurnMp4WebCodecs(params);
  if (hq) return hq;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder is not supported in this browser.');
  }

  if (videoEl.error) await reloadVideo(videoEl);
  if (videoEl.error) {
    throw new Error('Loaded video cannot be decoded by this browser. Try Local Editors (.zip + FFmpeg) instead.');
  }

  const duration = Math.max(0.1, range.endSec - range.startSec);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create composite 2D context.');

  const prevTime = videoEl.currentTime;
  const prevMuted = videoEl.muted;
  const prevLoop = videoEl.loop;

  let rafId = 0;
  let fallbackTimer: ReturnType<typeof setInterval> | null = null;
  let activeRecorder: MediaRecorder | null = null;
  let canvasStream: MediaStream | null = null;
  let cleanedUp = false;

  const drawCompositeFrame = (t: number) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
      const vw = videoEl.videoWidth;
      const vh = videoEl.videoHeight;
      const scale = Math.max(width / vw, height / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      ctx.drawImage(videoEl, (width - dw) / 2, (height - dh) / 2, dw, dh);
    }

    renderFrame(ctx, width, height, t, chunks, template, keywords, { clear: false, overlay });
  };

  try {
    videoEl.pause();
    videoEl.loop = false;
    videoEl.muted = false;

    const videoDur =
      Number.isFinite(videoEl.duration) && videoEl.duration > 0
        ? videoEl.duration
        : Infinity;
    const startSeek = Math.min(range.startSec, Math.max(0, videoDur - 0.05));
    videoEl.currentTime = startSeek;

    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        videoEl.removeEventListener('seeked', finish);
        videoEl.removeEventListener('canplay', finish);
        resolve();
      };
      if (videoEl.readyState >= 2 && Math.abs(videoEl.currentTime - startSeek) < 0.05) {
        resolve();
        return;
      }
      videoEl.addEventListener('seeked', finish);
      videoEl.addEventListener('canplay', finish);
      setTimeout(finish, 1000);
    });

    // Draw initial frame before creating captureStream so stream starts with valid video dimensions/pixels
    drawCompositeFrame(startSeek);

    let videoFinished = startSeek >= videoDur - 0.05;
    if (!videoFinished) {
      try {
        await videoEl.play();
      } catch {
        // Fallback: retry muted if browser blocks unmuted programmatic play
        videoEl.muted = true;
        await videoEl.play().catch(() => {
          throw new Error(
            'Browser blocked video playback for recording. Try clicking Play once first or use Local Editors (.zip + FFmpeg).'
          );
        });
      }
    }

    canvasStream = canvas.captureStream(fps);
    const combinedStream = new MediaStream(canvasStream.getVideoTracks());

    const videoWithCapture = videoEl as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    if (!videoEl.muted) {
      try {
        const mediaStream =
          videoWithCapture.captureStream?.() ?? videoWithCapture.mozCaptureStream?.();
        if (mediaStream) {
          for (const track of mediaStream.getAudioTracks()) {
            if (track.readyState === 'live') {
              combinedStream.addTrack(track);
            }
          }
        }
      } catch {
        // Proceed without audio track if browser restricts captureStream
      }
    }

    const hasAudio = combinedStream.getAudioTracks().length > 0;
    const candidates = getBurnInSupportedMimeTypes(hasAudio);
    if (candidates.length === 0 && hasAudio) {
      candidates.push(...getBurnInSupportedMimeTypes(false));
    }
    if (candidates.length === 0) {
      throw new Error('MediaRecorder has no supported MP4 or WebM codec in this browser.');
    }

    let mimeType = candidates[0];
    let lastRecorderError: unknown = null;

    for (const candidate of candidates) {
      try {
        const options: MediaRecorderOptions = {
          mimeType: candidate,
          videoBitsPerSecond: 16_000_000,
        };
        if (hasAudio) {
          options.audioBitsPerSecond = 192_000;
        }
        activeRecorder = new MediaRecorder(combinedStream, options);
        mimeType = candidate;
        break;
      } catch (err) {
        lastRecorderError = err;
      }
    }

    if (!activeRecorder) {
      throw lastRecorderError instanceof Error
        ? lastRecorderError
        : new Error('Unable to initialize MediaRecorder for video export.');
    }

    const recorder = activeRecorder;
    const recordedChunks: BlobPart[] = [];
    let runtimeRecorderError: Error | null = null;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        recordedChunks.push(e.data);
      }
    };
    recorder.onerror = () => {
      runtimeRecorderError = new Error('MediaRecorder failed while encoding video frames.');
    };

    recorder.start(1000);

    await new Promise<void>((resolve, reject) => {
      let finished = false;
      let virtualT = startSeek;
      let lastTickPerf = performance.now();
      let lastVideoTime = videoEl.currentTime;
      let lastProgressPerf = performance.now();
      let nudgeCount = 0;

      const finishLoop = (err?: Error) => {
        if (finished) return;
        finished = true;
        cancelAnimationFrame(rafId);
        if (fallbackTimer) {
          clearInterval(fallbackTimer);
          fallbackTimer = null;
        }
        videoEl.removeEventListener('error', onVideoError);
        if (err) reject(err);
        else resolve();
      };

      const onVideoError = () => {
        finishLoop(
          new Error(
            `Video decoding failed at ${virtualT.toFixed(2)}s. Use Local Editors (.zip + FFmpeg) to composite this video reliably.`
          )
        );
      };
      videoEl.addEventListener('error', onVideoError);

      const drawStep = () => {
        if (finished) return;
        if (signal.aborted) {
          finishLoop(new DOMException('Export cancelled', 'AbortError'));
          return;
        }
        if (runtimeRecorderError) {
          finishLoop(runtimeRecorderError);
          return;
        }
        if (videoEl.error) {
          onVideoError();
          return;
        }

        const now = performance.now();
        const dt = Math.min(0.1, Math.max(0, (now - lastTickPerf) / 1000));
        lastTickPerf = now;

        const curDur =
          Number.isFinite(videoEl.duration) && videoEl.duration > 0
            ? videoEl.duration
            : Infinity;

        if (!videoFinished) {
          const vt = videoEl.currentTime;
          if (Math.abs(vt - lastVideoTime) > 0.001) {
            lastVideoTime = vt;
            lastProgressPerf = now;
            nudgeCount = 0;
          }

          if (videoEl.ended || vt >= curDur - 0.04) {
            videoFinished = true;
            virtualT = Math.max(virtualT, vt);
            if (Number.isFinite(curDur) && range.endSec <= curDur + 0.05) {
              virtualT = range.endSec;
            }
          } else {
            virtualT = vt;
            const stalledMs = now - lastProgressPerf;
            if (stalledMs > 1500 && stalledMs < 6000 && nudgeCount < 3) {
              nudgeCount++;
              lastProgressPerf = now;
              if (videoEl.paused) {
                videoEl.play().catch(() => {});
              } else {
                videoEl.currentTime = Math.min(curDur - 0.05, vt + 0.05);
              }
            } else if (stalledMs >= 6000) {
              finishLoop(
                new Error(
                  `Video playback stalled at ${vt.toFixed(2)}s (frame ${Math.floor(
                    Math.max(0, vt - range.startSec) * fps
                  )}). Keep the tab active or use Local Editors (.zip + FFmpeg) for guaranteed frame-by-frame output.`
                )
              );
              return;
            }
          }
        } else {
          // Video ended before transcript end: keep advancing clock smoothly to finish remaining captions
          virtualT += dt;
        }

        drawCompositeFrame(virtualT);

        const elapsed = Math.max(0, virtualT - range.startSec);
        const approxFrame = Math.min(totalFrames, Math.floor(elapsed * fps));
        onProgress({ currentFrame: approxFrame, totalFrames, phase: 'rendering' });

        if (virtualT >= range.endSec) {
          finishLoop();
          return;
        }
      };

      const rafLoop = () => {
        drawStep();
        if (!finished) {
          rafId = requestAnimationFrame(rafLoop);
        }
      };

      rafId = requestAnimationFrame(rafLoop);
      // Fallback heartbeat in case background/throttled tab pauses rAF
      fallbackTimer = setInterval(drawStep, Math.max(16, Math.round(1000 / fps)));
    });

    onProgress({ currentFrame: totalFrames, totalFrames, phase: 'finalizing' });

    // Start finalization promise and guard ONLY now when stopping the recorder
    const blob = await new Promise<Blob>((resolve, reject) => {
      if (recorder.state === 'inactive') {
        resolve(new Blob(recordedChunks, { type: mimeType }));
        return;
      }

      const stopGuard = setTimeout(() => {
        if (recordedChunks.length > 0) {
          resolve(new Blob(recordedChunks, { type: mimeType }));
        } else {
          reject(new Error('MediaRecorder timed out while finalizing video.'));
        }
      }, 10_000);

      recorder.onstop = () => {
        clearTimeout(stopGuard);
        resolve(new Blob(recordedChunks, { type: mimeType }));
      };
      recorder.onerror = () => {
        clearTimeout(stopGuard);
        reject(new Error('MediaRecorder failed during finalization.'));
      };

      try {
        recorder.stop();
      } catch (err) {
        clearTimeout(stopGuard);
        reject(err instanceof Error ? err : new Error('Failed to stop MediaRecorder.'));
      }
    });

    videoEl.pause();
    cleanedUp = true;

    // Validate output is non-empty and (for MP4) contains actual media data ('mdat'), not header-only
    if (blob.size < 2048) {
      throw new Error(
        'Browser video recorder produced an empty/header-only file. Use Local Editors (.zip + FFmpeg) -> Burn onto video for reliable full-quality output.'
      );
    }
    if (mimeType.includes('mp4') && blob.size < 65_536) {
      const sample = new Uint8Array(await blob.arrayBuffer());
      if (!hasMp4MdatAtom(sample)) {
        throw new Error(
          'Browser MP4 recorder wrote no video frames (header-only). Use Local Editors (.zip + FFmpeg) -> Burn onto video for guaranteed MP4 output.'
        );
      }
    }

    return { blob, mimeType };
  } finally {
    cancelAnimationFrame(rafId);
    if (fallbackTimer) clearInterval(fallbackTimer);
    if (!cleanedUp) {
      videoEl.pause();
      if (activeRecorder && activeRecorder.state !== 'inactive') {
        try {
          activeRecorder.stop();
        } catch {
          // ignore
        }
      }
    }
    if (canvasStream) {
      for (const track of canvasStream.getTracks()) {
        track.stop();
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
    const mb = totalFrames * megapixels * 0.065;
    const sec = Math.max(1, Math.round(totalFrames * 0.025));
    return {
      totalFrames,
      estimatedMb: `~${Math.max(0.5, mb).toFixed(1)} MB`,
      estimatedSec: `~${sec}s`,
    };
  }
  if (params.format === 'webm-alpha') {
    const mb = (params.durationSec * 8) / 8;
    const sec = Math.max(1, Math.round(totalFrames * 0.015));
    return {
      totalFrames,
      estimatedMb: `~${Math.max(0.3, mb).toFixed(1)} MB`,
      estimatedSec: `~${sec}s`,
    };
  }
  const mb = (params.durationSec * 16) / 8;
  return {
    totalFrames,
    estimatedMb: `~${Math.max(0.5, mb).toFixed(1)} MB`,
    estimatedSec: `~${Math.max(1, Math.ceil(params.durationSec))}s (real-time)`,
  };
}
