import Phaser from "phaser";
import { PAL, hex } from "./palette";
import { UI_FONT, fontWeight } from "./fonts";
import { GAME_W, TEXT_RES, tileKey } from "./textures";

/** Full game name. The Android launcher label stays a short "Okey" (strings.xml). */
export const GAME_NAME = "The AoB's Okey";

const TILE_SCALE = 2.4;
/** The fan: four sevens around the joker, like the app icon's hand. */
const HAND: [number, number, boolean][] = [[0, 7, false], [1, 7, false], [0, 0, true], [2, 7, false], [3, 7, false]];
const FAN_DEG = 10;
const FAN_R = 210;

/**
 * The main menu's title: a hand of tiles that drops in face down, fans out and flips
 * over to the joker, then the "The AoB's Okey" wordmark pops in under it. The wordmark
 * is crisp DOM text (the UI font), cel-shaded with CSS, so it stays readable at any size.
 */
export function drawLogo(scene: Phaser.Scene, cx: number, tilesY: number, wordY: number) {
  injectCss();
  const tiles = drawTileFan(scene, cx, tilesY);
  const word = drawWordmark(scene, cx, wordY);
  scene.time.delayedCall(INTRO_MS - 150, () => word.classList.add("aob-in"));
  return tiles;
}

const INTRO_MS = 1750;

/** One tile of the fan. Tweens drive these numbers; the update loop draws the sprite. */
type FanTile = { s: Phaser.GameObjects.Image; face: string; up: boolean; x: number; y: number; ang: number; sx: number; hop: number };

function drawTileFan(scene: Phaser.Scene, cx: number, cy: number) {
  ensureFx(scene);
  const n = HAND.length;
  const mid = (n - 1) / 2;
  const j = Math.round(mid);
  const pivotY = cy + FAN_R;
  const slots = HAND.map((_, i) => {
    const deg = (i - mid) * FAN_DEG;
    const a = Phaser.Math.DegToRad(deg);
    return { x: cx + Math.sin(a) * FAN_R, y: pivotY - Math.cos(a) * FAN_R, ang: deg };
  });

  // Soft gold glow behind the hand; it blooms when the joker turns over.
  const glow = scene.add.image(cx, cy + 4, "logo-glow").setScale(3.2, 2.2).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);

  // Draw order: outer tiles behind, joker on top.
  const order = HAND.map((_, i) => i).sort((a, b) => Math.abs(b - mid) - Math.abs(a - mid));
  const tiles: FanTile[] = [];
  for (const i of order) {
    tiles[i] = {
      s: scene.add.image(cx, -60, "tile-back"), face: tileKey(...HAND[i]!), up: false,
      x: cx, y: -60, ang: Phaser.Math.Between(-30, 30), sx: 1, hop: 0,
    };
  }

  // The bob fades in once the intro is over.
  const idle = { amp: 0 };
  const t0 = scene.time.now;
  const tick = () => {
    const t = (scene.time.now - t0) / 1000;
    tiles.forEach((f, i) => {
      const bob = Math.sin(t * 2.2 + i * 0.7) * 2.5 * idle.amp;
      // Rotated tiles come from pre-rotated textures: crisp pixels, no GPU rotation.
      f.s.setTexture(rotatedTile(scene, f.up ? f.face : "tile-back", f.ang));
      f.s.setPosition(Math.round(f.x), Math.round(f.y + bob + f.hop));
      f.s.setScale(Math.max(0.01, f.sx) / TEXT_RES, 1 / TEXT_RES);
    });
  };
  tick();
  scene.events.on("update", tick);
  scene.events.once("shutdown", () => scene.events.off("update", tick));

  // 1. Drop in face down onto a little pile.
  tiles.forEach((f, i) => {
    scene.tweens.add({
      targets: f, y: cy + 6 - i * 2, ang: Phaser.Math.Between(-8, 8),
      duration: 420, delay: i * 70, ease: "Bounce.out",
    });
  });
  // 2. Fan out like a hand of cards.
  scene.time.delayedCall(780, () => {
    tiles.forEach((f, i) => {
      scene.tweens.add({ targets: f, x: slots[i]!.x, y: slots[i]!.y, ang: slots[i]!.ang, duration: 380, ease: "Back.out" });
    });
  });
  // 3. Flip face up, outside in, the joker last with a burst.
  order.forEach((i, k) => scene.time.delayedCall(1150 + k * 90, () => flip(scene, tiles[i]!, i === j)));
  scene.time.delayedCall(1150 + (n - 1) * 90 + 120, () => {
    burst(scene, cx, cy, 18);
    shockwave(scene, cx, cy);
    scene.tweens.add({ targets: glow, alpha: 0.8, duration: 160, yoyo: true, hold: 60, onComplete: () => startIdle() });
  });

  // Idle: the hand breathes, a wave rolls through it now and then, sparkles twinkle,
  // and a tap makes a tile hop and spin.
  const startIdle = () => {
    glow.setAlpha(0.3);
    scene.tweens.add({ targets: glow, alpha: 0.5, duration: 1400, yoyo: true, repeat: -1, ease: "Sine.inOut" });
    scene.tweens.add({ targets: idle, amp: 1, duration: 600 });
    const wave = () => {
      tiles.forEach((f, i) => {
        scene.tweens.add({ targets: f, hop: -12, duration: 180, delay: i * 80, yoyo: true, ease: "Quad.out" });
      });
      scene.time.delayedCall(j * 80 + 60, () => spin(scene, tiles[j]!));
    };
    scene.time.addEvent({ delay: 4200, loop: true, callback: wave });
    scene.time.addEvent({
      delay: 240, loop: true,
      callback: () => twinkle(scene, cx + Phaser.Math.Between(-118, 118), cy + Phaser.Math.Between(-44, 40)),
    });
    tiles.forEach((f) => {
      f.s.setInteractive({ useHandCursor: true }).on("pointerdown", () => {
        if (scene.tweens.isTweening(f)) return;
        scene.tweens.add({ targets: f, hop: -14, duration: 200, yoyo: true, ease: "Quad.out" });
        spin(scene, f);
        burst(scene, f.s.x, f.s.y - 6, 6);
      });
    });
  };
  return tiles.map((f) => f.s);
}

