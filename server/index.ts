import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { clean, handleAdmin } from "./admin";
import { verifierFromEnv } from "./billing";
import { ModerationStore } from "./moderation";
import { handlePrivacy } from "./privacy";
import { ProfileStore } from "./profiles";
import { Lobby, Session, realTimers } from "./rooms";

const PORT = Number(process.env.PORT ?? 8787);
const store = ProfileStore.fromEnv();
const lobby = new Lobby(realTimers, store, verifierFromEnv(), ModerationStore.fromEnv());
const ADMIN_TOKEN = clean(process.env.ADMIN_TOKEN ?? "") || undefined;
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, () => {
    store.close();
    process.exit(0);
  });

const http = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, rooms: lobby.rooms.size }));
    return;
  }
  if (handlePrivacy(req.url, res)) return;
  if (handleAdmin(lobby, ADMIN_TOKEN, req, res)) return;
  res.writeHead(404).end();
});

const wss = new WebSocketServer({ server: http, maxPayload: 16 * 1024 });
wss.on("connection", (ws) => {
  const session = new Session(lobby, { send: (m) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m)) }, () =>
    randomBytes(12).toString("hex"),
  );
  ws.on("message", (data) => session.receive(String(data)));
  ws.on("close", () => session.leave());
});

http.listen(PORT, () => {
  console.log(`okey server listening on :${PORT}`);
  console.log(ADMIN_TOKEN ? `admin endpoints on (key is ${ADMIN_TOKEN.length} characters)` : "admin endpoints off: ADMIN_TOKEN not set");
});
