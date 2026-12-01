import React, { useEffect, useRef } from 'react';
import { Chunk, KeywordsMap } from '../engine/core';
import { renderFrame } from '../engine/draw';
import { CaptionTemplate } from '../engine/templates';

interface TemplateThumbnailProps {
  template: CaptionTemplate;
  fontsReady: boolean;
}

const THUMB_CHUNKS: Chunk[] = [
  {
    id: 'thumb_c0',
    start: 0,
    end: 1.5,
    rtl: false,
    words: [
      { id: 'thumb_w0', text: 'Make', bare: 'make', start: 0, end: 0.45, rtl: false },
      { id: 'thumb_w1', text: 'words', bare: 'words', start: 0.45, end: 1.0, rtl: false },
      { id: 'thumb_w2', text: 'pop!', bare: 'pop', start: 1.0, end: 1.5, rtl: false },
    ],
  },
];

const THUMB_KEYWORDS: KeywordsMap = {
  thumb_w1: {
    wordStyleEnabled: true,
    scribbleEnabled: true,
    type: 'underline',
    color: '#F59E0B',
    followTemplate: true,
  },
};

export const TemplateThumbnail: React.FC<TemplateThumbnailProps> = ({ template, fontsReady }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 540;
    const H = 300;
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;

    const isStagger = template.layoutMode === 'editorialStagger';
    const hasChunkDec = template.decorations.some((d) => d.target === 'chunk');

    const thumbTemplate: CaptionTemplate = {
      ...template,
      yFrac: hasChunkDec ? 0.42 : 0.5,
      fontSize: isStagger
        ? Math.min(template.fontSize * 1.15, 72)
        : Math.min(template.fontSize * 1.4, 132),
      maxLines: isStagger ? 3 : 1,
      chunkAnim: { ...template.chunkAnim, sec: 0 },
    };

    const sampleT = template.showAllWordsInChunk ? 0.72 : 1.38;

    renderFrame(ctx, W, H, sampleT, THUMB_CHUNKS, thumbTemplate, THUMB_KEYWORDS, {
      clear: true,
    });
  }, [template, fontsReady]);

  return (
    <canvas
      ref={canvasRef}
      width={540}
      height={300}
      className="w-full h-16 rounded bg-[#0E1117] checkerboard-dark block"
    />
  );
};
