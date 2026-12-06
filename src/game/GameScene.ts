import Phaser from "phaser";
import { bestMelds, bestPairs } from "../core/analyze";
import { finishingDiscard } from "../core/classic";
import type { GameMode } from "../core/match";
import { isPair, meldValue } from "../core/meld";
import { OPEN_PAIRS, OPEN_THRESHOLD, PLAYERS } from "../core/okey101";
import { Tile, faceOf, isWild } from "../core/tile";
import { TableView } from "../core/view";
import { DEAL_MS } from "../net/protocol";
import { GIFTS } from "../core/economy";
import { account } from "./account";
import { Controller, LocalController, OnlineController } from "./controller";
import { PAL } from "./palette";
import { EXTRA_H, GAME_H, SAFE_TOP, GAME_W, MINI_H, MINI_W, TILE_H, TILE_W, TEXT_RES, labelTexture, labelWidth, panelTexture, tableKey, tileKey, tileScale, useTileSkin } from "./textures";
import { makeButton, makeLabel, fitCamera } from "./ui";
import { TileJuice, burst, popIn, popText, ring, shake, squash } from "./juice";
import { sfx } from "./sfx";

const SLOTS = 15;
const ROWS = 2;
const RACK_X = 2;
// Bottom-anchored positions are shifted by EXTRA_H on taller phones (set in init).
let RACK_Y = 382;
const SLOT_X0 = RACK_X + 6;
const SLOT_DX = 18;
let ROW_Y = [RACK_Y + 6, RACK_Y + 33];
let TABLE = { x: 8, y: 90, w: 272, h: 170 };

/** Screen positions by seat relative to you (0 = you, then counter-clockwise). */
/** Badge centers; badges are BADGE_W x BADGE_H. */
const seats = (top: number, dy: number) =>
  [
    { badge: [144, 372 + dy], discard: [264, 346 + dy] },
    { badge: [250, 296 + dy], discard: [204, 296 + dy] },
    { badge: [144, 60 + top], discard: [84, 60 + top] },
    { badge: [38, 296 + dy], discard: [24, 346 + dy] },
  ] as const;
let SEAT = seats(0, 0);
const BADGE_W = 76;
const BADGE_H = 44;
const PILE_X = 116;
const INDICATOR_X = 158;
let MID_Y = 296;
let DY = 0;
/** Top-anchored positions sit below the notch. */
let TOP = 0;
/** Names are cut so they fit badges at the readable text size. */
const short = (n: string) => n.slice(0, 8);

type TileSprite = Phaser.GameObjects.Image & { tileId: number };

export class GameScene extends Phaser.Scene {
  private ctl!: Controller;
  private v!: TableView;
  /** Rack layout: ROWS * SLOTS cells holding tile ids. */
  private slots: (number | null)[] = [];
  private tiles = new Map<number, Tile>();
  private sprites = new Map<number, TileSprite>();
  private dynamic: Phaser.GameObjects.GameObject[] = [];
  private overlay: Phaser.GameObjects.GameObject[] = [];
  private openBtn!: ReturnType<typeof makeButton>;
  private status!: Phaser.GameObjects.Image;
  private timerLabel!: Phaser.GameObjects.Image;
  private meldBounds: { x: number; y: number; w: number; h: number }[] = [];
  private lastRound = 0;
  private errorUntil = -1;
  private indicatorImg!: Phaser.GameObjects.Image;
  private juice!: TileJuice;
  /** True while the opening deal plays; input waits and updates queue up. */
  private dealing = false;
  private pending: TableView | null = null;

  private get classic() {
    return this.v?.mode === "classic";
  }

  constructor() {
    super("game");
  }

  init(data: { controller?: Controller; mode?: GameMode }) {
    TOP = SAFE_TOP;
    DY = SAFE_TOP + EXTRA_H;
    RACK_Y = 382 + DY;
    ROW_Y = [RACK_Y + 6, RACK_Y + 33];
    MID_Y = 296 + DY;
    SEAT = seats(TOP, DY);
    TABLE = { x: 8, y: 90 + TOP, w: 272, h: 170 + EXTRA_H };
    this.ctl = data.controller ?? new LocalController(data.mode);
    this.slots = Array(SLOTS * ROWS).fill(null);
    this.sprites.clear();
    this.tiles.clear();
    this.dynamic = [];
    this.overlay = [];
    this.lastRound = 0;
    this.errorUntil = -1;
    this.dealing = false;
    this.pending = null;
  }

