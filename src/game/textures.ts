import Phaser from "phaser";
import { PAL, TILE_INK } from "./palette";
import { UI_FONT, fontWeight, tileFont } from "./fonts";

export const TILE_W = 16;
export const TILE_H = 22;
export const MINI_W = 14;
export const MINI_H = 19;
/** Tile textures are drawn at TEXT_RES; show them at this scale. */
export const tileScale = () => 1 / TEXT_RES;
export const GAME_W = 288;
/** Design height; the real height grows with taller phones (see fitGameHeight). */
export const BASE_H = 512;
export let GAME_H = BASE_H;
/** Extra height beyond the design height (inside the safe area), used to anchor bottom UI. */
export let EXTRA_H = 0;
/** Screen insets (notch, gesture bar) in game pixels. The felt is drawn under them; UI stays clear. */
export let SAFE_TOP = 0;
export let SAFE_BOTTOM = 0;

/**
 * The canvas is rendered at the phone's real pixel resolution: cameras zoom the 288-wide
 * pixel-art world by ZOOM, so art stays chunky while text can be drawn crisp at TEXT_RES.
 */
export let ZOOM = 1;
export let TEXT_RES = 1;
export function setRenderScale(cssW: number): number {
  ZOOM = Math.min(5, Math.max(1, (cssW * (window.devicePixelRatio || 1)) / GAME_W));
  TEXT_RES = Math.ceil(ZOOM);
  return ZOOM;
}

