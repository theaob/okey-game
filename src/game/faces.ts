/** Little pixel portraits of the people at the table, picked by name so everyone keeps theirs. */
import type Phaser from "phaser";
import { PAL } from "./palette";
import { canvas, rect } from "./textures";

export const FACE = 20;

const SKIN: [string, string][] = [["#f2c79a", "#d09a68"], ["#dca271", "#b27a4c"], ["#a8714a", "#7f5033"], ["#f7d9ba", "#dbab86"]];
const HAIR: [string, string][] = [["#2b2230", "#16111b"], ["#6b3d22", "#4a2815"], ["#c9c4bd", "#958f88"], ["#b5652a", "#80431a"], ["#e0b04a", "#ab7d25"]];
const SHIRT = ["#c8302a", "#2a62c4", "#2f7a55", "#8a4fb0", "#e0803a"];
const BACK = ["#4592ad", "#c48a1c", "#7a5a9a", "#4f8f5f"];

function seedOf(name: string) {
  let h = 2166136261;
  for (const ch of name) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  // Mix, so names one letter apart don't look like twins.
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Texture key of a name's portrait; happy faces are for whoever wins. */
export function faceKey(scene: Phaser.Scene, name: string, happy = false): string {
  const key = `face-of:${name}:${happy}`;
  if (scene.textures.exists(key)) return key;
  const s = seedOf(name);
  const pick = <T>(list: readonly T[], shift: number) => list[(s >>> shift) % list.length]!;
  const [skin, skinShade] = pick(SKIN, 0);
  const [hair, hairShade] = pick(HAIR, 4);
  const shirt = pick(SHIRT, 9);
  const back = pick(BACK, 13);
  const style = (s >>> 17) % 5; // short, long, curly, flat cap, bald
  const extra = (s >>> 21) % 4; // rosy cheeks, glasses, freckles, earrings

  const [cv, ctx] = canvas(FACE, FACE);
  const px = (c: string, x: number, y: number, w = 1, h = 1) => rect(ctx, c, x, y, w, h);
  px(PAL.ink, 1, 0, 18, 20);
  px(PAL.ink, 0, 1, 20, 18);
  px(back, 1, 1, 18, 18);
  // Shoulders, neck, head.
  px(PAL.ink, 3, 15, 14, 4);
  px(shirt, 4, 16, 12, 3);
  px(skinShade, 8, 14, 4, 3);
  if (style === 1) px(hairShade, 4, 5, 12, 11);
  px(PAL.ink, 5, 4, 10, 11);
  px(skin, 6, 5, 8, 9);
  px(skinShade, 6, 13, 8, 1);
  if (style !== 1) px(skinShade, 5, 9, 1, 2), px(skinShade, 14, 9, 1, 2);
  // Hair or hat.
  if (style === 0) px(hair, 5, 3, 10, 3), px(hair, 5, 6, 1, 2), px(hair, 14, 6, 1, 2), px(hairShade, 9, 5, 5, 1);
  if (style === 1) px(hair, 5, 3, 10, 3), px(hair, 4, 5, 2, 9), px(hair, 14, 5, 2, 9), px(hairShade, 7, 5, 3, 1);
  if (style === 2) for (const [x, y] of [[4, 4], [6, 2], [9, 2], [12, 2], [14, 4]] as const) px(hair, x, y, 3, 3), px(hairShade, x + 1, y + 2, 1, 1);
  if (style === 3) px(shirt, 5, 2, 10, 3), px(PAL.ink, 4, 5, 12, 1), px("#ffffff", 7, 2, 3, 1);
  if (style === 4) px("#ffffff", 8, 5, 3, 1), px(hairShade, 5, 7, 1, 2), px(hairShade, 14, 7, 1, 2);
  // Eyes: open, or squeezed shut in a grin.
  if (happy) px(PAL.ink, 7, 8, 2, 1), px(PAL.ink, 11, 8, 2, 1);
  else px(PAL.ink, 8, 8, 1, 2), px(PAL.ink, 11, 8, 1, 2);
  if (extra === 1) px(PAL.ink, 6, 7, 8, 1), px(PAL.ink, 9, 8, 2, 1), px(PAL.ink, 6, 10, 3, 1), px(PAL.ink, 11, 10, 3, 1);
  if (extra === 0) px("#e07a6a", 6, 11, 2, 1), px("#e07a6a", 12, 11, 2, 1);
  if (extra === 2) px(skinShade, 7, 11), px(skinShade, 12, 11), px(skinShade, 6, 10), px(skinShade, 13, 10);
  if (extra === 3) px(PAL.gold, 5, 11), px(PAL.gold, 14, 11);
  if (happy) px(PAL.ink, 8, 11, 4, 2), px("#ffffff", 8, 11, 4, 1);
  else px("#8e3a2a", 9, 12, 2, 1);
  scene.textures.addCanvas(key, cv);
  return key;
}
