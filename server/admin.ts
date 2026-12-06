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
  adminToken = clean(adminToken ?? "");
  if (!adminToken) return json(503, { error: "admin is off: ADMIN_TOKEN is not set on the server" }), true;
  // Either way of sending the key works; a proxy's own Authorization header must not hide ?key=.
  const header = String(req.headers.authorization ?? "");
  const fromHeader = /^bearer /i.test(header) ? clean(header.slice(7)) : "";
  const fromQuery = clean(url.searchParams.get("key") ?? "");
  if (!same(fromHeader, adminToken) && !same(fromQuery, adminToken)) {
    const sent = fromQuery || fromHeader;
    // Lengths only, never the keys: enough to spot a cut-off or quoted key.
    console.log(`admin: wrong key (sent ${sent.length} characters, expected ${adminToken.length})`);
    return json(401, {
      error: "wrong admin key",
      sent: sent ? `${sent.length} characters` : "no key (add ?key=... to the URL)",
      expected: `${adminToken.length} characters`,
    }), true;
  }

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

/** Drops whitespace and one pair of wrapping quotes, which .env files and copy-paste often add. */
export function clean(k: string): string {
  const t = k.trim();
  return /^(['"]).*\1$/.test(t) && t.length >= 2 ? t.slice(1, -1).trim() : t;
}

function same(a: string, b: string): boolean {
  if (!a) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
