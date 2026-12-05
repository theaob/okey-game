import { describe, expect, it } from "vitest";
import { Match } from "./match";

describe("Match", () => {
  it("applies id-based actions and rejects bad ones", () => {
    const m = new Match(0, 5);
    const r = m.round;
    expect(m.apply(1, { type: "drawPile" }).ok).toBe(false);
    expect(m.apply(0, { type: "discard", id: 99999 }).ok).toBe(false);
    const id = r.racks[0]![0]!.id;
    expect(m.apply(0, { type: "discard", id }).ok).toBe(true);
    expect(m.apply(1, { type: "drawPile" }).ok).toBe(true);
  });

  it("plays rounds with bots and keeps totals", () => {
    const m = new Match(0, 11);
    for (let round = 0; round < 3; round++) {
      let guard = 0;
      while (!m.over && guard++ < 500) m.playBot(m.round.current);
      expect(m.over).toBe(true);
      expect(m.roundScores).not.toBeNull();
      m.startRound();
    }
    expect(m.roundNo).toBe(4);
    expect(m.totals.some((t) => t !== 0)).toBe(true);
  });
});
