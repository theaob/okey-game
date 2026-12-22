import type Phaser from "phaser";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

/** What Back does on the screen showing now. */
let handler: (() => void) | null = null;

/** Sets what Android's Back button (or Escape in a browser) does while this scene is up. */
export function onBack(scene: Phaser.Scene, fn: () => void) {
  handler = fn;
  scene.events.once("shutdown", () => {
    // The next scene may have set its own already.
    if (handler === fn) handler = null;
  });
}

/** On the menu, Back puts the app away like the Home button; the game stays as it was. */
export function putAway() {
  if (Capacitor.isNativePlatform()) void App.minimizeApp();
}

export function installBack() {
  // Listening replaces Android's default, which would close the app mid-game.
  if (Capacitor.isNativePlatform()) void App.addListener("backButton", () => handler?.());
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") handler?.();
  });
}
