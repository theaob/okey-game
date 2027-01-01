import { GIFTS, HOOKAH_PUFFS, awardRound, buyItem, claimDaily, equipItem, spendOnGift, REWARDS, COIN_PACKS, isFresh, levelFor, rackSkinOf } from "../src/core/economy";
import { DEFAULT_MODE, GameMode, Match, PLAYABLE_MODES } from "../src/core/match";
import { PLAYERS } from "../src/core/okey101";
import { viewFor } from "../src/core/view";
import {
  BOT_DELAY_MS, ClientMsg, DEAL_GRACE_MS, DEAL_MS, DROPPED_DELAY_MS, EMPTY_ROOM_MS, IDLE_TURN_MS, NEXT_ROUND_MS, PUFF_MS, QUICK_MIN_WAIT_MS, QUICK_WAIT_MS, ROOM_CODE_LEN, SeatSummary, ServerMsg, TURN_MS,
} from "../src/net/protocol";
import { PurchaseVerifier, noVerifier } from "./billing";
import { ModerationStore } from "./moderation";
import { type PlayGamesCheck, noPlayGames } from "./playGames";
import { CODE_CHARS, ProfileStore } from "./profiles";

/** Anything that can receive messages (a WebSocket in production, a stub in tests). */
export interface Conn {
  send(msg: ServerMsg): void;
}

interface Seat {
  token: string;
  name: string;
  conn: Conn | null;
  bot: boolean;
  /** Tapped Leave, rather than losing the connection. */
  left?: boolean;
  /** Let their last turn time out: turns are short until they play again. */
  idle?: boolean;
  /** Puffs left on a hookah someone gave them. */
  puffs?: number;
  puffAt?: number;
}

/** What a player whose nickname was banned is called. */
export const BANNED_NAME = "PLAYER";
const BOT_NAMES = ["BOT ARDA", "BOT CEM", "BOT EFE", "BOT IPEK"];

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(h: unknown): void;
  now(): number;
}

export const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

export class Room {
  seats: (Seat | null)[] = Array(PLAYERS).fill(null);
  host = "";
  match: Match | null = null;
  private timer: unknown = null;
  private deadline: number | null = null;
  /** Clients watch the deal until then, so turns and bots wait for it. */
  private dealUntil = 0;
  /** Quick match tables start by themselves at this time. */
  private startAt: number | null = null;
  private startTimer: unknown = null;
  /** Closes the room if nobody comes back after everyone dropped. */
  private emptyTimer: unknown = null;

  constructor(
    readonly code: string,
    private timers: Timers,
    private onEmpty: (r: Room) => void,
    private store: ProfileStore,
    readonly mode: GameMode = DEFAULT_MODE,
    /** Public quick match table: anyone matchmaking can be seated here until it starts. */
    readonly quick = false,
  ) {}

  /** Seats a quick match can still hand out. */
  openSeats(): number {
    return this.match ? 0 : this.seats.filter((s) => s === null).length;
  }

  seatOf(token: string): number {
    return this.seats.findIndex((s) => s?.token === token);
  }

  join(token: string, name: string, conn: Conn): string | null {
    let i = this.seatOf(token);
    if (i < 0) {
      if (this.match) return "game already started";
      i = this.seats.findIndex((s) => s === null);
      if (i < 0) return "room is full";
      this.seats[i] = { token, name, conn, bot: false };
      if (!this.host) this.host = token;
      if (this.quick) this.armQuickStart();
    } else {
      // Reconnect: take the seat back from the bot.
      const s = this.seats[i]!;
      s.conn = conn;
      s.bot = false;
      s.left = false;
      s.idle = false;
      s.name = name;
    }
    this.timers.clear(this.emptyTimer);
    this.reschedule(i);
    this.broadcast();
    return null;
  }

