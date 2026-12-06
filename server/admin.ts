import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Lobby } from "./rooms";

/**
 * Admin endpoints for reviewing reports, enabled only when ADMIN_TOKEN is set.
 * Send it as "Authorization: Bearer <ADMIN_TOKEN>", or as ?key=<ADMIN_TOKEN> so a
 * browser can open the report list (URL-encode the key if it has symbols).
 *   GET  /admin/reports            reported players (most reported first) and every report
 *   POST /admin/ban?token=<id>     replace that player's nickname with PLAYER, now and later
 *   POST /admin/unban?token=<id>   let them pick their own name again
 * Returns false when the request isn't an admin one.
 */
export function handleAdmin(lobby: Lobby, adminToken: string | undefined, req: IncomingMessage, res: ServerResponse): boolean {
  const url = new URL(req.url ?? "/", "http://x");
  if (!url.pathname.startsWith("/admin/")) return false;
  const json = (code: number, body: unknown) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(body, null, 2));
  };
  if (!adminToken) return json(503, { error: "admin is off: ADMIN_TOKEN is not set on the server" }), true;
  const header = String(req.headers.authorization ?? "");
  const given = header.startsWith("Bearer ") ? header.slice(7) : (url.searchParams.get("key") ?? "");
  if (!same(given, adminToken)) return json(401, { error: "wrong admin key" }), true;

  if (req.method === "GET" && url.pathname === "/admin/reports")
    return json(200, { players: lobby.moderation.summary(), reports: lobby.moderation.list() }), true;
  if (req.method === "POST" && (url.pathname === "/admin/ban" || url.pathname === "/admin/unban")) {
    const token = url.searchParams.get("token") ?? "";
    if (!/^[a-z0-9]{16,40}$/.test(token)) return json(400, { error: "bad token" }), true;
    const banned = url.pathname === "/admin/ban";
    lobby.banName(token, banned);
    return json(200, { ok: true, token, banned }), true;
  }
  return json(404, { error: "no such admin page; try GET /admin/reports" }), true;
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
