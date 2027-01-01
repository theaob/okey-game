import { describe, expect, it } from "vitest";
import { bestMelds } from "./analyze";
import { ClassicRound, finishingDiscard, meldCover, sevenPairs, winningHand } from "./classic";
import { playClassicAiTurn } from "./classicAi";
import { handSize, viewFor } from "./view";
import { Match } from "./match";
import { TileColor as C, tile } from "./tile";

const okey = { color: C.Red, value: 5 };
const W = () => tile(C.Red, 5); // wild under this okey
const run = (c: C, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => tile(c, from + i));
const set = (v: number, ...cs: C[]) => cs.map((c) => tile(c, v));

describe("classic hands", () => {
  it("accepts sets and runs covering all 14", () => {
    const hand = [...run(C.Blue, 1, 4), ...set(9, C.Red, C.Yellow, C.Black), ...run(C.Black, 11, 13), tile(C.Black, 1), ...set(7, C.Red, C.Blue, C.Black)];
    expect(hand).toHaveLength(14);
    expect(winningHand(hand, okey)?.pairs).toBe(false);
  });

  it("accepts 12-13-1 but not 13-1-2", () => {
    const base = [...run(C.Blue, 1, 4), ...set(9, C.Red, C.Yellow, C.Black), ...set(7, C.Red, C.Blue, C.Black)];
    expect(meldCover([...base, ...[12, 13, 1].map((v) => tile(C.Yellow, v)), tile(C.Blue, 5)], okey)).not.toBeNull();
    expect(meldCover([...base, ...[13, 1, 2].map((v) => tile(C.Yellow, v)), tile(C.Blue, 5)], okey)).toBeNull();
  });

  it("uses wilds in place of tiles needed elsewhere", () => {
    // B3 is needed in the set of 3s, so the run 2-3-4 needs the wild for its 3.
    const hand = [tile(C.Blue, 2), W(), tile(C.Blue, 4), tile(C.Blue, 3), tile(C.Red, 3), tile(C.Black, 3), ...run(C.Yellow, 6, 13)];
    expect(hand).toHaveLength(14);
    expect(meldCover(hand, okey)).not.toBeNull();
  });

  it("extends a meld with a spare wild", () => {
    const hand = [...run(C.Blue, 1, 5), ...run(C.Yellow, 1, 4), ...set(10, C.Red, C.Yellow, C.Black), W(), W()];
    expect(meldCover(hand, okey)).not.toBeNull();
  });

  it("rejects an incomplete hand", () => {
    const hand = [...run(C.Blue, 1, 4), ...set(9, C.Red, C.Yellow, C.Black), ...run(C.Black, 11, 13), tile(C.Yellow, 1), ...set(7, C.Red, C.Blue, C.Black)];
    expect(winningHand(hand, okey)).toBeNull();
  });

  it("sorts by tiles used, not points", () => {
    // The run 8-9-10 is worth more than K8 in a set of 8s, but strands R8 and B8.
    const hand = [...run(C.Black, 1, 3), ...set(8, C.Red, C.Blue, C.Black), ...set(9, C.Red, C.Blue, C.Black, C.Yellow), ...run(C.Black, 10, 13)];
    expect(hand).toHaveLength(14);
    expect(winningHand(hand, okey)).not.toBeNull();
    expect(bestMelds(hand, okey, "tiles").leftovers).toHaveLength(0);
  });

  it("accepts seven pairs, with a wild completing one", () => {
    const pairs = [1, 2, 3, 4, 6, 8].flatMap((v) => [tile(C.Blue, v), tile(C.Blue, v)]);
    expect(sevenPairs([...pairs, tile(C.Black, 9), W()], okey)).toHaveLength(7);
    expect(sevenPairs([...pairs, tile(C.Black, 9), tile(C.Black, 10)], okey)).toBeNull();
  });

  it("finds finishing discards and prefers the okey", () => {
    const hand = [...run(C.Blue, 1, 4), ...set(9, C.Red, C.Yellow, C.Black), ...run(C.Black, 11, 13), tile(C.Black, 1), ...set(7, C.Red, C.Blue, C.Black)];
    const out = finishingDiscard([...hand, W()], okey)!;
    expect(out.color).toBe(C.Red);
    expect(out.value).toBe(5);
    const extra = tile(C.Yellow, 2);
    expect(finishingDiscard([...hand, extra], okey)).toBe(extra);
    expect(finishingDiscard([...hand.slice(1), extra, tile(C.Black, 4)], okey)).toBeUndefined();
  });
});