  /** conn went away: left = the player chose to leave, otherwise the connection dropped. */
  disconnect(token: string, conn: Conn | null, left = false): void {
    const i = this.seatOf(token);
    // After a reconnect the old socket can close late; the seat belongs to the new one.
    if (i < 0 || this.seats[i]!.conn !== conn) return;
    if (!this.match) {
      this.seats[i] = null;
      if (this.host === token) this.host = this.seats.find((s) => s && !s.bot)?.token ?? "";
    } else {
      this.seats[i]!.conn = null;
      this.seats[i]!.left = left;
    }
    this.ready.delete(i);
    this.timers.clear(this.emptyTimer);
    if (!this.seats.some((s) => s && !s.bot && s.conn)) {
      this.timers.clear(this.timer);
      this.timer = null;
      this.timers.clear(this.startTimer);
      // Mid-game, hold the table for players who only lost their connection.
      if (this.match && this.seats.some((s) => s && !s.bot && !s.left))
        this.emptyTimer = this.timers.set(() => this.onEmpty(this), EMPTY_ROOM_MS);
      else this.onEmpty(this);
      return;
    }
    // The others may only have been waiting for them.
    if (this.startIfReady()) return;
    this.reschedule(i);
    this.broadcast();
  }

  /** Seat i came or went: only its own turn (or a paused game) needs a new timer. */
  private reschedule(i: number): void {
    const m = this.match;
    if (this.timer === null || (m && !m.over && m.round.current === i)) this.schedule();
  }

  /** Quick match: start when the table is full, or once the wait is over with bots in the empty seats. */
  private armQuickStart(): void {
    if (this.openSeats() === 0) {
      this.begin();
      return;
    }
    const now = this.timers.now();
    this.startAt = Math.max(this.startAt ?? now + QUICK_WAIT_MS, now + QUICK_MIN_WAIT_MS);
    this.timers.clear(this.startTimer);
    this.startTimer = this.timers.set(() => this.begin(), this.startAt - now);
  }

  /** Gives up a seat for good, whatever connection holds it. */
  abandon(token: string): void {
    const i = this.seatOf(token);
    if (i >= 0) this.disconnect(token, this.seats[i]!.conn, true);
  }

  /** Whether this player has a seat in a running game that they didn't leave on purpose. */
  waitsFor(token: string): boolean {
    const s = this.seats[this.seatOf(token)];
    return !!this.match && !!s && !s.left;
  }

  start(token: string): string | null {
    if (token !== this.host) return "only the host can start";
    if (this.match) return "already started";
    this.begin();
    return null;
  }

  private begin(): void {
    if (this.match) return;
    this.timers.clear(this.startTimer);
    this.startAt = null;
    let b = 0;
    for (let i = 0; i < PLAYERS; i++)
      if (!this.seats[i]) this.seats[i] = { token: `bot-${i}`, name: BOT_NAMES[b++]!, conn: null, bot: true };
    this.match = new Match(Math.floor(Math.random() * PLAYERS), undefined, this.mode);
    this.dealUntil = this.timers.now() + DEAL_MS;
    this.schedule();
    this.broadcast();
  }

  handle(token: string, msg: ClientMsg): string | null {
    const seat = this.seatOf(token);
    if (seat < 0) return "not in this room";
    switch (msg.t) {
      case "start":
        return this.start(token);
      case "act": {
        if (!this.match) return "game not started";
        if (this.timers.now() < this.dealUntil - DEAL_GRACE_MS) return "still dealing";
        this.seats[seat]!.idle = false;
        let res;
        try {
          res = this.match.apply(seat, msg.action);
        } catch {
          return "bad action";
        }
        if (!res.ok) return res.error;
        // Set the next turn's clock first, so the countdown everyone gets is the new one.
        this.schedule();
        this.broadcast();
        return null;
      }
      case "next":
        if (!this.match?.over) return "round not over";
        this.ready.add(seat);
        if (!this.startIfReady()) this.broadcast();
        return null;
      case "puff":
        this.puff(seat);
        return null;
      default:
        return null;
    }
  }

  /** Seats that asked for the next round. */
  private ready = new Set<number>();

  /** Starts the next round once everyone still at the table has asked for it. */
  private startIfReady(): boolean {
    if (!this.match?.over) return false;
    const waiting = this.seats.some((s, i) => s && !s.bot && s.conn && !this.ready.has(i));
    if (waiting || this.ready.size === 0) return false;
    this.nextRound();
    return true;
  }

  private awarded = 0;

  /** Give XP and coins to the humans at the table, once per round. */
  private awardRound(): void {
    const m = this.match!;
    if (this.awarded === m.roundNo) return;
    this.awarded = m.roundNo;
    this.seats.forEach((s, i) => {
      // Someone who chose to leave doesn't earn from the bot playing on in their seat.
      if (!s || s.bot || s.left) return;
      const p = this.store.get(s.token);
      awardRound(p, "online", m.round.winner === i);
      this.store.touch();
      s.conn?.send({ t: "profile", profile: p });
    });
  }

