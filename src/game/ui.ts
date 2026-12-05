import Phaser from "phaser";
import { PAL } from "./palette";
import { BUTTON_H, buttonTexture, labelTexture } from "./textures";

/** Extra hit area around buttons so touch targets reach about 48dp on phones. */
const HIT_PAD_X = 4;
const HIT_PAD_Y = 6;

export type Button = Phaser.GameObjects.Image & { setLabel: (l: string, en?: boolean) => void };

/** A pixel button: returns the image; onTap fires when enabled. */
export function makeButton(
  scene: Phaser.Scene, x: number, y: number, w: number, label: string, onTap: () => void, enabled = true, scale = 2,
): Button {
  const img = scene.add.image(x, y, buttonTexture(scene, label, w, enabled, scale)) as Button;
  let isOn = enabled;
  img.setInteractive({
    hitArea: new Phaser.Geom.Rectangle(-HIT_PAD_X, -HIT_PAD_Y, w + HIT_PAD_X * 2, BUTTON_H + HIT_PAD_Y * 2),
    hitAreaCallback: Phaser.Geom.Rectangle.Contains,
    useHandCursor: true,
  });
  img.on("pointerdown", () => isOn && img.setY(y + 1));
  img.on("pointerout", () => img.setY(y));
  img.on("pointerup", () => {
    img.setY(y);
    if (isOn) onTap();
  });
  img.setLabel = (l: string, en = true) => {
    isOn = en;
    img.setTexture(buttonTexture(scene, l, w, en, scale));
  };
  return img;
}

/** Pixel text. Scale 2 is the readable default on phones; 1 is for dense spots only. */
export function makeLabel(scene: Phaser.Scene, x: number, y: number, s: string, color: string = PAL.white, scale = 2) {
  return scene.add.image(x, y, labelTexture(scene, s, color, scale));
}
