import { describe, expect, it } from "vitest";
import type { ServerMsg } from "../src/net/protocol";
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
    expect(view.myRack.length).toBeGreaterThanOrEqual(21);
    // Opponents' racks are never sent.
    expect(JSON.stringify(view)).not.toContain('"racks"');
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
    const notMe = v.current === 0 ? b : a;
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
