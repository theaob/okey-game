import { shuffledDeck } from "./deck";
import { isPair, meldKind, meldValue } from "./meld";
import { Rng } from "./rng";
import { Face, Tile, faceOf, isWild, okeyFor } from "./tile";

/**
 * Pure state for one Okey 101 round. No rendering code, so the same class
 * can later run on a server for online play.
 */
export const PLAYERS = 4;
export const OPEN_THRESHOLD = 101;
export const OPEN_PAIRS = 5;
export const UNOPENED_PENALTY = 202;
export const WIN_BONUS = -101;

export type Phase = "draw" | "discard" | "roundOver";
export type TableMeldKind = "set" | "run" | "pair";

export interface TableMeld {
  owner: number;
  tiles: Tile[];
  kind: TableMeldKind;
}

export type Result = { ok: true } | { ok: false; error: string };
const OK: Result = { ok: true };
const fail = (error: string): Result => ({ ok: false, error });

export class Okey101Round {
  pile: Tile[] = [];
  racks: Tile[][] = [];
  discards: Tile[][] = [];
  opened: boolean[] = [];
  openedWithPairs: boolean[] = [];
  tableMelds: TableMeld[] = [];
  indicator!: Tile;
  okey!: Face;
  current = 0;
  phase: Phase = "discard";
  /** -1 = no winner yet / pile ran out. */
  winner = -1;
  /** Tile taken from a discard this turn that must be played to the table. */
  mustPlay: Tile | null = null;

  constructor(readonly dealer: number, seed?: number) {
    const rng = new Rng(seed);
    this.pile = shuffledDeck(rng);
    const idx = this.pile.findIndex((t) => !t.falseJoker);
    this.indicator = this.pile.splice(idx, 1)[0]!;
    this.okey = okeyFor(this.indicator);
    for (let p = 0; p < PLAYERS; p++) {
      const n = p === dealer ? 22 : 21;
      this.racks.push(this.pile.splice(this.pile.length - n, n));
      this.discards.push([]);
      this.opened.push(false);
      this.openedWithPairs.push(false);
    }
    this.current = dealer;
    this.phase = "discard"; // dealer starts by discarding
  }

  leftOf(p: number): number {
    return (p + PLAYERS - 1) % PLAYERS;
  }

