import { bestMelds, bestPairs } from "./analyze";
import { meldValue } from "./meld";
import { OPEN_PAIRS, OPEN_THRESHOLD, Okey101Round } from "./okey101";
import { Face, Tile, faceOf, isWild } from "./tile";

/** Plays one full turn for player p (draw, play, discard). */
export function playAiTurn(r: Okey101Round, p: number): void {
  if (r.phase === "draw") aiDraw(r, p);
  if (r.phase !== "discard") return;
  aiPlay(r, p);
  if (r.racks[p]!.length === 0) return;
  const t = chooseDiscard(r.racks[p]!, r.okey);
  r.discard(p, t);
}

function aiDraw(r: Okey101Round, p: number): void {
  const top = r.topDiscardFor(p);
  if (top && !isWild(top, r.okey)) {
    const rack = r.racks[p]!;
    if (!r.opened[p]) {
      const before = bestMelds(rack, r.okey);
      const after = bestMelds([...rack, top], r.okey);
      const uses = after.melds.some((m) => m.includes(top));
      if (before.value < OPEN_THRESHOLD && after.value >= OPEN_THRESHOLD && uses) {
        r.drawFromDiscard(p);
        return;
      }
    } else if (fitsTable(r, top) >= 0) {
      r.drawFromDiscard(p);
      return;
    }
  }
  r.drawFromPile(p);
}

function aiPlay(r: Okey101Round, p: number): void {
  const plan = bestMelds(r.racks[p]!, r.okey);
  if (!r.opened[p]) {
    if (plan.value >= OPEN_THRESHOLD) {
      // If every tile is in a meld, hold back the cheapest meld that keeps 101.
      if (plan.leftovers.length === 0) dropOneMeld(plan.melds, r.okey);
      r.open(p, plan.melds);
    }
    else {
      const pairs = bestPairs(r.racks[p]!, r.okey);
      if (pairs.length >= OPEN_PAIRS + 1) r.open(p, pairs);
    }
  } else {
    if (r.openedWithPairs[p]) for (const pr of bestPairs(r.racks[p]!, r.okey)) r.playMeld(p, pr);
    else for (const m of plan.melds) r.playMeld(p, m);
  }
  if (r.opened[p]) layOff(r, p);
  if (r.mustPlay && r.racks[p]!.includes(r.mustPlay)) r.undoDiscardTake(p), r.drawFromPile(p);
}

/** Add rack tiles onto table melds while any fit; keeps one tile to discard. */
function layOff(r: Okey101Round, p: number): void {
  let progress = true;
  while (progress && r.racks[p]!.length > 1) {
    progress = false;
    for (const t of [...r.racks[p]!]) {
      if (isWild(t, r.okey) && r.racks[p]!.length > 2) continue;
      for (let i = 0; i < r.tableMelds.length; i++) {
        if (r.addToMeld(p, t, i, true).ok || r.addToMeld(p, t, i, false).ok) {
          progress = true;
          break;
        }
      }
      if (r.racks[p]!.length <= 1) break;
    }
  }
}

function dropOneMeld(melds: Tile[][], okey: Face): void {
  const total = melds.reduce((s, m) => s + meldValue(m, okey), 0);
  let idx = -1;
  for (let i = 0; i < melds.length; i++) {
    const v = meldValue(melds[i]!, okey);
    if (total - v >= OPEN_THRESHOLD && (idx < 0 || v < meldValue(melds[idx]!, okey))) idx = i;
  }
  if (idx >= 0) melds.splice(idx, 1);
}

function fitsTable(r: Okey101Round, t: Tile): number {
  return r.tableMelds.findIndex(
    (m) => m.kind !== "pair" && (meldValue([...m.tiles, t], r.okey) >= 0 || meldValue([t, ...m.tiles], r.okey) >= 0),
  );
}

/** Discard the least useful tile: never a wild, prefer isolated high tiles. */
export function chooseDiscard(rack: Tile[], okey: Face): Tile {
  const plan = bestMelds(rack, okey);
  const pool = plan.leftovers.filter((t) => !isWild(t, okey));
  const candidates = pool.length ? pool : rack.filter((t) => !isWild(t, okey));
  const list = candidates.length ? candidates : rack;
  let best = list[0]!;
  let bestScore = Infinity;
  for (const t of list) {
    const f = faceOf(t, okey);
    let use = 0;
    for (const o of rack) {
      if (o === t || isWild(o, okey)) continue;
      const g = faceOf(o, okey);
      if (g.color === f.color && Math.abs(g.value - f.value) <= 2 && g.value !== f.value) use += 3 - Math.abs(g.value - f.value);
      if (g.value === f.value && g.color !== f.color) use += 2;
    }
    const score = use * 20 - f.value;
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}
