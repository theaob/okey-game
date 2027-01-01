import { describe, expect, it } from "vitest";
import { HOOKAH_PUFFS } from "../src/core/economy";
import { DEAL_MS, EMPTY_ROOM_MS, IDLE_TURN_MS, NEXT_ROUND_MS, PUFF_MS, QUICK_MIN_WAIT_MS, QUICK_WAIT_MS, TURN_MS, type ServerMsg } from "../src/net/protocol";
import { Lobby, Session, Timers } from "./rooms";

/** Manual clock so tests can fast-forward bot turns and timeouts. */
class FakeTimers implements Timers {
  t = 0;
  private q = new Map<number, { at: number; fn: () => void }>();
  private seq = 0;
  set(fn: () => void, ms: number) {
    const id = ++this.seq;
    this.q.set(id, { at: this.t + ms, fn });
    return id;
  }
  clear(h: unknown) {
    this.q.delete(h as number);
  }
  now() {
    return this.t;
  }
  /** Run due timers until none are due within ms. */
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const next = [...this.q.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      this.q.delete(next[0]);
      this.t = next[1].at;
      next[1].fn();
    }
    this.t = end;
  }
}

function client(lobby: Lobby, token: string, name: string) {
  const inbox: ServerMsg[] = [];
  const s = new Session(lobby, { send: (m) => inbox.push(m) }, () => token);
  const send = (m: object) => s.receive(JSON.stringify(m));
  send({ t: "hello", token, name });
  const last = <T extends ServerMsg["t"]>(t: T) => [...inbox].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined;
  return { s, send, inbox, last };
}

describe("rooms", () => {
  it("creates, joins with a code, and starts with bots filling seats", () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "Onur");
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "Ece!");
    a.send({ t: "create" });
    const code = a.last("room")!.code;
    expect(code).toMatch(/^[A-Z2-9]{4}$/);
    b.send({ t: "join", code: code.toLowerCase() });
    expect(b.last("room")!.seats.filter(Boolean)).toHaveLength(2);
    expect(b.last("room")!.seats[1]!.name).toBe("ECE");
    b.send({ t: "start" });
    expect(b.last("error")!.msg).toMatch(/host/);
    a.send({ t: "start" });
    const view = a.last("state")!.view;
    expect(view.bots).toEqual([false, false, true, true]);
    expect(view.myRack.length).toBeGreaterThanOrEqual(14); // classic deals 14 (15 to the starter)
    // Opponents' racks are never sent.
    expect(JSON.stringify(view)).not.toContain('"racks"');
    // Classic sends no tile counts per player; every rack holds 14 or 15.
    expect(view.rackCounts).toBeUndefined();
    expect(b.last("state")!.view.seat).toBe(1);
  });

  it("rejects moves out of turn and plays timed-out turns with the AI", () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b.send({ t: "join", code: a.last("room")!.code });
    a.send({ t: "start" });
    const v = a.last("state")!.view;
    const me = v.current === 0 ? a : b;
    const notMe = v.current === 0 ? b : a;
    // Everyone watches the deal before the first move.
    me.send({ t: "act", action: { type: "drawPile" } });
    expect(me.last("error")!.msg).toBe("still dealing");
    timers.advance(DEAL_MS);
    expect(a.last("state")!.view.current).toBe(v.current);
    notMe.send({ t: "act", action: { type: "drawPile" } });
    expect(notMe.last("error")!.msg).toBe("not your turn");
    // Nobody acts: the AI covers timeouts and bots until the round ends.
    timers.advance(30_000 * 200);
    const rounds = a.last("state")!.view.roundNo;
    expect(rounds).toBeGreaterThan(1);
  });

  it("lets a dropped player reconnect to the same seat", () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    const code = a.last("room")!.code;
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b.send({ t: "join", code });
    a.send({ t: "start" });
    b.s.leave();
    expect(a.last("state")!.view.connected[1]).toBe(false);
    const b2 = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b2.send({ t: "join", code });
    expect(b2.last("state")!.view.seat).toBe(1);
    expect(a.last("state")!.view.connected[1]).toBe(true);
  });

  it("hosts classic okey rooms that bots can play through", () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create", mode: "classic" });
    expect(a.last("room")!.mode).toBe("classic");
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b.send({ t: "join", code: a.last("room")!.code });
    expect(b.last("room")!.mode).toBe("classic");
    b.s.leave(); // bots fill the other seats, so turns come round quickly
    a.send({ t: "start" });
    timers.advance(DEAL_MS);
    const v = a.last("state")!.view;
    expect(v.mode).toBe("classic");
    expect(v.totals).toEqual([20, 20, 20, 20]);
    expect(v.myRack.length).toBeGreaterThanOrEqual(14);
    expect(v.myRack.length).toBeLessThanOrEqual(15);
    // Let bots play until it is A's turn.
    for (let i = 0; i < 10 && a.last("state")!.view.current !== 0; i++) timers.advance(800);
    const mine = a.last("state")!.view;
    expect(mine.current).toBe(0);
    a.send({ t: "act", action: { type: "open", melds: [] } });
    expect(a.last("error")!.msg).toBe("not in classic okey");
    if (mine.phase === "draw") a.send({ t: "act", action: { type: "drawPile" } });
    const me = a;
    me.send({ t: "act", action: { type: "finish", id: a.last("state")!.view.myRack[0]!.id } });
    expect(me.last("error")!.msg).toBe("hand is not complete");
    timers.advance(30_000 * 200);
    expect(a.last("state")!.view.roundNo).toBeGreaterThan(1);
  });

  it("falls back to classic for an unknown or parked mode", () => {
    const lobby = new Lobby(new FakeTimers());
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create", mode: "poker" });
    expect(a.last("room")!.mode).toBe("classic");
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b.send({ t: "create", mode: "101" });
    expect(b.last("room")!.mode).toBe("classic");
  });

  it("closes a room when every human leaves", () => {
    const lobby = new Lobby(new FakeTimers());
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    a.send({ t: "start" });
    expect(lobby.rooms.size).toBe(1);
    a.send({ t: "leave" });
    expect(lobby.rooms.size).toBe(0);
  });
});

