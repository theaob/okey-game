import { playAiTurn } from "./ai";
import { CLASSIC_START_POINTS, ClassicRound } from "./classic";
import { playClassicAiTurn } from "./classicAi";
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
  | { type: "discard"; id: number }
  /** Classic: discard id and go out with the other 14 tiles, maybe flipping seat flip's rack. */
  | { type: "finish"; id: number; flip?: number }
  /** Classic: show a tile matching the indicator on your first turn. */
  | { type: "showIndicator" }
  /** Classic: announce going for seven pairs, which lets you look through the discards. */
  | { type: "declarePairs" };

export type GameMode = "101" | "classic";
export const GAME_MODES: GameMode[] = ["101", "classic"];
/**
 * Modes players can pick right now. Okey 101 is parked: the engine and its
 * tests stay, but menus, the lobby and the server only offer classic.
 * Add "101" back here to bring it back.
 */
export const PLAYABLE_MODES: GameMode[] = ["classic"];
export const DEFAULT_MODE: GameMode = "classic";

/** A classic game written down between sessions. */
export interface SavedMatch {
  v: 1;
  dealer: number;
  roundNo: number;
  totals: number[];
  roundScores: number[] | null;
  round: Partial<ClassicRound> & Pick<ClassicRound, "mode" | "racks" | "discards" | "pile" | "indicator" | "okey" | "dealer">;
}

const fail = (error: string): Result => ({ ok: false, error });

/**
 * A series of rounds with running totals. Shared by local play and the server.
 * Okey 101 totals are penalty points (lower is better) and never end.
 * Classic totals start at 20 and go down; the game ends when one reaches 0,
 * and the next round starts a fresh game.
 */
export class Match {
  round!: Okey101Round | ClassicRound;
  roundNo = 0;
  dealer: number;
  totals: number[];
  roundScores: number[] | null = null;

  constructor(firstDealer = 0, private seed?: number, readonly mode: GameMode = "101") {
    this.dealer = firstDealer;
    this.totals = this.freshTotals();
    this.startRound();
  }

  private freshTotals(): number[] {
    return Array(PLAYERS).fill(this.mode === "classic" ? CLASSIC_START_POINTS : 0) as number[];
  }

  /** Classic only: someone has run out of points. */
  get gameOver(): boolean {
    return this.mode === "classic" && this.totals.some((t) => t <= 0);
  }

  startRound(): void {
    if (this.roundNo > 0) this.dealer = (this.dealer + 1) % PLAYERS;
    if (this.gameOver) this.totals = this.freshTotals();
    this.roundNo++;
    this.roundScores = null;
    const seed = this.seed === undefined ? undefined : this.seed + this.roundNo;
    this.round = this.mode === "classic" ? new ClassicRound(this.dealer, seed) : new Okey101Round(this.dealer, seed);
  }

  info(turnDeadline: number | null = null): MatchInfo {
    return {
      mode: this.mode, roundNo: this.roundNo, dealer: this.dealer, totals: [...this.totals],
      roundScores: this.roundScores, turnDeadline, gameOver: this.gameOver,
    };
  }

  /** Everything needed to carry on with a classic game later, as plain JSON. */
  save(): SavedMatch {
    const { dealer, roundNo, totals, roundScores } = this;
    return { v: 1, dealer, roundNo, totals, roundScores, round: { ...(this.round as ClassicRound) } };
  }

  /** The game save() wrote down, or null when it can't be read (damaged, or from another version). */
  static restore(saved: unknown): Match | null {
    const s = saved as SavedMatch | null;
    const r = s?.round;
    if (s?.v !== 1 || r?.mode !== "classic" || !r.indicator || !r.okey) return null;
    const piles = [r.racks, r.discards, [r.pile]];
    if (!piles.every((p) => Array.isArray(p) && p.every(Array.isArray)) || r.racks.length !== PLAYERS || r.discards.length !== PLAYERS) return null;
    // All 106 tiles are somewhere, each once; the indicator lies apart from the rest.
    const ids = [...piles.flat(2), r.indicator].map((t) => t?.id);
    if (ids.length !== 106 || new Set(ids).size !== 106 || s.totals?.length !== PLAYERS) return null;
    const m = new Match(s.dealer, undefined, "classic");
    m.roundNo = s.roundNo;
    m.totals = s.totals;
    m.roundScores = s.roundScores;
    m.round = Object.assign(new ClassicRound(r.dealer), r);
    return m;
  }

  get over(): boolean {
    return this.round.phase === "roundOver";
  }

  apply(seat: number, a: Action): Result {
    if (this.round instanceof ClassicRound) return this.applyClassic(this.round, seat, a);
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

  private applyClassic(r: ClassicRound, seat: number, a: Action): Result {
    if (this.over) return fail("round is over");
    if (seat !== r.current) return fail("not your turn");
    const t = "id" in a ? r.racks[seat]!.find((x) => x.id === a.id) : undefined;
    let res: Result;
    switch (a.type) {
      case "drawPile":
        res = r.drawFromPile(seat);
        break;
      case "drawDiscard":
        res = r.drawFromDiscard(seat);
        break;
      case "showIndicator":
        res = r.showIndicator(seat);
        break;
      case "declarePairs":
        res = r.declarePairs(seat);
        break;
      case "discard":
        res = t ? r.discard(seat, t) : fail("tile not in rack");
        break;
      case "finish":
        res = t ? r.finishWith(seat, t, a.flip) : fail("tile not in rack");
        break;
      default:
        return fail("not in classic okey");
    }
    this.settle();
    return res;
  }

  /**
   * Let the AI play one full turn for a seat (bots, timeouts, dropped players).
   * mayDeclare: whether it may announce going pairs, which binds the seat for the round.
   */
  playBot(seat: number, mayDeclare = true): void {
    if (this.over || this.round.current !== seat) return;
    if (this.round instanceof ClassicRound) {
      playClassicAiTurn(this.round, seat, mayDeclare);
      this.settle();
      return;
    }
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
