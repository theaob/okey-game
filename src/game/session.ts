import type { Controller } from "./controller";

/** What the game screen needs to pick a game back up where it was left. */
export type Resume = { slots: (number | null)[]; lastRound: number; reported: number };

type Paused = { controller: Controller; resume: Resume };

/** A game left for the menu, kept so the player can carry on with it. */
let paused: Paused | null = null;

export function pauseGame(controller: Controller, resume: Resume) {
  if (paused && paused.controller !== controller) paused.controller.leave();
  controller.pause();
  controller.onUpdate = () => {};
  controller.onError = () => {};
  // An online game can close while we're on the menu: then there is nothing to go back to.
  controller.onGone = () => {
    if (paused?.controller === controller) paused = null;
  };
  paused = { controller, resume };
}

export function hasPausedGame() {
  return paused !== null;
}

/** Hands the paused game back to the game screen, which then owns it again. */
export function takePausedGame(): Paused | null {
  const p = paused;
  paused = null;
  return p;
}

/** Starting something else ends the paused game for good. */
export function endPausedGame() {
  paused?.controller.leave();
  paused = null;
}
