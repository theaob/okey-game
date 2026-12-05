/**
 * Smoke test against a live room server: health check, then create a room over WebSocket.
 * Usage: npx tsx server/smoke.ts wss://okey.example.com
 */
import WebSocket from "ws";
import type { ClientMsg, ServerMsg } from "../src/net/protocol";

const url = process.argv[2] ?? process.env.VITE_SERVER_URL;
if (!url) throw new Error("usage: smoke.ts <wss://host>");

const health = url.replace(/^ws/, "http").replace(/\/$/, "") + "/health";
const res = await fetch(health);
console.log(`GET ${health} -> ${res.status} ${(await res.text()).slice(0, 80)}`);
if (!res.ok) process.exit(1);

const ws = new WebSocket(url);
const send = (m: ClientMsg) => ws.send(JSON.stringify(m));
const timer = setTimeout(() => {
  console.error("timed out waiting for a room");
  process.exit(1);
}, 20_000);
ws.on("open", () => {
  console.log(`connected to ${url}`);
  send({ t: "hello", token: "smoketestprobe000", name: "Smoke" });
  send({ t: "create" });
});
ws.on("message", (data) => {
  const m = JSON.parse(String(data)) as ServerMsg;
  if (m.t === "error") {
    console.error("server error:", m.msg);
    process.exit(1);
  }
  if (m.t === "room") {
    console.log(`room created: ${m.code} (seat ${m.you})`);
    send({ t: "leave" });
    clearTimeout(timer);
    setTimeout(() => {
      ws.close();
      process.exit(0);
    }, 300);
  }
});
ws.on("error", (e) => {
  console.error("websocket error:", e.message);
  process.exit(1);
});
