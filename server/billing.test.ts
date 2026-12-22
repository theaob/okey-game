import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GooglePlayVerifier } from "./billing";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const account = { client_email: "x@example.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) as string };

/** Google answers the sign-in, then this for the purchase lookup. */
function google(status: number, body: object = {}) {
  vi.stubGlobal("fetch", async (url: string) =>
    url.includes("oauth2")
      ? new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }))
      : new Response(JSON.stringify(body), { status }),
  );
  return new GooglePlayVerifier(account, "com.example").verify("coins_500", "token");
}

describe("Google Play checks", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts paid purchases and rejects cancelled or unknown ones", async () => {
    expect(await google(200, { purchaseState: 0 })).toBe(true);
    expect(await google(200, { purchaseState: 1 })).toBe(false);
    expect(await google(404)).toBe(false);
  });

  it("throws while the answer may still change, so the purchase is kept", async () => {
    await expect(google(200, { purchaseState: 2 })).rejects.toThrow(/pending/);
    await expect(google(401)).rejects.toThrow();
    await expect(google(503)).rejects.toThrow();
  });
});
