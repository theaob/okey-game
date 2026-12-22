import Phaser from "phaser";
import { COSMETICS, CosmeticItem, isEarned, levelFor, owns } from "../core/economy";
import { account } from "./account";
import { onBack } from "./back";
import { t, tMsg } from "./i18n";
import { PAL, hex } from "./palette";
import { CoinOffer, buyCoinPack, coinOffers } from "./store";
import { GAME_W, TABLES, ensureTileSkin, panelTexture, rackPreviewKey, tableKey, tileKey, tileScale, useTileSkin } from "./textures";
import { centerOnTallScreens, type Button, makeButton, makeLabel, topY, fitCamera } from "./ui";

type Tab = "tile" | "table" | "rack" | "coins";

export class ShopScene extends Phaser.Scene {
  private tab: Tab = "tile";
  private tabs: { tab: Tab; on: Button; off: Button }[] = [];
  private rows: Phaser.GameObjects.GameObject[] = [];
  private coinsLbl: Phaser.GameObjects.Image | null = null;
  private msg: Phaser.GameObjects.Image | null = null;
  private offers: CoinOffer[] | null = null;
  private bg!: Phaser.GameObjects.Image;

  constructor() {
    super("shop");
  }

  create() {
    fitCamera(this);
    account.connect();
    this.bg = this.add.image(0, centerOnTallScreens(this), tableKey(this, account.profile.equipped.table)).setOrigin(0);
    makeButton(this, 32, topY(18), 58, t("Back"), () => this.scene.start("menu"));
    makeLabel(this, GAME_W / 2, 50, t("Shop"), PAL.gold, 3);
    this.add.image(GAME_W - 70, topY(18), "coin").setScale(2);
    const tabs: [Tab, string][] = [["tile", t("Tiles")], ["table", t("Tables")], ["rack", t("Racks")], ["coins", t("Coins")]];
    this.tabs = [];
    // Two buttons per tab, one in each tone: the open tab is the red one.
    tabs.forEach(([tab, label], i) => {
      const mk = (tone: "red" | "black") => makeButton(this, 39 + i * 70, 84, 62, label, () => this.show(tab), true, 2, tone);
      this.tabs.push({ tab, on: mk("red"), off: mk("black") });
    });
    const off3 = account.onNotice((m) => this.say(m, PAL.gold));
    const off1 = account.onChange(() => this.show(this.tab));
    const off2 = account.onError((m) => this.say(tMsg(m), PAL.danger));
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
    this.coinsLbl?.destroy();
    this.coinsLbl = makeLabel(this, GAME_W - 60, topY(18), `${p.coins}`, PAL.gold, 2).setOrigin(0, 0.5);
    if (tab === "coins") return this.showCoins();

    COSMETICS.filter((c) => c.kind === tab).forEach((item, i) => this.itemRow(item, 136 + i * 62));
    this.keep(makeLabel(this, GAME_W / 2, 470, p.wins === 1 ? t("Level {0} · {1} win", levelFor(p.xp), 1) : t("Level {0} · {1} wins", levelFor(p.xp), p.wins), PAL.hint));
  }