describe("profiles, shop and gifts", () => {
  it("buys, equips, and rejects what you can't afford", () => {
    const lobby = new Lobby(new FakeTimers());
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "profile" });
    expect(a.last("profile")!.profile.coins).toBe(100);
    a.send({ t: "buy", item: "tile.gold" });
    expect(a.last("error")!.msg).toBe("not enough coins");
    a.send({ t: "equip", item: "tile.night" });
    expect(a.last("error")!.msg).toBe("locked");
    a.send({ t: "daily" });
    expect(a.last("profile")!.profile.coins).toBe(150);
  });

  it("buys and equips a rack skin, and shows it to the whole table", () => {
    const lobby = new Lobby(new FakeTimers());
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "buy", item: "rack.walnut" });
    expect(a.last("error")!.msg).toBe("not enough coins");
    lobby.store.get("aaaaaaaaaaaaaaaa").coins = 300;
    a.send({ t: "buy", item: "rack.walnut" });
    a.send({ t: "equip", item: "rack.walnut" });
    expect(a.last("profile")!.profile).toMatchObject({ coins: 50, equipped: { rack: "rack.walnut" } });
    a.send({ t: "create" });
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b.send({ t: "join", code: a.last("room")!.code });
    a.send({ t: "start" });
    expect(b.last("state")!.view.rackSkins).toEqual(["rack.walnut", "rack.classic", "rack.classic", "rack.classic"]);
  });

  it("credits a verified purchase exactly once", async () => {
    const { testVerifier } = await import("./billing");
    const { ProfileStore } = await import("./profiles");
    const lobby = new Lobby(new FakeTimers(), new ProfileStore(null), testVerifier);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "iap", product: "coins_500", token: "test-abc" });
    await new Promise((r) => setTimeout(r, 0));
    expect(a.last("profile")!.profile.coins).toBe(600);
    a.send({ t: "iap", product: "coins_500", token: "test-abc" });
    await new Promise((r) => setTimeout(r, 0));
    expect(a.last("profile")!.profile.coins).toBe(600);
    a.send({ t: "iap", product: "coins_500", token: "forged" });
    await new Promise((r) => setTimeout(r, 0));
    expect(a.last("iapDone")).toEqual({ t: "iapDone", token: "forged", ok: false });
    expect(a.last("profile")!.profile.coins).toBe(600);
  });

  it("sends gifts at the table and charges the sender", () => {
    const lobby = new Lobby(new FakeTimers());
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b.send({ t: "join", code: a.last("room")!.code });
    a.send({ t: "start" });
    a.send({ t: "gift", to: 1, gift: "simit" });
    expect(b.last("gift")).toEqual({ t: "gift", from: 0, to: 1, gift: "simit" });
    expect(a.last("profile")!.profile.coins).toBe(75);
    a.send({ t: "gift", to: 1, gift: "hookah" });
    expect(b.last("gift")).toEqual({ t: "gift", from: 0, to: 1, gift: "hookah" });
    expect(a.last("profile")!.profile.coins).toBe(35);
    a.send({ t: "gift", to: 0, gift: "tea" });
    expect(a.last("error")!.msg).toBe("no one to gift");
    a.send({ t: "gift", to: 2, gift: "trophy" });
    expect(a.last("error")!.msg).toBe("not enough coins");
  });

  it("lets whoever was given a hookah smoke it, and shows everyone", () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b.send({ t: "join", code: a.last("room")!.code });
    a.send({ t: "start" });
    const puffs = (c: typeof a) => c.inbox.filter((m) => m.t === "puff" && m.from === 1);
    b.send({ t: "puff" });
    expect(puffs(a)).toHaveLength(0); // nobody gave them one
    a.send({ t: "gift", to: 1, gift: "hookah" });
    expect(a.last("profile")!.profile.coins).toBe(60);
    expect(a.last("state")!.view.hookahs).toEqual([0, HOOKAH_PUFFS, 0, 0]);
    b.send({ t: "puff" });
    b.send({ t: "puff" }); // too soon
    expect(puffs(a)).toEqual([{ t: "puff", from: 1, left: HOOKAH_PUFFS - 1 }]);
    expect(puffs(b)).toEqual(puffs(a));
    for (let i = 0; i < HOOKAH_PUFFS + 2; i++) {
      timers.advance(PUFF_MS);
      b.send({ t: "puff" });
    }
    expect(puffs(a)).toHaveLength(HOOKAH_PUFFS);
    expect(a.last("puff")!.left).toBe(0);
    expect(b.last("puff")!.left).toBe(0);
    expect(b.last("error")).toBeUndefined();
  });

  it("has a bot smoke the hookah it was given on its turns", () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    a.send({ t: "start" });
    a.send({ t: "gift", to: 1, gift: "hookah" });
    timers.advance(TURN_MS * 3);
    expect(a.last("puff")).toMatchObject({ from: 1 });
  });

  it("awards XP and coins to humans when an online round ends", () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    a.send({ t: "start" });
    timers.advance(30_000 * 60);
    const p = lobby.store.get("aaaaaaaaaaaaaaaa");
    expect(p.rounds).toBeGreaterThanOrEqual(1);
    expect(p.xp).toBeGreaterThanOrEqual(10);
  });

  describe("quick match", () => {
    const tok = (c: string) => c.repeat(16);

    it("seats players together, then fills the rest with bots after the wait", () => {
      const timers = new FakeTimers();
      const lobby = new Lobby(timers);
      const a = client(lobby, tok("a"), "A");
      a.send({ t: "quick" });
      const r = a.last("room")!;
      expect(r.quick).toBe(true);
      expect(r.startsIn).toBe(QUICK_WAIT_MS);
      timers.advance(3_000);
      const b = client(lobby, tok("b"), "B");
      b.send({ t: "quick" });
      expect(b.last("room")!.code).toBe(r.code);
      expect(b.last("room")!.startsIn).toBe(QUICK_WAIT_MS - 3_000);
      // Private rooms are never handed out by quick match.
      const c = client(lobby, tok("c"), "C");
      c.send({ t: "create" });
      expect(c.last("room")!.quick).toBe(false);
      expect(lobby.rooms.size).toBe(2);
      timers.advance(QUICK_WAIT_MS - 3_001);
      expect(a.last("state")).toBeUndefined();
      timers.advance(1);
      const view = a.last("state")!.view;
      expect(view.bots).toEqual([false, false, true, true]);
      expect(b.last("room")!.startsIn).toBeNull();
      // A started table takes nobody new: the next player gets a fresh one.
      const d = client(lobby, tok("d"), "D");
      d.send({ t: "quick" });
      expect(d.last("room")!.code).not.toBe(r.code);
    });

    it("starts at once when four players are seated", () => {
      const timers = new FakeTimers();
      const lobby = new Lobby(timers);
      const cs = ["a", "b", "c", "d"].map((x) => client(lobby, tok(x), x));
      cs.forEach((c) => c.send({ t: "quick" }));
      expect(lobby.rooms.size).toBe(1);
      expect(cs[0]!.last("state")!.view.bots).toEqual([false, false, false, false]);
    });

    it("gives a late joiner a few seconds, and lets the first player start early", () => {
      const timers = new FakeTimers();
      const lobby = new Lobby(timers);
      const a = client(lobby, tok("a"), "A");
      a.send({ t: "quick" });
      timers.advance(QUICK_WAIT_MS - 1_000);
      const b = client(lobby, tok("b"), "B");
      b.send({ t: "quick" });
      expect(b.last("room")!.startsIn).toBe(QUICK_MIN_WAIT_MS);
      b.send({ t: "start" });
      expect(b.last("error")!.msg).toMatch(/host/);
      a.send({ t: "start" });
      expect(a.last("state")).toBeDefined();
    });

    it("closes an abandoned table", () => {
      const timers = new FakeTimers();
      const lobby = new Lobby(timers);
      const a = client(lobby, tok("a"), "A");
      a.send({ t: "quick" });
      a.send({ t: "leave" });
      expect(lobby.rooms.size).toBe(0);
      timers.advance(QUICK_WAIT_MS * 2);
      expect(a.last("state")).toBeUndefined();
    });
  });
});

