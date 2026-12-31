// What someone taps may be several things: a pair of shoes, two earbuds, a tea
// set. The surface also comes with crumbs that are nothing. A piece is real when
// it fills a part of the outlines that nothing else fills. Until 2026-12-26 only
// the largest was kept, and one of four boots was left.

import { A_PART } from '../body';
import type { Grid } from '../grid';
import { UNKNOWN, type View } from '../shot';

/** A piece is real when this share of the pictures need it. In the others it may be hidden. */
const NEEDED_BY = 0.5;

/** Turns every piece that the outlines do not need into empty space. The largest always stays. */
export function keepPieces(distance: Float32Array, views: View[], { side, cell, origin }: Grid): void {
  const pieces = piecesOf(distance, side).sort((a, b) => b.length - a.length);
  if (pieces.length < 2) return;
  const areas = views.map(({ outline }) => outline.reduce((sum, v) => sum + (v > UNKNOWN ? 1 : 0), 0));
  const filled = views.map(({ outline }) => new Uint8Array(outline.length));
  /** In how many pictures the piece fills enough that is still open. */
  const neededBy = (piece: Int32Array) => views.reduce((count, view, v) => count + (cover(piece, view, filled[v], false) >= A_PART * areas[v] && areas[v] ? 1 : 0), 0);
  const isNeeded = (piece: Int32Array) => neededBy(piece) >= NEEDED_BY * views.length;
  // Crumbs are too small even with nothing else there, and finding that out is quick.
  const [largest, ...others] = pieces;
  const likely = others.filter(isNeeded);
  const kept = new Set([largest]);
  let last = largest;
  for (const piece of likely) {
    views.forEach((view, v) => cover(last, view, filled[v], true));
    if (!isNeeded(piece)) continue;
    kept.add(piece);
    last = piece;
  }
  for (const piece of pieces) if (!kept.has(piece)) for (const i of piece) distance[i] = 0.5;

  /** Counts the pixels of the outline that the piece covers and nothing did before. With `fill` they are covered from now on. */
  function cover(piece: Int32Array, { camera: { R, t, f, cx, cy }, size, outline }: View, done: Uint8Array, fill: boolean): number {
    let count = 0;
    for (let n = 0; n < piece.length; n++) {
      const i = piece[n];
      const x = origin[0] + ((i % side) + 0.5) * cell;
      const y = origin[1] + ((Math.floor(i / side) % side) + 0.5) * cell;
      const z = origin[2] + (Math.floor(i / (side * side)) + 0.5) * cell;
      const depth = R[6] * x + R[7] * y + R[8] * z + t[2];
      if (depth <= 0) continue;
      const u = (f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / depth + cx;
      const v = (f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / depth + cy;
      const half = (f * cell) / depth / 2;
      const right = Math.min(size - 1, Math.floor(u + half));
      const low = Math.min(size - 1, Math.floor(v + half));
      for (let b = Math.max(0, Math.floor(v - half)); b <= low; b++) {
        for (let a = Math.max(0, Math.floor(u - half)); a <= right; a++) {
          const q = b * size + a;
          // Two marks what was counted just now.
          if (done[q] || outline[q] <= UNKNOWN) continue;
          done[q] = fill ? 1 : 2;
          count++;
        }
      }
    }
    if (!fill && count) for (let q = 0; q < done.length; q++) if (done[q] === 2) done[q] = 0;
    return count;
  }
}

/** The cubes of every piece that hangs together. */
function piecesOf(distance: Float32Array, side: number): Int32Array[] {
  const seen = new Uint8Array(distance.length);
  const steps = [1, -1, side, -side, side * side, -side * side];
  const pieces: Int32Array[] = [];
  for (let start = 0; start < distance.length; start++) {
    if (distance[start] >= 0 || seen[start]) continue;
    const found = [start];
    seen[start] = 1;
    for (let n = 0; n < found.length; n++) {
      for (let k = 0; k < steps.length; k++) {
        const j = found[n] + steps[k];
        if (j < 0 || j >= distance.length || distance[j] >= 0 || seen[j]) continue;
        seen[j] = 1;
        found.push(j);
      }
    }
    pieces.push(Int32Array.from(found));
  }
  return pieces;
}
