/**
 * Core transcript normalization, SRT/JSON parsing, chunking, and keyword extraction.
 * Framework-free pure TypeScript.
 */

export interface RawWordInput {
  word?: string;
  text?: string;
  start: number;
  end: number;
}

export interface Word {
  id: string;
  text: string;
  bare: string;
  start: number;
  end: number;
  rtl: boolean;
}

export interface Chunk {
  id: string;
  start: number;
  end: number;
  words: Word[];
  rtl: boolean;
}

export interface ChunkOptions {
  maxWords: number;
  maxChars: number;
  maxGapSec: number;
  breakOnPunctuation: boolean;
  removePunctuation?: boolean;
  fillGaps?: boolean;
}

export interface NormalizedTranscript {
  words: Word[];
  duration: number;
}

export type DecorationType =
  | 'underline'
  | 'circle'
  | 'marker'
  | 'arrow'
  | 'strike'
  | 'dottedSwirl';

export interface KeywordConfig {
  /** Selective Word Styling (typography overrides: font, weight, italic, uppercase, scale, color) */
  wordStyleEnabled?: boolean;
  styleFontLatin?: string;
  styleFontWeight?: number;
  styleFontStyle?: 'normal' | 'italic';
  styleUppercase?: boolean;
  styleScale?: number;
  styleColor?: string;

  /** Selective Scribble Animation (hand-drawn strokes: underline, circle, marker, arrow, strike, dottedSwirl) */
  scribbleEnabled?: boolean;
  type: DecorationType;
  color: string;
  followTemplate?: boolean;
}

export type KeywordsMap = Record<string, KeywordConfig>;

export interface ParseResult {
  transcript: NormalizedTranscript;
  approximateTimings: boolean;
  format: 'array' | 'segments' | 'srt';
}

const ARABIC_SCRIPT_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

const PUNCTUATION_BREAK_RE = /[.?!؟،,;:۔…]$/;

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'we', 'you', 'i', 'it', 'that', 'this', 'these', 'those',
  'for', 'with', 'as', 'at', 'by', 'from', 'but', 'not', 'so', 'if', 'do', 'does',
  'did', 'can', 'could', 'will', 'would', 'should', 'just', 'my', 'your', 'our',
  'their', 'they', 'he', 'she', 'his', 'her', 'its', 'have', 'has', 'had', 'all',
  'what', 'when', 'where', 'who', 'how', 'why', 'into', 'out', 'up', 'down', 'no',
  'yes', 'about', 'than', 'then', 'there', 'here', 'also', 'only', 'very', 'more',
  // Common Arabic particles / short connectors
  'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'أن', 'إن', 'كان', 'كل', 'أو', 'و', 'لا', 'ما',
]);

export function containsArabicScript(text: string): boolean {
  return ARABIC_SCRIPT_RE.test(text);
}

