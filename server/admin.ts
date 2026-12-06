import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Lobby } from "./rooms";

/**
 * Admin endpoints for reviewing reports, enabled only when ADMIN_TOKEN is set.
 * Send it as "Authorization: Bearer <ADMIN_TOKEN>".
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
  if (!adminToken) return json(404, { error: "not found" }), true;
  const got = Buffer.from(String(req.headers.authorization ?? ""));
  const want = Buffer.from(`Bearer ${adminToken}`);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return json(401, { error: "unauthorized" }), true;

  if (req.method === "GET" && url.pathname === "/admin/reports")
    return json(200, { players: lobby.moderation.summary(), reports: lobby.moderation.list() }), true;
  if (req.method === "POST" && (url.pathname === "/admin/ban" || url.pathname === "/admin/unban")) {
    const token = url.searchParams.get("token") ?? "";
    if (!/^[a-z0-9]{16,40}$/.test(token)) return json(400, { error: "bad token" }), true;
    const banned = url.pathname === "/admin/ban";
    lobby.banName(token, banned);
    return json(200, { ok: true, token, banned }), true;
  }
  return json(404, { error: "not found" }), true;
}
