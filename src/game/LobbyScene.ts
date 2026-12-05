import Phaser from "phaser";
import type { GameMode } from "../core/match";
import { OnlineController, RoomState } from "./controller";
import { PAL } from "./palette";
import { account } from "./account";
import { GAME_W, panelTexture, tableKey } from "./textures";
import { centerOnTallScreens, makeButton, makeLabel, menuOffset, topY } from "./ui";

/** An HTML text input pinned over the canvas at game coordinates. */
function domInput(scene: Phaser.Scene, x: number, y: number, w: number, placeholder: string, value = "", max = 10) {
  const el = document.createElement("input");
  el.placeholder = placeholder;
  el.value = value;
  el.maxLength = max;
  el.autocomplete = "off";
  el.spellcheck = false;
  Object.assign(el.style, {
    position: "fixed", font: "bold 16px monospace", letterSpacing: "0.15em", textTransform: "uppercase", textAlign: "center",
    background: PAL.ivory, color: PAL.ink, border: `3px solid ${PAL.ink}`, borderRadius: "0",
    boxShadow: `inset 0 -4px 0 ${PAL.ivoryShade}`, outline: "none", padding: "4px 0",
  });
  const place = () => {
    const r = scene.game.canvas.getBoundingClientRect();
    const k = r.width / GAME_W;
    Object.assign(el.style, {
      left: `${r.left + (x - w / 2) * k}px`, top: `${r.top + (y - 13 + menuOffset()) * k}px`,
      width: `${w * k}px`, height: `${26 * k}px`, fontSize: `${Math.round(12 * k)}px`, boxSizing: "border-box",
    });
  };
  place();
  document.body.appendChild(el);
  scene.scale.on("resize", place);
  scene.events.once("shutdown", () => {
    el.remove();
    scene.scale.off("resize", place);
  });
  return el;
}

export class LobbyScene extends Phaser.Scene {
  private ctl: OnlineController | null = null;
  private roomObjs: Phaser.GameObjects.GameObject[] = [];
  private msg!: Phaser.GameObjects.Image;
  private entry: Phaser.GameObjects.GameObject[] = [];
  private inputs: HTMLInputElement[] = [];
  private mode: GameMode = "101";

  constructor() {
    super("lobby");
  }

  create() {
    this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    makeLabel(this, GAME_W / 2, 60, "PLAY ONLINE", PAL.gold, 3);
    makeButton(this, 32, topY(18), 58, "BACK", () => this.exit());
    this.msg = makeLabel(this, GAME_W / 2, 470, " ", PAL.white);
    this.roomObjs = [];
    this.showEntry();
  }

  private showEntry() {
    const name = localStorage.getItem("okey.name") ?? "";
    this.entry.push(makeLabel(this, GAME_W / 2, 106, "YOUR NICKNAME", PAL.hint));
    const nameEl = domInput(this, GAME_W / 2, 130, 180, "NICKNAME", name, 10);
    const modeLabel = () => (this.mode === "classic" ? "GAME: CLASSIC" : "GAME: OKEY 101");
    const modeBtn = makeButton(this, GAME_W / 2, 172, 200, modeLabel(), () => {
      this.mode = this.mode === "classic" ? "101" : "classic";
      modeBtn.setLabel(modeLabel());
    });
    this.entry.push(modeBtn);
    this.entry.push(makeButton(this, GAME_W / 2, 210, 200, "CREATE ROOM", () => this.go(nameEl.value, null)));
    this.entry.push(makeLabel(this, GAME_W / 2, 256, "OR JOIN WITH A CODE", PAL.hint));
    const codeEl = domInput(this, GAME_W / 2, 282, 110, "CODE", "", 4);
    this.entry.push(makeButton(this, GAME_W / 2, 326, 200, "JOIN ROOM", () => this.go(nameEl.value, codeEl.value)));
    this.inputs = [nameEl, codeEl];
  }

  private go(nameRaw: string, code: string | null) {
    const name = nameRaw.toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim().slice(0, 10);
    if (!name) return this.say("PICK A NICKNAME FIRST", PAL.danger);
    if (code !== null && code.trim().length !== 4) return this.say("CODES HAVE 4 LETTERS", PAL.danger);
    localStorage.setItem("okey.name", name);
    for (const el of this.inputs) el.remove();
    for (const o of this.entry) o.destroy();
    this.entry = [];
    this.say("CONNECTING...");
    const ctl = new OnlineController(name);
    this.ctl = ctl;
    ctl.onError = (m) => {
      this.say(m.toUpperCase(), PAL.danger);
      if (!ctl.room && m === "room not found") this.time.delayedCall(1200, () => this.scene.restart());
    };
    ctl.onRoom = (r) => this.showRoom(r);
    ctl.onUpdate = () => {
      // Game has started: hand the connection to the table.
      ctl.onUpdate = () => {};
      ctl.onRoom = () => {};
      this.scene.start("game", { controller: ctl });
    };
    ctl.connect();
    if (code === null) ctl.create(this.mode);
    else ctl.join(code.trim().toUpperCase());
  }

  private showRoom(r: RoomState) {
    for (const o of this.roomObjs) o.destroy();
    this.roomObjs = [];
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.roomObjs.push(o), o);
    add(makeLabel(this, GAME_W / 2, 100, "ROOM CODE", PAL.hint));
    add(makeLabel(this, GAME_W / 2, 126, r.code, PAL.white, 5));
    add(makeLabel(this, GAME_W / 2, 154, `${r.mode === "classic" ? "CLASSIC OKEY" : "OKEY 101"} - SHARE THE CODE`, PAL.hint));
    r.seats.forEach((s, i) => {
      const y = 192 + i * 34;
      add(this.add.image(GAME_W / 2, y, panelTexture(this, 250, 30, i === r.you ? "#6a4a2a" : "#4a3a5a")));
      const label = s ? `${s.name}${s.host ? " - HOST" : ""}` : "EMPTY: BOT";
      add(makeLabel(this, GAME_W / 2, y, label, i === r.you ? PAL.gold : s ? PAL.white : PAL.hint));
    });
    const host = r.seats[r.you]?.host;
    if (host) add(makeButton(this, GAME_W / 2, 350, 200, "START GAME", () => this.ctl?.start()));
    else add(makeLabel(this, GAME_W / 2, 350, "WAITING FOR HOST", PAL.gold));
    add(makeButton(this, GAME_W / 2, 392, 200, "LEAVE ROOM", () => this.exit(), true));
    this.say(" ");
  }

  private say(s: string, color: string = PAL.ivory) {
    this.msg.destroy();
    this.msg = makeLabel(this, GAME_W / 2, 470, s, color, s.length > 34 ? 1 : 2);
  }

  private exit() {
    this.ctl?.leave();
    this.ctl = null;
    this.scene.start("menu");
  }
}
