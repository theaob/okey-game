import Phaser from "phaser";
import { levelFor, xpForLevel } from "../core/economy";
import { account } from "./account";
import { PAL } from "./palette";
import { GAME_W, tableKey, tileKey, useTileSkin } from "./textures";
import { centerOnTallScreens, makeButton, makeLabel, topY } from "./ui";

export class MenuScene extends Phaser.Scene {
  private header: Phaser.GameObjects.GameObject[] = [];
  private msg: Phaser.GameObjects.Image | null = null;

  constructor() {
    super("menu");
  }

  create() {
    account.connect();
    useTileSkin(this, account.profile.equipped.tile);
    this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    const word = [[0, 1], [1, 5], [2, 7], [3, 3]] as const;
    word.forEach(([c, v], i) => {
      const t = this.add.image(GAME_W / 2 - 33 + i * 22, 110, tileKey(c, v, false));
      this.tweens.add({ targets: t, y: 104, duration: 700, yoyo: true, repeat: -1, delay: i * 120, ease: "Sine.inOut" });
    });
    makeLabel(this, GAME_W / 2, 150, "OKEY", PAL.gold, 5);
    makeLabel(this, GAME_W / 2, 182, "PIXEL TILE RUMMY", PAL.ivory);
    makeLabel(this, GAME_W / 2, 216, "SINGLE PLAYER", PAL.hint);
    makeButton(this, GAME_W / 2, 240, 220, "OKEY 101 VS BOTS", () => this.scene.start("game", { mode: "101" }));
    makeButton(this, GAME_W / 2, 280, 220, "CLASSIC - SOON", () => {}, false);
    makeLabel(this, GAME_W / 2, 320, "MULTIPLAYER", PAL.hint);
    makeButton(this, GAME_W / 2, 344, 220, "PLAY ONLINE", () => this.scene.start("lobby"));
    makeButton(this, GAME_W / 2 - 56, 400, 106, "SHOP", () => this.scene.start("shop"));
    makeButton(this, GAME_W / 2 + 56, 400, 106, "DAILY +50", () => account.daily());
    makeLabel(this, GAME_W / 2, 496, "V0.3", PAL.hint, 1);

    this.drawHeader();
    const offChange = account.onChange(() => this.drawHeader());
    const offErr = account.onError((m) => this.say(m.toUpperCase(), PAL.danger));
    this.events.once("shutdown", () => {
      offChange();
      offErr();
    });
  }

  private drawHeader() {
    for (const o of this.header) o.destroy();
    const p = account.profile;
    const lv = levelFor(p.xp);
    const into = p.xp - xpForLevel(lv);
    const need = xpForLevel(lv + 1) - xpForLevel(lv);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.header.push(o), o);
    this.header = [];
    add(makeLabel(this, 8, topY(12), `LV ${lv}`, PAL.gold, 2).setOrigin(0, 0.5));
    add(this.add.rectangle(48, topY(12), 60, 5, 0x1b1424).setOrigin(0, 0.5));
    add(this.add.rectangle(49, topY(12), Math.max(1, (58 * into) / need), 3, 0x4592ad).setOrigin(0, 0.5));
    add(this.add.image(GAME_W - 70, topY(12), "coin").setScale(2));
    add(makeLabel(this, GAME_W - 56, topY(12), `${p.coins}`, PAL.gold, 2).setOrigin(0, 0.5));
    add(makeLabel(this, 8, topY(30), account.online ? "ONLINE" : "OFFLINE", account.online ? PAL.white : PAL.hint, 1).setOrigin(0, 0.5));
  }

  private say(s: string, color: string) {
    this.msg?.destroy();
    this.msg = makeLabel(this, GAME_W / 2, 440, s, color, s.length > 34 ? 1 : 2);
    this.time.delayedCall(2500, () => this.msg?.destroy());
  }
}
