import Phaser from "phaser";
import { COSMETICS, CosmeticItem, levelFor, owns } from "../core/economy";
import { account } from "./account";
import { onBack } from "./back";
import { t, tMsg } from "./i18n";
import { PAL } from "./palette";
import { LEDGE, board, bottomY, coinCount, recess, tableSwatchKey, toast, topBar } from "./shelf";
import { CoinOffer, buyCoinPack, coinOffers } from "./store";
import { GAME_W, RACK_H, RACK_ROWS, TILE_H, TILE_W, ensureTileSkin, labelWidth, rackPreviewKey, tableKey, tileKey, tileScale, useTileSkin } from "./textures";
import { centerOnTallScreens, type Button, makeButton, makeLabel, topY, fitCamera } from "./ui";

type Tab = "tile" | "table" | "rack" | "coins";

export class ShopScene extends Phaser.Scene {
  private tab: Tab = "tile";
  private tabs: { tab: Tab; on: Button; off: Button }[] = [];
  private rows: Phaser.GameObjects.GameObject[] = [];
  private offers: CoinOffer[] | null = null;
  private bg!: Phaser.GameObjects.Image;

  constructor() {
    super("shop");
  }

  create() {
    fitCamera(this);
    account.connect();
    this.bg = this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    topBar(this, t("Shop"), t("Back"), () => this.scene.start("menu"));
    this.rows = [];
    // Ask the store again if it gave us nothing last time.
    if (!this.offers?.length) this.offers = null;
    const tabs: [Tab, string][] = [["tile", t("Tiles")], ["table", t("Tables")], ["rack", t("Racks")], ["coins", t("Coins")]];
    this.tabs = [];
    // Two buttons per tab, one in each tone: the open tab is an ivory tile, the rest are wood.
    tabs.forEach(([tab, label], i) => {
      const mk = (tone: "red" | "wood") => makeButton(this, 39 + i * 70, topY(58), 66, label, () => this.show(tab), true, 2, tone);
      this.tabs.push({ tab, on: mk("red"), off: mk("wood") });
    });
    const off3 = account.onNotice((m) => toast(this, m, PAL.gold));
    const off1 = account.onChange(() => this.show(this.tab));
    const off2 = account.onError((m) => toast(this, tMsg(m), PAL.danger));
    this.events.once("shutdown", () => {
      off1();
      off2();
      off3();
    });
    onBack(this, () => this.scene.start("menu"));
    this.show("tile");
  }

  private show(tab: Tab) {
    this.tab = tab;
    for (const b of this.tabs) {
      b.on.setVisible(b.tab === tab);
      b.off.setVisible(b.tab !== tab);
    }
    for (const o of this.rows) o.destroy();
    this.rows = [];
    const p = account.profile;
    this.bg.setTexture(tableKey(this, p.equipped.table));
    useTileSkin(this, p.equipped.tile);
    coinCount(this, p.coins).forEach((o) => this.keep(o));
    if (tab === "coins") return void this.showCoins();

    // The first item gets a shelf to itself, the rest stand two to a shelf.
    const items = COSMETICS.filter((c) => c.kind === tab);
    const rows = 1 + Math.ceil((items.length - 1) / 2);
    const [top, rowH] = this.shelves(rows, 28, 58);
    items.forEach((item, i) => {
      const y = top + rowH * (Math.floor((i + 1) / 2) + 1);
      if (i === 0) this.item(item, GAME_W / 2, y - 58, rowH - 66, true);
      else this.item(item, GAME_W / 2 + (i % 2 ? -67 : 67), y - 58, rowH - 66, false);
    });
    this.keep(makeLabel(this, GAME_W / 2, bottomY() - 17, p.wins === 1 ? t("Level {0} · {1} win", levelFor(p.xp), 1) : t("Level {0} · {1} wins", levelFor(p.xp), p.wins), PAL.hint, 1));
  }

