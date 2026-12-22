import type Phaser from "phaser";
import { UI_FONT, fontWeight } from "./fonts";
import { PAL } from "./palette";
import { GAME_W } from "./textures";
import { menuOffset } from "./ui";

/** Nicknames and codes use only what the server and the pixel table font accept. */
export const clean = (s: string, max: number) =>
  // Ş, Ğ, İ and friends become plain letters rather than vanish.
  s.normalize("NFD").toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/^ +/, "").slice(0, max);

/** An HTML text input pinned over the canvas at game coordinates, in the readable UI font. */
export function domInput(scene: Phaser.Scene, x: number, y: number, w: number, placeholder: string, value = "", max = 10) {
  const h = 32;
  const el = document.createElement("input");
  el.type = "text";
  el.placeholder = placeholder;
  el.value = value;
  el.maxLength = max;
  el.autocomplete = "off";
  el.spellcheck = false;
  // Typed text is upper case anyway: ask for capitals and keep the keyboard free of suggestions.
  el.setAttribute("autocapitalize", "characters");
  el.setAttribute("autocorrect", "off");
  el.setAttribute("enterkeyhint", "go");
  Object.assign(el.style, {
    position: "fixed", fontFamily: UI_FONT, fontWeight: String(fontWeight(800)), letterSpacing: "0.12em", textAlign: "center",
    background: PAL.ivory, color: PAL.ink, border: `3px solid ${PAL.ink}`, borderRadius: "6px",
    boxShadow: `inset 0 -4px 0 ${PAL.ivoryShade}`, outline: "none", padding: "0", margin: "0",
    boxSizing: "border-box", zIndex: "6", caretColor: PAL.btnShade,
  });
  // Show exactly what will be used while typing, instead of silently dropping letters later.
  el.addEventListener("input", () => {
    const v = clean(el.value, max);
    if (v !== el.value) el.value = v;
  });
  el.addEventListener("focus", () => (el.style.borderColor = PAL.btn));
  el.addEventListener("blur", () => (el.style.borderColor = PAL.ink));
  const place = () => {
    const r = scene.game.canvas.getBoundingClientRect();
    const k = r.width / GAME_W;
    Object.assign(el.style, {
      left: `${r.left + (x - w / 2) * k}px`, top: `${r.top + (y - h / 2 + menuOffset()) * k}px`,
      width: `${w * k}px`, height: `${h * k}px`, fontSize: `${Math.round(15 * k)}px`,
    });
  };
  place();
  document.body.appendChild(el);
  scene.scale.on("resize", place);
  window.addEventListener("resize", place);
  scene.events.once("shutdown", () => {
    el.remove();
    scene.scale.off("resize", place);
    window.removeEventListener("resize", place);
  });
  return el;
}