describe("dropped connections", () => {
  const table = () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    const code = a.last("room")!.code;
    return { timers, lobby, a, code };
  };

  it("keeps the seat when the old socket closes after the reconnect", () => {
    const { a, lobby, code } = table();
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b.send({ t: "join", code });
    a.send({ t: "start" });
    const b2 = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b2.send({ t: "join", code });
    b.s.leave();
    expect(a.last("state")!.view.connected[1]).toBe(true);
  });

  it("holds a running game when everyone drops, then closes it", () => {
    const { timers, a, lobby, code } = table();
    a.send({ t: "start" });
    timers.advance(DEAL_MS);
    a.s.leave();
    const before = a.last("state")!.view;
    timers.advance(EMPTY_ROOM_MS - 1000);
    expect(lobby.rooms.size).toBe(1);
    const again = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    again.send({ t: "join", code });
    // Nothing was played while nobody was there.
    expect(again.last("state")!.view.myRack).toEqual(before.myRack);
    expect(again.last("state")!.view.pileCount).toBe(before.pileCount);
    timers.advance(EMPTY_ROOM_MS * 2);
    expect(lobby.rooms.size).toBe(1);
    // A later round can happen to have the same pile size, so compare the round too.
    const at = (v: typeof before) => `${v.roundNo}:${v.pileCount}`;
    expect(at(again.last("state")!.view)).not.toBe(at(before));
    again.s.leave();
    timers.advance(EMPTY_ROOM_MS);
    expect(lobby.rooms.size).toBe(0);
  });

  it("closes at once when the last player leaves on purpose", () => {
    const { a, lobby } = table();
    a.send({ t: "start" });
    a.send({ t: "leave" });
    expect(lobby.rooms.size).toBe(0);
  });

  it("doesn't restart someone's turn clock when another player drops", () => {
    const { timers, a, lobby, code } = table();
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    b.send({ t: "join", code });
    a.send({ t: "start" });
    // Play on until it's A's turn.
    for (let i = 0; i < 400 && !(a.last("state")!.view.current === 0 && a.last("state")!.view.turnDeadline); i++) timers.advance(500);
    const deadline = a.last("state")!.view.turnDeadline;
    expect(deadline).not.toBeNull();
    timers.advance(1000);
    b.s.leave();
    expect(a.last("state")!.view.connected[1]).toBe(false);
    expect(a.last("state")!.view.turnDeadline).toBe(deadline);
  });
});