  gift(token: string, to: number, giftId: string): string | null {
    const from = this.seatOf(token);
    if (from < 0) return "not in this room";
    if (!Number.isInteger(to) || to < 0 || to >= PLAYERS || to === from || !this.seats[to]) return "no one to gift";
    const p = this.store.get(token);
    const res = spendOnGift(p, giftId);
    if (!res.ok) return res.error;
    this.store.touch();
    this.seats[from]!.conn?.send({ t: "profile", profile: p });
    for (const s of this.seats) s?.conn?.send({ t: "gift", from, to, gift: giftId });
    if (giftId === "hookah") {
      const s = this.seats[to]!;
      s.puffs = (s.puffs ?? 0) + HOOKAH_PUFFS;
      this.broadcast();
    }
    return null;
  }

  /** Smokes a gifted hookah, shown to the whole table. Taps that come too soon are ignored. */
  private puff(seat: number): void {
    const s = this.seats[seat]!;
    const now = this.timers.now();
    if (!this.match || !s.puffs || (s.puffAt !== undefined && now - s.puffAt < PUFF_MS)) return;
    s.puffAt = now;
    s.puffs--;
    for (const o of this.seats) o?.conn?.send({ t: "puff", from: seat, left: s.puffs });
  }

  /** One player reports another's nickname. Bots and empty seats can't be reported. */
  report(token: string, target: number, moderation: ModerationStore): string | null {
    const from = this.seatOf(token);
    if (from < 0) return "not in this room";
    const t = Number.isInteger(target) ? this.seats[target] : undefined;
    if (!t || target === from || t.token.startsWith("bot-")) return "no one to report";
    const err = moderation.report({
      room: this.code,
      reason: "name",
      reporter: { token, name: this.seats[from]!.name },
      reported: { token: t.token, name: t.name },
    });
    if (err) return err;
    this.seats[from]!.conn?.send({ t: "reported", seat: target });
    return null;
  }

  /** Changes a seated player's name (after a name ban). True if they were here. */
  rename(token: string, name: string): boolean {
    const i = this.seatOf(token);
    if (i < 0) return false;
    this.seats[i]!.name = name;
    this.broadcast();
    return true;
  }

  private nextRound(): void {
    this.ready.clear();
    this.match!.startRound();
    this.dealUntil = this.timers.now() + DEAL_MS;
    this.schedule();
    this.broadcast();
  }

  /** Arrange who acts next: bots, dropped players, turn timeouts, next round. */
  private schedule(): void {
    this.timers.clear(this.timer);
    this.timer = null;
    this.deadline = null;
    const m = this.match;
    if (!m) return;
    if (m.over) {
      this.awardRound();
      this.deadline = this.timers.now() + NEXT_ROUND_MS;
      this.timer = this.timers.set(() => this.nextRound(), NEXT_ROUND_MS);
      return;
    }
    const cur = m.round.current;
    const s = this.seats[cur]!;
    const dealing = Math.max(0, this.dealUntil - this.timers.now());
    const limit = s.idle ? IDLE_TURN_MS : TURN_MS;
    const delay = dealing + (s.bot ? BOT_DELAY_MS : !s.conn ? DROPPED_DELAY_MS : limit);
    if (!s.bot && s.conn) this.deadline = this.timers.now() + dealing + limit;
    this.timer = this.timers.set(() => {
      if (!s.bot) s.idle = true;
      // Going pairs is binding, so never decide it for a person.
      m.playBot(cur, s.bot);
      this.schedule();
      this.broadcast();
      // Bots enjoy a hookah between their turns.
      if (s.bot) this.puff(cur);
    }, delay);
  }

  summary(): (SeatSummary | null)[] {
    return this.seats.map((s) => s && { name: s.name, bot: s.bot, connected: s.bot || !!s.conn, host: s.token === this.host });
  }

