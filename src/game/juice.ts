/**
 * Game feel: springy tiles, squash and stretch, pop-ins, score popups, sparks and
 * screen shake. Everything here is cosmetic; game logic never waits on it.
 */
import Phaser from "phaser";
import { addAmbience, applyCrt } from "./fx";
import { sfx, unlockAudio } from "./sfx";
import { TEXT_RES, TILE_W, TILE_H, labelTexture } from "./textures";

type Img = Phaser.GameObjects.Image;

/** Critically-ish damped spring step. Returns the new [value, velocity]. */
function spring(x: number, v: number, target: number, k: number, damp: number, dt: number): [number, number] {
  const a = k * (target - x) - damp * v;
  v += a * dt;
  return [x + v * dt, v];
}

type Puppet = {
  sprite: Img;
  vis: Img;
  shadow: Img;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  /** Squash: extra x/y scale that springs back to 0. */
  sq: number;
  sqv: number;
  lift: number;
  held: boolean;
  hover: boolean;
  phase: number;
  /** A flip in progress: shows `back` for the first half, then turns to the face. */
  flip?: { back: string; start: number; ms: number };
};

/**
 * Rack tiles keep their logical position on the original (invisible) sprite, which
 * the game tweens and drags as before. A centred twin follows it on springs, leans
 * into the motion, lifts when held and squashes when it lands.
 */
export class TileJuice {
  private puppets = new Map<Img, Puppet>();

  constructor(private scene: Phaser.Scene) {
    scene.events.on("postupdate", this.tick, this);
    scene.events.once("shutdown", () => {
      scene.events.off("postupdate", this.tick, this);
      this.puppets.clear();
    });
    scene.input.on("dragstart", (_p: unknown, obj: Img) => {
      const pp = this.puppets.get(obj);
      if (pp) pp.held = true;
    });
    scene.input.on("dragend", (_p: unknown, obj: Img) => {
      const pp = this.puppets.get(obj);
      if (pp) this.land(pp);
    });
    // A tap without a drag, or a release anywhere: put held tiles down.
    scene.input.on("pointerup", () => {
      for (const pp of this.puppets.values()) this.land(pp);
    });
  }

  attach(sprite: Img) {
    if (this.puppets.has(sprite)) return;
    const s = this.scene;
    const [cx, cy] = center(sprite);
    const shadow = s.add.image(cx, cy, sprite.texture.key).setTint(0x000000).setAlpha(0);
    const vis = s.add.image(cx, cy, sprite.texture.key);
    // Keep the sprite for input and layout, but draw only the twin.
    const hidden = sprite as unknown as { renderWebGL: () => void; renderCanvas: () => void };
    hidden.renderWebGL = () => {};
    hidden.renderCanvas = () => {};
    const pp: Puppet = { sprite, vis, shadow, x: cx, y: cy, vx: 0, vy: 0, rot: 0, sq: 0, sqv: 0, lift: 0, held: false, hover: false, phase: Math.random() * 10 };
    this.puppets.set(sprite, pp);
    sprite.on("pointerdown", () => {
      pp.held = true;
      pp.sqv -= 6;
      sfx.pick();
    });
    sprite.on("pointerover", () => (pp.hover = true));
    sprite.on("pointerout", () => (pp.hover = false));
    sprite.once("destroy", () => {
      vis.destroy();
      shadow.destroy();
      this.puppets.delete(sprite);
    });
    this.sync(pp, 0);
  }

  /** Turn a tile over in place: it starts showing `back` and flips to its own face. */
  flipIn(sprite: Img, back: string, ms = 260) {
    const pp = this.puppets.get(sprite);
    if (pp) pp.flip = { back, start: this.scene.time.now, ms };
  }

  /** Give an attached tile a kick, e.g. when it arrives in the rack. */
  bump(sprite: Img, amount = 1) {
    const pp = this.puppets.get(sprite);
    if (!pp) return;
    pp.sqv += 9 * amount;
    pp.vy -= 120 * amount;
  }

  private land(pp: Puppet) {
    if (!pp.held) return;
    pp.held = false;
    pp.sqv += 11;
    sfx.place();
  }

  private tick(_t: number, delta: number) {
    const dt = Math.min(delta, 50) / 1000;
    for (const pp of this.puppets.values()) this.sync(pp, dt);
  }

