/**
 * The "on the rack" look shared by every screen: menus are okey tiles standing on the
 * shelves of a wooden rack, drawn in the rack skin the player has equipped.
 */
import Phaser from "phaser";
import { account } from "./account";
import { tileFont } from "./fonts";
import { popIn } from "./juice";
import { PAL, TILE_INK } from "./palette";
import {
  BUTTON_INK, EXTRA_H, GAME_H, GAME_W, SAFE_BOTTOM, TABLES, TEXT_RES, TILE_OFF, addHiRes, canvas, celBlock, drawRack, fontCss,
  labelWidth, panelTexture, rackSkin, rect,
} from "./textures";
import { type Button, makeButton, makeLabel, menuOffset, pressable, topY } from "./ui";

/** Lowest y a menu may use: just above the gesture bar, in the menus' centered coordinates. */
export const bottomY = () => GAME_H - menuOffset() - SAFE_BOTTOM - 6;
/** Extra room on tall phones, shared out so tiles grow with the screen; k is the share. */
export const grow = (k: number, max: number) => Math.min(max, Math.round(EXTRA_H * k));

/** Boards are this wide and this far from the screen edge. */
export const BOARD_W = 280;
export const BOARD_X = (288 - BOARD_W) / 2;
/** Thickness of a shelf. */
export const LEDGE = 6;

/** A wooden board with shelves; `shelves` are the y (from the board's top) that tiles stand on. */
export function boardKey(scene: Phaser.Scene, w: number, h: number, shelves: number[] = [], skinId = account.profile.equipped.rack): string {
  const key = `board:${skinId}:${w}x${h}:${shelves.join()}`;
  if (scene.textures.exists(key)) return key;
  const k = rackSkin(skinId);
  const [cv, ctx] = canvas(w, h);
  drawRack(ctx, k, w, h, []);
  for (const y of shelves) {
    rect(ctx, k.shade, 4, y, w - 8, LEDGE);
    rect(ctx, k.deep, 4, y + LEDGE - 2, w - 8, 2);
    rect(ctx, k.trim ?? k.hi, 4, y, w - 8, 1);
    if (k.inlay) for (let x = 15; x < w - 8; x += 23) rect(ctx, k.inlay, x, y + 2, 2, 1);
  }
  scene.textures.addCanvas(key, cv);
  return key;
}

export function board(scene: Phaser.Scene, y: number, h: number, shelves: number[] = []) {
  return scene.add.image(BOARD_X, y, boardKey(scene, BOARD_W, Math.round(h), shelves.map(Math.round))).setOrigin(0);
}

/** A dark recess in the wood, for something that isn't a button. */
export function recess(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
  return scene.add.rectangle(x, y, w, h, 0x140a12, 0.42);
}

/** Pixel icons on a 14x14 grid. */
const ICONS = {
  bot: "M6 0h2v2h4v8H2V2h4zM4 5v2h2V5zM8 5v2h2V5zM1 4h1v4H1zM12 4h1v4h-1zM3 11h8v2H3z",
  people: "M3 1h3v1h1v3H6v1H3V5H2V2h1zM2 7h5v1h1v5H1V8h1zM9 3h3v1h1v2h-1v1H9V6H8V4h1zM9 8h4v1h1v4H9z",
  shop: "M4 1h6v2h2v1h1v9H1V4h1V3h2zM5 2v1h4V2zM4 5v2h1V5zM9 5v2h1V5z",
  gift: "M3 1h3v1h2V1h3v2h2v3H1V3h2zM4 2v1h1V2zM9 2v1h1V2zM2 7h4v6H2zM8 7h4v6H8z",
  gear: "M6 0h2v2h2V1h2v1h1v2h-1v2h2v2h-2v2h1v2h-1v1h-2v-1H8v2H6v-2H4v1H2v-1H1v-2h1V8H0V6h2V4H1V2h1V1h2v1h2zM5 5v4h4V5z",
  bolt: "M7 0h4v1h-1v2H9v2h3v1h-1v2h-1v1H9v2H8v2H6v-2h1V9H3V8h1V6h1V3h1V1h1z",
  house: "M6 1h2v1h1v1h1v1h1v1h1v1h1v1h-1v6H8V9H6v4H2V7H1V6h1V5h1V4h1V3h1V2h1z",
  play: "M3 1h2v1h2v1h2v1h2v1h1v1h1v2h-1v1h-1v1H9v1H7v1H5v1H3z",
} as const;
export type Icon = keyof typeof ICONS;

