/**
 * Strict Canvas 2D text measurement and layout engine.
 * - Measures exact painted strings with matching font, style, size, and per-word direction.
 * - Supports per-word keywordStyle overrides and editorialStagger 3-tier layout.
 * - Shrinks integer font size (never ctx.scale) until chunk fits within margins.
 * - Reserves room for active-word scale-up, rise offset, and activeBox padding.
 */

import { Chunk, ChunkOptions, KeywordsMap, Word } from './core';
import { clamp, easeOutCubic } from './ease';
import { CaptionState, getCaptionState } from './state';
import { CaptionTemplate, getPeakWordScale } from './templates';

export type CanvasCtx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface ResolvedWordStyle {
  emphasized: boolean;
  fontLatin: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  uppercase: boolean;
  scale: number;
  fill: string;
  fillGradient?: { top: string; bottom: string };
  glow?: { color: string; blur: number };
}

export interface WordLayout {
  word: Word;
  wordIndex: number;
  paintedText: string;
  font: string;
  fontSize: number;
  cx: number;
  cy: number;
  textW: number;
  textH: number;
  ascent: number;
  descent: number;
  strokeWidthPx: number;
  inkW: number;
  inkH: number;
  reservedW: number;
  reservedH: number;
  lineIndex: number;
  letterSpacingPx: number;
  resolvedStyle: ResolvedWordStyle;
}

export interface ChunkLayout {
  fontSize: number;
  lineHeight: number;
  marginLeft: number;
  marginRight: number;
  allowedWidth: number;
  centerX: number;
  centerY: number;
  blockTop: number;
  blockBottom: number;
  words: WordLayout[];
}

export interface RectBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export interface LayoutFailure {
  chunkId: string;
  wordId: string;
  wordText: string;
  maxWords: number;
  t: number;
  reason: string;
}

export interface LayoutSelfTestReport {
  totalChecks: number;
  failureCount: number;
  firstFailures: LayoutFailure[];
}

export function resolveWordStyle(
  word: Word,
  wordIndex: number,
  template: CaptionTemplate,
  keywords?: KeywordsMap
): ResolvedWordStyle {
  const kwRule = template.keywordStyle;
  const kwConfig = keywords?.[word.id];

  const explicitlyDisabled = kwConfig?.wordStyleEnabled === false;
  const wordStyleActive = Boolean(kwConfig && (kwConfig.wordStyleEnabled ?? true));
  const hasPerWordOverride = Boolean(
    wordStyleActive &&
      kwConfig &&
      (kwConfig.styleColor !== undefined ||
        kwConfig.styleFontLatin !== undefined ||
        kwConfig.styleScale !== undefined ||
        kwConfig.styleFontStyle !== undefined ||
        kwConfig.styleUppercase !== undefined)
  );

  let emphasized = false;
  if (!explicitlyDisabled) {
    if (kwRule?.enabled) {
      if (kwRule.applyTo === 'firstWord') {
        emphasized = wordIndex === 0 || hasPerWordOverride;
      } else {
        emphasized = wordStyleActive;
      }
    } else if (hasPerWordOverride) {
      emphasized = true;
    }
  }

  if (emphasized) {
    const ruleBase = kwRule?.enabled ? kwRule : undefined;
    return {
      emphasized: true,
      fontLatin: kwConfig?.styleFontLatin ?? ruleBase?.fontLatin ?? template.fontLatin,
      fontWeight: kwConfig?.styleFontWeight ?? ruleBase?.fontWeight ?? template.fontWeight,
      fontStyle:
        kwConfig?.styleFontStyle ?? ruleBase?.fontStyle ?? template.fontStyle ?? 'normal',
      uppercase: kwConfig?.styleUppercase ?? ruleBase?.uppercase ?? template.uppercase,
      scale: Math.max(0.6, kwConfig?.styleScale ?? ruleBase?.scale ?? 1),
      fill: kwConfig?.styleColor ?? ruleBase?.fill ?? template.activeFill,
      fillGradient: kwConfig?.styleColor ? undefined : ruleBase?.fillGradient,
      glow: ruleBase?.glow ?? template.glow,
    };
  }

  return {
    emphasized: false,
    fontLatin: template.fontLatin,
    fontWeight: template.fontWeight,
    fontStyle: template.fontStyle ?? 'normal',
    uppercase: template.uppercase,
    scale: 1,
    fill: template.fill,
    fillGradient: template.fillGradient,
    glow: template.glow,
  };
}