  private sync(pp: Puppet, dt: number) {
    const { sprite, vis, shadow } = pp;
    const now = this.scene.time.now / 1000;
    let [tx, ty] = center(sprite);
    const dragging = pp.held;
    pp.lift += ((dragging ? 1 : pp.hover ? 0.4 : 0) - pp.lift) * Math.min(1, dt * 18);
    ty -= pp.lift * 3;
    // Idle float, a little out of step per tile.
    ty += Math.sin(now * 2.1 + pp.phase) * 0.35;
    if (!sprite.visible) {
      // Hidden tiles (e.g. waiting to be dealt) jump straight to where they are.
      pp.x = tx;
      pp.y = ty;
      pp.vx = pp.vy = 0;
    } else if (dt > 0) {
      const k = dragging ? 2600 : 900;
      const d = dragging ? 70 : 34;
      [pp.x, pp.vx] = spring(pp.x, pp.vx, tx, k, d, dt);
      [pp.y, pp.vy] = spring(pp.y, pp.vy, ty, k, d, dt);
      [pp.sq, pp.sqv] = spring(pp.sq, pp.sqv, 0, 700, 14, dt);
      // Lean into horizontal motion, plus a gentle sway while held.
      const lean = Phaser.Math.Clamp(pp.vx * 0.0011, -0.32, 0.32);
      const sway = Math.sin(now * 3 + pp.phase) * (0.012 + pp.lift * 0.03);
      pp.rot += (lean + sway - pp.rot) * Math.min(1, dt * 16);
    } else {
      pp.x = tx;
      pp.y = ty;
    }
    const sq = Phaser.Math.Clamp(pp.sq, -0.35, 0.35);
    let sx = sprite.scaleX * (1 + pp.lift * 0.14 + sq);
    const sy = sprite.scaleY * (1 + pp.lift * 0.14 - sq);
    let key = sprite.texture.key;
    let faceUp: boolean | null = null;
    if (pp.flip) {
      faceUp = true;
      const t = (this.scene.time.now - pp.flip.start) / pp.flip.ms;
      if (t >= 1) pp.flip = undefined;
      else {
        faceUp = t >= 0.5;
        if (!faceUp) key = pp.flip.back;
        sx *= Math.max(0.04, Math.abs(Math.cos(Math.max(0, t) * Math.PI)));
      }
    }
    if (vis.texture.key !== key) {
      vis.setTexture(key);
      shadow.setTexture(key);
    }
    vis.setPosition(pp.x, pp.y).setScale(sx, sy).setRotation(pp.rot).setVisible(sprite.visible).setDepth(sprite.depth + (dragging ? 50 : 0));
    shadow
      .setPosition(pp.x + 1 + pp.lift * 3, pp.y + 2 + pp.lift * 5)
      .setScale(sx, sy)
      .setRotation(pp.rot)
      .setAlpha(pp.lift * 0.3)
      .setVisible(sprite.visible)
      .setDepth(vis.depth - 0.5);
    const mark = sprite.getData("mark") as Img | undefined;
    if (mark) {
      if (faceUp !== null) mark.setVisible(faceUp);
      const c = Math.cos(pp.rot);
      const s = Math.sin(pp.rot);
      const ox = (TILE_W / 2 - 5) * (sx / (sprite.scaleX || 1));
      const oy = (-TILE_H / 2 + 1) * (sy / (sprite.scaleY || 1));
      mark.setPosition(pp.x + ox * c - oy * s, pp.y + ox * s + oy * c).setRotation(pp.rot).setDepth(vis.depth + 1);
    }
  }
}

/** Centre of an image whatever its origin, ignoring rotation. */
function center(o: Img): [number, number] {
  return [o.x + o.width * o.scaleX * (0.5 - o.originX), o.y + o.height * o.scaleY * (0.5 - o.originY)];
}

/** Re-anchor an image on its centre (keeping where it is), so it scales and turns in place. */
function centerOrigin(o: Img) {
  const [cx, cy] = center(o);
  o.setOrigin(0.5).setPosition(cx, cy);
}

/** A table tile or label landing: grows in with an overshoot and a slight twist. */
export function popIn(scene: Phaser.Scene, o: Img, delay = 0, power = 1) {
  centerOrigin(o);
  const sx = o.scaleX;
  const sy = o.scaleY;
  o.setScale(sx * (1 + 0.9 * power), sy * (1 + 0.9 * power)).setAlpha(0).setRotation((Math.random() - 0.5) * 0.5 * power);
  scene.tweens.add({ targets: o, alpha: 1, duration: 60, delay });
  scene.tweens.add({ targets: o, scaleX: sx, scaleY: sy, rotation: 0, duration: 260, delay, ease: "Back.out" });
}

/** Squash something in place and let it spring back. */
export function squash(scene: Phaser.Scene, o: Img, amount = 0.3, delay = 0) {
  centerOrigin(o);
  const sx = o.scaleX;
  const sy = o.scaleY;
  scene.tweens.add({
    targets: o,
    scaleX: sx * (1 + amount),
    scaleY: sy * (1 - amount),
    duration: 70,
    delay,
    ease: "Quad.out",
    onComplete: () => scene.tweens.add({ targets: o, scaleX: sx, scaleY: sy, duration: 380, ease: "Elastic.out", easeParams: [1.1, 0.35] }),
  });
}

