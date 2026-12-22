import { createSign } from "node:crypto";

/**
 * Checks that a Google Play purchase token is real and paid for. False means it
 * never will be, and the client forgets it; anything that may still work out
 * (payment pending, Google unreachable, server not set up) throws instead, so the
 * client keeps the purchase and tries again.
 */
export interface PurchaseVerifier {
  verify(productId: string, purchaseToken: string): Promise<boolean>;
}

/** Accepts tokens starting with "test-". Only for development (ALLOW_TEST_PURCHASES=1). */
export const testVerifier: PurchaseVerifier = {
  verify: async (_productId, token) => token.startsWith("test-"),
};

export const noVerifier: PurchaseVerifier = {
  verify: async () => {
    throw new Error("purchase checks are not set up (GOOGLE_SERVICE_ACCOUNT_JSON)");
  },
};

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

/**
 * Google Play Developer API verification with a service account
 * (GOOGLE_SERVICE_ACCOUNT_JSON) that has access to the app in Play Console.
 */
export class GooglePlayVerifier implements PurchaseVerifier {
  private accessToken = "";
  private expires = 0;

  constructor(private account: ServiceAccount, private packageName: string) {}

  private async token(): Promise<string> {
    if (this.accessToken && Date.now() < this.expires - 60_000) return this.accessToken;
    const now = Math.floor(Date.now() / 1000);
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
      iss: this.account.client_email,
      scope: "https://www.googleapis.com/auth/androidpublisher",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })}`;
    const sig = createSign("RSA-SHA256").update(unsigned).sign(this.account.private_key, "base64url");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
    });
    if (!res.ok) throw new Error(`google auth failed: ${res.status}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    this.accessToken = j.access_token;
    this.expires = Date.now() + j.expires_in * 1000;
    return this.accessToken;
  }

  async verify(productId: string, purchaseToken: string): Promise<boolean> {
    const url =
      `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(this.packageName)}` +
      `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`;
    const res = await fetch(url, { headers: { authorization: `Bearer ${await this.token()}` } });
    // Only these say the token itself is bad; 401, 403, 429 and 5xx are about us or Google.
    if ([400, 404, 410].includes(res.status)) return false;
    if (!res.ok) throw new Error(`google play answered ${res.status}`);
    const p = (await res.json()) as { purchaseState?: number };
    if (p.purchaseState === 2) throw new Error("payment still pending");
    return p.purchaseState === 0; // 0 = purchased, 1 = cancelled
  }
}

export function verifierFromEnv(): PurchaseVerifier {
  const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (json) return new GooglePlayVerifier(JSON.parse(json), process.env.ANDROID_PACKAGE ?? "com.onurbaykal.okey");
  if (process.env.ALLOW_TEST_PURCHASES === "1") return testVerifier;
  return noVerifier;
}
