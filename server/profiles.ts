import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Profile, newProfile, normalizeProfile } from "../src/core/economy";

/** No I, O, 0 or 1: these get read and typed by people. */
export const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Player profiles keyed by device token. Kept in memory and flushed to a JSON
 * file. Fine for a first launch; move to a database before it gets big.
 */
export class ProfileStore {
  private profiles = new Map<string, Profile>();
  private usedPurchaseTokens = new Set<string>();
  /** Google Play Games player ID to player token. */
  private google = new Map<string, string>();
  private dirty = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private file: string | null = null) {
    if (file && existsSync(file)) {
      const data = JSON.parse(readFileSync(file, "utf8")) as { profiles: Record<string, Profile>; used: string[]; google?: Record<string, string> };
      for (const [k, v] of Object.entries(data.profiles)) this.profiles.set(k, normalizeProfile(v));
      for (const [k, c] of Object.entries(data.google ?? {})) this.google.set(k, c);
      for (const t of data.used ?? []) this.usedPurchaseTokens.add(t);
    }
    if (file) this.timer = setInterval(() => this.flush(), 5000);
  }

  static fromEnv(): ProfileStore {
    const dir = process.env.DATA_DIR;
    if (!dir) return new ProfileStore(null);
    mkdirSync(dir, { recursive: true });
    return new ProfileStore(join(dir, "profiles.json"));
  }

  get(token: string): Profile {
    let p = this.profiles.get(token);
    if (!p) {
      p = newProfile();
      this.profiles.set(token, p);
      this.dirty = true;
    }
    return p;
  }

  touch(): void {
    this.dirty = true;
  }

  /**
   * Ties a Google Play Games player to this phone's profile and returns the token their
   * progress is kept under: this one, or an earlier one from before a reinstall. Null when
   * this profile already belongs to someone else's Google account.
   */
  linkGoogle(playerId: string, token: string): string | null {
    const saved = this.google.get(playerId);
    if (saved) return saved;
    // A phone passed on with the app still on it keeps its first owner's link.
    if ([...this.google.values()].includes(token)) return null;
    this.get(token);
    this.google.set(playerId, token);
    this.dirty = true;
    this.flush();
    return token;
  }

  /** Records a purchase token; false if it was already credited. */
  claimPurchaseToken(token: string): boolean {
    if (this.usedPurchaseTokens.has(token)) return false;
    this.usedPurchaseTokens.add(token);
    this.dirty = true;
    return true;
  }

  flush(): void {
    if (!this.file || !this.dirty) return;
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ profiles: Object.fromEntries(this.profiles), used: [...this.usedPurchaseTokens], google: Object.fromEntries(this.google) }));
    renameSync(tmp, this.file);
    this.dirty = false;
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.flush();
  }
}
