import { shuffledDeck } from "./deck";
import { isPair, meldValue } from "./meld";
import type { Phase, Result, TableMeld } from "./okey101";
import { Rng } from "./rng";
import { Face, Tile, faceOf, isWild, okeyFor } from "./tile";

/**
 * Classic Okey: 14 tiles each (15 for the starter), draw from the pile or
 * take the left neighbour's discard, then discard. A player goes out by
 * discarding their 15th tile while the other 14 form a complete hand:
 * all sets/runs, or seven pairs. Nothing is laid on the table before that.
 *
 * Scoring follows the common Turkish rules: everyone starts on 20, the
 * other players lose 2 when someone goes out, doubled for finishing by
 * discarding an okey and doubled again for seven pairs. Showing a tile
 * identical to the indicator on your first turn costs everyone else 1.
 * The game ends when someone reaches 0; the highest total wins.
 */
export const CLASSIC_PLAYERS = 4;
export const CLASSIC_START_POINTS = 20;
export const CLASSIC_WIN_LOSS = 2;
export const CLASSIC_INDICATOR_LOSS = 1;
const HAND = 14;

export interface ClassicFinish {
  pairs: boolean;
  okey: boolean;
  /** The winning 14 tiles, grouped into melds or pairs. */
  groups: Tile[][];
}

const fail = (error: string): Result => ({ ok: false, error });
const OK: Result = { ok: true };
const keyOf = (f: Face) => `${f.color}-${f.value}`;

/** Group a hand into seven pairs, or null. */
export function sevenPairs(tiles: Tile[], okey: Face): Tile[][] | null {
  if (tiles.length !== HAND) return null;
  const wilds = tiles.filter((t) => isWild(t, okey));
  const byKey = new Map<string, Tile[]>();
  for (const t of tiles) {
    if (isWild(t, okey)) continue;
    const k = keyOf(faceOf(t, okey));
    byKey.set(k, [...(byKey.get(k) ?? []), t]);
  }
  const pairs: Tile[][] = [];
  const singles: Tile[] = [];
  for (const ts of byKey.values()) {
    const copy = [...ts];
    while (copy.length >= 2) pairs.push([copy.pop()!, copy.pop()!]);
    singles.push(...copy);
  }
  if (singles.length > wilds.length) return null;
  for (const s of singles) pairs.push([s, wilds.pop()!]);
  while (wilds.length >= 2) pairs.push([wilds.pop()!, wilds.pop()!]);
  return pairs.length === 7 && pairs.every((p) => isPair(p, okey)) ? pairs : null;
}

/**
 * Split every tile into sets and runs, or return null. Exhaustive search
 * that always places the lowest remaining real tile first.
 */
