import Phaser from "phaser";
import { GAME_W } from "./textures";
import { type ButtonTone, makeButton } from "./ui";

import { UI_FONT, fontWeight } from "./fonts";
export { UI_FONT };

export type HtmlTextStyle = {
  /** Size in game pixels; scaled to the screen like everything else. */
  size?: number;
  color?: string;
  weight?: number;
  /** 0 = left, 0.5 = center, 1 = right (horizontal anchor at x). */
  originX?: number;
  shadow?: boolean;
  /** Extra space between letters, in em. */
  spacing?: number;
};

export type HtmlText = {
  setText(s: string): HtmlText;
  setColor(c: string): HtmlText;
  setY(y: number): HtmlText;
  destroy(): void;
};

/**
 * Smooth (non-pixel) text drawn as a DOM element over the canvas, positioned in game
 * coordinates. Phaser's canvas is low resolution for the pixel look, so crisp text
 * has to live outside it. Taps pass through to the game.
 */
export function htmlText(scene: Phaser.Scene, x: number, y: number, s: string, style: HtmlTextStyle = {}): HtmlText {
  const { size = 10, color = "#ffffff", weight = 800, originX = 0.5, shadow = true, spacing = 0 } = style;
  const el = document.createElement("div");
  el.textContent = s;
  Object.assign(el.style, {
    position: "fixed", pointerEvents: "none", userSelect: "none", whiteSpace: "nowrap", lineHeight: "1",
    fontFamily: UI_FONT, fontWeight: String(fontWeight(weight)), color, zIndex: "5", letterSpacing: `${spacing}em`,
    transform: `translate(${-originX * 100}%, -50%)`,
  });
  let yy = y;
  let alive = true;
  const place = () => {
    if (!alive) return;
    const r = scene.game.canvas.getBoundingClientRect();
    const k = r.width / GAME_W;
    const cam = scene.cameras.main;
    Object.assign(el.style, {
      left: `${r.left + (x - cam.scrollX) * k}px`,
      top: `${r.top + (yy - cam.scrollY) * k}px`,
      fontSize: `${size * k}px`,
      textShadow: shadow ? `0 ${Math.max(1, k * 0.6)}px 0 rgba(20,14,30,0.85)` : "none",
    });
  };
  // The camera scroll is set in create(); place after it settles.
  place();
  scene.events.once("postupdate", place);
  document.body.appendChild(el);
  scene.scale.on("resize", place);
  window.addEventListener("resize", place);
  const api: HtmlText = {
    setText(t) { el.textContent = t; return api; },
    setColor(c) { el.style.color = c; return api; },
    setY(ny) { yy = ny; place(); return api; },
    destroy() {
      if (!alive) return;
      alive = false;
      el.remove();
      scene.scale.off("resize", place);
      window.removeEventListener("resize", place);
    },
  };
  scene.events.once("shutdown", () => api.destroy());
  return api;
}

export type HtmlButton = { setLabel(l: string, en?: boolean): void; destroy(): void };

/** Okey tile button with UI-font text (drawn crisp in the canvas itself). */
export function htmlButton(
  scene: Phaser.Scene, x: number, y: number, w: number, label: string, onTap: () => void, enabled = true,
  tone: ButtonTone = "black",
): HtmlButton {
  const img = makeButton(scene, x, y, w, label, onTap, enabled, 2, tone);
  return {
    setLabel: (l, en = enabled) => img.setLabel(l, en),
    destroy: () => img.destroy(),
  };
}