export function toBareWord(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function extractRawWordList(input: unknown): { list: RawWordInput[]; format: 'array' | 'segments' } {
  if (Array.isArray(input)) {
    return { list: input as RawWordInput[], format: 'array' };
  }
  if (input && typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (Array.isArray(obj.segments)) {
      const collected: RawWordInput[] = [];
      for (const seg of obj.segments) {
        if (seg && typeof seg === 'object' && Array.isArray((seg as Record<string, unknown>).words)) {
          collected.push(...((seg as Record<string, unknown>).words as RawWordInput[]));
        }
      }
      return { list: collected, format: 'segments' };
    }
    if (Array.isArray(obj.words)) {
      return { list: obj.words as RawWordInput[], format: 'array' };
    }
  }
  throw new Error('Unrecognized transcript JSON. Expected an array of words or { segments: [{ words }] }.');
}

/**
 * Apply a spelling fix to one word: empty text deletes it, text with spaces splits it
 * into several words sharing the original time slot (weighted by length).
 */
export function editWordText(words: Word[], wordId: string, newText: string): Word[] {
  const idx = words.findIndex((w) => w.id === wordId);
  if (idx < 0) return words;
  const old = words[idx];
  const parts = newText.trim().split(/\s+/).filter(Boolean);
  const total = parts.reduce((n, p) => n + p.length, 0);
  let t = old.start;
  const replacement = parts.map((text, i) => {
    const end = i === parts.length - 1 ? old.end : t + ((old.end - old.start) * text.length) / total;
    const w: Word = {
      id: i === 0 ? old.id : `${old.id}_${i}_${Date.now().toString(36)}`,
      text,
      bare: toBareWord(text),
      start: t,
      end,
      rtl: containsArabicScript(text),
    };
    t = end;
    return w;
  });
  return [...words.slice(0, idx), ...replacement, ...words.slice(idx + 1)];
}

export const MIN_WORD_SEC = 0.05;

/**
 * Retime one word. Clamped between its neighbours so word order never changes
 * and timings never overlap; keeps at least MIN_WORD_SEC of duration.
 */
export function setWordTiming(words: Word[], wordId: string, start: number, end: number): Word[] {
  const idx = words.findIndex((w) => w.id === wordId);
  if (idx < 0 || !Number.isFinite(start) || !Number.isFinite(end)) return words;
  const lo = idx > 0 ? words[idx - 1].end : 0;
  const hi = idx < words.length - 1 ? words[idx + 1].start : Infinity;
  const s = Math.min(Math.max(start, lo), Math.max(lo, hi - MIN_WORD_SEC));
  const e = Math.min(Math.max(end, s + MIN_WORD_SEC), Math.max(s + MIN_WORD_SEC, hi));
  if (s === words[idx].start && e === words[idx].end) return words;
  const next = words.slice();
  next[idx] = { ...words[idx], start: s, end: e };
  return next;
}

/**
 * Carry per-chunk position overrides across a re-chunk: each new chunk inherits the
 * override of the old chunk that holds most of its words (word ids survive edits).
 */
export function remapChunkOverrides<T>(
  oldChunks: Chunk[],
  newChunks: Chunk[],
  overrides: Record<string, T> | undefined
): Record<string, T> | undefined {
  if (!overrides || Object.keys(overrides).length === 0) return overrides;
  const oldChunkOfWord = new Map<string, string>();
  for (const c of oldChunks) for (const w of c.words) oldChunkOfWord.set(w.id, c.id);
  const result: Record<string, T> = {};
  for (const c of newChunks) {
    const votes = new Map<string, number>();
    for (const w of c.words) {
      const from = oldChunkOfWord.get(w.id);
      if (from) votes.set(from, (votes.get(from) ?? 0) + 1);
    }
    let best: string | null = null;
    let bestVotes = 0;
    for (const [id, n] of votes) {
      if (n > bestVotes) {
        best = id;
        bestVotes = n;
      }
    }
    if (best && overrides[best]) result[c.id] = overrides[best];
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** Serialize words back to the JSON format the transcript box accepts. */
export function wordsToRawInput(words: Word[]): string {
  return JSON.stringify(words.map((w) => ({ word: w.text, start: w.start, end: w.end })), null, 2);
}

export function normalize(input: unknown): NormalizedTranscript {
  const { list } = extractRawWordList(input);
  const words: Word[] = [];
  let prevEnd: number | null = null;

  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const rawText = typeof raw.text === 'string' ? raw.text : typeof raw.word === 'string' ? raw.word : '';
    const text = rawText.trim();
    if (!text) continue;

    let start = Number(raw.start);
    let end = Number(raw.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;

    if (start < 0) start = 0;
    if (end <= start) end = start + 0.05;
    if (prevEnd !== null && start < prevEnd) {
      start = prevEnd;
    }
    if (end <= start) {
      end = start + 0.05;
    }

    const id = `w_${words.length}`;
    words.push({
      id,
      text,
      bare: toBareWord(text),
      start,
      end,
      rtl: containsArabicScript(text),
    });
    prevEnd = end;
  }

  const duration = words.length > 0 ? words[words.length - 1].end : 0;
  return { words, duration };
}

function parseSrtTimestamp(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length !== 3) return NaN;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  const seconds = Number(parts[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) return NaN;
  return hours * 3600 + minutes * 60 + seconds;
}

export function parseSrt(srtText: string): NormalizedTranscript {
  const normalized = srtText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return { words: [], duration: 0 };

  const blocks = normalized.split(/\n{2,}/);
  const rawWords: RawWordInput[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx === -1) continue;

    const [startStr, endStrRaw] = lines[timingIdx].split('-->');
    if (!startStr || !endStrRaw) continue;
    const endStr = endStrRaw.trim().split(/\s+/)[0];

    const cueStart = parseSrtTimestamp(startStr);
    const cueEnd = parseSrtTimestamp(endStr);
    if (!Number.isFinite(cueStart) || !Number.isFinite(cueEnd)) continue;

    const effectiveEnd = cueEnd > cueStart ? cueEnd : cueStart + 0.25;
    const bodyText = lines
      .slice(timingIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\{[^}]+\}/g, '')
      .trim();

    const tokens = bodyText.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;

    const step = (effectiveEnd - cueStart) / tokens.length;
    for (let i = 0; i < tokens.length; i++) {
      rawWords.push({
        text: tokens[i],
        start: cueStart + i * step,
        end: cueStart + (i + 1) * step,
      });
    }
  }

  return normalize(rawWords);
}

export function parseTranscriptInput(rawText: string): ParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { transcript: { words: [], duration: 0 }, approximateTimings: false, format: 'array' };
  }

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const { format } = extractRawWordList(parsed);
    const transcript = normalize(parsed);
    return { transcript, approximateTimings: false, format };
  }

  if (trimmed.includes('-->')) {
    const transcript = parseSrt(trimmed);
    if (transcript.words.length === 0) {
      throw new Error('No valid subtitle cues found in SRT input.');
    }
    return { transcript, approximateTimings: true, format: 'srt' };
  }

  // Fallback: try JSON parse so clear syntax errors surface
  const parsed = JSON.parse(trimmed);
  const { format } = extractRawWordList(parsed);
  return { transcript: normalize(parsed), approximateTimings: false, format };
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = {
  maxWords: 3,
  maxChars: 24,
  maxGapSec: 0.6,
  breakOnPunctuation: true,
  removePunctuation: false,
  fillGaps: false,
};