describe("ClassicRound", () => {
  it("deals 15 to the starter and 14 to the others", () => {
    const r = new ClassicRound(2, 7);
    expect(r.racks.map((x) => x.length)).toEqual([14, 14, 15, 14]);
    expect(r.current).toBe(2);
    expect(r.phase).toBe("discard");
    expect(r.pile.length + r.racks.flat().length).toBe(105);
  });

  it("scores okey and pair finishes", () => {
    const r = new ClassicRound(0, 1);
    r.winner = 1;
    r.finish = { pairs: false, okey: false, groups: [] };
    expect(r.scores()).toEqual([-2, 0, -2, -2]);
    r.finish = { pairs: true, okey: true, groups: [] };
    expect(r.scores()).toEqual([-8, 0, -8, -8]);
    r.shownIndicator[2] = true;
    expect(r.scores()).toEqual([-9, -1, -8, -9]);
  });

  it("records whose rack the winner flipped, ignoring bad seats", () => {
    const hand = [...run(C.Blue, 1, 4), ...set(9, C.Red, C.Yellow, C.Black), ...run(C.Black, 11, 13), tile(C.Black, 1), ...set(7, C.Red, C.Blue, C.Black)];
    for (const [flip, want] of [[2, 2], [0, undefined], [7, undefined], [undefined, undefined]] as const) {
      const r = new ClassicRound(0, 3);
      const extra = tile(C.Yellow, 2);
      r.racks[0] = [...hand, extra];
      r.current = 0;
      r.phase = "discard";
      r.okey = okey;
      expect(r.finishWith(0, extra, flip).ok).toBe(true);
      expect(r.finish?.flipped).toBe(want);
      const seats = { names: ["A", "B", "C", "D"], bots: [false, false, false, false], connected: [true, true, true, true] };
      expect(viewFor(r, 3, seats, new Match(0, 1, "classic").info()).finish?.flipped).toBe(want);
    }
  });

  it("refuses to finish with an incomplete hand", () => {
    const r = new ClassicRound(0, 3);
    expect(r.finishWith(0, r.racks[0]![0]!).ok).toBe(false);
  });

  it("only lets the indicator be shown before the first turn", () => {
    for (let seed = 1; seed < 200; seed++) {
      const r = new ClassicRound(0, seed);
      const p = [0, 1, 2, 3].find((q) => r.indicatorTile(q));
      if (p === undefined || p === 0) continue;
      expect(r.showIndicator(p).ok).toBe(false); // not their turn
      while (r.current !== p) {
        r.discard(r.current, r.racks[r.current]![0]!);
        if (r.current !== p) r.drawFromPile(r.current);
      }
      expect(r.showIndicator(p).ok).toBe(true);
      expect(r.showIndicator(p).ok).toBe(false);
      return;
    }
    throw new Error("no seed dealt the indicator to a non-starter");
  });
});

describe("classic view", () => {
  const seats = { names: ["A", "B", "C", "D"], bots: [false, false, false, false], connected: [true, true, true, true] };

  it("sends no tile counts, and handSize still matches every rack", () => {
    const m = new Match(0, 11, "classic");
    for (let turn = 0; turn < 40 && m.round.phase !== "roundOver"; turn++) {
      for (let s = 0; s < 4; s++) {
        const v = viewFor(m.round, s, seats, m.info());
        expect(v.rackCounts).toBeUndefined();
        for (let p = 0; p < 4; p++) expect(handSize(v, p)).toBe(m.round.racks[p]!.length);
      }
      const r = m.round as ClassicRound;
      if (r.phase === "draw") r.drawFromPile(r.current);
      else r.discard(r.current, r.racks[r.current]![0]!);
    }
  });
});

