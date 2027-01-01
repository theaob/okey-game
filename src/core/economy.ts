/** Cosmetics, gifts, coin packs and progression rules. Everything is cosmetic. */

export type ItemKind = "tile" | "table" | "rack";

export interface Unlock {
  level?: number;
  wins?: number;
  coins?: number;
}

export interface CosmeticItem {
  id: string;
  kind: ItemKind;
  name: string;
  unlock: Unlock;
}

export const COSMETICS: CosmeticItem[] = [
  { id: "tile.classic", kind: "tile", name: "Classic", unlock: {} },
  { id: "tile.mint", kind: "tile", name: "Mint", unlock: { level: 3 } },
  { id: "tile.night", kind: "tile", name: "Night", unlock: { level: 6 } },
  { id: "tile.sakura", kind: "tile", name: "Sakura", unlock: { coins: 300 } },
  { id: "tile.gold", kind: "tile", name: "Gold", unlock: { coins: 1500 } },
  { id: "table.green", kind: "table", name: "Green felt", unlock: {} },
  { id: "table.navy", kind: "table", name: "Navy felt", unlock: { level: 2 } },
  { id: "table.crimson", kind: "table", name: "Crimson", unlock: { wins: 10 } },
  { id: "table.violet", kind: "table", name: "Violet", unlock: { coins: 400 } },
  { id: "table.walnut", kind: "table", name: "Walnut", unlock: { coins: 1000 } },
  { id: "rack.classic", kind: "rack", name: "Classic wood", unlock: {} },
  { id: "rack.walnut", kind: "rack", name: "Dark walnut", unlock: { coins: 250 } },
  { id: "rack.ivory", kind: "rack", name: "Ivory inlay", unlock: { coins: 600 } },
  { id: "rack.midnight", kind: "rack", name: "Midnight lacquer", unlock: { coins: 900 } },
  { id: "rack.gold", kind: "rack", name: "Gold trim", unlock: { coins: 1500 } },
];

export const DEFAULT_EQUIPPED = { tile: "tile.classic", table: "table.green", rack: "rack.classic" } as const;

export interface Gift {
  id: string;
  name: string;
  price: number;
}

export const GIFTS: Gift[] = [
  { id: "tea", name: "Tea", price: 10 },
  { id: "simit", name: "Simit", price: 25 },
  { id: "hookah", name: "Hookah", price: 40 },
  { id: "rose", name: "Rose", price: 60 },
  { id: "trophy", name: "Trophy", price: 250 },
];

/** A gifted hookah is good for this many puffs; another one adds as many again. */
export const HOOKAH_PUFFS = 10;

/** Google Play one-time consumable products. Prices are set in the Play Console. */
export const COIN_PACKS = [
  { productId: "coins_500", coins: 500 },
  { productId: "coins_1200", coins: 1200 },
  { productId: "coins_3000", coins: 3000 },
] as const;

export const REWARDS = {
  online: { round: { xp: 10, coins: 5 }, win: { xp: 25, coins: 20 } },
  solo: { round: { xp: 10, coins: 2 }, win: { xp: 25, coins: 8 } },
  daily: 50,
  dailyCooldownMs: 20 * 60 * 60 * 1000,
  soloCooldownMs: 60 * 1000,
} as const;

export interface Profile {
  coins: number;
  xp: number;
  wins: number;
  rounds: number;
  owned: string[];
  equipped: { tile: string; table: string; rack: string };
  lastDaily: number;
  lastSolo: number;
}

export function newProfile(): Profile {
  return {
    coins: 100,
    xp: 0,
    wins: 0,
    rounds: 0,
    owned: COSMETICS.filter((c) => !c.unlock.coins && !c.unlock.level && !c.unlock.wins).map((c) => c.id),
    equipped: { ...DEFAULT_EQUIPPED },
    lastDaily: 0,
    lastSolo: 0,
  };
}

/** A profile nobody has played, spent or bought coins on: at most the daily bonus claimed. */
export function isFresh(p: Profile): boolean {
  const base = newProfile();
  return p.rounds === 0 && p.coins <= base.coins + REWARDS.daily && p.owned.length <= base.owned.length && p.coins >= base.coins;
}

/**
 * Fill in fields added since a profile was saved (e.g. the rack slot), so old
 * profiles on the server or in localStorage keep working.
 */
export function normalizeProfile(saved: Partial<Profile> | null | undefined): Profile {
  const base = newProfile();
  if (!saved) return base;
  const p: Profile = { ...base, ...saved, equipped: { ...base.equipped, ...(saved.equipped ?? {}) } };
  p.owned = [...new Set([...base.owned, ...(saved.owned ?? [])])];
  return p;
}

/** A seat's rack skin, safe to draw: unknown ids fall back to classic wood. */
export function rackSkinOf(p: Profile | null | undefined): string {
  const id = p?.equipped.rack;
  return id && COSMETICS.some((c) => c.kind === "rack" && c.id === id) ? id : DEFAULT_EQUIPPED.rack;
}

/** Level 1 at 0 XP; each level needs a bit more than the last. */
export function levelFor(xp: number): number {
  return Math.floor(Math.sqrt(xp / 50)) + 1;
}

export function xpForLevel(level: number): number {
  return (level - 1) ** 2 * 50;
}

/** Whether a progression unlock (level/wins) is met. Coin items need buying. */
export function isEarned(p: Profile, item: CosmeticItem): boolean {
  if (item.unlock.coins) return false;
  return levelFor(p.xp) >= (item.unlock.level ?? 0) && p.wins >= (item.unlock.wins ?? 0);
}

export function owns(p: Profile, id: string): boolean {
  const item = COSMETICS.find((c) => c.id === id);
  return !!item && (p.owned.includes(id) || isEarned(p, item));
}

export type EconResult = { ok: true } | { ok: false; error: string };
const fail = (error: string): EconResult => ({ ok: false, error });

export function buyItem(p: Profile, id: string): EconResult {
  const item = COSMETICS.find((c) => c.id === id);
  if (!item) return fail("no such item");
  if (owns(p, id)) return fail("already owned");
  const price = item.unlock.coins;
  if (!price) return fail("earn this by playing");
  if (p.coins < price) return fail("not enough coins");
  p.coins -= price;
  p.owned.push(id);
  return { ok: true };
}

export function equipItem(p: Profile, id: string): EconResult {
  const item = COSMETICS.find((c) => c.id === id);
  if (!item) return fail("no such item");
  if (!owns(p, id)) return fail("locked");
  p.equipped[item.kind] = id;
  return { ok: true };
}

export function spendOnGift(p: Profile, giftId: string): EconResult {
  const g = GIFTS.find((x) => x.id === giftId);
  if (!g) return fail("no such gift");
  if (p.coins < g.price) return fail("not enough coins");
  p.coins -= g.price;
  return { ok: true };
}

export function claimDaily(p: Profile, now: number): EconResult {
  if (dailyWait(p, now) > 0) return fail("come back later");
  p.lastDaily = now;
  p.coins += REWARDS.daily;
  return { ok: true };
}

/** Milliseconds until the daily bonus can be claimed again; 0 when it's ready. */
export function dailyWait(p: Profile, now: number): number {
  return Math.max(0, p.lastDaily + REWARDS.dailyCooldownMs - now);
}

export function awardRound(p: Profile, kind: "online" | "solo", won: boolean): void {
  const r = REWARDS[kind];
  p.rounds++;
  p.xp += r.round.xp;
  p.coins += r.round.coins;
  if (won) {
    p.wins++;
    p.xp += r.win.xp;
    p.coins += r.win.coins;
  }
}
