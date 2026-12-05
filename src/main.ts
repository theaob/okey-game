import Phaser from "phaser";
import { BootScene } from "./game/BootScene";
import { GameScene } from "./game/GameScene";
import { LobbyScene } from "./game/LobbyScene";
import { MenuScene } from "./game/MenuScene";
import { ShopScene } from "./game/ShopScene";
import { GAME_H, GAME_W } from "./game/textures";

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: GAME_W,
  height: GAME_H,
  backgroundColor: "#1b1424",
  pixelArt: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 2 },
  scene: [BootScene, MenuScene, LobbyScene, ShopScene, GameScene],
});

// Handle for automated UI tests.
(window as unknown as { __okey: Phaser.Game }).__okey = game;
