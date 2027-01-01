import { describe, expect, it } from "vitest";
import { placeInRack } from "./rack";

const _ = null;

describe("placing tiles on the rack", () => {
  it("drops into an empty cell", () => {
    expect(placeInRack([1, _, _, _, _, _], 1, 2, 3)).toEqual([_, _, 1, _, _, _]);
    expect(placeInRack([1, _, _, _, _, _], 9, 4, 3)).toEqual([1, _, _, _, 9, _]);
  });

  it("slides neighbours towards the nearest gap", () => {
    expect(placeInRack([1, 2, 3, _, _, 9, _, _], 9, 1, 4)).toEqual([1, 9, 2, 3, _, _, _, _]);
    expect(placeInRack([_, 1, 2, 3, _, 9, _, _], 9, 2, 4)).toEqual([1, 2, 9, 3, _, _, _, _]);
    expect(placeInRack([_, 1, _, _], 9, 1, 4)).toEqual([_, 9, 1, _]);
  });

  it("moves along a full row by closing the gap it left", () => {
    expect(placeInRack([1, 2, 3, 4], 1, 3, 4)).toEqual([2, 3, 4, 1]);
    expect(placeInRack([1, 2, 3, 4], 4, 0, 4)).toEqual([4, 1, 2, 3]);
  });

  it("swaps with a full row, or finds a new tile another place", () => {
    expect(placeInRack([1, 2, 3, 9, _, _], 9, 1, 3)).toEqual([1, 9, 3, 2, _, _]);
    expect(placeInRack([1, 2, 3, _, _, _], 9, 1, 3)).toEqual([1, 2, 3, _, 9, _]);
    expect(placeInRack([1, 2], 9, 0, 2)).toEqual([1, 2]);
  });

  it("never loses or doubles a tile", () => {
    let s: (number | null)[] = [...Array(14).keys(), ...Array<null>(10).fill(null)];
    for (let k = 0; k < 2000; k++) {
      s = placeInRack(s, (k * 7) % 14, (k * 13) % 24, 12);
      expect(s).toHaveLength(24);
      expect(s.filter((x) => x !== null).sort((a, b) => a! - b!)).toEqual([...Array(14).keys()]);
    }
  });
});
