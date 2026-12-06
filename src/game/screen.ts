import Phaser from "phaser";
import { Capacitor } from "@capacitor/core";
import { ScreenOrientation } from "@capacitor/screen-orientation";
import { GAME_H, GAME_W, LANDSCAPE, ZOOM, fitWorld } from "./textures";

/**
 * Screen orientation. Menus are laid out for portrait only; the play screen also has a
 * landscape layout. On the phone, menus lock the screen to portrait and the play screen
 * lets it rotate. When the world changes shape, the game emits "relayout" and the play
 * screen rebuilds itself for the new size.
 */
let wantLandscape = false;

function hostSize(): [number, number] {
  const host = document.getElementById("game");
  return [host?.clientWidth || innerWidth, host?.clientHeight || innerHeight];
}

/** Size the world and canvas for the current screen. Returns true when anything changed. */
export function applyScreen(game: Phaser.Game): boolean {
  const [w, h] = hostSize();
  const land = wantLandscape && w > h;
  const before = `${LANDSCAPE}:${GAME_W}x${GAME_H}`;
  fitWorld(land, w, h);
  game.scale.setGameSize(Math.round(GAME_W * ZOOM), Math.round(GAME_H * ZOOM));
  return before !== `${LANDSCAPE}:${GAME_W}x${GAME_H}`;
}

/** The play screen calls this with true on entry; menus with false. */
export function allowLandscape(game: Phaser.Game, on: boolean) {
  wantLandscape = on;
  if (Capacitor.isNativePlatform()) {
    const p = on ? ScreenOrientation.unlock() : ScreenOrientation.lock({ orientation: "portrait" });
    p.catch(() => {});
  }
  applyScreen(game);
}

/** Re-fit on rotation and window resizes; tells the scenes when the world changed shape. */
export function watchScreen(game: Phaser.Game) {
  let queued = false;
  const check = () => {
    queued = false;
    const wasLand = LANDSCAPE;
    const [w, h] = hostSize();
    // Only a change of layout needs a rebuild; FIT scaling covers plain window resizes.
    if ((wantLandscape && w > h) !== wasLand && applyScreen(game)) game.events.emit("relayout");
  };
  window.addEventListener("resize", () => {
    if (queued) return;
    queued = true;
    // Let the page settle its new size (and the keyboard height pin) first.
    setTimeout(() => requestAnimationFrame(check), 120);
  });
}
