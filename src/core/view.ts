import { Okey101Round, TableMeld } from "./okey101";
import { Face, Tile } from "./tile";

/** What one seat is allowed to see. Plain JSON, safe to send over the wire. */
export interface TableView {
  seat: number;
  names: string[];
  bots: boolean[];
  connected: boolean[];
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
  rackCounts: number[];
  discards: Tile[][];
  opened: boolean[];
  openedWithPairs: boolean[];
  tableMelds: TableMeld[];
  /** Set once the round is over. */
  roundScores: number[] | null;
  /** Epoch ms when the current turn times out (online only). */
  turnDeadline: number | null;
}

export interface SeatInfo {
  names: string[];
  bots: boolean[];
  connected: boolean[];
}

export interface MatchInfo {
  roundNo: number;
  dealer: number;
  totals: number[];
  roundScores: number[] | null;
  turnDeadline: number | null;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function viewFor(r: Okey101Round, seat: number, seats: SeatInfo, match: MatchInfo): TableView {
  return {
    seat,
    names: [...seats.names],
    bots: [...seats.bots],
    connected: [...seats.connected],
    ...clone(match),
    indicator: clone(r.indicator),
    okey: clone(r.okey),
    pileCount: r.pile.length,
    current: r.current,
    phase: r.phase,
    winner: r.winner,
    mustPlayId: r.mustPlay?.id ?? null,
    myRack: clone(r.racks[seat]!),
    rackCounts: r.racks.map((x) => x.length),
    discards: clone(r.discards),
    opened: [...r.opened],
    openedWithPairs: [...r.openedWithPairs],
    tableMelds: clone(r.tableMelds),
  };
}
