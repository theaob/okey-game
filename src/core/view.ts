import { ClassicRound } from "./classic";
import type { GameMode } from "./match";
import { Okey101Round, TableMeld } from "./okey101";
import { Face, Tile } from "./tile";

/** What one seat is allowed to see. Plain JSON, safe to send over the wire. */
export interface TableView {
  mode: GameMode;
  seat: number;
  names: string[];
  bots: boolean[];
  connected: boolean[];
  /** Equipped rack skin id per seat, so everyone sees each other's rack style. */
  rackSkins: string[];
  /** Puffs left on each seat's gifted hookah; 0 for no hookah. */
  hookahs: number[];
  /** Between online rounds: seats that asked for the next one. Missing from older servers. */
  ready?: boolean[];
  roundNo: number;
  dealer: number;
  totals: number[];
  indicator: Tile;
  okey: Face;
  pileCount: number;
  current: number;
  phase: "draw" | "discard" | "roundOver";
  winner: number;
  mustPlayId: number | null;
  myRack: Tile[];
  /**
   * Tiles per rack, sent only in 101 where melds shrink racks. Classic racks are
   * always 14, plus one for whoever is about to discard, so handSize() works it out.
   */
  rackCounts?: number[];
  /**
   * Discard piles, oldest first. In classic only the top tile of each pile is
   * sent unless this seat declared pairs (or the round is over); discardCounts
   * always has the real pile sizes.
   */
  discards: Tile[][];
  discardCounts: number[];
  opened: boolean[];
  openedWithPairs: boolean[];
  tableMelds: TableMeld[];
  /** Set once the round is over. */
  roundScores: number[] | null;
  /** Epoch ms when the current turn times out, or after a round when the next one starts (online only). */
  turnDeadline: number | null;
  /** Classic: a total reached 0, so this game is decided. */
  gameOver: boolean;
  /** Classic: how the winner went out, with their hand shown to everyone. */
  finish: { pairs: boolean; okey: boolean; groups: Tile[][]; flipped?: number } | null;
  /** Classic: seats that showed the indicator this round. */
  shownIndicator: boolean[];
  /** Classic: this seat may show its indicator tile now. */
  canShowIndicator: boolean;
  /** Classic: seats that announced they're going for seven pairs. */
  declaredPairs: boolean[];
  /** Classic: discards holds every tile thrown, so this seat can look back through them. */
  seesDiscards: boolean;
}

export interface SeatInfo {
  names: string[];
  bots: boolean[];
  connected: boolean[];
  /** Rack skin per seat; classic wood when left out. */
  rackSkins?: string[];
  /** Puffs left per seat; none when left out. */
  hookahs?: number[];
  /** Seats ready for the next round. */
  ready?: boolean[];
}

export interface MatchInfo {
  mode: GameMode;
  gameOver: boolean;
  roundNo: number;
  dealer: number;
  totals: number[];
  roundScores: number[] | null;
  turnDeadline: number | null;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function viewFor(r: Okey101Round | ClassicRound, seat: number, seats: SeatInfo, match: MatchInfo): TableView {
  const classic = r instanceof ClassicRound;
  const sees = !classic || r.canSeeDiscards(seat);
  return {
    seat,
    names: [...seats.names],
    bots: [...seats.bots],
    connected: [...seats.connected],
    rackSkins: seats.names.map((_, i) => seats.rackSkins?.[i] ?? "rack.classic"),
    hookahs: seats.names.map((_, i) => seats.hookahs?.[i] ?? 0),
    ...(seats.ready ? { ready: [...seats.ready] } : {}),
    ...clone(match),
    indicator: clone(r.indicator),
    okey: clone(r.okey),
    pileCount: r.pile.length,
    current: r.current,
    phase: r.phase,
    winner: r.winner,
    mustPlayId: r.mustPlay?.id ?? null,
    myRack: clone(r.racks[seat]!),
    ...(classic ? {} : { rackCounts: r.racks.map((x) => x.length) }),
    discards: clone(sees ? r.discards : r.discards.map((d) => d.slice(-1))),
    discardCounts: r.discards.map((d) => d.length),
    opened: [...r.opened],
    openedWithPairs: [...r.openedWithPairs],
    tableMelds: clone(r.tableMelds),
    finish: r instanceof ClassicRound && r.finish ? clone(r.finish) : null,
    shownIndicator: r instanceof ClassicRound ? [...r.shownIndicator] : r.racks.map(() => false),
    canShowIndicator: r instanceof ClassicRound && r.current === seat && !!r.indicatorTile(seat),
    declaredPairs: classic ? [...r.declaredPairs] : r.racks.map(() => false),
    seesDiscards: classic && sees,
  };
}

/** Classic hand size: 14, and 15 for the player who still has to discard. */
export const CLASSIC_HAND = 14;

/** How many tiles seat p holds, from what everyone can see. */
export function handSize(v: TableView, p: number): number {
  if (v.rackCounts) return v.rackCounts[p]!;
  return CLASSIC_HAND + (v.phase === "discard" && v.current === p ? 1 : 0);
}
