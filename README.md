# Caption Animator

# Caption Animator

Browser-only kinetic caption generator that turns word-level transcripts (`.json` or `.srt`) into animated Canvas 2D captions with live preview and transparent alpha export (PNG `.zip` sequence, WebM VP9 with alpha, or burned-in composite video).

## Preview

![Caption Animator UI](public/assets/ui-screenshot.png)

## Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript |
| **Build Tool** | Vite 8 |
| **Styling** | Tailwind CSS + @tailwindcss/vite |
| **Animation** | motion (Framer Motion) |
| **Icons** | Lucide React |
| **Video Export** | WebCodecs (VideoEncoder), MediaRecorder, webm-muxer |
| **Runtime** | Browser-only (no backend required) |

## The Problem

Everywhere we looked, creators reaching millions of views were using beautifully animated, polished captions — and almost all of them were built by hand in professional tools like After Effects or DaVinci Resolve. That takes real time, real skill and expensive software, while most captioning apps kept shipping the same generic, basic animations.

## The Solution

Caption Animator bridges the gap between professional quality and accessible tools. Create viral-worthy animated captions without:
- Spending hours learning complex software
- Paying for expensive subscriptions
- Compromising on animation quality

## Features

### 15 Viral Preset Templates
We added 15 viral preset templates in version 1 — professionally designed animations that creators are actually using on TikTok, YouTube, and Instagram.

### Granular Control
The tool is very granular — you have complete control over:
- Individual word animations
- Keyword highlighting
- Scribble effects
- Typography and styling
- Layout and timing

### Browser-Based
No downloads needed. Everything runs in your browser using modern Web APIs like WebCodecs and MediaRecorder for high-quality video export.

## Architecture

- `src/engine/` — Pure, framework-free TypeScript modules (no React, no DOM except the passed Canvas 2D context, no `Math.random`):
  - `core.ts`: transcript normalization (`normalize`), `.srt`/JSON parsing, chunking (`chunk`), and local keyword heuristic (`autoPickKeywords`).
  - `state.ts`: pure `getCaptionState(t, chunks, template)` lookup.
  - `layout.ts`: integer font-size shrink loop, strict Canvas 2D measurement, active-scale reservation, RTL flow, and `runLayoutSelfTest`.
  - `decorations.ts`: procedural `mulberry32`-seeded scribble & highlight paths (`underline`, `circle`, `marker`, `arrow`, `strike`).
  - `draw.ts`: pure `renderFrame(ctx, W, H, t, chunks, template, keywords)` renderer.
  - `templates.ts`: plain JSON template definitions and the 8 built-in presets.
  - `ease.ts`, `prng.ts`, `demos.ts`.
- `src/export/` — Deterministic frame-stepped PNG sequence `.zip` (`STORE` + CRC-32), WebCodecs VP9 alpha `.webm` (`webm-muxer`), and real-time composite video export.
- `src/ui/` — React + Tailwind studio UI shell.

## Template JSON Fields

All spatial sizes are defined for a `1080px` reference canvas width and scale proportionally with `W / 1080`.

| Field | Type | Description |
| --- | --- | --- |
| `id`, `name` | `string` | Unique identifier and display name |
| `fontLatin`, `fontRtl` | `string` | Font families for Latin (`"Anton"`, `"Bebas Neue"`, `"Montserrat"`, `"Playfair Display"`, `"Pacifico"`, `"Caveat"`, `"JetBrains Mono"`) and Arabic (`"Amiri"`) |
| `fontWeight`, `fontRtlWeight`, `fontStyle` | `number`, `string?` | Numeric weights (`400`–`900`) and optional `"normal" \| "italic"` |
| `fontSize` | `number` | Base font size at `1080px` canvas width |
| `uppercase` | `boolean` | Uppercases Latin words before measuring and painting |
| `letterSpacingEm` | `number` | Extra tracking in `em` units (ignored for RTL to keep Arabic letters joined) |
| `fill`, `fillGradient`, `activeFill` | `string`, `{ top, bottom }?` | Base text color, optional vertical gradient, and active spoken word color |
| `alternateActiveFills` | `string[]?` | Optional cycling palette for active words (e.g. Pop Bounce) |
| `stroke`, `strokeWidthEm` | `string`, `number` | Outline color and stroke width relative to font size |
| `shadow`, `glow` | `{ color, blur, offsetY }`, `{ color, blur }?` | Drop shadow and luminous outer glow parameters (scaled by `W / 1080`) |
| `keywordStyle` | `object?` | Optional per-keyword or first-word font, scale, italic, uppercase, gradient, and glow override |
| `layoutMode` | `"inline" \| "editorialStagger"?` | Inline wrapping flow or 3-tier staggered hero layout |
| `yFrac` | `number` | Vertical block anchor (`0.0` top – `1.0` bottom) |
| `maxWidthFrac` | `number` | Maximum line width fraction (always clamped inside `[3% W, 97% W]`) |
| `maxLines`, `maxLinesRtl` | `number` | Max wrapped lines (`maxLinesRtl` defaults to at least `2` for Arabic) |
| `wordGapEm` | `number` | Horizontal space between words in `em` |
| `holdSec` | `number` | Tail hold duration after `chunk.end` (capped at next chunk start) |
| `maxWords` | `number` | Recommended words per chunk (`1..6`) |
| `chunkAnim` | `{ type, sec, from }` | Chunk entrance: `"pop" \| "slideUp" \| "fade" \| "none"` |
| `wordAnim` | `{ type, sec, activeScale }` | Word animation: `"pop" \| "bounce" \| "colorOnly" \| "typewriter" \| "karaokeSweep" \| "blurFade" \| "riseFade" \| "charFade"` |
| `activeBox` | `{ enabled, color, radiusEm, paddingEm }` | Rounded highlight pill behind the active word |
| `showAllWordsInChunk` | `boolean` | `true` shows full chunk; `false` reveals words progressively as spoken |
| `decorations` | `DecorationRule[]` | Array of `{ target: "keywords" \| "all" \| "every-nth" \| "chunk", nth?, type, color, widthEm, startOffsetSec, durationSec, wobble, behind, arrowFrom? }` (`type` includes `dottedSwirl`) |

## Adding a New Preset

Adding a preset requires **zero engine changes**:

1. Open `src/engine/templates.ts`.
2. Append a new `CaptionTemplate` object to `PRESET_TEMPLATES` (or export/load any matching JSON file directly via **Load** in the right panel).
3. If your preset introduces a new Google Font, include its `<link>` in `index.html` and add its spec to `REQUIRED_FONT_SPECS` in `src/ui/fonts.ts`.

## For Support or Feedback

Let us know what you'd like to see in future versions!
