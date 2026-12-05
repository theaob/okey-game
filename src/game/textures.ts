import Phaser from "phaser";
import { PAL, TILE_INK } from "./palette";
import { drawBigNumber, drawText, textWidth } from "./pixelfont";

export const TILE_W = 16;
export const TILE_H = 22;
export const MINI_W = 12;
export const MINI_H = 16;
export const GAME_W = 288;
export const GAME_H = 512;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/**
 * Cel-shaded block: ink outline with clipped corners, flat highlight band on top,
 * flat body, and a hard shadow band at the bottom for thickness.
 */
function celBlock(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  hi: string, base: string, shade: string, deep: string, thick: number,
) {
  rect(ctx, PAL.ink, x + 1, y, w - 2, h);
  rect(ctx, PAL.ink, x, y + 1, w, h - 2);
  rect(ctx, deep, x + 1, y + 1, w - 2, h - 2);
  rect(ctx, shade, x + 1, y + 1, w - 2, h - 2 - 1);
  rect(ctx, base, x + 1, y + 1, w - 2, h - 2 - thick);
  rect(ctx, hi, x + 2, y + 1, w - 4, 1);
  rect(ctx, hi, x + 1, y + 2, 1, Math.max(0, h - 4 - thick));
}

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string, shade: string) {
  const px = [[0, -3], [0, -2], [-1, -1], [0, -1], [1, -1], [-3, 0], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [3, 0],
    [-1, 1], [0, 1], [1, 1], [-2, 2], [-1, 2], [1, 2], [2, 2], [-2, 3], [2, 3]];
  for (const [dx, dy] of px) rect(ctx, shade, cx + dx!, cy + dy! + 1, 1, 1);
  for (const [dx, dy] of px) rect(ctx, color, cx + dx!, cy + dy!, 1, 1);
}

export function tileKey(color: number, value: number, joker: boolean, mini = false) {
  return `${mini ? "m" : "t"}-${joker ? "j" : `${color}-${value}`}`;
}

/** Builds every texture the game needs, procedurally, once at boot. */
export function buildTextures(scene: Phaser.Scene) {
  const tex = scene.textures;
  for (const mini of [false, true]) {
    const w = mini ? MINI_W : TILE_W;
    const h = mini ? MINI_H : TILE_H;
    const thick = mini ? 2 : 4;
    const faces: [number, number, boolean][] = [[0, 0, true]];
    for (let c = 0; c < 4; c++) for (let v = 1; v <= 13; v++) faces.push([c, v, false]);
    for (const [c, v, joker] of faces) {
      const [cv, ctx] = canvas(w + 1, h + 1);
      rect(ctx, "rgba(27,20,36,0.35)", 2, 2, w - 1, h - 1); // drop shadow
      celBlock(ctx, 0, 0, w, h, PAL.ivoryHi, PAL.ivory, PAL.ivoryShade, PAL.ivoryDeep, thick);
      const faceH = h - thick;
      if (joker) {
        star(ctx, Math.floor(w / 2), Math.floor(faceH / 2), PAL.gold, PAL.goldShade);
      } else {
        const [ink, inkShade] = TILE_INK[c]!;
        const s = String(v);
        if (mini) {
          const x = Math.floor((w - textWidth(s, 1)) / 2);
          drawText(ctx, s, x, 4, inkShade, 1);
          drawText(ctx, s, x, 3, ink, 1);
        } else {
          const tw = s.length * 6 - 1;
          const x = Math.floor((w - tw) / 2);
          drawBigNumber(ctx, v, x, 4, inkShade);
          drawBigNumber(ctx, v, x, 3, ink);
          // Color pip below the number.
          rect(ctx, inkShade, 6, 15, 4, 2);
          rect(ctx, ink, 6, 14, 4, 2);
        }
      }
      tex.addCanvas(tileKey(c, v, joker, mini), cv);
    }
  }

  // Tile back (pile).
  {
    const [cv, ctx] = canvas(TILE_W + 1, TILE_H + 1);
    rect(ctx, "rgba(27,20,36,0.35)", 2, 2, TILE_W - 1, TILE_H - 1);
    celBlock(ctx, 0, 0, TILE_W, TILE_H, PAL.backTealHi, PAL.backTeal, PAL.backTealShade, PAL.ink, 4);
    for (let yy = 4; yy < 15; yy += 3) for (let xx = 4; xx < 13; xx += 3) rect(ctx, PAL.backTealHi, xx, yy, 1, 1);
    tex.addCanvas("tile-back", cv);
  }

  // Okey marker (small gold corner star).
  {
    const [cv, ctx] = canvas(5, 5);
    star(ctx, 2, 1, PAL.gold, PAL.ink);
    tex.addCanvas("okey-mark", cv);
  }

  // Table: felt with dithered cel bands and a wooden rim.
  {
    const [cv, ctx] = canvas(GAME_W, GAME_H);
    rect(ctx, PAL.feltDeep, 0, 0, GAME_W, GAME_H);
    const cx = GAME_W / 2;
    const cy = 210;
    for (let y = 0; y < GAME_H; y++)
      for (let x = 0; x < GAME_W; x++) {
        const d = Math.hypot((x - cx) / 1.0, (y - cy) / 1.35);
        const dither = (x + y) % 2 === 0 ? 4 : -4;
        const col = d + dither < 95 ? PAL.feltHi : d + dither < 150 ? PAL.felt : d + dither < 200 ? PAL.feltShade : PAL.feltDeep;
        if (col !== PAL.feltDeep) rect(ctx, col, x, y, 1, 1);
      }
    // Felt weave specks.
    for (let i = 0; i < 400; i++) {
      const x = (i * 97) % GAME_W;
      const y = (i * 61 + (i % 7) * 13) % 360;
      rect(ctx, "rgba(255,255,255,0.06)", x, y, 1, 1);
    }
    tex.addCanvas("table", cv);
  }

  // Rack board: 2 rows of 15 slots.
  {
    const w = 284;
    const h = 66;
    const [cv, ctx] = canvas(w, h);
    celBlock(ctx, 0, 0, w, h, PAL.woodHi, PAL.wood, PAL.woodShade, PAL.woodDeep, 5);
    for (const ry of [6, 33]) {
      rect(ctx, PAL.woodShade, 4, ry + TILE_H + 1, w - 8, 3);
      rect(ctx, PAL.woodDeep, 4, ry + TILE_H + 3, w - 8, 1);
    }
    // Wood grain lines.
    for (let i = 0; i < 9; i++) rect(ctx, PAL.woodShade, 10 + i * 31, 3 + (i % 3) * 9, 12, 1);
    tex.addCanvas("rack", cv);
  }

  // Slot highlight for drop targets.
  {
    const [cv, ctx] = canvas(TILE_W, TILE_H);
    ctx.strokeStyle = PAL.gold;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, TILE_W - 1, TILE_H - 1);
    tex.addCanvas("slot-hi", cv);
  }
}

