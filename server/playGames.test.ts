import { afterEach, describe, expect, it, vi } from "vitest";
import { GooglePlayGames } from "./playGames";

function google(tokenStatus: number, playerStatus: number, player: object = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return url.includes("oauth2")
      ? new Response(JSON.stringify({ access_token: "tok" }), { status: tokenStatus })
      : new Response(JSON.stringify(player), { status: playerStatus });
  });
  return calls;
}

describe("asking Google who a Play Games code belongs to", () => {
  afterEach(() => vi.unstubAllGlobals());
  const games = new GooglePlayGames("id", "secret");

  it("returns the player behind the code", async () => {
    const calls = google(200, 200, { playerId: "g123" });
    expect(await games.playerId("abc")).toBe("g123");
    const body = calls[0]!.init.body as URLSearchParams;
    expect(body.get("code")).toBe("abc");
    expect(body.get("redirect_uri")).toBe("");
    expect(calls[1]!.init.headers).toEqual({ authorization: "Bearer tok" });
  });

  it("throws for refused codes, failed lookups and missing IDs", async () => {
    google(400, 200);
    await expect(games.playerId("abc")).rejects.toThrow(/400/);
    google(200, 403);
    await expect(games.playerId("abc")).rejects.toThrow(/403/);
    google(200, 200);
    await expect(games.playerId("abc")).rejects.toThrow(/no player ID/);
    await expect(games.playerId("")).rejects.toThrow();
  });
});
