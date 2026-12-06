import "@fontsource/rubik/600.css";
import "@fontsource/rubik/700.css";
import "@fontsource/rubik/800.css";
import "@fontsource/roboto-slab/800.css";

/**
 * The one UI font used everywhere: canvas labels, buttons, menus and the logo.
 * Rubik (OFL), bundled with its latin-ext subset so Turkish letters render.
 */
export const UI_FONT = "Rubik, system-ui, sans-serif";

/** Weights for our three levels (code uses 700 = body, 800 = bold, 900 = heavy). */
const W = [600, 700, 800] as const;
export const fontWeight = (n: number) => W[n <= 700 ? 0 : n < 900 ? 1 : 2];

/** Tile numbers: Roboto Slab (Apache 2.0), like the printed numbers on real okey tiles. */
export const tileFont = (px: number): string => `800 ${px}px 'Roboto Slab'`;

/** Fonts load lazily; make sure every weight is ready before canvas text is drawn. */
export function loadFonts(): Promise<unknown> {
  return Promise.all([
    ...W.map((w) => document.fonts.load(`${w} 16px ${UI_FONT}`, "AaĞğİıŞşÇçÖöÜü0123")),
    document.fonts.load(tileFont(16), "0123456789"),
  ]);
}
