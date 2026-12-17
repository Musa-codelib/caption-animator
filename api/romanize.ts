// Converts Urdu-script words to Roman Urdu, one output word per input word so timings stay aligned.
// POST /api/romanize  { words: string[] }  -> { words: string[] }
// Uses gpt-oss-120b on Groq (same GROQ_API_KEY as Whisper, free tier).

const GROQ = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'openai/gpt-oss-120b';
const BATCH = 200; // words per LLM call; small batches keep the 1:1 mapping reliable
const MAX_WORDS = 6000;

declare const process: { env: Record<string, string | undefined> };

const SYSTEM = `You transliterate Urdu into Roman Urdu as Pakistanis write it on social media.
Input: a JSON array of words from a speech transcript.
Output: ONLY a JSON array of strings with exactly the same length and order, one output item per input item.
Rules:
- Transliterate each item on its own; never merge, split, drop, add or reorder items.
- Use common everyday spellings (e.g. "hai", "nahi", "kya", "acha", "bohat", "mein", "aap").
- English words written in Urdu script go back to normal English spelling (e.g. "ویڈیو" -> "video").
- Keep punctuation and numbers as they are; items already in Latin script stay unchanged.`;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function romanizeBatch(key: string, words: string[], attempt = 1): Promise<string[]> {
  const res = await fetch(GROQ, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      reasoning_effort: 'low', // simple task; keeps it fast
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: JSON.stringify(words) },
      ],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `Roman Urdu request failed (${res.status})`);

  const text: string = data.choices?.[0]?.message?.content ?? '';
  try {
    const out = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
    if (Array.isArray(out) && out.length === words.length && out.every((w) => typeof w === 'string')) {
      return out;
    }
  } catch {
    // fall through to retry
  }
  if (attempt < 2) return romanizeBatch(key, words, attempt + 1);
  throw new Error('Roman Urdu conversion did not line up with the words. Please try again.');
}

export async function POST(req: Request): Promise<Response> {
  try {
    const key = process.env.GROQ_API_KEY;
    if (!key) throw new Error('GROQ_API_KEY is not set on the server.');

    const body = await req.json().catch(() => null);
    const words = body?.words;
    if (
      !Array.isArray(words) ||
      words.length === 0 ||
      words.length > MAX_WORDS ||
      !words.every((w) => typeof w === 'string' && w.length <= 100)
    ) {
      return json({ error: 'Expected { words: string[] } with up to 6000 short words.' }, 400);
    }

    const batches: string[][] = [];
    for (let i = 0; i < words.length; i += BATCH) batches.push(words.slice(i, i + BATCH));
    const results = await Promise.all(batches.map((b) => romanizeBatch(key, b)));
    return json({ words: results.flat() });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Roman Urdu conversion failed.' }, 500);
  }
}