export function meldCover(tiles: Tile[], okey: Face): Tile[][] | null {
  const wilds = tiles.filter((t) => isWild(t, okey));
  const byKey = new Map<string, Tile[]>();
  for (const t of tiles) {
    if (isWild(t, okey)) continue;
    const k = keyOf(faceOf(t, okey));
    byKey.set(k, [...(byKey.get(k) ?? []), t]);
  }
  const counts = new Map<string, number>();
  for (const [k, ts] of byKey) counts.set(k, ts.length);
  const order = [...byKey.keys()].sort();
  const has = (k: string) => (counts.get(k) ?? 0) > 0;

  type Cand = (string | null)[];
  const chosen: Cand[] = [];
  let wildsLeft = wilds.length;
  let budget = 100000;

  const candidatesFor = (k: string): Cand[] => {
    const [c, v] = k.split("-").map(Number) as [number, number];
    const out: Cand[] = [];
    // Sets containing k.
    const others = [0, 1, 2, 3].filter((x) => x !== c && has(`${x}-${v}`));
    for (let mask = 0; mask < 1 << others.length; mask++) {
      const real = [k, ...others.filter((_, i) => mask & (1 << i)).map((x) => `${x}-${v}`)];
      for (let size = Math.max(3, real.length); size <= 4; size++) {
        const need = size - real.length;
        if (need <= wildsLeft) out.push([...real, ...Array<null>(need).fill(null)]);
      }
    }
    // Runs of colour c containing k (as value v, or a 1 played high). A wild
    // may stand in for a tile we hold, so that tile stays free for another meld.
    const positions = v === 1 ? [1, 14] : [v];
    for (const pos of positions)
      for (let s = Math.max(1, pos - 13); s <= pos; s++)
        for (let len = Math.max(3, pos - s + 1); s + len - 1 <= 14; len++) {
          const cand: Cand = [];
          const present: number[] = [];
          let missing = 0;
          for (let i = 0; i < len; i++) {
            const val = s + i === 14 ? 1 : s + i;
            const key = `${c}-${val}`;
            if (s + i === pos) cand.push(key);
            else if (has(key) && !(key === k && (counts.get(k) ?? 0) < 2)) {
              cand.push(key);
              present.push(i);
            } else {
              cand.push(null);
              missing++;
            }
          }
          if (missing > wildsLeft) continue;
          out.push(cand);
          const spare = wildsLeft - missing;
          for (let a = 0; a < present.length && spare >= 1; a++) {
            const one = [...cand];
            one[present[a]!] = null;
            out.push(one);
            for (let b = a + 1; b < present.length && spare >= 2; b++) {
              const two = [...one];
              two[present[b]!] = null;
              out.push(two);
            }
          }
        }
    return out;
  };

  const dfs = (idx: number): boolean => {
    if (--budget < 0) return false;
    while (idx < order.length && counts.get(order[idx]!)! === 0) idx++;
    if (idx >= order.length) return true;
    const k = order[idx]!;
    for (const cand of candidatesFor(k)) {
      // Each key may appear once per candidate; check stock.
      const need = cand.filter((x) => x === null).length;
      const use = new Map<string, number>();
      for (const x of cand) if (x) use.set(x, (use.get(x) ?? 0) + 1);
      if (need > wildsLeft || [...use].some(([x, n]) => (counts.get(x) ?? 0) < n)) continue;
      for (const [x, n] of use) counts.set(x, counts.get(x)! - n);
      wildsLeft -= need;
      chosen.push(cand);
      if (dfs(idx)) return true;
      chosen.pop();
      wildsLeft += need;
      for (const [x, n] of use) counts.set(x, counts.get(x)! + n);
    }
    return false;
  };
  if (!dfs(0)) return null;

  const pool = new Map([...byKey].map(([k, ts]) => [k, [...ts]]));
  const wildPool = [...wilds];
  const melds = chosen.map((cand) => cand.map((k) => (k ? pool.get(k)!.pop()! : wildPool.pop()!)));
  // Spare wilds extend any meld that can take them.
  for (const w of wildPool) {
    const m = melds.find((g) => meldValue([...g, w], okey) >= 0 || meldValue([w, ...g], okey) >= 0);
    if (!m) return null;
    if (meldValue([...m, w], okey) >= 0) m.push(w);
    else m.unshift(w);
  }
  return melds.every((m) => meldValue(m, okey) >= 0) ? melds : null;
}

/** How a 14-tile hand wins, preferring the higher scoring seven pairs. */
export function winningHand(tiles: Tile[], okey: Face): { pairs: boolean; groups: Tile[][] } | null {
  if (tiles.length !== HAND) return null;
  const pairs = sevenPairs(tiles, okey);
  if (pairs) return { pairs: true, groups: pairs };
  const melds = meldCover(tiles, okey);
  return melds ? { pairs: false, groups: melds } : null;
}

/** Tiles whose discard leaves a winning hand; wilds first since they score double. */
export function finishingDiscards(rack: Tile[], okey: Face): Tile[] {
  if (rack.length !== HAND + 1) return [];
  const seen = new Set<string>();
  const out: Tile[] = [];
  const ordered = [...rack.filter((t) => isWild(t, okey)), ...rack.filter((t) => !isWild(t, okey))];
  for (const t of ordered) {
    const k = isWild(t, okey) ? "wild" : (t.falseJoker ? "fj" : keyOf(t));
    if (seen.has(k)) continue;
    seen.add(k);
    if (winningHand(rack.filter((x) => x !== t), okey)) out.push(t);
  }
  return out;
}

export class ClassicRound {
  readonly mode = "classic" as const;
  pile: Tile[] = [];
  racks: Tile[][] = [];
  discards: Tile[][] = [];
  /** Classic has no table melds; kept so the shared table view stays uniform. */
  opened: boolean[] = [];
  openedWithPairs: boolean[] = [];
  tableMelds: TableMeld[] = [];
  mustPlay: Tile | null = null;
  indicator!: Tile;
  okey!: Face;
  current = 0;
  phase: Phase = "discard";
  winner = -1;
  finish: ClassicFinish | null = null;
  /** Turns completed per seat; showing the indicator is allowed before the first one. */
  turns: number[] = [];
  shownIndicator: boolean[] = [];

