/**
 * Procedural hand-drawn scribble & highlight decoration engine.
 * Purely deterministic from word.id / chunk.id + decoration type via mulberry32.
 */

import { Chunk, DecorationType, KeywordConfig } from './core';
import { clamp, easeOutCubic, lerp } from './ease';
import { CanvasCtx2D, ChunkLayout, WordLayout } from './layout';
import { seededRandom } from './prng';
import { ArrowDirection, DecorationRule } from './templates';

interface Point {
  x: number;
  y: number;
}

interface QuadSegment {
  p0: Point;
  cp: Point;
  p1: Point;
}

function quadPoint(seg: QuadSegment, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * seg.p0.x + 2 * mt * t * seg.cp.x + t * t * seg.p1.x,
    y: mt * mt * seg.p0.y + 2 * mt * t * seg.cp.y + t * t * seg.p1.y,
  };
}

function buildSmoothQuadSegments(pts: Point[]): QuadSegment[] {
  if (pts.length < 2) return [];
  if (pts.length === 2) {
    return [
      {
        p0: pts[0],
        cp: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
        p1: pts[1],
      },
    ];
  }
  const segs: QuadSegment[] = [];
  let prevStart = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const mid: Point = {
      x: (pts[i].x + pts[i + 1].x) / 2,
      y: (pts[i].y + pts[i + 1].y) / 2,
    };
    segs.push({ p0: prevStart, cp: pts[i], p1: mid });
    prevStart = mid;
  }
  segs.push({
    p0: prevStart,
    cp: {
      x: (prevStart.x + pts[pts.length - 1].x) / 2,
      y: (prevStart.y + pts[pts.length - 1].y) / 2,
    },
    p1: pts[pts.length - 1],
  });
  return segs;
}

function measureSegmentsLength(segs: QuadSegment[], samplesPerSeg = 20): number {
  let len = 0;
  for (const seg of segs) {
    let prev = seg.p0;
    for (let i = 1; i <= samplesPerSeg; i++) {
      const pt = quadPoint(seg, i / samplesPerSeg);
      len += Math.hypot(pt.x - prev.x, pt.y - prev.y);
      prev = pt;
    }
  }
  return len;
}

function traceSegments(ctx: CanvasCtx2D, segs: QuadSegment[]): void {
  if (segs.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(segs[0].p0.x, segs[0].p0.y);
  for (const seg of segs) {
    ctx.quadraticCurveTo(seg.cp.x, seg.cp.y, seg.p1.x, seg.p1.y);
  }
}

function drawProgressiveStroke(
  ctx: CanvasCtx2D,
  segs: QuadSegment[],
  progress: number,
  color: string,
  lineWidth: number
): void {
  if (progress <= 0 || segs.length === 0) return;
  const totalLen = measureSegmentsLength(segs);
  if (totalLen <= 0.1) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (progress < 0.999) {
    const dashLen = totalLen + 2;
    ctx.setLineDash([dashLen, dashLen]);
    ctx.lineDashOffset = dashLen * (1 - clamp(progress, 0, 1));
  } else {
    ctx.setLineDash([]);
  }

  traceSegments(ctx, segs);
  ctx.stroke();
  ctx.restore();
}

export interface EffectiveDecoration {
  type: DecorationType;
  color: string;
  widthEm: number;
  startOffsetSec: number;
  durationSec: number;
  wobble: number;
  behind: boolean;
  arrowFrom?: ArrowDirection;
}

function drawUnderline(
  ctx: CanvasCtx2D,
  wl: WordLayout,
  dec: EffectiveDecoration,
  easedProgress: number
): void {
  const rng = seededRandom(`${wl.word.id}:underline`);
  const fs = wl.fontSize;
  const halfW = wl.textW / 2 + fs * 0.08;
  const baseY = wl.textH / 2 + fs * 0.13;
  const tilt = (rng() - 0.5) * fs * 0.05;
  const wobbleAmp = dec.wobble * fs * 0.11;

  const steps = 7;
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const x = -halfW + frac * halfW * 2;
    const wave = Math.sin(frac * Math.PI * (1.8 + rng() * 0.8)) * wobbleAmp * 0.45;
    const jitterY = (rng() - 0.5) * wobbleAmp;
    const y = baseY + (frac - 0.5) * tilt + wave + jitterY;
    pts.push({ x, y });
  }

  const segs = buildSmoothQuadSegments(pts);
  drawProgressiveStroke(ctx, segs, easedProgress, dec.color, Math.max(2, dec.widthEm * fs));
}