export type TileFace = {
  label: string;
  icon?: Icon;
  /** A second, smaller line. */
  sub?: string;
  tone?: "red" | "blue" | "black";
  /** Icon beside the label rather than above it. */
  wide?: boolean;
  enabled?: boolean;
};

const SHADOW = 2;
const EDGE = 9;

/** An okey tile of any size with an icon and words printed on it. */
export function tileFaceKey(scene: Phaser.Scene, w: number, h: number, f: TileFace): string {
  const { label, icon, sub, tone = "black", wide = false, enabled = true } = f;
  const key = `face:${w}x${h}:${tone}:${icon}:${wide}:${enabled}:${label}:${sub}`;
  if (scene.textures.exists(key)) return key;
  const R = TEXT_RES;
  const [hi, base, shade, deep] = enabled ? [PAL.ivoryHi, PAL.ivory, PAL.ivoryShade, PAL.ivoryDeep] : TILE_OFF;
  const [px, pctx] = canvas(w + SHADOW, h + SHADOW);
  rect(pctx, "rgba(27,20,36,0.35)", SHADOW, SHADOW, w, h);
  celBlock(pctx, 0, 0, w, h, hi, base, shade, deep, 4);
  rect(pctx, shade, 1, h - 1 - EDGE, w - 2, EDGE - 1);
  rect(pctx, deep, 1, h - 2, w - 2, 1);
  rect(pctx, hi, 2, h - 1 - EDGE, w - 4, 1);

  const [ink, inkShade] = enabled ? BUTTON_INK[tone] : ["#7d7360", "#e8e0cf"];
  const [cv, ctx] = canvas((w + SHADOW) * R, (h + SHADOW) * R);
  ctx.drawImage(px, 0, 0, cv.width, cv.height);
  const faceH = h - EDGE;
  const text = (s: string, x: number, y: number, size: number, maxW: number, color: string, under: string | null, weight = 800) => {
    ctx.font = fontCss(size * R, weight);
    const fit = Math.min(1, (maxW * R) / ctx.measureText(s).width);
    ctx.font = fontCss(size * fit * R, weight);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (under) {
      ctx.fillStyle = under;
      ctx.fillText(s, x * R, (y + 0.9) * R);
    }
    ctx.fillStyle = color;
    ctx.fillText(s, x * R, y * R);
  };
  const draw = (name: Icon, x: number, y: number, k: number) => {
    for (const [c, dy] of [[inkShade, 1], [ink, 0]] as const) {
      ctx.save();
      ctx.translate(Math.round(x) * R, (Math.round(y) + dy) * R);
      ctx.scale(k * R, k * R);
      ctx.fillStyle = c;
      ctx.fill(new Path2D(ICONS[name]), "evenodd");
      ctx.restore();
    }
  };
  const size = wide ? 15 : w > 100 ? 15 : 11.5;
  if (wide) {
    const k = 2;
    const tw = Math.min(w - 60, Math.max(labelWidth(label, 2) * (size / 12), sub ? labelWidth(sub, 1) : 0));
    const iconW = icon ? 14 * k + 10 : 0;
    const x0 = (w - tw - iconW) / 2;
    if (icon) draw(icon, x0, (faceH - 14 * k) / 2, k);
    const cx = x0 + iconW + tw / 2;
    text(label, cx, faceH / 2 - (sub ? 6 : 0), size, w - 60, ink, inkShade);
    if (sub) text(sub, cx, faceH / 2 + 9, 9.5, w - 60, enabled ? "#5d4a3a" : ink, null, 700);
  } else {
    const k = icon ? (faceH > 84 ? 3 : 2) : 0;
    const gap = icon ? (k === 3 ? 10 : 6) : 0;
    const total = 14 * k + gap + size + (sub ? 13 : 0);
    let y = (faceH - total) / 2;
    if (icon) draw(icon, (w - 14 * k) / 2, y, k);
    y += 14 * k + gap + size / 2;
    text(label, w / 2, y, size, w - 10, ink, inkShade);
    if (sub) text(sub, w / 2, y + size / 2 + 8, 9.5, w - 10, enabled ? "#5d4a3a" : ink, null, 700);
  }
  addHiRes(scene, key, cv);
  return key;
}

/** A big tile you can tap, standing with its top left corner at (x, y). */
export function makeTile(scene: Phaser.Scene, x: number, y: number, w: number, h: number, face: TileFace, onTap: () => void): Button {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const img = scene.add.image(cx, cy, tileFaceKey(scene, w, h, face)).setScale(1 / TEXT_RES) as Button;
  img.setOrigin(w / 2 / (w + SHADOW), h / 2 / (h + SHADOW));
  let on = face.enabled ?? true;
  pressable(img, w, h, 2, () => on, onTap);
  img.setLabel = (label, en = true) => {
    on = en;
    img.setTexture(tileFaceKey(scene, w, h, { ...face, label, enabled: en }));
  };
  return img;
}