export function buildWordFontString(
  word: Word,
  template: CaptionTemplate,
  fontSize: number,
  style?: ResolvedWordStyle
): string {
  const family = word.rtl ? template.fontRtl : (style?.fontLatin ?? template.fontLatin);
  const weight = word.rtl ? template.fontRtlWeight : (style?.fontWeight ?? template.fontWeight);
  const fStyle = word.rtl ? 'normal' : (style?.fontStyle ?? template.fontStyle ?? 'normal');
  const prefix = fStyle === 'italic' ? 'italic ' : '';
  return `${prefix}${weight} ${fontSize}px "${family}", sans-serif`;
}

export function getPaintedText(
  word: Word,
  template: CaptionTemplate,
  style?: ResolvedWordStyle
): string {
  const upper = style ? style.uppercase : template.uppercase;
  if (upper && !word.rtl) {
    return word.text.toUpperCase();
  }
  return word.text;
}

export function applyCanvasLetterSpacing(ctx: CanvasCtx2D, px: number): void {
  const anyCtx = ctx as CanvasCtx2D & { letterSpacing?: string };
  if ('letterSpacing' in anyCtx) {
    anyCtx.letterSpacing = `${px.toFixed(2)}px`;
  }
}

interface MeasuredCandidate {
  word: Word;
  wordIndex: number;
  paintedText: string;
  font: string;
  wordFontSize: number;
  textW: number;
  textH: number;
  ascent: number;
  descent: number;
  strokeWidthPx: number;
  inkW: number;
  inkH: number;
  reservedW: number;
  reservedH: number;
  letterSpacingPx: number;
  resolvedStyle: ResolvedWordStyle;
}

function measureWordAtSize(
  ctx: CanvasCtx2D,
  word: Word,
  wordIndex: number,
  baseFontSize: number,
  template: CaptionTemplate,
  peakScale: number,
  keywords?: KeywordsMap
): MeasuredCandidate {
  const resolvedStyle = resolveWordStyle(word, wordIndex, template, keywords);
  const wordFontSize = Math.max(10, Math.round(baseFontSize * resolvedStyle.scale));
  const paintedText = getPaintedText(word, template, resolvedStyle);
  const font = buildWordFontString(word, template, wordFontSize, resolvedStyle);
  const letterSpacingPx = word.rtl ? 0 : template.letterSpacingEm * wordFontSize;
  const strokeWidthPx =
    template.strokeWidthEm > 0 ? template.strokeWidthEm * wordFontSize : 0;
  const boxPadX = template.activeBox.enabled
    ? template.activeBox.paddingEm * wordFontSize * 2
    : 0;
  const boxPadY = template.activeBox.enabled
    ? template.activeBox.paddingEm * wordFontSize * 1.4
    : 0;

  ctx.save();
  ctx.font = font;
  ctx.direction = word.rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  applyCanvasLetterSpacing(ctx, letterSpacingPx);

  const m = ctx.measureText(paintedText);
  ctx.restore();

  const bboxW = (m.actualBoundingBoxLeft ?? 0) + (m.actualBoundingBoxRight ?? 0);
  const textW = Math.max(m.width, bboxW);
  const ascent = m.actualBoundingBoxAscent || wordFontSize * 0.78;
  const descent = m.actualBoundingBoxDescent || wordFontSize * 0.24;
  const textH = Math.max(wordFontSize * 0.9, ascent + descent);

  const inkW = textW + strokeWidthPx + boxPadX;
  const inkH = textH + strokeWidthPx + boxPadY;

  return {
    word,
    wordIndex,
    paintedText,
    font,
    wordFontSize,
    textW,
    textH,
    ascent,
    descent,
    strokeWidthPx,
    inkW,
    inkH,
    reservedW: inkW * peakScale,
    reservedH: inkH * peakScale,
    letterSpacingPx,
    resolvedStyle,
  };
}

