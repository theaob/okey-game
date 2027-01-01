import { rackSkinOf } from "../core/economy";
import { Action, DEFAULT_MODE, GameMode, Match } from "../core/match";
import { PLAYERS } from "../core/okey101";
import { TableView, viewFor } from "../core/view";
import { DEAL_MS, type ClientMsg, type SeatSummary, type ServerMsg } from "../net/protocol";
import { account } from "./account";
import { t } from "./i18n";
import { serverUrl, storedToken } from "./net";
import type { Resume } from "./session";

/** The game screen talks only to this, so it works the same offline and online. */
export interface Controller {
  readonly online: boolean;
  /** Online, but without a connection to the table right now. */
  readonly offline: boolean;
  view: TableView | null;
  onUpdate: (v: TableView) => void;
  onError: (msg: string) => void;
  /** The game can't be carried on: the server closed it while we were away. */
  onGone: () => void;
  act(a: Action): void;
  nextRound(): void;
  /** Stop playing while the player is on the menu; resume() carries on. */
  pause(): void;
  resume(): void;
  leave(): void;
  /** Where the player's own tiles stand, whenever that changes. */
  remember(r: Resume): void;
}

const BOT_DELAY = 650;
/** The single player game in progress, so it outlives the app being closed. */
const SAVE_KEY = "okey.solo";

/** Single player: a local match with 3 bots. */
export class LocalController implements Controller {
  readonly online = false;
  readonly offline = false;
  view: TableView | null = null;
  onUpdate: (v: TableView) => void = () => {};
  onError: (msg: string) => void = () => {};
  onGone: () => void = () => {};
  private match: Match;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private names = [t("You"), "Arda", "İpek", "Cem"];
  /** Bots wait for the dealing animation to finish. */
  private dealUntil = 0;
  private paused = false;

  private seatOrder: Resume | null = null;
  private saving: ReturnType<typeof setTimeout> | null = null;

  constructor(mode: GameMode = DEFAULT_MODE, match?: Match) {
    this.match = match ?? new Match(0, undefined, mode);
  }

  /** The game that was going when the app was last closed, paused and ready to carry on. */
  static saved(): { controller: LocalController; resume: Resume } | null {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as { match: unknown; resume?: Resume } | null;
      const match = s && Match.restore(s.match);
      if (!match) return null;
      const controller = new LocalController(match.mode, match);
      controller.paused = true;
      controller.emit();
      const resume = s.resume ?? { slots: [], lastRound: 0, reported: 0 };
      controller.seatOrder = resume;
      return { controller, resume };
    } catch {
      return null;
    }
  }

  remember(r: Resume) {
    this.seatOrder = r;
    this.saveSoon();
  }

  /** Writes the game down shortly, so a burst of changes is written once. */
  private saveSoon() {
    this.saving ??= setTimeout(() => this.saveNow(), 150);
  }

  private saveNow() {
    if (this.saving) clearTimeout(this.saving);
    this.saving = null;
    if (this.match.mode !== "classic") return;
    try {
      // A finished game has nothing left to go back to.
      if (this.match.gameOver) localStorage.removeItem(SAVE_KEY);
      else localStorage.setItem(SAVE_KEY, JSON.stringify({ match: this.match.save(), resume: this.seatOrder ?? undefined }));
    } catch {
      /* storage full or off: the game just isn't kept */
    }
  }

  start() {
    this.dealUntil = Date.now() + DEAL_MS;
    this.emit();
    this.runBots();
  }

  act(a: Action) {
    const res = this.match.apply(0, a);
    if (!res.ok) this.onError(res.error);
    this.emit();
    this.runBots();
  }

  nextRound() {
    if (!this.match.over) return;
    this.match.startRound();
    this.dealUntil = Date.now() + DEAL_MS;
    this.emit();
    this.runBots();
  }

  pause() {
    this.paused = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.saveNow();
  }

  resume() {
    this.paused = false;
    this.runBots();
  }

  leave() {
    this.pause();
  }

  private runBots() {
    if (this.timer || this.paused || this.match.over || this.match.round.current === 0) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.match.playBot(this.match.round.current);
      this.emit();
      this.runBots();
    }, BOT_DELAY + Math.max(0, this.dealUntil - Date.now()));
  }

  private emit() {
    const seats = {
      names: this.names,
      bots: [false, true, true, true],
      connected: Array(PLAYERS).fill(true),
      rackSkins: this.names.map((_, i) => (i === 0 ? rackSkinOf(account.profile) : "rack.classic")),
    };
    this.view = viewFor(this.match.round, 0, seats, this.match.info());
    this.onUpdate(this.view);
    this.saveSoon();
  }
}

