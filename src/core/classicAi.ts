import { chooseDiscard } from "./ai";
import { bestMelds } from "./analyze";
import { ClassicRound, finishingDiscards } from "./classic";
import { Face, Tile, faceOf, isWild } from "./tile";

/** How close a hand is to going out: tiles already in melds, or in pairs when chasing seven pairs. */
export function handQuality(rack: Tile[], okey: Face): number {
  const melded = rack.length - bestMelds(rack, okey).leftovers.length;
  const pairs = pairCount(rack, okey);
  return Math.max(melded, pairs >= 5 ? pairs * 2 : 0);
}

function pairCount(rack: Tile[], okey: Face): number {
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
export function playClassicAiTurn(r: ClassicRound, p: number): void {
  if (r.indicatorTile(p)) r.showIndicator(p);
  if (r.phase === "draw") {
    const top = r.topDiscardFor(p);
    const rack = r.racks[p]!;
    let take = false;
    if (top) {
      if (isWild(top, r.okey) || finishingDiscards([...rack, top], r.okey).length) take = true;
      else take = handQuality([...rack, top], r.okey) > handQuality(rack, r.okey) + 1;
    }
    if (!(take && r.drawFromDiscard(p).ok)) r.drawFromPile(p);
  }
  if (r.phase !== "discard" || r.current !== p) return;
  const rack = r.racks[p]!;
  const out = finishingDiscards(rack, r.okey);
  if (out.length && r.finishWith(p, out[0]!).ok) return;
  r.discard(p, classicDiscard(rack, r.okey));
}

/** Like the 101 discard, but a pair-chasing hand keeps its pairs. */
export function classicDiscard(rack: Tile[], okey: Face): Tile {
  if (pairCount(rack, okey) >= 5) {
    const counts = new Map<string, number>();
    for (const t of rack) if (!isWild(t, okey)) counts.set(keyFor(t, okey), (counts.get(keyFor(t, okey)) ?? 0) + 1);
    const single = rack.filter((t) => !isWild(t, okey) && counts.get(keyFor(t, okey)) === 1);
    if (single.length) return chooseDiscard(single, okey);
  }
  return chooseDiscard(rack, okey);
}

const keyFor = (t: Tile, okey: Face) => {
  const f = faceOf(t, okey);
  return `${f.color}-${f.value}`;
};
