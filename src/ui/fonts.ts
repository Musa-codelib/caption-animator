/**
 * Ensures required Google Fonts are loaded via document.fonts.load before drawing or exporting.
 * Fails gracefully when offline so system fallbacks still render without throwing.
 */

const REQUIRED_FONT_SPECS = [
  '400 48px "Anton"',
  '400 48px "Bebas Neue"',
  '600 48px "Montserrat"',
  '700 48px "Montserrat"',
  '800 48px "Montserrat"',
  '900 48px "Montserrat"',
  'italic 800 48px "Montserrat"',
  '400 48px "Amiri"',
  '700 48px "Amiri"',
  '700 48px "Caveat"',
  '700 48px "JetBrains Mono"',
  '700 48px "Playfair Display"',
  '900 48px "Playfair Display"',
  'italic 600 48px "Playfair Display"',
  '400 48px "Pacifico"',
];

let fontsLoadPromise: Promise<void> | null = null;

export async function ensureCaptionFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return;
  }
  if (!fontsLoadPromise) {
    fontsLoadPromise = (async () => {
      const timeout = new Promise<void>((resolve) => setTimeout(resolve, 2500));
      const loaders = Promise.allSettled(
        REQUIRED_FONT_SPECS.map((spec) => document.fonts.load(spec))
      ).then(() => undefined);
      await Promise.race([loaders, timeout]);
      try {
        await Promise.race([document.fonts.ready, timeout]);
      } catch {
        // Ignore font readiness errors when offline
      }
    })();
  }
  return fontsLoadPromise;
}

export async function loadTemplateFonts(
  fontLatin: string,
  fontRtl: string,
  weight: number,
  fontStyle: 'normal' | 'italic' = 'normal'
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1500));
  const stylePrefix = fontStyle === 'italic' ? 'italic ' : '';
  const tasks = [
    document.fonts.load(`${stylePrefix}${weight} 48px "${fontLatin}"`),
    document.fonts.load(`700 48px "${fontRtl}"`),
  ];
  await Promise.race([Promise.allSettled(tasks), timeout]);
}