  broadcast(): void {
    const seats = this.summary();
    const info = {
      names: this.seats.map((s) => s?.name ?? ""),
      bots: this.seats.map((s) => !!s?.bot),
      connected: this.seats.map((s) => !!s && (s.bot || !!s.conn)),
      // A dropped player keeps their own rack while a bot plays for them.
      rackSkins: this.seats.map((s) => (s && !s.token.startsWith("bot-") ? rackSkinOf(this.store.get(s.token)) : "rack.classic")),
      hookahs: this.seats.map((s) => s?.puffs ?? 0),
      ready: this.seats.map((_, i) => this.ready.has(i)),
    };
    this.seats.forEach((s, i) => {
      if (!s?.conn) return;
      const startsIn = this.startAt === null ? null : Math.max(0, this.startAt - this.timers.now());
      s.conn.send({ t: "room", code: this.code, seats, you: i, started: !!this.match, mode: this.mode, quick: this.quick, startsIn });
      if (this.match) s.conn.send({ t: "state", now: this.timers.now(), view: viewFor(this.match.round, i, info, this.match.info(this.deadline)) });
    });
  }
}

export class Lobby {
  rooms = new Map<string, Room>();
  constructor(
    private timers: Timers = realTimers,
    readonly store: ProfileStore = new ProfileStore(null),
    readonly verifier: PurchaseVerifier = noVerifier,
    readonly moderation: ModerationStore = new ModerationStore(null),
    readonly playGames: PlayGamesCheck = noPlayGames,
  ) {}

  /** Bans or unbans a player's nickname; a banned player is shown as PLAYER right away. */
  banName(token: string, banned: boolean): void {
    this.moderation.setBanned(token, banned);
    if (banned) for (const r of this.rooms.values()) r.rename(token, BANNED_NAME);
  }

  create(mode: GameMode = DEFAULT_MODE, quick = false): Room {
    let code: string;
    do {
      code = Array.from({ length: ROOM_CODE_LEN }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
    } while (this.rooms.has(code));
    const room = new Room(code, this.timers, (r) => this.rooms.delete(r.code), this.store, mode, quick);
    this.rooms.set(code, room);
    return room;
  }

  /** The running game that still has this player's seat. */
  seatFor(token: string): string | null {
    for (const r of this.rooms.values()) if (r.waitsFor(token)) return r.code;
    return null;
  }

  /** A player sits at one table at a time: joining one gives up any other. */
  leaveOthers(token: string, keep: Room): void {
    for (const r of [...this.rooms.values()]) if (r !== keep) r.abandon(token);
  }

  /** The waiting public table with the most players (so tables fill up), or a new one. */
  quickMatch(mode: GameMode = DEFAULT_MODE): Room {
    let best: Room | null = null;
    for (const r of this.rooms.values())
      if (r.quick && r.mode === mode && r.openSeats() > 0 && (!best || r.openSeats() < best.openSeats())) best = r;
    return best ?? this.create(mode, true);
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase().trim());
  }
}

/** One client connection's session: routes messages to its room. */
export class Session {
  token = "";
  name = "PLAYER";
  room: Room | null = null;
  /** Token of other progress found for this player's Google account, if they want it. */
  private saved: string | null = null;
  constructor(private lobby: Lobby, private conn: Conn, private makeToken: () => string) {}

  receive(raw: string): void {
    let msg: ClientMsg | null;
    try {
      msg = JSON.parse(raw);
    } catch {
      msg = null;
    }
    if (!msg || typeof msg !== "object") return this.conn.send({ t: "error", msg: "bad message" });
    let err: string | null;
    try {
      err = this.route(msg);
    } catch (e) {
      // One client's odd message must not end everyone's game.
      console.error("message failed:", e);
      err = "something went wrong";
    }
    if (err) this.conn.send({ t: "error", msg: err });
  }

  private route(msg: ClientMsg): string | null {
    if (msg.t === "hello") {
      // A new identity can't keep the old one's seat.
      if (this.room) this.leave();
      this.saved = null;
      this.token = typeof msg.token === "string" && /^[a-z0-9]{16,40}$/.test(msg.token) ? msg.token : this.makeToken();
      this.name = String(msg.name ?? "").normalize("NFD").toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim().slice(0, 10) || "PLAYER";
      if (this.lobby.moderation.isBanned(this.token)) this.name = BANNED_NAME;
      this.conn.send({ t: "welcome", token: this.token });
      return null;
    }
    if (!this.token) return "say hello first";
    const econ = this.economy(msg);
    if (econ !== undefined) return econ;
    if (msg.t === "create" || msg.t === "join" || msg.t === "quick") {
      if (this.room) this.leave(true);
      const mode: GameMode = msg.t === "create" && PLAYABLE_MODES.includes(msg.mode as GameMode) ? msg.mode! : DEFAULT_MODE;
      const room =
        msg.t === "create" ? this.lobby.create(mode) : msg.t === "quick" ? this.lobby.quickMatch() : this.lobby.get(String(msg.code ?? ""));
      if (!room) return "room not found";
      const err = room.join(this.token, this.name, this.conn);
      if (err) return err;
      this.room = room;
      this.lobby.leaveOthers(this.token, room);
      return null;
    }
    if (msg.t === "leave") {
      this.leave(true);
      this.conn.send({ t: "left" });
      return null;
    }
    if (!this.room) return "not in a room";
    if (msg.t === "report") return this.room.report(this.token, Number(msg.seat), this.lobby.moderation);
    return this.room.handle(this.token, msg);
  }

