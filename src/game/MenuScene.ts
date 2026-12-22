import Phaser from "phaser";
import { drawLogo } from "./logo";
import { type GameMode, PLAYABLE_MODES } from "../core/match";
import { levelFor, xpForLevel } from "../core/economy";
import { account } from "./account";
import { PAL } from "./palette";
import { GAME_W, tableKey, tileKey, useTileSkin } from "./textures";
import { type HtmlButton, type HtmlText, htmlButton, htmlText } from "./html";
import { endPausedGame, hasPausedGame, takePausedGame } from "./session";
import { onBack, putAway } from "./back";
import { t, tMsg } from "./i18n";
import { type ButtonTone, centerOnTallScreens, topY, fitCamera } from "./ui";

export class MenuScene extends Phaser.Scene {
  private header: { destroy(): void }[] = [];
  private msg: HtmlText | null = null;
  private daily!: HtmlButton;
  private msgY = 440;

  constructor() {
    super("menu");
  }

  create() {
    fitCamera(this);
    account.connect();
    useTileSkin(this, account.profile.equipped.tile);
    this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    drawLogo(this, GAME_W / 2, 74, 154);
    // One button per playable mode; with only classic it is a plain t("Play vs bots").
    const label = (m: string) => (PLAYABLE_MODES.length === 1 ? t("Play vs bots") : m === "classic" ? t("Classic vs bots") : t("Okey 101 vs bots"));
    // A game left for the menu, or an online one the app was closed on, comes first; everything below moves down to make room.
    const rejoin = hasPausedGame() ? null : account.seat;
    const paused = hasPausedGame() || rejoin ? 40 : 0;
    htmlText(this, GAME_W / 2, 216, paused ? t("Your unfinished game") : t("Single player"), { size: 10, color: PAL.hint });
    if (rejoin) this.button(GAME_W / 2, 240, 220, t("Rejoin online game"), "red", () => this.scene.start("lobby", { rejoin }));
    else if (paused) {
      this.button(GAME_W / 2, 240, 220, t("Continue game"), "red", () => {
        const p = takePausedGame();
        if (p) this.scene.start("game", { controller: p.controller, resume: p.resume });
        // The online game closed while we were here.
        else this.scene.restart();
      });
    }
    PLAYABLE_MODES.forEach((mode, i) => this.button(GAME_W / 2, 240 + paused + i * 40, 220, label(mode), paused ? "black" : "red", () => this.newGame(mode)));
    const dy = (PLAYABLE_MODES.length - 2) * 40 + paused;
    this.msgY = 480 + dy;
    htmlText(this, GAME_W / 2, 320 + dy, t("Multiplayer"), { size: 10, color: PAL.hint });
    this.button(GAME_W / 2, 344 + dy, 220, t("Play online"), "blue", () => (endPausedGame(), this.scene.start("lobby")));
    this.button(GAME_W / 2 - 56, 400 + dy, 106, t("Shop"), "black", () => this.scene.start("shop"));
    this.daily = htmlButton(this, GAME_W / 2 + 56, 400 + dy, 106, ...this.dailyArgs());
    this.button(GAME_W / 2, 440 + dy, 220, t("Settings"), "black", () => this.scene.start("settings"));
    htmlText(this, GAME_W / 2, 496, `v${__APP_VERSION__}`, { size: 8, color: PAL.hint, weight: 700, shadow: false });

    this.drawHeader();
    const offChange = account.onChange(() => this.drawHeader());
    account.refresh();
    const offSeat = account.onSeat(() => !hasPausedGame() && account.seat !== rejoin && this.scene.restart());
    onBack(this, putAway);
    const offNotice = account.onNotice((m) => this.say(m, PAL.gold));
    const offErr = account.onError((m) => this.say(tMsg(m), PAL.danger));
    this.events.once("shutdown", () => {
      offChange();
      offNotice();
      offSeat();
      offErr();
    });
  }

  private dailyArgs(): [string, () => void, boolean] {
    const [label, ready] = account.dailyLabel(t("Daily +50"));
    return [label, () => account.daily(), ready];
  }

  private drawHeader() {
    this.daily.setLabel(...account.dailyLabel(t("Daily +50")));
    for (const o of this.header) o.destroy();
    const p = account.profile;
    const lv = levelFor(p.xp);
    const into = p.xp - xpForLevel(lv);
    const need = xpForLevel(lv + 1) - xpForLevel(lv);
    const add = <T extends { destroy(): void }>(o: T) => (this.header.push(o), o);
    this.header = [];
    add(htmlText(this, 8, topY(12), t("Lv {0}", lv), { size: 12, color: PAL.gold, weight: 900, originX: 0 }));
    add(this.add.rectangle(44, topY(12), 60, 5, 0x1b1424).setOrigin(0, 0.5));
    add(this.add.rectangle(45, topY(12), Math.max(1, (58 * into) / need), 3, 0x4592ad).setOrigin(0, 0.5));
    add(this.add.image(GAME_W - 58, topY(12), "coin").setScale(2));
    add(htmlText(this, GAME_W - 46, topY(12), `${p.coins}`, { size: 12, color: PAL.gold, weight: 900, originX: 0 }));
    add(htmlText(this, 8, topY(28), account.online ? t("Online") : t("Offline"), {
      size: 8, color: account.online ? PAL.white : PAL.hint, weight: 700, originX: 0,
    }));
  }

  private newGame(mode: GameMode) {
    endPausedGame();
    this.scene.start("game", { mode });
  }

  private button(x: number, y: number, w: number, label: string, tone: ButtonTone, onTap: () => void) {
    htmlButton(this, x, y, w, label, onTap, true, tone);
  }

  private say(s: string, color: string) {
    this.msg?.destroy();
    this.msg = htmlText(this, GAME_W / 2, this.msgY, s, { size: 10, color });
    this.time.delayedCall(2500, () => this.msg?.destroy());
  }
}
