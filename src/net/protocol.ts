import type { Action, GameMode } from "../core/match";
import type { Profile } from "../core/economy";
import type { TableView } from "../core/view";

export interface SeatSummary {
  name: string;
  bot: boolean;
  connected: boolean;
  host: boolean;
}

export type ClientMsg =
  | { t: "hello"; token: string; name: string }
  | { t: "create"; mode?: GameMode }
  | { t: "join"; code: string }
  /** Quick match: seat me at an open public table (a new one if none is waiting). */
  | { t: "quick" }
  | { t: "start" }
  | { t: "act"; action: Action }
  | { t: "next" }
  | { t: "leave" }
  | { t: "profile" }
  | { t: "buy"; item: string }
  | { t: "equip"; item: string }
  | { t: "daily" }
  /** Play Games signed this player in; code proves who they are to the server, once. */
  | { t: "playGames"; code: string }
  /** Switch to the saved progress the server just reported. */
  | { t: "useSaved" }
  | { t: "solo"; won: boolean }
  | { t: "iap"; product: string; token: string }
  | { t: "gift"; to: number; gift: string }
  /** A puff on the hookah. Costs nothing and changes nothing in the game. */
  | { t: "puff" }
  | { t: "report"; seat: number };

export type ServerMsg =
  | { t: "welcome"; token: string }
  | { t: "room"; code: string; seats: (SeatSummary | null)[]; you: number; started: boolean; mode: GameMode; quick?: boolean; startsIn?: number | null }
  /** now: the server's clock, so clients can correct view.turnDeadline for their own. */
  | { t: "state"; view: TableView; now?: number }
  | { t: "error"; msg: string }
  | { t: "left" }
  | { t: "profile"; profile: Profile }
  | { t: "gift"; from: number; to: number; gift: string }
  /** Another player at the table took a puff on their hookah. */
  | { t: "puff"; from: number }
  /** Sent with a requested profile: the running game that still has this player's seat, if any. */
  | { t: "seat"; code: string | null }
  /**
   * Answer to playGames. linked: this progress is kept with their Google account.
   * saved: the account already has other progress, theirs to switch to.
   * taken: this progress is already kept with a different Google account.
   * off: the server isn't set up for it, or Google couldn't be asked.
   */
  | { t: "playGames"; state: "linked" | "taken" | "off" }
  | { t: "playGames"; state: "saved"; level: number; coins: number }
  /** The restored player's token: say hello with it from now on. */
  | { t: "restored"; token: string }
  | { t: "iapDone"; token: string; ok: boolean }
  | { t: "reported"; seat: number };

export const TURN_MS = 30_000;
/** Turn limit for a player who let their last turn time out, until they play again. */
export const IDLE_TURN_MS = 10_000;
export const BOT_DELAY_MS = 800;
export const DROPPED_DELAY_MS = 2_000;
/** A running game waits this long for someone to return after every player dropped. */
export const EMPTY_ROOM_MS = 180_000;
export const NEXT_ROUND_MS = 15_000;
/** Every round opens with a dealing animation; nobody may act until it ends. */
export const DEAL_MS = 2_000;
/** Server-side slack for clients whose clocks or animations run a little early. */
export const DEAL_GRACE_MS = 300;
/** One hookah puff at most this often. */
export const PUFF_MS = 4_000;
export const ROOM_CODE_LEN = 4;
/** A quick match table waits this long for other players, then bots fill the empty seats. */
export const QUICK_WAIT_MS = 20_000;
/** Someone who joins a quick match table late still gets this long to see who is there. */
export const QUICK_MIN_WAIT_MS = 5_000;