/** An okey tile with a letter instead of a number, for room codes. */
export function letterTileKey(scene: Phaser.Scene, ch: string, color: number, w: number, h: number): string {
  const key = `letter:${ch}:${color}:${w}x${h}`;
  if (scene.textures.exists(key)) return key;
  const R = TEXT_RES;
  const [px, pctx] = canvas(w + SHADOW, h + SHADOW);
  rect(pctx, "rgba(27,20,36,0.35)", SHADOW, SHADOW, w, h);
  celBlock(pctx, 0, 0, w, h, PAL.ivoryHi, PAL.ivory, PAL.ivoryShade, PAL.ivoryDeep, EDGE - 1);
  const [cv, ctx] = canvas((w + SHADOW) * R, (h + SHADOW) * R);
  ctx.drawImage(px, 0, 0, cv.width, cv.height);
  const [ink, inkShade] = TILE_INK[color % 4]!;
  ctx.font = tileFont(w * 0.76 * R);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const base = (h - EDGE) / 2 + w * 0.27;
  for (const [c, dy] of [[inkShade, 1.2], [ink, 0]] as const) {
    ctx.fillStyle = c;
    ctx.fillText(ch, (w / 2) * R, (base + dy) * R);
  }
  addHiRes(scene, key, cv);
  return key;
}

/** A framed piece of table felt, for the shop. */
export function tableSwatchKey(scene: Phaser.Scene, id: string, w: number, h: number): string {
  const key = `swatch:${id}:${w}x${h}`;
  if (scene.textures.exists(key)) return key;
  const [hi, base, shade, deep] = TABLES[id]!;
  const [cv, ctx] = canvas(w, h);
  celBlock(ctx, 0, 0, w, h, PAL.woodHi, PAL.wood, PAL.woodShade, PAL.woodDeep, 5);
  rect(ctx, PAL.ink, 4, 4, w - 8, h - 12);
  for (let y = 5; y < h - 9; y++)
    for (let x = 5; x < w - 5; x++) {
      const d = Math.hypot((x - w / 2) / (w / 2), (y - (h - 4) / 2) / (h / 2)) + ((x + y) % 2 ? 0.03 : -0.03);
      rect(ctx, d < 0.42 ? hi : d < 0.72 ? base : d < 1 ? shade : deep, x, y, 1, 1);
    }
  scene.textures.addCanvas(key, cv);
  return key;
}

/** Title in the middle of the top row, Back on the left; coins on the right if asked. */
export function topBar(scene: Phaser.Scene, title: string, back: string, onTap: () => void) {
  makeButton(scene, 33, topY(20), 58, back, onTap);
  return makeLabel(scene, GAME_W / 2, topY(19), title, PAL.gold, 3);
}

/** The player's coins, pinned top right. */
export function coinCount(scene: Phaser.Scene, coins: number): Phaser.GameObjects.Image[] {
  const n = makeLabel(scene, GAME_W - 6, topY(18), `${coins}`, PAL.gold, 2).setOrigin(1, 0.5);
  return [n, scene.add.image(GAME_W - 6 - n.displayWidth - 7, topY(18), "coin").setScale(2)];
}

const TOAST_COLOR: Record<string, string> = { [PAL.danger]: "#ff9c8f" };

/** A short message on a plate near the bottom of a menu; a new one replaces the last. */
export function toast(scene: Phaser.Scene, s: string, color: string = PAL.gold) {
  (scene.data.get("toast") as (() => void) | undefined)?.();
  if (!s) return;
  const w = Math.min(GAME_W - 8, labelWidth(s, 2) + 24);
  const scale = labelWidth(s, 2) > GAME_W - 24 ? 1 : 2;
  const y = bottomY() - 24;
  const plate = scene.add.image(GAME_W / 2, y, panelTexture(scene, w, 32, "#2a1a1e")).setDepth(300);
  const label = makeLabel(scene, GAME_W / 2, y - 1, s, TOAST_COLOR[color] ?? color, scale).setDepth(301);
  popIn(scene, plate, 0, 0.2);
  popIn(scene, label, 0, 0.2);
  const clear = () => {
    plate.destroy();
    label.destroy();
    timer.remove();
    scene.data?.remove("toast");
  };
  const timer = scene.time.delayedCall(2500, clear);
  scene.data.set("toast", clear);
}
