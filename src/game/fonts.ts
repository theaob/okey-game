import "@fontsource/rubik/600.css";
import "@fontsource/rubik/700.css";
import "@fontsource/rubik/800.css";
import "@fontsource/rubik/900.css";
import "@fontsource/lilita-one/400.css";
import "@fontsource/roboto-slab/800.css";
import "@fontsource/oswald/700.css";

/**
 * The one UI font used everywhere: canvas labels, buttons, menus and the logo.
 * Rubik (OFL), bundled with its latin-ext subset so Turkish letters render.
 */
export const UI_FONT = "Rubik, system-ui, sans-serif";

/** Weights for our three levels (code uses 700 = body, 800 = bold, 900 = heavy). */
const W = [600, 700, 800] as const;
export const fontWeight = (n: number) => W[n <= 700 ? 0 : n < 900 ? 1 : 2];

/** Tile number font candidates. Preview with ?tilefont=<name>; "pixel" keeps the pixel digits. */
const TILE_FONTS: Record<string, string> = {
  rubik: "900 {px}px Rubik",
  lilita: "400 {px}px 'Lilita One'",
  slab: "800 {px}px 'Roboto Slab'",
  oswald: "700 {px}px Oswald",
};
const tilePick = new URLSearchParams(location.search).get("tilefont") ?? "rubik";
/** Canvas font for tile numbers at a pixel size, or null for the pixel digits. */
export const tileFont = (px: number): string | null => TILE_FONTS[tilePick]?.replace("{px}", String(px)) ?? null;

/** Fonts load lazily; make sure every weight is ready before canvas text is drawn. */
export function loadFonts(): Promise<unknown> {
  const tile = tileFont(16);
  return Promise.all([
    ...W.map((w) => document.fonts.load(`${w} 16px ${UI_FONT}`, "AaĞğİıŞşÇçÖöÜü0123")),
    tile ? document.fonts.load(tile, "0123456789") : null,
  ]);
}