interface TierLine {
  items: MeasuredCandidate[];
  role: 'center' | 'topStagger' | 'botStagger';
}

function wrapIntoLines(
  items: MeasuredCandidate[],
  gapPx: number,
  allowedWidth: number,
  maxLines: number
): TierLine[] | null {
  if (items.length === 0) return [];

  const lines: TierLine[] = [];
  let currentLine: MeasuredCandidate[] = [];
  let currentWidth = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.reservedW > allowedWidth) {
      return null;
    }

    if (currentLine.length === 0) {
      currentLine.push(item);
      currentWidth = item.reservedW;
      continue;
    }

    const nextWidth = currentWidth + gapPx + item.reservedW;
    if (nextWidth <= allowedWidth) {
      currentLine.push(item);
      currentWidth = nextWidth;
    } else {
      lines.push({ items: currentLine, role: 'center' });
      if (lines.length >= maxLines) {
        return null;
      }
      currentLine = [item];
      currentWidth = item.reservedW;
    }
  }

  if (currentLine.length > 0) {
    lines.push({ items: currentLine, role: 'center' });
  }

  if (lines.length > maxLines) {
    return null;
  }

  return lines;
}

function buildEditorialStaggerLines(
  items: MeasuredCandidate[],
  gapPx: number,
  allowedWidth: number,
  maxLines: number
): TierLine[] | null {
  const firstHeroIdx = items.findIndex((it) => it.resolvedStyle.emphasized);
  if (firstHeroIdx === -1) {
    return wrapIntoLines(items, gapPx, allowedWidth, maxLines);
  }

  let lastHeroIdx = firstHeroIdx;
  for (let i = firstHeroIdx + 1; i < items.length; i++) {
    if (items[i].resolvedStyle.emphasized) {
      lastHeroIdx = i;
    } else {
      break;
    }
  }

  const before = items.slice(0, firstHeroIdx);
  const hero = items.slice(firstHeroIdx, lastHeroIdx + 1);
  const after = items.slice(lastHeroIdx + 1);

  const lines: TierLine[] = [];
  if (before.length > 0) {
    const wrappedBefore = wrapIntoLines(before, gapPx, allowedWidth, 2);
    if (!wrappedBefore) return null;
    for (const l of wrappedBefore) {
      lines.push({ items: l.items, role: 'topStagger' });
    }
  }

  const wrappedHero = wrapIntoLines(hero, gapPx, allowedWidth, 2);
  if (!wrappedHero) return null;
  for (const l of wrappedHero) {
    lines.push({ items: l.items, role: 'center' });
  }

  if (after.length > 0) {
    const wrappedAfter = wrapIntoLines(after, gapPx, allowedWidth, 2);
    if (!wrappedAfter) return null;
    for (const l of wrappedAfter) {
      lines.push({ items: l.items, role: 'botStagger' });
    }
  }

  return lines;
}

