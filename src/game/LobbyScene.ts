import Phaser from "phaser";
import { DEFAULT_MODE, type GameMode, PLAYABLE_MODES } from "../core/match";
import { OnlineController, RoomState } from "./controller";
import { PAL } from "./palette";
import { account } from "./account";
import { GAME_W, TEXT_RES, labelWidth, tableKey, tileScale } from "./textures";
import { onBack } from "./back";
import { endPausedGame, hasPausedOnline } from "./session";
import { t, tMsg } from "./i18n";
import { clean, domInput } from "./input";
import { BOARD_W, LEDGE, board, letterTileKey, makeTile, recess, tileFaceKey, topBar } from "./shelf";
import { centerOnTallScreens, fitCamera, makeButton, makeLabel } from "./ui";

/** Server answers that mean we didn't get a seat. */
const JOIN_ERRORS = new Set(["room not found", "room is full", "game already started"]);

type Thing = { destroy(): void };

export class LobbyScene extends Phaser.Scene {
  private ctl: OnlineController | null = null;
  private roomObjs: Thing[] = [];
  private msg: Thing | null = null;
  private entry: Thing[] = [];
  private inputs: HTMLInputElement[] = [];
  private mode: GameMode = DEFAULT_MODE;
  private countdown: Phaser.Time.TimerEvent | null = null;

  constructor() {
    super("lobby");
  }

  create(data: { rejoin?: string }) {
    fitCamera(this);
    this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    topBar(this, t("Play online"), t("Back"), () => this.exit());
    this.msg = null;
    this.roomObjs = [];
    this.countdown = null;
    this.showEntry();
    onBack(this, () => this.exit());
    // Back into a game the app was closed on.
    if (data?.rejoin) this.go(account.name, data.rejoin);
  }

