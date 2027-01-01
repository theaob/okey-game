import Phaser from "phaser";
import { PAL, TILE_INK } from "./palette";
import { UI_FONT, fontWeight, tileFont } from "./fonts";

export const TILE_W = 20;
export const TILE_H = 28;
export const MINI_W = 14;
export const MINI_H = 19;
/** Tile textures are drawn at TEXT_RES; show them at this scale. */
export const tileScale = () => 1 / TEXT_RES;
/** Width of the portrait world every menu is laid out in. */
export const PORTRAIT_W = 288;
/** World width: 288 in portrait; wider when the play screen is in landscape (see fitWorld). */
export let GAME_W = PORTRAIT_W;
/** True while the world is laid out for a landscape screen (play screen only). */
export let LANDSCAPE = false;
/** Landscape design height; the width follows the screen's aspect ratio. */
export const LAND_H = 320;
/** Design height; the real height grows with taller phones (see fitGameHeight). */
export const BASE_H = 512;
export let GAME_H = BASE_H;
/** Extra height beyond the design height (inside the safe area), used to anchor bottom UI. */
export let EXTRA_H = 0;
/** Screen insets (notch, gesture bar) in game pixels. The felt is drawn under them; UI stays clear. */
export let SAFE_TOP = 0;
export let SAFE_BOTTOM = 0;
export let SAFE_LEFT = 0;
export let SAFE_RIGHT = 0;

/**
 * The canvas is rendered at the phone's real pixel resolution: cameras zoom the 288-wide
 * pixel-art world by ZOOM, so art stays chunky while text can be drawn crisp at TEXT_RES.
 */
export let ZOOM = 1;
export let TEXT_RES = 1;
/**
 * Pick the texture resolution once at boot. It must not change later (tile and text
 * textures are drawn at it), so it covers both orientations of this screen.
 */
export function initTextRes(cssW: number, cssH: number) {
  const short = Math.min(cssW, cssH);
  const long = Math.max(cssW, cssH);
  fitWorld(true, long, short);
  const land = ZOOM;
  fitWorld(false, short, long);
  TEXT_RES = Math.ceil(Math.max(land, ZOOM));
}

/** Safe-area insets in CSS px, as the WebView reports them. */
function cssInsets(): { top: number; bottom: number; left: number; right: number } {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;visibility:hidden;pointer-events:none;" +
    "padding-top:max(env(safe-area-inset-top,0px),var(--safe-area-inset-top,0px));" +
    "padding-bottom:max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px));" +
    "padding-left:max(env(safe-area-inset-left,0px),var(--safe-area-inset-left,0px));" +
    "padding-right:max(env(safe-area-inset-right,0px),var(--safe-area-inset-right,0px));";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const r = {
    top: parseFloat(cs.paddingTop) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
    right: parseFloat(cs.paddingRight) || 0,
  };
  probe.remove();
  return r;
}

/**
 * Size the world for this screen and measure the notch/gesture insets so UI can stay
 * clear of them. Portrait: 288 wide, height matched to the screen's aspect ratio so the
 * canvas covers the phone edge to edge. Landscape (play screen only): LAND_H tall and as
 * wide as the aspect ratio gives, at least 520. Also sets ZOOM, the camera zoom that
 * fills the canvas, which is rendered at the screen's real resolution.
 */
