import { Profile, REWARDS, dailyWait, equipItem, normalizeProfile } from "../core/economy";
import type { ClientMsg, ServerMsg } from "../net/protocol";
import { serverUrl, storedToken } from "./net";

type Pending = { product: string; token: string };

/**
 * The player's profile (coins, XP, cosmetics). The server is the source of
 * truth; a cached copy keeps the menu and skins working offline.
 */
class Account {
  profile: Profile = this.load();
  online = false;
  private ws: WebSocket | null = null;
  private listeners = new Set<(p: Profile) => void>();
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
    return [hours > 1 ? `Daily in ${hours}h` : `Daily in ${Math.ceil(wait / 60_000)}m`, false];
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
    this.profile = normalizeProfile(p);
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
      this.profile = normalizeProfile(m.profile);
      this.save();
      this.emit();
      if (claimed) for (const fn of this.noticeListeners) fn(`Daily bonus: +${REWARDS.daily} coins`);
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
