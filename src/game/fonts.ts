import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "@fontsource/nunito/900.css";
import "@fontsource/fredoka/500.css";
import "@fontsource/fredoka/600.css";
import "@fontsource/fredoka/700.css";
import "@fontsource/rubik/600.css";
import "@fontsource/rubik/700.css";
import "@fontsource/rubik/800.css";
import "@fontsource/baloo-2/600.css";
import "@fontsource/baloo-2/700.css";
import "@fontsource/baloo-2/800.css";

/** Font candidates (all OFL, all with Turkish letters). Preview with ?font=<name>. */
const FAMILIES: Record<string, string> = {
  nunito: "Nunito",
  fredoka: "Fredoka",
  rubik: "Rubik",
  baloo: "'Baloo 2'",
};
const pick = new URLSearchParams(location.search).get("font") ?? "nunito";

/** The one UI font used everywhere: canvas labels, buttons, menus and the logo. */
export const UI_FONT = `${FAMILIES[pick] ?? FAMILIES.nunito}, system-ui, sans-serif`;

/** Weights per family differ a little; map our three levels onto each. */
const WEIGHTS: Record<string, [number, number, number]> = {
  nunito: [700, 800, 900], fredoka: [500, 600, 700], rubik: [600, 700, 800], baloo: [600, 700, 800],
};
const W = WEIGHTS[pick] ?? WEIGHTS.nunito!;
/** Map the Nunito-style weights used in code (700/800/900) onto the chosen family. */
export const fontWeight = (n: number) => W[n <= 700 ? 0 : n < 900 ? 1 : 2]!;

/** Fonts load lazily; make sure every weight is ready before canvas text is drawn. */
export function loadFonts(): Promise<unknown> {
  return Promise.all(W.map((w) => document.fonts.load(`${w} 16px ${UI_FONT}`, "AaĞğİıŞşÇçÖöÜü0123")));
}
