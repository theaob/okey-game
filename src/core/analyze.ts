import { meldValue } from "./meld";
import { Face, Tile, faceOf, isWild } from "./tile";

/** A candidate meld as face keys; null means a wild fills that slot. */
interface Candidate {
  keys: (string | null)[];
  value: number;
}

const keyOf = (f: Face) => `${f.color}-${f.value}`;

export interface Plan {
  melds: Tile[][];
  value: number;
  leftovers: Tile[];
}

/**
 * Find the disjoint melds that give the most points from a rack, or with most = "tiles"
 * the ones that use the most tiles (points only break ties), which is what classic needs.
 * Exhaustive search, branching on the lowest remaining tile, which stays
 * fast for 22-tile racks.
 */
export function bestMelds(rack: Tile[], okey: Face, most: "points" | "tiles" = "points"): Plan {
  const wilds = rack.filter((t) => isWild(t, okey));
  const byKey = new Map<string, Tile[]>();
  for (const t of rack) {
    if (isWild(t, okey)) continue;
    const k = keyOf(faceOf(t, okey));
    byKey.set(k, [...(byKey.get(k) ?? []), t]);
  }
  const has = (c: number, v: number) => byKey.has(`${c}-${v}`);
  const cands: Candidate[] = [];

  // Sets: 2+ real colors of one value, wilds fill to 3 or 4.
  for (let v = 1; v <= 13; v++) {
    const colors = [0, 1, 2, 3].filter((c) => has(c, v));
    for (let mask = 1; mask < 1 << colors.length; mask++) {
      const chosen = colors.filter((_, i) => mask & (1 << i));
      if (chosen.length < 2) continue;
      for (let size = Math.max(3, chosen.length); size <= 4; size++) {
        const need = size - chosen.length;
        if (need > wilds.length) continue;
        cands.push({ keys: [...chosen.map((c) => `${c}-${v}`), ...Array(need).fill(null)], value: v * size });
      }
    }
  }
  // Runs: per color, any window of 3..13 with at least 2 real tiles.
  for (let c = 0; c < 4; c++) {
    for (let s = 1; s <= 12; s++) {
      for (let len = 3; s + len - 1 <= 14; len++) {
        const keys: (string | null)[] = [];
        let need = 0;
        for (let i = 0; i < len; i++) {
          const v = s + i === 14 ? 1 : s + i;
          if (has(c, v)) keys.push(`${c}-${v}`);
          else {
            keys.push(null);
            need++;
          }
        }
        if (need > wilds.length || len - need < 2) continue;
        let value = 0;
        for (let i = 0; i < len; i++) value += s + i === 14 ? 11 : s + i;
        cands.push({ keys, value });
      }
    }
  }

  const counts = new Map<string, number>();
  for (const [k, ts] of byKey) counts.set(k, ts.length);
  const order = [...byKey.keys()].sort();
  const byFirstKey = new Map<string, Candidate[]>();
  for (const cand of cands) {
    for (const k of cand.keys) {
      if (k === null) continue;
      byFirstKey.set(k, [...(byFirstKey.get(k) ?? []), cand]);
    }
  }

  let best: Candidate[] = [];
  let bestValue = 0;
  const chosen: Candidate[] = [];
  let wildsLeft = wilds.length;
  let budget = 200000; // safety cap on search nodes

  const worth = (c: Candidate) => c.value + (most === "tiles" ? c.keys.length * 1000 : 0);
  const dfs = (idx: number, value: number) => {
    if (--budget < 0) return;
    while (idx < order.length && counts.get(order[idx]!)! === 0) idx++;
    if (value > bestValue) {
      bestValue = value;
      best = [...chosen];
    }
    if (idx >= order.length) return;
    const k = order[idx]!;
    for (const cand of byFirstKey.get(k) ?? []) {
      const need = cand.keys.filter((x) => x === null).length;
      if (need > wildsLeft) continue;
      if (!cand.keys.every((x) => x === null || counts.get(x)! > 0)) continue;
      for (const x of cand.keys) if (x) counts.set(x, counts.get(x)! - 1);
      wildsLeft -= need;
      chosen.push(cand);
      dfs(idx, value + worth(cand));
      chosen.pop();
      wildsLeft += need;
      for (const x of cand.keys) if (x) counts.set(x, counts.get(x)! + 1);
    }
    // Leave one copy of k unused.
    counts.set(k, counts.get(k)! - 1);
    dfs(idx, value);
    counts.set(k, counts.get(k)! + 1);
  };
  dfs(0, 0);

  // Turn the chosen candidates into concrete tiles.
  const pool = new Map([...byKey].map(([k, ts]) => [k, [...ts]]));
  const wildPool = [...wilds];
  const melds = best.map((cand) => cand.keys.map((k) => (k ? pool.get(k)!.pop()! : wildPool.pop()!)));
  const used = new Set(melds.flat());
  return {
    melds: melds.filter((m) => meldValue(m, okey) >= 0),
    value: best.reduce((s, c) => s + c.value, 0),
    leftovers: rack.filter((t) => !used.has(t)),
  };
}

/** Disjoint pairs available (identical tiles, or a tile plus a wild). */
export function bestPairs(rack: Tile[], okey: Face): Tile[][] {
  const wilds = rack.filter((t) => isWild(t, okey));
  const byKey = new Map<string, Tile[]>();
  for (const t of rack) {
    if (isWild(t, okey)) continue;
    const k = keyOf(faceOf(t, okey));
    byKey.set(k, [...(byKey.get(k) ?? []), t]);
  }
  const pairs: Tile[][] = [];
  const singles: Tile[] = [];
  for (const ts of byKey.values()) {
    while (ts.length >= 2) pairs.push([ts.pop()!, ts.pop()!]);
    singles.push(...ts);
  }
  singles.sort((a, b) => faceOf(b, okey).value - faceOf(a, okey).value);
  while (wilds.length && singles.length) pairs.push([singles.shift()!, wilds.pop()!]);
  return pairs;
}
