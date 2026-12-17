/**
 * Font catalog & loader for open-source Google Fonts.
 * Ensures required font families, weights, and styles are loaded via document.fonts.load
 * before drawing or exporting. Fails gracefully when offline.
 */

export interface FontWeightOption {
  value: number;
  label: string;
}

export interface FontCatalogEntry {
  value: string;
  label: string;
  category: 'Display' | 'Sans' | 'Serif' | 'Script' | 'Mono' | 'Arabic' | 'Urdu';
  weights: FontWeightOption[];
  hasItalic: boolean;
  defaultWeight: number;
}

const W = {
  400: { value: 400, label: 'Regular (400)' },
  500: { value: 500, label: 'Medium (500)' },
  600: { value: 600, label: 'SemiBold (600)' },
  700: { value: 700, label: 'Bold (700)' },
  800: { value: 800, label: 'ExtraBold (800)' },
  900: { value: 900, label: 'Black (900)' },
} as const;

export const LATIN_FONT_CATALOG: FontCatalogEntry[] = [
  {
    value: 'Anton',
    label: 'Anton (Display)',
    category: 'Display',
    weights: [W[400]],
    hasItalic: false,
    defaultWeight: 400,
  },
  {
    value: 'Bebas Neue',
    label: 'Bebas Neue (Tall Condensed)',
    category: 'Display',
    weights: [W[400]],
    hasItalic: false,
    defaultWeight: 400,
  },
  {
    value: 'Oswald',
    label: 'Oswald (Condensed)',
    category: 'Display',
    weights: [W[400], W[500], W[600], W[700]],
    hasItalic: false,
    defaultWeight: 700,
  },
  {
    value: 'Bangers',
    label: 'Bangers (Comic Display)',
    category: 'Display',
    weights: [W[400]],
    hasItalic: false,
    defaultWeight: 400,
  },
  {
    value: 'Syne',
    label: 'Syne (Editorial Display)',
    category: 'Display',
    weights: [W[500], W[600], W[700], W[800]],
    hasItalic: false,
    defaultWeight: 800,
  },
  {
    value: 'Montserrat',
    label: 'Montserrat (Geometric)',
    category: 'Sans',
    weights: [W[400], W[500], W[600], W[700], W[800], W[900]],
    hasItalic: true,
    defaultWeight: 800,
  },
  {
    value: 'Poppins',
    label: 'Poppins (Clean Sans)',
    category: 'Sans',
    weights: [W[400], W[500], W[600], W[700], W[800], W[900]],
    hasItalic: true,
    defaultWeight: 700,
  },
  {
    value: 'Outfit',
    label: 'Outfit (Modern Sans)',
    category: 'Sans',
    weights: [W[400], W[500], W[600], W[700], W[800], W[900]],
    hasItalic: false,
    defaultWeight: 700,
  },
  {
    value: 'Plus Jakarta Sans',
    label: 'Plus Jakarta Sans',
    category: 'Sans',
    weights: [W[400], W[500], W[600], W[700], W[800]],
    hasItalic: true,
    defaultWeight: 700,
  },
  {
    value: 'DM Sans',
    label: 'DM Sans (Neutral)',
    category: 'Sans',
    weights: [W[400], W[500], W[700], W[800], W[900]],
    hasItalic: true,
    defaultWeight: 700,
  },
  {
    value: 'Rubik',
    label: 'Rubik (Rounded Sans)',
    category: 'Sans',
    weights: [W[400], W[500], W[600], W[700], W[800], W[900]],
    hasItalic: true,
    defaultWeight: 700,
  },
  {
    value: 'Playfair Display',
    label: 'Playfair Display (Serif)',
    category: 'Serif',
    weights: [W[400], W[500], W[600], W[700], W[800], W[900]],
    hasItalic: true,
    defaultWeight: 700,
  },
  {
    value: 'Lora',
    label: 'Lora (Editorial Serif)',
    category: 'Serif',
    weights: [W[400], W[500], W[600], W[700]],
    hasItalic: true,
    defaultWeight: 700,
  },
  {
    value: 'Cinzel',
    label: 'Cinzel (Classic Serif)',
    category: 'Serif',
    weights: [W[400], W[600], W[700], W[800], W[900]],
    hasItalic: false,
    defaultWeight: 700,
  },
  {
    value: 'Pacifico',
    label: 'Pacifico (Brush Script)',
    category: 'Script',
    weights: [W[400]],
    hasItalic: false,
    defaultWeight: 400,
  },
  {
    value: 'Caveat',
    label: 'Caveat (Handwritten)',
    category: 'Script',
    weights: [W[400], W[500], W[600], W[700]],
    hasItalic: false,
    defaultWeight: 700,
  },
  {
    value: 'JetBrains Mono',
    label: 'JetBrains Mono (Code)',
    category: 'Mono',
    weights: [W[400], W[600], W[700], W[800]],
    hasItalic: true,
    defaultWeight: 700,
  },
];