/** Safe-area insets in CSS px, as the WebView reports them. */
function cssInsets(): { top: number; bottom: number } {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;visibility:hidden;pointer-events:none;" +
    "padding-top:max(env(safe-area-inset-top,0px),var(--safe-area-inset-top,0px));" +
    "padding-bottom:max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px));";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const r = { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
  probe.remove();
  return r;
}

/**
 * Match the game's height to the screen's aspect ratio so the canvas covers the whole
 * phone, edge to edge, and measure the notch/gesture insets so UI can stay clear of them.
 */
export function fitGameHeight(viewW: number, viewH: number): number {
  const k = GAME_W / Math.max(1, viewW);
  const ins = cssInsets();
  SAFE_TOP = Math.ceil(ins.top * k);
  SAFE_BOTTOM = Math.ceil(ins.bottom * k);
  GAME_H = Math.max(BASE_H + SAFE_TOP + SAFE_BOTTOM, Math.min(780, Math.round(viewH * k)));
  EXTRA_H = GAME_H - BASE_H - SAFE_TOP - SAFE_BOTTOM;
  return GAME_H;
}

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


/** Builds every texture the game needs, procedurally, once at boot. */
/** Tile body colors per skin: [hi, base, shade, deep] and ink overrides by tile color. */
export const TILE_SKINS: Record<string, { body: [string, string, string, string]; ink?: Record<number, [string, string]> }> = {
  "tile.classic": { body: [PAL.ivoryHi, PAL.ivory, PAL.ivoryShade, PAL.ivoryDeep] },
  "tile.mint": { body: ["#effff6", "#cdeedd", "#9fcfb8", "#6f9f88"] },
  "tile.night": { body: ["#4a4a66", "#34344a", "#24243a", "#15152a"], ink: { 3: ["#e4e4f0", "#8a8aa8"] } },
  "tile.sakura": { body: ["#fff3f6", "#f8d6df", "#e0a9b8", "#b47a8a"] },
  "tile.gold": { body: ["#fff4c8", "#f2c14e", "#c48a1c", "#8a5a0a"], ink: { 1: ["#b04a10", "#6a2a08"] } },
};

let activeSkin = "tile.classic";

export function tileKey(color: number, value: number, joker: boolean, mini = false, skin = activeSkin) {
  return `${skin}:${mini ? "m" : "t"}-${joker ? "j" : `${color}-${value}`}`;
}

/** Switch the tile skin used by tileKey(), drawing its textures on first use. */
export function useTileSkin(scene: Phaser.Scene, skin: string) {
  activeSkin = ensureTileSkin(scene, skin);
}

/** Draw a skin's textures if needed (without switching to it). Returns the valid skin id. */
export function ensureTileSkin(scene: Phaser.Scene, skin: string): string {
  if (!TILE_SKINS[skin]) skin = "tile.classic";
  if (!scene.textures.exists(tileKey(0, 1, false, false, skin))) buildTileSet(scene, skin);
  return skin;
}

function buildTileSet(scene: Phaser.Scene, skin: string) {
  const tex = scene.textures;
  const def = TILE_SKINS[skin]!;
  const [hi, base, shade, deep] = def.body;
  for (const mini of [false, true]) {
    const w = mini ? MINI_W : TILE_W;
    const h = mini ? MINI_H : TILE_H;
    const thick = mini ? 3 : 4;
    const faces: [number, number, boolean][] = [[0, 0, true]];
    for (let c = 0; c < 4; c++) for (let v = 1; v <= 13; v++) faces.push([c, v, false]);
    const R = TEXT_RES;
    for (const [c, v, joker] of faces) {
      const [cv, ctx] = canvas(w + 1, h + 1);
      rect(ctx, "rgba(27,20,36,0.35)", 2, 2, w - 1, h - 1); // drop shadow
      celBlock(ctx, 0, 0, w, h, hi, base, shade, deep, thick);
      const faceH = h - thick;
      let paintNumber: ((hc: CanvasRenderingContext2D) => void) | null = null;
      if (joker) {
        star(ctx, Math.floor(w / 2), Math.floor(faceH / 2), PAL.gold, PAL.goldShade);
      } else {
        const [ink, inkShade] = def.ink?.[c] ?? TILE_INK[c]!;
        const s = String(v);
        if (!mini) {
          rect(ctx, inkShade, 6, 15, 4, 2);
          rect(ctx, ink, 6, 14, 4, 2);
        }
        // Smooth number drawn at full resolution over the upscaled pixel body.
        paintNumber = (hc) => {
          const px = mini ? 12 : 12.5;
          hc.font = tileFont(px * R);
          hc.textAlign = "center";
          hc.textBaseline = "alphabetic";
          const maxW = (w - 3) * R;
          const tw = hc.measureText(s).width;
          const sx = tw > maxW ? maxW / tw : 1; // squeeze two digits to fit
          const cx = (w / 2) * R;
          const base = (mini ? 12.5 : 11.5) * R;
          hc.save();
          hc.translate(cx, base);
          hc.scale(sx, 1);
          hc.fillStyle = inkShade;
          hc.fillText(s, 0, R * 0.8);
          hc.fillStyle = ink;
          hc.fillText(s, 0, 0);
          hc.restore();
        };
      }
      const [big, bctx] = canvas((w + 1) * R, (h + 1) * R);
      bctx.drawImage(cv, 0, 0, (w + 1) * R, (h + 1) * R);
      paintNumber?.(bctx);
      addHiRes(scene, tileKey(c, v, joker, mini, skin), big);
    }
  }
}

/** Felt colors per table: [hi, base, shade, deep]. */
export const TABLES: Record<string, [string, string, string, string]> = {
  "table.green": [PAL.feltHi, PAL.felt, PAL.feltShade, PAL.feltDeep],
  "table.navy": ["#3f5f9a", "#2f4a7a", "#253b63", "#1b2c4d"],
  "table.crimson": ["#9a3f4a", "#7a2f3a", "#632530", "#4d1b24"],
  "table.violet": ["#6f4f9a", "#583c7a", "#463063", "#35234d"],
  "table.walnut": ["#8a6a4a", "#6e5236", "#583f28", "#42301d"],
};

/** Texture key for a table felt, drawing it on first use. */
export function tableKey(scene: Phaser.Scene, id: string): string {
  if (!TABLES[id]) id = "table.green";
  const key = `felt:${id}`;
  if (scene.textures.exists(key)) return key;
  const [hi, base, shade, deep] = TABLES[id]!;
  const [cv, ctx] = canvas(GAME_W, GAME_H);
  rect(ctx, deep, 0, 0, GAME_W, GAME_H);
  const cx = GAME_W / 2;
  const cy = Math.round(GAME_H * 0.41);
  for (let y = 0; y < GAME_H; y++)
    for (let x = 0; x < GAME_W; x++) {
      const d = Math.hypot(x - cx, (y - cy) / 1.35);
      const dd = d + ((x + y) % 2 === 0 ? 4 : -4);
      const col = dd < 95 ? hi : dd < 150 ? base : dd < 200 ? shade : deep;
      if (col !== deep) rect(ctx, col, x, y, 1, 1);
    }
  for (let i = 0; i < 400; i++) rect(ctx, "rgba(255,255,255,0.06)", (i * 97) % GAME_W, (i * 61 + (i % 7) * 13) % (GAME_H - 150), 1, 1);
  scene.textures.addCanvas(key, cv);
  return key;
}

/** Wood colours for a rack: highlight, base, shade, deep. */
export type RackWood = [string, string, string, string];
export const CLASSIC_WOOD: RackWood = [PAL.woodHi, PAL.wood, PAL.woodShade, PAL.woodDeep];

/** Each row of an opponent's rack holds this many face-down tiles before it grows. */
const OPP_ROW = 12;
/** Width of one face-down tile on an opponent rack. */
const OPP_PITCH = 6;

/** Size of an opponent rack laid out across the screen (top seat); side seats swap w and h. */
export const oppRackSize = (n: number) => ({ w: Math.max(OPP_ROW, Math.ceil(n / 2)) * OPP_PITCH + 6, h: 24 });

/**
 * An opponent's ıstaka seen from across the table: a small two-tier wooden board
 * with their tiles standing face down on both shelves, centred. side "top" has
 * the front at the bottom; "left" and "right" are turned so the front faces the
 * middle of the table.
 */
export function oppRackKey(scene: Phaser.Scene, n: number, side: "top" | "left" | "right", wood: RackWood = CLASSIC_WOOD): string {
  const key = `opp-rack2-${n}-${side}-${wood.join("")}`;
  if (scene.textures.exists(key)) return key;
  const { w, h } = oppRackSize(n);
  const [flat, fctx] = canvas(w, h);
  const [hi, base, shade, deep] = wood;
  // Board.
  rect(fctx, PAL.ink, 1, 0, w - 2, h);
  rect(fctx, PAL.ink, 0, 1, w, h - 2);
  rect(fctx, base, 1, 1, w - 2, h - 2);
  rect(fctx, hi, 2, 1, w - 4, 1);
  rect(fctx, deep, 1, h - 2, w - 2, 1);
  for (let gx = 6; gx < w - 10; gx += 19) rect(fctx, shade, gx, 4 + ((gx / 19) % 2) * 9, 6, 1);
  // Two shelves, each with a row of tiles standing on its ledge.
  const rows = [Math.ceil(n / 2), Math.floor(n / 2)];
  rows.forEach((count, r) => {
    const top = 2 + r * 10;
    const x0 = 3 + ((Math.max(OPP_ROW, Math.ceil(n / 2)) - count) * OPP_PITCH) / 2;
    for (let i = 0; i < count; i++) {
      const x = x0 + i * OPP_PITCH;
      rect(fctx, PAL.ink, x, top, OPP_PITCH, 8);
      rect(fctx, PAL.backTeal, x + 1, top + 1, OPP_PITCH - 2, 6);
      rect(fctx, PAL.backTealHi, x + 1, top + 1, OPP_PITCH - 2, 1);
      rect(fctx, PAL.backTealHi, x + 2, top + 4, 1, 1);
    }
    // Ledge in front of the row.
    rect(fctx, PAL.ink, 1, top + 7, w - 2, 1);
    rect(fctx, hi, 1, top + 8, w - 2, 1);
    rect(fctx, shade, 1, top + 9, w - 2, 1);
  });
  if (side === "top") {
    scene.textures.addCanvas(key, flat);
    return key;
  }
  // Quarter turns are pixel exact: left turns counter-clockwise, right clockwise.
  const [cv, ctx] = canvas(h, w);
  if (side === "left") ctx.setTransform(0, -1, 1, 0, 0, w);
  else ctx.setTransform(0, 1, -1, 0, h, 0);
  ctx.drawImage(flat, 0, 0);
  scene.textures.addCanvas(key, cv);
  return key;
}

/** A stack of n face-down tiles (1-5) on the table, seen from above at a slight angle. */
export function stackKey(scene: Phaser.Scene, n: number): string {
  const key = `stack-${n}`;
  if (scene.textures.exists(key)) return key;
  const w = 10;
  const h = 12 + (n - 1) * 2;
  const [cv, ctx] = canvas(w, h);
  // Lower tiles show as edges under the top one.
  rect(ctx, PAL.ink, 0, 0, w, h);
  for (let i = 0; i < n - 1; i++) rect(ctx, PAL.ivory, 1, 12 + i * 2, w - 2, 1);
  rect(ctx, PAL.backTeal, 1, 1, w - 2, 10);
  rect(ctx, PAL.backTealHi, 1, 1, w - 2, 1);
  rect(ctx, PAL.backTealShade, 1, 10, w - 2, 1);
  for (let yy = 3; yy < 10; yy += 3) for (let xx = 3; xx < 8; xx += 3) rect(ctx, PAL.backTealHi, xx, yy, 1, 1);
  scene.textures.addCanvas(key, cv);
  return key;
}

/** Builds the shared textures once at boot. Skins and felts are drawn lazily. */
export function buildTextures(scene: Phaser.Scene) {
  const tex = scene.textures;
  useTileSkin(scene, "tile.classic");
  // Tile back (pile).
  {
    const [cv, ctx] = canvas(TILE_W + 1, TILE_H + 1);
    rect(ctx, "rgba(27,20,36,0.35)", 2, 2, TILE_W - 1, TILE_H - 1);
    celBlock(ctx, 0, 0, TILE_W, TILE_H, PAL.backTealHi, PAL.backTeal, PAL.backTealShade, PAL.ink, 4);
    for (let yy = 4; yy < 15; yy += 3) for (let xx = 4; xx < 13; xx += 3) rect(ctx, PAL.backTealHi, xx, yy, 1, 1);
    addHiRes(scene, "tile-back", upscale(cv));
  }

  // Okey marker (small gold corner star).
  {
    const [cv, ctx] = canvas(5, 5);
    star(ctx, 2, 1, PAL.gold, PAL.ink);
    tex.addCanvas("okey-mark", cv);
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

  // Coin icon.
  {
    const [cv, ctx] = canvas(7, 7);
    const px = ["..ooo..", ".oYYYo.", "oYHYYYo", "oYHYDYo", "oYYYDYo", ".oDDDo.", "..ooo.."];
    const col: Record<string, string> = { o: PAL.ink, Y: PAL.gold, H: "#fff1b8", D: PAL.goldShade };
    px.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && rect(ctx, col[ch]!, x, y, 1, 1)));
    tex.addCanvas("coin", cv);
  }

  // Gift sprites.
  for (const [id, cv] of Object.entries(giftCanvases())) tex.addCanvas(`gift:${id}`, cv);

  // Slot highlight for drop targets.
  {
    const [cv, ctx] = canvas(TILE_W, TILE_H);
    ctx.strokeStyle = PAL.gold;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, TILE_W - 1, TILE_H - 1);
    tex.addCanvas("slot-hi", cv);
  }
}

