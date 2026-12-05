import { Face, Tile, faceOf, isWild } from "./tile";

/** Points for a 1 played after 13 (12-13-1). House rules vary; adjust here. */
export const ACE_HIGH_POINTS = 11;

/** Tiles in rack order. Returns point value, or -1 if not a valid set. */
export function setValue(tiles: Tile[], okey: Face): number {
  if (tiles.length < 3 || tiles.length > 4) return -1;
  let val = -1;
  const colors = new Set<number>();
  for (const t of tiles) {
    if (isWild(t, okey)) continue;
    const f = faceOf(t, okey);
    if (val === -1) val = f.value;
    else if (f.value !== val) return -1;
    if (colors.has(f.color)) return -1;
    colors.add(f.color);
  }
  return val === -1 ? -1 : val * tiles.length;
}

/** Returns the run's start value (1..12) or -1. Position value 14 means a high 1. */
export function runStart(tiles: Tile[], okey: Face): number {
  const n = tiles.length;
  if (n < 3 || n > 13) return -1;
  let color = -1;
  let start = -1;
  for (let i = 0; i < n; i++) {
    const t = tiles[i]!;
    if (isWild(t, okey)) continue;
    const f = faceOf(t, okey);
    if (color === -1) color = f.color;
    else if (f.color !== color) return -1;
    // A 1 can be low (start = 1 - i) or high after 13 (start = 14 - i).
    const options = f.value === 1 ? [1 - i, 14 - i] : [f.value - i];
    if (start === -1) {
      start = options.find((s) => s >= 1) ?? -1;
      if (start === -1) return -1;
    } else if (!options.includes(start)) return -1;
  }
  if (start < 1 || start + n - 1 > 14) return -1;
  return start;
}

export function runValue(tiles: Tile[], okey: Face): number {
  const start = runStart(tiles, okey);
  if (start < 0) return -1;
  let total = 0;
  for (let i = 0; i < tiles.length; i++) {
    const v = start + i;
    total += v === 14 ? ACE_HIGH_POINTS : v;
  }
  return total;
}

export type MeldKind = "set" | "run";

export function meldKind(tiles: Tile[], okey: Face): MeldKind | null {
  if (setValue(tiles, okey) >= 0) return "set";
  if (runValue(tiles, okey) >= 0) return "run";
  return null;
}

export function meldValue(tiles: Tile[], okey: Face): number {
  return Math.max(setValue(tiles, okey), runValue(tiles, okey));
}

export function isPair(tiles: Tile[], okey: Face): boolean {
  if (tiles.length !== 2) return false;
  const [a, b] = tiles as [Tile, Tile];
  if (isWild(a, okey) || isWild(b, okey)) return true;
  const fa = faceOf(a, okey);
  const fb = faceOf(b, okey);
  return fa.color === fb.color && fa.value === fb.value;
}