  constructor(readonly dealer: number, seed?: number) {
    const rng = new Rng(seed);
    this.pile = shuffledDeck(rng);
    const idx = this.pile.findIndex((t) => !t.falseJoker);
    this.indicator = this.pile.splice(idx, 1)[0]!;
    this.okey = okeyFor(this.indicator);
    for (let p = 0; p < CLASSIC_PLAYERS; p++) {
      const n = p === dealer ? HAND + 1 : HAND;
      this.racks.push(this.pile.splice(this.pile.length - n, n));
      this.discards.push([]);
      this.opened.push(false);
      this.openedWithPairs.push(false);
      this.turns.push(0);
      this.shownIndicator.push(false);
    }
    this.current = dealer;
    this.phase = "discard"; // the starter holds 15 and only discards
  }

  leftOf(p: number): number {
    return (p + CLASSIC_PLAYERS - 1) % CLASSIC_PLAYERS;
  }

  topDiscardFor(p: number): Tile | undefined {
    return this.discards[this.leftOf(p)]!.at(-1);
  }

  /** The tile in p's rack that matches the indicator, if p may still show it. */
  indicatorTile(p: number): Tile | undefined {
    if (this.turns[p]! > 0 || this.shownIndicator[p] || this.phase === "roundOver") return undefined;
    const ind = this.indicator;
    return this.racks[p]!.find((t) => !t.falseJoker && t.color === ind.color && t.value === ind.value);
  }

  showIndicator(p: number): Result {
    if (p !== this.current) return fail("not your turn");
    if (!this.indicatorTile(p)) return fail("cannot show the indicator");
    this.shownIndicator[p] = true;
    return OK;
  }

  drawFromPile(p: number): Result {
    if (p !== this.current || this.phase !== "draw") return fail("not your draw");
    const t = this.pile.pop();
    if (!t) {
      this.phase = "roundOver";
      return fail("pile empty");
    }
    this.racks[p]!.push(t);
    this.phase = "discard";
    return OK;
  }

  drawFromDiscard(p: number): Result {
    if (p !== this.current || this.phase !== "draw") return fail("not your draw");
    const t = this.discards[this.leftOf(p)]!.pop();
    if (!t) return fail("no discard");
    this.racks[p]!.push(t);
    this.phase = "discard";
    return OK;
  }

  discard(p: number, t: Tile): Result {
    if (p !== this.current || this.phase !== "discard") return fail("not your turn");
    if (!this.racks[p]!.includes(t)) return fail("tile not in rack");
    this.removeFromRack(p, t);
    this.discards[p]!.push(t);
    this.turns[p]!++;
    this.current = (p + 1) % CLASSIC_PLAYERS;
    this.phase = "draw";
    // With the pile empty and nothing worth taking, the round ends as a draw.
    if (this.pile.length === 0) this.phase = "roundOver";
    return OK;
  }

  /** Go out: discard t, and the other 14 tiles must form a complete hand. */
  finishWith(p: number, t: Tile): Result {
    if (p !== this.current || this.phase !== "discard") return fail("not your turn");
    const rack = this.racks[p]!;
    if (!rack.includes(t)) return fail("tile not in rack");
    const rest = rack.filter((x) => x !== t);
    const win = winningHand(rest, this.okey);
    if (!win) return fail("hand is not complete");
    this.removeFromRack(p, t);
    this.discards[p]!.push(t);
    this.turns[p]!++;
    this.finish = { pairs: win.pairs, okey: isWild(t, this.okey), groups: win.groups };
    this.winner = p;
    this.phase = "roundOver";
    return OK;
  }

  /** Points each player loses this round (applied to totals that start at 20). */
  scores(): number[] {
    const loss = Array(CLASSIC_PLAYERS).fill(0) as number[];
    this.shownIndicator.forEach((shown, p) => {
      if (shown) for (let q = 0; q < CLASSIC_PLAYERS; q++) if (q !== p) loss[q]! += CLASSIC_INDICATOR_LOSS;
    });
    if (this.winner >= 0 && this.finish) {
      const each = CLASSIC_WIN_LOSS * (this.finish.okey ? 2 : 1) * (this.finish.pairs ? 2 : 1);
      for (let q = 0; q < CLASSIC_PLAYERS; q++) if (q !== this.winner) loss[q]! += each;
    }
    return loss.map((l) => (l ? -l : 0));
  }

  private removeFromRack(p: number, t: Tile): void {
    const rack = this.racks[p]!;
    const i = rack.indexOf(t);
    if (i >= 0) rack.splice(i, 1);
  }
}