/** Font size in game pixels for a text "scale" (2 = normal, 1 = small, 3+ = big). */
export const fontSize = (scale: number) => (scale <= 1 ? 9 : scale === 2 ? 12 : 6 * scale);

function fontCss(scale: number, res: number, weight = 800): string {
  return `${fontWeight(weight)} ${fontSize(scale) * res}px ${UI_FONT}`;
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** Width of a label in game pixels. */
export function labelWidth(s: string, scale = 2): number {
  measureCtx ??= document.createElement("canvas").getContext("2d")!;
  measureCtx.font = fontCss(scale, 1);
  return Math.ceil(measureCtx.measureText(s).width) + 2;
}

/** Draw smooth text centered on (cx, cy) with an ink outline; coordinates in canvas pixels. */
function paintText(ctx: CanvasRenderingContext2D, s: string, cx: number, cy: number, color: string, scale: number, res: number, outline?: string) {
  ctx.save();
  ctx.font = fontCss(scale, res);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(2, (scale >= 2 ? 2.4 : 2) * res);
    ctx.strokeText(s, cx, cy + res * 0.6);
    ctx.strokeText(s, cx, cy);
  }
  ctx.fillStyle = color;
  ctx.fillText(s, cx, cy);
  ctx.restore();
}

/** Nearest-neighbour upscale of a 1x pixel canvas to TEXT_RES. */
function upscale(src: HTMLCanvasElement): HTMLCanvasElement {
  const [cv, ctx] = canvas(src.width * TEXT_RES, src.height * TEXT_RES);
  ctx.drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
}