/** Turn a face-down tile over: squash, swap to the face, spring back. */
function flip(scene: Phaser.Scene, f: FanTile, big: boolean) {
  scene.tweens.add({
    targets: f, sx: 0, hop: -6, duration: 90, ease: "Quad.in",
    onComplete: () => {
      f.up = true;
      scene.tweens.add({ targets: f, sx: 1, hop: 0, duration: 140, ease: "Back.out" });
      if (big) scene.tweens.add({ targets: f, hop: -8, duration: 120, yoyo: true, delay: 140, ease: "Quad.out" });
    },
  });
}

/** A full turn: show the back for a moment, then the face again. */
function spin(scene: Phaser.Scene, f: FanTile) {
  scene.tweens.add({
    targets: f, sx: 0, duration: 80, ease: "Quad.in", yoyo: true, repeat: 1,
    onYoyo: () => (f.up = !f.up),
    onComplete: () => ((f.up = true), (f.sx = 1)),
  });
}

/** A tile texture drawn at TILE_SCALE and rotated (3 degree steps), cached. */
function rotatedTile(scene: Phaser.Scene, key: string, deg: number): string {
  const step = Math.round(deg / 3) * 3;
  const out = `rot:${key}:${step}`;
  if (scene.textures.exists(out)) return out;
  const src = scene.textures.get(key).getSourceImage() as HTMLCanvasElement;
  const w = src.width * TILE_SCALE;
  const h = src.height * TILE_SCALE;
  const size = Math.ceil(Math.hypot(w, h)) + 2;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(size / 2, size / 2);
  ctx.rotate(Phaser.Math.DegToRad(step));
  ctx.drawImage(src, -w / 2, -h / 2, w, h);
  scene.textures.addCanvas(out, c)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return out;
}

