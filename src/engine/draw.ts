/**
 * Pure Canvas 2D frame renderer.
 * renderFrame(ctx, W, H, t, chunks, template, keywords) is a pure function of t
 * with zero retained state between frames and zero Math.random usage.
 */

import { Chunk, KeywordsMap } from './core';
import {
  drawChunkDecoration,
  drawWordDecoration,
  resolveWordDecorations,
} from './decorations';
import { clamp, easeOutCubic } from './ease';
import {
  applyCanvasLetterSpacing,
  CanvasCtx2D,
  computeWordOffsetY,
  computeWordScale,
  getWordBoxAtScale,
  layoutChunk,
  WordLayout,
} from './layout';
import { getCaptionState } from './state';
import { CaptionTemplate } from './templates';

export type OverlayPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';

/** A logo or image drawn on every frame, under the captions. */
export interface ImageOverlay {
  image: CanvasImageSource;
  /** Natural pixel size of the image, for keeping its aspect ratio. */
  naturalWidth: number;
  naturalHeight: number;
  position: OverlayPosition;
  /** Width as a fraction of the frame width (0.05–0.6). */
  size: number;
  /** 0–1 */
  opacity: number;
  /** Centre as a fraction of the frame, set by dragging on the preview. Overrides `position`. */
  xFrac?: number;
  yFrac?: number;
}

/** Where the overlay lands in a W×H frame (used for drawing and for hit-testing drags). */
export function overlayRect(W: number, H: number, o: ImageOverlay) {
  const w = W * o.size;
  const h = (w * o.naturalHeight) / Math.max(1, o.naturalWidth);
  const m = W * 0.04; // safe margin from the frame edge
  const x =
    o.xFrac !== undefined
      ? o.xFrac * W - w / 2
      : o.position.endsWith('left') ? m : o.position.endsWith('right') ? W - w - m : (W - w) / 2;
  const y =
    o.yFrac !== undefined
      ? o.yFrac * H - h / 2
      : o.position.startsWith('top') ? m : o.position.startsWith('bottom') ? H - h - m : (H - h) / 2;
  return { x, y, w, h };
}

export interface RenderOptions {
  clear?: boolean;
  showLayoutBoxes?: boolean;
  overlay?: ImageOverlay | null;
}

function drawImageOverlay(ctx: CanvasCtx2D, W: number, H: number, o: ImageOverlay): void {
  const { x, y, w, h } = overlayRect(W, H, o);
  ctx.save();
  ctx.globalAlpha = o.opacity;
  ctx.drawImage(o.image, x, y, w, h);
  ctx.restore();
}

