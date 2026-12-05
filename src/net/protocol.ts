import type { Action } from "../core/match";
import type { TableView } from "../core/view";

export interface SeatSummary {
  name: string;
  bot: boolean;
  connected: boolean;
  host: boolean;
}

export type ClientMsg =
  | { t: "hello"; token: string; name: string }
  | { t: "create" }
  | { t: "join"; code: string }
  | { t: "start" }
  | { t: "act"; action: Action }
  | { t: "next" }
  | { t: "leave" };

export type ServerMsg =
  | { t: "welcome"; token: string }
  | { t: "room"; code: string; seats: (SeatSummary | null)[]; you: number; started: boolean }
  | { t: "state"; view: TableView }
  | { t: "error"; msg: string }
  | { t: "left" };

export const TURN_MS = 30_000;
export const BOT_DELAY_MS = 800;
export const DROPPED_DELAY_MS = 2_000;
export const NEXT_ROUND_MS = 15_000;
export const ROOM_CODE_LEN = 4;