/**
 * Strips punctuation characters from caption text while preserving letters
 * (including Arabic diacritics \p{M}), digits, and internal apostrophes (e.g. "don't").
 */
export function stripPunctuationText(text: string): string {
  return text
    .replace(/[^\p{L}\p{M}\p{N}'’\s]/gu, '')
    .replace(/(^['’]+|['’]+$)/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function removePunctuationFromWords(words: readonly Word[]): Word[] {
  const result: Word[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const cleaned = stripPunctuationText(w.text);
    if (!cleaned) continue;
    result.push({
      ...w,
      text: cleaned,
      bare: toBareWord(cleaned),
      rtl: containsArabicScript(cleaned),
    });
  }
  return result;
}

export function fillTimestampGaps(words: readonly Word[]): Word[] {
  if (words.length <= 1) return words.map((w) => ({ ...w }));
  const result: Word[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = i + 1 < words.length ? words[i + 1] : null;
    const nextEnd = next && next.start > w.end ? next.start : w.end;
    result.push({
      ...w,
      end: nextEnd,
    });
  }
  return result;
}

export function fillChunkTimestampGaps(chunks: readonly Chunk[]): Chunk[] {
  if (chunks.length === 0) return [];
  const flat: Word[] = [];
  for (const ch of chunks) {
    for (const w of ch.words) flat.push(w);
  }
  const filledFlat = fillTimestampGaps(flat);
  let cursor = 0;
  return chunks.map((ch) => {
    const wordsSlice = filledFlat.slice(cursor, cursor + ch.words.length);
    cursor += ch.words.length;
    return {
      ...ch,
      start: wordsSlice[0]?.start ?? ch.start,
      end: wordsSlice[wordsSlice.length - 1]?.end ?? ch.end,
      words: wordsSlice,
    };
  });
}

export function chunk(
  words: readonly Word[],
  partialOptions?: Partial<ChunkOptions>
): Chunk[] {
  const opts: ChunkOptions = { ...DEFAULT_CHUNK_OPTIONS, ...partialOptions };
  const maxWords = Math.max(1, Math.round(opts.maxWords));
  const maxChars = Math.max(1, Math.round(opts.maxChars));
  const maxGapSec = Math.max(0.05, opts.maxGapSec);

  if (words.length === 0) return [];

  const chunks: Chunk[] = [];
  let bucket: Word[] = [];
  let bucketChars = 0;
  let lastRawText = '';

  const flush = () => {
    if (bucket.length === 0) return;
    let rtlCount = 0;
    for (let i = 0; i < bucket.length; i++) {
      if (bucket[i].rtl) rtlCount++;
    }
    const rtl =
      rtlCount * 2 > bucket.length ||
      (rtlCount * 2 === bucket.length && bucket[0].rtl);

    chunks.push({
      id: `c_${chunks.length}`,
      start: bucket[0].start,
      end: bucket[bucket.length - 1].end,
      words: bucket.slice(),
      rtl,
    });
    bucket = [];
    bucketChars = 0;
    lastRawText = '';
  };

  for (let i = 0; i < words.length; i++) {
    const rawWord = words[i];
    const displayWord = opts.removePunctuation
      ? (() => {
          const cleaned = stripPunctuationText(rawWord.text);
          if (!cleaned) return null;
          return {
            ...rawWord,
            text: cleaned,
            bare: toBareWord(cleaned),
            rtl: containsArabicScript(cleaned),
          };
        })()
      : rawWord;

    if (!displayWord) {
      continue;
    }

    if (bucket.length === 0) {
      bucket.push(displayWord);
      bucketChars = displayWord.text.length;
      lastRawText = rawWord.text;
      continue;
    }

    const prev = bucket[bucket.length - 1];
    const nextChars = bucketChars + 1 + displayWord.text.length;
    const gap = displayWord.start - prev.end;
    const hitPunctuation =
      opts.breakOnPunctuation && PUNCTUATION_BREAK_RE.test(lastRawText);

    if (
      bucket.length >= maxWords ||
      nextChars > maxChars ||
      gap > maxGapSec ||
      hitPunctuation
    ) {
      flush();
      bucket.push(displayWord);
      bucketChars = displayWord.text.length;
    } else {
      bucket.push(displayWord);
      bucketChars = nextChars;
    }
    lastRawText = rawWord.text;
  }

  flush();
  return opts.fillGaps ? fillChunkTimestampGaps(chunks) : chunks;
}

export function autoPickKeywords(
  chunks: readonly Chunk[],
  defaultType: DecorationType = 'underline',
  defaultColor = '#F59E0B',
  followTemplate = true,
  options?: { wordStyleEnabled?: boolean; scribbleEnabled?: boolean }
): KeywordsMap {
  const result: KeywordsMap = {};
  const wordStyleEnabled = options?.wordStyleEnabled ?? true;
  const scribbleEnabled = options?.scribbleEnabled ?? true;

  for (const ch of chunks) {
    let bestWord: Word | null = null;
    let bestScore = -1;

    for (const w of ch.words) {
      const bare = w.bare;
      if (!bare) continue;
      if (STOPWORDS.has(bare)) continue;

      const hasDigit = /\d/.test(bare);
      if (!hasDigit && bare.length < 3) continue;

      const score = bare.length + (hasDigit ? 5 : 0) + (/[!?]$/.test(w.text) ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestWord = w;
      }
    }

    if (bestWord) {
      result[bestWord.id] = {
        wordStyleEnabled,
        scribbleEnabled,
        type: defaultType,
        color: defaultColor,
        followTemplate,
      };
    }
  }

  return result;
}
