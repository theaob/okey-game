import { describe, expect, it } from "vitest";
import { awardRound, normalizeProfile, rackSkinOf, buyItem, claimDaily, dailyWait, equipItem, levelFor, newProfile, owns, spendOnGift, xpForLevel } from "./economy";

describe("economy", () => {
  it("starts with free items equipped and some coins", () => {
    const p = newProfile();
    expect(owns(p, "tile.classic")).toBe(true);
    expect(owns(p, "tile.gold")).toBe(false);
    expect(p.coins).toBe(100);
  });
  it("levels up with XP", () => {
    expect(levelFor(0)).toBe(1);
    expect(levelFor(xpForLevel(3))).toBe(3);
    expect(levelFor(xpForLevel(3) - 1)).toBe(2);
  });
  it("unlocks by level and wins without buying", () => {
    const p = newProfile();
    expect(equipItem(p, "table.navy").ok).toBe(false);
    p.xp = xpForLevel(2);
    expect(equipItem(p, "table.navy").ok).toBe(true);
    expect(p.equipped.table).toBe("table.navy");
    p.wins = 10;
    expect(owns(p, "table.crimson")).toBe(true);
    expect(buyItem(p, "table.crimson").ok).toBe(false);
  });
  it("buys coin items once and refuses when short", () => {
    const p = newProfile();
    expect(buyItem(p, "tile.sakura")).toEqual({ ok: false, error: "not enough coins" });
    p.coins = 350;
    expect(buyItem(p, "tile.sakura").ok).toBe(true);
    expect(p.coins).toBe(50);
    expect(buyItem(p, "tile.sakura").ok).toBe(false);
    expect(equipItem(p, "tile.sakura").ok).toBe(true);
  });
  it("charges for gifts", () => {
    const p = newProfile();
    expect(spendOnGift(p, "trophy").ok).toBe(false);
    expect(spendOnGift(p, "tea").ok).toBe(true);
    expect(p.coins).toBe(90);
  });
  it("gives the daily bonus once per cooldown", () => {
    const p = newProfile();
    expect(claimDaily(p, 1e12).ok).toBe(true);
    expect(claimDaily(p, 1e12 + 1000).ok).toBe(false);
    expect(p.coins).toBe(150);
  });
  it("awards round rewards", () => {
    const p = newProfile();
    awardRound(p, "online", true);
    expect(p).toMatchObject({ rounds: 1, wins: 1, xp: 35, coins: 125 });
  });
  it("sells rack skins and starts everyone on classic wood", () => {
    const p = newProfile();
    expect(p.equipped.rack).toBe("rack.classic");
    expect(owns(p, "rack.gold")).toBe(false);
    p.coins = 1600;
    expect(buyItem(p, "rack.gold").ok).toBe(true);
    expect(equipItem(p, "rack.gold").ok).toBe(true);
    expect(rackSkinOf(p)).toBe("rack.gold");
    expect(p.coins).toBe(100);
  });
  it("upgrades profiles saved before racks existed", () => {
    const old = { coins: 7, owned: ["tile.classic", "tile.gold"], equipped: { tile: "tile.gold", table: "table.green" } };
    const p = normalizeProfile(old as never);
    expect(p.coins).toBe(7);
    expect(p.equipped).toEqual({ tile: "tile.gold", table: "table.green", rack: "rack.classic" });
    expect(p.owned).toContain("rack.classic");
    expect(p.owned).toContain("tile.gold");
    expect(rackSkinOf({ ...p, equipped: { ...p.equipped, rack: "rack.bogus" } })).toBe("rack.classic");
  });
});

describe("daily bonus wait", () => {
  it("is ready at first, then counts down to the next claim", () => {
    const p = newProfile();
    const now = 1_800_000_000_000;
    expect(dailyWait(p, now)).toBe(0);
    claimDaily(p, now);
    const wait = dailyWait(p, now);
    expect(wait).toBeGreaterThan(0);
    expect(claimDaily(p, now + wait - 1).ok).toBe(false);
    expect(claimDaily(p, now + wait).ok).toBe(true);
  });
});
