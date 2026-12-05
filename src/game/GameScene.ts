import Phaser from "phaser";
import { playAiTurn } from "../core/ai";
import { bestMelds, bestPairs } from "../core/analyze";
import { isPair, meldValue } from "../core/meld";
import { OPEN_PAIRS, OPEN_THRESHOLD, Okey101Round, PLAYERS, Result } from "../core/okey101";
import { Tile, faceOf, isWild } from "../core/tile";
import { PAL } from "./palette";
import { GAME_W, MINI_H, MINI_W, TILE_H, TILE_W, labelTexture, panelTexture, tileKey } from "./textures";
import { makeButton, makeLabel } from "./ui";

const HUMAN = 0;
const SLOTS = 15;
const ROWS = 2;
const RACK_X = 2;
const RACK_Y = 382;
const SLOT_X0 = RACK_X + 6;
const SLOT_DX = 18;
const ROW_Y = [RACK_Y + 6, RACK_Y + 33];
const TABLE = { x: 40, y: 72, w: 208, h: 240 };
const NAMES = ["YOU", "BOT 1", "BOT 2", "BOT 3"];
const AI_DELAY = 650;

/** Where each player's badge and discard pile sit. Turn order runs counter-clockwise. */
const SEAT = [
  { badge: [144, 0], discard: [262, 350] },
  { badge: [266, 236], discard: [266, 150] },
  { badge: [144, 30], discard: [62, 30] },
  { badge: [22, 236], discard: [26, 350] },
] as const;

type TileSprite = Phaser.GameObjects.Image & { tile: Tile };

export class GameScene extends Phaser.Scene {
  private round!: Okey101Round;
  private roundNo = 1;
  private dealer = HUMAN;
  private totals = [0, 0, 0, 0];
  /** Rack layout: ROWS * SLOTS cells, each a tile or null. */
  private slots: (Tile | null)[] = [];
  private sprites = new Map<number, TileSprite>();
  private dynamic: Phaser.GameObjects.GameObject[] = [];
  private openBtn!: ReturnType<typeof makeButton>;
  private status!: Phaser.GameObjects.Image;
  private busy = false;
  private meldBounds: { x: number; y: number; w: number; h: number }[] = [];

  constructor() {
    super("game");
  }

  create() {
    this.add.image(0, 0, "table").setOrigin(0);
    this.add.image(RACK_X, RACK_Y, "rack").setOrigin(0);
    makeButton(this, 22, 10, 36, "MENU", () => this.scene.start("menu"));
    makeButton(this, 44, 470, 80, "SORT", () => this.autoSort("melds"));
    makeButton(this, 128, 470, 80, "PAIRS", () => this.autoSort("pairs"));
    this.openBtn = makeButton(this, 226, 470, 112, "OPEN 0", () => this.onOpenOrLay(), false);
    this.status = this.add.image(GAME_W / 2, 498, labelTexture(this, " "));

    // Tap the pile to draw.
    const pile = this.add.image(122, 350, "tile-back").setInteractive({ useHandCursor: true });
    pile.on("pointerup", () => this.humanDrawPile());

    this.input.on("dragstart", (_p: Phaser.Input.Pointer, obj: TileSprite) => {
      obj.setDepth(100);
      obj.setData("from", [obj.x, obj.y]);
    });
    this.input.on("drag", (_p: Phaser.Input.Pointer, obj: TileSprite, x: number, y: number) => obj.setPosition(x, y));
    this.input.on("dragend", (_p: Phaser.Input.Pointer, obj: TileSprite) => this.onDrop(obj));

    this.startRound();
  }

  // ---------- round flow ----------

  private startRound() {
    this.round = new Okey101Round(this.dealer);
    for (const s of this.sprites.values()) s.destroy();
    this.sprites.clear();
    this.slots = Array(SLOTS * ROWS).fill(null);
    this.round.racks[HUMAN]!.forEach((t, i) => (this.slots[i] = t));
    this.autoSort("melds");
    this.render();
    this.continueTurns();
  }