  /** Profile and shop messages. Returns undefined when msg isn't one of them. */
  private economy(msg: ClientMsg): string | null | undefined {
    const store = this.lobby.store;
    const p = store.get(this.token);
    const done = (res: { ok: boolean; error?: string }) => {
      if (!res.ok) return res.error ?? "failed";
      store.touch();
      this.conn.send({ t: "profile", profile: p });
      return null;
    };
    switch (msg.t) {
      case "profile":
        this.conn.send({ t: "profile", profile: p });
        this.conn.send({ t: "seat", code: this.lobby.seatFor(this.token) });
        return null;
      case "playGames": {
        const token = this.token;
        void this.lobby.playGames.playerId(String(msg.code ?? "")).then(
          (id) => {
            // They may have said hello as someone else while Google was answering.
            if (this.token !== token) return;
            const kept = store.linkGoogle(id, token);
            if (!kept) return this.conn.send({ t: "playGames", state: "taken" });
            if (kept === token) return this.conn.send({ t: "playGames", state: "linked" });
            this.saved = kept;
            // Nothing to lose on a fresh install, so go straight back to the old progress.
            if (isFresh(store.get(token))) return this.useSaved();
            const old = store.get(kept);
            this.conn.send({ t: "playGames", state: "saved", level: levelFor(old.xp), coins: old.coins });
          },
          (e: unknown) => {
            console.error("play games check failed:", e instanceof Error ? e.message : e);
            if (this.token === token) this.conn.send({ t: "playGames", state: "off" });
          },
        );
        return null;
      }
      case "useSaved":
        return this.useSaved();
      case "buy":
        return done(buyItem(p, String(msg.item)));
      case "equip":
        return done(equipItem(p, String(msg.item)));
      case "daily":
        return done(claimDaily(p, Date.now()));
      case "solo": {
        // Offline rounds can't be verified, so they pay less and are rate limited.
        if (Date.now() - p.lastSolo < REWARDS.soloCooldownMs) return null;
        p.lastSolo = Date.now();
        awardRound(p, "solo", msg.won === true);
        return done({ ok: true });
      }
      case "iap": {
        const pack = COIN_PACKS.find((c) => c.productId === msg.product);
        const token = String(msg.token ?? "");
        if (!pack || !token) return "unknown product";
        void this.lobby.verifier.verify(pack.productId, token).then(
          (ok) => {
            const credited = ok && store.claimPurchaseToken(token);
            if (credited) p.coins += pack.coins;
            // Save before telling the client, which forgets the purchase once it's confirmed.
            if (credited) store.touch(), store.flush();
            // A token we already credited counts as done, so the client stops retrying.
            this.conn.send({ t: "iapDone", token, ok: ok });
            this.conn.send({ t: "profile", profile: p });
          },
          (e: unknown) => {
            console.error("purchase check failed:", e instanceof Error ? e.message : e);
            this.conn.send({ t: "error", msg: "could not check your purchase yet, will try again" });
          },
        );
        return null;
      }
      case "gift":
        if (!this.room) return "not in a room";
        if (!GIFTS.some((g) => g.id === msg.gift)) return "no such gift";
        return this.room.gift(this.token, Number(msg.to), String(msg.gift));
      default:
        return undefined;
    }
  }

  private useSaved(): string | null {
    if (!this.saved) return "no saved progress";
    this.conn.send({ t: "restored", token: this.saved });
    this.saved = null;
    return null;
  }

  /** quit = the player chose to go; otherwise their connection dropped. */
  leave(quit = false): void {
    this.room?.disconnect(this.token, this.conn, quit);
    this.room = null;
  }
}
