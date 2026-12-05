import { Rng } from "./rng";
import { Tile, TileColor } from "./tile";

/** 106 tiles: 4 colors x 13 values x 2 copies + 2 false jokers. */
export function buildDeck(): Tile[] {
  const tiles: Tile[] = [];
  let id = 0;
  for (let copy = 0; copy < 2; copy++)
    for (let c = 0; c < 4; c++)
      for (let v = 1; v <= 13; v++) tiles.push({ id: id++, color: c as TileColor, value: v, falseJoker: false });
  for (let i = 0; i < 2; i++) tiles.push({ id: id++, color: TileColor.Red, value: 0, falseJoker: true });
  return tiles;
}

export function shuffledDeck(rng: Rng): Tile[] {
  return rng.shuffle(buildDeck());
}