describe("going pairs", () => {
  const seats = { names: ["A", "B", "C", "D"], bots: [false, false, false, false], connected: [true, true, true, true] };
  const info = (m: Match) => m.info();

  it("is a public, once-only declaration on your own turn", () => {
    const m = new Match(0, 5, "classic");
    expect(m.apply(1, { type: "declarePairs" }).ok).toBe(false);
    expect(m.apply(0, { type: "declarePairs" }).ok).toBe(true);
    expect(m.apply(0, { type: "declarePairs" }).ok).toBe(false);
    for (let s = 0; s < 4; s++) expect(viewFor(m.round, s, seats, info(m)).declaredPairs).toEqual([true, false, false, false]);
  });

  it("shows the whole discard history only to players who declared", () => {
    const m = new Match(0, 9, "classic");
    const r = m.round as ClassicRound;
    // A few turns so every pile has more than one tile.
    for (let i = 0; i < 9; i++) {
      const p = r.current;
      if (r.phase === "draw") r.drawFromPile(p);
      r.discard(p, r.racks[p]![0]!);
    }
    r.declarePairs(r.current);
    const decl = r.current;
    const other = (decl + 1) % 4;
    const open = viewFor(r, decl, seats, info(m));
    const closed = viewFor(r, other, seats, info(m));
    expect(open.seesDiscards).toBe(true);
    expect(open.discards.map((d) => d.length)).toEqual(r.discards.map((d) => d.length));
    expect(closed.seesDiscards).toBe(false);
    expect(closed.discards.map((d) => d.length)).toEqual(r.discards.map((d) => Math.min(1, d.length)));
    expect(closed.discards.map((d) => d.at(-1)?.id)).toEqual(r.discards.map((d) => d.at(-1)?.id));
    expect(closed.discardCounts).toEqual(open.discardCounts);
    expect(Math.max(...closed.discardCounts)).toBeGreaterThan(1);
  });

  it("binds the player to finishing with seven pairs", () => {
    const r = new ClassicRound(0, 3);
    const melds = [...run(C.Blue, 1, 4), ...set(9, C.Red, C.Yellow, C.Black), ...run(C.Black, 11, 13), tile(C.Black, 1), ...set(7, C.Red, C.Blue, C.Black)];
    r.okey = okey;
    r.racks[0] = [...melds, tile(C.Yellow, 2)];
    r.declarePairs(0);
    expect(finishingDiscard(r.racks[0]!, okey, true)).toBeUndefined();
    expect(r.finishWith(0, r.racks[0]!.at(-1)!)).toEqual({ ok: false, error: "you declared pairs" });
    const pairs = [2, 3, 4, 6, 8, 10, 12].flatMap((v) => [tile(C.Blue, v), tile(C.Blue, v)]);
    r.racks[0] = [...pairs, tile(C.Yellow, 2)];
    const out = finishingDiscard(r.racks[0]!, okey, true);
    expect(out?.color).toBe(C.Yellow);
    expect(r.finishWith(0, out!).ok).toBe(true);
    expect(r.finish?.pairs).toBe(true);
  });

  it("bots that declare only ever go out with pairs", () => {
    let declared = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = new ClassicRound(seed % 4, seed);
      let turns = 0;
      while (r.phase !== "roundOver" && turns++ < 400) playClassicAiTurn(r, r.current);
      declared += r.declaredPairs.filter(Boolean).length;
      if (r.winner >= 0 && r.declaredPairs[r.winner]) expect(r.finish?.pairs).toBe(true);
    }
    expect(declared).toBeGreaterThan(0);
  }, 30_000);
});

