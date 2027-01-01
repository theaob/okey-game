import Phaser from "phaser";
import { bestMelds, bestPairs } from "../core/analyze";
import { finishingDiscard, sevenPairs, winningHand } from "../core/classic";
import { placeInRack } from "../core/rack";
import type { GameMode } from "../core/match";
import { isPair, meldValue } from "../core/meld";
import { OPEN_PAIRS, OPEN_THRESHOLD, PLAYERS } from "../core/okey101";
import { Tile, faceOf, isWild } from "../core/tile";
import { handSize, TableView } from "../core/view";
import { FACE, faceKey } from "./faces";
import { DEAL_MS } from "../net/protocol";
import { GIFTS } from "../core/economy";
import { account } from "./account";
import { Controller, LocalController, OnlineController } from "./controller";
import { PAL } from "./palette";
import { EXTRA_H, GAME_H, HOOKAH_H, HOOKAH_W, SAFE_TOP, SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, LANDSCAPE, GAME_W, MINI_H, MINI_W, TILE_H, TILE_W, TEXT_RES, labelTexture, oppRackKey, stackKey, labelWidth, panelTexture, RACK_H, RACK_W, RACK_ROWS, rackKey, tableKey, tileKey, tileScale, useTileSkin } from "./textures";
import { makeButton, makeLabel, fitCamera } from "./ui";
import { boardKey, recess } from "./shelf";
import { TileJuice, burst, popIn, popText, ring, shake, smoke, squash } from "./juice";
import { sfx } from "./sfx";
import { onBack } from "./back";
import { t as tr, tMsg } from "./i18n";
import { allowLandscape } from "./screen";
import { HIDDEN_LABEL, isHidden, setHidden } from "./hiddenNames";
import { type Resume, pauseGame } from "./session";


/** 12 to a row leaves room for big tiles, and still fits a full hand with gaps between sets. */
const SLOTS = 12;
const ROWS = 2;
let RACK_X = 2;
// Bottom-anchored positions are shifted by EXTRA_H on taller phones (set in init).
let RACK_Y = 370;
let SLOT_X0 = RACK_X + 5;
const SLOT_DX = 23;
let ROW_Y = RACK_ROWS.map((y) => RACK_Y + y);
type Rect = { x: number; y: number; w: number; h: number };
/** Where laid-down sets go, filled in order: one area in portrait, three in landscape. */
let TABLES: Rect[] = [{ x: 42, y: 132, w: 204, h: 108 }];
/** Horizontal centre of the table. */
let CX = 144;
/** Fixed UI spots, set per orientation in init. */
let UI = {
  menu: [32, 18], round: [70, 18], score: [282, 18],
  sort: [40, 466, 74], pairs: [118, 466, 74], open: [220, 466, 130],
  status: [144, 498], timer: [144, 346], me: [144, 372],
  mat: [66, 234, 156, 132],
  goPairs: [144, 210, 80],
  /** Where a hookah someone gives you stands. */
  hookah: [262, 342],
};

/**
 * Screen positions by seat relative to you (0 = you, then counter-clockwise).
 * Pile and indicator sit in the middle of the table; each player's discard is at
 * the corner on their right (yours bottom right, the one you take from bottom left).
 * Badges are BADGE_W x BADGE_H, given by their centers.
 */
const seats = (top: number) =>
  LANDSCAPE ? landSeats() : [
    { badge: [CX, RACK_Y - 10], discard: [CX + 60, MID_Y + SPREAD], rack: null },
    { badge: [254, MID_Y + 36], discard: [CX + 60, MID_Y - SPREAD], rack: { x: 275, y: MID_Y - 40, side: "right" } },
    { badge: [CX, 60 + top], discard: [CX - 60, MID_Y - SPREAD], rack: { x: CX, y: 97 + top, side: "top" } },
    { badge: [34, MID_Y + 36], discard: [CX - 60, MID_Y + SPREAD], rack: { x: 13, y: MID_Y - 40, side: "left" } },
  ] as const;

/**
 * Landscape: your rack along the bottom with buttons either side, the compact centre
 * just above it, the top player across the top, and side players at the edges.
 * Sets go in a band across the top and either side of the centre.
 */
const landSeats = () => {
  const W = GAME_W - SAFE_RIGHT;
  const L = SAFE_LEFT;
  return [
    { badge: [CX, RACK_Y + 33], discard: [CX + 60, MID_Y + 40], rack: null },
    { badge: [W - 44, MID_Y + 24], discard: [CX + 60, MID_Y - 40], rack: { x: W - 14, y: MID_Y - 46, side: "right" } },
    { badge: [CX - 50, 25 + TOP], discard: [CX - 60, MID_Y - 40], rack: { x: CX + 46, y: 20 + TOP, side: "top" } },
    { badge: [L + 44, MID_Y + 24], discard: [CX - 60, MID_Y + 40], rack: { x: L + 14, y: MID_Y - 46, side: "left" } },
  ] as const;
};
const BADGE_W = 66;
const BADGE_H = 44;
/** Portraits have more room in portrait. */
const faceScale = () => (LANDSCAPE ? 1 : 1.5);
let PILE_X = 118;
let INDICATOR_X = 154;
/** How far right of the indicator the okey itself is shown. */
const OKEY_DX = 30;
let MID_Y = 234;
/** How far above and below the middle the discards sit; grows with taller phones. */
let SPREAD = 56;
/** Pile, indicator and discards are drawn larger than rack tiles. */
let BIG = 1.5;
const bigScale = () => BIG * tileScale();
/** Half the height of those larger tiles. */
const bigHalf = () => (TILE_H * BIG) / 2;
let SEAT: ReturnType<typeof seats> = seats(0);

/** All 106 tiles but the indicator start in 21 stacks of 5, laid out round the table. */
const STACK_TILES = 105;
const STACKS = 21;
/** Stacks per seat, from the dealer round the table. */
const STACKS_PER_SEAT = [6, 5, 5, 5];

/** Where stack k of a seat's stacks sits, by seat relative to you: in front of their rack. */
function stackPos(d: number, k: number, count: number): [number, number] {
  const off = k - (count - 1) / 2;
  if (LANDSCAPE) {
    if (d === 0) return [RACK_X + 334 + off * 12, RACK_Y + 60];
    if (d === 2) return [CX + 46 - off * 12, 44 + TOP];
    if (d === 3) return [SAFE_LEFT + 36, MID_Y - 51 - off * 18];
    return [GAME_W - SAFE_RIGHT - 36, MID_Y - 51 + off * 18];
  }
  if (d === 0) return [CX + off * 12, RACK_Y - 14];
  if (d === 2) return [144 - off * 12, 121 + TOP];
  if (d === 3) return [34, MID_Y - 40 - off * 18];
  return [254, MID_Y - 40 + off * 18];
}
let DY = 0;
/** Top-anchored positions sit below the notch. */
let TOP = 0;
/** Names are cut so they fit badges at the readable text size. Hidden names never show. */
const short = (n: string) => (isHidden(n) ? tr(HIDDEN_LABEL) : n.slice(0, 8));

type TileSprite = Phaser.GameObjects.Image & { tileId: number };

/**
 * The touch zone for taking the previous player's discard: far bigger than the tile,
 * stopping short of the draw pile, the side badge and the rack.
 */