  topDiscardFor(p: number): Tile | undefined {
    return this.discards[this.leftOf(p)]!.at(-1);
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

  /** Take the left neighbour's discard; it must be played to the table this turn. */
  drawFromDiscard(p: number): Result {
    if (p !== this.current || this.phase !== "draw") return fail("not your draw");
    const t = this.discards[this.leftOf(p)]!.pop();
    if (!t) return fail("no discard");
    this.racks[p]!.push(t);
    this.mustPlay = t;
    this.phase = "discard";
    return OK;
  }

  /** Give back a taken discard that couldn't be used. */
  undoDiscardTake(p: number): void {
    const t = this.mustPlay;
    if (!t || p !== this.current) return;
    this.removeFromRack(p, t);
    this.discards[this.leftOf(p)]!.push(t);
    this.mustPlay = null;
    this.phase = "draw";
  }

  /** Open with melds totalling >= 101, or with >= 5 pairs. */
  open(p: number, melds: Tile[][]): Result {
    if (p !== this.current || this.phase !== "discard") return fail("not your turn");
    if (this.opened[p]) return fail("already opened");
    if (!this.ownsAll(p, melds)) return fail("tiles not in rack");
    if (melds.flat().length >= this.racks[p]!.length) return fail("keep a tile to discard");
    const pairs = melds.length > 0 && melds.every((m) => m.length === 2);
    if (pairs) {
      if (melds.length < OPEN_PAIRS) return fail(`need ${OPEN_PAIRS} pairs`);
      if (!melds.every((m) => isPair(m, this.okey))) return fail("invalid pair");
    } else {
      let total = 0;
      for (const m of melds) {
        const v = meldValue(m, this.okey);
        if (v < 0) return fail("invalid meld");
        total += v;
      }
      if (total < OPEN_THRESHOLD) return fail(`melds total ${total}, need ${OPEN_THRESHOLD}`);
    }
    for (const m of melds) {
      const kind: TableMeldKind = pairs ? "pair" : meldKind(m, this.okey)!;
      this.place(p, m, kind);
    }
    this.opened[p] = true;
    this.openedWithPairs[p] = pairs;
    return OK;
  }

  /** After opening: play new melds from the rack (no minimum). */
  playMeld(p: number, meld: Tile[]): Result {
    if (p !== this.current || this.phase !== "discard" || !this.opened[p]) return fail("cannot play now");
    if (!this.ownsAll(p, [meld])) return fail("tiles not in rack");
    if (meld.length >= this.racks[p]!.length) return fail("keep a tile to discard");
    if (this.openedWithPairs[p]) {
      if (!isPair(meld, this.okey)) return fail("pair openers can only lay pairs");
      this.place(p, meld, "pair");
      return OK;
    }
    const kind = meldKind(meld, this.okey);
    if (!kind) return fail("invalid meld");
    this.place(p, meld, kind);
    return OK;
  }

  /** After opening: add a tile to any set/run on the table. */
  addToMeld(p: number, t: Tile, meldIndex: number, atEnd = true): Result {
    if (p !== this.current || this.phase !== "discard" || !this.opened[p]) return fail("cannot add now");
    if (!this.racks[p]!.includes(t)) return fail("tile not in rack");
    if (this.racks[p]!.length <= 1) return fail("keep a tile to discard");
    const m = this.tableMelds[meldIndex];
    if (!m) return fail("no such meld");
    if (m.kind === "pair") return fail("cannot add to pairs");
    const candidate = atEnd ? [...m.tiles, t] : [t, ...m.tiles];
    if (meldValue(candidate, this.okey) < 0) return fail("does not fit");
    m.tiles = candidate;
    this.removeFromRack(p, t);
    if (t === this.mustPlay) this.mustPlay = null;
    return OK;
  }

  discard(p: number, t: Tile): Result {
    if (p !== this.current || this.phase !== "discard") return fail("not your turn");
    if (!this.racks[p]!.includes(t)) return fail("tile not in rack");
    if (this.mustPlay && this.racks[p]!.includes(this.mustPlay)) return fail("play the taken tile first");
    this.mustPlay = null;
    this.removeFromRack(p, t);
    this.discards[p]!.push(t);
    if (this.racks[p]!.length === 0 && this.opened[p]) {
      this.winner = p;
      this.phase = "roundOver";
      return OK;
    }
    this.current = (p + 1) % PLAYERS;
    this.phase = "draw";
    return OK;
  }

  /** Penalty points for each player this round (lower is better). */
  scores(): number[] {
    const winnerPairs = this.winner >= 0 && this.openedWithPairs[this.winner];
    return this.racks.map((rack, p) => {
      if (p === this.winner) return WIN_BONUS * (winnerPairs ? 2 : 1);
      let s: number;
      if (!this.opened[p]) s = UNOPENED_PENALTY;
      else {
        s = rack.reduce((sum, t) => sum + (isWild(t, this.okey) ? 0 : faceOf(t, this.okey).value), 0);
        if (this.openedWithPairs[p]) s *= 2;
      }
      return winnerPairs ? s * 2 : s;
    });
  }

  private ownsAll(p: number, melds: Tile[][]): boolean {
    const seen = new Set<number>();
    const rack = this.racks[p]!;
    for (const m of melds)
      for (const t of m) {
        if (seen.has(t.id) || !rack.includes(t)) return false;
        seen.add(t.id);
      }
    return true;
  }

  private place(p: number, tiles: Tile[], kind: TableMeldKind): void {
    for (const t of tiles) this.removeFromRack(p, t);
    this.tableMelds.push({ owner: p, tiles: [...tiles], kind });
    if (this.mustPlay && tiles.includes(this.mustPlay)) this.mustPlay = null;
  }

  private removeFromRack(p: number, t: Tile): void {
    const rack = this.racks[p]!;
    const i = rack.indexOf(t);
    if (i >= 0) rack.splice(i, 1);
  }
}
