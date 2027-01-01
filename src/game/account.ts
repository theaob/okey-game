import { COSMETICS, type CosmeticItem, Profile, REWARDS, dailyWait, equipItem, isEarned, levelFor, normalizeProfile } from "../core/economy";
import type { ClientMsg, ServerMsg } from "../net/protocol";
import { t } from "./i18n";
import { playGamesAvailable, playGamesCode } from "./playGames";
import { serverUrl, storedToken } from "./net";

/** What a finished round brought in. */
export type Reward = { coins: number; xp: number; /** The new level, if it went up. */ level?: number; unlocked: CosmeticItem[] };

type Pending = { product: string; token: string };

/**
 * The player's profile (coins, XP, cosmetics). The server is the source of
 * truth; a cached copy keeps the menu and skins working offline.
 */
class Account {
  profile: Profile = this.load();
  online = false;
  /** From the last round played; the table clears it when a round starts. */
  reward: Reward | null = null;
  private ws: WebSocket | null = null;
  private listeners = new Set<(p: Profile) => void>();
  /** Code of an online game that still has our seat, to offer going back to it. */
  seat: string | null = null;
  /**
   * Whether progress is kept with a Google Play Games account: unknown until asked,
   * out = nobody signed in, none = not offered here (browser, or not set up).
   */
  google: "unknown" | "none" | "out" | "linked" | "taken" | "saved" = "unknown";
  /** The player tapped sign in and is waiting to hear how it went. */
  private asked = false;
  /** Other progress found on that account, when google is "saved". */
  saved: { level: number; coins: number } | null = null;
  /** The online game we last left on purpose. */
  leftGame: string | null = null;
  private seatListeners = new Set<() => void>();
  private noticeListeners = new Set<(m: string) => void>();
  private errorListeners = new Set<(m: string) => void>();
  /** Asked for the daily bonus and waiting to hear back. */
  private claiming = false;
  private retry: ReturnType<typeof setTimeout> | null = null;

  get name(): string {
    return localStorage.getItem("okey.name") || "PLAYER";
  }

  onChange(fn: (p: Profile) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onError(fn: (m: string) => void): () => void {
    this.errorListeners.add(fn);
    return () => this.errorListeners.delete(fn);
  }

  /** Good news to show, such as the daily bonus landing. */
  onNotice(fn: (m: string) => void): () => void {
    this.noticeListeners.add(fn);
    return () => this.noticeListeners.delete(fn);
  }

  onSeat(fn: () => void): () => void {
    this.seatListeners.add(fn);
    return () => this.seatListeners.delete(fn);
  }

  /** Ask for the latest profile, and whether an online game still has our seat. */
  refresh() {
    if (this.online) this.raw({ t: "profile" });
  }

  /**
   * Keep progress with the player's Google Play Games account, so a reinstall finds it
   * again. Silent at start; ask = true (from a button) may show Google's sign-in.
   */
  async signIn(ask = false) {
    if (!(await playGamesAvailable())) return this.setGoogle("none");
    this.asked = ask;
    try {
      const code = await playGamesCode(ask);
      if (!code) return this.setGoogle("out");
      if (this.online) this.raw({ t: "playGames", code });
      else if (ask) this.fail("offline: connect to the internet");
    } catch (e) {
      console.warn("play games:", e);
      this.setGoogle("out");
      if (ask) this.fail("could not sign in, try again");
    }
  }

  /** Swap this phone's progress for what the Google account has. */
  useSaved() {
    this.send({ t: "useSaved" });
  }

  private setGoogle(state: Account["google"]) {
    this.google = state;
    this.emit();
  }

  connect(): void {
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(serverUrl());
    } catch {
      return this.scheduleRetry();
    }
    this.ws = ws;
    ws.onopen = () => {
      this.online = true;
      this.raw({ t: "hello", token: storedToken(), name: this.name });
      this.raw({ t: "profile" });
      for (const p of this.pending()) this.raw({ t: "iap", product: p.product, token: p.token });
      this.emit();
      if (this.google === "unknown") void this.signIn();
    };
    ws.onmessage = (e) => this.receive(JSON.parse(String(e.data)) as ServerMsg);
    ws.onclose = () => {
      this.online = false;
      this.emit();
      this.scheduleRetry();
    };
  }

  buy(item: string) {
    this.send({ t: "buy", item });
  }

  equip(item: string) {
    if (this.online) return this.send({ t: "equip", item });
    // Offline: equip from the cached profile so the look still changes.
    const res = equipItem(this.profile, item);
    if (!res.ok) return this.fail(res.error);
    this.save();
    this.emit();
  }

