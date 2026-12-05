import Phaser from "phaser";
import { PAL } from "./palette";
import { GAME_W, tileKey } from "./textures";
import { makeButton, makeLabel } from "./ui";

export class MenuScene extends Phaser.Scene {
  constructor() {
    super("menu");
  }
  create() {
    this.add.image(0, 0, "table").setOrigin(0);
    // Title spelled with tiles.
    const word = [[0, 1], [1, 5], [2, 7], [3, 3]] as const;
    word.forEach(([c, v], i) => {
      const t = this.add.image(GAME_W / 2 - 40 + i * 22, 110, tileKey(c, v, false)).setScale(1);
      this.tweens.add({ targets: t, y: 104, duration: 700, yoyo: true, repeat: -1, delay: i * 120, ease: "Sine.inOut" });
    });
    makeLabel(this, GAME_W / 2, 150, "OKEY", PAL.gold, 5);
    makeLabel(this, GAME_W / 2, 182, "PIXEL TILE RUMMY", PAL.ivory, 1);
    makeLabel(this, GAME_W / 2, 226, "SINGLE PLAYER", PAL.ivoryShade, 1);
    makeButton(this, GAME_W / 2, 246, 150, "OKEY 101 VS BOTS", () => this.scene.start("game", { mode: "101" }), true, 1);
    makeButton(this, GAME_W / 2, 278, 150, "CLASSIC OKEY - SOON", () => {}, false, 1);
    makeLabel(this, GAME_W / 2, 318, "MULTIPLAYER", PAL.ivoryShade, 1);
    makeButton(this, GAME_W / 2, 338, 150, "PLAY ONLINE", () => this.scene.start("lobby"), true, 1);
    makeLabel(this, GAME_W / 2, 490, "V0.1", PAL.feltHi, 1);
  }
}
