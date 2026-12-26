// Outlines as small square pictures: one byte per pixel, 0 outside the object,
// 255 inside, and in between along the edge. Places in them run from 0 to 1.

export interface Point {
  x: number;
  y: number;
}
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Pixels a side while working. The models draw their outlines no finer than this. */
export const GRID = 256;
/** From here on a pixel counts as object. */
export const INSIDE = 128;

/** Parts smaller than this share of the largest one are specks. A hand can cut an object in two, so real parts stay. */
const SPECK = 0.05;
/** Holes smaller than this share of the object are mistakes. The hole in a mug's handle is larger. */
const PINHOLE = 0.003;

/** Shrinks a square RGBA picture, white on black, to an outline. */
export function fromRgba(rgba: Uint8ClampedArray, side: number): Uint8Array {
  const step = side / GRID;
  const mask = new Uint8Array(GRID * GRID);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      let sum = 0;
      for (let v = 0; v < step; v++) for (let u = 0; u < step; u++) sum += rgba[((y * step + v) * side + x * step + u) * 4];
      mask[y * GRID + x] = Math.round(sum / (step * step));
    }
  }
  return mask;
}

/** Share of the view that is object. */
export function areaOf(mask: Uint8Array): number {
  let count = 0;
  for (const value of mask) if (value >= INSIDE) count++;
  return count / mask.length;
}

/** Share of the view that is object in both. */
export function sharedArea(a: Uint8Array, b: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < a.length; i++) if (a[i] >= INSIDE && b[i] >= INSIDE) count++;
  return count / a.length;
}

export function contains(mask: Uint8Array, { x, y }: Point): boolean {
  const cell = (v: number) => Math.min(GRID - 1, Math.max(0, Math.floor(v * GRID)));
  return mask[cell(y) * GRID + cell(x)] >= INSIDE;
}

export function boxAround(mask: Uint8Array): Box | null {
  let [left, top, right, bottom] = [GRID, GRID, -1, -1];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (mask[y * GRID + x] < INSIDE) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return right < 0 ? null : { left: left / GRID, top: top / GRID, right: (right + 1) / GRID, bottom: (bottom + 1) / GRID };
}

export const WHOLE: Box = { left: 0, top: 0, right: 1, bottom: 1 };
/** Outlines end up to this many pixels before the edge of the picture. */
const SHY = 2;

/** Share of the outermost pixels of the picture that are object. `frame` is the part of the view that the picture fills. */
export function edgeShare(mask: Uint8Array, frame: Box): number {
  const [left, top] = [Math.ceil(frame.left * GRID), Math.ceil(frame.top * GRID)];
  const [right, bottom] = [Math.floor(frame.right * GRID) - 1, Math.floor(frame.bottom * GRID) - 1];
  const on = (x: number, y: number) => mask[y * GRID + x] >= INSIDE;
  const shy = [...Array(SHY + 1).keys()];
  let count = 0;
  for (let x = left; x <= right; x++) for (const near of [(d: number) => top + d, (d: number) => bottom - d]) if (shy.some((d) => on(x, near(d)))) count++;
  for (let y = top; y <= bottom; y++) for (const near of [(d: number) => left + d, (d: number) => right - d]) if (shy.some((d) => on(near(d), y))) count++;
  return count / (2 * (right - left + bottom - top + 2));
}

/** Up to `count` points well inside the object and far from each other, starting with `first`. */
export function spreadPoints(mask: Uint8Array, first: Point, count: number): Point[] {
  const depth = depths(mask);
  const least = Math.max(3, depth.reduce((a, b) => Math.max(a, b), 0) * 0.25);
  const points = [first];
  while (points.length < count) {
    let farthest = 0;
    let at = -1;
    for (let i = 0; i < depth.length; i++) {
      if (depth[i] < least) continue;
      let nearest = Infinity;
      for (const { x, y } of points) nearest = Math.min(nearest, Math.hypot(x - middleX(i), y - middleY(i)));
      if (nearest > farthest) [farthest, at] = [nearest, i];
    }
    if (at < 0 || farthest < 0.03) break;
    points.push({ x: middleX(at), y: middleY(at) });
  }
  return points;
}

/** The point farthest from any edge of the object. */
export function deepestPoint(mask: Uint8Array): Point {
  const depth = depths(mask);
  let best = 0;
  depth.forEach((d, i) => { if (d > depth[best]) best = i; });
  return { x: middleX(best), y: middleY(best) };
}