/** A big wobbly number or word that pops, hangs for a beat, then floats off. */
export function popText(scene: Phaser.Scene, x: number, y: number, text: string, color: string, size = 3, hold = 650) {
  const k = 1 / TEXT_RES;
  const img = scene.add.image(x, y, labelTexture(scene, text, color, size)).setDepth(400);
  const cam = scene.cameras.main;
  // Keep it on screen.
  const half = (img.width * k) / 2 + 4;
  // (Not worldView: our cameras zoom from the top-left origin, which worldView ignores.)
  const left = cam.scrollX;
  img.x = Phaser.Math.Clamp(x, left + half, left + cam.width / cam.zoom - half);
  img.setScale(0.2 * k).setRotation(-0.25);
  scene.tweens.add({ targets: img, scale: k, duration: 320, ease: "Back.out", easeParams: [3] });
  scene.tweens.addCounter({
    from: 1,
    to: 0,
    duration: hold + 300,
    onUpdate: (tw) => img.setRotation(Math.sin(tw.elapsed / 55) * 0.18 * (tw.getValue() ?? 0)),
  });
  scene.tweens.add({
    targets: img,
    y: img.y - 22,
    alpha: 0,
    scale: 0.8 * k,
    delay: hold,
    duration: 380,
    ease: "Quad.in",
    onComplete: () => img.destroy(),
  });
  return img;
}

/** Little cel-shaded sparks flying out from a point. */
export function burst(scene: Phaser.Scene, x: number, y: number, colors: number[], n = 10, speed = 60) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const v = speed * (0.6 + Math.random() * 0.7);
    const size = Math.random() < 0.3 ? 3 : 2;
    const p = scene.add.rectangle(x, y, size, size, colors[i % colors.length]!).setDepth(390);
    scene.tweens.add({
      targets: p,
      x: x + Math.cos(a) * v * 0.5,
      y: y + Math.sin(a) * v * 0.5 + 8,
      angle: Math.random() * 360,
      scale: 0,
      duration: 380 + Math.random() * 220,
      ease: "Cubic.out",
      onComplete: () => p.destroy(),
    });
  }
}

/** A ring that expands and fades: a shockwave under big moments. */
/** Smoke curling up from a mouthpiece at (x, y). See-through, so the table stays readable. */
export function smoke(scene: Phaser.Scene, x: number, y: number, size = 1, delay = 0) {
  for (let i = 0; i < 10; i++) {
    const s = scene.add.image(x, y, "smoke").setScale(0.6 * size).setAlpha(0).setDepth(120).setFlipX(i % 2 === 1);
    const drift = Phaser.Math.Between(-20, 12) * size;
    const at = delay + i * 90;
    scene.tweens.add({ targets: s, alpha: { from: 0.55, to: 0 }, duration: 2100, delay: at, ease: "Sine.in" });
    scene.tweens.add({
      targets: s, x: x + drift, y: y - Phaser.Math.Between(38, 66) * size, scale: Phaser.Math.FloatBetween(1.8, 2.8) * size,
      duration: 2100, delay: at, ease: "Sine.out", onComplete: () => s.destroy(),
    });
  }
}

export function ring(scene: Phaser.Scene, x: number, y: number, color: number, r = 18) {
  const c = scene.add.circle(x, y, r).setStrokeStyle(2, color).setDepth(389).setScale(0.3);
  scene.tweens.add({ targets: c, scale: 1.4, alpha: 0, duration: 420, ease: "Cubic.out", onComplete: () => c.destroy() });
}

/** Screen shake; strength 1 is a meld, 3 is a round win. */
export function shake(scene: Phaser.Scene, strength = 1) {
  scene.cameras.main.shake(90 + strength * 60, 0.0035 * strength, true);
}

/** Buttons squash when pressed and click, in every scene. */
export function juiceButtons(scene: Phaser.Scene) {
  scene.input.on("gameobjectdown", (_p: unknown, obj: Phaser.GameObjects.GameObject) => {
    if (!("setLabel" in obj)) return;
    const img = obj as unknown as Img;
    const base = (img.getData("baseScale") as number | undefined) ?? img.scaleX;
    img.setData("baseScale", base);
    scene.tweens.killTweensOf(img);
    sfx.click();
    img.setScale(base * 1.08, base * 0.88);
    scene.tweens.add({ targets: img, scaleX: base, scaleY: base, duration: 420, ease: "Elastic.out", easeParams: [1.2, 0.4] });
  });
}

/** Hooks game feel into every scene as it starts: button presses, the retro filter, audio unlock. */
export function installJuice(game: Phaser.Game) {
  const hook = () => {
    for (const scene of game.scene.scenes)
      scene.events.on("create", () => {
        applyCrt(scene);
        juiceButtons(scene);
        // Drifting light just above the felt background, wherever there is one.
        const bg = scene.children.list[0];
        if (bg instanceof Phaser.GameObjects.Image && bg.texture.key.startsWith("felt:")) {
          const amb = addAmbience(scene, bg.displayWidth, bg.displayHeight);
          if (amb) scene.children.moveTo(amb.setPosition(bg.x, bg.y), 1);
        }
      });
  };
  if (game.isBooted) hook();
  else game.events.once(Phaser.Core.Events.READY, hook);
  const unlock = () => unlockAudio();
  window.addEventListener("pointerdown", unlock, { passive: true });
}