  create() {
    fitCamera(this);
    useTileSkin(this, account.profile.equipped.tile);
    this.add.image(0, 0, tableKey(this, account.profile.equipped.table)).setOrigin(0);
    this.juice = new TileJuice(this);
    this.add.image(RACK_X, RACK_Y, "rack").setOrigin(0);
    makeButton(this, 32, 18 + TOP, 58, "Menu", () => {
      this.ctl.leave();
      this.scene.start("menu");
    });
    makeButton(this, 40, 466 + DY, 74, "Sort", () => this.autoSort("melds"));
    makeButton(this, 118, 466 + DY, 74, "Pairs", () => this.autoSort("pairs"));
    this.openBtn = makeButton(this, 220, 466 + DY, 130, "Open 0", () => this.onOpenOrLay(), false);
    this.status = this.add.image(GAME_W / 2, 498 + DY, labelTexture(this, " ")).setScale(1 / TEXT_RES);
    this.timerLabel = this.add.image(GAME_W / 2, 346 + DY, labelTexture(this, " ")).setScale(1 / TEXT_RES).setDepth(5);

    const TR = TEXT_RES; // tile textures are hi-res: hit areas are in texture pixels
    const pile = this.add.image(PILE_X, MID_Y, "tile-back").setScale(tileScale()).setInteractive({
      hitArea: new Phaser.Geom.Rectangle(-8 * TR, -8 * TR, (TILE_W + 16) * TR, (TILE_H + 16) * TR),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true,
    });
    pile.on("pointerup", () => this.myTurn("draw") && this.ctl.act({ type: "drawPile" }));
    this.indicatorImg = this.add.image(INDICATOR_X, MID_Y, "tile-back").setScale(tileScale()).setInteractive({
      hitArea: new Phaser.Geom.Rectangle(-6 * TR, -6 * TR, (TILE_W + 12) * TR, (TILE_H + 12) * TR),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true,
    });
    this.indicatorImg.on("pointerup", () => this.v?.canShowIndicator && this.ctl.act({ type: "showIndicator" }));

    this.input.on("dragstart", (_p: Phaser.Input.Pointer, obj: TileSprite) => obj.setDepth(100));
    this.events.once("shutdown", () => (this.dealing = false));
    this.input.on("drag", (_p: Phaser.Input.Pointer, obj: TileSprite, x: number, y: number) => {
      obj.setPosition(x, y);
      this.moveMark(obj);
    });
    this.input.on("dragend", (_p: Phaser.Input.Pointer, obj: TileSprite) => this.onDrop(obj));

    this.ctl.onUpdate = (v) => this.update_(v);
    this.ctl.onError = (msg) => this.say(msg, PAL.danger, true);
    if (this.ctl.view) this.update_(this.ctl.view);
    if (this.ctl instanceof LocalController) this.ctl.start();
    if (this.ctl instanceof OnlineController) this.ctl.onGift = (from, to, gift) => this.playGift(from, to, gift);

    // Turn countdown for online games.
    this.time.addEvent({ delay: 250, loop: true, callback: () => this.tickTimer() });
  }

  // ---------- state updates ----------

  private update_(v: TableView) {
    if (this.dealing) {
      this.pending = v;
      return;
    }
    const prev = this.v;
    const newRound = v.roundNo !== this.lastRound;
    this.v = v;
    this.tiles = new Map(v.myRack.map((t) => [t.id, t]));
    if (newRound) {
      this.lastRound = v.roundNo;
      for (const o of this.overlay) o.destroy();
      this.overlay = [];
      this.slots = Array(SLOTS * ROWS).fill(null);
      v.myRack.forEach((t, i) => (this.slots[i] = t.id));
      this.autoSort("melds");
    } else this.syncRack();
    this.render();
    if (newRound && freshDeal(v)) this.playDeal();
    if (v.phase === "roundOver" && v.roundScores && this.overlay.length === 0) {
      if (!this.ctl.online) account.reportSoloRound(v.winner === v.seat);
      this.showRoundOver();
    }
    if (prev && !newRound) this.celebrate(prev);
  }

  private rel(p: number) {
    return (p - this.v.seat + PLAYERS) % PLAYERS;
  }

  private myTurn(phase?: "draw" | "discard") {
    const v = this.v;
    return !!v && !this.dealing && v.current === v.seat && v.phase !== "roundOver" && (!phase || v.phase === phase);
  }

  private leftOf(p: number) {
    return (p + PLAYERS - 1) % PLAYERS;
  }

  private onTakeDiscard() {
    const v = this.v;
    if (!this.myTurn()) return;
    if (v.phase === "draw") {
      this.ctl.act({ type: "drawDiscard" });
      if (!this.classic) this.say("Play that tile this turn", PAL.gold, true);
    } else if (v.mustPlayId !== null) this.ctl.act({ type: "undoTake" });
  }

  private onOpenOrLay() {
    const v = this.v;
    if (!this.myTurn("discard")) return;
    if (this.classic) {
      // Go out, throwing an okey when possible since that scores double.
      const t = finishingDiscard([...this.tiles.values()], v.okey);
      if (t) this.ctl.act({ type: "finish", id: t.id });
      return;
    }
    const { melds, pairs } = this.rackGroups();
    const ids = (g: Tile[]) => g.map((t) => t.id);
    if (!v.opened[v.seat]) {
      const total = melds.reduce((s, m) => s + meldValue(m, v.okey), 0);
      this.ctl.act({ type: "open", melds: (total >= OPEN_THRESHOLD ? melds : pairs).map(ids) });
    } else for (const g of v.openedWithPairs[v.seat] ? pairs : melds) this.ctl.act({ type: "playMeld", ids: ids(g) });
  }

