import { describe, expect, it } from "vitest";
import { buildDeck } from "./deck";
import { isPair, meldValue } from "./meld";
import { Okey101Round } from "./okey101";
import { TileColor as C, okeyFor, tile } from "./tile";

const okey = { color: C.Red, value: 5 };
const W = () => tile(C.Red, 5); // wild under this okey

describe("tiles", () => {
  it("has 106 tiles", () => expect(buildDeck()).toHaveLength(106));
  it("okey wraps 13 to 1", () => expect(okeyFor(tile(C.Black, 13))).toEqual({ color: C.Black, value: 1 }));
});

describe("melds", () => {
  it.each([
    ["set of 3", [tile(C.Red, 7), tile(C.Yellow, 7), tile(C.Blue, 7)], 21],
    ["set duplicate color", [tile(C.Red, 7), tile(C.Red, 7), tile(C.Blue, 7)], -1],
    ["set with wild", [tile(C.Yellow, 9), W(), tile(C.Blue, 9), tile(C.Black, 9)], 36],
    ["set of 5", [tile(C.Red, 9), tile(C.Yellow, 9), tile(C.Blue, 9), tile(C.Black, 9), W()], -1],
    ["run", [tile(C.Blue, 3), tile(C.Blue, 4), tile(C.Blue, 5)], 12],
    ["run with wild in middle", [tile(C.Blue, 10), W(), tile(C.Blue, 12)], 33],
    ["run 12-13-1", [tile(C.Black, 12), tile(C.Black, 13), tile(C.Black, 1)], 36],
    ["run 1-2-3", [tile(C.Black, 1), tile(C.Black, 2), tile(C.Black, 3)], 6],
    ["no wrap 13-1-2", [tile(C.Black, 13), tile(C.Black, 1), tile(C.Black, 2)], -1],
    ["mixed colors", [tile(C.Blue, 3), tile(C.Yellow, 4), tile(C.Blue, 5)], -1],
    ["false joker plays as okey", [tile(C.Red, 4), tile(C.Red, 0, true), tile(C.Red, 6)], 15],
    ["wild at start", [W(), tile(C.Blue, 2), tile(C.Blue, 3)], 6],
    ["too short", [tile(C.Blue, 3), tile(C.Blue, 4)], -1],
  ])("%s", (_name, tiles, want) => expect(meldValue(tiles, okey)).toBe(want));

  it("pairs", () => {
    expect(isPair([tile(C.Blue, 2), tile(C.Blue, 2)], okey)).toBe(true);
    expect(isPair([tile(C.Blue, 2), W()], okey)).toBe(true);
    expect(isPair([tile(C.Blue, 2), tile(C.Red, 2)], okey)).toBe(false);
  });
});

describe("Okey101Round", () => {
  it("deals 22 to the dealer and 21 to others", () => {
    const r = new Okey101Round(0, 42);
    expect(r.racks.map((x) => x.length)).toEqual([22, 21, 21, 21]);
    expect(r.pile.length).toBe(106 - 1 - 85);
    expect(r.indicator.falseJoker).toBe(false);
  });

  it("passes turns and enforces using a taken discard", () => {
    const r = new Okey101Round(0, 1);
    const d = r.racks[0]![0]!;
    expect(r.discard(0, d).ok).toBe(true);
    expect(r.current).toBe(1);
    expect(r.topDiscardFor(1)).toBe(d);
    expect(r.drawFromDiscard(1).ok).toBe(true);
    const other = r.racks[1]!.find((t) => t !== d)!;
    expect(r.discard(1, other).ok).toBe(false);
    r.undoDiscardTake(1);
    expect(r.phase).toBe("draw");
    expect(r.drawFromPile(1).ok).toBe(true);
    expect(r.discard(1, other).ok).toBe(true);
  });

  it("rejects an opening under 101 and accepts one over", () => {
    const r = new Okey101Round(0, 7);
    r.okey = { color: C.Yellow, value: 1 }; // keep test tiles non-wild
    const low = [tile(C.Blue, 3), tile(C.Blue, 4), tile(C.Blue, 5)];
    const highSets = [10, 11, 12].map((v) => [tile(C.Red, v), tile(C.Blue, v), tile(C.Black, v)]);
    r.racks[0] = [...low, ...highSets.flat(), tile(C.Blue, 9)];
    expect(r.open(0, [low]).ok).toBe(false);
    const res = r.open(0, [...highSets, low]); // 30+33+36+12 = 111
    expect(res.ok).toBe(true);
    expect(r.racks[0]!.length).toBe(1);
    expect(r.discard(0, r.racks[0]![0]!).ok).toBe(true);
    expect(r.winner).toBe(0);
    expect(r.scores()).toEqual([-101, 202, 202, 202]);
  });
});
