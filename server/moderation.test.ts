import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ServerMsg } from "../src/net/protocol";
import { handleAdmin } from "./admin";
import { ModerationStore, REPORTS_PER_DAY } from "./moderation";
import { Lobby, Session, realTimers } from "./rooms";

function client(lobby: Lobby, token: string, name: string) {
  const inbox: ServerMsg[] = [];
  const s = new Session(lobby, { send: (m) => inbox.push(m) }, () => token);
  const send = (m: object) => s.receive(JSON.stringify(m));
  send({ t: "hello", token, name });
  const last = <T extends ServerMsg["t"]>(t: T) => [...inbox].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined;
  return { s, send, inbox, last };
}

const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";

function table(mod = new ModerationStore(null)) {
  const lobby = new Lobby(realTimers, undefined, undefined, mod);
  const a = client(lobby, A, "Onur");
  const b = client(lobby, B, "Rude");
  a.send({ t: "create" });
  b.send({ t: "join", code: a.last("room")!.code });
  return { lobby, a, b, mod };
}

describe("reports", () => {
  it("records a report of another player's name and confirms it", () => {
    const dir = mkdtempSync(join(tmpdir(), "okey-mod-"));
    const { a, lobby } = table(new ModerationStore(dir));
    a.send({ t: "report", seat: 1 });
    expect(a.last("reported")).toEqual({ t: "reported", seat: 1 });
    const [r] = lobby.moderation.list();
    expect(r).toMatchObject({ reason: "name", reporter: { token: A, name: "ONUR" }, reported: { token: B, name: "RUDE" } });
    const line = JSON.parse(readFileSync(join(dir, "reports.jsonl"), "utf8").trim());
    expect(line.reported.name).toBe("RUDE");
    // Survives a restart.
    expect(new ModerationStore(dir).list()).toHaveLength(1);
    a.s.leave();
  });

  it("refuses reports of yourself, bots and empty seats, and ignores repeats", () => {
    const { a, lobby } = table();
    a.send({ t: "report", seat: 0 });
    expect(a.last("error")!.msg).toMatch(/no one/);
    a.send({ t: "report", seat: 3 });
    expect(a.last("error")!.msg).toMatch(/no one/);
    a.send({ t: "report", seat: 1 });
    a.send({ t: "report", seat: 1 });
    expect(lobby.moderation.list()).toHaveLength(1);
    a.send({ t: "start" });
    a.send({ t: "report", seat: 2 });
    expect(a.last("error")!.msg).toMatch(/no one/);
    a.s.leave();
  });

  it("limits how many reports one player can file a day", () => {
    let now = 0;
    const mod = new ModerationStore(null, () => now);
    const who = (i: number) => ({ token: `t${i}`.padEnd(16, "x"), name: `P${i}` });
    for (let i = 0; i < REPORTS_PER_DAY; i++) expect(mod.report({ room: "R", reason: "name", reporter: who(0), reported: who(i + 1) })).toBeNull();
    expect(mod.report({ room: "R", reason: "name", reporter: who(0), reported: who(99) })).toMatch(/too many/);
    now += 25 * 60 * 60 * 1000;
    expect(mod.report({ room: "R", reason: "name", reporter: who(0), reported: who(99) })).toBeNull();
  });

  it("a name ban renames the player at the table and on later visits", () => {
    const dir = mkdtempSync(join(tmpdir(), "okey-mod-"));
    const { a, b, lobby } = table(new ModerationStore(dir));
    lobby.banName(B, true);
    expect(a.last("room")!.seats[1]!.name).toBe("PLAYER");
    const again = client(new Lobby(realTimers, undefined, undefined, new ModerationStore(dir)), B, "Rude");
    again.send({ t: "create" });
    expect(again.last("room")!.seats[0]!.name).toBe("PLAYER");
    again.s.leave();
    a.s.leave();
    b.s.leave();
  });
});

describe("admin endpoints", () => {
  let server: Server | null = null;
  afterEach(() => server?.close());

  async function serve(lobby: Lobby, token?: string) {
    server = createServer((req, res) => {
      if (!handleAdmin(lobby, token, req, res)) res.writeHead(404).end();
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
    return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  }

  it("is off without ADMIN_TOKEN and needs the token when on", async () => {
    const { lobby, a } = table();
    expect((await fetch(`${await serve(lobby)}/admin/reports`)).status).toBe(503);
    server!.close();
    let url = await serve(lobby, "secret123");
    expect((await fetch(`${url}/admin/reports`)).status).toBe(401);
    expect((await fetch(`${url}/admin/reports`, { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
    a.send({ t: "report", seat: 1 });
    // A key with symbols works URL-encoded in ?key= (for browsers) as well as in the header.
    server!.close();
    const odd = "p@ss$w0rd&x=1#!";
    const url2 = await serve(lobby, odd);
    expect((await fetch(`${url2}/admin/reports?key=${encodeURIComponent(odd)}`)).status).toBe(200);
    expect((await fetch(`${url2}/admin/reports`, { headers: { authorization: `Bearer ${odd}` } })).status).toBe(200);
    const bad = await fetch(`${url2}/admin/reports?key=wrong`);
    expect(bad.status).toBe(401);
    expect(await bad.json()).toMatchObject({ sent: "5 characters", expected: `${odd.length} characters` });
    // A proxy's Basic auth header doesn't hide ?key=.
    expect((await fetch(`${url2}/admin/reports?key=${encodeURIComponent(odd)}`, { headers: { authorization: "Basic eDp5" } })).status).toBe(200);
    server!.close();
    // Quotes and a trailing newline around the server's key (from a .env file) are ignored.
    const url3 = await serve(lobby, `'abc123def456'\n`);
    expect((await fetch(`${url3}/admin/reports?key=abc123def456`)).status).toBe(200);
    expect((await fetch(`${url3}/admin/reports?key=%20abc123def456%20`)).status).toBe(200);
    server!.close();
    url = await serve(lobby, "secret123");
    const auth = { authorization: "Bearer secret123" };
    const body = await (await fetch(`${url}/admin/reports`, { headers: auth })).json();
    expect(body.players[0]).toMatchObject({ token: B, names: ["RUDE"], count: 1, reporters: 1, banned: false });
    const ban = await fetch(`${url}/admin/ban?token=${B}`, { method: "POST", headers: auth });
    expect(ban.status).toBe(200);
    expect(lobby.moderation.isBanned(B)).toBe(true);
    expect(a.last("room")!.seats[1]!.name).toBe("PLAYER");
    await fetch(`${url}/admin/unban?token=${B}`, { method: "POST", headers: auth });
    expect(lobby.moderation.isBanned(B)).toBe(false);
    a.s.leave();
  });
});
