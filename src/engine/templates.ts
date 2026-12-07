/**
 * Data-driven caption template definitions and built-in presets.
 * Adding a new preset requires only adding a plain JSON object here.
 */

import { DecorationType } from './core';

export type ChunkAnimType = 'pop' | 'slideUp' | 'fade' | 'none';
export type WordAnimType =
  | 'pop'
  | 'bounce'
  | 'colorOnly'
  | 'typewriter'
  | 'karaokeSweep'
  | 'blurFade'
  | 'riseFade'
  | 'charFade';
export type DecorationTarget = 'keywords' | 'all' | 'every-nth' | 'chunk';
export type ArrowDirection = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';
export type LayoutMode = 'inline' | 'editorialStagger';
export type StaggerAlign = 'split' | 'topLeft' | 'topRight';

export interface ShadowConfig {
  color: string;
  blur: number;
  offsetY: number;
}

export interface GlowConfig {
  color: string;
  blur: number;
}

export interface GradientFillConfig {
  top: string;
  bottom: string;
}

export interface KeywordStyleOverride {
  enabled: boolean;
  applyTo?: 'keywords' | 'firstWord';
  fontLatin?: string;
  fontWeight?: number;
  fontStyle?: 'normal' | 'italic';
  uppercase?: boolean;
  scale?: number;
  fill?: string;
  fillGradient?: GradientFillConfig;
  glow?: GlowConfig;
}

export interface ChunkAnimConfig {
  type: ChunkAnimType;
  sec: number;
  from: number;
}

export interface WordAnimConfig {
  type: WordAnimType;
  sec: number;
  activeScale: number;
}

export interface ActiveBoxConfig {
  enabled: boolean;
  color: string;
  radiusEm: number;
  paddingEm: number;
}

export interface DecorationRule {
  target: DecorationTarget;
  nth?: number;
  type: DecorationType;
  color: string;
  widthEm: number;
  startOffsetSec: number;
  durationSec: number;
  wobble: number;
  behind: boolean;
  arrowFrom?: ArrowDirection;
}

export interface ChunkPositionOverride {
  xFrac?: number;
  yFrac?: number;
}

export interface CaptionTemplate {
  id: string;
  name: string;
  fontLatin: string;
  fontRtl: string;
  fontWeight: number;
  fontRtlWeight: number;
  fontStyle?: 'normal' | 'italic';
  fontSize: number;
  uppercase: boolean;
  letterSpacingEm: number;
  fill: string;
  fillGradient?: GradientFillConfig;
  activeFill: string;
  alternateActiveFills?: string[];
  stroke: string;
  strokeWidthEm: number;
  shadow: ShadowConfig;
  glow?: GlowConfig;
  keywordStyle?: KeywordStyleOverride;
  layoutMode?: LayoutMode;
  staggerAlign?: StaggerAlign;
  xFrac?: number;
  yFrac: number;
  chunkPositions?: Record<string, ChunkPositionOverride>;
  maxWidthFrac: number;
  maxLines: number;
  maxLinesRtl?: number;
  wordGapEm: number;
  holdSec: number;
  maxWords: number;
  chunkAnim: ChunkAnimConfig;
  wordAnim: WordAnimConfig;
  activeBox: ActiveBoxConfig;
  showAllWordsInChunk: boolean;
  decorations: DecorationRule[];
}