  private onDrop(obj: TileSprite) {
    const v = this.v;
    const id = obj.tileId;
    const cx = obj.x + TILE_W / 2;
    const cy = obj.y + TILE_H / 2;
    obj.setDepth(10);

    const [dx, dy] = SEAT[0].discard;
    if (Math.abs(cx - dx) < 18 && Math.abs(cy - dy) < 20) {
      if (this.myTurn("discard")) return this.ctl.act({ type: "discard", id });
      this.say(this.myTurn("draw") ? "Draw a tile first" : "Wait for your turn", PAL.danger, true);
      return this.layoutRack();
    }

    // Classic: drop a tile on the pile to go out with it.
    if (this.classic && Math.abs(cx - PILE_X) < 18 && Math.abs(cy - MID_Y) < 20) {
      if (this.myTurn("discard")) return this.ctl.act({ type: "finish", id });
      this.say("Wait for your turn", PAL.danger, true);
      return this.layoutRack();
    }

    const mi = this.meldBounds.findIndex((b) => cx >= b.x - 4 && cx <= b.x + b.w + 4 && cy >= b.y - 4 && cy <= b.y + b.h + 4);
    if (mi >= 0) {
      if (!this.myTurn("discard")) this.say("Wait for your turn", PAL.danger, true);
      else if (!v.opened[v.seat]) this.say("Open first", PAL.danger, true);
      else {
        const b = this.meldBounds[mi]!;
        const m = v.tableMelds[mi]!;
        const t = this.tiles.get(id)!;
        const end = cx > b.x + b.w / 2;
        // Pick the end that fits so the server accepts the move.
        const fits = (atEnd: boolean) => meldValue(atEnd ? [...m.tiles, t] : [t, ...m.tiles], v.okey) >= 0;
        const atEnd = fits(end) ? end : !end;
        return this.ctl.act({ type: "addToMeld", id, meld: mi, atEnd });
      }
      return this.layoutRack();
    }

    if (cy > RACK_Y - 20) {
      const row = cy < (ROW_Y[0]! + ROW_Y[1]! + TILE_H) / 2 ? 0 : 1;
      const col = Phaser.Math.Clamp(Math.round((obj.x - SLOT_X0) / SLOT_DX), 0, SLOTS - 1);
      const to = row * SLOTS + col;
      const from = this.slots.indexOf(id);
      if (from >= 0 && to !== from) {
        this.slots[from] = this.slots[to] ?? null;
        this.slots[to] = id;
      }
    }
    this.layoutRack();
    this.updateOpenButton();
  }

  // ---------- rack ----------

  private syncRack() {
    this.slots = this.slots.map((id) => (id !== null && this.tiles.has(id) ? id : null));
    for (const id of this.tiles.keys()) {
      if (this.slots.includes(id)) continue;
      const i = this.slots.lastIndexOf(null);
      this.slots[i < 0 ? 0 : i] = id;
    }
  }

  private rackGroups() {
    const okey = this.v.okey;
    const groups: Tile[][] = [];
    for (let row = 0; row < ROWS; row++) {
      let cur: Tile[] = [];
      for (let c = 0; c <= SLOTS; c++) {
        const id = c < SLOTS ? this.slots[row * SLOTS + c] : null;
        const t = id !== null && id !== undefined ? this.tiles.get(id) : undefined;
        if (t) cur.push(t);
        else if (cur.length) {
          groups.push(cur);
          cur = [];
        }
      }
    }
    return {
      melds: groups.filter((g) => g.length >= 3 && meldValue(g, okey) >= 0),
      pairs: groups.filter((g) => g.length === 2 && isPair(g, okey)),
    };
  }

  private autoSort(kind: "melds" | "pairs") {
    if (!this.v) return;
    const okey = this.v.okey;
    const rack = [...this.tiles.values()];
    const groups: Tile[][] = [];
    let rest: Tile[];
    if (kind === "melds") {
      const plan = bestMelds(rack, okey);
      groups.push(...plan.melds);
      rest = plan.leftovers;
    } else {
      const pairs = bestPairs(rack, okey);
      groups.push(...pairs);
      const used = new Set(pairs.flat());
      rest = rack.filter((t) => !used.has(t));
    }
    rest.sort((a, b) => {
      const fa = faceOf(a, okey);
      const fb = faceOf(b, okey);
      return fa.color - fb.color || fa.value - fb.value;
    });
    const slots: (number | null)[] = Array(SLOTS * ROWS).fill(null);
    let row = 0;
    let col = 0;
    const place = (g: Tile[], gap: boolean) => {
      if (col + g.length > SLOTS) {
        row++;
        col = 0;
      }
      for (const t of g) {
        if (row >= ROWS) {
          slots[slots.indexOf(null)] = t.id;
          continue;
        }
        slots[row * SLOTS + col++] = t.id;
        if (col >= SLOTS) {
          row++;
          col = 0;
        }
      }
      if (gap && col > 0) col++;
    };
    for (const g of groups) place(g, true);
    for (let c = 0; c < 4; c++) {
      const g = rest.filter((t) => faceOf(t, okey).color === c && !isWild(t, okey));
      if (g.length) place(g, false);
    }
    const wilds = rest.filter((t) => isWild(t, okey));
    if (wilds.length) place(wilds, false);
    this.slots = slots;
    this.layoutRack();
    this.updateOpenButton();
  }

  private slotPos(i: number): [number, number] {
    return [SLOT_X0 + (i % SLOTS) * SLOT_DX, ROW_Y[Math.floor(i / SLOTS)]!];
  }

