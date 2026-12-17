// Serverless proxy to AssemblyAI / Whisper (Groq) so API keys never reach the browser.
// POST /api/transcribe?lang=ur|en|auto&engine=assembly|whisper  (body: audio bytes)
//      -> AssemblyAI: { id } to poll;  Whisper (Groq): { status: "completed", words }
// GET  /api/transcribe?id=<id>                                -> { status, words?, error? }
// Runs as a Vercel function in production and via the dev plugin in vite.config.ts locally.

const API = 'https://api.assemblyai.com/v2';
const GROQ = 'https://api.groq.com/openai/v1/audio/transcriptions';
const LANGS = new Set(['ur', 'en', 'auto']);
const ENGINES = new Set(['assembly', 'whisper']);

declare const process: { env: Record<string, string | undefined> };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function apiKey(): string {
  const key = process.env.ASSEMBLYAI_API_KEY;
  if (!key) throw new Error('ASSEMBLYAI_API_KEY is not set on the server.');
  return key;
}

async function assembly(path: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: apiKey(), ...(init.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `AssemblyAI request failed (${res.status})`);
  return data;
}

/** Whisper large-v3 on Groq: synchronous, returns word timings in seconds. */
async function whisper(audio: ArrayBuffer, lang: string, type: string | null) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('GROQ_API_KEY is not set on the server.');

  const isWav = type?.includes('wav') ?? false;
  const form = new FormData();
  // Groq detects the format from the file name, so it must match the bytes.
  form.append('file', new Blob([audio], { type: type ?? 'audio/webm' }), isWav ? 'audio.wav' : 'audio.webm');
  form.append('model', 'whisper-large-v3');
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  if (lang !== 'auto') form.append('language', lang);

  const res = await fetch(GROQ, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `Whisper request failed (${res.status})`);
  return (data.words ?? []).map((w: { word: string; start: number; end: number }) => ({
    text: w.word,
    start: w.start,
    end: w.end,
  }));
}

export async function POST(req: Request): Promise<Response> {
  try {
    const lang = new URL(req.url).searchParams.get('lang') ?? 'ur';
    if (!LANGS.has(lang)) return json({ error: 'Unsupported language.' }, 400);

    const engine = new URL(req.url).searchParams.get('engine') ?? 'whisper';
    if (!ENGINES.has(engine)) return json({ error: 'Unsupported engine.' }, 400);

    const audio = await req.arrayBuffer();
    if (audio.byteLength === 0) return json({ error: 'No audio received.' }, 400);

    if (engine === 'whisper') {
      const words = await whisper(audio, lang, req.headers.get('content-type'));
      return json({ status: 'completed', words });
    }

    const { upload_url } = await assembly('/upload', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: audio,
    });

    const { id } = await assembly('/transcript', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        audio_url: upload_url,
        // Newest model first; universal-2 covers languages the first one lacks.
        speech_models: ['assemblyai-stt-3-7', 'universal-2'],
        ...(lang === 'auto' ? { language_detection: true } : { language_code: lang }),
      }),
    });
    return json({ id });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Transcription failed.' }, 500);
  }
}

export async function GET(req: Request): Promise<Response> {
  try {
    const id = new URL(req.url).searchParams.get('id') ?? '';
    if (!/^[\w-]{1,64}$/.test(id)) return json({ error: 'Invalid id.' }, 400);

    const t = await assembly(`/transcript/${id}`);
    if (t.status === 'error') return json({ status: 'error', error: t.error });
    if (t.status !== 'completed') return json({ status: t.status });

    // AssemblyAI gives milliseconds; the caption engine works in seconds.
    const words = (t.words ?? []).map((w: { text: string; start: number; end: number }) => ({
      text: w.text,
      start: w.start / 1000,
      end: w.end / 1000,
    }));
    return json({ status: 'completed', words });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Transcription failed.' }, 500);
  }
}