  /** Label for the daily bonus button, and whether it can be tapped now. */
  dailyLabel(ready: string): [string, boolean] {
    const wait = dailyWait(this.profile, Date.now());
    if (!wait) return [ready, true];
    const hours = Math.ceil(wait / 3_600_000);
    return [hours > 1 ? t("{0}h left", hours) : t("{0}m left", Math.ceil(wait / 60_000)), false];
  }

  daily() {
    this.claiming = this.online;
    this.send({ t: "daily" });
  }

  reportSoloRound(won: boolean) {
    if (this.online) this.raw({ t: "solo", won });
  }

  /** Hand a Play purchase to the server; kept until the server confirms. */
  creditPurchase(product: string, token: string) {
    const list = this.pending().filter((p) => p.token !== token);
    list.push({ product, token });
    localStorage.setItem("okey.pendingIap", JSON.stringify(list));
    if (this.online) this.raw({ t: "iap", product, token });
    else this.fail("purchase saved, will apply when online");
  }

  /** Profile updates that arrive on a room connection. */
  applyProfile(p: Profile) {
    const before = this.profile;
    this.profile = normalizeProfile(p);
    const now = this.profile;
    if (now.rounds === before.rounds + 1) {
      const level = levelFor(now.xp);
      this.reward = {
        coins: now.coins - before.coins,
        xp: now.xp - before.xp,
        level: level > levelFor(before.xp) ? level : undefined,
        unlocked: COSMETICS.filter((c) => isEarned(now, c) && !isEarned(before, c)),
      };
    }
    this.save();
    this.emit();
  }

  private pending(): Pending[] {
    try {
      return JSON.parse(localStorage.getItem("okey.pendingIap") ?? "[]") as Pending[];
    } catch {
      return [];
    }
  }

  private send(m: ClientMsg) {
    if (!this.online) return this.fail("offline: connect to the internet");
    this.raw(m);
  }

  private raw(m: ClientMsg) {
    this.ws?.send(JSON.stringify(m));
  }

  private receive(m: ServerMsg) {
    if (m.t === "profile") {
      const claimed = this.claiming && m.profile.lastDaily > this.profile.lastDaily;
      if (claimed) this.claiming = false;
      this.applyProfile(m.profile);
      if (claimed) for (const fn of this.noticeListeners) fn(t("Daily bonus: +{0} coins", REWARDS.daily));
    } else if (m.t === "seat") {
      // The server may not have heard yet that we left.
      this.seat = m.code === this.leftGame ? null : m.code;
      for (const fn of this.seatListeners) fn();
    } else if (m.t === "playGames") {
      this.saved = m.state === "saved" ? { level: m.level, coins: m.coins } : null;
      this.setGoogle(m.state === "off" ? "out" : m.state);
      if (m.state === "off" && this.asked) this.fail("could not sign in, try again");
      this.asked = false;
      if (m.state === "saved") for (const fn of this.noticeListeners) fn(t("Saved progress found: see Settings"));
    } else if (m.t === "restored") {
      localStorage.setItem("okey.token", m.token);
      this.google = "linked";
      this.saved = null;
      this.seat = null;
      // Say hello again as the restored player; the server then sends their profile.
      if (this.ws) {
        this.ws.onclose = null;
        this.ws.onmessage = null;
        this.ws.close();
        this.ws = null;
      }
      this.online = false;
      this.connect();
      for (const fn of this.noticeListeners) fn(t("Welcome back! Progress restored"));
    } else if (m.t === "iapDone") {
      localStorage.setItem("okey.pendingIap", JSON.stringify(this.pending().filter((p) => p.token !== m.token)));
      if (!m.ok) this.fail("purchase could not be verified");
    } else if (m.t === "error") this.fail(m.msg);
  }

  private scheduleRetry() {
    if (this.retry) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.connect();
    }, 5000);
  }

  private fail(msg: string) {
    for (const fn of this.errorListeners) fn(msg);
  }

  private emit() {
    for (const fn of this.listeners) fn(this.profile);
  }

  private load(): Profile {
    try {
      const p = JSON.parse(localStorage.getItem("okey.profile") ?? "null") as Profile | null;
      return normalizeProfile(p);
    } catch {
      return normalizeProfile(null);
    }
  }

  private save() {
    localStorage.setItem("okey.profile", JSON.stringify(this.profile));
  }
}

export const account = new Account();
