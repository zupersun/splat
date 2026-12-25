// An outline comes a moment after its picture was taken. This finds where the
// object is by now, by its colours, so that the highlight can be drawn there.

import type { Outline } from '../cutout/outliner';

/** RGBA. All pictures here must have the same size. */
export interface Small {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const INSIDE = 128;
/** Enough to recognise an object by. */
const SAMPLES = 160;
/** How far it may have gone, in shares of the picture's width: since the outline, and from one look to the next. */
const FIRST_REACH = 0.25;
const REACH = 0.1;
/** Looks at every so many pixels first, then around the best one. */
const COARSE = 4;
/** One wrong colour does not count more than this: parts get hidden, and turn away. */
const MOST = 90;
/** Going as far as REACH costs as much as this difference in colour. Many things look the same a little further on. */
const FAR = 8;
/** Above this, it is not the same thing. */
const UNLIKE = 60;

export class Spot {
  private readonly samples: { x: number; y: number; r: number; g: number; b: number }[] = [];
  private at = { x: 0, y: 0 };
  private looked = false;

  /** `picture` is the one that was outlined. */
  constructor({ data, width, height }: Small, { mask, width: across, height: down }: Outline) {
    const on: number[] = [];
    for (let i = 0; i < width * height; i++) {
      const [x, y] = [i % width, Math.floor(i / width)];
      if (mask && mask[Math.floor((y * down) / height) * across + Math.floor((x * across) / width)] >= INSIDE) on.push(i);
    }
    const step = Math.max(1, on.length / SAMPLES);
    for (let n = 0; n < on.length; n += step) {
      const i = on[Math.floor(n)];
      this.samples.push({ x: i % width, y: Math.floor(i / width), r: data[i * 4], g: data[i * 4 + 1], b: data[i * 4 + 2] });
    }
  }

  /** How far it has moved since the outline, in shares of the width. Null while it cannot be seen. */
  find(picture: Small): { dx: number; dy: number } | null {
    if (!this.samples.length) return null;
    // After a quick move it is further away than it usually gets between two looks.
    const best = (this.looked && this.search(picture, REACH)) || this.search(picture, FIRST_REACH);
    if (!best) return null;
    this.at = best;
    this.looked = true;
    return { dx: best.x / picture.width, dy: best.y / picture.width };
  }

  /** The best place around the last one, or null when nothing there looks like it. */
  private search({ data, width, height }: Small, furthest: number): { x: number; y: number } | null {
    const from = this.at;
    const unlike = (dx: number, dy: number) => {
      let sum = 0;
      for (const { x, y, r, g, b } of this.samples) {
        const u = x + dx;
        const v = y + dy;
        if (u < 0 || v < 0 || u >= width || v >= height) {
          sum += MOST;
          continue;
        }
        const i = (v * width + u) * 4;
        sum += Math.min(MOST, Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b));
      }
      return sum / this.samples.length;
    };
    const far = (dx: number, dy: number) => (FAR * Math.hypot(dx - from.x, dy - from.y)) / (REACH * width);
    let best = { x: from.x, y: from.y, cost: unlike(from.x, from.y) };
    const look = (reach: number, step: number) => {
      const { x, y } = best;
      for (let dy = y - reach; dy <= y + reach; dy += step) {
        for (let dx = x - reach; dx <= x + reach; dx += step) {
          const cost = unlike(dx, dy) + far(dx, dy);
          if (cost < best.cost) best = { x: dx, y: dy, cost };
        }
      }
    };
    look(Math.ceil((furthest * width) / COARSE) * COARSE, COARSE);
    look(COARSE - 1, 1);
    // How far it went says nothing about whether it is the same thing.
    return best.cost - far(best.x, best.y) > UNLIKE ? null : { x: best.x, y: best.y };
  }
}