let labelSeq = 0;
/** A pixel-text image; returns its texture key. */
export function labelTexture(scene: Phaser.Scene, s: string, color: string = PAL.white, scale = 1, outline: string | null = PAL.ink): string {
  const key = `lbl-${s}-${color}-${scale}-${outline}`;
  if (scene.textures.exists(key)) return key;
  const pad = outline ? 1 : 0;
  const [cv, ctx] = canvas(Math.max(1, textWidth(s, scale) + pad * 2), 5 * scale + pad * 2);
  drawText(ctx, s, pad, pad, color, scale, outline ?? undefined);
  scene.textures.addCanvas(key, cv);
  labelSeq++;
  return key;
}

/** A cel-shaded button texture; returns its key. */
export function buttonTexture(scene: Phaser.Scene, label: string, w: number, enabled: boolean, scale = 1): string {
  const key = `btn-${label}-${w}-${enabled}-${scale}`;
  if (scene.textures.exists(key)) return key;
  const h = 8 + 5 * scale + 4;
  const [cv, ctx] = canvas(w, h);
  if (enabled) celBlock(ctx, 0, 0, w, h, PAL.btnHi, PAL.btn, PAL.btnShade, PAL.ink, 3);
  else celBlock(ctx, 0, 0, w, h, PAL.btnOffHi, PAL.btnOff, PAL.btnOffShade, PAL.ink, 3);
  const tw = textWidth(label, scale);
  drawText(ctx, label, Math.floor((w - tw) / 2), 4, enabled ? PAL.white : "#cfc6d4", scale, PAL.ink);
  scene.textures.addCanvas(key, cv);
  return key;
}

/** A cel-shaded panel (for overlays and badges). */
export function panelTexture(scene: Phaser.Scene, w: number, h: number, base = "#4a3a5a"): string {
  const key = `panel-${w}-${h}-${base}`;
  if (scene.textures.exists(key)) return key;
  const [cv, ctx] = canvas(w, h);
  celBlock(ctx, 0, 0, w, h, "#6a5880", base, "#2f243a", PAL.ink, 3);
  scene.textures.addCanvas(key, cv);
  return key;
}
