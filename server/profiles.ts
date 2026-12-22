import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Profile, newProfile, normalizeProfile } from "../src/core/economy";

/** No I, O, 0 or 1: these get read and typed by people. */
export const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RECOVERY_LEN = 12;

/**
 * Player profiles keyed by device token. Kept in memory and flushed to a JSON
 * file. Fine for a first launch; move to a database before it gets big.
 */
export class ProfileStore {
  private profiles = new Map<string, Profile>();
  private usedPurchaseTokens = new Set<string>();
  /** Recovery code per player token, and the way back. */
  private recovery = new Map<string, string>();
  private byRecovery = new Map<string, string>();
  private dirty = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private file: string | null = null) {
    if (file && existsSync(file)) {
      const data = JSON.parse(readFileSync(file, "utf8")) as { profiles: Record<string, Profile>; used: string[]; recovery?: Record<string, string> };
      for (const [k, v] of Object.entries(data.profiles)) this.profiles.set(k, normalizeProfile(v));
      for (const [k, c] of Object.entries(data.recovery ?? {})) this.setRecovery(k, c);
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
   * A code the player can write down and type in after a reinstall. It is as good as
   * a password (12 random characters, about 60 bits) and stays the same once made.
   */
  recoveryCode(token: string): string {
    let code = this.recovery.get(token);
    if (!code) {
      do code = Array.from({ length: RECOVERY_LEN }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
      while (this.byRecovery.has(code));
      this.get(token);
      this.setRecovery(token, code);
      // The player is about to rely on it, so don't wait for the next save.
      this.dirty = true;
      this.flush();
    }
    return code.match(/.{4}/g)!.join("-");
  }

  /** The player behind a recovery code, however it was typed. */
  tokenForRecovery(code: string): string | undefined {
    return this.byRecovery.get(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));
  }

  private setRecovery(token: string, code: string): void {
    this.recovery.set(token, code);
    this.byRecovery.set(code, token);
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
    writeFileSync(tmp, JSON.stringify({ profiles: Object.fromEntries(this.profiles), used: [...this.usedPurchaseTokens], recovery: Object.fromEntries(this.recovery) }));
    renameSync(tmp, this.file);
    this.dirty = false;
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.flush();
  }
}