export function layoutChunk(
  ctx: CanvasCtx2D,
  W: number,
  H: number,
  chunk: Chunk,
  template: CaptionTemplate,
  keywords?: KeywordsMap
): ChunkLayout {
  const marginLeft = W * 0.03;
  const marginRight = W * 0.97;
  const safeSpan = marginRight - marginLeft;
  const allowedWidth = Math.min(safeSpan, Math.max(W * 0.2, template.maxWidthFrac * W));

  const scaleFactor = W / 1080;
  const startFontSize = Math.max(12, Math.round(template.fontSize * scaleFactor));
  const peakScale = getPeakWordScale(template);
  const effectiveMaxLines = chunk.rtl
    ? Math.max(2, template.maxLinesRtl ?? template.maxLines)
    : Math.max(1, template.maxLines);

  let chosenSize = startFontSize;
  let chosenLines: TierLine[] | null = null;
  let chosenGap = Math.max(2, template.wordGapEm * startFontSize);

  const useStagger = template.layoutMode === 'editorialStagger';

  for (let fs = startFontSize; fs >= 12; fs--) {
    const gapPx = Math.max(2, template.wordGapEm * fs);
    const measured = chunk.words.map((w, idx) =>
      measureWordAtSize(ctx, w, idx, fs, template, peakScale, keywords)
    );
    const wrapped = useStagger
      ? buildEditorialStaggerLines(measured, gapPx, allowedWidth, effectiveMaxLines)
      : wrapIntoLines(measured, gapPx, allowedWidth, effectiveMaxLines);
    if (wrapped !== null) {
      chosenSize = fs;
      chosenLines = wrapped;
      chosenGap = gapPx;
      break;
    }
  }

  if (!chosenLines) {
    chosenSize = 12;
    chosenGap = Math.max(2, template.wordGapEm * 12);
    const measured = chunk.words.map((w, idx) =>
      measureWordAtSize(ctx, w, idx, 12, template, peakScale, keywords)
    );
    chosenLines = [{ items: measured, role: 'center' }];
  }

  // Compute per-line heights (supporting mixed-scale editorial lines cleanly)
  const lineWidths: number[] = [];
  const lineHeights: number[] = [];
  let maxHeroWidth = 0;

  for (const tierLine of chosenLines) {
    let lw = 0;
    let maxH = 12;
    let maxFs = 12;
    for (let j = 0; j < tierLine.items.length; j++) {
      const it = tierLine.items[j];
      lw += it.reservedW;
      if (j > 0) lw += chosenGap;
      if (it.reservedH > maxH) maxH = it.reservedH;
      if (it.wordFontSize > maxFs) maxFs = it.wordFontSize;
    }
    lineWidths.push(lw);
    if (tierLine.role === 'center' && lw > maxHeroWidth) {
      maxHeroWidth = lw;
    }
    const isSupportingStagger = useStagger && tierLine.role !== 'center';
    const minLineH = chunk.rtl
      ? maxFs * (isSupportingStagger ? 1.45 : 1.55)
      : maxFs * (isSupportingStagger ? 1.02 : 1.16);
    const extraPad = isSupportingStagger ? 3 : Math.max(4, maxFs * 0.1);
    lineHeights.push(Math.max(minLineH, maxH + extraPad));
  }

  const totalBlockH = lineHeights.reduce((a, b) => a + b, 0);
  const risePad =
    template.wordAnim.type === 'riseFade' ? 24 * scaleFactor : 0;
  const safeTop = H * 0.03;
  const safeBottom = H * 0.97 - risePad;
  const minCenterY = safeTop + totalBlockH / 2;
  const maxCenterY = safeBottom - totalBlockH / 2;
  const posOverride = template.chunkPositions?.[chunk.id];
  const desiredYFrac = posOverride?.yFrac ?? template.yFrac;
  const desiredXFrac = posOverride?.xFrac ?? template.xFrac ?? 0.5;
  const desiredCenterY = desiredYFrac * H;
  const centerY =
    minCenterY <= maxCenterY
      ? clamp(desiredCenterY, minCenterY, maxCenterY)
      : H / 2;

  const maxLineW = lineWidths.length > 0 ? Math.max(...lineWidths) : 0;
  const minCenterX = marginLeft + maxLineW / 2;
  const maxCenterX = marginRight - maxLineW / 2;
  const chunkCenterX =
    minCenterX <= maxCenterX
      ? clamp(desiredXFrac * W, minCenterX, maxCenterX)
      : W / 2;

  const blockTop = centerY - totalBlockH / 2;
  const wordLayouts: WordLayout[] = new Array(chunk.words.length);

  let yCursor = blockTop;
  const heroSpanW = maxHeroWidth > 0 ? maxHeroWidth : allowedWidth * 0.56;
  const staggerAlign = template.staggerAlign ?? 'split';

  for (let lineIdx = 0; lineIdx < chosenLines.length; lineIdx++) {
    const tierLine = chosenLines[lineIdx];
    const lh = lineHeights[lineIdx];
    const lineCenterY = yCursor + lh / 2;
    yCursor += lh;

    const lineWidth = lineWidths[lineIdx];

    let lineLeft = chunkCenterX - lineWidth / 2;
    if (tierLine.role === 'topStagger') {
      const alignRight =
        staggerAlign === 'topRight' || (staggerAlign === 'split' && chunk.rtl);
      const targetAnchor = alignRight
        ? chunkCenterX + heroSpanW / 2 - lineWidth
        : chunkCenterX - heroSpanW / 2;
      lineLeft = clamp(targetAnchor, marginLeft, marginRight - lineWidth);
    } else if (tierLine.role === 'botStagger') {
      const alignLeft =
        staggerAlign === 'topLeft' || (staggerAlign === 'split' && chunk.rtl);
      const targetAnchor = alignLeft
        ? chunkCenterX - heroSpanW / 2
        : chunkCenterX + heroSpanW / 2 - lineWidth;
      lineLeft = clamp(targetAnchor, marginLeft, marginRight - lineWidth);
    }

    const lineRight = lineLeft + lineWidth;

    if (chunk.rtl) {
      let cursorRight = lineRight;
      for (let j = 0; j < tierLine.items.length; j++) {
        const item = tierLine.items[j];
        const cx = cursorRight - item.reservedW / 2;
        wordLayouts[item.wordIndex] = {
          ...item,
          fontSize: item.wordFontSize,
          cx,
          cy: lineCenterY,
          lineIndex: lineIdx,
        };
        cursorRight -= item.reservedW + chosenGap;
      }
    } else {
      let cursorLeft = lineLeft;
      for (let j = 0; j < tierLine.items.length; j++) {
        const item = tierLine.items[j];
        const cx = cursorLeft + item.reservedW / 2;
        wordLayouts[item.wordIndex] = {
          ...item,
          fontSize: item.wordFontSize,
          cx,
          cy: lineCenterY,
          lineIndex: lineIdx,
        };
        cursorLeft += item.reservedW + chosenGap;
      }
    }
  }

  return {
    fontSize: chosenSize,
    lineHeight: lineHeights[0] ?? chosenSize * 1.2,
    marginLeft,
    marginRight,
    allowedWidth,
    centerX: chunkCenterX,
    centerY,
    blockTop,
    blockBottom: blockTop + totalBlockH,
    words: wordLayouts,
  };
}