describe("hostile or broken clients", () => {
  it("answers malformed messages instead of throwing", () => {
    const lobby = new Lobby(new FakeTimers());
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    for (const raw of ["null", "1", '"x"', "[]", "{", '{"t":"act"}', '{"t":"act","action":null}']) expect(() => a.s.receive(raw)).not.toThrow();
    a.send({ t: "create" });
    expect(a.last("room")).toBeDefined();
  });

  it("gives up the seat when a connection says hello as someone else", () => {
    const lobby = new Lobby(new FakeTimers());
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    a.send({ t: "hello", token: "cccccccccccccccc", name: "C" });
    expect(lobby.rooms.size).toBe(0);
  });
});

describe("purchases that can't be checked yet", () => {
  it("never tells the client to forget them", async () => {
    // A server without Google credentials.
    const a = client(new Lobby(new FakeTimers()), "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "iap", product: "coins_500", token: "real-token" });
    await new Promise((r) => setTimeout(r, 0));
    expect(a.last("iapDone")).toBeUndefined();
    expect(a.last("error")!.msg).toMatch(/try again/);
  });
});

describe("going back to a game after the app closed", () => {
  const started = () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    const code = a.last("room")!.code;
    a.send({ t: "start" });
    return { timers, lobby, a, code };
  };

  it("tells a returning player which game has their seat", () => {
    const { lobby, a, code } = started();
    a.s.leave();
    const back = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    back.send({ t: "profile" });
    expect(back.last("seat")!.code).toBe(code);
    const other = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    other.send({ t: "profile" });
    expect(other.last("seat")!.code).toBeNull();
  });

  it("doesn't offer a game they left, or gave up for another", () => {
    const { lobby, a, code } = started();
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    a.s.leave();
    const back = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    back.send({ t: "create" });
    back.send({ t: "profile" });
    expect(back.last("seat")!.code).toBeNull();
    // Nobody else was in the old game, so it's gone.
    b.send({ t: "join", code });
    expect(b.last("error")!.msg).toBe("room not found");
  });
});