  /** Run bots until it's the human's turn or the round ends. */
  private continueTurns() {
    const r = this.round;
    if (r.phase === "roundOver") return this.showRoundOver();
    if (r.current === HUMAN) {
      this.busy = false;
      this.render();
      return;
    }
    this.busy = true;
    this.render();
    this.time.delayedCall(AI_DELAY, () => {
      const p = r.current;
      playAiTurn(r, p);
      this.flashDiscard(p);
      this.continueTurns();
    });
  }

  private humanDrawPile() {
    const r = this.round;
    if (this.busy || r.current !== HUMAN || r.phase !== "draw") return;
    if (!r.drawFromPile(HUMAN).ok) return this.continueTurns();
    this.syncRack();
    this.render();
  }

  private humanTakeDiscard() {
    const r = this.round;
    if (this.busy || r.current !== HUMAN) return;
    if (r.phase === "draw" && r.drawFromDiscard(HUMAN).ok) {
      this.syncRack();
      this.say("USE THAT TILE ON THE TABLE THIS TURN", PAL.gold);
      this.render(false);
    } else if (r.mustPlay) {
      r.undoDiscardTake(HUMAN);
      this.syncRack();
      this.render();
    }
  }

  private onOpenOrLay() {
    const r = this.round;
    if (this.busy || r.current !== HUMAN || r.phase !== "discard") return;
    const { melds, pairs } = this.rackGroups();
    let res: Result;
    const none = (e: string): Result => ({ ok: false, error: e });
    if (!r.opened[HUMAN]) {
      const meldTotal = melds.reduce((s, m) => s + meldValue(m, r.okey), 0);
      res = meldTotal >= OPEN_THRESHOLD ? r.open(HUMAN, melds) : r.open(HUMAN, pairs);
    } else if (r.openedWithPairs[HUMAN]) {
      res = none("no pairs to lay");
      for (const p of pairs) res = r.playMeld(HUMAN, p);
    } else {
      res = none("no melds to lay");
      for (const m of melds) res = r.playMeld(HUMAN, m);
    }
    if (!res.ok) this.say(res.error.toUpperCase(), PAL.danger);
    this.syncRack();
    this.render(res.ok);
  }

  private onDrop(obj: TileSprite) {
    const r = this.round;
    const t = obj.tile;
    const cx = obj.x + TILE_W / 2;
    const cy = obj.y + TILE_H / 2;
    obj.setDepth(10);
    const myTurn = !this.busy && r.current === HUMAN && r.phase === "discard";

    // Discard zone.
    const [dx, dy] = SEAT[HUMAN].discard;
    if (Math.abs(cx - dx) < 18 && Math.abs(cy - dy) < 20) {
      if (myTurn) {
        const res = r.discard(HUMAN, t);
        if (res.ok) {
          this.syncRack();
          this.render();
          this.continueTurns();
          return;
        }
        this.say(res.error.toUpperCase(), PAL.danger);
      } else this.say(r.phase === "draw" && r.current === HUMAN ? "DRAW A TILE FIRST" : "WAIT FOR YOUR TURN", PAL.danger);
      return this.layoutRack();
    }

    // Lay off onto a table meld.
    const mi = this.meldBounds.findIndex((b) => cx >= b.x - 4 && cx <= b.x + b.w + 4 && cy >= b.y - 4 && cy <= b.y + b.h + 4);
    if (mi >= 0 && myTurn) {
      const b = this.meldBounds[mi]!;
      const preferEnd = cx > b.x + b.w / 2;
      let res = r.addToMeld(HUMAN, t, mi, preferEnd);
      if (!res.ok) res = r.addToMeld(HUMAN, t, mi, !preferEnd);
      if (!res.ok) this.say(r.opened[HUMAN] ? res.error.toUpperCase() : "OPEN FIRST", PAL.danger);
      this.syncRack();
      return this.render(res.ok);
    }

    // Move within the rack.
    const row = cy < (ROW_Y[0]! + ROW_Y[1]! + TILE_H) / 2 ? 0 : 1;
    const col = Phaser.Math.Clamp(Math.round((obj.x - SLOT_X0) / SLOT_DX), 0, SLOTS - 1);
    if (cy > RACK_Y - 20) {
      const to = row * SLOTS + col;
      const from = this.slots.indexOf(t);
      if (from >= 0 && to !== from) {
        this.slots[from] = this.slots[to] ?? null;
        this.slots[to] = t;
      }
    }
    this.layoutRack();
    this.updateOpenButton();
  }