export function getWordBoxAtScale(
  wl: WordLayout,
  scale: number,
  offsetY = 0
): RectBox {
  const width = wl.inkW * scale;
  const height = wl.inkH * scale;
  const cy = wl.cy + offsetY;
  return {
    left: wl.cx - width / 2,
    right: wl.cx + width / 2,
    top: cy - height / 2,
    bottom: cy + height / 2,
    width,
    height,
    cx: wl.cx,
    cy,
  };
}

export function boxesOverlap(a: RectBox, b: RectBox, epsilon = 0.25): boolean {
  return (
    a.left < b.right - epsilon &&
    a.right > b.left + epsilon &&
    a.top < b.bottom - epsilon &&
    a.bottom > b.top + epsilon
  );
}

export function computeWordScale(
  state: CaptionState,
  wordIndex: number,
  template: CaptionTemplate,
  t?: number
): number {
  const { type, sec, activeScale } = template.wordAnim;
  if (type === 'blurFade') {
    const word = state.chunk.words[wordIndex];
    const elapsed = t !== undefined ? Math.max(0, t - word.start) : state.elapsedInWord;
    const p = sec <= 0 ? 1 : clamp(elapsed / sec, 0, 1);
    return 1 + 0.06 * (1 - easeOutCubic(p));
  }
  if (wordIndex !== state.activeWordIndex) return 1;
  if (type === 'colorOnly' || type === 'typewriter' || type === 'riseFade' || type === 'charFade') {
    return 1;
  }
  const p = sec <= 0 ? 1 : clamp(state.elapsedInWord / sec, 0, 1);
  if (type === 'bounce') {
    const c3 = 3.4;
    const x = clamp(p, 0, 1);
    const eased =
      x === 0 ? 0 : x === 1 ? 1 : 1 + c3 * Math.pow(x - 1, 3) + 2.4 * Math.pow(x - 1, 2);
    return 1 + (activeScale - 1) * eased;
  }
  const eased = easeOutCubic(p);
  return 1 + (activeScale - 1) * eased;
}