  private layoutRack() {
    if (this.dealing) return;
    const okey = this.v.okey;
    const live = new Set<number>();
    this.slots.forEach((id, i) => {
      if (id === null) return;
      const t = this.tiles.get(id);
      if (!t) return;
      live.add(id);
      let s = this.sprites.get(id);
      const [x, y] = this.slotPos(i);
      if (!s) {
        s = this.add.image(x, y - 12, tileKey(t.color, t.value, t.falseJoker)).setOrigin(0).setScale(tileScale()) as TileSprite;
        s.tileId = id;
        s.setInteractive({ draggable: true, useHandCursor: true });
        this.sprites.set(id, s);
        this.juice.attach(s);
        if (isWild(t, okey)) s.setData("mark", this.add.image(0, 0, "okey-mark").setOrigin(0).setDepth(11));
      }
      s.setDepth(10);
      this.tweens.add({ targets: s, x, y, duration: 120, ease: "Quad.out", onUpdate: () => this.moveMark(s!) });
      this.moveMark(s);
    });
    for (const [id, s] of this.sprites) {
      if (live.has(id)) continue;
      (s.getData("mark") as Phaser.GameObjects.Image | undefined)?.destroy();
      s.destroy();
      this.sprites.delete(id);
    }
  }

  private moveMark(s: TileSprite) {
    (s.getData("mark") as Phaser.GameObjects.Image | undefined)?.setPosition(s.x + TILE_W - 5, s.y + 1);
  }

  private updateOpenButton() {
    const v = this.v;
    if (!v) return;
    const can = this.myTurn("discard");
    if (this.classic) {
      const ready = can && !!finishingDiscard([...this.tiles.values()], v.okey);
      this.openBtn.setLabel(ready ? "Finish!" : "Finish", ready);
      return;
    }
    const { melds, pairs } = this.rackGroups();
    if (!v.opened[v.seat]) {
      const total = melds.reduce((s, m) => s + meldValue(m, v.okey), 0);
      const canPairs = pairs.length >= OPEN_PAIRS;
      const label = canPairs && total < OPEN_THRESHOLD ? `Open ${pairs.length} pairs` : `Open ${total}`;
      this.openBtn.setLabel(label, can && (total >= OPEN_THRESHOLD || canPairs));
    } else {
      const n = v.openedWithPairs[v.seat] ? pairs.length : melds.length;
      this.openBtn.setLabel(`Lay ${n}`, can && n > 0);
    }
  }

  // ---------- table ----------

  private render() {
    for (const o of this.dynamic) o.destroy();
    this.dynamic = [];
    const v = this.v;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.dynamic.push(o), o);

    add(makeLabel(this, 70, 18 + TOP, `Round ${v.roundNo}`, PAL.ivory).setOrigin(0, 0.5));
    add(makeLabel(this, 282, 18 + TOP, `${this.classic ? "Points" : "Score"} ${v.totals[v.seat]}`, PAL.gold).setOrigin(1, 0.5));

    for (let p = 0; p < PLAYERS; p++) {
      const d = this.rel(p);
      if (d === 0) continue;
      const [bx, by] = SEAT[d]!.badge;
      const turn = v.current === p && v.phase !== "roundOver";
      const badge = add(this.add.image(bx, by, panelTexture(this, BADGE_W, BADGE_H, turn ? "#b0702a" : "#4a3a5a")));
      if (this.ctl.online) {
        badge.setInteractive({ useHandCursor: true });
        badge.on("pointerup", () => this.openGiftPicker(p));
      }
      add(makeLabel(this, bx, by - 12, short(v.names[p]!), turn ? PAL.gold : PAL.white));
      const sub = !v.connected[p] ? "Away" : `${v.rackCounts[p]} tiles`;
      add(makeLabel(this, bx, by, sub, v.connected[p] ? PAL.hint : PAL.danger));
      if (this.classic) add(makeLabel(this, bx, by + 12, `Pts ${v.totals[p]}`, v.shownIndicator[p] ? PAL.gold : PAL.hint));
      else add(makeLabel(this, bx, by + 12, v.opened[p] ? "Open" : `Pts ${v.totals[p]}`, v.opened[p] ? PAL.gold : PAL.hint));
    }

    for (let p = 0; p < PLAYERS; p++) {
      const [x, y] = SEAT[this.rel(p)]!.discard;
      const pile = v.discards[p]!;
      const top = pile.at(-1);
      add(this.add.rectangle(x, y, TILE_W + 4, TILE_H + 4, 0x000000, 0.18));
      if (top) {
        const img = add(this.add.image(x, y, tileKey(top.color, top.value, top.falseJoker)).setScale(tileScale()));
        if (p === this.leftOf(v.seat)) {
          img.setInteractive({
            hitArea: new Phaser.Geom.Rectangle(-8, -8, TILE_W + 16, TILE_H + 16),
            hitAreaCallback: Phaser.Geom.Rectangle.Contains,
            useHandCursor: true,
          });
          img.on("pointerup", () => this.onTakeDiscard());
        }
      }
      if (pile.length > 1) add(makeLabel(this, x, y + 19, `${pile.length}`, PAL.hint, 1));
    }
    add(makeLabel(this, SEAT[0].discard[0], SEAT[0].discard[1] - 20, "Drop", PAL.hint, 1));
    add(makeLabel(this, SEAT[3].discard[0], SEAT[3].discard[1] - 20, "Take", PAL.hint, 1));