  private keep<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.rows.push(o);
    return o;
  }

  /**
   * The board under the tabs, with evenly spaced shelves, each `below` px above the end of
   * its row. Returns the top and the row height.
   */
  private shelves(rows: number, footer: number, below: number): [number, number] {
    const top = topY(80);
    const h = bottomY() - top;
    const rowH = (h - footer) / rows;
    this.keep(board(this, top, h, Array.from({ length: rows }, (_, i) => rowH * (i + 1) - below)));
    return [top, rowH];
  }

  /** One item: standing on the shelf at y, at most h tall, with its name and button below. */
  private item(item: CosmeticItem, x: number, y: number, h: number, wide: boolean) {
    const p = account.profile;
    if (item.kind === "tile") {
      const skin = ensureTileSkin(this, item.id);
      const faces: [number, number, boolean][] = wide ? [[0, 7, false], [1, 8, false], [2, 12, false], [3, 1, false], [0, 0, true]] : [[0, 7, false], [2, 12, false]];
      const k = Math.min(wide ? 2.4 : 2.8, h / TILE_H);
      faces.forEach(([c, n, joker], i) =>
        this.keep(this.add.image(x + (i - (faces.length - 1) / 2) * (TILE_W * k + 5), y, tileKey(c, n, joker, false, skin)).setOrigin(0.5, 1).setScale(k * tileScale())),
      );
    } else if (item.kind === "rack") {
      const w = wide ? 240 : 116;
      // The whole two-row rack where there is room for it, else a single row.
      const rows = h >= RACK_H ? RACK_ROWS : [5];
      const rackH = h >= RACK_H ? RACK_H : 44;
      this.keep(this.add.image(x, y, rackPreviewKey(this, item.id, w, rackH, rows)).setOrigin(0.5, 1));
      const skin = ensureTileSkin(this, p.equipped.tile);
      const n = wide ? 5 : 2;
      for (let i = 0; i < n; i++)
        rows.forEach((ry, row) =>
          this.keep(this.add.image(x - w / 2 + 12 + i * 23, y - rackH + ry, tileKey(row ? 2 : 1, 9 + i, false, false, skin)).setOrigin(0).setScale(tileScale())),
        );
    } else this.keep(this.add.image(x, y, tableSwatchKey(this, item.id, wide ? 240 : 112, Math.round(Math.min(h, 96)))).setOrigin(0.5, 1));

    const under = y + LEDGE;
    if (wide) this.keep(makeLabel(this, 18, under + 20, t(item.name)).setOrigin(0, 0.5));
    else this.keep(makeLabel(this, x, under + 10, t(item.name), PAL.white, labelWidth(t(item.name)) > 126 ? 1 : 2));
    this.state(item, wide ? GAME_W - 73 : x, under + (wide ? 20 : 34));
  }

  /** What you can do with an item: use it, buy it, or how to earn it. */
  private state(item: CosmeticItem, x: number, y: number) {
    const p = account.profile;
    const W = 116;
    const price = item.unlock.coins;
    if (p.equipped[item.kind] === item.id) this.plate(x, y, W, t("In use"), PAL.gold);
    else if (owns(p, item.id)) this.keep(makeButton(this, x, y, W, t("Equip"), () => account.equip(item.id), true, 2, "blue"));
    else if (price) {
      this.keep(makeButton(this, x, y, W, `   ${price}`, () => account.buy(item.id), p.coins >= price, 2, "blue"));
      this.keep(this.add.image(x - labelWidth(`${price}`) / 2 - 5, y - 3, "coin").setScale(2));
    } else {
      const { level, wins } = item.unlock;
      this.plate(x, y, W, level ? t("Level {0}", level) : wins ? t("{0} wins needed", wins) : t("Locked"), PAL.hint);
    }
  }

  private plate(x: number, y: number, w: number, s: string, color: string) {
    this.keep(recess(this, x, y, w, 26));
    this.keep(makeLabel(this, x, y, s, color, labelWidth(s) > w - 6 ? 1 : 2));
  }

  private async showCoins() {
    const [top, rowH] = this.shelves(4, 34, 14);
    this.keep(makeLabel(this, GAME_W / 2, bottomY() - 31, t("For gifts and skins"), PAL.hint, 1));
    this.keep(makeLabel(this, GAME_W / 2, bottomY() - 18, t("Never affects winning"), PAL.hint, 1));
    const shelfY = (i: number) => top + rowH * (i + 1) - 14;
    const [dailyLabel, dailyReady] = account.dailyLabel(t("Daily bonus +50"));
    this.keep(makeButton(this, GAME_W / 2, shelfY(3) - 24, 240, dailyLabel, () => account.daily(), dailyReady, 2, "red"));
    if (!this.offers) {
      const loading = this.keep(makeLabel(this, GAME_W / 2, shelfY(0) - 24, t("Loading…"), PAL.white));
      try {
        this.offers = await coinOffers();
      } catch {
        this.offers = [];
      }
      if (!loading.active) return; // another tab, or another screen, by now
      loading.destroy();
    }
    if (this.offers.length === 0) this.keep(makeLabel(this, GAME_W / 2, shelfY(0) - 24, t("Store unavailable"), PAL.ivory));
    this.offers.forEach((o, i) => {
      const y = shelfY(i);
      // One, two or three piles of coins, by pack.
      for (let k = 0; k <= i; k++)
        for (let j = 0; j < 3 + i; j++) this.keep(this.add.image(30 + k * 19, y - 11 - j * 5, "coin").setScale(3));
      this.keep(makeLabel(this, 94, y - 24, `${o.coins}`, PAL.gold, 3).setOrigin(0, 0.5));
      this.keep(makeButton(this, GAME_W - 66, y - 24, 104, o.price, () => this.buyPack(o), true, 2, "blue"));
    });
  }

  private async buyPack(o: CoinOffer) {
    try {
      const token = await buyCoinPack(o.productId);
      if (!token) return toast(this, t("Purchase cancelled"), PAL.ivory);
      account.creditPurchase(o.productId, token);
      toast(this, t("Thank you! Adding coins…"), PAL.gold);
    } catch {
      toast(this, t("Purchase failed"), PAL.danger);
    }
  }
}