describe("classic bots", () => {
  it("play whole rounds by the rules and sometimes go out", () => {
    let wins = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const r = new ClassicRound(seed % 4, seed);
      let turns = 0;
      while (r.phase !== "roundOver" && turns < 400) {
        const p = r.current;
        playClassicAiTurn(r, p);
        if ((r.phase as string) !== "roundOver") {
          expect(r.current).not.toBe(p);
          expect(r.racks[p]).toHaveLength(14);
        }
        turns++;
      }
      expect(r.phase).toBe("roundOver");
      expect(r.racks.flat().length + r.pile.length + r.discards.flat().length).toBe(105);
      if (r.winner >= 0) {
        wins++;
        expect(winningHand(r.racks[r.winner]!, r.okey)).not.toBeNull();
      }
    }
    expect(wins).toBeGreaterThan(10);
  }, 30_000);

  it("matches run until someone hits zero, then start a fresh game", () => {
    const m = new Match(0, 21, "classic");
    expect(m.totals).toEqual([20, 20, 20, 20]);
    let guard = 0;
    while (!m.gameOver && guard++ < 200) {
      let g = 0;
      while (!m.over && g++ < 500) m.playBot(m.round.current);
      expect(m.over).toBe(true);
      if (!m.gameOver) m.startRound();
    }
    expect(m.gameOver).toBe(true);
    expect(m.info().gameOver).toBe(true);
    m.startRound();
    expect(m.totals).toEqual([20, 20, 20, 20]);
    expect(m.apply(m.round.current, { type: "open", melds: [] }).ok).toBe(false);
  }, 30_000);
});

describe("finding the finishing tile with okeys in hand", () => {
  // 14 tiles that already win, whatever 15th tile was drawn: the finish must always be found.
  const hands: [string, { color: C; value: number }, string][] = [
    ["both okeys loose", { color: C.Black, value: 11 }, "B9 B10 B11 K11 K11 K7 K8 K9 K10 B10 B11 B12 B13 B1"],
    ["okeys in two sets", { color: C.Yellow, value: 4 }, "Y4 Y4 B4 B5 B6 Y13 K13 R13 K5 Y5 R5 K13 Y13 B13"],
    ["okeys far from their runs", { color: C.Black, value: 9 }, "K9 K9 R3 R4 R5 K12 K13 K1 K3 K4 K5 B6 K6 Y6"],
  ];
  const parse = (s: string) => s.split(" ").map((x) => tile("RYBK".indexOf(x[0]!) as C, Number(x.slice(1))));
  it.each(hands)("%s", (_name, ok, text) => {
    const hand = parse(text);
    expect(winningHand(hand, ok)).not.toBeNull();
    for (const c of [C.Red, C.Yellow, C.Blue, C.Black])
      for (let v = 1; v <= 13; v++) {
        const rack = [...hand, tile(c, v)];
        const out = finishingDiscard(rack, ok);
        expect(out, `with ${"RYBK"[c]}${v}`).toBeDefined();
        expect(winningHand(rack.filter((t) => t !== out), ok)).not.toBeNull();
      }
  });
});

describe("playing for someone who ran out of time", () => {
  it("never declares pairs for them", () => {
    const pairs = () => {
      const r = new ClassicRound(0, 1);
      r.okey = okey;
      r.racks[0] = [1, 2, 3, 4, 6, 7].flatMap((v) => set(v, C.Blue, C.Blue)).concat(tile(C.Black, 9), tile(C.Red, 12), tile(C.Yellow, 1));
      return r;
    };
    const bot = pairs();
    playClassicAiTurn(bot, 0);
    expect(bot.declaredPairs[0]).toBe(true);
    const person = pairs();
    playClassicAiTurn(person, 0, false);
    expect(person.declaredPairs[0]).toBe(false);
  });
});