  private showEntry() {
    const name = clean(localStorage.getItem("okey.name") ?? "", 10);
    const keep = <T extends Thing>(o: T) => (this.entry.push(o), o);
    const X = 12;
    const W = GAME_W - X * 2;
    keep(makeLabel(this, GAME_W / 2, 66, t("Your nickname"), PAL.hint));
    const nameEl = domInput(this, GAME_W / 2, 92, 200, t("NICKNAME"), name, 10);

    // Anyone on the top shelf, friends on the bottom one. The code field stays high enough
    // to be seen above the phone's keyboard.
    const top = 122;
    const quickH = 72;
    const friendH = 80;
    const modeH = PLAYABLE_MODES.length > 1 ? 36 : 0; // a mode picker only when there is a choice
    const s1 = 9 + quickH;
    const s2 = s1 + LEDGE + 24 + friendH;
    keep(board(this, top, s2 + LEDGE + 8 + modeH, [s1, s2]));
    keep(makeTile(this, X, top + s1 - quickH, W, quickH, { icon: "bolt", label: t("Quick match"), sub: t("With whoever is online"), tone: "red", wide: true }, () => this.go(nameEl.value, "quick")));
    keep(makeLabel(this, GAME_W / 2, top + s1 + LEDGE + 13, t("Or play with friends"), PAL.hint));
    const half = (W - 6) / 2;
    const fy = top + s2 - friendH;
    keep(makeTile(this, X, fy, half, friendH, { icon: "house", label: t("Create room"), sub: t("Get a code to share"), tone: "blue" }, () => this.go(nameEl.value, null)));
    const codeEl = domInput(this, X + W - half / 2, fy + 20, half, t("CODE"), "", 4);
    keep(makeButton(this, X + W - half / 2, fy + friendH - 17, half, t("Join"), () => this.go(nameEl.value, codeEl.value), true, 2, "blue"));
    if (modeH) {
      const modeLabel = () => (this.mode === "classic" ? "Game: Classic" : "Game: Okey 101");
      const modeBtn = keep(makeButton(this, GAME_W / 2, top + s2 + LEDGE + 20, W, modeLabel(), () => {
        this.mode = PLAYABLE_MODES[(PLAYABLE_MODES.indexOf(this.mode) + 1) % PLAYABLE_MODES.length] ?? DEFAULT_MODE;
        modeBtn.setLabel(modeLabel());
      }));
    }
    this.inputs = [nameEl, codeEl];
    // The keyboard's Go key: next field from the name, join from the code.
    const onKey = (el: HTMLInputElement, act: () => void) =>
      el.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        act();
      });
    onKey(nameEl, () => (nameEl.blur(), this.say(name ? "" : t("Tap Create room, or enter a code"))));
    onKey(codeEl, () => (codeEl.blur(), this.go(nameEl.value, codeEl.value)));
  }

  /** code: a room code to join, null to create a private room, "quick" to matchmake. */
  private go(nameRaw: string, code: string | null) {
    const name = clean(nameRaw, 10).trim();
    if (!name) return this.say(t("Pick a nickname first"), PAL.danger);
    const quick = code === "quick";
    if (code !== null && !quick && code.trim().length !== 4) return this.say(t("Codes have 4 letters"), PAL.danger);
    localStorage.setItem("okey.name", name);
    for (const el of this.inputs) el.remove();
    for (const o of this.entry) o.destroy();
    this.entry = [];
    this.say(quick ? t("Finding a table...") : t("Connecting..."));
    // The server gives a player one table at a time; a game against bots waits until we have one.
    if (hasPausedOnline()) endPausedGame();
    const ctl = new OnlineController(name);
    this.ctl = ctl;
    ctl.onError = (m) => {
      this.say(tMsg(m), PAL.danger);
      // Couldn't get in (wrong code, full, already started): back to the form.
      if (!ctl.room && JOIN_ERRORS.has(m)) this.time.delayedCall(1200, () => this.scene.restart({}));
    };
    ctl.onGone = () => {
      this.say(t("That room has closed"), PAL.danger);
      this.time.delayedCall(1500, () => this.scene.restart({}));
    };
    ctl.onRoom = (r) => this.showRoom(r);
    ctl.onUpdate = () => {
      // Game has started: hand the connection to the table.
      ctl.onUpdate = () => {};
      ctl.onRoom = () => {};
      endPausedGame();
      this.scene.start("game", { controller: ctl });
    };
    ctl.connect();
    if (quick) ctl.quick();
    else if (code === null) ctl.create(this.mode);
    else ctl.join(code.trim().toUpperCase());
  }

  private showRoom(r: RoomState) {
    for (const o of this.roomObjs) o.destroy();
    this.roomObjs = [];
    this.countdown?.remove();
    this.countdown = null;
    const add = <T extends Thing>(o: T) => (this.roomObjs.push(o), o);
    const cx = GAME_W / 2;
    // The room code, spelled out in tiles standing on a shelf; face-down tiles for a quick match.
    const [tw, th] = [46, 62];
    const top = 44;
    add(board(this, top, 9 + th + LEDGE + 28, [9 + th]));
    for (let i = 0; i < 4; i++) {
      const x = cx + (i - 1.5) * (tw + 8);
      if (r.quick) add(this.add.image(x, top + 9 + th, "tile-back").setOrigin(0.5, 1).setScale((th / 28) * tileScale()));
      else add(this.add.image(x, top + 9 + th, letterTileKey(this, r.code[i] ?? "", i, tw, th)).setOrigin(0.5, 1).setScale(1 / TEXT_RES).setY(top + 11 + th));
    }
    const caption = r.quick ? t("Waiting for players") : PLAYABLE_MODES.length > 1 ? `${r.mode === "classic" ? "Classic Okey" : "Okey 101"} · share the code` : `${t("Room code")} · ${t("Share the code")}`;
    add(makeLabel(this, cx, top + 9 + th + LEDGE + 13, caption, PAL.ivory, labelWidth(caption) > BOARD_W - 16 ? 1 : 2));

    // Seats: a tile with a name on it, or an empty slot a bot will take.
    const [sw, sh] = [129, 50];
    const sTop = top + 9 + th + LEDGE + 28 + 12;
    const shelf = (row: number) => 9 + sh + row * (LEDGE + 9 + sh);
    add(board(this, sTop, shelf(1) + LEDGE + 8, [shelf(0), shelf(1)]));
    r.seats.forEach((s, i) => {
      const x = cx + (i % 2 ? 1 : -1) * (sw / 2 + 3);
      const y = sTop + shelf(Math.floor(i / 2)) - sh / 2;
      if (!s) {
        add(recess(this, x, y, sw, sh - 4));
        return add(makeLabel(this, x, y, t("Empty seat: bot"), PAL.hint, 1));
      }
      const sub = [i === r.you ? t("You") : "", s.host ? t("host") : ""].filter(Boolean).join(" · ");
      add(this.add.image(x + 1, y + 1, tileFaceKey(this, sw, sh, { label: s.name, sub: sub || undefined, tone: i === r.you ? "red" : "black" })).setScale(1 / TEXT_RES));
    });

    const y = sTop + shelf(1) + LEDGE + 8;
    const host = r.seats[r.you]?.host;
    if (r.quick && r.startsIn != null) {
      // Count down locally from the server's figure; bots take the empty seats at zero.
      const at = Date.now() + r.startsIn;
      let label: Phaser.GameObjects.Image | null = null;
      const tick = () => {
        label?.destroy();
        const s = t("Bots fill empty seats in {0}s", Math.max(0, Math.ceil((at - Date.now()) / 1000)));
        label = add(makeLabel(this, cx, y + 18, s, PAL.gold, labelWidth(s) > GAME_W - 8 ? 1 : 2));
      };
      tick();
      this.countdown = this.time.addEvent({ delay: 250, loop: true, callback: tick });
    } else if (!host) add(makeLabel(this, cx, y + 18, t("Waiting for host"), PAL.gold));
    if (host) add(makeTile(this, 12, y + 34, GAME_W - 24, 50, { icon: "play", label: r.quick ? t("Start now") : t("Start game"), tone: "red", wide: true }, () => this.ctl?.start()));
    add(makeButton(this, cx, y + (host ? 108 : 56), 140, t("Leave room"), () => this.exit(), true, 2, "wood"));
    this.say("");
  }

  private say(s: string, color: string = PAL.ivory) {
    this.msg?.destroy();
    this.msg = s ? makeLabel(this, GAME_W / 2, 446, s, color) : null;
  }

  private exit() {
    this.ctl?.leave();
    this.ctl = null;
    this.scene.start("menu");
  }
}
