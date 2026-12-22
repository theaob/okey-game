import { randomBytes } from "node:crypto";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { type WebSocket, WebSocketServer } from "ws";
import { clean, handleAdmin } from "./admin";
import { verifierFromEnv } from "./billing";
import { ModerationStore } from "./moderation";
import { playGamesFromEnv } from "./playGames";
import { handlePrivacy } from "./privacy";
import { ProfileStore } from "./profiles";
import { Lobby, Session, realTimers } from "./rooms";

const PING_MS = 25_000;
const PORT = Number(process.env.PORT ?? 8787);
const store = ProfileStore.fromEnv();
const lobby = new Lobby(realTimers, store, verifierFromEnv(), ModerationStore.fromEnv(), playGamesFromEnv());
const ADMIN_TOKEN = clean(process.env.ADMIN_TOKEN ?? "") || undefined;
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, () => {
    store.close();
    process.exit(0);
  });

const http = createServer((req, res) => {
  try {
    serve(req, res);
  } catch (e) {
    // A malformed URL must not take the games down with it.
    console.error("http error:", e);
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});

function serve(req: IncomingMessage, res: ServerResponse) {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, rooms: lobby.rooms.size }));
    return;
  }
  if (handlePrivacy(req.url, res)) return;
  if (handleAdmin(lobby, ADMIN_TOKEN, req, res)) return;
  res.writeHead(404).end();
}

/** Sockets heard from since the last ping. */
const alive = new Set<WebSocket>();
const wss = new WebSocketServer({ server: http, maxPayload: 16 * 1024 });
wss.on("connection", (ws) => {
  const session = new Session(lobby, { send: (m) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m)) }, () =>
    randomBytes(12).toString("hex"),
  );
  // Without a listener, a bad frame or an oversized message would crash the server.
  ws.on("error", (e) => console.log(`socket error: ${e.message}`));
  ws.on("message", (data) => session.receive(String(data)));
  ws.on("close", () => {
    alive.delete(ws);
    session.leave();
  });
  alive.add(ws);
  ws.on("pong", () => alive.add(ws));
});

// Phones vanish without closing their socket (lost signal, killed app). Ping everyone, and
// drop whoever missed the last ping so a bot covers for them. It also keeps proxies from
// closing quiet connections.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.delete(ws)) ws.terminate();
    else ws.ping();
  }
}, PING_MS);

http.listen(PORT, () => {
  console.log(`okey server listening on :${PORT}`);
  console.log(ADMIN_TOKEN ? `admin endpoints on (key is ${ADMIN_TOKEN.length} characters)` : "admin endpoints off: ADMIN_TOKEN not set");
});