const middleX = (i: number) => ((i % GRID) + 0.5) / GRID;
const middleY = (i: number) => (Math.floor(i / GRID) + 0.5) / GRID;

/** For every pixel, how many steps it is to the nearest pixel outside the object. */
function depths(mask: Uint8Array): Float32Array {
  const depth = new Float32Array(mask.length);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= GRID || y >= GRID ? 0 : depth[y * GRID + x]);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (mask[y * GRID + x] >= INSIDE) depth[y * GRID + x] = 1 + Math.min(at(x - 1, y), at(x, y - 1), at(x - 1, y - 1), at(x + 1, y - 1));
    }
  }
  for (let y = GRID - 1; y >= 0; y--) {
    for (let x = GRID - 1; x >= 0; x--) {
      const i = y * GRID + x;
      if (depth[i]) depth[i] = Math.min(depth[i], 1 + Math.min(at(x + 1, y), at(x, y + 1), at(x + 1, y + 1), at(x - 1, y + 1)));
    }
  }
  return depth;
}

/** Share of the view taken by the connected part of the object that a point is on. */
export function partArea(mask: Uint8Array, point: Point): number {
  if (!contains(mask, point)) return 0;
  const cell = (v: number) => Math.min(GRID - 1, Math.max(0, Math.floor(v * GRID)));
  const at = cell(point.y) * GRID + cell(point.x);
  return patches(mask, GRID, true).find((p) => p.pixels.includes(at))!.pixels.length / mask.length;
}

/** Removes specks and fills pinholes. */
export function tidy(mask: Uint8Array, width: number, speck = SPECK): Uint8Array {
  const parts = patches(mask, width, true);
  const largest = Math.max(0, ...parts.map((p) => p.pixels.length));
  const clean = new Uint8Array(mask.length);
  for (const { pixels } of parts) {
    if (pixels.length < largest * speck) continue;
    for (const i of pixels) {
      clean[i] = mask[i];
      // The soft rim around what stays.
      if (mask[i - 1] < INSIDE) clean[i - 1] = mask[i - 1];
      if (mask[i + 1] < INSIDE) clean[i + 1] = mask[i + 1];
      if (mask[i - width] < INSIDE) clean[i - width] = mask[i - width];
      if (mask[i + width] < INSIDE) clean[i + width] = mask[i + width];
    }
  }
  for (const { pixels, atEdge } of patches(clean, width, false)) {
    if (!atEdge && pixels.length <= Math.max(1, largest * PINHOLE)) for (const i of pixels) clean[i] = 255;
  }
  return clean;
}

/** The same with this many pixels more all around. */
export function thicker(mask: Uint8Array, width: number, by: number): Uint8Array {
  const height = mask.length / width;
  const wide = mask.slice();
  for (let dy = -by; dy <= by; dy++) {
    for (let dx = -by; dx <= by; dx++) {
      if (dx * dx + dy * dy > by * by + 0.5) continue;
      for (let y = Math.max(0, -dy); y < Math.min(height, height - dy); y++) {
        for (let x = Math.max(0, -dx); x < Math.min(width, width - dx); x++) {
          const i = y * width + x;
          wide[i] = Math.max(wide[i], mask[i + dy * width + dx]);
        }
      }
    }
  }
  return wide;
}

interface Patch {
  pixels: Int32Array;
  atEdge: boolean;
}

/**
 * Connected patches of object, or of what is not object. They share one block of
 * memory: this runs for every picture, and Safari lets hundreds of megabytes of
 * small leftovers pile up before it cleans up.
 */
export function patches(mask: Uint8Array, width: number, inside: boolean): Patch[] {
  const height = mask.length / width;
  const seen = new Uint8Array(mask.length);
  const pixels = new Int32Array(mask.length);
  const found: Patch[] = [];
  let end = 0;
  const visit = (i: number) => {
    if (seen[i] || mask[i] >= INSIDE !== inside) return;
    seen[i] = 1;
    pixels[end++] = i;
  };
  for (let from = 0; from < mask.length; from++) {
    const start = end;
    visit(from);
    if (end === start) continue;
    let atEdge = false;
    for (let n = start; n < end; n++) {
      const i = pixels[n];
      const x = i % width;
      const y = (i - x) / width;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) atEdge = true;
      if (x > 0) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (y > 0) visit(i - width);
      if (y < height - 1) visit(i + width);
    }
    found.push({ pixels: pixels.subarray(start, end), atEdge });
  }
  return found;
}
