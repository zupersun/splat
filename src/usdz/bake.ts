// Paints the picture that belongs to an unfolded mesh: every pixel gets the
// colour of the surface points around its place in space.

import type { Skin } from './readTiles';
import type { Unfolded } from './unfold';

/** Points count with half their weight at about this distance, in steps between them. */
const SPREAD = 0.55;
const REACH = 1.6;
/** Pixels painted past the edge of a patch, so that no seam shows when the picture is seen small. */
const BLEED = 3;

/** Red, green, blue and full opacity, row by row from the top. */
export function bake(skin: Skin, { at, spot, quads, size }: Unfolded): Uint8ClampedArray<ArrayBuffer> {
  const near = new Nearby(skin);
  const picture = new Uint8ClampedArray(size * size * 4);
  const painted = new Uint8Array(size * size);
  const colour = [0, 0, 0];
  const triangle = (a: number, b: number, c: number) => {
    const [ax, ay, bx, by, cx, cy] = [a, b, c].flatMap((v) => [spot[v * 2], spot[v * 2 + 1]]);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (!area) return;
    const [left, right] = [Math.floor(Math.min(ax, bx, cx) - 0.5), Math.ceil(Math.max(ax, bx, cx) + 0.5)];
    const [top, bottom] = [Math.floor(Math.min(ay, by, cy) - 0.5), Math.ceil(Math.max(ay, by, cy) + 0.5)];
    for (let y = Math.max(0, top); y <= Math.min(size - 1, bottom); y++) {
      for (let x = Math.max(0, left); x <= Math.min(size - 1, right); x++) {
        const j = y * size + x;
        if (painted[j]) continue;
        const [px, py] = [x + 0.5, y + 0.5];
        const v = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area;
        const w = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area;
        if (v < -1e-4 || w < -1e-4 || v + w > 1.0001) continue;
        const u = 1 - v - w;
        const place = (k: number) => u * at[a * 3 + k] + v * at[b * 3 + k] + w * at[c * 3 + k];
        near.colourAt(place(0), place(1), place(2), colour);
        for (let k = 0; k < 3; k++) picture[j * 4 + k] = colour[k] * 255;
        painted[j] = 1;
      }
    }
  };
  for (let q = 0; q < quads.length; q += 4) {
    triangle(quads[q], quads[q + 1], quads[q + 2]);
    triangle(quads[q], quads[q + 2], quads[q + 3]);
  }
  bleed(picture, painted, size);
  for (let j = 3; j < picture.length; j += 4) picture[j] = 255;
  return picture;
}

function bleed(picture: Uint8ClampedArray, painted: Uint8Array, size: number): void {
  for (let round = 1; round <= BLEED; round++) {
    for (let j = size + 1; j < painted.length - size - 1; j++) {
      if (painted[j]) continue;
      const from = [j - 1, j + 1, j - size, j + size].find((n) => painted[n] && painted[n] <= round);
      if (from === undefined) continue;
      picture.copyWithin(j * 4, from * 4, from * 4 + 3);
      painted[j] = round + 1;
    }
  }
}

/** Finds points by where they are. */
class Nearby {
  private readonly cell: number;
  private readonly low = [Infinity, Infinity, Infinity];
  private readonly wide: number;
  private readonly tall: number;
  /** The points of box `b` are in `order` from `start[b]` to `start[b + 1]`. */
  private readonly start: Uint32Array;
  private readonly order: Uint32Array;

  constructor(private readonly skin: Skin) {
    const { count, at, apart } = skin;
    this.cell = apart.reduce((most, v) => Math.max(most, v), 0) * REACH;
    const high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count * 3; i++) {
      this.low[i % 3] = Math.min(this.low[i % 3], at[i] - this.cell);
      high[i % 3] = Math.max(high[i % 3], at[i] + this.cell);
    }
    const [wide, tall, deep] = high.map((v, k) => Math.ceil((v - this.low[k]) / this.cell) + 1);
    [this.wide, this.tall] = [wide, tall];
    this.start = new Uint32Array(wide * tall * deep + 1);
    this.order = new Uint32Array(count);
    const box = new Uint32Array(count);
    for (let i = 0; i < count; i++) this.start[(box[i] = this.boxOf(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])) + 1]++;
    for (let b = 0; b < this.start.length - 1; b++) this.start[b + 1] += this.start[b];
    const next = this.start.slice();
    for (let i = 0; i < count; i++) this.order[next[box[i]]++] = i;
  }

  private boxOf(x: number, y: number, z: number): number {
    const along = (v: number, k: number) => Math.floor((v - this.low[k]) / this.cell);
    return (along(z, 2) * this.tall + along(y, 1)) * this.wide + along(x, 0);
  }

  /** The closest point decides where none is within reach. */
  colourAt(x: number, y: number, z: number, out: number[]): void {
    const { at, colour, apart } = this.skin;
    const middle = this.boxOf(x, y, z);
    let [r, g, b, sum] = [0, 0, 0, 0];
    let [closest, best] = [-1, Infinity];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        const row = middle + (dz * this.tall + dy) * this.wide;
        const end = this.start[Math.min(this.start.length - 1, Math.max(0, row + 2))];
        for (let n = this.start[Math.min(this.start.length - 1, Math.max(0, row - 1))]; n < end; n++) {
          const i = this.order[n];
          const away = (at[i * 3] - x) ** 2 + (at[i * 3 + 1] - y) ** 2 + (at[i * 3 + 2] - z) ** 2;
          if (away < best) [closest, best] = [i, away];
          const w = Math.exp(-away / (2 * SPREAD * SPREAD * apart[i] * apart[i]));
          r += w * colour[i * 3];
          g += w * colour[i * 3 + 1];
          b += w * colour[i * 3 + 2];
          sum += w;
        }
      }
    }
    if (sum > 1e-6) [out[0], out[1], out[2]] = [r / sum, g / sum, b / sum];
    else if (closest >= 0) for (let k = 0; k < 3; k++) out[k] = colour[closest * 3 + k];
  }
}