/** Upload a hi-res canvas as a smooth (linear filtered) texture. */
function addHiRes(scene: Phaser.Scene, key: string, cv: HTMLCanvasElement) {
  scene.textures.addCanvas(key, cv)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/** A text image texture, drawn at TEXT_RES; show it with setScale(1 / TEXT_RES). Returns its key. */
export function labelTexture(scene: Phaser.Scene, s: string, color: string = PAL.white, scale = 2, outline: string | null = PAL.ink): string {
  const key = `lbl-${s}-${color}-${scale}-${outline}-${TEXT_RES}`;
  if (scene.textures.exists(key)) return key;
  const R = TEXT_RES;
  const pad = 2;
  const w = labelWidth(s, scale) + pad * 2;
  const h = Math.ceil(fontSize(scale) * 1.3) + pad * 2;
  const [cv, ctx] = canvas(w * R, h * R);
  if (s.trim()) paintText(ctx, s, (w * R) / 2, (h * R) / 2, color, scale, R, outline ?? undefined);
  addHiRes(scene, key, cv);
  return key;
}

/** A cel-shaded button texture, drawn at TEXT_RES (show with setScale(1 / TEXT_RES)); returns its key. */
export const BUTTON_H = 30;

export function buttonTexture(scene: Phaser.Scene, label: string, w: number, enabled: boolean, scale = 2): string {
  // Shrink text that would not fit rather than overflow the button.
  while (scale > 1 && labelWidth(label, scale) > w - 10) scale--;
  const key = `btn-${label}-${w}-${enabled}-${scale}-${TEXT_RES}`;
  if (scene.textures.exists(key)) return key;
  const h = BUTTON_H;
  const thick = 4;
  const R = TEXT_RES;
  // Pixel-art block at 1x, scaled up without smoothing so it stays chunky.
  const [px, pctx] = canvas(w, h);
  if (enabled) celBlock(pctx, 0, 0, w, h, PAL.btnHi, PAL.btn, PAL.btnShade, PAL.ink, thick);
  else celBlock(pctx, 0, 0, w, h, PAL.btnOffHi, PAL.btnOff, PAL.btnOffShade, PAL.ink, thick);
  const [cv, ctx] = canvas(w * R, h * R);
  ctx.drawImage(px, 0, 0, w * R, h * R);
  if (label) paintText(ctx, label, (w * R) / 2, ((h - thick) * R) / 2 + R * 0.5, enabled ? PAL.white : PAL.btnOffText, scale, R, PAL.ink);
  addHiRes(scene, key, cv);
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

/** Pixel maps for gifts. o = ink outline, other letters map to colors. */
const GIFT_MAPS: Record<string, { map: string[]; colors: Record<string, string> }> = {
  tea: {
    map: [
      "..oooooooo..", "..oWRRRRRo..", "...oWRRRo...", "...oRRRRo...", "..oRRRRRRo..", "..oWRRRRRo..",
      "...oRRRRo...", "....oooo....", ".oooooooooo.", "oWWWWWWWWWWo", ".oSSSSSSSSo.", "..oooooooo..",
    ],
    colors: { o: PAL.ink, R: "#c0451f", W: "#ffffff", S: "#c9c9d6" },
  },
  rose: {
    map: [
      "...oooo.....", "..oRRRRo....", ".oRrRRrRo...", ".oRRrrRRo...", ".oRRRRRRo...", "..oRRRRo....",
      "...ooGo.....", "..oGGGo.oo..", "....oGooGGo.", "....oGo.oo..", "....oGo.....", "....ooo.....",
    ],
    colors: { o: PAL.ink, R: "#d93a32", r: "#8e1d1a", G: "#4f9a3f" },
  },
  trophy: {
    map: [
      "..oooooooo..", "ooYHYYYYYYoo", "oYoHYYYYYoYo", "oYoYYYYYYoYo", ".ooYYYYYYoo.", "...oYYYYo...",
      "....oYYo....", ".....oo.....", "....oYYo....", "...oooooo...", "..oDDDDDDo..", "..oooooooo..",
    ],
    colors: { o: PAL.ink, Y: PAL.gold, H: "#fff1b8", D: PAL.goldShade },
  },
};

function giftCanvases(): Record<string, HTMLCanvasElement> {
  const out: Record<string, HTMLCanvasElement> = {};
  for (const [id, g] of Object.entries(GIFT_MAPS)) {
    const [cv, ctx] = canvas(12, 12);
    g.map.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && g.colors[ch] && rect(ctx, g.colors[ch]!, x, y, 1, 1)));
    out[id] = cv;
  }
  // Simit: a sesame ring, drawn from distance bands.
  const [cv, ctx] = canvas(12, 12);
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) {
      const d = Math.hypot(x - 5.5, y - 5.5);
      if (d > 5.9 || d < 1.6) continue;
      const edge = d > 5.0 || d < 2.4;
      const seed = (x * 7 + y * 13) % 5 === 0;
      rect(ctx, edge ? PAL.ink : seed ? "#f3dfa6" : d < 3.6 ? "#d98a3e" : "#b8692e", x, y, 1, 1);
    }
  out.simit = cv;
  return out;
}