function drawCircle(
  ctx: CanvasCtx2D,
  wl: WordLayout,
  dec: EffectiveDecoration,
  easedProgress: number
): void {
  const rng = seededRandom(`${wl.word.id}:circle`);
  const fs = wl.fontSize;
  const rx = wl.textW / 2 + fs * 0.2;
  const ry = wl.textH / 2 + fs * 0.2;
  const rot = (rng() - 0.5) * 0.14;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const startTheta = -Math.PI * 0.68 + (rng() - 0.5) * 0.35;
  const totalSweep = Math.PI * 2.22;
  const count = 16;
  const wobbleAmp = dec.wobble * fs * 0.085;

  const pts: Point[] = [];
  for (let i = 0; i <= count; i++) {
    const frac = i / count;
    const theta = startTheta + frac * totalSweep;
    const spiral = 1 + (frac - 0.5) * 0.06;
    const jx = (rng() - 0.5) * wobbleAmp;
    const jy = (rng() - 0.5) * wobbleAmp;
    const lx = Math.cos(theta) * rx * spiral + jx;
    const ly = Math.sin(theta) * ry * spiral + jy;
    pts.push({
      x: lx * cosR - ly * sinR,
      y: lx * sinR + ly * cosR,
    });
  }

  const segs = buildSmoothQuadSegments(pts);
  drawProgressiveStroke(ctx, segs, easedProgress, dec.color, Math.max(2, dec.widthEm * fs));
}

function drawStrike(
  ctx: CanvasCtx2D,
  wl: WordLayout,
  dec: EffectiveDecoration,
  easedProgress: number
): void {
  const rng = seededRandom(`${wl.word.id}:strike`);
  const fs = wl.fontSize;
  const halfW = wl.textW / 2 + fs * 0.08;
  const yStart = (rng() - 0.5) * fs * 0.1 + fs * 0.04;
  const yEnd = (rng() - 0.5) * fs * 0.1 - fs * 0.04;
  const wobbleAmp = dec.wobble * fs * 0.07;

  const steps = 6;
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    pts.push({
      x: -halfW + frac * halfW * 2,
      y: yStart + (yEnd - yStart) * frac + (rng() - 0.5) * wobbleAmp,
    });
  }

  const segs = buildSmoothQuadSegments(pts);
  drawProgressiveStroke(ctx, segs, easedProgress, dec.color, Math.max(2, dec.widthEm * fs));
}

