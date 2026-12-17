/**
 * Built-in demo transcripts and aspect ratio definitions.
 */

import { RawWordInput } from './core';

export interface AspectRatioOption {
  id: '9:16' | '16:9' | '1:1' | '4:5';
  label: string;
  width: number;
  height: number;
}

export const ASPECT_RATIOS: AspectRatioOption[] = [
  { id: '9:16', label: '9:16 Vertical', width: 1080, height: 1920 },
  { id: '16:9', label: '16:9 Landscape', width: 1920, height: 1080 },
  { id: '1:1', label: '1:1 Square', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5 Portrait', width: 1080, height: 1350 },
];

export const ENGLISH_DEMO_RAW: RawWordInput[] = [
  { word: 'Most', start: 0.15, end: 0.45 },
  { word: 'creators', start: 0.48, end: 0.92 },
  { word: 'spend', start: 0.95, end: 1.32 },
  { word: 'hours', start: 1.35, end: 1.85 },
  { word: 'animating', start: 1.9, end: 2.55 },
  { word: 'captions.', start: 2.58, end: 3.2 },
  // realistic pause
  { word: 'What', start: 3.7, end: 3.95 },
  { word: 'if', start: 3.97, end: 4.15 },
  { word: 'your', start: 4.18, end: 4.42 },
  { word: 'words', start: 4.45, end: 4.88 },
  { word: 'moved', start: 4.92, end: 5.32 },
  { word: 'with', start: 5.35, end: 5.58 },
  { word: '10x', start: 5.62, end: 6.18 },
  { word: 'more', start: 6.22, end: 6.55 },
  { word: 'punch?', start: 6.58, end: 7.2 },
  // realistic pause
  { word: 'Drop', start: 7.75, end: 8.1 },
  { word: 'your', start: 8.12, end: 8.35 },
  { word: 'transcript,', start: 8.38, end: 9.05 },
  { word: 'pick', start: 9.25, end: 9.55 },
  { word: 'a', start: 9.57, end: 9.7 },
  { word: 'kinetic', start: 9.74, end: 10.25 },
  { word: 'style,', start: 10.28, end: 10.78 },
  { word: 'and', start: 10.95, end: 11.15 },
  { word: 'export', start: 11.18, end: 11.72 },
  { word: 'crisp', start: 11.75, end: 12.18 },
  { word: 'transparent', start: 12.22, end: 12.92 },
  { word: 'frames', start: 12.95, end: 13.45 },
  { word: 'in', start: 13.48, end: 13.65 },
  { word: 'seconds!', start: 13.68, end: 14.25 },
];

export const ARABIC_MIXED_DEMO_RAW: RawWordInput[] = [
  { word: 'صَنَاعَةُ', start: 0.2, end: 0.72 },
  { word: 'المُحْتَوَى', start: 0.75, end: 1.38 },
  { word: 'الْيَوْمَ', start: 1.42, end: 1.98 },
  { word: 'تَحْتَاجُ', start: 2.02, end: 2.58 },
  { word: 'سُرْعَةً', start: 2.62, end: 3.18 },
  { word: 'وَجَوْدَةً!', start: 3.22, end: 3.88 },
  // pause
  { word: 'مَعَ', start: 4.45, end: 4.78 },
  { word: 'تَصْمِيمِ', start: 4.82, end: 5.4 },
  { word: 'Alpha', start: 5.44, end: 5.95 },
  { word: 'وَالحَرَكَةِ', start: 6.0, end: 6.65 },
  { word: 'الدَّقِيقَةِ،', start: 6.68, end: 7.42 },
  // pause
  { word: 'تَظْهَرُ', start: 7.95, end: 8.48 },
  { word: 'النُّصُوصُ', start: 8.52, end: 9.15 },
  { word: 'بِوُضُوحٍ', start: 9.18, end: 9.82 },
  { word: '4K', start: 9.86, end: 10.42 },
  { word: 'فِي', start: 10.46, end: 10.74 },
  { word: 'كُلِّ', start: 10.78, end: 11.18 },
  { word: 'إِطَارٍ', start: 11.22, end: 11.78 },
  { word: 'Canvas.', start: 11.82, end: 12.5 },
];

export const URDU_DEMO_RAW: RawWordInput[] = [
  { word: 'آج', start: 0.2, end: 0.55 },
  { word: 'ہم', start: 0.58, end: 0.85 },
  { word: 'بات', start: 0.88, end: 1.25 },
  { word: 'کریں', start: 1.28, end: 1.7 },
  { word: 'گے', start: 1.72, end: 2.05 },
  { word: 'کہ', start: 2.08, end: 2.3 },
  { word: 'ویڈیو', start: 2.34, end: 2.9 },
  { word: 'کیپشنز', start: 2.94, end: 3.6 },
  // pause
  { word: 'کیسے', start: 4.1, end: 4.5 },
  { word: 'بنائیں', start: 4.54, end: 5.1 },
  { word: '4K', start: 5.14, end: 5.6 },
  { word: 'میں،', start: 5.64, end: 6.1 },
  // pause
  { word: 'بالکل', start: 6.6, end: 7.1 },
  { word: 'آسان', start: 7.14, end: 7.6 },
  { word: 'طریقے', start: 7.64, end: 8.15 },
  { word: 'سے!', start: 8.18, end: 8.7 },
];

export const ROMAN_URDU_DEMO_RAW: RawWordInput[] = [
  { word: 'Aaj', start: 0.2, end: 0.55 },
  { word: 'hum', start: 0.58, end: 0.85 },
  { word: 'baat', start: 0.88, end: 1.25 },
  { word: 'karenge', start: 1.28, end: 1.9 },
  { word: 'ke', start: 1.93, end: 2.15 },
  { word: 'video', start: 2.18, end: 2.7 },
  { word: 'captions', start: 2.74, end: 3.4 },
  // pause
  { word: 'kaise', start: 3.9, end: 4.3 },
  { word: 'banayein', start: 4.34, end: 4.95 },
  { word: '4K', start: 4.99, end: 5.45 },
  { word: 'mein,', start: 5.49, end: 5.95 },
  // pause
  { word: 'bilkul', start: 6.45, end: 6.95 },
  { word: 'aasan', start: 6.99, end: 7.45 },
  { word: 'tareeqe', start: 7.49, end: 8.0 },
  { word: 'se!', start: 8.03, end: 8.55 },
];