export interface RoomState {
  code: string;
  seats: (SeatSummary | null)[];
  you: number;
  started: boolean;
  mode: GameMode;
  /** Public quick match table. */
  quick?: boolean;
  /** Milliseconds until a quick match table starts with bots (null once started). */
  startsIn?: number | null;
}

/** Online: thin client over the room server, which owns all game state. */
export class OnlineController implements Controller {
  readonly online = true;
  get offline() {
    return !this.closedByUs && (this.ws?.readyState !== WebSocket.OPEN || this.rejoining);
  }
  remember() {}
  view: TableView | null = null;
  room: RoomState | null = null;
  onUpdate: (v: TableView) => void = () => {};
  onError: (msg: string) => void = () => {};
  onGone: () => void = () => {};
  onRoom: (r: RoomState) => void = () => {};
  onClose: () => void = () => {};
  onGift: (from: number, to: number, gift: string) => void = () => {};
  /** Someone smoked their hookah; view.hookahs already has what is left. */
  onPuff: (from: number) => void = () => {};
  onReported: (seat: number) => void = () => {};
  private ws: WebSocket | null = null;
  private queue: ClientMsg[] = [];
  private closedByUs = false;
  private lastCode = "";
  /** Reconnected and asked for our seat back; no answer yet. */
  private rejoining = false;

  constructor(private name: string) {}

  connect() {
    this.closedByUs = false;
    const ws = new WebSocket(serverUrl());
    this.ws = ws;
    ws.onopen = () => {
      this.raw({ t: "hello", token: storedToken(), name: this.name });
      // Rejoin our room after a dropped connection.
      this.rejoining = !!this.lastCode;
      if (this.lastCode) this.raw({ t: "join", code: this.lastCode });
      for (const m of this.queue.splice(0)) this.raw(m);
    };
    ws.onmessage = (e) => this.receive(JSON.parse(String(e.data)) as ServerMsg);
    ws.onclose = () => {
      if (this.closedByUs) return;
      this.onError("connection lost, retrying");
      setTimeout(() => !this.closedByUs && this.connect(), 1500);
    };
    ws.onerror = () => this.onError("cannot reach server");
  }

  create(mode: GameMode = DEFAULT_MODE) {
    this.send({ t: "create", mode });
  }
  join(code: string) {
    this.send({ t: "join", code });
  }
  quick() {
    this.send({ t: "quick" });
  }
  start() {
    this.send({ t: "start" });
  }
  act(a: Action) {
    // Moves aren't saved up while offline: the table will have moved on by the time we're back.
    if (this.ws?.readyState !== WebSocket.OPEN || this.rejoining) return this.onError("reconnecting, try again");
    this.raw({ t: "act", action: a });
  }
  nextRound() {
    this.send({ t: "next" });
  }
  gift(to: number, gift: string) {
    this.send({ t: "gift", to, gift });
  }
  puff() {
    // Not worth saving up while offline.
    if (this.ws?.readyState === WebSocket.OPEN) this.raw({ t: "puff" });
  }
  report(seat: number) {
    this.send({ t: "report", seat });
  }
  /** The server keeps our seat (and plays out our turns) while we're on the menu. */
  pause() {
    this.onGift = () => {};
    this.onPuff = () => {};
    this.onReported = () => {};
  }
  resume() {}
  leave() {
    account.leftGame = this.lastCode;
    if (account.seat === this.lastCode) account.seat = null;
    this.lastCode = "";
    this.send({ t: "leave" });
    this.closedByUs = true;
    setTimeout(() => this.ws?.close(), 100);
    this.onClose();
  }

  private send(m: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.raw(m);
    else this.queue.push(m);
  }
  private raw(m: ClientMsg) {
    this.ws!.send(JSON.stringify(m));
  }

  private receive(m: ServerMsg) {
    switch (m.t) {
      case "room":
        this.room = m;
        this.rejoining = false;
        this.lastCode = m.code;
        account.leftGame = null;
        this.onRoom(m);
        break;
      case "state":
        // The phone's clock may be off; count the turn down by our own.
        if (m.view.turnDeadline && m.now) m.view.turnDeadline += Date.now() - m.now;
        this.view = m.view;
        this.onUpdate(m.view);
        break;
      case "error":
        if (this.rejoining) {
          // Our seat is gone (the room closed, or the server restarted): stop retrying.
          this.rejoining = false;
          this.lastCode = "";
          this.closedByUs = true;
          this.ws?.close();
          return this.onGone();
        }
        this.onError(m.msg);
        break;
      case "gift":
        this.onGift(m.from, m.to, m.gift);
        break;
      case "puff":
        if (this.view?.hookahs) this.view.hookahs[m.from] = m.left;
        this.onPuff(m.from);
        break;
      case "reported":
        this.onReported(m.seat);
        break;
      case "profile":
        account.applyProfile(m.profile);
        break;
    }
  }
}
