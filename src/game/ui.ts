import Phaser from "phaser";
import { PAL } from "./palette";
import { buttonTexture, labelTexture } from "./textures";

/** A pixel button: returns the image; onTap fires when enabled. */
export function makeButton(
  scene: Phaser.Scene, x: number, y: number, w: number, label: string, onTap: () => void, enabled = true, scale = 1,
): Phaser.GameObjects.Image & { setLabel: (l: string, en?: boolean) => void } {
  const img = scene.add.image(x, y, buttonTexture(scene, label, w, enabled, scale)) as Phaser.GameObjects.Image & {
    setLabel: (l: string, en?: boolean) => void;
  };
  let isOn = enabled;
  img.setInteractive({ useHandCursor: true });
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

export function makeLabel(scene: Phaser.Scene, x: number, y: number, s: string, color: string = PAL.white, scale = 1) {
  return scene.add.image(x, y, labelTexture(scene, s, color, scale));
}