export function fitWorld(landscape: boolean, viewW: number, viewH: number): { w: number; h: number } {
  LANDSCAPE = landscape;
  const ins = cssInsets();
  if (landscape) {
    GAME_W = Math.max(520, Math.round((LAND_H * viewW) / Math.max(1, viewH)));
    const k = GAME_W / Math.max(1, viewW);
    GAME_H = Math.max(LAND_H, Math.round(viewH * k));
    SAFE_TOP = Math.ceil(ins.top * k);
    SAFE_BOTTOM = Math.ceil(ins.bottom * k);
    SAFE_LEFT = Math.ceil(ins.left * k);
    SAFE_RIGHT = Math.ceil(ins.right * k);
    EXTRA_H = GAME_H - LAND_H;
  } else {
    GAME_W = PORTRAIT_W;
    const k = GAME_W / Math.max(1, viewW);
    SAFE_TOP = Math.ceil(ins.top * k);
    SAFE_BOTTOM = Math.ceil(ins.bottom * k);
    SAFE_LEFT = SAFE_RIGHT = 0;
    GAME_H = Math.max(BASE_H + SAFE_TOP + SAFE_BOTTOM, Math.min(780, Math.round(viewH * k)));
    EXTRA_H = GAME_H - BASE_H - SAFE_TOP - SAFE_BOTTOM;
  }
  const dpr = window.devicePixelRatio || 1;
  ZOOM = Math.min(5, Math.max(1, Math.min(viewW / GAME_W, viewH / GAME_H) * dpr));
  return { w: GAME_W, h: GAME_H };
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

export function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/**
 * Cel-shaded block: ink outline with clipped corners, flat highlight band on top,
 * flat body, and a hard shadow band at the bottom for thickness.
 */
export function celBlock(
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
    const thick = mini ? 3 : 5;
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
          rect(ctx, inkShade, 7, 19, 6, 2);
          rect(ctx, ink, 7, 18, 6, 2);
        }
        // Smooth number drawn at full resolution over the upscaled pixel body.
        paintNumber = (hc) => {
          const px = mini ? 12 : 16;
          hc.font = tileFont(px * R);
          hc.textAlign = "center";
          hc.textBaseline = "alphabetic";
          const maxW = (w - 3) * R;
          const tw = hc.measureText(s).width;
          const sx = tw > maxW ? maxW / tw : 1; // squeeze two digits to fit
          const cx = (w / 2) * R;
          const base = (mini ? 12.5 : 14.8) * R;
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

/** Rack (ıstaka) skins: wood colors plus optional grain, inlay, gloss and trim details. */
export interface RackSkin {
  hi: string;
  base: string;
  shade: string;
  deep: string;
  grain?: string;
  /** Lighter fleck in the grain. */
  fleck?: string;
  /** Inlaid dots and diamonds along the borders and ledges. */
  inlay?: string;
  inlayShade?: string;
  /** Diagonal lacquer shine. */
  gloss?: string;
  /** Metal trim round the edge and on the ledge lips. */
  trim?: string;
  trimShade?: string;
}

export const RACK_SKINS: Record<string, RackSkin> = {
  "rack.classic": { hi: PAL.woodHi, base: PAL.wood, shade: PAL.woodShade, deep: PAL.woodDeep, grain: PAL.woodShade },
  "rack.walnut": { hi: "#7e5238", base: "#5c3824", shade: "#43281a", deep: "#2a160e", grain: "#3d2317", fleck: "#6e4630" },
  "rack.ivory": {
    hi: "#9a4a3e", base: "#74342c", shade: "#56241f", deep: "#3a1612", grain: "#5e2a24",
    inlay: PAL.ivoryHi, inlayShade: PAL.ivoryDeep,
  },
  "rack.midnight": {
    hi: "#46558a", base: "#262f52", shade: "#1a213c", deep: "#0f1428", gloss: "#34406c",
    trim: "#c9d2ea", trimShade: "#7d88a8",
  },
  "rack.gold": {
    hi: "#5e3e2a", base: "#45291b", shade: "#311c12", deep: "#1e100a", grain: "#382015",
    trim: PAL.gold, trimShade: PAL.goldShade,
  },
};

export const rackSkin = (id: string | undefined): RackSkin => RACK_SKINS[id ?? ""] ?? RACK_SKINS["rack.classic"]!;

/** Draws a rack board of any size; `ledges` are the y of each tile row's top. */
export function drawRack(ctx: CanvasRenderingContext2D, k: RackSkin, w: number, h: number, ledges: number[], tileH = TILE_H) {
  celBlock(ctx, 0, 0, w, h, k.hi, k.base, k.shade, k.deep, 5);
  if (k.gloss) {
    // Two slanted shines across the lacquer.
    for (const x0 of [w * 0.18, w * 0.62])
      for (let y = 2; y < h - 6; y++) {
        const x = Math.round(x0 + (h - y) * 0.6);
        if (x < w - 8) rect(ctx, k.gloss, x, y, y % 2 ? 6 : 5, 1);
      }
  }
  if (k.grain) {
    // Big boards repeat the grain all the way down, shifted so it doesn't line up.
    const rows = h > 100 ? Math.floor((h - 16) / 27) : 1;
    for (let j = 0; j < rows; j++) for (let i = 0; i * 31 + 10 + (j % 2) * 15 < w - 24 + (rows === 1 ? 12 : 0); i++) {
      const x = 10 + i * 31 + (j % 2) * 15;
      const y = 3 + ((i + j) % 3) * 9 + j * 27;
      rect(ctx, k.grain, x, y, 12, 1);
      if (k.fleck) {
        rect(ctx, k.grain, x + 12, y + 1, 9, 1); // longer, wavier grain
        rect(ctx, k.fleck, x + 4, y + 1, 5, 1);
      }
    }
  }
  for (const ry of ledges) {
    const ly = ry + tileH + 1;
    rect(ctx, k.shade, 4, ly, w - 8, 3);
    rect(ctx, k.deep, 4, ly + 2, w - 8, 1);
    if (k.trim) {
      rect(ctx, k.trim, 4, ly, w - 8, 1);
      rect(ctx, k.trimShade ?? k.trim, 4, ly + 1, w - 8, 1);
    }
  }
  if (k.trim) {
    // Inset trim line round the board, with corner brackets.
    const t = k.trim;
    rect(ctx, t, 2, 2, w - 4, 1);
    rect(ctx, t, 2, 2, 1, h - 8);
    rect(ctx, t, w - 3, 2, 1, h - 8);
    rect(ctx, k.trimShade ?? t, 2, h - 6, w - 4, 1);
    for (const [cx, cy] of [[1, 1], [w - 5, 1], [1, h - 8], [w - 5, h - 8]] as const) {
      rect(ctx, t, cx, cy, 4, 2);
      rect(ctx, t, cx + (cx < w / 2 ? 0 : 2), cy, 2, 4);
    }
  }
  if (k.inlay) {
    const dot = (x: number, y: number) => {
      rect(ctx, k.inlayShade ?? k.inlay!, x, y + 1, 2, 1);
      rect(ctx, k.inlay!, x, y, 2, 1);
    };
    const diamond = (cx: number, cy: number) => {
      rect(ctx, k.inlayShade ?? k.inlay!, cx - 1, cy, 3, 2);
      rect(ctx, k.inlay!, cx, cy - 1, 1, 1);
      rect(ctx, k.inlay!, cx - 1, cy, 3, 1);
      rect(ctx, k.inlay!, cx, cy + 1, 1, 1);
    };
    // Border string line and dots between the tile slots on the ledges.
    rect(ctx, k.inlay, 3, 2, w - 6, 1);
    rect(ctx, k.inlayShade ?? k.inlay, 3, h - 7, w - 6, 1);
    for (const ry of ledges) for (let x = 15; x < w - 8; x += 23) dot(x, ry + tileH + 2);
    diamond(Math.floor(w / 2), 4);
    for (const x of [3, w - 4]) for (const ry of ledges) diamond(x, ry + Math.floor(tileH / 2));
  }
}

/** Texture key for a full-size rack board (2 rows of 15 slots), drawing it on first use. */
export function rackKey(scene: Phaser.Scene, id: string | undefined): string {
  if (!RACK_SKINS[id ?? ""]) id = "rack.classic";
  const key = `rack:${id}`;
  if (scene.textures.exists(key)) return key;
  const [cv, ctx] = canvas(RACK_W, RACK_H);
  drawRack(ctx, rackSkin(id), RACK_W, RACK_H, RACK_ROWS);
  scene.textures.addCanvas(key, cv);
  return key;
}

/** A narrower rack for shop previews; `rows` are the tops of its tile rows. */
export function rackPreviewKey(scene: Phaser.Scene, id: string, w: number, h: number, rows: number[]): string {
  const key = `rack-preview:${id}:${w}x${h}`;
  if (scene.textures.exists(key)) return key;
  const [cv, ctx] = canvas(w, h);
  drawRack(ctx, rackSkin(id), w, h, rows);
  scene.textures.addCanvas(key, cv);
  return key;
}
export const RACK_W = 284;
export const RACK_H = 78;
/** Top of each tile row, from the top of the rack. */
export const RACK_ROWS = [6, 39];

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
  const key = `felt:${id}:${GAME_W}x${GAME_H}`;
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

/** Size of an opponent rack laid out across the screen (top seat), in world units; side seats swap w and h. */
export const oppRackSize = () => ({ w: 78, h: 24 });

/**
 * An opponent's ıstaka seen from across the table: only the back of the board,
 * in their equipped skin, so neither shelves nor tiles are visible. Drawn at
 * twice its size for detail: show it with setScale(0.5). side "top" has the
 * front at the bottom; "left" and "right" are turned so the front faces the
 * middle of the table. flipped draws the front instead, with empty shelves,
 * for the rack a winner turned over to go out.
 */
export function oppRackKey(scene: Phaser.Scene, side: "top" | "left" | "right", skinId: string | undefined, flipped = false): string {
  if (!RACK_SKINS[skinId ?? ""]) skinId = "rack.classic";
  const key = `opp-rack:${skinId}:${side}${flipped ? ":flipped" : ""}`;
  if (scene.textures.exists(key)) return key;
  const w = oppRackSize().w * 2;
  const h = oppRackSize().h * 2;
  const [flat, fctx] = canvas(w, h);
  // The back of the board: the skin's wood, grain, trim and inlay, but no shelves.
  // Flipped over by a winner, it shows its two shelves, empty: the tiles spilled face down.
  drawRack(fctx, rackSkin(skinId), w, h, flipped ? [3, 25] : [], 16);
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
    celBlock(ctx, 0, 0, TILE_W, TILE_H, PAL.backTealHi, PAL.backTeal, PAL.backTealShade, PAL.ink, 5);
    for (let yy = 4; yy < 21; yy += 3) for (let xx = 4; xx < 17; xx += 3) rect(ctx, PAL.backTealHi, xx, yy, 1, 1);
    addHiRes(scene, "tile-back", upscale(cv));
  }

  // Okey marker (small gold corner star).
  {
    const [cv, ctx] = canvas(5, 5);
    star(ctx, 2, 1, PAL.gold, PAL.ink);
    tex.addCanvas("okey-mark", cv);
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

  // Hookah gift: coal glowing low, and bright while someone puffs.
  tex.addCanvas("gift:hookah", hookahCanvas("#b8432a", "#7d2a20"));
  tex.addCanvas("gift:hookah-lit", hookahCanvas("#ffd257", "#ff7a2e"));
  // One cel-shaded curl of smoke.
  {
    const [cv, ctx] = canvas(9, 8);
    const px = ["...HHH...", ".HHHHHHH.", "HHHHHHHHS", "HHHHHHHSS", "HHHHHHSSS", "SHHHHSSSS", ".SSSSSSS.", "...SSS..."];
    px.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && rect(ctx, ch === "H" ? "#f4f1ea" : "#c9cbd6", x, y, 1, 1)));
    tex.addCanvas("smoke", cv);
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

/** Font size in game pixels for a text "scale" (2 = normal, 1 = small, 3+ = big). */
export const fontSize = (scale: number) => (scale <= 1 ? 9 : scale === 2 ? 12 : 6 * scale);

export function fontCss(px: number, weight = 800): string {
  return `${fontWeight(weight)} ${px}px ${UI_FONT}`;
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** Width of a label in game pixels. */
export function labelWidth(s: string, scale = 2): number {
  measureCtx ??= document.createElement("canvas").getContext("2d")!;
  measureCtx.font = fontCss(fontSize(scale));
  return Math.ceil(measureCtx.measureText(s).width) + 2;
}

/** Draw smooth text centered on (cx, cy) with an ink outline; coordinates in canvas pixels. */
function paintText(ctx: CanvasRenderingContext2D, s: string, cx: number, cy: number, color: string, scale: number, res: number, outline?: string) {
  ctx.save();
  ctx.font = fontCss(fontSize(scale) * res);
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
export function addHiRes(scene: Phaser.Scene, key: string, cv: HTMLCanvasElement) {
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

/** Button height in game pixels (the drop shadow adds BUTTON_SHADOW below and to the right). */
export const BUTTON_H = 30;
export const BUTTON_SHADOW = 2;

/**
 * Button looks. Menu buttons are okey tiles: an ivory face with a thick bevelled edge and the
 * label printed in one of the tile number colors. "action" is the orange block used on the
 * table itself, so in-game controls don't get mistaken for tiles in the rack; "finish" is its
 * red version for going out. "wood" is for quiet buttons: closed tabs, leaving a room.
 */
export type ButtonTone = "red" | "blue" | "black" | "action" | "finish" | "wood";

/** Label ink per tone: [main, shadow]. Slightly darker than tile numbers so text stays readable. */
export const BUTTON_INK: Record<Exclude<ButtonTone, "action" | "finish" | "wood">, [string, string]> = {
  red: ["#c8302a", "#e8b8a4"],
  blue: ["#2a62c4", "#b4c4e0"],
  black: ["#2a2a34", "#c8b896"],
};
/** Colored blocks: [hi, base, shade]. */
const BLOCK: Record<"action" | "finish" | "wood", [string, string, string]> = {
  action: [PAL.btnHi, PAL.btn, PAL.btnShade],
  finish: ["#f0716a", "#cf3a32", "#8e1d1a"],
  wood: [PAL.woodHi, PAL.wood, PAL.woodDeep],
};
/** A disabled tile: greyed ivory, like a tile left face up in the sun. */
export const TILE_OFF: [string, string, string, string] = ["#e4dccb", "#cfc6b2", "#ab9f88", "#837764"];

export function buttonTexture(scene: Phaser.Scene, label: string, w: number, enabled: boolean, scale = 2, tone: ButtonTone = "black"): string {
  // Shrink text that would not fit rather than overflow the button.
  while (scale > 1 && labelWidth(label, scale) > w - 10) scale--;
  const key = `btn-${tone}-${label}-${w}-${enabled}-${scale}-${TEXT_RES}`;
  if (scene.textures.exists(key)) return key;
  const h = BUTTON_H;
  const thick = 4;
  const R = TEXT_RES;
  const S = BUTTON_SHADOW;
  // Pixel-art block at 1x, scaled up without smoothing so it stays chunky.
  const [px, pctx] = canvas(w + S, h + S);
  const cx = (w * R) / 2;
  const cy = ((h - thick) * R) / 2 + R * 0.5;
  if (tone === "action" || tone === "finish" || tone === "wood") {
    const [hi, base, shade] = BLOCK[tone];
    if (enabled) celBlock(pctx, 0, 0, w, h, hi, base, shade, PAL.ink, thick);
    else celBlock(pctx, 0, 0, w, h, PAL.btnOffHi, PAL.btnOff, PAL.btnOffShade, PAL.ink, thick);
    const [cv, ctx] = canvas((w + S) * R, (h + S) * R);
    ctx.drawImage(px, 0, 0, (w + S) * R, (h + S) * R);
    if (label) paintText(ctx, label, cx, cy, enabled ? PAL.white : PAL.btnOffText, scale, R, PAL.ink);
    addHiRes(scene, key, cv);
    return key;
  }
  // Tile: soft drop shadow, ivory body with a deep bevelled bottom edge, a printed label.
  const [hi, base, shade, deep] = enabled ? [PAL.ivoryHi, PAL.ivory, PAL.ivoryShade, PAL.ivoryDeep] : TILE_OFF;
  rect(pctx, "rgba(27,20,36,0.35)", S, S, w, h);
  celBlock(pctx, 0, 0, w, h, hi, base, shade, deep, thick);
  // Real tiles are thick: deepen the bevelled bottom edge, with a lit lip where it meets the face.
  const edge = 7;
  rect(pctx, shade, 1, h - 1 - edge, w - 2, edge - 1);
  rect(pctx, deep, 1, h - 2, w - 2, 1);
  rect(pctx, hi, 2, h - 1 - edge, w - 4, 1);
  const [ink, inkShade] = enabled ? BUTTON_INK[tone] : ["#6b6250", "#e8e0cf"];
  const [cv, ctx] = canvas((w + S) * R, (h + S) * R);
  ctx.drawImage(px, 0, 0, (w + S) * R, (h + S) * R);
  if (label) {
    ctx.save();
    ctx.font = fontCss(fontSize(scale) * R);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const ty = ((h - edge) / 2) * R;
    ctx.fillStyle = inkShade;
    ctx.fillText(label, cx, ty + R * 0.9);
    ctx.fillStyle = ink;
    ctx.fillText(label, cx, ty);
    ctx.restore();
  }
  addHiRes(scene, key, cv);
  return key;
}

/** A cel-shaded wooden panel (for overlays and badges). */
export function panelTexture(scene: Phaser.Scene, w: number, h: number, base: string = PAL.woodShade): string {
  const key = `panel-${w}-${h}-${base}`;
  if (scene.textures.exists(key)) return key;
  const [cv, ctx] = canvas(w, h);
  celBlock(ctx, 0, 0, w, h, PAL.wood, base, PAL.woodDeep, PAL.ink, 3);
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

/** Brass hookah with a glass base; the hose ends in a mouthpiece at the top right. */
const HOOKAH_MAP = [
  "......CCCC........", ".....oCcCCo.......", ".....oKKKKo.......", "......oKKo......o.",
  "....oYYYYYYo...oWo", ".....oooooo....oWo", ".......YD......oRo", ".......YD......oRo",
  "......oYDo....oRo.", ".......YDooo..oRo.", ".......YDRRRo.oRo.", "......oYDoooRooRo.",
  ".......YD..oRRRo..", "......oYDo..ooo...", ".....oBBBBo.......", "....oBHBBBBo......",
  "...oBHBBBBBBo.....", "...oBHBBBBBSo.....", "...oLLLLLLLSo.....", "...oLHLLLLSSo.....",
  "....oLLLLSSo......", "....oYYYYYYo......", "...oDDDDDDDDo.....", "...oooooooooo.....",
];
export const HOOKAH_W = 18;
export const HOOKAH_H = 24;

function hookahCanvas(coal: string, coalShade: string): HTMLCanvasElement {
  const colors: Record<string, string> = {
    o: PAL.ink, C: coal, c: coalShade, K: "#a8603a", Y: PAL.gold, D: PAL.goldShade, W: "#fff1b8", R: "#d93a32",
    B: "#5fb8c9", H: "#d6f4f7", L: "#2f7fa6", S: "#22597d",
  };
  const [cv, ctx] = canvas(HOOKAH_W, HOOKAH_H);
  HOOKAH_MAP.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && rect(ctx, colors[ch]!, x, y, 1, 1)));
  return cv;
}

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
