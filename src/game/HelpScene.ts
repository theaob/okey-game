import Phaser from "phaser";
import { account } from "./account";
import { onBack } from "./back";
import { t } from "./i18n";
import { PAL } from "./palette";
import { LEDGE, board, bottomY, grow, recess, topBar } from "./shelf";
import { GAME_W, TILE_H, TILE_W, labelWidth, tableKey, tileKey, tileScale, useTileSkin } from "./textures";
import { centerOnTallScreens, fitCamera, makeButton, makeLabel, topY } from "./ui";

/** A tile to show: color and value, a false joker, one lying face down, or a gap between sets. */
type Show = [number, number] | "joker" | "back" | "gap";
type Group = { tiles: Show[]; caption: string; /** Star this tile as the okey. */ okey?: number };
type Page = { title: string; groups: Group[]; text: string[] };

const pages = (): Page[] => [
  {
    title: t("The goal"),
    groups: [
      { tiles: [[2, 4], [2, 5], [2, 6]], caption: t("Run: one color, in order") },
      { tiles: [[0, 9], [1, 9], [3, 9]], caption: t("Group: one number, all colors different") },
    ],
    text: [t("Be the first to fit all 14 tiles into runs and groups of three or more."), t("A 1 can also follow 13, but 13-1-2 doesn't count.")],
  },
  {
    title: t("Your turn"),
    groups: [
      { tiles: ["back"], caption: t("Draw from the pile") },
      { tiles: [[1, 7]], caption: t("Or take the last discard") },
    ],
    text: [t("You can only take the tile thrown by the player on your left."), t("Then throw one tile: drag it onto Drop, or flick it out of your rack.")],
  },
  {
    title: t("The okey"),
    groups: [
      { tiles: [[0, 5], [0, 6]], caption: t("Indicator 5, so red 6 is the okey"), okey: 1 },
      { tiles: ["joker"], caption: t("False joker: plays as the okey's number") },
    ],
    text: [t("The okey stands in for any tile you need."), t("Holding the indicator's twin on your first turn? Tap the indicator: everyone else loses 1 point.")],
  },
  {
    title: t("Going out"),
    groups: [
      { tiles: [[0, 3], [0, 4], [0, 5], "gap", [0, 9], [2, 9], [3, 9], "gap", [1, 1], [1, 2], [1, 3], [1, 4], "gap", [0, 12], [1, 12], [2, 12], [3, 12]], caption: t("A complete hand") },
      { tiles: [[0, 2], [0, 2], "gap", [1, 5], [1, 5], "gap", [2, 7], [2, 7], "gap", [3, 8], [3, 8], "gap", [0, 10], [0, 10], "gap", [1, 11], [1, 11], "gap", [3, 13], [3, 13]], caption: t("Or go out with seven pairs") },
    ],
    text: [
      t("When your hand is complete, tap Finish, or drop the spare tile on another player's rack."),
      t("Everyone starts with 20 points. The others lose 2 when you go out, 4 if you throw an okey or finish with pairs, 8 for both."),
      t("The game ends when someone reaches 0."),
    ],
  },
];

/** Breaks text into lines that fit. */
function wrap(s: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of s.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && labelWidth(`${last} ${word}`) <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** The rules of classic okey, a page at a time. */
export class HelpScene extends Phaser.Scene {
  private page = 0;
  private from = "menu";

  constructor() {
    super("help");
  }

  create(data: { from?: string; page?: number }) {
    this.page = data?.page ?? 0;
    this.from = data?.from ?? "menu";
    fitCamera(this);
    useTileSkin(this, account.profile.equipped.tile);
    this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    const exit = () => this.scene.start(this.from);
    topBar(this, t("How to play"), t("Back"), exit);
    onBack(this, exit);

    const all = pages();
    const { title, groups, text } = all[this.page]!;
    const top = topY(48);
    const room = bottomY() - 46 - top;
    // Tiles grow with the screen; a whole hand still has to fit on one shelf.
    const big = 1.5 + grow(0.008, 1);
    const sizeOf = (g: Group) => Math.min(big, 262 / g.tiles.reduce((w, x) => w + (x === "gap" ? 6 : TILE_W + 1), 0));
    const shelfAt = (i: number) => groups.slice(0, i + 1).reduce((y, g) => y + TILE_H * sizeOf(g) + 40, 4);
    const LINE = 16;
    const blocks = text.map((s) => wrap(s, 244));
    const need = blocks.reduce((n, b) => n + b.length * LINE, 0) + (blocks.length - 1) * 8;
    const h = Math.min(room, shelfAt(groups.length - 1) + LEDGE + 28 + need + 34);
    board(this, top, h, groups.map((_, i) => shelfAt(i)));
    makeLabel(this, GAME_W / 2, top + 20, title, PAL.gold, 3);

    groups.forEach((g, i) => {
      const y = top + shelfAt(i);
      const k = sizeOf(g);
      const gap = g.tiles.length > 6 ? k : 4;
      const wide = (x: Show) => (x === "gap" ? 6 * k : TILE_W * k + gap);
      let left = GAME_W / 2 - (g.tiles.reduce((w, x) => w + wide(x), 0) - gap) / 2;
      g.tiles.forEach((tile, j) => {
        const x = left + (TILE_W * k) / 2;
        left += wide(tile);
        if (tile === "gap") return;
        const key = tile === "back" ? "tile-back" : tile === "joker" ? tileKey(0, 0, true) : tileKey(tile[0], tile[1], false);
        this.add.image(x, y, key).setOrigin(0.5, 1).setScale(k * tileScale());
        if (g.okey === j) this.add.image(x + (TILE_W * k) / 2 - 3, y - TILE_H * k + 3, "okey-mark").setScale(2);
      });
      makeLabel(this, GAME_W / 2, y + LEDGE + 11, g.caption, PAL.ivory, labelWidth(g.caption) > 268 ? 1 : 2);
    });

    const textTop = top + shelfAt(groups.length - 1) + LEDGE + 28;
    const textH = top + h - 10 - textTop;
    recess(this, GAME_W / 2, textTop + textH / 2, 264, textH);
    let y = textTop + Math.max(6, (textH - need) / 2) + LINE / 2;
    for (const b of blocks) {
      for (const line of b) {
        makeLabel(this, GAME_W / 2, y, line);
        y += LINE;
      }
      y += 8;
    }

    const by = bottomY() - 20;
    const turn = (d: number) => this.scene.restart({ from: this.from, page: this.page + d });
    if (this.page > 0) makeButton(this, 58, by, 100, t("Previous"), () => turn(-1));
    const last = this.page === all.length - 1;
    makeButton(this, GAME_W - 58, by, 100, last ? t("Got it") : t("Next"), () => (last ? exit() : turn(1)), true, 2, "red");
    all.forEach((_, i) => this.add.rectangle(GAME_W / 2 + (i - (all.length - 1) / 2) * 12, by, 6, 6, i === this.page ? 0xf2c14e : 0x1b1424).setStrokeStyle(1, 0x1b1424));
  }
}