export function computeWordOffsetY(
  word: Word,
  template: CaptionTemplate,
  t: number,
  scaleFactor: number
): number {
  if (template.wordAnim.type !== 'riseFade') return 0;
  const sec = template.wordAnim.sec;
  const elapsed = Math.max(0, t - word.start);
  const p = sec <= 0 ? 1 : clamp(elapsed / sec, 0, 1);
  return (1 - easeOutCubic(p)) * 22 * scaleFactor;
}

/**
 * Self-test: lays out and inspects every chunk at every word start time
 * for maxWords 1..6 and checks for overlaps or out-of-frame ink boxes.
 */
export function runLayoutSelfTest(
  ctx: CanvasCtx2D,
  W: number,
  H: number,
  words: readonly Word[],
  chunkFn: (
    w: readonly Word[],
    opts: ChunkOptions
  ) => Chunk[],
  baseChunkOptions: Omit<ChunkOptions, 'maxWords'>,
  template: CaptionTemplate,
  keywords?: KeywordsMap
): LayoutSelfTestReport {
  let totalChecks = 0;
  let failureCount = 0;
  const firstFailures: LayoutFailure[] = [];

  const recordFailure = (f: LayoutFailure) => {
    failureCount++;
    if (firstFailures.length < 5) {
      firstFailures.push(f);
    }
  };

  const marginLeft = W * 0.03;
  const marginRight = W * 0.97;
  const scaleFactor = W / 1080;

  for (let maxWords = 1; maxWords <= 6; maxWords++) {
    const chunks = chunkFn(words, { ...baseChunkOptions, maxWords });
    for (const ch of chunks) {
      const layout = layoutChunk(ctx, W, H, ch, template, keywords);
      for (let wi = 0; wi < ch.words.length; wi++) {
        const t = ch.words[wi].start;
        const state = getCaptionState(t, chunks, template);
        if (!state) continue;

        totalChecks++;
        const boxes: RectBox[] = layout.words.map((wl, idx) =>
          getWordBoxAtScale(
            wl,
            computeWordScale(state, idx, template, t),
            computeWordOffsetY(wl.word, template, t, scaleFactor)
          )
        );

        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          const wl = layout.words[i];
          if (b.left < marginLeft - 0.5 || b.right > marginRight + 0.5) {
            recordFailure({
              chunkId: ch.id,
              wordId: wl.word.id,
              wordText: wl.word.text,
              maxWords,
              t,
              reason: `Horizontal out-of-frame [${b.left.toFixed(1)}, ${b.right.toFixed(1)}] outside [${marginLeft.toFixed(1)}, ${marginRight.toFixed(1)}]`,
            });
          }
          if (b.top < -0.5 || b.bottom > H + 0.5) {
            recordFailure({
              chunkId: ch.id,
              wordId: wl.word.id,
              wordText: wl.word.text,
              maxWords,
              t,
              reason: `Vertical out-of-frame [${b.top.toFixed(1)}, ${b.bottom.toFixed(1)}] outside [0, ${H}]`,
            });
          }
          for (let j = i + 1; j < boxes.length; j++) {
            if (boxesOverlap(b, boxes[j])) {
              recordFailure({
                chunkId: ch.id,
                wordId: wl.word.id,
                wordText: `${wl.word.text} / ${layout.words[j].word.text}`,
                maxWords,
                t,
                reason: `Overlap detected between "${wl.word.text}" and "${layout.words[j].word.text}"`,
              });
            }
          }
        }
      }
    }
  }

  return { totalChecks, failureCount, firstFailures };
}
