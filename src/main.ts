import Phaser from "phaser";
import { BootScene } from "./game/BootScene";
import { HelpScene } from "./game/HelpScene";
import { GameScene } from "./game/GameScene";
import { LobbyScene } from "./game/LobbyScene";
import { MenuScene } from "./game/MenuScene";
import { SettingsScene } from "./game/SettingsScene";
import { ShopScene } from "./game/ShopScene";
import { installBack } from "./game/back";
import { lang } from "./game/i18n";
import { installJuice } from "./game/juice";
import { loadFonts } from "./game/fonts";
import { GAME_H, GAME_W, ZOOM, fitWorld, initTextRes } from "./game/textures";
import { watchScreen } from "./game/screen";

async function boot() {
  // Let the WebView report safe-area insets and load the menu font before laying out.
  await Promise.race([loadFonts().then(() => document.fonts.ready), new Promise((r) => setTimeout(r, 2500))]);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const host = document.getElementById("game")!;
  const cssW = host.clientWidth || innerWidth;
  const cssH = host.clientHeight || innerHeight;
  // Render at the screen's real resolution (cameras zoom the world) so text is crisp.
  initTextRes(cssW, cssH);
  fitWorld(false, cssW, cssH);
  lockHeightWhileTyping(host);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: Math.round(GAME_W * ZOOM),
    height: Math.round(GAME_H * ZOOM),
    backgroundColor: "#1b4d37",
    pixelArt: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 2 },
    scene: [BootScene, MenuScene, LobbyScene, ShopScene, SettingsScene, HelpScene, GameScene],
  });

  installJuice(game);
  installBack();
  document.documentElement.lang = lang();

  // Handle for automated UI tests.
  (window as unknown as { __okey: Phaser.Game }).__okey = game;
  watchScreen(game);
}

/**
 * On Android the WebView shrinks when the on-screen keyboard opens. Phaser would then
 * squeeze the whole game into the space above the keyboard (a narrow column in the
 * middle). Pin the game to the tallest height seen for this width, so the keyboard
 * just slides over the lower part of the screen instead.
 */
function lockHeightWhileTyping(host: HTMLElement) {
  let w = host.clientWidth;
  let h = host.clientHeight;
  host.style.height = `${h}px`;
  window.addEventListener("resize", () => {
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    if (vw !== w || vh > h) {
      w = vw;
      h = vh;
      host.style.height = `${h}px`;
    }
  });
}

void boot();