function burst(scene: Phaser.Scene, x: number, y: number, count: number) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.3;
    const d = Phaser.Math.Between(34, 64);
    const p = scene.add.image(x, y, "logo-spark").setScale(Phaser.Math.Between(1, 2));
    scene.tweens.add({
      targets: p, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.7, alpha: 0,
      duration: Phaser.Math.Between(420, 620), ease: "Cubic.out", onComplete: () => p.destroy(),
    });
  }
}

/** A gold ring that rushes out from the joker. */
function shockwave(scene: Phaser.Scene, x: number, y: number) {
  const g = scene.add.graphics();
  const ring = { r: 8, a: 1 };
  scene.tweens.add({
    targets: ring, r: 120, a: 0, duration: 520, ease: "Cubic.out",
    onUpdate: () => {
      g.clear();
      g.lineStyle(3, hex(PAL.gold), ring.a);
      g.strokeEllipse(x, y, ring.r * 2, ring.r * 1.3);
    },
    onComplete: () => g.destroy(),
  });
}

function twinkle(scene: Phaser.Scene, x: number, y: number) {
  const p = scene.add.image(x, y, "logo-spark").setScale(0);
  scene.tweens.add({
    targets: p, scale: Phaser.Math.Between(1, 2), duration: 260, yoyo: true, hold: 80, ease: "Sine.out",
    onComplete: () => p.destroy(),
  });
}

/** Pixel sparkle and a soft glow, drawn once. */
function ensureFx(scene: Phaser.Scene) {
  const tex = scene.textures;
  if (!tex.exists("logo-spark")) {
    const c = document.createElement("canvas");
    c.width = c.height = 5;
    const ctx = c.getContext("2d")!;
    const px = ["..g..", "..y..", "gywyg", "..y..", "..g.."];
    const col: Record<string, string> = { g: PAL.goldShade, y: PAL.gold, w: PAL.ivoryHi };
    px.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === ".") return;
      ctx.fillStyle = col[ch]!;
      ctx.fillRect(x, y, 1, 1);
    }));
    tex.addCanvas("logo-spark", c);
  }
  if (!tex.exists("logo-glow")) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(242,193,78,0.9)");
    g.addColorStop(0.5, "rgba(242,193,78,0.3)");
    g.addColorStop(1, "rgba(242,193,78,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    tex.addCanvas("logo-glow", c);
  }
}

/** The wordmark: a tilted orange ribbon reading "The AoB's" over a big gold OKEY. */
function drawWordmark(scene: Phaser.Scene, x: number, y: number): HTMLElement {
  const el = document.createElement("div");
  el.className = "aob-logo";
  el.setAttribute("role", "heading");
  el.setAttribute("aria-label", GAME_NAME);
  const ribbon = document.createElement("div");
  ribbon.className = "aob-ribbon";
  ribbon.textContent = "The AoB's";
  const word = document.createElement("div");
  word.className = "aob-word";
  [..."OKEY"].forEach((ch, i) => {
    const l = document.createElement("span");
    l.className = "aob-l";
    l.dataset.ch = ch;
    l.textContent = ch;
    l.style.setProperty("--i", String(i));
    word.appendChild(l);
  });
  const rw = document.createElement("div");
  rw.className = "aob-rw";
  rw.appendChild(ribbon);
  el.append(rw, word);

  // Positioned in game coordinates like htmlText; 1em = 1 game pixel inside.
  let alive = true;
  const place = () => {
    if (!alive) return;
    const r = scene.game.canvas.getBoundingClientRect();
    const k = r.width / GAME_W;
    const cam = scene.cameras.main;
    Object.assign(el.style, {
      left: `${r.left + (x - cam.scrollX) * k}px`,
      top: `${r.top + (y - cam.scrollY) * k}px`,
      fontSize: `${k}px`,
    });
  };
  place();
  scene.events.once("postupdate", place);
  document.body.appendChild(el);
  scene.scale.on("resize", place);
  window.addEventListener("resize", place);
  scene.events.once("shutdown", () => {
    alive = false;
    el.remove();
    scene.scale.off("resize", place);
    window.removeEventListener("resize", place);
  });
  return el;
}

