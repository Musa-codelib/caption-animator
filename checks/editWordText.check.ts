import assert from 'node:assert';
import { chunk, editWordText, MIN_WORD_SEC, normalize, remapChunkOverrides, setWordTiming, wordsToRawInput } from '../src/engine/core.ts';
const { words } = normalize([{ word: 'gona', start: 0, end: 1 }, { word: 'um', start: 1, end: 1.5 }, { word: 'کریں', start: 1.5, end: 2 }]);
const split = editWordText(words, 'w_0', ' going  to ');
assert.deepEqual(split.map((w) => w.text), ['going', 'to', 'um', 'کریں']);
assert.equal(split[0].start, 0); assert.equal(split[1].end, 1);
assert.ok(Math.abs(split[0].end - 5 / 7) < 1e-9);
assert.equal(new Set(split.map((w) => w.id)).size, 4);
const del = editWordText(split, 'w_1', '   ');
assert.deepEqual(del.map((w) => w.text), ['going', 'to', 'کریں']);
const fix = editWordText(del, 'w_2', 'کرینگے');
assert.equal(fix[2].rtl, true); assert.equal(fix[2].start, 1.5);
assert.deepEqual(normalize(JSON.parse(wordsToRawInput(fix))).words.map((w) => w.text), ['going', 'to', 'کرینگے']);
console.log('ok');

// Timing: clamped to neighbours, order preserved, min duration kept.
{
  const { words } = normalize([
    { word: 'a', start: 0, end: 1 },
    { word: 'b', start: 1.2, end: 2 },
    { word: 'c', start: 2.5, end: 3 },
  ]);
  const t = setWordTiming(words, 'w_1', 1.1, 2.2);
  assert.deepEqual([t[1].start, t[1].end], [1.1, 2.2]);
  const c = setWordTiming(words, 'w_1', 0.5, 9);
  assert.deepEqual([c[1].start, c[1].end], [1, 2.5]);
  const inv = setWordTiming(words, 'w_1', 1.8, 1.5);
  assert.ok(inv[1].end - inv[1].start >= MIN_WORD_SEC - 1e-9);
  assert.equal(setWordTiming(words, 'w_1', 1.2, 2), words); // no-op keeps identity
}

// Chunk overrides follow their words after a delete reflows chunk boundaries.
{
  const raw = [0, 1, 2, 3, 4, 5].map((i) => ({ word: `x${i}`, start: i, end: i + 0.9 }));
  const { words } = normalize(raw);
  const opts = { maxWords: 3, maxChars: 99, maxGapSec: 5 };
  const before = chunk(words, opts);
  assert.equal(before.length, 2);
  const after = chunk(editWordText(words, 'w_0', ''), opts); // [x1 x2 x3] [x4 x5]
  const map = remapChunkOverrides(before, after, { [before[1].id]: { yFrac: 0.2 } });
  assert.deepEqual(map, { [after[1].id]: { yFrac: 0.2 } });
  assert.equal(remapChunkOverrides(before, after, undefined), undefined);
}
console.log('ok timing + remap');