export const PRESET_TEMPLATES: CaptionTemplate[] = [
  {
    id: 'hormozi',
    name: 'Hormozi',
    fontLatin: 'Anton',
    fontRtl: 'Amiri',
    fontWeight: 400,
    fontRtlWeight: 700,
    fontSize: 90,
    uppercase: true,
    letterSpacingEm: 0.015,
    fill: '#FFFFFF',
    activeFill: '#FFE600',
    stroke: '#000000',
    strokeWidthEm: 0.14,
    shadow: { color: 'rgba(0, 0, 0, 0.72)', blur: 16, offsetY: 7 },
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 1,
    maxLinesRtl: 2,
    wordGapEm: 0.28,
    holdSec: 0.14,
    maxWords: 3,
    chunkAnim: { type: 'pop', sec: 0.12, from: 0.86 },
    wordAnim: { type: 'pop', sec: 0.12, activeScale: 1.15 },
    activeBox: { enabled: false, color: '#3B82F6', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: true,
    decorations: [],
  },
  {
    id: 'ali-clean',
    name: 'Ali Clean',
    fontLatin: 'Montserrat',
    fontRtl: 'Amiri',
    fontWeight: 800,
    fontRtlWeight: 700,
    fontSize: 66,
    uppercase: false,
    letterSpacingEm: 0,
    fill: '#F8FAFC',
    activeFill: '#FFFFFF',
    stroke: '#000000',
    strokeWidthEm: 0,
    shadow: { color: 'rgba(0, 0, 0, 0.5)', blur: 18, offsetY: 5 },
    yFrac: 0.74,
    maxWidthFrac: 0.88,
    maxLines: 2,
    maxLinesRtl: 2,
    wordGapEm: 0.28,
    holdSec: 0.18,
    maxWords: 4,
    chunkAnim: { type: 'slideUp', sec: 0.16, from: 26 },
    wordAnim: { type: 'pop', sec: 0.12, activeScale: 1.05 },
    activeBox: { enabled: true, color: '#2563EB', radiusEm: 0.22, paddingEm: 0.2 },
    showAllWordsInChunk: true,
    decorations: [],
  },
  {
    id: 'karaoke',
    name: 'Karaoke',
    fontLatin: 'Montserrat',
    fontRtl: 'Amiri',
    fontWeight: 900,
    fontRtlWeight: 700,
    fontSize: 62,
    uppercase: false,
    letterSpacingEm: 0,
    fill: 'rgba(255, 255, 255, 0.44)',
    activeFill: '#FFE600',
    stroke: '#000000',
    strokeWidthEm: 0.08,
    shadow: { color: 'rgba(0, 0, 0, 0.6)', blur: 12, offsetY: 4 },
    yFrac: 0.74,
    maxWidthFrac: 0.9,
    maxLines: 2,
    maxLinesRtl: 2,
    wordGapEm: 0.26,
    holdSec: 0.16,
    maxWords: 5,
    chunkAnim: { type: 'fade', sec: 0.12, from: 0 },
    wordAnim: { type: 'karaokeSweep', sec: 0.2, activeScale: 1.04 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: true,
    decorations: [],
  },
  {
    id: 'typewriter',
    name: 'Typewriter',
    fontLatin: 'JetBrains Mono',
    fontRtl: 'Amiri',
    fontWeight: 700,
    fontRtlWeight: 700,
    fontSize: 56,
    uppercase: false,
    letterSpacingEm: 0,
    fill: '#E2E8F0',
    activeFill: '#38BDF8',
    stroke: '#000000',
    strokeWidthEm: 0,
    shadow: { color: 'rgba(0, 0, 0, 0.65)', blur: 10, offsetY: 4 },
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 2,
    maxLinesRtl: 2,
    wordGapEm: 0.3,
    holdSec: 0.22,
    maxWords: 4,
    chunkAnim: { type: 'none', sec: 0.1, from: 1 },
    wordAnim: { type: 'typewriter', sec: 0.18, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#0F172A', radiusEm: 0.16, paddingEm: 0.14 },
    showAllWordsInChunk: false,
    decorations: [],
  },
  {
    id: 'pop-bounce',
    name: 'Pop Bounce',
    fontLatin: 'Bebas Neue',
    fontRtl: 'Amiri',
    fontWeight: 400,
    fontRtlWeight: 700,
    fontSize: 118,
    uppercase: true,
    letterSpacingEm: 0.02,
    fill: '#FFFFFF',
    activeFill: '#FFE600',
    alternateActiveFills: ['#FFE600', '#00E5FF', '#FF5E8A', '#8BFF5E'],
    stroke: '#090B10',
    strokeWidthEm: 0.11,
    shadow: { color: 'rgba(0, 0, 0, 0.72)', blur: 18, offsetY: 7 },
    yFrac: 0.66,
    maxWidthFrac: 0.86,
    maxLines: 1,
    maxLinesRtl: 2,
    wordGapEm: 0.28,
    holdSec: 0.12,
    maxWords: 1,
    chunkAnim: { type: 'pop', sec: 0.12, from: 0.72 },
    wordAnim: { type: 'bounce', sec: 0.22, activeScale: 1.18 },
    activeBox: { enabled: false, color: '#3B82F6', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: true,
    decorations: [],
  },
  {
    id: 'scribble-underline',
    name: 'Scribble Underline',
    fontLatin: 'Montserrat',
    fontRtl: 'Amiri',
    fontWeight: 800,
    fontRtlWeight: 700,
    fontSize: 66,
    uppercase: false,
    letterSpacingEm: 0,
    fill: '#FFFFFF',
    activeFill: '#FDE047',
    stroke: '#090B10',
    strokeWidthEm: 0.07,
    shadow: { color: 'rgba(0, 0, 0, 0.58)', blur: 12, offsetY: 4 },
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 1,
    maxLinesRtl: 2,
    wordGapEm: 0.28,
    holdSec: 0.2,
    maxWords: 3,
    chunkAnim: { type: 'slideUp', sec: 0.14, from: 18 },
    wordAnim: { type: 'colorOnly', sec: 0.12, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: true,
    decorations: [
      {
        target: 'keywords',
        type: 'underline',
        color: '#F59E0B',
        widthEm: 0.085,
        startOffsetSec: 0,
        durationSec: 0.26,
        wobble: 0.4,
        behind: false,
      },
    ],
  },
  {
    id: 'scribble-circle',
    name: 'Scribble Circle',
    fontLatin: 'Caveat',
    fontRtl: 'Amiri',
    fontWeight: 700,
    fontRtlWeight: 700,
    fontSize: 84,
    uppercase: false,
    letterSpacingEm: 0,
    fill: '#FFFFFF',
    activeFill: '#FDE047',
    stroke: '#090B10',
    strokeWidthEm: 0.06,
    shadow: { color: 'rgba(0, 0, 0, 0.6)', blur: 12, offsetY: 4 },
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 1,
    maxLinesRtl: 2,
    wordGapEm: 0.3,
    holdSec: 0.22,
    maxWords: 3,
    chunkAnim: { type: 'pop', sec: 0.14, from: 0.9 },
    wordAnim: { type: 'colorOnly', sec: 0.12, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: true,
    decorations: [
      {
        target: 'keywords',
        type: 'circle',
        color: '#FB7185',
        widthEm: 0.065,
        startOffsetSec: 0,
        durationSec: 0.32,
        wobble: 0.42,
        behind: false,
      },
    ],
  },
  {
    id: 'marker-highlight',
    name: 'Marker Highlight',
    fontLatin: 'Montserrat',
    fontRtl: 'Amiri',
    fontWeight: 800,
    fontRtlWeight: 700,
    fontSize: 64,
    uppercase: false,
    letterSpacingEm: 0,
    fill: '#F8FAFC',
    activeFill: '#FFFFFF',
    stroke: '#090B10',
    strokeWidthEm: 0.06,
    shadow: { color: 'rgba(0, 0, 0, 0.5)', blur: 12, offsetY: 4 },
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 2,
    maxLinesRtl: 2,
    wordGapEm: 0.28,
    holdSec: 0.2,
    maxWords: 4,
    chunkAnim: { type: 'slideUp', sec: 0.14, from: 18 },
    wordAnim: { type: 'pop', sec: 0.1, activeScale: 1.04 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: true,
    decorations: [
      {
        target: 'keywords',
        type: 'marker',
        color: 'rgba(245, 158, 11, 0.75)',
        widthEm: 1.15,
        startOffsetSec: 0,
        durationSec: 0.24,
        wobble: 0.35,
        behind: true,
      },
    ],
  },
  // --- Video-matched presets ---
  {
    id: 'gfx-mentor',
    name: 'GFX Mentor',
    fontLatin: 'Playfair Display',
    fontRtl: 'Amiri',
    fontWeight: 700,
    fontRtlWeight: 700,
    fontSize: 56,
    uppercase: false,
    letterSpacingEm: 0,
    fill: '#FFFFFF',
    activeFill: '#FFFFFF',
    stroke: '#000000',
    strokeWidthEm: 0,
    shadow: { color: 'rgba(0, 0, 0, 0.4)', blur: 10, offsetY: 3 },
    glow: { color: 'rgba(255, 255, 255, 0.85)', blur: 18 },
    keywordStyle: {
      enabled: true,
      applyTo: 'keywords',
      fontLatin: 'Anton',
      fontWeight: 400,
      uppercase: true,
      scale: 1.75,
      fill: '#F97316',
      fillGradient: { top: '#FFB703', bottom: '#EA580C' },
      glow: { color: 'rgba(249, 115, 22, 0.38)', blur: 18 },
    },
    layoutMode: 'inline',
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 2,
    maxLinesRtl: 2,
    wordGapEm: 0.3,
    holdSec: 0.22,
    maxWords: 4,
    chunkAnim: { type: 'none', sec: 0.12, from: 1 },
    wordAnim: { type: 'blurFade', sec: 0.24, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: false,
    decorations: [],
  },
  {
    id: 'karachi-style',
    name: 'Karachi Neon',
    fontLatin: 'Montserrat',
    fontRtl: 'Amiri',
    fontWeight: 600,
    fontRtlWeight: 700,
    fontSize: 46,
    uppercase: true,
    letterSpacingEm: 0.04,
    fill: '#FFFFFF',
    activeFill: '#FFFFFF',
    stroke: '#000000',
    strokeWidthEm: 0,
    shadow: { color: 'rgba(0, 0, 0, 0.45)', blur: 8, offsetY: 2 },
    glow: { color: 'rgba(255, 255, 255, 0.75)', blur: 14 },
    keywordStyle: {
      enabled: true,
      applyTo: 'keywords',
      fontLatin: 'Playfair Display',
      fontWeight: 900,
      uppercase: true,
      scale: 1.65,
      fill: '#EF233C',
      glow: { color: 'rgba(255, 32, 56, 0.92)', blur: 24 },
    },
    layoutMode: 'editorialStagger',
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 3,
    maxLinesRtl: 3,
    wordGapEm: 0.28,
    holdSec: 0.24,
    maxWords: 4,
    chunkAnim: { type: 'none', sec: 0.12, from: 1 },
    wordAnim: { type: 'blurFade', sec: 0.22, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: false,
    decorations: [],
  },
  {
    id: 'scribble-style',
    name: 'Editorial Scribble',
    fontLatin: 'Montserrat',
    fontRtl: 'Amiri',
    fontWeight: 700,
    fontRtlWeight: 700,
    fontSize: 56,
    uppercase: false,
    letterSpacingEm: 0,
    fill: '#FFFFFF',
    activeFill: '#FFFFFF',
    stroke: '#000000',
    strokeWidthEm: 0,
    shadow: { color: 'rgba(0, 0, 0, 0.5)', blur: 10, offsetY: 4 },
    keywordStyle: {
      enabled: true,
      applyTo: 'firstWord',
      fontLatin: 'Pacifico',
      fontWeight: 400,
      uppercase: false,
      scale: 1.16,
      fill: '#EF233C',
    },
    layoutMode: 'inline',
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 2,
    maxLinesRtl: 2,
    wordGapEm: 0.32,
    holdSec: 0.24,
    maxWords: 5,
    chunkAnim: { type: 'none', sec: 0.12, from: 1 },
    wordAnim: { type: 'riseFade', sec: 0.18, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: false,
    decorations: [
      {
        target: 'keywords',
        type: 'underline',
        color: '#EF233C',
        widthEm: 0.1,
        startOffsetSec: 0.04,
        durationSec: 0.28,
        wobble: 0.14,
        behind: false,
      },
    ],
  },
  {
    id: 'neo-type',
    name: 'Neo Type',
    fontLatin: 'Montserrat',
    fontRtl: 'Amiri',
    fontWeight: 700,
    fontRtlWeight: 700,
    fontSize: 48,
    uppercase: false,
    letterSpacingEm: -0.01,
    fill: '#F8FAFC',
    activeFill: '#F8FAFC',
    stroke: '#000000',
    strokeWidthEm: 0,
    shadow: { color: 'rgba(0, 0, 0, 0.45)', blur: 10, offsetY: 3 },
    keywordStyle: {
      enabled: true,
      applyTo: 'keywords',
      fontLatin: 'Montserrat',
      fontWeight: 900,
      uppercase: true,
      scale: 1.85,
      fill: '#B6F500',
    },
    layoutMode: 'editorialStagger',
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 3,
    maxLinesRtl: 3,
    wordGapEm: 0.28,
    holdSec: 0.24,
    maxWords: 5,
    chunkAnim: { type: 'none', sec: 0.12, from: 1 },
    wordAnim: { type: 'riseFade', sec: 0.16, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: false,
    decorations: [],
  },
  {
    id: 'pro-type',
    name: 'Pro Type',
    fontLatin: 'Playfair Display',
    fontRtl: 'Amiri',
    fontWeight: 600,
    fontRtlWeight: 700,
    fontStyle: 'italic',
    fontSize: 50,
    uppercase: false,
    letterSpacingEm: -0.02,
    fill: '#F8FAFC',
    activeFill: '#F8FAFC',
    stroke: '#000000',
    strokeWidthEm: 0,
    shadow: { color: 'rgba(0, 0, 0, 0.55)', blur: 10, offsetY: 4 },
    keywordStyle: {
      enabled: true,
      applyTo: 'keywords',
      fontLatin: 'Anton',
      fontWeight: 400,
      fontStyle: 'normal',
      uppercase: true,
      scale: 2.15,
      fill: '#C81E1E',
    },
    layoutMode: 'editorialStagger',
    staggerAlign: 'topRight',
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 3,
    maxLinesRtl: 3,
    wordGapEm: 0.28,
    holdSec: 0.24,
    maxWords: 5,
    chunkAnim: { type: 'none', sec: 0.12, from: 1 },
    wordAnim: { type: 'blurFade', sec: 0.2, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: false,
    decorations: [],
  },
  {
    id: 'goa-style',
    name: 'Goa Swirl',
    fontLatin: 'Montserrat',
    fontRtl: 'Amiri',
    fontWeight: 800,
    fontRtlWeight: 700,
    fontSize: 60,
    uppercase: false,
    letterSpacingEm: 0,
    fill: '#FFFFFF',
    activeFill: '#FFFFFF',
    stroke: '#000000',
    strokeWidthEm: 0,
    shadow: { color: 'rgba(0, 0, 0, 0.45)', blur: 10, offsetY: 3 },
    glow: { color: 'rgba(255, 255, 255, 0.42)', blur: 10 },
    keywordStyle: {
      enabled: true,
      applyTo: 'keywords',
      fontLatin: 'Montserrat',
      fontWeight: 800,
      fontStyle: 'italic',
      uppercase: false,
      scale: 1.08,
      fill: '#D8B4FE',
      glow: { color: 'rgba(192, 132, 252, 0.9)', blur: 18 },
    },
    layoutMode: 'inline',
    yFrac: 0.7,
    maxWidthFrac: 0.88,
    maxLines: 1,
    maxLinesRtl: 2,
    wordGapEm: 0.3,
    holdSec: 0.28,
    maxWords: 4,
    chunkAnim: { type: 'none', sec: 0.12, from: 1 },
    wordAnim: { type: 'charFade', sec: 0.26, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: false,
    decorations: [
      {
        target: 'chunk',
        type: 'dottedSwirl',
        color: '#A855F7',
        widthEm: 0.06,
        startOffsetSec: 0,
        durationSec: 0.65,
        wobble: 0.25,
        behind: false,
      },
    ],
  },
  {
    id: 'simple-rise',
    name: 'Simple Rise',
    fontLatin: 'Montserrat',
    fontRtl: 'Amiri',
    fontWeight: 700,
    fontRtlWeight: 700,
    fontSize: 62,
    uppercase: false,
    letterSpacingEm: 0,
    fill: '#FFFFFF',
    activeFill: '#FFFFFF',
    stroke: '#000000',
    strokeWidthEm: 0,
    shadow: { color: 'rgba(0, 0, 0, 0.5)', blur: 12, offsetY: 4 },
    layoutMode: 'inline',
    yFrac: 0.72,
    maxWidthFrac: 0.88,
    maxLines: 1,
    maxLinesRtl: 2,
    wordGapEm: 0.3,
    holdSec: 0.24,
    maxWords: 3,
    chunkAnim: { type: 'none', sec: 0.12, from: 1 },
    wordAnim: { type: 'riseFade', sec: 0.22, activeScale: 1.0 },
    activeBox: { enabled: false, color: '#2563EB', radiusEm: 0.2, paddingEm: 0.18 },
    showAllWordsInChunk: false,
    decorations: [],
  },
];

export function cloneTemplate(template: CaptionTemplate): CaptionTemplate {
  return JSON.parse(JSON.stringify(template)) as CaptionTemplate;
}

export function getPeakWordScale(template: CaptionTemplate): number {
  const { type, activeScale } = template.wordAnim;
  if (
    type === 'colorOnly' ||
    type === 'typewriter' ||
    type === 'riseFade' ||
    type === 'charFade'
  ) {
    return 1;
  }
  if (type === 'blurFade') {
    return 1.06;
  }
  if (type === 'bounce') {
    return 1 + Math.max(0, activeScale - 1) * 1.19;
  }
  return Math.max(1, activeScale);
}

export function getPresetById(id: string): CaptionTemplate {
  return cloneTemplate(
    PRESET_TEMPLATES.find((p) => p.id === id) ?? PRESET_TEMPLATES[0]
  );
}
