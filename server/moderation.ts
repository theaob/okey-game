import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface Report {
  at: string;
  room: string;
  reason: string;
  reporter: { token: string; name: string };
  reported: { token: string; name: string };
}

/** Most reports one player may file per day, so the log can't be flooded. */
export const REPORTS_PER_DAY = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Player reports and name bans. Reports are appended to reports.jsonl (one JSON
 * object per line) so they survive restarts and can be read with any tool.
 * A banned player's nickname is replaced with "PLAYER" whatever they type.
 */
export class ModerationStore {
  private reports: Report[] = [];
  private bans = new Set<string>();
  private recent = new Map<string, number[]>();

  constructor(private dir: string | null = null, private now: () => number = Date.now) {
    if (!dir) return;
    const r = join(dir, "reports.jsonl");
    if (existsSync(r))
      for (const line of readFileSync(r, "utf8").split("\n"))
        if (line.trim())
          try {
            this.reports.push(JSON.parse(line) as Report);
          } catch {
            /* skip a torn line */
          }
    const b = join(dir, "name-bans.json");
    if (existsSync(b)) for (const t of JSON.parse(readFileSync(b, "utf8")) as string[]) this.bans.add(t);
  }

  static fromEnv(): ModerationStore {
    const dir = process.env.DATA_DIR;
    if (!dir) return new ModerationStore(null);
    mkdirSync(dir, { recursive: true });
    return new ModerationStore(dir);
  }

  /** Files a report. Returns an error for duplicates and floods. */
  report(r: Omit<Report, "at">): string | null {
    const t = this.now();
    const mine = (this.recent.get(r.reporter.token) ?? []).filter((x) => t - x < DAY_MS);
    if (mine.length >= REPORTS_PER_DAY) return "too many reports today";
    const dup = this.reports.some(
      (x) => x.reporter.token === r.reporter.token && x.reported.token === r.reported.token && x.reported.name === r.reported.name,
    );
    // A repeat counts as done, so the reporter just sees "reported" again.
    if (dup) return null;
    mine.push(t);
    this.recent.set(r.reporter.token, mine);
    const rec: Report = { at: new Date(t).toISOString(), ...r };
    this.reports.push(rec);
    if (this.dir) appendFileSync(join(this.dir, "reports.jsonl"), JSON.stringify(rec) + "\n");
    console.log(`report: ${r.reporter.name} reported ${r.reported.name} (${r.reported.token}) in ${r.room}`);
    return null;
  }

  list(): Report[] {
    return [...this.reports];
  }

  /** Reports grouped by reported player, most reported first: what an admin reviews. */
  summary() {
    const by = new Map<string, { token: string; names: string[]; count: number; reporters: number; last: string; banned: boolean }>();
    const who = new Map<string, Set<string>>();
    for (const r of this.reports) {
      const k = r.reported.token;
      const e = by.get(k) ?? { token: k, names: [], count: 0, reporters: 0, last: r.at, banned: this.bans.has(k) };
      e.count++;
      if (!e.names.includes(r.reported.name)) e.names.push(r.reported.name);
      if (r.at > e.last) e.last = r.at;
      const s = who.get(k) ?? new Set();
      s.add(r.reporter.token);
      who.set(k, s);
      e.reporters = s.size;
      by.set(k, e);
    }
    return [...by.values()].sort((a, b) => b.reporters - a.reporters || b.count - a.count);
  }

  isBanned(token: string): boolean {
    return this.bans.has(token);
  }

  setBanned(token: string, banned: boolean): void {
    if (banned) this.bans.add(token);
    else this.bans.delete(token);
    if (!this.dir) return;
    const f = join(this.dir, "name-bans.json");
    writeFileSync(`${f}.tmp`, JSON.stringify([...this.bans]));
    renameSync(`${f}.tmp`, f);
  }
}