describe("players who stop responding", () => {
  it("gets short turns after a timeout, and full ones again after playing", () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "create" });
    a.send({ t: "start" });
    const left = () => a.last("state")!.view.turnDeadline! - timers.now();
    const nextTurn = () => {
      for (let i = 0; i < 200 && a.last("state")!.view.turnDeadline === null; i++) timers.advance(100);
    };
    nextTurn();
    timers.advance(DEAL_MS);
    expect(left()).toBeGreaterThan(IDLE_TURN_MS);
    timers.advance(TURN_MS);
    nextTurn();
    expect(left()).toBeLessThanOrEqual(IDLE_TURN_MS);
    a.send({ t: "act", action: { type: "drawPile" } });
    expect(a.last("state")!.view.phase).toBe("discard");
    expect(left()).toBe(TURN_MS);
  });
});

describe("keeping progress with Google Play Games", () => {
  /** Stands in for Google: code "code-x" belongs to player "x". */
  const check = {
    playerId: async (code: string) => {
      if (!code.startsWith("code-")) throw new Error("bad code");
      return code.slice(5);
    },
  };
  const world = () => new Lobby(new FakeTimers(), undefined, undefined, undefined, check);
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("brings the profile back on a new install", async () => {
    const lobby = world();
    const old = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    old.send({ t: "solo", won: true });
    old.send({ t: "playGames", code: "code-onur" });
    await settle();
    expect(old.last("playGames")).toEqual({ t: "playGames", state: "linked" });

    const fresh = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    fresh.send({ t: "playGames", code: "code-onur" });
    await settle();
    expect(fresh.last("restored")!.token).toBe("aaaaaaaaaaaaaaaa");
  });

  it("asks before replacing progress made on the new install", async () => {
    const lobby = world();
    const old = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    old.send({ t: "playGames", code: "code-onur" });
    await settle();
    const other = client(lobby, "bbbbbbbbbbbbbbbb", "B");
    other.send({ t: "solo", won: true });
    other.send({ t: "useSaved" });
    expect(other.last("error")!.msg).toBe("no saved progress");
    other.send({ t: "playGames", code: "code-onur" });
    await settle();
    expect(other.last("restored")).toBeUndefined();
    expect(other.last("playGames")).toEqual({ t: "playGames", state: "saved", level: 1, coins: 100 });
    other.send({ t: "useSaved" });
    expect(other.last("restored")!.token).toBe("aaaaaaaaaaaaaaaa");
  });

  it("gives nothing away for a code Google doesn't accept, or without the setup", async () => {
    for (const lobby of [world(), new Lobby(new FakeTimers())]) {
      const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
      a.send({ t: "playGames", code: "forged" });
      await settle();
      expect(a.last("playGames")).toEqual({ t: "playGames", state: "off" });
      expect(a.last("restored")).toBeUndefined();
    }
  });

  it("doesn't let a second account take over a profile", async () => {
    const lobby = world();
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "A");
    a.send({ t: "playGames", code: "code-first" });
    await settle();
    a.send({ t: "playGames", code: "code-second" });
    await settle();
    expect(a.last("playGames")).toEqual({ t: "playGames", state: "taken" });
    const c = client(lobby, "cccccccccccccccc", "C");
    c.send({ t: "playGames", code: "code-second" });
    await settle();
    expect(c.last("restored")).toBeUndefined();
  });

  it("survives a server restart", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const { ProfileStore } = await import("./profiles");
    const dir = mkdtempSync(join(tmpdir(), "okey-"));
    const file = join(dir, "profiles.json");
    const one = new ProfileStore(file);
    one.linkGoogle("onur", "aaaaaaaaaaaaaaaa");
    one.close();
    const two = new ProfileStore(file);
    expect(two.linkGoogle("onur", "bbbbbbbbbbbbbbbb")).toBe("aaaaaaaaaaaaaaaa");
    two.close();
    rmSync(dir, { recursive: true });
  });

  it("starts the next round once everyone at the table asks, or after the wait", () => {
    const timers = new FakeTimers();
    const lobby = new Lobby(timers);
    const a = client(lobby, "aaaaaaaaaaaaaaaa", "ONUR");
    a.send({ t: "create" });
    const code = a.last("room")!.code;
    const b = client(lobby, "bbbbbbbbbbbbbbbb", "ECE");
    b.send({ t: "join", code });
    const c = client(lobby, "cccccccccccccccc", "CAN");
    c.send({ t: "join", code });
    a.send({ t: "start" });
    const match = lobby.get(code)!.match!;
    const playOut = () => {
      for (let n = 0; n < 2000 && !match.over; n++) timers.advance(1000);
      expect(match.over).toBe(true);
    };
    playOut();
    const no = match.roundNo;
    expect(a.last("state")!.view.turnDeadline).toBeGreaterThan(timers.now());
    a.send({ t: "next" });
    expect(match.roundNo).toBe(no);
    expect(b.last("state")!.view.ready!.filter(Boolean)).toHaveLength(1);
    b.send({ t: "next" });
    expect(match.roundNo).toBe(no);
    // The only one still thinking goes away: no reason to wait.
    c.send({ t: "leave" });
    expect(match.roundNo).toBe(no + 1);
    expect(a.last("state")!.view.ready!.some(Boolean)).toBe(false);

    const coins = lobby.store.get("cccccccccccccccc").coins;
    playOut();
    expect(lobby.store.get("cccccccccccccccc").coins).toBe(coins);
    a.send({ t: "next" });
    timers.advance(NEXT_ROUND_MS);
    expect(match.roundNo).toBe(no + 2);
  });
});