function drawRoundedRectPath(
  ctx: CanvasCtx2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function getWordActiveFill(wl: WordLayout, template: CaptionTemplate): string {
  if (wl.resolvedStyle.emphasized) {
    return wl.resolvedStyle.fill;
  }
  const alts = template.alternateActiveFills;
  if (alts && alts.length > 0) {
    const numericId = Number(wl.word.id.replace('w_', ''));
    const idx = Number.isFinite(numericId) ? numericId : wl.wordIndex;
    return alts[Math.abs(idx) % alts.length];
  }
  return template.activeFill;
}

function resolveFillStyle(
  ctx: CanvasCtx2D,
  wl: WordLayout,
  solidColor: string,
  useGradient: boolean
): string | CanvasGradient {
  const grad = useGradient ? wl.resolvedStyle.fillGradient : undefined;
  if (grad) {
    const halfH = Math.max(10, wl.textH * 0.55);
    const g = ctx.createLinearGradient(0, -halfH, 0, halfH);
    g.addColorStop(0, grad.top);
    g.addColorStop(1, grad.bottom);
    return g;
  }
  return solidColor;
}

function paintTextStrokeAndFill(
  ctx: CanvasCtx2D,
  text: string,
  x: number,
  y: number,
  wl: WordLayout,
  template: CaptionTemplate,
  fillColor: string,
  scaleFactor: number,
  withShadow: boolean,
  useGradient = true
): void {
  const hasStroke = wl.strokeWidthPx > 0;
  const glow = wl.resolvedStyle.glow;

  // Optional luminous outer glow pass
  if (withShadow && glow && glow.blur > 0) {
    ctx.save();
    ctx.shadowColor = glow.color;
    ctx.shadowBlur = glow.blur * scaleFactor;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = glow.color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  if (withShadow && (template.shadow.blur > 0 || template.shadow.offsetY !== 0)) {
    ctx.shadowColor = template.shadow.color;
    ctx.shadowBlur = template.shadow.blur * scaleFactor;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = template.shadow.offsetY * scaleFactor;
  } else {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }

  if (hasStroke) {
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = wl.strokeWidthPx;
    ctx.strokeStyle = template.stroke;
    ctx.strokeText(text, x, y);

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }

  ctx.fillStyle = resolveFillStyle(ctx, wl, fillColor, useGradient);
  ctx.fillText(text, x, y);
}

function paintCharFadeWord(
  ctx: CanvasCtx2D,
  wl: WordLayout,
  template: CaptionTemplate,
  fillColor: string,
  scaleFactor: number,
  p: number
): void {
  if (p >= 0.999 || wl.word.rtl) {
    ctx.save();
    ctx.globalAlpha *= easeOutCubic(p);
    paintTextStrokeAndFill(ctx, wl.paintedText, 0, 0, wl, template, fillColor, scaleFactor, true);
    ctx.restore();
    return;
  }

  const chars = Array.from(wl.paintedText);
  if (chars.length === 0) return;

  ctx.save();
  ctx.textAlign = 'left';
  const baseAlpha = ctx.globalAlpha;
  let xCursor = -wl.textW / 2;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const chAlpha = clamp((p * (chars.length + 1.4) - i) / 1.4, 0, 1);
    const charW = ctx.measureText(ch).width;
    if (chAlpha > 0.01) {
      ctx.globalAlpha = baseAlpha * easeOutCubic(chAlpha);
      paintTextStrokeAndFill(ctx, ch, xCursor, 0, wl, template, fillColor, scaleFactor, true);
    }
    xCursor += charW + wl.letterSpacingPx;
  }
  ctx.restore();
}

function paintWordContent(
  ctx: CanvasCtx2D,
  wl: WordLayout,
  template: CaptionTemplate,
  isActive: boolean,
  isPast: boolean,
  wordProgress: number,
  t: number,
  scaleFactor: number
): void {
  ctx.font = wl.font;
  ctx.direction = wl.word.rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  applyCanvasLetterSpacing(ctx, wl.letterSpacingPx);

  const activeColor = getWordActiveFill(wl, template);
  const baseColor = wl.resolvedStyle.emphasized ? wl.resolvedStyle.fill : template.fill;

  if (template.wordAnim.type === 'karaokeSweep') {
    if (isPast) {
      paintTextStrokeAndFill(ctx, wl.paintedText, 0, 0, wl, template, activeColor, scaleFactor, true);
      return;
    }
    if (!isActive) {
      paintTextStrokeAndFill(ctx, wl.paintedText, 0, 0, wl, template, baseColor, scaleFactor, true);
      return;
    }

    paintTextStrokeAndFill(ctx, wl.paintedText, 0, 0, wl, template, baseColor, scaleFactor, true, false);

    const sweep = clamp(wordProgress, 0, 1);
    if (sweep > 0.001) {
      const boxW = wl.textW + wl.strokeWidthPx + 6;
      const boxH = wl.inkH + 12;
      ctx.save();
      ctx.beginPath();
      if (wl.word.rtl) {
        const rightEdge = boxW / 2;
        ctx.rect(rightEdge - boxW * sweep, -boxH / 2, boxW * sweep, boxH);
      } else {
        ctx.rect(-boxW / 2, -boxH / 2, boxW * sweep, boxH);
      }
      ctx.clip();
      paintTextStrokeAndFill(ctx, wl.paintedText, 0, 0, wl, template, activeColor, scaleFactor, false);
      ctx.restore();
    }
    return;
  }

  if (template.wordAnim.type === 'typewriter' && isActive) {
    const typeProg = clamp(wordProgress * 1.15, 0.05, 1);
    if (wl.word.rtl) {
      const boxW = wl.textW + wl.strokeWidthPx + 8;
      const boxH = wl.inkH + 12;
      ctx.save();
      ctx.beginPath();
      ctx.rect(boxW / 2 - boxW * typeProg, -boxH / 2, boxW * typeProg, boxH);
      ctx.clip();
      paintTextStrokeAndFill(ctx, wl.paintedText, 0, 0, wl, template, activeColor, scaleFactor, true);
      ctx.restore();
    } else {
      const chars = Array.from(wl.paintedText);
      const count = Math.max(1, Math.ceil(typeProg * chars.length));
      const partial = chars.slice(0, count).join('');
      ctx.save();
      ctx.textAlign = 'left';
      paintTextStrokeAndFill(
        ctx,
        partial,
        -wl.textW / 2,
        0,
        wl,
        template,
        activeColor,
        scaleFactor,
        true
      );
      ctx.restore();
    }
    return;
  }

  const fillColor = isActive ? activeColor : baseColor;

  if (template.wordAnim.type === 'charFade') {
    const sec = template.wordAnim.sec;
    const elapsed = Math.max(0, t - wl.word.start);
    const p = sec <= 0 ? 1 : clamp(elapsed / sec, 0, 1);
    paintCharFadeWord(ctx, wl, template, fillColor, scaleFactor, p);
    return;
  }

  paintTextStrokeAndFill(ctx, wl.paintedText, 0, 0, wl, template, fillColor, scaleFactor, true);
}

export function renderFrame(
  ctx: CanvasCtx2D,
  W: number,
  H: number,
  t: number,
  chunks: readonly Chunk[],
  template: CaptionTemplate,
  keywords: KeywordsMap,
  options?: RenderOptions
): void {
  const shouldClear = options?.clear !== false;
  if (shouldClear) {
    ctx.clearRect(0, 0, W, H);
  }

  if (options?.overlay) drawImageOverlay(ctx, W, H, options.overlay);

  const state = getCaptionState(t, chunks, template);

  if (!state) {
    if (options?.showLayoutBoxes) {
      drawSafeMarginsOverlay(ctx, W, H);
    }
    return;
  }

  const scaleFactor = W / 1080;
  const layout = layoutChunk(ctx, W, H, state.chunk, template, keywords);

  // Chunk-level transform
  let chunkScale = 1;
  let chunkOffsetY = 0;
  let chunkAlpha = 1;
  const cAnim = template.chunkAnim;
  const cProg = cAnim.sec <= 0 ? 1 : clamp(state.elapsedInChunk / cAnim.sec, 0, 1);
  const cEased = easeOutCubic(cProg);

  if (cAnim.type === 'pop') {
    chunkScale = cAnim.from + (1 - cAnim.from) * cEased;
    chunkAlpha = 0.35 + 0.65 * cEased;
  } else if (cAnim.type === 'slideUp') {
    chunkOffsetY = cAnim.from * scaleFactor * (1 - cEased);
    chunkAlpha = cEased;
  } else if (cAnim.type === 'fade') {
    chunkAlpha = cAnim.from + (1 - cAnim.from) * cEased;
  }

  const chunkCenterX = layout.centerX;
  const chunkCenterY = (layout.blockTop + layout.blockBottom) / 2;

  ctx.save();
  ctx.globalAlpha = clamp(chunkAlpha, 0, 1);
  ctx.translate(chunkCenterX, chunkCenterY + chunkOffsetY);
  ctx.scale(chunkScale, chunkScale);
  ctx.translate(-chunkCenterX, -chunkCenterY);

  // Behind chunk-level decorations
  for (const rule of template.decorations) {
    if (rule.target === 'chunk' && rule.behind) {
      drawChunkDecoration(ctx, state.chunk, layout, rule, t);
    }
  }

  for (let i = 0; i < layout.words.length; i++) {
    const wl = layout.words[i];
    const isActive = i === state.activeWordIndex;
    const isPast = i < state.activeWordIndex;

    if (!template.showAllWordsInChunk && i > state.activeWordIndex) {
      continue;
    }

    const wordScale = computeWordScale(state, i, template, t);
    const wordOffsetY = computeWordOffsetY(wl.word, template, t, scaleFactor);
    const kwConfig = keywords[wl.word.id];
    const decs = resolveWordDecorations(wl, template.decorations, kwConfig);

    ctx.save();
    ctx.translate(wl.cx, wl.cy + wordOffsetY);
    ctx.scale(wordScale, wordScale);

    // Per-word entrance alpha/blur for blurFade and riseFade
    if (template.wordAnim.type === 'blurFade') {
      const sec = template.wordAnim.sec;
      const elapsed = Math.max(0, t - wl.word.start);
      const p = sec <= 0 ? 1 : clamp(elapsed / sec, 0, 1);
      const eased = easeOutCubic(p);
      ctx.globalAlpha *= eased;
      const blurPx = (1 - eased) * 10 * scaleFactor;
      if (blurPx > 0.35 && 'filter' in ctx) {
        (ctx as CanvasCtx2D & { filter: string }).filter = `blur(${blurPx.toFixed(1)}px)`;
      }
    } else if (template.wordAnim.type === 'riseFade') {
      const sec = template.wordAnim.sec;
      const elapsed = Math.max(0, t - wl.word.start);
      const p = sec <= 0 ? 1 : clamp(elapsed / sec, 0, 1);
      ctx.globalAlpha *= easeOutCubic(p);
    }

    // 1. Active rounded highlight box
    if (template.activeBox.enabled && isActive) {
      const padX = template.activeBox.paddingEm * wl.fontSize;
      const padY = template.activeBox.paddingEm * wl.fontSize * 0.7;
      const boxW = wl.textW + wl.strokeWidthPx + padX * 2;
      const boxH = wl.textH + wl.strokeWidthPx + padY * 2;
      const radius = template.activeBox.radiusEm * wl.fontSize;
      ctx.save();
      ctx.fillStyle = template.activeBox.color;
      if (template.shadow.blur > 0) {
        ctx.shadowColor = template.shadow.color;
        ctx.shadowBlur = template.shadow.blur * scaleFactor * 0.7;
        ctx.shadowOffsetY = template.shadow.offsetY * scaleFactor * 0.6;
      }
      drawRoundedRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, radius);
      ctx.fill();
      ctx.restore();
    }

    // 2. Behind word decorations
    for (const dec of decs) {
      if (dec.behind) {
        drawWordDecoration(ctx, wl, dec, t);
      }
    }

    // 3. Text
    paintWordContent(ctx, wl, template, isActive, isPast, state.wordProgress, t, scaleFactor);

    // 4. Foreground word decorations
    for (const dec of decs) {
      if (!dec.behind) {
        drawWordDecoration(ctx, wl, dec, t);
      }
    }

    ctx.restore();
  }

  // Foreground chunk-level decorations
  for (const rule of template.decorations) {
    if (rule.target === 'chunk' && !rule.behind) {
      drawChunkDecoration(ctx, state.chunk, layout, rule, t);
    }
  }

  ctx.restore();

  if (options?.showLayoutBoxes) {
    drawSafeMarginsOverlay(ctx, W, H);
    drawWordBoxesOverlay(ctx, layout.words, state, template, t, scaleFactor);
  }
}

