import { playAiTurn } from "./ai";
import { Okey101Round, PLAYERS, Result } from "./okey101";
import { Tile } from "./tile";
import { MatchInfo } from "./view";

/** A player action, referring to tiles by id so it can travel over the network. */
export type Action =
  | { type: "drawPile" }
  | { type: "drawDiscard" }
  | { type: "undoTake" }
  | { type: "open"; melds: number[][] }
  | { type: "playMeld"; ids: number[] }
  | { type: "addToMeld"; id: number; meld: number; atEnd: boolean }
  | { type: "discard"; id: number };

const fail = (error: string): Result => ({ ok: false, error });

/** A series of Okey 101 rounds with running totals. Shared by local play and the server. */
export class Match {
  round!: Okey101Round;
  roundNo = 0;
  dealer: number;
  totals = Array(PLAYERS).fill(0) as number[];
  roundScores: number[] | null = null;

  constructor(firstDealer = 0, private seed?: number) {
    this.dealer = firstDealer;
    this.startRound();
  }

  startRound(): void {
    if (this.roundNo > 0) this.dealer = (this.dealer + 1) % PLAYERS;
    this.roundNo++;
    this.roundScores = null;
    this.round = new Okey101Round(this.dealer, this.seed === undefined ? undefined : this.seed + this.roundNo);
  }

  info(turnDeadline: number | null = null): MatchInfo {
    return { roundNo: this.roundNo, dealer: this.dealer, totals: [...this.totals], roundScores: this.roundScores, turnDeadline };
  }

  get over(): boolean {
    return this.round.phase === "roundOver";
  }

  apply(seat: number, a: Action): Result {
    const r = this.round;
    if (this.over) return fail("round is over");
    if (seat !== r.current) return fail("not your turn");
    const rack = r.racks[seat]!;
    const byId = (id: number): Tile | undefined => rack.find((t) => t.id === id);
    const many = (ids: number[]): Tile[] | null => {
      const ts = ids.map(byId);
      return ts.every(Boolean) && new Set(ids).size === ids.length ? (ts as Tile[]) : null;
    };
    let res: Result;
    switch (a.type) {
      case "drawPile":
        res = r.drawFromPile(seat);
        break;
      case "drawDiscard":
        res = r.drawFromDiscard(seat);
        break;
      case "undoTake":
        if (!r.mustPlay) return fail("nothing to return");
        r.undoDiscardTake(seat);
        res = { ok: true };
        break;
      case "open": {
        const melds = a.melds.map(many);
        if (melds.some((m) => !m)) return fail("tiles not in rack");
        res = r.open(seat, melds as Tile[][]);
        break;
      }
      case "playMeld": {
        const m = many(a.ids);
        res = m ? r.playMeld(seat, m) : fail("tiles not in rack");
        break;
      }
      case "addToMeld": {
        const t = byId(a.id);
        res = t ? r.addToMeld(seat, t, a.meld, a.atEnd) : fail("tile not in rack");
        break;
      }
      case "discard": {
        const t = byId(a.id);
        res = t ? r.discard(seat, t) : fail("tile not in rack");
        break;
      }
      default:
        return fail("unknown action");
    }
    this.settle();
    return res;
  }

  /** Let the AI play one full turn for a seat (bots, timeouts, dropped players). */
  playBot(seat: number): void {
    if (this.over || this.round.current !== seat) return;
    // Hand back an unusable taken discard before the AI plans its turn.
    if (this.round.mustPlay) this.round.undoDiscardTake(seat);
    playAiTurn(this.round, seat);
    this.settle();
  }

  private settle(): void {
    if (this.over && !this.roundScores) {
      this.roundScores = this.round.scores();
      this.roundScores.forEach((s, p) => (this.totals[p]! += s));
    }
  }
}
