import Phaser from "phaser";
import { levelFor, xpForLevel } from "../core/economy";
import { account } from "./account";
import { PAL } from "./palette";
import { GAME_W, tableKey, tileKey, useTileSkin } from "./textures";
import { type HtmlText, htmlText } from "./html";
import { saveSettings, settings } from "./settings";
import { centerOnTallScreens, makeButton, topY } from "./ui";

export class MenuScene extends Phaser.Scene {
  private header: { destroy(): void }[] = [];
  private msg: HtmlText | null = null;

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
    htmlText(this, GAME_W / 2, 152, "Okey", { size: 44, color: PAL.gold, weight: 900 });
    htmlText(this, GAME_W / 2, 184, "Tile rummy with friends", { size: 11, color: PAL.ivory, weight: 700 });
    htmlText(this, GAME_W / 2, 216, "Single player", { size: 10, color: PAL.hint });
    this.button(GAME_W / 2, 240, 220, "Okey 101 vs bots", () => this.scene.start("game", { mode: "101" }));
    this.button(GAME_W / 2, 280, 220, "Classic vs bots", () => this.scene.start("game", { mode: "classic" }));
    htmlText(this, GAME_W / 2, 320, "Multiplayer", { size: 10, color: PAL.hint });
    this.button(GAME_W / 2, 344, 220, "Play online", () => this.scene.start("lobby"));
    this.button(GAME_W / 2 - 56, 400, 106, "Shop", () => this.scene.start("shop"));
    this.button(GAME_W / 2 + 56, 400, 106, "Daily +50", () => account.daily());
    this.toggle(GAME_W / 2 - 56, 456, "Sound", "sound");
    this.toggle(GAME_W / 2 + 56, 456, "Retro screen", "crt");
    htmlText(this, GAME_W / 2, 496, `v${__APP_VERSION__}`, { size: 8, color: PAL.hint, weight: 700, shadow: false });

    this.drawHeader();
    const offChange = account.onChange(() => this.drawHeader());
    const offErr = account.onError((m) => this.say(m, PAL.danger));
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
    const add = <T extends { destroy(): void }>(o: T) => (this.header.push(o), o);
    this.header = [];
    add(htmlText(this, 8, topY(12), `Lv ${lv}`, { size: 12, color: PAL.gold, weight: 900, originX: 0 }));
    add(this.add.rectangle(44, topY(12), 60, 5, 0x1b1424).setOrigin(0, 0.5));
    add(this.add.rectangle(45, topY(12), Math.max(1, (58 * into) / need), 3, 0x4592ad).setOrigin(0, 0.5));
    add(this.add.image(GAME_W - 58, topY(12), "coin").setScale(2));
    add(htmlText(this, GAME_W - 46, topY(12), `${p.coins}`, { size: 12, color: PAL.gold, weight: 900, originX: 0 }));
    add(htmlText(this, 8, topY(28), account.online ? "Online" : "Offline", {
      size: 8, color: account.online ? PAL.white : PAL.hint, weight: 700, originX: 0,
    }));
  }

  /** Cel-shaded button with clean text on top. */
  private button(x: number, y: number, w: number, label: string, onTap: () => void, enabled = true) {
    const img = makeButton(this, x, y, w, "", onTap, enabled);
    // Button art has a 4px shadow band at the bottom; center text on the face.
    const t = htmlText(this, x, y - 2, label, { size: 12, color: enabled ? PAL.white : PAL.btnOffText, weight: 800 });
    img.on("pointerdown", () => enabled && t.setY(y - 1));
    img.on("pointerout", () => t.setY(y - 2));
    img.on("pointerup", () => t.setY(y - 2));
    return img;
  }

  /** A small on/off switch for a device setting; restarts the menu so the change shows. */
  private toggle(x: number, y: number, label: string, key: "sound" | "crt") {
    const on = settings[key];
    const img = makeButton(this, x, y, 106, "", () => {
      saveSettings({ [key]: !on });
      this.scene.restart();
    }, true);
    if (!on) img.setTint(0x8a8094);
    const t = htmlText(this, x, y - 2, `${label}: ${on ? "on" : "off"}`, { size: 10, color: on ? PAL.white : PAL.btnOffText, weight: 800 });
    img.on("pointerdown", () => t.setY(y - 1));
    img.on("pointerout", () => t.setY(y - 2));
    img.on("pointerup", () => t.setY(y - 2));
  }

  private say(s: string, color: string) {
    this.msg?.destroy();
    this.msg = htmlText(this, GAME_W / 2, 440, s, { size: 10, color });
    this.time.delayedCall(2500, () => this.msg?.destroy());
  }
}
