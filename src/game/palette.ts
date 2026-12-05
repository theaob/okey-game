/** Original palette for the cel-shaded pixel look. */
export const PAL = {
  ink: "#1b1424",
  inkSoft: "#3a2c44",
  ivory: "#f6ecd2",
  ivoryHi: "#fffaf0",
  ivoryShade: "#dcc8a0",
  /** Secondary text on felt and panels: lighter than ivoryShade for contrast. */
  hint: "#f0e2c0",
  ivoryDeep: "#b0946a",
  feltHi: "#3f9468",
  felt: "#2f7a55",
  feltShade: "#256447",
  feltDeep: "#1b4d37",
  woodHi: "#b9764a",
  wood: "#8e5632",
  woodShade: "#6b3d22",
  woodDeep: "#4a2815",
  gold: "#f2c14e",
  goldShade: "#c48a1c",
  backTeal: "#2b6f8a",
  backTealHi: "#4592ad",
  backTealShade: "#1c4c60",
  white: "#ffffff",
  danger: "#d64545",
  btn: "#e0803a",
  btnHi: "#f6a85e",
  btnShade: "#a8541e",
  btnOff: "#4f4658",
  btnOffHi: "#665c70",
  btnOffShade: "#372f40",
  btnOffText: "#a99fb3",
} as const;

/** Number colors per tile color: [main, cel shadow]. */
export const TILE_INK: [string, string][] = [
  ["#d93a32", "#8e1d1a"], // red
  ["#e09a12", "#94600a"], // yellow
  ["#2f6fd6", "#1a3f82"], // blue
  ["#2a2a34", "#0d0d12"], // black
];

export const hex = (c: string) => parseInt(c.slice(1), 16);