function drawMarker(
  ctx: CanvasCtx2D,
  wl: WordLayout,
  dec: EffectiveDecoration,
  easedProgress: number
): void {
  if (easedProgress <= 0) return;
  const rng = seededRandom(`${wl.word.id}:marker`);
  const fs = wl.fontSize;
  const halfW = wl.textW / 2 + fs * 0.14;
  const barH = Math.max(fs * 0.45, wl.textH * (dec.widthEm || 1.05));
  const halfH = barH / 2;
  const skew = (rng() - 0.5) * 0.06;
  const wobbleAmp = dec.wobble * fs * 0.06;

  const topPts: Point[] = [];
  const bottomPts: Point[] = [];
  const segs = 6;
  for (let i = 0; i <= segs; i++) {
    const frac = i / segs;
    const x = -halfW + frac * halfW * 2;
    topPts.push({
      x: x + (i === 0 ? (rng() - 0.5) * fs * 0.05 : 0),
      y: -halfH + (rng() - 0.5) * wobbleAmp + x * skew,
    });
    bottomPts.push({
      x: x + (i === segs ? (rng() - 0.5) * fs * 0.05 : 0),
      y: halfH + (rng() - 0.5) * wobbleAmp + x * skew,
    });
  }

  ctx.save();
  const clipLeft = -halfW - fs * 0.12;
  const clipWidth = (halfW * 2 + fs * 0.24) * clamp(easedProgress, 0, 1);
  const clipTop = -halfH - fs * 0.25;
  const clipHeight = barH + fs * 0.5;

  ctx.beginPath();
  ctx.rect(clipLeft, clipTop, clipWidth, clipHeight);
  ctx.clip();

  ctx.beginPath();
  ctx.moveTo(topPts[0].x, topPts[0].y);
  for (let i = 1; i < topPts.length; i++) {
    ctx.lineTo(topPts[i].x, topPts[i].y);
  }
  ctx.lineTo(halfW + fs * 0.04 * (rng() - 0.2), 0);
  for (let i = bottomPts.length - 1; i >= 0; i--) {
    ctx.lineTo(bottomPts[i].x, bottomPts[i].y);
  }
  ctx.lineTo(-halfW - fs * 0.04 * (rng() - 0.2), 0);
  ctx.closePath();

  ctx.fillStyle = dec.color;
  ctx.fill();
  ctx.restore();
}

function drawArrow(
  ctx: CanvasCtx2D,
  wl: WordLayout,
  dec: EffectiveDecoration,
  easedProgress: number
): void {
  if (easedProgress <= 0) return;
  const rng = seededRandom(`${wl.word.id}:arrow`);
  const fs = wl.fontSize;
  const halfW = wl.textW / 2;
  const halfH = wl.textH / 2;
  const dir: ArrowDirection = dec.arrowFrom ?? 'topLeft';

  const sx = dir === 'topRight' || dir === 'bottomRight' ? 1 : -1;
  const sy = dir === 'bottomLeft' || dir === 'bottomRight' ? 1 : -1;

  const start: Point = {
    x: sx * (halfW + fs * (0.72 + rng() * 0.18)),
    y: sy * (halfH + fs * (0.62 + rng() * 0.18)),
  };
  const tip: Point = {
    x: sx * (halfW + fs * 0.14),
    y: sy * (halfH * 0.35),
  };
  const mid1: Point = {
    x: start.x * 0.62 + tip.x * 0.38 + sx * fs * 0.08,
    y: start.y * 0.3 + tip.y * 0.7 - sy * fs * 0.12 + (rng() - 0.5) * dec.wobble * fs * 0.08,
  };
  const mid2: Point = {
    x: start.x * 0.25 + tip.x * 0.75 + (rng() - 0.5) * dec.wobble * fs * 0.06,
    y: start.y * 0.15 + tip.y * 0.85 - sy * fs * 0.06,
  };

  const shaftSegs = buildSmoothQuadSegments([start, mid1, mid2, tip]);

  const angle = Math.atan2(tip.y - mid2.y, tip.x - mid2.x);
  const headLen = fs * 0.24;
  const spread = 0.52;
  const wing1: Point = {
    x: tip.x - Math.cos(angle - spread) * headLen,
    y: tip.y - Math.sin(angle - spread) * headLen,
  };
  const wing2: Point = {
    x: tip.x - Math.cos(angle + spread) * headLen,
    y: tip.y - Math.sin(angle + spread) * headLen,
  };

  const headSegs = buildSmoothQuadSegments([wing1, tip, wing2]);
  const shaftLen = measureSegmentsLength(shaftSegs);
  const headLenTotal = measureSegmentsLength(headSegs);
  const totalLen = shaftLen + headLenTotal;
  if (totalLen <= 0.1) return;

  const shaftRatio = shaftLen / totalLen;
  const lineWidth = Math.max(2, (dec.widthEm || 0.065) * fs);

  const shaftProg = clamp(easedProgress / shaftRatio, 0, 1);
  drawProgressiveStroke(ctx, shaftSegs, shaftProg, dec.color, lineWidth);

  if (easedProgress > shaftRatio) {
    const headProg = clamp((easedProgress - shaftRatio) / Math.max(0.01, 1 - shaftRatio), 0, 1);
    drawProgressiveStroke(ctx, headSegs, headProg, dec.color, lineWidth);
  }
}

