import { ArrayBufferTarget, Muxer } from 'webm-muxer';
import type { RawWordInput } from './engine/core';

export type SttLanguage = 'ur' | 'roman' | 'en' | 'auto';
export type SttEngine = 'assembly' | 'whisper';

const SAMPLE_RATE = 16000; // plenty for speech, keeps uploads small
const MAX_UPLOAD_BYTES = 4.4 * 1024 * 1024; // Vercel function body limit is 4.5 MB
const POLL_MS = 3000;
const MAX_WAIT_MS = 15 * 60 * 1000;

/** Decode any audio/video file the browser can play into 16 kHz mono samples. */
async function decodeMono(media: Blob): Promise<Float32Array<ArrayBuffer>> {
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await media.arrayBuffer());
    const frames = Math.ceil(decoded.duration * SAMPLE_RATE);
    const offline = new OfflineAudioContext(1, frames, SAMPLE_RATE);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    return (await offline.startRendering()).getChannelData(0);
  } catch {
    throw new Error('Could not read audio from this file. Try an MP4, MOV, MP3 or WAV.');
  } finally {
    void ctx.close();
  }
}

/** Opus in WebM: ~3 KB per second, so ~25 minutes fits the upload limit. */
async function encodeOpus(samples: Float32Array<ArrayBuffer>): Promise<Blob | null> {
  if (typeof AudioEncoder === 'undefined') return null;
  const config = { codec: 'opus', sampleRate: SAMPLE_RATE, numberOfChannels: 1, bitrate: 24000 };
  const support = await AudioEncoder.isConfigSupported(config).catch(() => null);
  if (!support?.supported) return null;

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    audio: { codec: 'A_OPUS', sampleRate: SAMPLE_RATE, numberOfChannels: 1 },
  });
  let failure: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (e) => (failure = e),
  });
  encoder.configure(config);
  for (let i = 0; i < samples.length; i += SAMPLE_RATE) {
    const slice = samples.subarray(i, i + SAMPLE_RATE);
    const data = new AudioData({
      format: 'f32-planar',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: 1,
      numberOfFrames: slice.length,
      timestamp: Math.round((i / SAMPLE_RATE) * 1e6),
      data: slice,
    });
    encoder.encode(data);
    data.close();
  }
  await encoder.flush();
  encoder.close();
  if (failure) return null;
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'audio/webm' });
}

/** Fallback for browsers without WebCodecs audio: 16-bit WAV, ~2 minutes max. */
function encodeWav(samples: Float32Array): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, SAMPLE_RATE, true);
  v.setUint32(28, SAMPLE_RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

async function readJson(res: Response): Promise<any> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error || `Server error (${res.status})`);
  return data;
}

/** Upload a video/audio file and get word-level timings back (in seconds). */
export async function transcribeMedia(
  media: Blob,
  language: SttLanguage,
  engine: SttEngine,
  onStatus: (status: string) => void
): Promise<RawWordInput[]> {
  onStatus('Extracting audio…');
  const samples = await decodeMono(media);
  if (samples.length === 0) throw new Error('This file has no audio track.');
  const audio = (await encodeOpus(samples)) ?? encodeWav(samples);
  if (audio.size > MAX_UPLOAD_BYTES) {
    throw new Error('This video is too long to transcribe in one go. Try a shorter clip.');
  }

  onStatus(engine === 'whisper' ? 'Transcribing…' : 'Uploading…');
  // Whisper answers in this request; AssemblyAI returns an id to poll.
  let result = await readJson(
    // Roman Urdu is transcribed as Urdu first, then transliterated below.
    await fetch(`/api/transcribe?lang=${language === 'roman' ? 'ur' : language}&engine=${engine}`, {
      method: 'POST',
      body: audio,
    })
  );

  const started = Date.now();
  while (result.status !== 'completed') {
    if (result.status === 'error') throw new Error(result.error || 'Transcription failed.');
    if (Date.now() - started > MAX_WAIT_MS) {
      throw new Error('Transcription is taking too long. Please try again.');
    }
    onStatus('Transcribing…');
    await new Promise((r) => setTimeout(r, POLL_MS));
    result = await readJson(await fetch(`/api/transcribe?id=${encodeURIComponent(result.id)}`));
  }
  if (!result.words?.length) throw new Error('No speech was found in this file.');
  if (language !== 'roman') return result.words;

  onStatus('Converting to Roman Urdu…');
  const words: RawWordInput[] = result.words;
  const roman = await readJson(
    await fetch('/api/romanize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ words: words.map((w) => w.text) }),
    })
  );
  return words.map((w, i) => ({ ...w, text: roman.words[i] }));
}
