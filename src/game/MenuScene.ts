import Phaser from "phaser";
import { drawLogo } from "./logo";
import { type GameMode, PLAYABLE_MODES } from "../core/match";
import { levelFor, xpForLevel } from "../core/economy";
import { account } from "./account";
import { PAL } from "./palette";
import { GAME_W, panelTexture, tableKey, useTileSkin } from "./textures";
import { endPausedGame, findSavedGame, hasPausedGame, hasPausedOnline, takePausedGame } from "./session";
import { onBack, putAway } from "./back";
import { t, tMsg } from "./i18n";
import { LEDGE, type TileFace, board, bottomY, coinCount, grow, makeTile, toast } from "./shelf";
import { type Button, centerOnTallScreens, fitCamera, makeButton, makeLabel, topY } from "./ui";

/** Tiles on the rack start this far in from the screen edge, with this much between them. */
const EDGE = 12;
const GAP = 6;

export class MenuScene extends Phaser.Scene {
  private header: { destroy(): void }[] = [];
  private daily!: Button;

  constructor() {
    super("menu");
  }

  create() {
    fitCamera(this);
    account.connect();
    useTileSkin(this, account.profile.equipped.tile);
    this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);

    // A game left for the menu, or an online one the app was closed on, gets a shelf of its own on top.
    // A running online game comes before one against bots, which can wait.
    findSavedGame();
    const rejoin = hasPausedOnline() ? null : account.seat;
    const unfinished = hasPausedGame() || !!rejoin;
    const bigH = 112 + grow(0.2, 26);
    const smallH = 74 + grow(0.12, 14);
    const topH = unfinished ? 52 : 0;
    // Shelves, measured from the top of the board.
    const s0 = unfinished ? 8 + topH : 0;
    const s1 = s0 + (unfinished ? LEDGE : 0) + 9 + bigH;
    const s2 = s1 + LEDGE + 9 + smallH;
    const h = s2 + LEDGE + 8;
    const top = bottomY() - h;

    // The logo sits midway between the header and the rack.
    drawLogo(this, GAME_W / 2, Math.round((topY(30) + top) / 2) - 36);

    board(this, top, h, unfinished ? [s0, s1, s2] : [s1, s2]);
    if (unfinished) {
      const face: TileFace = { icon: "play", label: rejoin ? t("Rejoin online game") : t("Continue game"), sub: t("Your unfinished game"), tone: "red", wide: true };
      makeTile(this, EDGE, top + s0 - topH, GAME_W - EDGE * 2, topH, face, () => {
        if (rejoin) return this.scene.start("lobby", { rejoin });
        const p = takePausedGame();
        if (p) this.scene.start("game", { controller: p.controller, resume: p.resume });
        // The online game closed while we were here.
        else this.scene.restart();
      });
    }
    // One tile per playable mode; with only classic it is a plain "Play vs bots".
    const label = (m: string) => (PLAYABLE_MODES.length === 1 ? t("Play vs bots") : m === "classic" ? t("Classic vs bots") : t("Okey 101 vs bots"));
    this.shelf(top + s1, bigH, [
      ...PLAYABLE_MODES.map((mode): [TileFace, () => void] => [
        { icon: "bot", label: label(mode), sub: PLAYABLE_MODES.length === 1 ? t("Classic okey") : undefined, tone: unfinished ? "black" : "red" },
        () => this.newGame(mode),
      ]),
      [{ icon: "people", label: t("Play online"), sub: t("Friends or anyone"), tone: "blue" }, () => this.scene.start("lobby")],
    ]);
    const [dailyText, ready] = account.dailyLabel(t("Daily +50"));
    this.daily = this.shelf(top + s2, smallH, [
      [{ icon: "shop", label: t("Shop") }, () => this.scene.start("shop")],
      [{ icon: "gift", label: dailyText, enabled: ready, tone: "red" }, () => account.daily()],
      [{ icon: "gear", label: t("Settings") }, () => this.scene.start("settings")],
    ])[1]!;

    this.header = [];
    this.drawHeader();
    const off = [
      account.onChange(() => this.drawHeader()),
      account.onSeat(() => !hasPausedOnline() && account.seat !== rejoin && this.scene.restart()),
      account.onNotice((m) => toast(this, m, PAL.gold)),
      account.onError((m) => toast(this, tMsg(m), PAL.danger)),
    ];
    account.refresh();
    // The time left until the next bonus counts down while you look at it.
    this.time.addEvent({ delay: 15_000, loop: true, callback: () => this.daily.setLabel(...account.dailyLabel(t("Daily +50"))) });
    onBack(this, putAway);
    this.events.once("shutdown", () => off.forEach((fn) => fn()));
  }

  /** Tiles side by side on a shelf, sharing its width equally. */
  private shelf(y: number, h: number, tiles: [TileFace, () => void][]): Button[] {
    const w = Math.floor((GAME_W - EDGE * 2 - GAP * (tiles.length - 1)) / tiles.length);
    return tiles.map(([face, onTap], i) => makeTile(this, EDGE + i * (w + GAP), y - h, w, h, face, onTap));
  }

  private drawHeader() {
    this.daily.setLabel(...account.dailyLabel(t("Daily +50")));
    for (const o of this.header) o.destroy();
    const p = account.profile;
    const lv = levelFor(p.xp);
    const into = p.xp - xpForLevel(lv);
    const need = xpForLevel(lv + 1) - xpForLevel(lv);
    const y = topY(18);
    this.header = [
      this.add.image(31, y, panelTexture(this, 50, 24)),
      makeLabel(this, 31, y - 1, t("Lv {0}", lv), PAL.white),
      this.add.rectangle(61, y - 4, 64, 8, 0x1b1424).setOrigin(0, 0.5),
      this.add.rectangle(62, y - 4, Math.max(1, (62 * into) / need), 6, 0xf2c14e).setOrigin(0, 0.5),
      makeLabel(this, 60, y + 7, account.online ? t("Online") : t("Offline"), account.online ? PAL.white : PAL.hint, 1).setOrigin(0, 0.5),
      ...coinCount(this, p.coins),
      makeButton(this, 148, y + 1, 30, "?", () => this.scene.start("help", { from: "menu" }), true, 3, "blue"),
    ];
  }

  private newGame(mode: GameMode) {
    endPausedGame();
    this.scene.start("game", { mode });
  }
}
