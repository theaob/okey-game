import { chooseDiscard } from "./ai";
import { bestMelds } from "./analyze";
import { ClassicRound, finishingDiscard } from "./classic";
import { Face, Tile, faceOf, isWild } from "./tile";

/** How close a hand is to going out: tiles already in melds, or in pairs when chasing seven pairs. */
export function handQuality(rack: Tile[], okey: Face, pairsOnly = false): number {
  if (pairsOnly) return pairCount(rack, okey) * 2;
  const melded = rack.length - bestMelds(rack, okey).leftovers.length;
  const pairs = pairCount(rack, okey);
  return Math.max(melded, pairs >= 5 ? pairs * 2 : 0);
}

/** Bots announce pairs once they hold this many: by then melds are a long way off. */
export const BOT_DECLARE_PAIRS = 6;

export function pairCount(rack: Tile[], okey: Face): number {
  const counts = new Map<string, number>();
  let wilds = 0;
  for (const t of rack) {
    if (isWild(t, okey)) wilds++;
    else {
      const f = faceOf(t, okey);
      const k = `${f.color}-${f.value}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  let pairs = 0;
  let singles = 0;
  for (const n of counts.values()) {
    pairs += Math.floor(n / 2);
    singles += n % 2;
  }
  return pairs + Math.min(wilds, singles);
}

/** Plays one full classic turn for p: maybe show the indicator, draw, then finish or discard. */
export function playClassicAiTurn(r: ClassicRound, p: number, mayDeclare = true): void {
  if (r.indicatorTile(p)) r.showIndicator(p);
  if (mayDeclare && !r.declaredPairs[p] && pairCount(r.racks[p]!, r.okey) >= BOT_DECLARE_PAIRS) r.declarePairs(p);
  const pairsOnly = !!r.declaredPairs[p];
  if (r.phase === "draw") {
    const top = r.topDiscardFor(p);
    const rack = r.racks[p]!;
    let take = false;
    if (top) {
      if (isWild(top, r.okey) || finishingDiscard([...rack, top], r.okey, pairsOnly)) take = true;
      else take = handQuality([...rack, top], r.okey, pairsOnly) > handQuality(rack, r.okey, pairsOnly) + 1;
    }
    if (!(take && r.drawFromDiscard(p).ok)) r.drawFromPile(p);
  }
  if (r.phase !== "discard" || r.current !== p) return;
  const rack = r.racks[p]!;
  const out = finishingDiscard(rack, r.okey, pairsOnly);
  if (out && r.finishWith(p, out).ok) return;
  r.discard(p, classicDiscard(rack, r.okey, pairsOnly));
}

/** Like the 101 discard, but a pair-chasing hand keeps its pairs. */
export function classicDiscard(rack: Tile[], okey: Face, pairsOnly = false): Tile {
  if (pairsOnly || pairCount(rack, okey) >= 5) {
    const counts = new Map<string, number>();
    for (const t of rack) if (!isWild(t, okey)) counts.set(keyFor(t, okey), (counts.get(keyFor(t, okey)) ?? 0) + 1);
    // A declared hand also breaks up threes: only pairs count.
    const single = rack.filter((t) => !isWild(t, okey) && (pairsOnly ? counts.get(keyFor(t, okey))! % 2 === 1 : counts.get(keyFor(t, okey)) === 1));
    if (single.length) return chooseDiscard(single, okey);
    const real = rack.filter((t) => !isWild(t, okey));
    if (pairsOnly && real.length) return chooseDiscard(real, okey);
  }
  return chooseDiscard(rack, okey);
}

const keyFor = (t: Tile, okey: Face) => {
  const f = faceOf(t, okey);
  return `${f.color}-${f.value}`;
};
