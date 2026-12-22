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
  /** Ask for the code that brings this profile back after a reinstall. */
  | { t: "recovery" }
  /** Become the player behind a recovery code. */
  | { t: "restore"; code: string }
  | { t: "solo"; won: boolean }
  | { t: "iap"; product: string; token: string }
  | { t: "gift"; to: number; gift: string }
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
  /** Sent with a requested profile: the running game that still has this player's seat, if any. */
  | { t: "seat"; code: string | null }
  | { t: "recovery"; code: string }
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
export const ROOM_CODE_LEN = 4;
/** A quick match table waits this long for other players, then bots fill the empty seats. */
export const QUICK_WAIT_MS = 20_000;
/** Someone who joins a quick match table late still gets this long to see who is there. */
export const QUICK_MIN_WAIT_MS = 5_000;