function drawSafeMarginsOverlay(ctx: CanvasCtx2D, W: number, H: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.75)';
  ctx.lineWidth = Math.max(1.5, W * 0.0018);
  ctx.setLineDash([8, 6]);

  const xLeft = W * 0.03;
  const xRight = W * 0.97;
  const yTop = H * 0.03;
  const yBottom = H * 0.97;

  ctx.beginPath();
  ctx.moveTo(xLeft, 0);
  ctx.lineTo(xLeft, H);
  ctx.moveTo(xRight, 0);
  ctx.lineTo(xRight, H);
  ctx.moveTo(0, yTop);
  ctx.lineTo(W, yTop);
  ctx.moveTo(0, yBottom);
  ctx.lineTo(W, yBottom);
  ctx.stroke();
  ctx.restore();
}

function drawWordBoxesOverlay(
  ctx: CanvasCtx2D,
  words: readonly WordLayout[],
  state: NonNullable<ReturnType<typeof getCaptionState>>,
  template: CaptionTemplate,
  t: number,
  scaleFactor: number
): void {
  ctx.save();
  for (let i = 0; i < words.length; i++) {
    const wl = words[i];
    const scale = computeWordScale(state, i, template, t);
    const offsetY = computeWordOffsetY(wl.word, template, t, scaleFactor);
    const box = getWordBoxAtScale(wl, scale, offsetY);

    ctx.strokeStyle = 'rgba(168, 85, 247, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(
      wl.cx - wl.reservedW / 2,
      wl.cy - wl.reservedH / 2,
      wl.reservedW,
      wl.reservedH
    );

    ctx.strokeStyle = i === state.activeWordIndex ? '#22C55E' : '#F59E0B';
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.strokeRect(box.left, box.top, box.width, box.height);
  }
  ctx.restore();
}