function injectCss() {
  if (document.getElementById("aob-logo-css")) return;
  const ink = PAL.ink;
  // Outline in ink, then a hard cel drop shadow: the comic look of the pixel art, in smooth text.
  const outline = (w: number) =>
    [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]
      .map(([a, b]) => `${a! * w}em ${b! * w}em 0 ${ink}`).join(",");
  const css = `
.aob-logo { position: fixed; z-index: 5; pointer-events: none; user-select: none; transform: translate(-50%, -50%);
  font-family: ${UI_FONT}; font-weight: ${fontWeight(900)}; line-height: 1; display: flex; flex-direction: column; align-items: center; }
.aob-ribbon { font-size: 13em; color: ${PAL.ivoryHi}; padding: 0.22em 1.05em 0.3em; letter-spacing: 0.02em; white-space: nowrap;
  background: linear-gradient(180deg, ${PAL.btnHi} 0 22%, ${PAL.btn} 22% 72%, ${PAL.btnShade} 72%);
  clip-path: polygon(0 0, 100% 0, calc(100% - 0.55em) 50%, 100% 100%, 0 100%, 0.55em 50%);
  text-shadow: 0 0.09em 0 ${PAL.woodDeep}; }
.aob-rw { position: relative; z-index: 1; margin-bottom: -5em; transform: rotate(-4deg) scale(0); opacity: 0;
  filter: drop-shadow(0.9em 0 0 ${ink}) drop-shadow(-0.9em 0 0 ${ink}) drop-shadow(0 0.9em 0 ${ink}) drop-shadow(0 -0.9em 0 ${ink}) drop-shadow(0 2.2em 0 ${ink}); }
.aob-word { display: flex; gap: 0.5em; font-size: 1em; }
.aob-l { position: relative; display: inline-block; font-size: 50em; letter-spacing: 0;
  color: transparent; transform: translateY(-0.6em) scale(0.2); opacity: 0; }
.aob-l::before { content: attr(data-ch); position: absolute; inset: 0; z-index: -1; color: ${ink};
  text-shadow: ${outline(0.07)}, 0 0.13em 0 ${ink}, 0.04em 0.15em 0 ${ink}, -0.04em 0.15em 0 ${ink}; }
.aob-l::after { content: attr(data-ch); position: absolute; inset: 0; color: transparent;
  background: linear-gradient(105deg, transparent 0 42%, rgba(255,255,255,0.9) 47% 53%, transparent 58% 100%),
    linear-gradient(180deg, #fff1b8 0 30%, ${PAL.gold} 30% 66%, ${PAL.goldShade} 66%);
  background-size: 400% 100%, 100% 100%; background-position: 120% 0, 0 0; background-repeat: no-repeat;
  -webkit-background-clip: text; background-clip: text; }
.aob-in .aob-rw { animation: aob-ribbon 420ms cubic-bezier(.3,1.6,.5,1) 380ms forwards; }
.aob-in .aob-l { animation: aob-pop 460ms cubic-bezier(.3,1.7,.5,1) calc(var(--i) * 80ms) forwards,
  aob-bob 2.6s ease-in-out calc(700ms + var(--i) * 160ms) infinite; }
.aob-in .aob-l::after { animation: aob-shine 4.2s ease-in-out calc(1100ms + var(--i) * 70ms) infinite; }
@keyframes aob-pop { 0% { opacity: 0; transform: translateY(-0.6em) scale(0.2); }
  60% { opacity: 1; transform: translateY(0.04em) scale(1.12, 0.9); } 100% { opacity: 1; transform: none; } }
@keyframes aob-bob { 0%, 100% { opacity: 1; transform: none; } 50% { opacity: 1; transform: translateY(-0.04em); } }
@keyframes aob-ribbon { from { opacity: 0; transform: rotate(-4deg) scale(0); } to { opacity: 1; transform: rotate(-4deg) scale(1); } }
@keyframes aob-shine { 0%, 55% { background-position: 120% 0, 0 0; } 85%, 100% { background-position: -20% 0, 0 0; } }
`;
  const style = document.createElement("style");
  style.id = "aob-logo-css";
  style.textContent = css;
  document.head.appendChild(style);
}
