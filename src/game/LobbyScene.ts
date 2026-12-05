import Phaser from "phaser";
import { OnlineController, RoomState } from "./controller";
import { PAL } from "./palette";
import { account } from "./account";
import { GAME_W, panelTexture, tableKey } from "./textures";
import { makeButton, makeLabel } from "./ui";

/** An HTML text input pinned over the canvas at game coordinates. */
function domInput(scene: Phaser.Scene, x: number, y: number, w: number, placeholder: string, value = "", max = 10) {
  const el = document.createElement("input");
  el.placeholder = placeholder;
  el.value = value;
  el.maxLength = max;
  el.autocomplete = "off";
  el.spellcheck = false;
  Object.assign(el.style, {
    position: "fixed", font: "bold 16px monospace", textTransform: "uppercase", textAlign: "center",
    background: PAL.ivory, color: PAL.ink, border: `3px solid ${PAL.ink}`, borderRadius: "0",
    boxShadow: `inset 0 -4px 0 ${PAL.ivoryShade}`, outline: "none", padding: "4px 0",
  });
  const place = () => {
    const r = scene.game.canvas.getBoundingClientRect();
    const k = r.width / GAME_W;
    Object.assign(el.style, { left: `${r.left + (x - w / 2) * k}px`, top: `${r.top + (y - 9) * k}px`, width: `${w * k}px`, height: `${18 * k}px` });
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

  constructor() {
    super("lobby");
  }

  create() {
    this.add.image(0, 0, tableKey(this, account.profile.equipped.table)).setOrigin(0);
    makeLabel(this, GAME_W / 2, 60, "PLAY ONLINE", PAL.gold, 3);
    makeButton(this, 22, 10, 36, "BACK", () => this.exit());
    this.msg = makeLabel(this, GAME_W / 2, 470, " ", PAL.ivory);
    this.roomObjs = [];
    this.showEntry();
  }

  private showEntry() {
    const name = localStorage.getItem("okey.name") ?? "";
    this.entry.push(makeLabel(this, GAME_W / 2, 110, "YOUR NICKNAME", PAL.ivoryShade));
    const nameEl = domInput(this, GAME_W / 2, 128, 140, "NICKNAME", name, 10);
    this.entry.push(makeButton(this, GAME_W / 2, 170, 150, "CREATE ROOM", () => this.go(nameEl.value, null)));
    this.entry.push(makeLabel(this, GAME_W / 2, 212, "OR JOIN WITH A CODE", PAL.ivoryShade));
    const codeEl = domInput(this, GAME_W / 2, 230, 80, "CODE", "", 4);
    this.entry.push(makeButton(this, GAME_W / 2, 270, 150, "JOIN ROOM", () => this.go(nameEl.value, codeEl.value)));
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
    if (code === null) ctl.create();
    else ctl.join(code.trim().toUpperCase());
  }

  private showRoom(r: RoomState) {
    for (const o of this.roomObjs) o.destroy();
    this.roomObjs = [];
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.roomObjs.push(o), o);
    add(makeLabel(this, GAME_W / 2, 104, "ROOM CODE", PAL.ivoryShade));
    add(makeLabel(this, GAME_W / 2, 126, r.code, PAL.white, 4));
    add(makeLabel(this, GAME_W / 2, 152, "SHARE IT WITH FRIENDS", PAL.ivoryShade));
    r.seats.forEach((s, i) => {
      const y = 190 + i * 30;
      add(this.add.image(GAME_W / 2, y, panelTexture(this, 180, 24, i === r.you ? "#6a4a2a" : "#4a3a5a")));
      const label = s ? `${s.name}${s.host ? " (HOST)" : ""}${i === r.you ? " - YOU" : ""}` : "EMPTY - BOT WILL PLAY";
      add(makeLabel(this, GAME_W / 2, y, label, s ? PAL.ivory : PAL.ivoryShade));
    });
    const host = r.seats[r.you]?.host;
    if (host) add(makeButton(this, GAME_W / 2, 330, 150, "START GAME", () => this.ctl?.start()));
    else add(makeLabel(this, GAME_W / 2, 330, "WAITING FOR THE HOST", PAL.gold));
    add(makeButton(this, GAME_W / 2, 366, 150, "LEAVE ROOM", () => this.exit(), true));
    this.say(" ");
  }

  private say(s: string, color: string = PAL.ivory) {
    this.msg.destroy();
    this.msg = makeLabel(this, GAME_W / 2, 470, s, color);
  }

  private exit() {
    this.ctl?.leave();
    this.ctl = null;
    this.scene.start("menu");
  }
}
