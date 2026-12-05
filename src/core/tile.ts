export enum TileColor {
  Red = 0,
  Yellow = 1,
  Blue = 2,
  Black = 3,
}

export interface Tile {
  id: number;
  color: TileColor;
  /** 1..13; 0 for false jokers. */
  value: number;
  falseJoker: boolean;
}

/** Identity of the okey (wild) tile for a round. */
export interface Face {
  color: TileColor;
  value: number;
}

let tempId = 100000;
export function tile(color: TileColor, value: number, falseJoker = false): Tile {
  return { id: tempId++, color, value, falseJoker };
}

/** Okey = indicator's color, value + 1 (13 wraps to 1). */
export function okeyFor(indicator: Tile): Face {
  return { color: indicator.color, value: indicator.value === 13 ? 1 : indicator.value + 1 };
}

/** The real okey tile is wild. False jokers are not wild. */
export function isWild(t: Tile, okey: Face): boolean {
  return !t.falseJoker && t.color === okey.color && t.value === okey.value;
}

/** What a tile plays as: false jokers take the okey's identity. */
export function faceOf(t: Tile, okey: Face): Face {
  return t.falseJoker ? okey : { color: t.color, value: t.value };
}

export function tileLabel(t: Tile): string {
  return t.falseJoker ? "J*" : "RYBK"[t.color]! + t.value;
}
