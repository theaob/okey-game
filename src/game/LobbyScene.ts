import Phaser from "phaser";
import { DEFAULT_MODE, type GameMode, PLAYABLE_MODES } from "../core/match";
import { OnlineController, RoomState } from "./controller";
import { PAL } from "./palette";
import { account } from "./account";
import { GAME_W, panelTexture, tableKey } from "./textures";
import { type HtmlText, UI_FONT, htmlButton, htmlText } from "./html";
import { fontWeight } from "./fonts";
import { centerOnTallScreens, menuOffset, topY, fitCamera } from "./ui";

/** Nicknames and codes use only what the server and the pixel table font accept. */
const clean = (s: string, max: number) => s.toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/^ +/, "").slice(0, max);

/** An HTML text input pinned over the canvas at game coordinates, in the readable UI font. */
function domInput(scene: Phaser.Scene, x: number, y: number, w: number, placeholder: string, value = "", max = 10) {
  const h = 32;
  const el = document.createElement("input");
  el.type = "text";
  el.placeholder = placeholder;
  el.value = value;
  el.maxLength = max;
  el.autocomplete = "off";
  el.spellcheck = false;
  // Typed text is upper case anyway: ask for capitals and keep the keyboard free of suggestions.
  el.setAttribute("autocapitalize", "characters");
  el.setAttribute("autocorrect", "off");
  el.setAttribute("enterkeyhint", "go");
  Object.assign(el.style, {
    position: "fixed", fontFamily: UI_FONT, fontWeight: String(fontWeight(800)), letterSpacing: "0.12em", textAlign: "center",
    background: PAL.ivory, color: PAL.ink, border: `3px solid ${PAL.ink}`, borderRadius: "6px",
    boxShadow: `inset 0 -4px 0 ${PAL.ivoryShade}`, outline: "none", padding: "0", margin: "0",
    boxSizing: "border-box", zIndex: "6", caretColor: PAL.btnShade,
  });
  // Show exactly what will be used while typing, instead of silently dropping letters later.
  el.addEventListener("input", () => {
    const v = clean(el.value, max);
    if (v !== el.value) el.value = v;
  });
  el.addEventListener("focus", () => (el.style.borderColor = PAL.btn));
  el.addEventListener("blur", () => (el.style.borderColor = PAL.ink));
  const place = () => {
    const r = scene.game.canvas.getBoundingClientRect();
    const k = r.width / GAME_W;
    Object.assign(el.style, {
      left: `${r.left + (x - w / 2) * k}px`, top: `${r.top + (y - h / 2 + menuOffset()) * k}px`,
      width: `${w * k}px`, height: `${h * k}px`, fontSize: `${Math.round(15 * k)}px`,
    });
  };
  place();
  document.body.appendChild(el);
  scene.scale.on("resize", place);
  window.addEventListener("resize", place);
  scene.events.once("shutdown", () => {
    el.remove();
    scene.scale.off("resize", place);
    window.removeEventListener("resize", place);
  });
  return el;
}

/** Server answers that mean we didn't get a seat. */
const JOIN_ERRORS = new Set(["room not found", "room is full", "game already started"]);

type Thing = { destroy(): void };

export class LobbyScene extends Phaser.Scene {
  private ctl: OnlineController | null = null;
  private roomObjs: Thing[] = [];
  private msg!: HtmlText;
  private entry: Thing[] = [];
  private inputs: HTMLInputElement[] = [];
  private mode: GameMode = DEFAULT_MODE;
  private countdown: Phaser.Time.TimerEvent | null = null;

  constructor() {
    super("lobby");
  }

  create() {
    fitCamera(this);
    this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    htmlText(this, GAME_W / 2, 60, "Play online", { size: 24, color: PAL.gold, weight: 900 });
    htmlButton(this, 32, topY(18), 58, "Back", () => this.exit());
    this.msg = htmlText(this, GAME_W / 2, 470, "", { size: 11 });
    this.roomObjs = [];
    this.countdown = null;
    this.showEntry();
  }

