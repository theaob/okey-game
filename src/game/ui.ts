import Phaser from "phaser";
import { PAL } from "./palette";
import { allowLandscape } from "./screen";
import { BUTTON_H, BUTTON_SHADOW, type ButtonTone, EXTRA_H, SAFE_TOP, TEXT_RES, ZOOM, buttonTexture, labelTexture } from "./textures";
export type { ButtonTone };

/** Extra hit area around buttons so touch targets reach about 48dp on phones. */
const HIT_PAD_X = 4;
const HIT_PAD_Y = 6;

export type Button = Phaser.GameObjects.Image & { setLabel: (l: string, en?: boolean) => void };

/** Makes a hi-res w x h image act as a button: it dips while pressed, and taps count while isOn(). */
export function pressable(img: Phaser.GameObjects.Image, w: number, h: number, padY: number, isOn: () => boolean, onTap: () => void) {
  const R = TEXT_RES; // the hit area is in texture pixels
  const y = img.y;
  img.setInteractive({
    hitArea: new Phaser.Geom.Rectangle(-HIT_PAD_X * R, -padY * R, (w + HIT_PAD_X * 2) * R, (h + padY * 2) * R),
    hitAreaCallback: Phaser.Geom.Rectangle.Contains,
    useHandCursor: true,
  });
  img.on("pointerdown", () => isOn() && img.setY(y + 1));
  img.on("pointerout", () => img.setY(y));
  img.on("pointerup", () => {
    img.setY(y);
    if (isOn()) onTap();
  });
}

/**
 * A button drawn as an okey tile (or, with tones "action", "finish" and "wood", a colored block).
 * Returns the image; onTap fires when enabled.
 */
export function makeButton(
  scene: Phaser.Scene, x: number, y: number, w: number, label: string, onTap: () => void, enabled = true, scale = 2,
  tone: ButtonTone = "black",
): Button {
  const img = scene.add.image(x, y, buttonTexture(scene, label, w, enabled, scale, tone)).setScale(1 / TEXT_RES) as Button;
  // The texture has a drop shadow on the right and bottom: keep the face centred on (x, y).
  img.setOrigin(w / 2 / (w + BUTTON_SHADOW), BUTTON_H / 2 / (BUTTON_H + BUTTON_SHADOW));
  let isOn = enabled;
  pressable(img, w, BUTTON_H, HIT_PAD_Y, () => isOn, onTap);
  img.setLabel = (l: string, en = true) => {
    isOn = en;
    img.setTexture(buttonTexture(scene, l, w, en, scale, tone));
  };
  return img;
}

/** Outlined UI text. Scale 2 is the readable default on phones; 1 is for dense spots only. */
export function makeLabel(scene: Phaser.Scene, x: number, y: number, s: string, color: string = PAL.white, scale = 2) {
  return scene.add.image(x, y, labelTexture(scene, s, color, scale)).setScale(1 / TEXT_RES);
}

/**
 * Zoom a scene's camera so the world fills the hi-res canvas. Call first in create().
 * Only the play screen passes landscapeOk: menus keep the portrait world (and, on the
 * phone, lock the screen to portrait).
 */
export function fitCamera(scene: Phaser.Scene, landscapeOk = false) {
  allowLandscape(scene.game, landscapeOk);
  scene.cameras.main.setOrigin(0, 0).setZoom(ZOOM);
}

/** How far menu content (laid out for the design height) is pushed down on this screen. */
export const menuOffset = () => SAFE_TOP + Math.floor(EXTRA_H / 2);

/**
 * Menus are laid out for the design height. On taller phones, scroll the camera
 * so the content sits in the middle of the safe area; the felt covers the full screen.
 * Returns the y to place the full-height background at.
 */
export function centerOnTallScreens(scene: Phaser.Scene): number {
  const off = menuOffset();
  scene.cameras.main.setScroll(0, -off);
  return -off;
}

/** Keep a header element pinned just below the notch on tall phones. */
export const topY = (y: number) => y - Math.floor(EXTRA_H / 2);