    add(makeLabel(this, PILE_X, MID_Y + 19, `${v.pileCount}`, PAL.white, 1));
    this.indicatorImg.setTexture(tileKey(v.indicator.color, v.indicator.value, false));
    if (v.canShowIndicator) {
      const glow = add(this.add.rectangle(INDICATOR_X, MID_Y, TILE_W + 6, TILE_H + 6).setStrokeStyle(2, 0xf4c542));
      this.tweens.add({ targets: glow, alpha: 0.2, duration: 450, yoyo: true, repeat: -1 });
      glow.once("destroy", () => this.tweens.killTweensOf(glow));
      add(makeLabel(this, INDICATOR_X, MID_Y + 19, "Tap: show", PAL.gold, 1));
    } else add(makeLabel(this, INDICATOR_X, MID_Y + 19, "Okey +1", PAL.gold, 1));
    if (this.classic) add(makeLabel(this, PILE_X, MID_Y - 19, "Finish", PAL.hint, 1));

    this.meldBounds = [];
    let x = TABLE.x;
    let y = TABLE.y;
    const ownerColor = [0xf6ecd2, 0xd93a32, 0x2f6fd6, 0xe09a12];
    v.tableMelds.forEach((m) => {
      const w = m.tiles.length * MINI_W;
      if (x + w > TABLE.x + TABLE.w) {
        x = TABLE.x;
        y += MINI_H + 4;
      }
      m.tiles.forEach((t, i) => add(this.add.image(x + i * MINI_W, y, tileKey(t.color, t.value, t.falseJoker, true)).setOrigin(0).setScale(tileScale())));
      add(this.add.rectangle(x + w / 2, y + MINI_H + 1, w - 2, 1, ownerColor[this.rel(m.owner)]!, 0.8));
      this.meldBounds.push({ x, y, w, h: MINI_H });
      x += w + 6;
    });

