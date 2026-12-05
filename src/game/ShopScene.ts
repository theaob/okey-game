import Phaser from "phaser";
import { COSMETICS, CosmeticItem, isEarned, levelFor, owns } from "../core/economy";
import { account } from "./account";
import { PAL, hex } from "./palette";
import { CoinOffer, buyCoinPack, coinOffers } from "./store";
import { GAME_W, TABLES, ensureTileSkin, panelTexture, tableKey, tileKey, useTileSkin } from "./textures";
import { makeButton, makeLabel } from "./ui";

type Tab = "tile" | "table" | "coins";

export class ShopScene extends Phaser.Scene {
  private tab: Tab = "tile";
  private rows: Phaser.GameObjects.GameObject[] = [];
  private coinsLbl: Phaser.GameObjects.Image | null = null;
  private msg: Phaser.GameObjects.Image | null = null;
  private offers: CoinOffer[] | null = null;
  private bg!: Phaser.GameObjects.Image;

  constructor() {
    super("shop");
  }

  create() {
    account.connect();
    this.bg = this.add.image(0, 0, tableKey(this, account.profile.equipped.table)).setOrigin(0);
    makeButton(this, 22, 10, 36, "BACK", () => this.scene.start("menu"));
    makeLabel(this, GAME_W / 2, 40, "SHOP", PAL.gold, 3);
    this.add.image(GAME_W - 64, 12, "coin");
    const tabs: [Tab, string, number][] = [["tile", "TILES", 54], ["table", "TABLES", 144], ["coins", "COINS", 234]];
    for (const [t, label, x] of tabs) makeButton(this, x, 70, 84, label, () => this.show(t));
    const off1 = account.onChange(() => this.show(this.tab));
    const off2 = account.onError((m) => this.say(m.toUpperCase(), PAL.danger));
    this.events.once("shutdown", () => {
      off1();
      off2();
    });
    this.show("tile");
  }

  private show(tab: Tab) {
    this.tab = tab;
    for (const o of this.rows) o.destroy();
    this.rows = [];
    const p = account.profile;
    this.bg.setTexture(tableKey(this, p.equipped.table));
    useTileSkin(this, p.equipped.tile);
    this.coinsLbl?.destroy();
    this.coinsLbl = makeLabel(this, GAME_W - 56, 12, `${p.coins}`, PAL.gold, 2).setOrigin(0, 0.5);
    if (tab === "coins") return this.showCoins();

    COSMETICS.filter((c) => c.kind === tab).forEach((item, i) => this.itemRow(item, 110 + i * 46));
    this.keep(makeLabel(this, GAME_W / 2, 470, `LEVEL ${levelFor(p.xp)}  WINS ${p.wins}`, PAL.ivoryShade));
  }

  private keep<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.rows.push(o);
    return o;
  }

  private itemRow(item: CosmeticItem, y: number) {
    const p = account.profile;
    this.keep(this.add.image(GAME_W / 2, y, panelTexture(this, 260, 40)));
    // Preview.
    if (item.kind === "tile") {
      const skin = ensureTileSkin(this, item.id);
      this.keep(this.add.image(36, y, tileKey(0, 7, false, false, skin)));
      this.keep(this.add.image(54, y, tileKey(2, 12, false, false, skin)));
    } else {
      const [hi, base, shade] = TABLES[item.id]!;
      this.keep(this.add.rectangle(45, y, 34, 26, hex(shade)).setStrokeStyle(1, 0x1b1424));
      this.keep(this.add.rectangle(45, y - 2, 26, 16, hex(base)));
      this.keep(this.add.rectangle(43, y - 4, 14, 8, hex(hi)));
    }
    this.keep(makeLabel(this, 74, y - 5, item.name, PAL.ivory).setOrigin(0, 0.5));
    const equipped = p.equipped[item.kind] === item.id;
    const have = owns(p, item.id);
    let hint = "";
    if (!have && item.unlock.level) hint = `REACH LEVEL ${item.unlock.level}`;
    else if (!have && item.unlock.wins) hint = `WIN ${item.unlock.wins} ROUNDS`;
    else if (isEarned(p, item) && (item.unlock.level || item.unlock.wins)) hint = "UNLOCKED";
    if (hint) this.keep(makeLabel(this, 74, y + 6, hint, PAL.ivoryShade).setOrigin(0, 0.5));

    const bx = 230;
    if (equipped) this.keep(makeLabel(this, bx, y, "EQUIPPED", PAL.gold));
    else if (have) this.keep(makeButton(this, bx, y, 64, "EQUIP", () => account.equip(item.id)));
    else if (item.unlock.coins) {
      const price = item.unlock.coins;
      this.keep(makeButton(this, bx, y, 64, `${price}`, () => account.buy(item.id), p.coins >= price));
      this.keep(this.add.image(bx - 22, y, "coin").setDepth(5));
    } else this.keep(makeLabel(this, bx, y, "LOCKED", PAL.ivoryShade));
  }

  private async showCoins() {
    this.keep(makeLabel(this, GAME_W / 2, 104, "COINS BUY GIFTS AND SKINS", PAL.ivoryShade));
    this.keep(makeLabel(this, GAME_W / 2, 116, "THEY NEVER AFFECT WHO WINS", PAL.ivoryShade));
    if (!this.offers) {
      const loading = this.keep(makeLabel(this, GAME_W / 2, 160, "LOADING...", PAL.ivory));
      try {
        this.offers = await coinOffers();
      } catch {
        this.offers = [];
      }
      loading.destroy();
      if (this.tab !== "coins") return;
    }
    if (this.offers.length === 0) this.keep(makeLabel(this, GAME_W / 2, 160, "STORE UNAVAILABLE", PAL.danger));
    this.offers.forEach((o, i) => {
      const y = 150 + i * 46;
      this.keep(this.add.image(GAME_W / 2, y, panelTexture(this, 260, 40)));
      for (let k = 0; k <= i; k++) this.keep(this.add.image(36 + k * 5, y - k * 2, "coin").setScale(2));
      this.keep(makeLabel(this, 74, y, `${o.coins} COINS`, PAL.gold, 1).setOrigin(0, 0.5));
      this.keep(makeButton(this, 226, y, 72, o.price.toUpperCase(), () => this.buyPack(o)));
    });
    this.keep(makeButton(this, GAME_W / 2, 320, 140, "DAILY BONUS +50", () => account.daily()));
  }

  private async buyPack(o: CoinOffer) {
    try {
      const token = await buyCoinPack(o.productId);
      if (!token) return this.say("PURCHASE CANCELLED", PAL.ivory);
      account.creditPurchase(o.productId, token);
      this.say("THANK YOU! ADDING COINS...", PAL.gold);
    } catch {
      this.say("PURCHASE FAILED", PAL.danger);
    }
  }

  private say(s: string, color: string) {
    this.msg?.destroy();
    this.msg = makeLabel(this, GAME_W / 2, 494, s, color);
    this.time.delayedCall(2500, () => this.msg?.destroy());
  }
}
