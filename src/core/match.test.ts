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

  it("carries on with a saved classic game", () => {
    const m = new Match(0, 11, "classic");
    for (let i = 0; i < 9; i++) m.playBot(m.round.current);
    const back = Match.restore(JSON.parse(JSON.stringify(m.save())))!;
    expect(back.info()).toEqual(m.info());
    for (let n = 0; n < 500 && !m.over; n++) {
      m.playBot(m.round.current);
      back.playBot(back.round.current);
    }
    expect(back.over).toBe(true);
    expect(back.round.winner).toBe(m.round.winner);
    expect(back.totals).toEqual(m.totals);
    back.startRound();
    expect(back.roundNo).toBe(2);
  });

  it("refuses a damaged save", () => {
    const saved = () => JSON.parse(JSON.stringify(new Match(0, 11, "classic").save()));
    expect(Match.restore(null)).toBeNull();
    expect(Match.restore({ v: 1 })).toBeNull();
    expect(Match.restore({ ...saved(), v: 2 })).toBeNull();
    const short = saved();
    short.round.racks[1].pop();
    expect(Match.restore(short)).toBeNull();
    const twice = saved();
    twice.round.racks[1][0] = twice.round.racks[2][0];
    expect(Match.restore(twice)).toBeNull();
  });
});