export const RTL_FONT_CATALOG: FontCatalogEntry[] = [
  {
    value: 'Noto Nastaliq Urdu',
    label: 'Noto Nastaliq Urdu (Urdu Nastaliq)',
    category: 'Urdu',
    weights: [W[400], W[500], W[600], W[700]],
    hasItalic: false,
    defaultWeight: 700,
  },
  {
    value: 'Gulzar',
    label: 'Gulzar (Urdu Nastaliq Display)',
    category: 'Urdu',
    weights: [W[400]],
    hasItalic: false,
    defaultWeight: 400,
  },
  {
    value: 'Amiri',
    label: 'Amiri (Classical Naskh)',
    category: 'Arabic',
    weights: [W[400], W[700]],
    hasItalic: true,
    defaultWeight: 700,
  },
  {
    value: 'Cairo',
    label: 'Cairo (Modern Sans)',
    category: 'Arabic',
    weights: [W[400], W[500], W[600], W[700], W[800], W[900]],
    hasItalic: false,
    defaultWeight: 700,
  },
  {
    value: 'Tajawal',
    label: 'Tajawal (Clean Geometric)',
    category: 'Arabic',
    weights: [W[400], W[500], W[700], W[800], W[900]],
    hasItalic: false,
    defaultWeight: 700,
  },
  {
    value: 'Noto Kufi Arabic',
    label: 'Noto Kufi Arabic (Display)',
    category: 'Arabic',
    weights: [W[400], W[600], W[700], W[800], W[900]],
    hasItalic: false,
    defaultWeight: 700,
  },
];

export function getFontEntry(
  family: string,
  kind: 'latin' | 'rtl' = 'latin'
): FontCatalogEntry {
  const list = kind === 'rtl' ? RTL_FONT_CATALOG : LATIN_FONT_CATALOG;
  return (
    list.find((f) => f.value === family) ??
    LATIN_FONT_CATALOG.find((f) => f.value === family) ??
    list[0]
  );
}

export function snapFontWeight(
  family: string,
  requestedWeight: number,
  kind: 'latin' | 'rtl' = 'latin'
): number {
  const entry = getFontEntry(family, kind);
  if (entry.weights.some((w) => w.value === requestedWeight)) {
    return requestedWeight;
  }
  let best = entry.defaultWeight;
  let bestDiff = Infinity;
  for (const w of entry.weights) {
    const diff = Math.abs(w.value - requestedWeight);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = w.value;
    }
  }
  return best;
}

const REQUIRED_FONT_SPECS = [
  '400 48px "Anton"',
  '400 48px "Bebas Neue"',
  '400 48px "Bangers"',
  '700 48px "Oswald"',
  '800 48px "Syne"',
  '600 48px "Montserrat"',
  '700 48px "Montserrat"',
  '800 48px "Montserrat"',
  '900 48px "Montserrat"',
  'italic 800 48px "Montserrat"',
  '700 48px "Poppins"',
  '700 48px "Outfit"',
  '700 48px "Plus Jakarta Sans"',
  '700 48px "DM Sans"',
  '700 48px "Rubik"',
  '400 48px "Amiri"',
  '700 48px "Amiri"',
  '700 48px "Cairo"',
  '700 48px "Tajawal"',
  '700 48px "Noto Kufi Arabic"',
  '700 48px "Noto Nastaliq Urdu"',
  '400 48px "Gulzar"',
  '700 48px "Caveat"',
  '700 48px "JetBrains Mono"',
  '700 48px "Playfair Display"',
  '900 48px "Playfair Display"',
  'italic 600 48px "Playfair Display"',
  '700 48px "Lora"',
  '700 48px "Cinzel"',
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
  fontStyle: 'normal' | 'italic' = 'normal',
  rtlWeight = 700,
  keywordFont?: { family: string; weight: number; style?: 'normal' | 'italic' }
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1500));
  const stylePrefix = fontStyle === 'italic' ? 'italic ' : '';
  const tasks = [
    document.fonts.load(`${stylePrefix}${weight} 48px "${fontLatin}"`),
    document.fonts.load(`${rtlWeight} 48px "${fontRtl}"`),
  ];
  if (keywordFont?.family) {
    const kwPrefix = keywordFont.style === 'italic' ? 'italic ' : '';
    tasks.push(
      document.fonts.load(`${kwPrefix}${keywordFont.weight} 48px "${keywordFont.family}"`)
    );
  }
  await Promise.race([Promise.allSettled(tasks), timeout]);
}