function takeZoneRect(): Rect {
  const [x, y] = SEAT[3].discard;
  if (LANDSCAPE) return { x: x - 36, y: MID_Y + 12, w: 56, h: RACK_Y - 14 - (MID_Y + 12) };
  return { x: x - 20, y: y - 26, w: 62, h: RACK_Y - 3 - (y - 26) };
}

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
  /** Classic: tr("Go pairs"), then tr("Discards") once you've declared. */
  private pairsBtn: ReturnType<typeof makeButton> | null = null;
  /** The discard history panel (or the declare-pairs confirmation) while open. */
  private sheet: Phaser.GameObjects.GameObject[] = [];
  private sheetKind: "discards" | "confirm" | null = null;
  private status!: Phaser.GameObjects.Image;
  private timerLabel!: Phaser.GameObjects.Image;
  private meldBounds: { x: number; y: number; w: number; h: number }[] = [];
  private lastRound = 0;
  private errorUntil = -1;
  /** The rack tile under your finger: updates leave it there. */
  private heldId: number | null = null;
  /** Gold ledges under finished sets on your rack, by the tiles in them. */
  private setMarks = new Map<string, Phaser.GameObjects.Rectangle>();
  /** Portraits by seat, redrawn on every render. */
  private faces = new Map<number, Phaser.GameObjects.Image>();
  /** Turn countdown: when it ends and how long it was, for the bar that drains. */
  private clock = { end: 0, total: 1, beep: 0 };
  private timerBar!: Phaser.GameObjects.Rectangle;
  private timerBack!: Phaser.GameObjects.Rectangle;
  /** The round-over button and the coins plate under the board. */
  private nextBtn: ReturnType<typeof makeButton> | null = null;
  private askedNext = false;
  private rewardShown = false;
  private indicatorImg!: Phaser.GameObjects.Image;
  /** The okey tile shown beside the indicator. */
  private okeyHint: Phaser.GameObjects.Image[] = [];
  private juice!: TileJuice;
  /** True while the opening deal plays; input waits and updates queue up. */
  private dealing = false;
  private pending: TableView | null = null;
  /** Opponents' face-down racks by seat, redrawn on every render. */
  private oppRacks = new Map<number, Phaser.GameObjects.Image>();
  /** Opponent tile counts from the last render, to bump a rack when it changes. */
  private lastCounts: number[] = [];
  /** Stack images by index (0 = dealt first), redrawn on every render. */
  private stackImgs: Phaser.GameObjects.Image[] = [];
  /** Tiles taken from the stacks so far while dealing. */
  private dealTaken = 0;
  /** Rebuilt after a rotation: carry on the same game, no new deal. */
  private resumed = false;
  /** Last solo round reported for XP, so a rebuild doesn't count it twice. */
  private reported = 0;
  /** Big touch zone over the discard you can take from. */
  private takeZone!: Phaser.GameObjects.Zone;
  /** The taken tile following your finger while you drag it off the discard. */
  private takeGhost: Phaser.GameObjects.Image | null = null;
  private takeStart: { x: number; y: number } | null = null;
  /** Where the tile being taken comes from: the last discard, or the draw pile (face down). */
  private takeFrom: "discard" | "pile" = "discard";
  /** Outline on the rack slot a dragged tile would land in. */
  private slotHint!: Phaser.GameObjects.Rectangle;
  /** Rack slot a dragged-in tile should land in. */
  private wantSlot: number | null = null;
  /** A tile drawn from the pile arrives face down and flips up once it's in the rack. */
  private revealNext = false;
  /** Gold outline on the opponent rack a dragged tile would flip to go out. */
  private rackHint!: Phaser.GameObjects.Rectangle;
  /** True while a winner's flip plays: the rack still shows its back, the scores wait. */
  private flipping = false;
  /** Gold outline on your discard spot while you hold a rack tile in the discard phase. */
  private dropGlow!: Phaser.GameObjects.Rectangle;
  /** Recent finger positions while dragging a rack tile, to tell a fling from a drop. */
  private dragTrail: { x: number; y: number; t: number }[] = [];
  /** A tile you just threw: flies from here onto your discard once the table updates. */
  private thrown: { x: number; y: number; key: string; at: number } | null = null;

  private get classic() {
    return this.v?.mode === "classic";
  }

  constructor() {
    super("game");
  }

  init(data: { controller?: Controller; mode?: GameMode; resume?: Resume }) {
    // The world may be landscape here; menus put it back to portrait.
    allowLandscape(this.game, true);
    TOP = SAFE_TOP;
    DY = SAFE_TOP + EXTRA_H;
    if (LANDSCAPE) {
      const L = SAFE_LEFT;
      const R = GAME_W - SAFE_RIGHT;
      CX = Math.round((L + R) / 2);
      RACK_X = CX - 142;
      RACK_Y = GAME_H - 4 - RACK_H - SAFE_BOTTOM;
      BIG = 1.2;
      MID_Y = RACK_Y - 74;
      const top = 64 + TOP;
      TABLES = [
        { x: L + 90, y: top, w: R - 90 - (L + 90), h: MID_Y - 60 - top },
        { x: L + 90, y: MID_Y - 56, w: CX - 112 - (L + 90), h: 112 },
        { x: CX + 112, y: MID_Y - 56, w: R - 90 - (CX + 112), h: 112 },
      ];
      UI = {
        menu: [L + 34, 18 + TOP], round: [L + 70, 18 + TOP], score: [R - 6, 18 + TOP],
        sort: [RACK_X - 50, RACK_Y + 20, 88], pairs: [RACK_X - 50, RACK_Y + 57, 88], open: [RACK_X + 334, RACK_Y + 20, 88],
        status: [CX, RACK_Y - 9], timer: [CX, MID_Y + 44], me: [CX, RACK_Y + 20],
        mat: [CX - 82, MID_Y - 56, 164, 112],
        goPairs: [CX, MID_Y - 76, 112],
        hookah: [CX + 134, RACK_Y - 28],
      };
    } else {
      CX = 144;
      RACK_X = 2;
      RACK_Y = 370 + DY;
      BIG = 1.5;
      SPREAD = Math.min(84, 56 + Math.round(EXTRA_H / 4));
      // Halfway between the top player's stacks and yours.
      MID_Y = Math.round((131 + TOP + RACK_Y - 24) / 2) - 4;
      TABLES = [{ x: 42, y: 132 + TOP, w: 204, h: 108 + EXTRA_H }];
      UI = {
        menu: [32, 18 + TOP], round: [70, 18 + TOP], score: [282, 18 + TOP],
        sort: [40, 468 + DY, 74], pairs: [119, 468 + DY, 74], open: [222, 468 + DY, 126],
        status: [144, 498 + DY], timer: [CX, MID_Y + SPREAD], me: [CX, RACK_Y - 10],
        mat: [CX - 78, MID_Y - SPREAD - 27, 156, SPREAD * 2 + 63],
        goPairs: [CX, MID_Y - SPREAD, 80],
        hookah: [262, RACK_Y - 28],
      };
    }
    SLOT_X0 = RACK_X + 5;
    ROW_Y = RACK_ROWS.map((y) => RACK_Y + y);
    PILE_X = CX - 26;
    INDICATOR_X = CX + 10;
    SEAT = seats(TOP);
    this.ctl = data.controller ?? new LocalController(data.mode);
    this.resumed = !!data.resume;
    this.slots = data.resume?.slots ?? Array(SLOTS * ROWS).fill(null);
    this.sprites.clear();
    this.tiles.clear();
    this.dynamic = [];
    this.overlay = [];
    this.lastRound = data.resume?.lastRound ?? 0;
    this.reported = data.resume?.reported ?? 0;
    this.errorUntil = -1;
    this.heldId = null;
    this.setMarks.clear();
    this.marked = 0;
    this.faces.clear();
    this.clock = { end: 0, total: 1, beep: 0 };
    this.nextBtn = null;
    this.askedNext = false;
    this.rewardShown = false;
    this.dealing = false;
    this.pending = null;
    this.oppRacks.clear();
    this.lastCounts = [];
    this.takeGhost = null;
    this.takeStart = null;
    this.wantSlot = null;
    this.revealNext = false;
    this.pairsBtn = null;
    this.sheet = [];
    this.sheetKind = null;
    this.picker = [];
    this.hookahs.clear();
    this.hookahFlying.clear();
    this.puffsLeft = null;
    this.thrown = null;
    // The scene object is reused, so a new game must not see the last one's table.
    this.v = undefined as unknown as TableView;
    if (!data.resume) this.reportedNames.clear();
  }

  create() {
    fitCamera(this, true);
    useTileSkin(this, account.profile.equipped.tile);
    this.add.image(0, 0, tableKey(this, account.profile.equipped.table)).setOrigin(0);
    this.juice = new TileJuice(this);
    this.add.image(RACK_X, RACK_Y, rackKey(this, account.profile.equipped.rack)).setOrigin(0);
    makeButton(this, UI.menu[0]!, UI.menu[1]!, 58, tr("Menu"), () => this.toMenu(), true, 2, "action");
    const [sx, sy, sw] = UI.sort as [number, number, number];
    const [px, py, pw] = UI.pairs as [number, number, number];
    const [ox, oy, ow] = UI.open as [number, number, number];
    makeButton(this, sx, sy, sw, tr("Sort"), () => this.autoSort("melds"), true, 2, "action");
    makeButton(this, px, py, pw, tr("Pairs"), () => this.autoSort("pairs"), true, 2, "action");
    this.openBtn = makeButton(this, ox, oy, ow, "Open 0", () => this.onOpenOrLay(), false, 2, "finish");
    const [gx, gy, gw] = UI.goPairs as [number, number, number];
    this.pairsBtn = makeButton(this, gx, gy, gw, tr("Go pairs"), () => this.onPairsButton(), false, 2, "action").setVisible(false).setDepth(1); // above the mat
    this.status = this.add.image(UI.status[0]!, UI.status[1]!, labelTexture(this, " ")).setScale(1 / TEXT_RES);
    this.timerLabel = this.add.image(UI.timer[0]!, UI.timer[1]!, labelTexture(this, " ")).setScale(1 / TEXT_RES).setDepth(5);

    // A darker mat ties the pile, indicator and discards together in the middle.
    const mat = this.add.graphics().fillStyle(0x0d2a1e, 0.24).fillRoundedRect(UI.mat[0]!, UI.mat[1]!, UI.mat[2]!, UI.mat[3]!, 8);
    mat.lineStyle(1, 0xf6ecd2, 0.14).strokeRoundedRect(UI.mat[0]! + 0.5, UI.mat[1]! + 0.5, UI.mat[2]! - 1, UI.mat[3]! - 1, 8);
    // Each player's discard lands in a shallow tray pressed into the mat.
    for (const { discard: [x, y] } of SEAT) {
      const w = TILE_W * BIG + 4;
      const h = TILE_H * BIG + 4;
      mat.fillStyle(0x0d2a1e, 0.34).fillRoundedRect(x - w / 2, y - h / 2, w, h, 4);
      mat.lineStyle(1, 0xf6ecd2, 0.2).strokeRoundedRect(x - w / 2 + 0.5, y - h / 2 + 0.5, w - 1, h - 1, 4);
    }
    this.timerBack = this.add.rectangle(0, 0, 10, 4, 0x1b1424).setOrigin(0, 0.5).setDepth(7).setVisible(false);
    this.timerBar = this.add.rectangle(0, 0, 10, 2, 0xf2c14e).setOrigin(0, 0.5).setDepth(8).setVisible(false);

    const TR = TEXT_RES; // tile textures are hi-res: hit areas are in texture pixels
    const pile = this.add.image(PILE_X, MID_Y, "tile-back").setScale(bigScale()).setInteractive({
      hitArea: new Phaser.Geom.Rectangle(-8 * TR, -8 * TR, (TILE_W + 16) * TR, (TILE_H + 16) * TR),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true,
    });
    // Tap the pile to draw, or drag its top tile (still face down) into the rack.
    pile.on("pointerdown", (p: Phaser.Input.Pointer) => this.startTake(p, "pile"));
    this.indicatorImg = this.add.image(INDICATOR_X, MID_Y, "tile-back").setScale(bigScale()).setInteractive({
      hitArea: new Phaser.Geom.Rectangle(-6 * TR, -6 * TR, (TILE_W + 12) * TR, (TILE_H + 12) * TR),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true,
    });
    this.indicatorImg.on("pointerup", () => this.v?.canShowIndicator && this.ctl.act({ type: "showIndicator" }));

    // Taking the last discard: a big, forgiving zone round it, much larger than the tile.
    // Tap it, or drag the tile down into your rack.
    const tz = takeZoneRect();
    this.takeZone = this.add.zone(tz.x, tz.y, tz.w, tz.h).setOrigin(0).setDepth(6).setInteractive({ useHandCursor: true });
    this.takeZone.on("pointerdown", (p: Phaser.Input.Pointer) => this.startTake(p, "discard"));
    this.slotHint = this.add.rectangle(0, 0, TILE_W + 2, TILE_H + 2).setOrigin(0).setStrokeStyle(2, 0xf4c542).setDepth(99).setVisible(false);
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (!this.takeGhost) return;
      this.takeGhost.setPosition(p.worldX, p.worldY - 10);
      const slot = this.slotUnder(p);
      this.slotHint.setVisible(slot !== null);
      if (slot !== null) this.slotHint.setPosition(...this.slotPos(slot)).setPosition(this.slotHint.x - 1, this.slotHint.y - 1);
    });
    this.input.on("pointerup", (p: Phaser.Input.Pointer) => this.endTake(p));
    this.input.on("gameout", () => this.cancelTake());

    // Holding a rack tile on your discard turn: the discard spot glows, brighter under your finger.
    const [myDx, myDy] = SEAT[0].discard;
    this.dropGlow = this.add
      .rectangle(myDx, myDy, TILE_W * BIG + 8, TILE_H * BIG + 8, 0xf4c542, 0)
      .setStrokeStyle(2, 0xf4c542)
      .setDepth(9)
      .setVisible(false);
    this.input.on("dragstart", (p: Phaser.Input.Pointer, obj: TileSprite) => {
      this.heldId = obj.tileId;
      this.tweens.killTweensOf(obj);
      obj.setDepth(100);
      this.dragTrail = [{ x: p.worldX, y: p.worldY, t: this.time.now }];
      if (!this.myTurn("discard")) return;
      this.tweens.killTweensOf(this.dropGlow);
      this.dropGlow.setVisible(true).setAlpha(1).setScale(1).setFillStyle(0xf4c542, 0);
      this.tweens.add({ targets: this.dropGlow, alpha: 0.35, duration: 380, yoyo: true, repeat: -1 });
    });
    this.events.once("shutdown", () => (this.dealing = false));
    this.events.once("shutdown", () => (this.flipping = false));
    this.rackHint = this.add.rectangle(0, 0, 10, 10).setStrokeStyle(2, 0xf4c542).setDepth(99).setVisible(false);
    this.input.on("drag", (p: Phaser.Input.Pointer, obj: TileSprite, x: number, y: number) => {
      obj.setPosition(x, y);
      this.moveMark(obj);
      this.markRackUnder(obj);
      const now = this.time.now;
      this.dragTrail.push({ x: p.worldX, y: p.worldY, t: now });
      while (this.dragTrail.length > 1 && now - this.dragTrail[0]!.t > 150) this.dragTrail.shift();
      if (this.dropGlow.visible) {
        const over = this.overDiscard(p.worldX, p.worldY, obj);
        this.dropGlow.setFillStyle(0xf4c542, over ? 0.28 : 0).setScale(over ? 1.12 : 1);
      }
    });
    this.input.on("dragend", (p: Phaser.Input.Pointer, obj: TileSprite) => {
      this.tweens.killTweensOf(this.dropGlow);
      this.dropGlow.setVisible(false);
      this.rackHint.setVisible(false);
      this.heldId = null;
      // Played for you while you held it, when your time ran out.
      if (obj.active) this.onDrop(obj, p);
    });

    this.ctl.onUpdate = (v) => this.update_(v);
    this.ctl.onError = (msg) => {
      this.say(tMsg(msg), PAL.danger, true);
      // A refused move changes nothing on the table, so put the tile back ourselves.
      this.thrown = null;
      this.wantSlot = null;
      this.revealNext = false;
      if (this.v) this.layoutRack();
    };
    const offAccount = account.onChange(() => this.showReward());
    this.events.once("shutdown", offAccount);
    this.ctl.onGone = () => {
      this.say(tr("This game has closed"), PAL.danger, true);
      this.time.delayedCall(1800, () => this.scene.start("menu"));
    };
    if (this.ctl.view) this.update_(this.ctl.view);
    if (this.ctl instanceof LocalController && !this.resumed) this.ctl.start();
    else if (this.resumed) this.ctl.resume();

    // Rotating the phone rebuilds the screen for the new shape and carries on the game.
    const relayout = () =>
      this.scene.restart({
        controller: this.ctl,
        resume: this.snapshot(),
      });
    this.game.events.on("relayout", relayout);
    this.events.once("shutdown", () => this.game.events.off("relayout", relayout));
    if (this.ctl instanceof OnlineController) {
      this.ctl.onGift = (from, to, gift) => this.playGift(from, to, gift);
      this.ctl.onPuff = (from) => this.onPuff(from);
      this.ctl.onReported = (seat) => {
        this.reportedNames.add(this.v.names[seat]!);
        this.say(tr("Reported. Thanks for telling us"), PAL.gold, true);
      };
    }

    onBack(this, () => this.goBack());
    // Turn countdown for online games.
    this.time.addEvent({ delay: 250, loop: true, callback: () => this.tickTimer() });
  }

  private toMenu() {
    // Keep the game so the menu can offer to carry on with it, unless it's finished.
    if (this.v?.gameOver) this.ctl.leave();
    else pauseGame(this.ctl, this.snapshot());
    this.scene.start("menu");
  }

  /** Android's Back: close whatever is open on top of the table, or else go to the menu. */
  private goBack() {
    if (this.picker.length) this.closeGiftPicker();
    else if (this.sheet.length) this.closeSheet();
    else this.toMenu();
  }

  private snapshot(): Resume {
    return { slots: [...this.slots], lastRound: this.lastRound, reported: this.reported };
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
      this.nextBtn = null;
      this.askedNext = false;
      this.rewardShown = false;
      if (v.phase !== "roundOver") account.reward = null;
      this.slots = Array(SLOTS * ROWS).fill(null);
      v.myRack.forEach((t, i) => (this.slots[i] = t.id));
      this.autoSort("melds");
    } else this.syncRack();
    // Gone out by flipping someone's rack: play that first, then the scores.
    if (prev && !newRound && prev.phase !== "roundOver" && v.phase === "roundOver" && v.finish?.flipped !== undefined) this.flipping = true;
    this.render();
    if (this.flipping) this.playFlip(v);
    if (newRound && freshDeal(v)) this.playDeal();
    if (v.phase === "roundOver" && v.roundScores && this.overlay.length === 0 && !this.flipping) {
      if (!this.ctl.online && this.reported !== v.roundNo) account.reportSoloRound(v.winner === v.seat);
      this.reported = v.roundNo;
      this.showRoundOver();
    }
    this.updateNextButton();
    this.ctl.remember(this.snapshot());
    if (newRound) this.closeSheet();
    else if (this.sheetKind === "discards") this.openDiscards();
    else if (this.sheetKind === "confirm" && !this.canDeclare()) this.closeSheet();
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
      this.revealNext = false;
      this.ctl.act({ type: "drawDiscard" });
      if (!this.classic) this.say("Play that tile this turn", PAL.gold, true);
    } else if (v.mustPlayId !== null) this.ctl.act({ type: "undoTake" });
  }

  /** The tile on top of the discard you may take from, if any. */
  private takeable() {
    const v = this.v;
    return v ? v.discards[this.leftOf(v.seat)]!.at(-1) : undefined;
  }

  private startTake(p: Phaser.Input.Pointer, from: "discard" | "pile") {
    this.takeStart = { x: p.worldX, y: p.worldY };
    this.takeFrom = from;
    if (!this.myTurn("draw")) return;
    // The pile's tile stays face down until it's in your rack.
    let key = "tile-back";
    if (from === "discard") {
      const top = this.takeable();
      if (!top) return;
      key = tileKey(top.color, top.value, top.falseJoker);
    } else if (!this.v.pileCount) return;
    this.takeGhost?.destroy();
    this.takeGhost = this.add
      .image(p.worldX, p.worldY - 10, key)
      .setScale(bigScale() * 1.1)
      .setDepth(100)
      .setAlpha(0.9);
  }

  private cancelTake() {
    this.slotHint?.setVisible(false);
    this.takeGhost?.destroy();
    this.takeGhost = null;
    this.takeStart = null;
  }

  private endTake(p: Phaser.Input.Pointer) {
    const start = this.takeStart;
    if (!start) return;
    const dragged = this.takeGhost !== null;
    this.cancelTake();
    const take = () => (this.takeFrom === "pile" ? this.onDrawPile() : this.onTakeDiscard());
    const moved = Math.hypot(p.worldX - start.x, p.worldY - start.y);
    this.wantSlot = null;
    if (moved < 16) return take(); // a tap (fingers wobble a bit)
    if (!dragged) return;
    // Dragged back up into the middle of the table: changed your mind.
    if (p.worldY < MID_Y - 8 && p.worldY < RACK_Y - 60) return;
    // Dropped on the rack: put it in the slot under your finger.
    this.wantSlot = this.slotUnder(p);
    take();
  }

  /** The opponent whose rack is under a point, with some slack for fingers. */
  private rackUnder(x: number, y: number): number | undefined {
    for (const [p, img] of this.oppRacks) {
      const b = img.getBounds();
      if (x >= b.x - 10 && x <= b.right + 10 && y >= b.y - 12 && y <= b.bottom + 12) return p;
    }
    return undefined;
  }

  /** Would discarding this tile leave a complete hand? */
  private finishesWith(id: number): boolean {
    const v = this.v;
    const rest = [...this.tiles.values()].filter((t) => t.id !== id);
    return v.declaredPairs?.[v.seat] ? !!sevenPairs(rest, v.okey) : !!winningHand(rest, v.okey);
  }

  /** While you drag a tile that would finish, outline the rack you're over. */
  private markRackUnder(obj: TileSprite) {
    const p = this.classic && this.myTurn("discard") ? this.rackUnder(obj.x + TILE_W / 2, obj.y + TILE_H / 2) : undefined;
    const img = p === undefined ? undefined : this.oppRacks.get(p);
    if (!img || !this.finishesWith(obj.tileId)) return this.rackHint.setVisible(false);
    const b = img.getBounds();
    this.rackHint.setPosition(b.centerX, b.centerY).setSize(b.width + 4, b.height + 4).setVisible(true);
    this.rackHint.setOrigin(0.5);
  }

  /** The rack slot under a finger, or null when it's not over the rack. */
  private slotUnder(p: Phaser.Input.Pointer): number | null {
    if (p.worldY <= RACK_Y - 20) return null;
    const row = p.worldY < (ROW_Y[0]! + ROW_Y[1]! + TILE_H) / 2 ? 0 : 1;
    const col = Phaser.Math.Clamp(Math.round((p.worldX - TILE_W / 2 - SLOT_X0) / SLOT_DX), 0, SLOTS - 1);
    return row * SLOTS + col;
  }

  private onDrawPile() {
    if (!this.myTurn("draw")) return;
    // The server only tells us the tile once we ask for it, i.e. once it's placed.
    this.revealNext = true;
    this.ctl.act({ type: "drawPile" });
  }

  private onOpenOrLay() {
    const v = this.v;
    if (!this.myTurn("discard")) return;
    if (this.classic) {
      // Go out, throwing an okey when possible since that scores double.
      const t = finishingDiscard([...this.tiles.values()], v.okey, !!v.declaredPairs?.[v.seat]);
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

  /** Is a held tile (or the finger holding it) over your discard spot? Forgiving on purpose. */
  private overDiscard(px: number, py: number, obj: TileSprite) {
    const [dx, dy] = SEAT[0].discard;
    const hw = (TILE_W * BIG) / 2 + 10;
    const hh = (TILE_H * BIG) / 2 + 10;
    const inside = (x: number, y: number) => Math.abs(x - dx) < hw && Math.abs(y - dy) < hh;
    return inside(px, py) || inside(obj.x + TILE_W / 2, obj.y + TILE_H / 2);
  }

  /**
   * A flick out of the rack towards your discard spot: released above the rack,
   * moving fast, and heading (roughly) at the spot. Slow drops don't count.
   */
  private isFling(px: number, py: number) {
    const now = this.time.now;
    const last = this.dragTrail.at(-1);
    // Only the last moment counts: a pause before letting go is a drop, not a throw.
    const trail = last && now - last.t < 90 ? this.dragTrail.filter((q) => last.t - q.t <= 110) : [];
    if (last && (last.x !== px || last.y !== py)) trail.push({ x: px, y: py, t: now });
    this.dragTrail = [];
    if (py > RACK_Y - 2 || trail.length < 2) return false;
    const a = trail[0]!;
    const b = trail.at(-1)!;
    const dt = Math.max(16, b.t - a.t) / 1000;
    const vx = (b.x - a.x) / dt;
    const vy = (b.y - a.y) / dt;
    const speed = Math.hypot(vx, vy);
    if (speed < 300) return false;
    const [dx, dy] = SEAT[0].discard;
    const tx = dx - px;
    const ty = dy - py;
    const dist = Math.hypot(tx, ty);
    if (dist > 220) return false;
    if (dist < 8) return true;
    // Within about 35 degrees of the spot.
    return (vx * tx + vy * ty) / (speed * dist) > 0.82;
  }

  private onDrop(obj: TileSprite, p?: Phaser.Input.Pointer) {
    const v = this.v;
    const id = obj.tileId;
    const cx = obj.x + TILE_W / 2;
    const cy = obj.y + TILE_H / 2;
    obj.setDepth(10);

    const px = p?.worldX ?? cx;
    const py = p?.worldY ?? cy;
    const over = this.overDiscard(px, py, obj);
    // Classic: drop your last tile on someone's rack to flip it over and go out.
    // Checked before a fling, so a quick drag onto a rack isn't taken as a throw.
    const target = this.classic && !over ? this.rackUnder(cx, cy) : undefined;
    if (target !== undefined) {
      this.dragTrail = [];
      if (!this.myTurn("discard")) this.say(this.myTurn("draw") ? tr("Draw a tile first") : tr("Wait for your turn"), PAL.danger, true);
      else if (!this.finishesWith(id)) this.say(tr("Your hand isn't complete yet"), PAL.danger, true);
      else return this.ctl.act({ type: "finish", id, flip: target });
      return this.layoutRack();
    }
    if (over || (this.myTurn("discard") && this.isFling(px, py))) {
      if (this.myTurn("discard")) {
        const t = this.tiles.get(id);
        if (t) this.thrown = { x: cx, y: cy, key: tileKey(t.color, t.value, t.falseJoker), at: this.time.now };
        return this.ctl.act({ type: "discard", id });
      }
      this.say(this.myTurn("draw") ? tr("Draw a tile first") : tr("Wait for your turn"), PAL.danger, true);
      return this.layoutRack();
    }

    // Classic: drop a tile on the pile to go out with it.
    if (this.classic && Math.abs(cx - PILE_X) < 20 && Math.abs(cy - MID_Y) < bigHalf() + 9) {
      if (this.myTurn("discard")) return this.ctl.act({ type: "finish", id });
      this.say(tr("Wait for your turn"), PAL.danger, true);
      return this.layoutRack();
    }

    const mi = this.meldBounds.findIndex((b) => cx >= b.x - 4 && cx <= b.x + b.w + 4 && cy >= b.y - 4 && cy <= b.y + b.h + 4);
    if (mi >= 0) {
      if (!this.myTurn("discard")) this.say(tr("Wait for your turn"), PAL.danger, true);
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
      this.slots = placeInRack(this.slots, id, to, SLOTS);
    }
    this.layoutRack();
    this.updateOpenButton();
  }

  // ---------- rack ----------

  private syncRack() {
    this.slots = this.slots.map((id) => (id !== null && this.tiles.has(id) ? id : null));
    for (const id of this.tiles.keys()) {
      if (this.slots.includes(id)) continue;
      const want = this.wantSlot;
      this.wantSlot = null;
      if (want !== null) {
        // The slot under your finger; tiles standing there make room.
        this.slots = placeInRack(this.slots, id, want, SLOTS);
        if (this.slots.includes(id)) continue;
      }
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
    // A hand that can go out is laid out the way it goes out, spare tile last.
    const pairsOnly = !!this.v.declaredPairs?.[this.v.seat];
    const spare = this.classic ? finishingDiscard(rack, okey, pairsOnly) : undefined;
    const done = this.classic && !pairsOnly ? winningHand(rack.filter((t) => t !== spare), okey) : null;
    if (kind === "melds" && done) {
      groups.push(...done.groups);
      rest = spare ? [spare] : [];
    } else if (kind === "melds") {
      const plan = bestMelds(rack, okey, this.classic ? "tiles" : "points");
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
      if (col > 0 && col + g.length > SLOTS) {
        row++;
        col = 0;
      }
      for (const t of g) {
        if (row >= ROWS) {
          // Rack full to the end: use the space left at the end of the top row.
          slots[Math.max(slots.lastIndexOf(null, SLOTS - 1), slots.indexOf(null))] = t.id;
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
    // Loose tiles run on by color, one at a time so they fill the row; okeys go last.
    const wild = (t: Tile) => isWild(t, okey);
    for (const t of [...rest.filter((t) => !wild(t)), ...rest.filter(wild)]) place([t], false);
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
      if (id === this.heldId && this.sprites.has(id)) return;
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
      if (id === this.heldId) {
        this.heldId = null;
        this.tweens.killTweensOf(this.dropGlow);
        this.dropGlow.setVisible(false);
        this.rackHint.setVisible(false);
      }
    }
    this.markSets();
    this.ctl.remember(this.snapshot());
  }

  /** Light up the ledge under every finished set on your rack; new ones chime in. */
  private markSets() {
    const v = this.v;
    const okey = v.okey;
    const pairsOnly = this.classic ? !!v.declaredPairs?.[v.seat] : !!v.openedWithPairs[v.seat];
    const { melds, pairs } = this.rackGroups();
    // Pairs only mean something to someone collecting them.
    const sets = pairsOnly ? pairs : pairs.length >= 4 ? [...melds, ...pairs] : melds;
    const live = new Set<string>();
    const chime = this.setMarks.size > 0 || this.marked === v.roundNo;
    for (const g of sets) {
      const at = this.slots.indexOf(g[0]!.id);
      const key = `${at}:${g.map((t) => t.id).join()}`;
      live.add(key);
      if (this.setMarks.has(key)) continue;
      const known = [...this.setMarks.keys()].some((k) => k.split(":")[1] === key.split(":")[1]);
      const [x, y] = this.slotPos(at);
      const w = (g.length - 1) * SLOT_DX + TILE_W;
      const mark = this.add.rectangle(x + w / 2, y + TILE_H + 1.5, w, 3, 0xf2c14e).setDepth(9);
      this.setMarks.set(key, mark);
      if (known) continue;
      mark.setScale(0, 1);
      this.tweens.add({ targets: mark, scaleX: 1, duration: 220, delay: 80, ease: "Cubic.out" });
      if (!chime) continue;
      g.forEach((_, i) => this.time.delayedCall(60 + i * 45, () => sfx.count(i)));
      for (const t of g) {
        const s = this.sprites.get(t.id);
        if (s) this.juice.bump(s, 0.5);
      }
      if (g.some((t) => isWild(t, okey))) burst(this, x + w / 2, y + TILE_H, [0xf2c14e, 0xfffaf0], 6, 35);
    }
    for (const [k, m] of this.setMarks) {
      if (live.has(k)) continue;
      m.destroy();
      this.setMarks.delete(k);
    }
    this.marked = v.roundNo;
  }
  /** The round whose sets were last lit, so a fresh deal doesn't chime. */
  private marked = 0;

  private moveMark(s: TileSprite) {
    (s.getData("mark") as Phaser.GameObjects.Image | undefined)?.setPosition(s.x + TILE_W - 5, s.y + 1);
  }

  private updateOpenButton() {
    const v = this.v;
    if (!v) return;
    this.updatePairsButton();
    const can = this.myTurn("discard");
    if (this.classic) {
      const ready = can && !!finishingDiscard([...this.tiles.values()], v.okey, !!v.declaredPairs?.[v.seat]);
      this.openBtn.setLabel(ready ? tr("Finish!") : tr("Finish"), ready);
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

    add(makeLabel(this, UI.round[0]!, UI.round[1]!, tr("Round {0}", v.roundNo), PAL.ivory).setOrigin(0, 0.5));
    add(makeLabel(this, UI.score[0]!, UI.score[1]!, tr("Points {0}", v.totals[v.seat]!), PAL.gold).setOrigin(1, 0.5));

    this.stackImgs = [];
    for (let i = 0; i < STACKS; i++) {
      const [x, y] = this.stackPoint(i);
      this.stackImgs.push(add(this.add.image(x, y, "__DEFAULT").setVisible(false)));
    }
    this.refreshStacks(Math.max(0, STACK_TILES - v.pileCount));

    this.oppRacks.clear();
    for (let p = 0; p < PLAYERS; p++) {
      const rack = SEAT[this.rel(p)]!.rack;
      if (!rack) continue;
      const n = handSize(v, p);
      const flipped = v.phase === "roundOver" && v.finish?.flipped === p && !this.flipping;
      const img = add(this.add.image(rack.x, rack.y, oppRackKey(this, rack.side, v.rackSkins?.[p], flipped)).setScale(0.5));
      this.oppRacks.set(p, img);
      const before = this.lastCounts[p];
      if (before !== undefined && before !== n && !this.dealing) this.bumpRack(img, rack.side, n > before);
    }
    this.lastCounts = Array.from({ length: PLAYERS }, (_, p) => handSize(v, p));

    for (let p = 0; p < PLAYERS; p++) {
      const d = this.rel(p);
      if (d === 0) continue;
      const [bx, by] = SEAT[d]!.badge;
      const turn = v.current === p && v.phase !== "roundOver";
      const badge = add(this.add.image(bx, by, panelTexture(this, BADGE_W, BADGE_H, turn ? "#b0702a" : PAL.woodShade)));
      if (this.ctl.online) {
        badge.setInteractive({ useHandCursor: true });
        badge.on("pointerup", () => this.openGiftPicker(p));
      }
      const face = add(this.add.image(...this.facePoint(p), faceKey(this, short(v.names[p]!).replace(/^BOT /, ""), v.phase === "roundOver" && v.winner === p)).setScale(faceScale()));
      face.setAlpha(v.connected[p] ? 1 : 0.45);
      this.faces.set(p, face);
      if (turn) this.tweens.add({ targets: face, y: face.y - 2, duration: 320, yoyo: true, repeat: -1, ease: "Sine.inOut" });
      face.once("destroy", () => this.tweens.killTweensOf(face));
      // Classic racks always hold 14 or 15, so the badge shows no tile count there.
      const pairs = this.classic && !!v.declaredPairs?.[p];
      const sub = !v.connected[p] ? tr("Away") : pairs ? tr("Going pairs") : this.classic ? null : `${handSize(v, p)} tiles`;
      const lines: [string, string][] = [[short(v.names[p]!), turn ? PAL.gold : PAL.white]];
      if (sub) lines.push([sub, !v.connected[p] ? PAL.danger : pairs ? PAL.gold : PAL.hint]);
      if (this.classic) lines.push([tr("Pts {0}", v.totals[p]!), v.shownIndicator[p] ? PAL.gold : PAL.hint]);
      else lines.push([v.opened[p] ? "Open" : tr("Pts {0}", v.totals[p]!), v.opened[p] ? PAL.gold : PAL.hint]);
      lines.forEach(([text, color], i) => add(makeLabel(this, bx, by + (i - (lines.length - 1) / 2) * 12, text, color)));
    }

    for (let p = 0; p < PLAYERS; p++) {
      const [x, y] = SEAT[this.rel(p)]!.discard;
      const pile = v.discards[p]!;
      const top = pile.at(-1);
      if (top) {
        add(this.add.image(x, y, tileKey(top.color, top.value, top.falseJoker)).setScale(bigScale()));
      }
      const count = v.discardCounts[p]!;
      if (count > 1) {
        // Landscape: the bottom row's counts go beside the tile, clear of the status line.
        const beside = LANDSCAPE && y > MID_Y;
        const lbl = add(makeLabel(this, beside ? x + (x < CX ? 18 : -18) : x, beside ? y : y < MID_Y ? y + bigHalf() + 7 : y - bigHalf() - 7, `${count}`, PAL.hint, 1));
        if (beside) lbl.setOrigin(x < CX ? 0 : 1, 0.5);
      }
    }
    this.sideLabel(0, tr("Drop"), this.myTurn("discard"));
    // Your turn to draw: both choices glow so it's clear you can take the discard.
    const canTake = this.myTurn("draw") && !!this.takeable();
    this.takeZone.input!.enabled = !!this.takeable() && this.myTurn();
    this.sideLabel(3, tr("Take"), canTake);
    if (this.myTurn("draw")) {
      const spots: [number, number][] = [[PILE_X, MID_Y]];
      if (canTake) spots.push(SEAT[3].discard as unknown as [number, number]);
      for (const [gx, gy] of spots) {
        const glow = add(this.add.rectangle(gx, gy, TILE_W * BIG + 8, TILE_H * BIG + 8).setStrokeStyle(2, 0xf4c542));
        this.tweens.add({ targets: glow, alpha: 0.25, duration: 450, yoyo: true, repeat: -1 });
        glow.once("destroy", () => this.tweens.killTweensOf(glow));
      }
    }

    add(makeLabel(this, PILE_X, MID_Y + bigHalf() + 7, `${v.pileCount}`, PAL.white, 1));
    this.indicatorImg.setTexture(tileKey(v.indicator.color, v.indicator.value, false));
    if (v.canShowIndicator) {
      const glow = add(this.add.rectangle(INDICATOR_X, MID_Y, TILE_W * BIG + 6, TILE_H * BIG + 6).setStrokeStyle(2, 0xf4c542));
      this.tweens.add({ targets: glow, alpha: 0.2, duration: 450, yoyo: true, repeat: -1 });
      glow.once("destroy", () => this.tweens.killTweensOf(glow));
      add(makeLabel(this, INDICATOR_X, MID_Y + bigHalf() + 7, tr("Tap: show"), PAL.gold, 1));
    }
    // The okey itself, right of the indicator, so nobody has to work it out.
    const okeyX = INDICATOR_X + OKEY_DX;
    this.okeyHint = [];
    const hint = (o: Phaser.GameObjects.Image) => this.okeyHint.push(add(o));
    hint(this.add.image(okeyX, MID_Y, tileKey(v.okey.color, v.okey.value, false)).setScale(tileScale()));
    hint(this.add.image(okeyX + TILE_W / 2 - 2, MID_Y - TILE_H / 2 + 2, "okey-mark"));
    hint(makeLabel(this, okeyX, MID_Y + TILE_H / 2 + 6, tr("Okey"), PAL.gold, 1));
    if (this.classic) add(makeLabel(this, PILE_X, MID_Y - bigHalf() - 7, tr("Finish"), PAL.hint, 1));

    this.meldBounds = [];
    let area = 0;
    let x = TABLES[0]!.x;
    let y = TABLES[0]!.y;
    const ownerColor = [0xf6ecd2, 0xd93a32, 0x2f6fd6, 0xe09a12];
    v.tableMelds.forEach((m) => {
      const w = m.tiles.length * MINI_W;
      const t = TABLES[area]!;
      if (x + w > t.x + t.w) {
        x = t.x;
        y += MINI_H + 4;
        // Next area once this one is full (the last one just keeps going).
        if (y + MINI_H > t.y + t.h && area < TABLES.length - 1) {
          area++;
          x = TABLES[area]!.x;
          y = TABLES[area]!.y;
        }
      }
      m.tiles.forEach((t, i) => add(this.add.image(x + i * MINI_W, y, tileKey(t.color, t.value, t.falseJoker, true)).setOrigin(0).setScale(tileScale())));
      add(this.add.rectangle(x + w / 2, y + MINI_H + 1, w - 2, 1, ownerColor[this.rel(m.owner)]!, 0.8));
      this.meldBounds.push({ x, y, w, h: MINI_H });
      x += w + 6;
    });

    if (this.time.now >= this.errorUntil) this.showStatus();
    this.syncHookahs();
    this.layoutRack();
    this.updateOpenButton();
  }

  /** The line under the table: whose turn it is and what to do. */
  private showStatus() {
    const v = this.v;
    this.errorUntil = -1;
    if (this.ctl.offline) return this.say(tMsg("connection lost, retrying"), PAL.danger);
    let msg: string;
    if (this.dealing) msg = tr("Dealing…");
    else if (v.phase === "roundOver") msg = tr("Round over");
    else if (v.current !== v.seat) msg = tr("{0} is playing", short(v.names[v.current]!));
    else if (v.phase === "draw") msg = this.takeable() ? tr("Draw: drag a tile to your rack") : tr("Draw: drag or tap the pile");
    else if (v.mustPlayId !== null) msg = "Play the taken tile or tap it";
    else if (this.classic && v.canShowIndicator) msg = tr("Tap the indicator to show it");
    else msg = tr("Drag a tile to drop it");
    this.say(msg, v.current === v.seat ? PAL.gold : PAL.ivory);
  }

  /** "Drop" or "Take" beside a bottom discard: under it in portrait, on its outer side in landscape. */
  private sideLabel(seat: 0 | 3, text: string, lit: boolean) {
    const [x, y] = SEAT[seat].discard;
    const lbl = makeLabel(this, x, y + bigHalf() + 8, text, lit ? PAL.gold : PAL.hint, 1);
    if (LANDSCAPE) lbl.setPosition(x + (seat === 0 ? 24 : -24), y).setOrigin(seat === 0 ? 0 : 1, 0.5);
    this.dynamic.push(lbl);
  }

  /** Which seat stack i belongs to, and where it sits. */
  private stackPoint(i: number): [number, number] {
    let k = i;
    let n = 0;
    while (k >= STACKS_PER_SEAT[n]!) k -= STACKS_PER_SEAT[n++]!;
    const seat = (this.v.dealer + n) % PLAYERS;
    return stackPos(this.rel(seat), k, STACKS_PER_SEAT[n]!);
  }

  /** Show the stacks with `taken` tiles already gone, taken from stack 0 onwards. */
  private refreshStacks(taken: number) {
    this.stackImgs.forEach((img, i) => {
      if (!img.active) return;
      const n = Phaser.Math.Clamp(5 * (i + 1) - taken, 0, 5);
      if (n > 0) img.setTexture(stackKey(this, n)).setVisible(true);
      else img.setVisible(false);
    });
  }

  /** A small nudge on an opponent's rack when they draw (towards them) or play (towards the table). */
  private bumpRack(img: Phaser.GameObjects.Image, side: "top" | "left" | "right", grew: boolean) {
    const out = grew ? -1 : 1; // +1 = towards the middle of the table
    const [dx, dy] = side === "top" ? [0, 2 * out] : side === "left" ? [2 * out, 0] : [-2 * out, 0];
    this.tweens.add({ targets: img, x: img.x + dx, y: img.y + dy, duration: 70, yoyo: true, ease: "Sine.out" });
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
    // An error had its moment: go back to saying what to do.
    if (this.v && !this.dealing && this.errorUntil >= 0 && this.time.now >= this.errorUntil) this.showStatus();
    this.updateNextButton();
    const d = this.v?.turnDeadline;
    const on = !!d && this.v.phase !== "roundOver" && !this.dealing;
    this.timerBar.setVisible(on);
    this.timerBack.setVisible(on);
    if (!on) return this.timerLabel.setVisible(false);
    const left = Math.max(0, d - Date.now());
    const secs = Math.ceil(left / 1000);
    const mine = this.v.current === this.v.seat;
    // The bar drains under whoever is playing: along their badge, or the top of your rack.
    if (Math.abs(this.clock.end - d) > 1500) this.clock = { end: d, total: Math.max(1, left), beep: 99 };
    const [x, y, w] = this.clockSpot();
    this.timerBack.setPosition(x - 1, y).setSize(w + 2, 4);
    this.timerBar.setPosition(x, y).setSize(Math.max(0.5, w * Math.min(1, left / this.clock.total)), 2);
    this.timerBar.setFillStyle(secs <= 10 ? 0xf0716a : 0xf2c14e);
    if (mine && secs <= 5 && secs > 0 && secs < this.clock.beep) {
      this.clock.beep = secs;
      sfx.tick();
    }
    this.timerLabel.setTexture(labelTexture(this, tr("{0}s", secs), mine && secs <= 10 ? PAL.danger : PAL.ivory)).setVisible(true);
  }

  /** Where the turn bar goes: left end, height on screen and full width. */
  private clockSpot(): [number, number, number] {
    const d = this.rel(this.v.current);
    if (d === 0) return [RACK_X + 4, LANDSCAPE ? RACK_Y + RACK_H + 2 : RACK_Y - 4, RACK_W - 8]; // the status line is above it in landscape
    const [x, y] = SEAT[d]!.badge;
    return [x - BADGE_W / 2 + 4, y + BADGE_H / 2 - 6, BADGE_W - 8];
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
      if (v.discardCounts[p]! <= prev.discardCounts[p]!) continue;
      const [x, y] = SEAT[this.rel(p)]!.discard;
      const top = this.drawnAt(x, y).find((o) => o.texture.key.startsWith("tile"));
      // A tile you threw flies from where you let go and lands on the pile.
      const thrown = p === v.seat && this.thrown && this.time.now - this.thrown.at < 1500 ? this.thrown : null;
      if (p === v.seat) this.thrown = null;
      if (thrown && top) {
        const ms = Phaser.Math.Clamp(Math.hypot(x - thrown.x, y - thrown.y) * 1.3, 90, 200);
        top.setVisible(false);
        const fly = this.add.image(thrown.x, thrown.y, thrown.key).setScale(tileScale() * 1.15).setDepth(60);
        this.tweens.add({
          targets: fly,
          x,
          y,
          scale: bigScale(),
          angle: { from: x > thrown.x ? -14 : 14, to: 0 },
          duration: ms,
          ease: "Quad.in",
          onComplete: () => {
            fly.destroy();
            if (!top.active) return;
            top.setVisible(true);
            popIn(this, top, 0, 0.9);
            sfx.slap(true);
            burst(this, x, y + 8, [0xfffaf0, 0xdcc8a0, 0xf4c542], 9, 55);
            shake(this, 0.8);
          },
        });
        continue;
      }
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
        const cy = TABLES[0]!.y + TABLES[0]!.h / 2 + 20;
        popText(this, mine ? CX : x, mine ? cy : y - 30, mine ? "Opened!" : "Open!", PAL.gold, mine ? 4 : 2, 800);
        if (mine) {
          burst(this, CX, cy, sparks, 18, 120);
          ring(this, CX, cy, 0xf2c14e, 40);
          shake(this, 2);
        }
      });
    }

    // Classic: showing the indicator.
    for (let p = 0; p < PLAYERS; p++) {
      if (!v.shownIndicator[p] || prev.shownIndicator[p]) continue;
      squash(this, this.indicatorImg, 0.35);
      popText(this, INDICATOR_X, MID_Y - 26, tr("Shown!"), PAL.gold, 2, 500);
      sfx.score(false);
    }

    // Classic: someone announces they're going for pairs.
    for (let p = 0; p < PLAYERS; p++) {
      if (!v.declaredPairs?.[p] || prev.declaredPairs?.[p]) continue;
      const [x, y] = this.seatPoint(p);
      const mine = p === v.seat;
      popText(this, mine ? CX : Phaser.Math.Clamp(x, 60, GAME_W - 60), mine ? MID_Y - 120 : y - 30, mine ? tr("Going pairs!") : tr("Pairs!"), PAL.gold, mine ? 3 : 2, 700);
      sfx.score(false);
      if (mine) shake(this, 0.8);
    }

    // A drawn tile drops into the rack with a bounce; one from the pile flips face up.
    for (const id of this.tiles.keys()) {
      if (prev.myRack.some((t) => t.id === id)) continue;
      const s = this.sprites.get(id);
      if (s) {
        if (this.revealNext) this.juice.flipIn(s, "tile-back");
        this.juice.bump(s, 1.2);
      }
      sfx.draw();
    }
    this.revealNext = false;

    // Your turn: a soft chime and a nudge on the status line.
    if (v.current === v.seat && prev.current !== v.seat && v.phase !== "roundOver") {
      sfx.turn();
      squash(this, this.status, -0.3);
    }

    // Round over: the title slams in.
    if (v.phase === "roundOver" && prev.phase !== "roundOver" && !this.flipping) this.slamRoundOver();
  }

  /** The round-over panel pops in, with a cheer or a groan. */
  private slamRoundOver() {
    const win = this.v.winner === this.v.seat;
    const sparks = [0xf2c14e, 0xfffaf0, 0xe0803a];
    const [panel, title] = [this.overlay[1], this.overlay[2]] as Phaser.GameObjects.Image[];
    if (panel) popIn(this, panel, 0, 0.3);
    if (title) popIn(this, title, 120, 1.4);
    this.overlay.slice(3).forEach((o, k) => o instanceof Phaser.GameObjects.Image && popIn(this, o, 200 + k * 18, 0.4));
    this.time.delayedCall(140, () => {
      if (win) {
        sfx.win();
        shake(this, 3);
        for (let k = 0; k < 4; k++)
          this.time.delayedCall(k * 140, () => burst(this, CX - 104 + Math.random() * 208, 120 + Math.random() * 60, sparks, 16, 130));
      } else {
        sfx.lose();
        shake(this, 0.8);
      }
    });
  }

  /**
   * The winner flips someone's rack over: it tips onto its face towards the
   * middle, slaps down showing its empty shelves, and the tiles spill out face
   * down. Nobody's tiles are shown. Then the scores come in.
   */
  private playFlip(v: TableView) {
    const p = v.finish!.flipped!;
    const round = v.roundNo;
    const done = () => {
      if (!this.flipping) return;
      this.flipping = false;
      if (this.v.roundNo !== round) return;
      this.render();
      if (this.v.roundScores && this.overlay.length === 0) {
        if (!this.ctl.online && this.reported !== round) account.reportSoloRound(this.v.winner === this.v.seat);
        this.reported = round;
        this.showRoundOver();
        this.slamRoundOver();
      }
    };
    const who = short(v.names[v.winner]!);
    const img = this.oppRacks.get(p);
    const rack = SEAT[this.rel(p)]!.rack;
    if (!img || !rack) {
      // Your own rack got flipped.
      sfx.slap(true);
      shake(this, 4);
      popText(this, CX, RACK_Y - 18, tr("{0} flipped your rack!", who), PAL.gold, 2, 900);
      this.time.delayedCall(1100, done);
      return;
    }
    // Towards the middle of the table, and which way the board squashes as it tips.
    const [mx, my] = rack.side === "top" ? [0, 1] : rack.side === "left" ? [1, 0] : [-1, 0];
    const axis = rack.side === "top" ? "scaleY" : "scaleX";
    const { x: x0, y: y0 } = img;
    img.setDepth(60);
    this.tweens.add({
      targets: img,
      [axis]: 0,
      x: x0 + mx * 6,
      y: y0 + my * 6,
      duration: 170,
      delay: 120,
      ease: "Cubic.in",
      onComplete: () => {
        img.setTexture(oppRackKey(this, rack.side, v.rackSkins?.[p], true));
        this.tweens.add({ targets: img, [axis]: 0.5, x: x0 + mx * 3, y: y0 + my * 3, duration: 220, ease: "Back.out" });
        sfx.slap(true);
        shake(this, 2.5);
        popText(this, x0 + mx * 40, y0 + my * 30, tr("Flip!"), PAL.gold, 2, 500);
        this.spillTiles(x0, y0, mx, my);
      },
    });
    this.time.delayedCall(1300, done);
  }

  /** A handful of face-down tiles skitter out of a flipped rack towards the middle. */
  private spillTiles(x: number, y: number, mx: number, my: number) {
    for (let k = 0; k < 8; k++) {
      const spread = (k - 3.5) * 9 + (Math.random() - 0.5) * 6;
      const reach = 18 + Math.random() * 26;
      const t = this.add
        .image(x, y, "tile-back")
        .setScale(0.4 * tileScale())
        .setDepth(59)
        .setAngle(Math.random() * 360);
      this.tweens.add({
        targets: t,
        x: x + mx * reach + my * spread,
        y: y + my * reach + mx * spread,
        angle: t.angle + (Math.random() - 0.5) * 300,
        duration: 380 + Math.random() * 160,
        ease: "Cubic.out",
        onComplete: () => this.tweens.add({ targets: t, alpha: 0, duration: 300, delay: 500, onComplete: () => t.destroy() }),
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
    for (const m of this.setMarks.values()) m.destroy();
    this.setMarks.clear();
    this.say(tr("Dealing…"), PAL.gold);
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
    // It would give the indicator away; the redraw after the deal brings it back.
    for (const o of this.okeyHint) o.setVisible(false);

    // Stacks of up to three, round the table, until every rack is full.
    const left = Array.from({ length: PLAYERS }, (_, p) => handSize(v, p));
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
    // Every tile comes off the table stacks in order, starting with the dealer's.
    this.dealTaken = 0;
    this.refreshStacks(0);
    let g = 0;
    stacks.forEach(({ p, n }, k) => {
      const at = k * step;
      for (let j = 0; j < n; j++) {
        const delay = at + j * 22;
        const [sx, sy] = this.stackPoint(Math.min(STACKS - 1, Math.floor(g / 5)));
        const taken = ++g;
        this.time.delayedCall(delay, () => {
          this.dealTaken = Math.max(this.dealTaken, taken);
          this.refreshStacks(this.dealTaken);
        });
        if (p === v.seat) {
          const m = mine[next++];
          if (!m) continue;
          const [x, y] = m.pos;
          m.s.setPosition(sx - TILE_W / 2, sy - TILE_H / 2);
          this.tweens.add({
            targets: m.s, x, y, delay, duration: FLY, ease: "Cubic.out",
            onStart: () => m.s.setVisible(true).setDepth(20 + next),
          });
        } else {
          const rack = SEAT[this.rel(p)]!.rack!;
          const t = this.add.image(sx, sy, "tile-back").setScale(0.6 * tileScale()).setDepth(30).setVisible(false);
          const turn = rack.side === "top" ? 0 : 90;
          this.tweens.add({
            targets: t, x: rack.x, y: rack.y, scale: 0.45 * tileScale(), angle: turn + (j - 1) * 10, delay, duration: FLY, ease: "Cubic.out",
            onStart: () => t.setVisible(true),
            onComplete: () => t.destroy(),
          });
          // Fade out as it lands, so it melts into the rack.
          this.tweens.add({ targets: t, alpha: 0, delay: delay + FLY * 0.6, duration: FLY * 0.4 });
        }
      }
    });

    // Flip everything face up once the last stack lands.
    const flipAt = stacks.length * step + FLY + 40;
    const flip = (img: Phaser.GameObjects.Image, x0: number, face: string, delay: number, done?: () => void) => {
      const half = img.originX === 0 ? TILE_W / 2 : 0;
      const sx = img.scaleX;
      this.tweens.add({
        targets: img, scaleX: 0, x: x0 + half, delay, duration: FLIP / 2, ease: "Sine.in",
        onComplete: () => {
          img.setTexture(face);
          this.tweens.add({ targets: img, scaleX: sx, x: x0, duration: FLIP / 2, ease: "Sine.out", onComplete: done });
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

  // ---------- going pairs ----------

  private canDeclare() {
    const v = this.v;
    return !!v && this.classic && !v.declaredPairs?.[v.seat] && this.myTurn() && !this.dealing;
  }

  /** Before declaring: tr("Go pairs"), lit on your turn. After: tr("Discards"), always on. */
  private updatePairsButton() {
    const b = this.pairsBtn;
    const v = this.v;
    if (!b || !v) return;
    b.setVisible(this.classic && v.phase !== "roundOver");
    if (!this.classic) return;
    if (v.declaredPairs?.[v.seat]) b.setLabel(tr("Discards"), true);
    else b.setLabel(tr("Go pairs"), this.canDeclare());
  }

  private onPairsButton() {
    if (this.v.declaredPairs?.[this.v.seat]) this.openDiscards();
    else if (this.canDeclare()) this.confirmPairs();
  }

  private closeSheet() {
    for (const o of this.sheet) o.destroy();
    this.sheet = [];
    this.sheetKind = null;
  }

  /** Declaring is public and binding, so ask once before telling the table. */
  private confirmPairs() {
    this.closeSheet();
    this.closeGiftPicker();
    this.sheetKind = "confirm";
    const g = this.sheet;
    const D = 150;
    const cx = CX;
    const cy = LANDSCAPE ? Math.round(GAME_H / 2) : MID_Y - 90;
    g.push(this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.45).setDepth(D).setInteractive().on("pointerup", () => this.closeSheet()));
    g.push(this.add.image(cx, cy, panelTexture(this, 264, 150)).setDepth(D + 1).setInteractive());
    g.push(makeLabel(this, cx, cy - 52, tr("Go for seven pairs?"), PAL.gold, 3).setDepth(D + 2));
    const lines = [tr("Everyone at the table will see it."), tr("You can only finish with pairs,"), tr("but you can look through every"), tr("discard pile until the round ends.")];
    lines.forEach((l, i) => g.push(makeLabel(this, cx, cy - 26 + i * 14, l, i === 0 ? PAL.ivory : PAL.white).setDepth(D + 2)));
    g.push(makeButton(this, cx - 62, cy + 50, 112, tr("Not now"), () => this.closeSheet(), true, 2, "black").setDepth(D + 2));
    g.push(
      makeButton(this, cx + 62, cy + 50, 112, tr("Go pairs"), () => {
        this.closeSheet();
        this.ctl.act({ type: "declarePairs" });
      }, true, 2, "red").setDepth(D + 2),
    );
  }

  /**
   * Every discard pile, oldest tile first, one block per player starting with the
   * player you take from. Rebuilt on each update while open.
   */
  private openDiscards() {
    const v = this.v;
    if (!v?.seesDiscards) return this.closeSheet();
    this.closeSheet();
    this.closeGiftPicker();
    this.sheetKind = "discards";
    const g = this.sheet;
    const D = 150;
    // Landscape is short, so players go two by two.
    const cols = LANDSCAPE ? 2 : 1;
    const W = LANDSCAPE ? Math.min(GAME_W - SAFE_LEFT - SAFE_RIGHT - 16, 560) : 272;
    const colW = (W - 24 - (cols - 1) * 12) / cols;
    const k = 1.25;
    const tw = MINI_W * k;
    const th = MINI_H * k;
    const perRow = Math.floor(colW / tw);
    const order = [this.leftOf(v.seat), (v.seat + 2) % PLAYERS, (v.seat + 1) % PLAYERS, v.seat];
    const blockH = (p: number) => 16 + Math.max(1, Math.ceil(v.discards[p]!.length / perRow)) * (th + 2) + 6;
    const lines: number[][] = [];
    for (let i = 0; i < order.length; i += cols) lines.push(order.slice(i, i + cols));
    const lineH = lines.map((l) => Math.max(...l.map(blockH)));
    const H = 44 + lineH.reduce((a, b) => a + b, 0) + 40;
    const cx = CX;
    const cy = Math.round(GAME_H / 2 - (LANDSCAPE ? 0 : 20));
    g.push(this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.45).setDepth(D).setInteractive().on("pointerup", () => this.closeSheet()));
    g.push(this.add.image(cx, cy, panelTexture(this, Math.round(W), Math.round(H))).setDepth(D + 1).setInteractive());
    g.push(makeLabel(this, cx, cy - H / 2 + 20, tr("Discards"), PAL.gold, 3).setDepth(D + 2));
    let y = cy - H / 2 + 40;
    lines.forEach((line, li) => {
      line.forEach((p, ci) => {
        const left = cx - W / 2 + 12 + ci * (colW + 12);
        const who = p === v.seat ? tr("You") : short(v.names[p]!);
        const title = p === this.leftOf(v.seat) ? tr("{0} (you take from)", who) : who;
        g.push(makeLabel(this, left, y + 6, title, p === v.seat ? PAL.gold : PAL.white).setOrigin(0, 0.5).setDepth(D + 2));
        const pile = v.discards[p]!;
        if (!pile.length) g.push(makeLabel(this, left, y + 16 + th / 2, tr("Nothing yet"), PAL.hint, 1).setOrigin(0, 0.5).setDepth(D + 2));
        pile.forEach((t, i) => {
          const x = left + (i % perRow) * tw;
          const ty = y + 16 + Math.floor(i / perRow) * (th + 2);
          g.push(this.add.image(x, ty, tileKey(t.color, t.value, t.falseJoker, true)).setOrigin(0).setScale(k * tileScale()).setDepth(D + 2));
        });
      });
      y += lineH[li]!;
    });
    g.push(makeButton(this, cx, cy + H / 2 - 22, 112, tr("Close"), () => this.closeSheet(), true, 2, "black").setDepth(D + 2));
  }

  private picker: Phaser.GameObjects.GameObject[] = [];
  /** Names this player already reported in this game, so the button says so. */
  private reportedNames = new Set<string>();

  private closeGiftPicker() {
    for (const o of this.picker) o.destroy();
    this.picker = [];
  }

  private openGiftPicker(to: number) {
    this.closeGiftPicker();
    const g = this.picker;
    const D = 150;
    const cx = CX;
    const cy = LANDSCAPE ? Math.round(GAME_H / 2) : 210;
    g.push(this.add.rectangle(cx, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.35).setDepth(D).setInteractive().on("pointerup", () => this.closeGiftPicker()));
    // Taller than the gifts need: the bottom row holds Report and Hide for the player's nickname.
    g.push(this.add.image(cx, cy + 20, panelTexture(this, 264, 176)).setDepth(D + 1).setInteractive());
    g.push(makeLabel(this, cx, cy - 50, tr("Gift to {0}", short(this.v.names[to]!)), PAL.gold).setDepth(D + 2));
    const GAP = 256 / GIFTS.length;
    GIFTS.forEach((gift, i) => {
      const x = cx + (i - (GIFTS.length - 1) / 2) * GAP;
      const afford = account.profile.coins >= gift.price;
      const icon = this.add.image(x, cy - 16, `gift:${gift.id}`).setDepth(D + 2).setAlpha(afford ? 1 : 0.4);
      // Every gift is as tall as the others, whatever its texture size.
      const k = 36 / icon.height;
      icon.setScale(k);
      g.push(icon);
      g.push(makeLabel(this, x, cy + 12, tr(gift.name), PAL.white).setDepth(D + 2));
      g.push(this.add.image(x - 12, cy + 28, "coin").setScale(2).setDepth(D + 2));
      g.push(makeLabel(this, x + 6, cy + 28, `${gift.price}`, afford ? PAL.gold : "#c9b09a").setDepth(D + 2));
      icon.setInteractive({
        hitArea: new Phaser.Geom.Rectangle((icon.width - GAP / k) / 2, -12 / k, GAP / k, 84 / k),
        hitAreaCallback: Phaser.Geom.Rectangle.Contains,
        useHandCursor: true,
      }).on("pointerup", () => {
        if (!afford) return this.say(tr("Not enough coins"), PAL.danger, true);
        (this.ctl as OnlineController).gift(to, gift.id);
        this.closeGiftPicker();
      });
    });
    g.push(makeLabel(this, cx, cy + 52, tr("You have {0}", account.profile.coins), PAL.hint).setDepth(D + 2));
    const name = this.v.names[to]!;
    const bot = this.v.bots[to];
    const reported = this.reportedNames.has(name);
    g.push(
      makeButton(this, cx - 62, cy + 84, 116, reported ? tr("Reported") : tr("Report name"), () => {
        (this.ctl as OnlineController).report(to);
        this.closeGiftPicker();
      }, !bot && !reported).setDepth(D + 2),
    );
    g.push(
      makeButton(this, cx + 62, cy + 84, 116, isHidden(name) ? tr("Show name") : tr("Hide name"), () => {
        setHidden(name, !isHidden(name));
        this.closeGiftPicker();
        this.render();
      }).setDepth(D + 2),
    );
  }

  /** Where a seat sits on screen, for gift flights. */
  private seatPoint(p: number): [number, number] {
    const d = this.rel(p);
    if (d === 0) return [UI.me[0]!, UI.me[1]!];
    const [x, y] = SEAT[d]!.badge;
    return [x, y];
  }

  private playGift(from: number, to: number, giftId: string) {
    const [x1, y1] = this.seatPoint(from);
    const hookah = giftId === "hookah";
    if (hookah) this.hookahFlying.add(to);
    const [x2, y2] = hookah ? this.hookahSpot(to) : this.seatPoint(to);
    const s = this.add.image(x1, y1, `gift:${giftId}`).setScale(hookah ? this.hookahScale(to) : 2).setDepth(180);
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
        if (hookah) {
          s.destroy();
          this.hookahFlying.delete(to);
          this.syncHookahs();
          if (this.rel(to) === 0) this.say(tr("Tap your hookah to smoke"), PAL.gold, true);
        } else this.tweens.add({ targets: s, scale: 4, alpha: 0, duration: 500, delay: 900, onComplete: () => s.destroy() });
        const lbl = makeLabel(this, Phaser.Math.Clamp(x2, 70, GAME_W - 70), y2 - 30, `${short(this.v.names[from]!)}: ${tr(name)}`, PAL.gold).setDepth(181);
        this.tweens.add({ targets: lbl, y: y2 - 34, alpha: 0, duration: 1800, delay: 600, onComplete: () => lbl.destroy() });
      },
    });
  }

  // ---------- hookahs ----------

  /** Hookahs standing at the table, by seat. */
  private hookahs = new Map<number, Phaser.GameObjects.Image>();
  /** Seats whose hookah is still flying over to them. */
  private hookahFlying = new Set<number>();
  /** Puffs left on yours. */
  private puffsLeft: Phaser.GameObjects.Image | null = null;

  private hookahScale(p: number) {
    return this.rel(p) === 0 ? 2 : 1;
  }

  /** Beside your rack, or by another player's badge: beside the top one, clear of their rack, and below the others. */
  private hookahSpot(p: number): [number, number] {
    const d = this.rel(p);
    if (d === 0) return [UI.hookah[0]!, UI.hookah[1]!];
    const [x, y] = SEAT[d]!.badge;
    if (d === 2) return [x + (LANDSCAPE ? -1 : 1) * (BADGE_W / 2 + 14), y];
    return LANDSCAPE ? [x + (d === 1 ? -1 : 1) * (BADGE_W / 2 + 14), y] : [x, y + BADGE_H / 2 + FACE * faceScale() + 16];
  }

  /** A player's portrait: left of the top badge, under the side ones. */
  private facePoint(p: number): [number, number] {
    const d = this.rel(p);
    const [x, y] = SEAT[d]!.badge;
    if (d === 2) return LANDSCAPE ? [x, y + BADGE_H / 2 + FACE / 2 + 2] : [x - BADGE_W / 2 - (FACE * faceScale()) / 2 - 2, y];
    return [x, y + BADGE_H / 2 + (FACE * faceScale()) / 2 + 1];
  }

  /** Stand a hookah by everyone who has one, and clear away the finished ones. */
  private syncHookahs() {
    for (let p = 0; p < PLAYERS; p++) {
      const left = this.v.hookahs?.[p] ?? 0;
      const img = this.hookahs.get(p);
      if (left > 0 && !img && !this.hookahFlying.has(p)) {
        const mine = this.rel(p) === 0;
        const h = this.add.image(...this.hookahSpot(p), "gift:hookah").setScale(this.hookahScale(p)).setDepth(mine ? 1 : 8);
        this.hookahs.set(p, h);
        if (mine) {
          h.setInteractive({ useHandCursor: true, hitArea: new Phaser.Geom.Rectangle(-3, -3, HOOKAH_W + 6, HOOKAH_H + 6), hitAreaCallback: Phaser.Geom.Rectangle.Contains });
          h.on("pointerdown", () => (this.ctl as OnlineController).puff());
        }
      } else if (left === 0 && img) {
        this.hookahs.delete(p);
        img.disableInteractive();
        // Let the last puff finish first.
        this.tweens.add({ targets: img, alpha: 0, duration: 400, delay: 1800, onComplete: () => img.destroy() });
      }
    }
    this.puffsLeft?.destroy();
    this.puffsLeft = null;
    if (!this.hookahs.has(this.v.seat)) return;
    const [x, y] = this.hookahSpot(this.v.seat);
    this.puffsLeft = makeLabel(this, x - 24, y + 16, `${this.v.hookahs[this.v.seat]}`, PAL.gold, 1);
  }

  private onPuff(from: number) {
    const img = this.hookahs.get(from);
    if (img) this.puff(img, this.rel(from) === 0);
    this.syncHookahs();
  }

  /** The coal lights up while the water bubbles, then smoke leaves the mouthpiece. */
  private puff(img: Phaser.GameObjects.Image, mine: boolean) {
    sfx.bubble(mine);
    img.setTexture("gift:hookah-lit");
    this.time.delayedCall(1100, () => img.active && img.setTexture("gift:hookah"));
    smoke(this, img.x + (HOOKAH_W / 2 - 1.5) * img.scale, img.y - (HOOKAH_H / 2 - 4) * img.scale, mine ? 1 : 0.8, 750);
  }

  // ---------- round over ----------

  private showRoundOver() {
    const v = this.v;
    const scores = v.roundScores!;
    const g = this.overlay;
    const D = 200;
    g.push(this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x1b1424, 0.55).setDepth(D).setInteractive());
    const tall = this.classic && !!v.finish;
    // A board like your rack; the winning hand stands on its shelf.
    const H = tall ? 262 : 220;
    const midY = tall ? 253 : 236;
    const SHELF = 204;
    g.push(this.add.image(144, midY, boardKey(this, 276, H, tall ? [SHELF - (midY - H / 2)] : [])).setDepth(D + 1));
    const title = v.winner < 0 ? tr("Pile empty") : v.winner === v.seat ? tr("You win!") : tr("{0} wins", short(v.names[v.winner]!));
    g.push(makeLabel(this, 144, 150, title, PAL.gold, 3).setDepth(D + 2));
    // Classic: show how the winner went out, with their hand.
    const f = this.classic ? v.finish : null;
    const dy = f ? 34 : 0;
    if (f) {
      const how = f.pairs && f.okey ? tr("Pairs + okey ×4") : f.pairs ? tr("Seven pairs ×2") : f.okey ? tr("Okey finish ×2") : tr("Hand complete");
      g.push(makeLabel(this, 144, 171, how, PAL.ivory).setDepth(D + 2));
      const gap = 4;
      const w = f.groups.reduce((s, gr) => s + gr.length * MINI_W, 0) + gap * (f.groups.length - 1);
      const k = Math.min(1.2, 256 / w);
      const top = SHELF - MINI_H * k;
      let x = 144 - (w * k) / 2;
      for (const gr of f.groups) {
        for (const t of gr) {
          g.push(this.add.image(x, top, tileKey(t.color, t.value, t.falseJoker, true)).setOrigin(0).setScale(k * tileScale()).setDepth(D + 2));
          // Star the okeys, or a red 8 standing in for a 12 looks like a mistake.
          if (isWild(t, v.okey)) g.push(this.add.image(x + (MINI_W * k) / 2, top - 1, "okey-mark").setDepth(D + 3));
          x += MINI_W * k;
        }
        x += gap * k;
      }
    }
    g.push(recess(this, 144, 227 + dy, 264, 106).setDepth(D + 1));
    g.push(this.add.rectangle(144, 205 + dy + v.seat * 20, 264, 20, 0xf2c14e, 0.18).setDepth(D + 1));
    const cols = [22, 172, 244];
    g.push(makeLabel(this, cols[0]!, 185 + dy, tr("Player"), PAL.hint).setOrigin(0, 0.5).setDepth(D + 2));
    g.push(makeLabel(this, cols[1]!, 185 + dy, tr("Round"), PAL.hint).setDepth(D + 2));
    g.push(makeLabel(this, cols[2]!, 185 + dy, tr("Total"), PAL.hint).setDepth(D + 2));
    for (let p = 0; p < PLAYERS; p++) {
      const y = 205 + dy + p * 20;
      const col = p === v.seat ? PAL.gold : PAL.white;
      g.push(makeLabel(this, cols[0]!, y, short(v.names[p]!), col).setOrigin(0, 0.5).setDepth(D + 2));
      g.push(makeLabel(this, cols[1]!, y, `${scores[p]}`, col).setDepth(D + 2));
      g.push(makeLabel(this, cols[2]!, y, `${v.totals[p]}`, col).setDepth(D + 2));
    }
    let note = this.ctl.online ? "Next round soon" : "Lowest total leads";
    let next = tr("Next round");
    if (this.classic) {
      const best = Math.max(...v.totals);
      const leaders = v.totals.flatMap((t, p) => (t === best ? [p] : []));
      const who = leaders.map((p) => (p === v.seat ? tr("You") : short(v.names[p]!)));
      const result =
        leaders.length > 1 ? tr("Game over: tie, {0}", who.join(", ")) : leaders[0] === v.seat ? tr("Game over: you win") : tr("Game over: {0} wins", who[0]!);
      note = v.gameOver ? result : tr("Game ends at 0 points");
      if (v.gameOver) next = tr("New game");
    }
    g.push(makeLabel(this, 144, 291 + dy, note, v.gameOver ? PAL.gold : PAL.hint).setDepth(D + 2));
    // Laid out for portrait; in landscape the panel moves to the middle of the screen.
    const ox = CX - 144;
    const oy = LANDSCAPE ? Math.round(GAME_H / 2) - midY : TOP + Math.round(EXTRA_H / 2);
    for (const o of g.slice(1)) {
      const t = o as unknown as Phaser.GameObjects.Components.Transform;
      t.x += ox;
      t.y += oy;
    }
    this.nextLabel = next;
    this.nextBtn = makeButton(this, 144 + ox, 319 + dy + oy, 190, next, () => {
      this.askedNext = true;
      this.ctl.nextRound();
      this.updateNextButton();
    }, true, 2, "red").setDepth(D + 2) as ReturnType<typeof makeButton>;
    g.push(this.nextBtn);
    this.rewardAt = [144 + ox, midY + H / 2 + oy + 15];
    this.updateNextButton();
    // After the board has landed.
    this.time.delayedCall(450, () => this.showReward());
  }

  private nextLabel = "";
  private rewardAt: [number, number] = [0, 0];

  /** Online the button counts down to the next round, then shows who is still looking at the scores. */
  private updateNextButton() {
    const v = this.v;
    if (!this.nextBtn?.active || v?.phase !== "roundOver" || !this.ctl.online) return;
    const secs = v.turnDeadline ? Math.max(0, Math.ceil((v.turnDeadline - Date.now()) / 1000)) : null;
    const tail = secs === null ? "" : ` · ${tr("{0}s", secs)}`;
    if (!this.askedNext && !v.ready?.[v.seat]) return this.nextBtn.setLabel(this.nextLabel + tail, true);
    const people = v.names.flatMap((_, p) => (!v.bots[p] && v.connected[p] ? [p] : []));
    const ready = people.filter((p) => v.ready?.[p] || p === v.seat).length;
    this.nextBtn.setLabel(tr("Ready {0}/{1}", ready, people.length) + tail, false);
  }

  /** What the round earned, on a plate under the board once the server has counted it. */
  private showReward() {
    const r = account.reward;
    if (!r || this.rewardShown || !this.nextBtn?.active || this.v?.phase !== "roundOver") return;
    this.rewardShown = true;
    const D = 202;
    const [x, y] = this.rewardAt;
    const keep = (o: Phaser.GameObjects.Image, delay: number) => {
      this.overlay.push(o);
      popIn(this, o, delay, 0.4);
    };
    const text = `+${r.coins}    +${r.xp} XP` + (r.level ? `  ·  ${tr("Level {0}", r.level)}!` : "");
    const w = labelWidth(text) + 40;
    keep(this.add.image(x, y, panelTexture(this, w, 24, "#2a1a1e")).setDepth(D), 300);
    keep(this.add.image(x - w / 2 + 14, y - 1, "coin").setScale(2).setDepth(D + 1), 340);
    keep(makeLabel(this, x + 8, y - 1, text, PAL.gold).setDepth(D + 1), 340);
    if (r.level) this.time.delayedCall(500, () => (sfx.score(true), burst(this, x, y, [0xf2c14e, 0xfffaf0, 0xe0803a], 14, 90)));
    // Landscape has no room left for a second line.
    if (r.unlocked.length && !LANDSCAPE) {
      const s = tr("New in the shop: {0}", r.unlocked.map((c) => tr(c.name)).join(", "));
      keep(makeLabel(this, x, y + 24, s, PAL.ivory, labelWidth(s) > GAME_W - 8 ? 1 : 2).setDepth(D + 1), 500);
    }
  }
}

/** Nothing has happened yet this round, so the deal is worth showing. */
function freshDeal(v: TableView): boolean {
  return (
    v.phase !== "roundOver" &&
    v.current === v.dealer &&
    v.tableMelds.length === 0 &&
    v.discards.every((d) => d.length === 0) &&
    handSize(v, v.dealer) === handSize(v, (v.dealer + 1) % PLAYERS) + 1
  );
}