  // ---------- rack ----------

  /** Keep slots in step with the round's rack: drop missing tiles, add new ones. */
  private syncRack() {
    const rack = this.round.racks[HUMAN]!;
    this.slots = this.slots.map((t) => (t && rack.includes(t) ? t : null));
    for (const t of rack) {
      if (this.slots.includes(t)) continue;
      // New tile: first empty slot from the right end of the bottom row.
      let i = this.slots.lastIndexOf(null);
      if (i < 0) i = 0;
      this.slots[i] = t;
    }
  }

  /** Groups of adjacent tiles in a rack row, separated by gaps. */
  private rackGroups() {
    const r = this.round;
    const groups: Tile[][] = [];
    for (let row = 0; row < ROWS; row++) {
      let cur: Tile[] = [];
      for (let c = 0; c <= SLOTS; c++) {
        const t = c < SLOTS ? this.slots[row * SLOTS + c] : null;
        if (t) cur.push(t);
        else if (cur.length) {
          groups.push(cur);
          cur = [];
        }
      }
    }
    const melds = groups.filter((g) => g.length >= 3 && meldValue(g, r.okey) >= 0);
    const pairs = groups.filter((g) => g.length === 2 && isPair(g, r.okey));
    return { melds, pairs };
  }

  private autoSort(kind: "melds" | "pairs") {
    const r = this.round;
    const rack = r.racks[HUMAN]!;
    const groups: Tile[][] = [];
    let rest: Tile[];
    if (kind === "melds") {
      const plan = bestMelds(rack, r.okey);
      groups.push(...plan.melds);
      rest = plan.leftovers;
    } else {
      const pairs = bestPairs(rack, r.okey);
      groups.push(...pairs);
      const used = new Set(pairs.flat());
      rest = rack.filter((t) => !used.has(t));
    }
    rest.sort((a, b) => {
      const fa = faceOf(a, r.okey);
      const fb = faceOf(b, r.okey);
      return fa.color - fb.color || fa.value - fb.value;
    });
    // Pack groups with one-slot gaps; spill leftovers after.
    const slots: (Tile | null)[] = Array(SLOTS * ROWS).fill(null);
    let row = 0;
    let col = 0;
    const place = (g: Tile[], gap: boolean) => {
      if (col + g.length > SLOTS) {
        row++;
        col = 0;
      }
      for (const t of g) {
        if (row >= ROWS) {
          const free = slots.indexOf(null);
          slots[free] = t;
          continue;
        }
        slots[row * SLOTS + col++] = t;
        if (col >= SLOTS) {
          row++;
          col = 0;
        }
      }
      if (gap && col > 0) col++;
    };
    for (const g of groups) place(g, true);
    // Leftovers grouped by color.
    for (let c = 0; c < 4; c++) {
      const g = rest.filter((t) => faceOf(t, r.okey).color === c && !isWild(t, r.okey));
      if (g.length) place(g, false);
    }
    const wilds = rest.filter((t) => isWild(t, r.okey));
    if (wilds.length) place(wilds, false);
    this.slots = slots;
    this.layoutRack();
    this.updateOpenButton();
  }

  private slotPos(i: number): [number, number] {
    return [SLOT_X0 + (i % SLOTS) * SLOT_DX, ROW_Y[Math.floor(i / SLOTS)]!];
  }

