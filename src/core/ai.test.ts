import { describe, expect, it } from "vitest";
import { playAiTurn } from "./ai";
import { bestMelds } from "./analyze";
import { Okey101Round } from "./okey101";
import { TileColor as C, tile } from "./tile";

const okey = { color: C.Yellow, value: 1 };

describe("bestMelds", () => {
  it("finds sets and runs", () => {
    const rack = [
      tile(C.Red, 10), tile(C.Blue, 10), tile(C.Black, 10),
      tile(C.Blue, 3), tile(C.Blue, 4), tile(C.Blue, 5), tile(C.Blue, 6),
      tile(C.Red, 2),
    ];
    const plan = bestMelds(rack, okey);
    expect(plan.value).toBe(30 + 18);
    expect(plan.leftovers.map((t) => t.value)).toEqual([2]);
  });
  it("uses a wild to complete a meld", () => {
    const plan = bestMelds([tile(C.Red, 12), tile(C.Red, 13), tile(C.Yellow, 1)], okey);
    expect(plan.value).toBe(12 + 13 + 11);
  });
  it("runs fast on a full rack", () => {
    const r = new Okey101Round(0, 3);
    const t0 = performance.now();
    bestMelds(r.racks[0]!, r.okey);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe("AI self-play", () => {
  it("finishes rounds without breaking rules", () => {
    let wins = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const r = new Okey101Round(seed % 4, seed);
      let turns = 0;
      while (r.phase !== "roundOver" && turns < 500) {
        const p = r.current;
        const before = r.current;
        playAiTurn(r, p);
        if ((r.phase as string) !== "roundOver") expect(r.current).not.toBe(before);
        turns++;
      }
      expect(r.phase).toBe("roundOver");
      const total = r.racks.flat().length + r.pile.length + r.discards.flat().length + r.tableMelds.flatMap((m) => m.tiles).length;
      expect(total).toBe(105);
      if (r.winner >= 0) wins++;
    }
    expect(wins).toBeGreaterThan(0);
  });
});
