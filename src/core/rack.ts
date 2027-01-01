/** A rack as rows of cells, each holding a tile id or nothing. */
export type Slots = (number | null)[];

/**
 * Put tile `id` into cell `to`. On an occupied cell the neighbours slide over towards the
 * nearest gap in that row, so a tile can be dropped between two others. When the row has
 * no gap, a tile already on the rack swaps places, and a new one goes to the free cell
 * nearest to the one asked for. Returns a new rack; the same one when there is no room.
 */
export function placeInRack(slots: Slots, id: number, to: number, perRow: number): Slots {
  const from = slots.indexOf(id);
  if (from === to) return slots;
  const out = [...slots];
  if (from >= 0) out[from] = null;
  const row = Math.floor(to / perRow);
  const start = row * perRow;
  const free = (rows: (r: number) => boolean) =>
    out.flatMap((x, i) => (x === null && rows(Math.floor(i / perRow)) ? [i] : []));
  if (out[to] !== null) {
    let gap = -1;
    for (const i of free((r) => r === row)) {
      const d = Math.abs(i - to);
      const best = Math.abs(gap - to);
      // Equally near on both sides: slide right, like making room while reading.
      if (gap < 0 || d < best || (d === best && i > gap)) gap = i;
    }
    if (gap >= start) {
      out.splice(gap, 1);
      out.splice(to, 0, id);
      return out;
    }
    if (from >= 0) {
      out[from] = out[to]!;
      out[to] = id;
      return out;
    }
    const col = to - start;
    const other = free(() => true).sort((a, b) => Math.abs((a % perRow) - col) - Math.abs((b % perRow) - col))[0];
    if (other === undefined) return slots;
    to = other;
  }
  out[to] = id;
  return out;
}