  private keep<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.rows.push(o);
    return o;
  }

  private itemRow(item: CosmeticItem, y: number) {
    const p = account.profile;
    this.keep(this.add.image(GAME_W / 2, y, panelTexture(this, 276, 56)));
    // Preview.
    if (item.kind === "tile") {
      const skin = ensureTileSkin(this, item.id);
      this.keep(this.add.image(28, y, tileKey(0, 7, false, false, skin)).setScale(tileScale()));
      this.keep(this.add.image(51, y, tileKey(2, 12, false, false, skin)).setScale(tileScale()));
    } else if (item.kind === "rack") {
      this.keep(this.add.image(39, y, rackPreviewKey(this, item.id)));
      const skin = ensureTileSkin(this, p.equipped.tile);
      this.keep(this.add.image(18, y - 17, tileKey(1, 10, false, false, skin)).setOrigin(0).setScale(tileScale()));
      this.keep(this.add.image(40, y - 17, tileKey(3, 11, false, false, skin)).setOrigin(0).setScale(tileScale()));
    } else {
      const [hi, base, shade] = TABLES[item.id]!;
      this.keep(this.add.rectangle(39, y, 34, 30, hex(shade)).setStrokeStyle(1, 0x1b1424));
      this.keep(this.add.rectangle(39, y - 2, 26, 20, hex(base)));
      this.keep(this.add.rectangle(37, y - 4, 14, 10, hex(hi)));
    }
    const equipped = p.equipped[item.kind] === item.id;
    const have = owns(p, item.id);
    let hint = "";
    if (!have && item.unlock.level) hint = t("Level {0}", item.unlock.level);
    else if (!have && item.unlock.wins) hint = t("{0} wins needed", item.unlock.wins);
    else if (isEarned(p, item) && (item.unlock.level || item.unlock.wins)) hint = t("Unlocked");
    this.keep(makeLabel(this, 70, hint ? y - 8 : y, t(item.name), PAL.white).setOrigin(0, 0.5));
    if (hint) this.keep(makeLabel(this, 70, y + 8, hint, PAL.hint).setOrigin(0, 0.5));

    const bx = 236;
    if (equipped) this.keep(makeLabel(this, bx, y, t("In use"), PAL.gold));
    else if (have) this.keep(makeButton(this, bx, y, 80, t("Equip"), () => account.equip(item.id), true, 2, "blue"));
    else if (item.unlock.coins) {
      const price = item.unlock.coins;
      this.keep(makeButton(this, bx + 6, y, 68, `${price}`, () => account.buy(item.id), p.coins >= price, 2, "blue"));
      this.keep(this.add.image(bx - 34, y - 2, "coin").setScale(2).setDepth(5));
    } else this.keep(makeLabel(this, bx, y, t("Locked"), PAL.btnOffText));
  }

  private async showCoins() {
    this.keep(makeLabel(this, GAME_W / 2, 120, t("For gifts and skins"), PAL.hint));
    this.keep(makeLabel(this, GAME_W / 2, 136, t("Never affects winning"), PAL.hint));
    if (!this.offers) {
      const loading = this.keep(makeLabel(this, GAME_W / 2, 180, t("Loading…"), PAL.white));
      try {
        this.offers = await coinOffers();
      } catch {
        this.offers = [];
      }
      loading.destroy();
      if (this.tab !== "coins") return;
    }
    if (this.offers.length === 0) this.keep(makeLabel(this, GAME_W / 2, 180, t("Store unavailable"), PAL.danger));
    this.offers.forEach((o, i) => {
      const y = 180 + i * 62;
      this.keep(this.add.image(GAME_W / 2, y, panelTexture(this, 276, 56)));
      for (let k = 0; k <= i; k++) this.keep(this.add.image(24 + k * 5, y - k * 2, "coin").setScale(2));
      this.keep(makeLabel(this, 50, y, `${o.coins}`, PAL.gold, 3).setOrigin(0, 0.5));
      this.keep(makeButton(this, 222, y, 108, o.price, () => this.buyPack(o), true, 2, "blue"));
    });
    const [dailyLabel, dailyReady] = account.dailyLabel(t("Daily bonus +50"));
    this.keep(makeButton(this, GAME_W / 2, 380, 200, dailyLabel, () => account.daily(), dailyReady, 2, "red"));
  }

  private async buyPack(o: CoinOffer) {
    try {
      const token = await buyCoinPack(o.productId);
      if (!token) return this.say(t("Purchase cancelled"), PAL.ivory);
      account.creditPurchase(o.productId, token);
      this.say(t("Thank you! Adding coins…"), PAL.gold);
    } catch {
      this.say(t("Purchase failed"), PAL.danger);
    }
  }

  private say(s: string, color: string) {
    this.msg?.destroy();
    this.msg = makeLabel(this, GAME_W / 2, 494, s, color, s.length > 34 ? 1 : 2);
    this.time.delayedCall(2500, () => this.msg?.destroy());
  }
}