/**
 * Generates evenly spaced glowing dots along a 3-loop cursive swirl curve.
 */
function paintDottedSwirlPath(
  ctx: CanvasCtx2D,
  seedKey: string,
  leftX: number,
  rightX: number,
  baseY: number,
  fs: number,
  dec: EffectiveDecoration,
  easedProgress: number
): void {
  if (easedProgress <= 0) return;
  const rng = seededRandom(seedKey);
  const span = Math.max(fs * 1.4, rightX - leftX);
  const loopAmp = fs * 0.44 * (0.9 + rng() * 0.2);
  const loopBack = Math.min(span * 0.12, fs * 0.55);
  const archLift = fs * 0.26;
  const samples = 240;

  const dense: Point[] = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    // Smooth entry/exit envelope so loops cluster in the middle 70%
    const loopEnvelope = Math.sin(clamp((u - 0.12) / 0.76, 0, 1) * Math.PI);
    const phase = clamp((u - 0.14) / 0.72, 0, 1) * Math.PI * 2 * 3;
    const x =
      lerp(leftX, rightX, u) -
      loopBack * Math.sin(phase) * loopEnvelope;
    const y =
      baseY +
      archLift * (1 - Math.sin(u * Math.PI)) * 0.65 +
      loopAmp * (1 - Math.cos(phase)) * 0.5 * loopEnvelope +
      Math.sin(u * 13) * dec.wobble * fs * 0.03;
    dense.push({ x, y });
  }

  // Resample by uniform arc distance for crisp dotted beads
  const spacing = Math.max(4, fs * 0.13);
  const dotRadius = Math.max(1.8, (dec.widthEm || 0.06) * fs * 0.68);
  const dots: Point[] = [dense[0]];
  let accum = 0;
  for (let i = 1; i < dense.length; i++) {
    const d = Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
    accum += d;
    if (accum >= spacing) {
      dots.push(dense[i]);
      accum = 0;
    }
  }

  const visibleCount = Math.max(1, Math.round(easedProgress * dots.length));
  ctx.save();
  ctx.fillStyle = dec.color;
  ctx.shadowColor = dec.color;
  ctx.shadowBlur = Math.max(4, fs * 0.24);

  ctx.beginPath();
  for (let i = 0; i < visibleCount; i++) {
    const pt = dots[i];
    ctx.moveTo(pt.x + dotRadius, pt.y);
    ctx.arc(pt.x, pt.y, dotRadius, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}

export function resolveWordDecorations(
  wl: WordLayout,
  rules: readonly DecorationRule[],
  keywordConfig?: KeywordConfig
): EffectiveDecoration[] {
  const result: EffectiveDecoration[] = [];
  let matchedKeywordRule = false;
  const scribbleActive = Boolean(
    keywordConfig && (keywordConfig.scribbleEnabled ?? true)
  );

  for (const rule of rules) {
    if (rule.target === 'chunk') continue;

    if (rule.target === 'all') {
      result.push({
        type: rule.type,
        color: rule.color,
        widthEm: rule.widthEm,
        startOffsetSec: rule.startOffsetSec,
        durationSec: rule.durationSec,
        wobble: rule.wobble,
        behind: rule.behind,
        arrowFrom: rule.arrowFrom,
      });
    } else if (rule.target === 'every-nth') {
      const nth = Math.max(1, rule.nth ?? 2);
      if (wl.wordIndex % nth === 0) {
        result.push({
          type: rule.type,
          color: rule.color,
          widthEm: rule.widthEm,
          startOffsetSec: rule.startOffsetSec,
          durationSec: rule.durationSec,
          wobble: rule.wobble,
          behind: rule.behind,
          arrowFrom: rule.arrowFrom,
        });
      }
    } else if (rule.target === 'keywords' && scribbleActive && keywordConfig) {
      matchedKeywordRule = true;
      const type = keywordConfig.followTemplate ? rule.type : keywordConfig.type;
      const color = keywordConfig.followTemplate ? rule.color : keywordConfig.color;
      result.push({
        type,
        color,
        widthEm:
          type === 'marker'
            ? Math.max(0.95, rule.widthEm)
            : Math.min(0.16, rule.widthEm || 0.07),
        startOffsetSec: rule.startOffsetSec,
        durationSec: rule.durationSec,
        wobble: rule.wobble,
        behind: type === 'marker' ? true : rule.behind,
        arrowFrom: rule.arrowFrom,
      });
    }
  }

  if (
    scribbleActive &&
    keywordConfig &&
    !matchedKeywordRule &&
    keywordConfig.followTemplate === false
  ) {
    const type = keywordConfig.type;
    result.push({
      type,
      color: keywordConfig.color,
      widthEm: type === 'marker' ? 1.1 : 0.075,
      startOffsetSec: 0,
      durationSec: 0.25,
      wobble: 0.38,
      behind: type === 'marker',
      arrowFrom: 'topLeft',
    });
  }

  return result;
}

export function drawWordDecoration(
  ctx: CanvasCtx2D,
  wl: WordLayout,
  dec: EffectiveDecoration,
  t: number
): void {
  const start = wl.word.start + dec.startOffsetSec;
  if (t < start) return;

  const rawProgress =
    dec.durationSec <= 0 ? 1 : clamp((t - start) / dec.durationSec, 0, 1);
  const eased = easeOutCubic(rawProgress);

  switch (dec.type) {
    case 'underline':
      drawUnderline(ctx, wl, dec, eased);
      break;
    case 'circle':
      drawCircle(ctx, wl, dec, eased);
      break;
    case 'marker':
      drawMarker(ctx, wl, dec, eased);
      break;
    case 'arrow':
      drawArrow(ctx, wl, dec, eased);
      break;
    case 'strike':
      drawStrike(ctx, wl, dec, eased);
      break;
    case 'dottedSwirl':
      paintDottedSwirlPath(
        ctx,
        `${wl.word.id}:dottedSwirl`,
        -wl.textW / 2 - wl.fontSize * 0.1,
        wl.textW / 2 + wl.fontSize * 0.1,
        wl.textH / 2 + wl.fontSize * 0.18,
        wl.fontSize,
        dec,
        eased
      );
      break;
  }
}

export function drawChunkDecoration(
  ctx: CanvasCtx2D,
  chunk: Chunk,
  layout: ChunkLayout,
  rule: DecorationRule,
  t: number
): void {
  const start = chunk.start + rule.startOffsetSec;
  if (t < start || layout.words.length === 0) return;

  const rawProgress =
    rule.durationSec <= 0 ? 1 : clamp((t - start) / rule.durationSec, 0, 1);
  const eased = easeOutCubic(rawProgress);

  let minLeft = Infinity;
  let maxRight = -Infinity;
  for (const wl of layout.words) {
    const l = wl.cx - wl.textW / 2;
    const r = wl.cx + wl.textW / 2;
    if (l < minLeft) minLeft = l;
    if (r > maxRight) maxRight = r;
  }

  const fs = layout.fontSize;
  const pad = fs * 0.15;
  const leftX = Math.max(layout.marginLeft, minLeft - pad);
  const rightX = Math.min(layout.marginRight, maxRight + pad);
  const baseY = layout.blockBottom + fs * 0.16;

  if (rule.type === 'dottedSwirl') {
    paintDottedSwirlPath(
      ctx,
      `${chunk.id}:dottedSwirl`,
      leftX,
      rightX,
      baseY,
      fs,
      {
        type: rule.type,
        color: rule.color,
        widthEm: rule.widthEm,
        startOffsetSec: rule.startOffsetSec,
        durationSec: rule.durationSec,
        wobble: rule.wobble,
        behind: rule.behind,
      },
      eased
    );
  }
}