  private layoutRack() {
    const r = this.round;
    const live = new Set<number>();
    this.slots.forEach((t, i) => {
      if (!t) return;
      live.add(t.id);
      let s = this.sprites.get(t.id);
      const [x, y] = this.slotPos(i);
      if (!s) {
        s = this.add.image(x, y - 12, tileKey(t.color, t.value, t.falseJoker)).setOrigin(0) as TileSprite;
        s.tile = t;
        s.setInteractive({ draggable: true, useHandCursor: true });
        this.sprites.set(t.id, s);
        if (isWild(t, r.okey)) {
          const mark = this.add.image(0, 0, "okey-mark").setOrigin(0).setDepth(11);
          s.setData("mark", mark);
        }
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
    const mark = s.getData("mark") as Phaser.GameObjects.Image | undefined;
    mark?.setPosition(s.x + TILE_W - 5, s.y + 1);
  }

  private updateOpenButton() {
    const r = this.round;
    if (!r) return;
    const myTurn = !this.busy && r.current === HUMAN && r.phase === "discard";
    const { melds, pairs } = this.rackGroups();
    if (!r.opened[HUMAN]) {
      const total = melds.reduce((s, m) => s + meldValue(m, r.okey), 0);
      const canPairs = pairs.length >= OPEN_PAIRS;
      const label = canPairs && total < OPEN_THRESHOLD ? `OPEN ${pairs.length} PAIRS` : `OPEN ${total}`;
      this.openBtn.setLabel(label, myTurn && (total >= OPEN_THRESHOLD || canPairs));
    } else {
      const n = r.openedWithPairs[HUMAN] ? pairs.length : melds.length;
      this.openBtn.setLabel(`LAY ${n}`, myTurn && n > 0);
    }
  }

  // ---------- table rendering ----------

  private render(clearStatus = true) {
    for (const o of this.dynamic) o.destroy();
    this.dynamic = [];
    const r = this.round;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.dynamic.push(o), o);

    // Round header and score totals.
    add(makeLabel(this, 70, 10, `ROUND ${this.roundNo}`, PAL.ivory).setOrigin(0, 0.5));

    // Player badges.
    for (let p = 0; p < PLAYERS; p++) {
      if (p === HUMAN) continue;
      const [bx, by] = SEAT[p]!.badge;
      const turn = r.current === p && r.phase !== "roundOver";
      add(this.add.image(bx, by + 12, panelTexture(this, 42, 30, turn ? "#b0702a" : "#4a3a5a")));
      add(makeLabel(this, bx, by + 5, NAMES[p]!, turn ? PAL.gold : PAL.ivory));
      add(makeLabel(this, bx, by + 13, `${r.racks[p]!.length} TILES`, PAL.ivoryShade));
      add(makeLabel(this, bx, by + 21, r.opened[p] ? "OPEN" : `PTS ${this.totals[p]}`, r.opened[p] ? PAL.gold : PAL.ivoryShade));
    }
    add(makeLabel(this, 220, 10, `SCORE ${this.totals[HUMAN]}`, PAL.gold).setOrigin(0, 0.5));

    // Discard piles: top tile of each.
    for (let p = 0; p < PLAYERS; p++) {
      const [x, y] = SEAT[p]!.discard;
      const pile = r.discards[p]!;
      const top = pile.at(-1);
      add(this.add.rectangle(x, y, TILE_W + 4, TILE_H + 4, 0x000000, 0.18));
      if (top) {
        const img = add(this.add.image(x, y, tileKey(top.color, top.value, top.falseJoker)));
        if (p === r.leftOf(HUMAN)) {
          img.setInteractive({ useHandCursor: true });
          img.on("pointerup", () => this.humanTakeDiscard());
        }
      }
      if (pile.length > 1) add(makeLabel(this, x, y + 17, `${pile.length}`, PAL.ivoryShade));
    }
    add(makeLabel(this, SEAT[HUMAN].discard[0], SEAT[HUMAN].discard[1] - 17, "DROP", PAL.feltHi));

    // Pile count and indicator.
    add(makeLabel(this, 122, 367, `${r.pile.length}`, PAL.ivory));
    add(this.add.image(166, 350, tileKey(r.indicator.color, r.indicator.value, false)));
    add(makeLabel(this, 166, 367, "OKEY +1", PAL.gold));

    // Table melds, flowed left to right.
    this.meldBounds = [];
    let x = TABLE.x;
    let y = TABLE.y;
    r.tableMelds.forEach((m) => {
      const w = m.tiles.length * MINI_W;
      if (x + w > TABLE.x + TABLE.w) {
        x = TABLE.x;
        y += MINI_H + 4;
      }
      m.tiles.forEach((t, i) => add(this.add.image(x + i * MINI_W, y, tileKey(t.color, t.value, t.falseJoker, true)).setOrigin(0)));
      add(this.add.rectangle(x + w / 2, y + MINI_H + 1, w - 2, 1, [0xf6ecd2, 0xd93a32, 0x2f6fd6, 0xe09a12][m.owner]!, 0.8));
      this.meldBounds.push({ x, y, w, h: MINI_H });
      x += w + 6;
    });

    // Status line.
    if (clearStatus) {
      let msg = "";
      if (r.phase === "roundOver") msg = "ROUND OVER";
      else if (r.current !== HUMAN) msg = `${NAMES[r.current]} IS PLAYING...`;
      else if (r.phase === "draw") msg = "TAP THE PILE OR LEFT DISCARD";
      else if (r.mustPlay) msg = "USE THE TAKEN TILE, OR TAP ITS PILE";
      else msg = "DRAG A TILE TO DROP TO DISCARD";
      this.say(msg, r.current === HUMAN ? PAL.gold : PAL.ivory);
    }
    this.layoutRack();
    this.updateOpenButton();
  }

  private say(msg: string, color: string = PAL.ivory) {
    this.status.setTexture(labelTexture(this, msg, color));
  }

  private flashDiscard(p: number) {
    const [x, y] = SEAT[p]!.discard;
    const ring = this.add.rectangle(x, y, TILE_W + 6, TILE_H + 6).setStrokeStyle(1, 0xf2c14e).setDepth(50);
    this.tweens.add({ targets: ring, alpha: 0, duration: 500, onComplete: () => ring.destroy() });
  }

  // ---------- round over ----------

  private showRoundOver() {
    this.busy = true;
    const r = this.round;
    const scores = r.scores();
    scores.forEach((s, p) => (this.totals[p]! += s));
    this.render();
    const g: Phaser.GameObjects.GameObject[] = [];
    g.push(this.add.rectangle(GAME_W / 2, 256, GAME_W, 512, 0x1b1424, 0.55).setDepth(200).setInteractive());
    g.push(this.add.image(GAME_W / 2, 230, panelTexture(this, 200, 170)).setDepth(201));
    const title = r.winner < 0 ? "PILE EMPTY" : r.winner === HUMAN ? "YOU WIN!" : `${NAMES[r.winner]} WINS`;
    g.push(makeLabel(this, GAME_W / 2, 164, title, PAL.gold, 2).setDepth(202));
    g.push(makeLabel(this, GAME_W / 2 - 50, 190, "PLAYER", PAL.ivoryShade).setDepth(202));
    g.push(makeLabel(this, GAME_W / 2 + 20, 190, "ROUND", PAL.ivoryShade).setDepth(202));
    g.push(makeLabel(this, GAME_W / 2 + 64, 190, "TOTAL", PAL.ivoryShade).setDepth(202));
    for (let p = 0; p < PLAYERS; p++) {
      const y = 206 + p * 14;
      const col = p === HUMAN ? PAL.gold : PAL.ivory;
      g.push(makeLabel(this, GAME_W / 2 - 50, y, NAMES[p]!, col).setDepth(202));
      g.push(makeLabel(this, GAME_W / 2 + 20, y, `${scores[p]}`, col).setDepth(202));
      g.push(makeLabel(this, GAME_W / 2 + 64, y, `${this.totals[p]}`, col).setDepth(202));
    }
    g.push(makeLabel(this, GAME_W / 2, 268, "LOWEST TOTAL LEADS", PAL.ivoryShade).setDepth(202));
    g.push(
      makeButton(this, GAME_W / 2, 292, 120, "NEXT ROUND", () => {
        for (const o of g) o.destroy();
        this.roundNo++;
        this.dealer = (this.dealer + 1) % PLAYERS;
        this.startRound();
      }).setDepth(202),
    );
  }
}
