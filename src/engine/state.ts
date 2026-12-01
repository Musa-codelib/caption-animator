/**
 * Pure time-to-caption state lookup.
 * Guarantees at most one visible chunk at any timestamp t.
 */

import { Chunk } from './core';
import { clamp } from './ease';
import { CaptionTemplate } from './templates';

export interface CaptionState {
  chunk: Chunk;
  chunkIndex: number;
  activeWordIndex: number;
  chunkProgress: number;
  elapsedInChunk: number;
  wordProgress: number;
  elapsedInWord: number;
}

export function getCaptionState(
  t: number,
  chunks: readonly Chunk[],
  template: CaptionTemplate
): CaptionState | null {
  if (!Number.isFinite(t) || chunks.length === 0) return null;

  const holdSec = Math.max(0, template.holdSec);

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    if (t < ch.start) {
      return null;
    }

    const nextStart = i + 1 < chunks.length ? chunks[i + 1].start : Infinity;
    const visibleEnd = Math.min(ch.end + holdSec, nextStart);

    if (t >= ch.start && t < visibleEnd) {
      let activeWordIndex = 0;
      for (let w = 0; w < ch.words.length; w++) {
        if (ch.words[w].start <= t) {
          activeWordIndex = w;
        } else {
          break;
        }
      }

      const activeWord = ch.words[activeWordIndex];
      const chunkDur = Math.max(0.001, ch.end - ch.start);
      const wordDur = Math.max(0.001, activeWord.end - activeWord.start);

      return {
        chunk: ch,
        chunkIndex: i,
        activeWordIndex,
        chunkProgress: clamp((t - ch.start) / chunkDur, 0, 1),
        elapsedInChunk: Math.max(0, t - ch.start),
        wordProgress: clamp((t - activeWord.start) / wordDur, 0, 1),
        elapsedInWord: Math.max(0, t - activeWord.start),
      };
    }
  }

  return null;
}