  private showEntry() {
    const name = clean(localStorage.getItem("okey.name") ?? "", 10);
    this.entry.push(htmlText(this, GAME_W / 2, 98, "Your nickname", { size: 11, color: PAL.hint }));
    const nameEl = domInput(this, GAME_W / 2, 124, 200, "NICKNAME", name, 10);
    // Mode picker only when there is more than one mode to pick.
    const dy = PLAYABLE_MODES.length > 1 ? 0 : -40;
    if (PLAYABLE_MODES.length > 1) {
      const modeLabel = () => (this.mode === "classic" ? "Game: Classic" : "Game: Okey 101");
      const modeBtn = htmlButton(this, GAME_W / 2, 172, 200, modeLabel(), () => {
        this.mode = PLAYABLE_MODES[(PLAYABLE_MODES.indexOf(this.mode) + 1) % PLAYABLE_MODES.length] ?? DEFAULT_MODE;
        modeBtn.setLabel(modeLabel());
      });
      this.entry.push(modeBtn);
    }
    this.entry.push(htmlButton(this, GAME_W / 2, 212 + dy, 200, "Quick match", () => this.go(nameEl.value, "quick"), true, "red"));
    this.entry.push(htmlText(this, GAME_W / 2, 256 + dy, "Or play with friends", { size: 11, color: PAL.hint }));
    this.entry.push(htmlButton(this, GAME_W / 2, 282 + dy, 200, "Create room", () => this.go(nameEl.value, null), true, "blue"));
    const codeEl = domInput(this, GAME_W / 2 - 52, 326 + dy, 96, "CODE", "", 4);
    this.entry.push(htmlButton(this, GAME_W / 2 + 50, 326 + dy, 100, "Join", () => this.go(nameEl.value, codeEl.value), true, "blue"));
    this.inputs = [nameEl, codeEl];
    // The keyboard's Go key: next field from the name, join from the code.
    const onKey = (el: HTMLInputElement, act: () => void) =>
      el.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        act();
      });
    onKey(nameEl, () => (nameEl.blur(), this.say(name ? "" : "Tap Create room, or enter a code")));
    onKey(codeEl, () => (codeEl.blur(), this.go(nameEl.value, codeEl.value)));
  }

  /** code: a room code to join, null to create a private room, "quick" to matchmake. */
  private go(nameRaw: string, code: string | null) {
    const name = clean(nameRaw, 10).trim();
    if (!name) return this.say("Pick a nickname first", PAL.danger);
    const quick = code === "quick";
    if (code !== null && !quick && code.trim().length !== 4) return this.say("Codes have 4 letters", PAL.danger);
    localStorage.setItem("okey.name", name);
    for (const el of this.inputs) el.remove();
    for (const o of this.entry) o.destroy();
    this.entry = [];
    this.say(quick ? "Finding a table..." : "Connecting...");
    const ctl = new OnlineController(name);
    this.ctl = ctl;
    ctl.onError = (m) => {
      this.say(m.charAt(0).toUpperCase() + m.slice(1), PAL.danger);
      // Couldn't get in (wrong code, full, already started): back to the form.
      if (!ctl.room && JOIN_ERRORS.has(m)) this.time.delayedCall(1200, () => this.scene.restart());
    };
    ctl.onGone = () => {
      this.say("That room has closed", PAL.danger);
      this.time.delayedCall(1500, () => this.scene.restart());
    };
    ctl.onRoom = (r) => this.showRoom(r);
    ctl.onUpdate = () => {
      // Game has started: hand the connection to the table.
      ctl.onUpdate = () => {};
      ctl.onRoom = () => {};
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
    if (r.quick) {
      add(htmlText(this, GAME_W / 2, 104, "Quick match", { size: 20, color: PAL.white, weight: 900 }));
      add(htmlText(this, GAME_W / 2, 140, "Waiting for players", { size: 11, color: PAL.hint }));
    } else {
      add(htmlText(this, GAME_W / 2, 98, "Room code", { size: 11, color: PAL.hint }));
      add(htmlText(this, GAME_W / 2, 126, r.code, { size: 30, color: PAL.white, weight: 900, spacing: 0.18 }));
      add(htmlText(this, GAME_W / 2, 154, PLAYABLE_MODES.length > 1 ? `${r.mode === "classic" ? "Classic Okey" : "Okey 101"} · share the code` : "Share the code", {
        size: 10, color: PAL.hint,
      }));
    }
    r.seats.forEach((s, i) => {
      const y = 192 + i * 34;
      add(this.add.image(GAME_W / 2, y, panelTexture(this, 250, 30, i === r.you ? "#6a4a2a" : "#4a3a5a")));
      const label = s ? `${s.name}${s.host ? "  ·  host" : ""}` : "Empty seat: bot";
      add(htmlText(this, GAME_W / 2, y - 1, label, { size: 12, color: i === r.you ? PAL.gold : s ? PAL.white : PAL.hint }));
    });
    const host = r.seats[r.you]?.host;
    if (r.quick && r.startsIn != null) {
      // Count down locally from the server's figure; bots take the empty seats at zero.
      const at = Date.now() + r.startsIn;
      const label = add(htmlText(this, GAME_W / 2, host ? 330 : 350, "", { size: 12, color: PAL.gold }));
      const tick = () => label.setText(`Bots fill empty seats in ${Math.max(0, Math.ceil((at - Date.now()) / 1000))}s`);
      tick();
      this.countdown = this.time.addEvent({ delay: 250, loop: true, callback: tick });
      if (host) add(htmlButton(this, GAME_W / 2, 360, 200, "Start now", () => this.ctl?.start(), true, "red"));
    } else if (host) add(htmlButton(this, GAME_W / 2, 350, 200, "Start game", () => this.ctl?.start(), true, "red"));
    else add(htmlText(this, GAME_W / 2, 350, "Waiting for host", { size: 12, color: PAL.gold }));
    add(htmlButton(this, GAME_W / 2, r.quick && host ? 406 : 392, 200, "Leave room", () => this.exit()));
    this.say("");
  }

  private say(s: string, color: string = PAL.ivory) {
    this.msg.setText(s).setColor(color);
  }

  private exit() {
    this.ctl?.leave();
    this.ctl = null;
    this.scene.start("menu");
  }
}
