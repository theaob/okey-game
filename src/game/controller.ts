import { Action, Match } from "../core/match";
import { PLAYERS } from "../core/okey101";
import { TableView, viewFor } from "../core/view";
import type { ClientMsg, SeatSummary, ServerMsg } from "../net/protocol";

/** The game screen talks only to this, so it works the same offline and online. */
export interface Controller {
  readonly online: boolean;
  view: TableView | null;
  onUpdate: (v: TableView) => void;
  onError: (msg: string) => void;
  act(a: Action): void;
  nextRound(): void;
  leave(): void;
}

const BOT_DELAY = 650;

/** Single player: a local match with 3 bots. */
export class LocalController implements Controller {
  readonly online = false;
  view: TableView | null = null;
  onUpdate: (v: TableView) => void = () => {};
  onError: (msg: string) => void = () => {};
  private match = new Match(0);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private names = ["YOU", "BOT 1", "BOT 2", "BOT 3"];

  start() {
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
    this.emit();
    this.runBots();
  }

  leave() {
    if (this.timer) clearTimeout(this.timer);
  }

  private runBots() {
    if (this.timer || this.match.over || this.match.round.current === 0) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.match.playBot(this.match.round.current);
      this.emit();
      this.runBots();
    }, BOT_DELAY);
  }

  private emit() {
    const seats = { names: this.names, bots: [false, true, true, true], connected: Array(PLAYERS).fill(true) };
    this.view = viewFor(this.match.round, 0, seats, this.match.info());
    this.onUpdate(this.view);
  }
}

export function serverUrl(): string {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.hostname || "localhost"}:8787`;
}

function storedToken(): string {
  let t = localStorage.getItem("okey.token") ?? "";
  if (!/^[a-z0-9]{16,40}$/.test(t)) {
    t = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("okey.token", t);
  }
  return t;
}

export interface RoomState {
  code: string;
  seats: (SeatSummary | null)[];
  you: number;
  started: boolean;
}

/** Online: thin client over the room server, which owns all game state. */
export class OnlineController implements Controller {
  readonly online = true;
  view: TableView | null = null;
  room: RoomState | null = null;
  onUpdate: (v: TableView) => void = () => {};
  onError: (msg: string) => void = () => {};
  onRoom: (r: RoomState) => void = () => {};
  onClose: () => void = () => {};
  private ws: WebSocket | null = null;
  private queue: ClientMsg[] = [];
  private closedByUs = false;
  private lastCode = "";

  constructor(private name: string) {}

  connect() {
    this.closedByUs = false;
    const ws = new WebSocket(serverUrl());
    this.ws = ws;
    ws.onopen = () => {
      this.raw({ t: "hello", token: storedToken(), name: this.name });
      // Rejoin our room after a dropped connection.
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

  create() {
    this.send({ t: "create" });
  }
  join(code: string) {
    this.send({ t: "join", code });
  }
  start() {
    this.send({ t: "start" });
  }
  act(a: Action) {
    this.send({ t: "act", action: a });
  }
  nextRound() {
    this.send({ t: "next" });
  }
  leave() {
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
        this.lastCode = m.code;
        this.onRoom(m);
        break;
      case "state":
        this.view = m.view;
        this.onUpdate(m.view);
        break;
      case "error":
        this.onError(m.msg);
        break;
    }
  }
}