    if (this.time.now >= this.errorUntil) {
      let msg: string;
      if (this.dealing) msg = "Dealing…";
      else if (v.phase === "roundOver") msg = "Round over";
      else if (v.current !== v.seat) msg = `${short(v.names[v.current]!)} is playing`;
      else if (v.phase === "draw") msg = "Draw: tap the pile or take";
      else if (v.mustPlayId !== null) msg = "Play the taken tile or tap it";
      else if (this.classic && v.canShowIndicator) msg = "Tap the indicator to show it";
      else msg = "Drag a tile to drop it";
      this.say(msg, v.current === v.seat ? PAL.gold : PAL.ivory);
    }
    this.layoutRack();
    this.updateOpenButton();
  }

  private say(msg: string, color: string = PAL.ivory, sticky = false) {
    if (sticky) this.errorUntil = this.time.now + 1800;
    if (sticky && color === PAL.danger) {
      sfx.nope();
      squash(this, this.status, 0.25);
    }
    const scale = labelWidth(msg, 2) > GAME_W - 8 ? 1 : 2;
    this.status.setTexture(labelTexture(this, msg, color, scale));
  }

  private tickTimer() {
    const d = this.v?.turnDeadline;
    if (!d || this.v.phase === "roundOver") return this.timerLabel.setVisible(false);
    const secs = Math.max(0, Math.ceil((d - Date.now()) / 1000));
    const mine = this.v.current === this.v.seat;
    this.timerLabel.setTexture(labelTexture(this, `${secs}s`, mine && secs <= 10 ? PAL.danger : PAL.ivory)).setVisible(true);
  }

  // ---------- game feel ----------

  /** Images drawn by render() whose centre is near a point. */
  private drawnAt(x: number, y: number, r = 3) {
    return this.dynamic.filter(
      (o): o is Phaser.GameObjects.Image =>
        o instanceof Phaser.GameObjects.Image &&
        Math.abs(o.x + o.displayWidth * (0.5 - o.originX) - x) <= r + o.displayWidth / 2 &&
        Math.abs(o.y + o.displayHeight * (0.5 - o.originY) - y) <= r + o.displayHeight / 2,
    );
  }

  /** Pops, sounds and shakes for whatever just changed on the table. */
  private celebrate(prev: TableView) {
    const v = this.v;
    const sparks = [0xf2c14e, 0xfffaf0, 0xe0803a];

    // Discards slap onto the table.
    for (let p = 0; p < PLAYERS; p++) {
      if (v.discards[p]!.length <= prev.discards[p]!.length) continue;
      const [x, y] = SEAT[this.rel(p)]!.discard;
      const top = this.drawnAt(x, y).find((o) => o.texture.key.startsWith("tile"));
      if (top) popIn(this, top, 0, 0.6);
      this.time.delayedCall(90, () => {
        sfx.slap(p === v.seat);
        burst(this, x, y + 8, [0xfffaf0, 0xdcc8a0], 6, 40);
        if (p === v.seat) shake(this, 0.6);
      });
    }

    // New melds and tiles added to melds count up tile by tile, then the score lands.
    let step = 0;
    v.tableMelds.forEach((m, i) => {
      const before = prev.tableMelds[i]?.tiles.length ?? 0;
      if (m.tiles.length <= before) return;
      const b = this.meldBounds[i];
      if (!b) return;
      const minis = this.dynamic.filter(
        (o): o is Phaser.GameObjects.Image =>
          o instanceof Phaser.GameObjects.Image && o.y === b.y && o.x >= b.x && o.x < b.x + b.w && o.originX === 0,
      );
      const atEnd = before > 0 && prev.tableMelds[i]!.tiles[0]!.id === m.tiles[0]!.id;
      const added = m.tiles.length - before;
      const fresh = before === 0 ? minis : minis.filter((_, k) => (atEnd ? k >= before : k < added));
      const start = step;
      fresh.forEach((img, k) => {
        const delay = (start + k) * 70;
        popIn(this, img, delay, 0.8);
        this.time.delayedCall(delay, () => sfx.count(start + k));
      });
      step += fresh.length;
      const val = meldValue(m.tiles, v.okey);
      const label = val > 0 ? `+${val}` : "Pair";
      const at = step * 70 + 60;
      this.time.delayedCall(at, () => {
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        popText(this, cx, cy - 18, label, PAL.gold, 3, 520);
        burst(this, cx, cy, sparks, 10, 70);
        ring(this, cx, cy, 0xf2c14e, 14);
        sfx.score(val >= 30);
        shake(this, val >= 30 ? 1.3 : 0.8);
      });
    });

    // Opening is a big moment.
    for (let p = 0; p < PLAYERS; p++) {
      if (!v.opened[p] || prev.opened[p]) continue;
      const [x, y] = this.seatPoint(p);
      const mine = p === v.seat;
      this.time.delayedCall(step * 70 + 380, () => {
        const cy = TABLE.y + TABLE.h / 2 + 20;
        popText(this, mine ? GAME_W / 2 : x, mine ? cy : y - 30, mine ? "Opened!" : "Open!", PAL.gold, mine ? 4 : 2, 800);
        if (mine) {
          burst(this, GAME_W / 2, cy, sparks, 18, 120);
          ring(this, GAME_W / 2, cy, 0xf2c14e, 40);
          shake(this, 2);
        }
      });
    }

    // Classic: showing the indicator.
    for (let p = 0; p < PLAYERS; p++) {
      if (!v.shownIndicator[p] || prev.shownIndicator[p]) continue;
      squash(this, this.indicatorImg, 0.35);
      popText(this, INDICATOR_X, MID_Y - 26, "Shown!", PAL.gold, 2, 500);
      sfx.score(false);
    }

    // A drawn tile drops into the rack with a bounce.
    for (const id of this.tiles.keys()) {
      if (prev.myRack.some((t) => t.id === id)) continue;
      const s = this.sprites.get(id);
      if (s) this.juice.bump(s, 1.2);
      sfx.draw();
    }

    // Your turn: a soft chime and a nudge on the status line.
    if (v.current === v.seat && prev.current !== v.seat && v.phase !== "roundOver") {
      sfx.turn();
      squash(this, this.status, -0.3);
    }

    // Round over: the title slams in.
    if (v.phase === "roundOver" && prev.phase !== "roundOver") {
      const win = v.winner === v.seat;
      const [panel, title] = [this.overlay[1], this.overlay[2]] as Phaser.GameObjects.Image[];
      if (panel) popIn(this, panel, 0, 0.3);
      if (title) popIn(this, title, 120, 1.4);
      this.overlay.slice(3).forEach((o, k) => o instanceof Phaser.GameObjects.Image && popIn(this, o, 200 + k * 18, 0.4));
      this.time.delayedCall(140, () => {
        if (win) {
          sfx.win();
          shake(this, 3);
          for (let k = 0; k < 4; k++)
            this.time.delayedCall(k * 140, () => burst(this, 40 + Math.random() * 208, 120 + Math.random() * 60, sparks, 16, 130));
        } else {
          sfx.lose();
          shake(this, 0.8);
        }
      });
    }
  }

  // ---------- dealing ----------

  /**
   * A quick deal from the middle of the table: stacks of three go round the
   * table from the dealer's right, then your tiles and the indicator flip up.
   * Runs a bit under DEAL_MS, which bots and the server wait out.
   */
  private playDeal() {
    const v = this.v;
    this.dealing = true;
    this.say("Dealing…", PAL.gold);
    const FLY = 190;
    const FLIP = 220;
    // My tiles in rack order, each already sitting in its final slot.
    const mine = this.slots
      .map((id, i) => ({ s: id === null ? undefined : this.sprites.get(id), pos: this.slotPos(i) }))
      .filter((x): x is { s: TileSprite; pos: [number, number] } => !!x.s);
    const marks = mine.map((m) => m.s.getData("mark") as Phaser.GameObjects.Image | undefined);
    for (const { s } of mine) {
      this.tweens.killTweensOf(s);
      s.disableInteractive();
      s.setData("face", s.texture.key).setTexture("tile-back").setVisible(false).setPosition(PILE_X - TILE_W / 2, MID_Y - TILE_H / 2);
    }
    for (const m of marks) m?.setVisible(false);
    const indicatorFace = this.indicatorImg.texture.key;
    this.indicatorImg.setTexture("tile-back");

    // Stacks of up to three, round the table, until every rack is full.
    const left = [...v.rackCounts];
    const order = Array.from({ length: PLAYERS }, (_, k) => (v.dealer + 1 + k) % PLAYERS);
    const stacks: { p: number; n: number }[] = [];
    while (left.some((n) => n > 0))
      for (const p of order) {
        const n = Math.min(3, left[p]!);
        if (n > 0) stacks.push({ p, n });
        left[p]! -= n;
      }
    const WAVE = 300;
    const step = (DEAL_MS - FLY - FLIP - WAVE - 120) / stacks.length;
    let next = 0;
    stacks.forEach(({ p, n }, k) => {
      const at = k * step;
      for (let j = 0; j < n; j++) {
        const delay = at + j * 22;
        if (p === v.seat) {
          const m = mine[next++];
          if (!m) continue;
          const [x, y] = m.pos;
          this.tweens.add({
            targets: m.s, x, y, delay, duration: FLY, ease: "Cubic.out",
            onStart: () => m.s.setVisible(true).setDepth(20 + next),
          });
        } else {
          const [bx, by] = SEAT[this.rel(p)]!.badge;
          const t = this.add.image(PILE_X, MID_Y, "tile-back").setScale(tileScale()).setDepth(30).setVisible(false);
          this.tweens.add({
            targets: t, x: bx + (j - 1) * 4, y: by, scale: 0.55 * tileScale(), angle: (j - 1) * 12, delay, duration: FLY, ease: "Cubic.out",
            onStart: () => t.setVisible(true),
            onComplete: () => t.destroy(),
          });
          // Fade out on arrival so the stack doesn't cover the name badge.
          this.tweens.add({ targets: t, alpha: 0, delay: delay + FLY * 0.6, duration: FLY * 0.4 });
        }
      }
    });

    // Flip everything face up once the last stack lands.
    const flipAt = stacks.length * step + FLY + 40;
    const flip = (img: Phaser.GameObjects.Image, x0: number, face: string, delay: number, done?: () => void) => {
      const half = img.originX === 0 ? TILE_W / 2 : 0;
      this.tweens.add({
        targets: img, scaleX: 0, x: x0 + half, delay, duration: FLIP / 2, ease: "Sine.in",
        onComplete: () => {
          img.setTexture(face);
          this.tweens.add({ targets: img, scaleX: tileScale(), x: x0, duration: FLIP / 2, ease: "Sine.out", onComplete: done });
        },
      });
    };
    flip(this.indicatorImg, INDICATOR_X, indicatorFace, flipAt);
    mine.forEach(({ s, pos }, i) =>
      flip(s, pos[0], s.getData("face") as string, flipAt + (i * WAVE) / mine.length, () => marks[i]?.setVisible(true) && this.moveMark(s)),
    );
    this.time.delayedCall(flipAt + WAVE + FLIP + 20, () => this.endDeal());
  }

  private endDeal() {
    if (!this.dealing) return;
    this.dealing = false;
    for (const s of this.sprites.values()) s.setScale(tileScale()).setInteractive().setDepth(10);
    const v = this.pending ?? this.v;
    this.pending = null;
    this.update_(v);
  }

  // ---------- gifts ----------

  private picker: Phaser.GameObjects.GameObject[] = [];

  private closeGiftPicker() {
    for (const o of this.picker) o.destroy();
    this.picker = [];
  }

  private openGiftPicker(to: number) {
    this.closeGiftPicker();
    const g = this.picker;
    const D = 150;
    const cx = GAME_W / 2;
    const cy = 210;
    g.push(this.add.rectangle(cx, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.35).setDepth(D).setInteractive().on("pointerup", () => this.closeGiftPicker()));
    g.push(this.add.image(cx, cy, panelTexture(this, 264, 132)).setDepth(D + 1).setInteractive());
    g.push(makeLabel(this, cx, cy - 50, `Gift to ${short(this.v.names[to]!)}`, PAL.gold).setDepth(D + 2));
    GIFTS.forEach((gift, i) => {
      const x = cx - 96 + i * 64;
      const afford = account.profile.coins >= gift.price;
      const icon = this.add.image(x, cy - 16, `gift:${gift.id}`).setScale(3).setDepth(D + 2).setAlpha(afford ? 1 : 0.4);
      g.push(icon);
      g.push(makeLabel(this, x, cy + 12, gift.name, PAL.white).setDepth(D + 2));
      g.push(this.add.image(x - 12, cy + 28, "coin").setScale(2).setDepth(D + 2));
      g.push(makeLabel(this, x + 6, cy + 28, `${gift.price}`, afford ? PAL.gold : PAL.btnOffText).setDepth(D + 2));
      icon.setInteractive({
        hitArea: new Phaser.Geom.Rectangle(-4, -4, 20, 28),
        hitAreaCallback: Phaser.Geom.Rectangle.Contains,
        useHandCursor: true,
      }).on("pointerup", () => {
        if (!afford) return this.say("Not enough coins", PAL.danger, true);
        (this.ctl as OnlineController).gift(to, gift.id);
        this.closeGiftPicker();
      });
    });
    g.push(makeLabel(this, cx, cy + 52, `You have ${account.profile.coins}`, PAL.hint).setDepth(D + 2));
  }

  /** Where a seat sits on screen, for gift flights. */
  private seatPoint(p: number): [number, number] {
    const d = this.rel(p);
    if (d === 0) return [GAME_W / 2, 372 + DY];
    const [x, y] = SEAT[d]!.badge;
    return [x, y];
  }

  private playGift(from: number, to: number, giftId: string) {
    const [x1, y1] = this.seatPoint(from);
    const [x2, y2] = this.seatPoint(to);
    const s = this.add.image(x1, y1, `gift:${giftId}`).setScale(2).setDepth(180);
    const name = GIFTS.find((g) => g.id === giftId)?.name ?? "";
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 900,
      ease: "Sine.inOut",
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 0;
        s.setPosition(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k - Math.sin(k * Math.PI) * 60);
      },
      onComplete: () => {
        this.tweens.add({ targets: s, scale: 4, alpha: 0, duration: 500, delay: 900, onComplete: () => s.destroy() });
        const lbl = makeLabel(this, Phaser.Math.Clamp(x2, 70, GAME_W - 70), y2 - 30, `${short(this.v.names[from]!)}: ${name}`, PAL.gold).setDepth(181);
        this.tweens.add({ targets: lbl, y: y2 - 34, alpha: 0, duration: 1800, delay: 600, onComplete: () => lbl.destroy() });
      },
    });
  }

  // ---------- round over ----------

  private showRoundOver() {
    const v = this.v;
    const scores = v.roundScores!;
    const g = this.overlay;
    const D = 200;
    g.push(this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x1b1424, 0.55).setDepth(D).setInteractive());
    const tall = this.classic && !!v.finish;
    g.push(this.add.image(GAME_W / 2, tall ? 253 : 236, panelTexture(this, 272, tall ? 254 : 220)).setDepth(D + 1));
    const title = v.winner < 0 ? "Pile empty" : v.winner === v.seat ? "You win!" : `${short(v.names[v.winner]!)} wins`;
    g.push(makeLabel(this, GAME_W / 2, 150, title, PAL.gold, 3).setDepth(D + 2));
    // Classic: show how the winner went out, with their hand.
    const f = this.classic ? v.finish : null;
    const dy = f ? 34 : 0;
    if (f) {
      const how = f.pairs && f.okey ? "Pairs + okey ×4" : f.pairs ? "Seven pairs ×2" : f.okey ? "Okey finish ×2" : "Hand complete";
      g.push(makeLabel(this, GAME_W / 2, 172, how, PAL.ivory).setDepth(D + 2));
      const gap = 4;
      const w = f.groups.reduce((s, gr) => s + gr.length * MINI_W, 0) + gap * (f.groups.length - 1);
      const k = Math.min(1, 256 / w);
      let x = GAME_W / 2 - (w * k) / 2;
      for (const gr of f.groups) {
        for (const t of gr) {
          g.push(this.add.image(x, 182, tileKey(t.color, t.value, t.falseJoker, true)).setOrigin(0).setScale(k * tileScale()).setDepth(D + 2));
          x += MINI_W * k;
        }
        x += gap * k;
      }
    }
    const cols = [28, 168, 250];
    g.push(makeLabel(this, cols[0]!, 180 + dy, "Player", PAL.hint).setOrigin(0, 0.5).setDepth(D + 2));
    g.push(makeLabel(this, cols[1]!, 180 + dy, "Round", PAL.hint).setDepth(D + 2));
    g.push(makeLabel(this, cols[2]!, 180 + dy, "Total", PAL.hint).setDepth(D + 2));
    for (let p = 0; p < PLAYERS; p++) {
      const y = 202 + dy + p * 20;
      const col = p === v.seat ? PAL.gold : PAL.white;
      g.push(makeLabel(this, cols[0]!, y, short(v.names[p]!), col).setOrigin(0, 0.5).setDepth(D + 2));
      g.push(makeLabel(this, cols[1]!, y, `${scores[p]}`, col).setDepth(D + 2));
      g.push(makeLabel(this, cols[2]!, y, `${v.totals[p]}`, col).setDepth(D + 2));
    }
    let note = this.ctl.online ? "Next round soon" : "Lowest total leads";
    let next = "Next round";
    if (this.classic) {
      const best = Math.max(...v.totals);
      const leader = v.totals.indexOf(best);
      note = v.gameOver ? `Game over: ${leader === v.seat ? "you win" : `${short(v.names[leader]!)} wins`}` : "Game ends at 0 points";
      if (v.gameOver) next = "New game";
    }
    g.push(makeLabel(this, GAME_W / 2, 290 + dy, note, v.gameOver ? PAL.gold : PAL.hint).setDepth(D + 2));
    g.push(makeButton(this, GAME_W / 2, 320 + dy, 160, next, () => this.ctl.nextRound()).setDepth(D + 2));
  }
}

/** Nothing has happened yet this round, so the deal is worth showing. */
function freshDeal(v: TableView): boolean {
  return (
    v.phase !== "roundOver" &&
    v.current === v.dealer &&
    v.tableMelds.length === 0 &&
    v.discards.every((d) => d.length === 0) &&
    v.rackCounts[v.dealer] === v.rackCounts[(v.dealer + 1) % PLAYERS]! + 1
  );
}
