// Tells the build in which pictures a hand holds or touches the object. A cheap
// guess from colour and shape, not a hand detector: skin is redder and pinker than
// what is usually around the object, and an arm reaches away from the object,
// unlike the glow of a red object on the table. It misses many tones of skin, and
// sees hands in wood. So nothing that people see while filming goes by it, see
// capture/rests.ts.

import { INSIDE } from './masks';

/** Longest side, in pixels, of the pictures this works on. */
export const HAND_PIXELS = 120;

/** What surrounds the object in one picture. */
export interface Surroundings {
  width: number;
  /** How red plus how pink every pixel is, or NO_SKIN where it cannot be skin or is the object. */
  warmth: Float32Array;
  /** Steps from the object, 0 on it. */
  distance: Float32Array;
  /** Side of a square as large as the object. */
  objectSide: number;
  /** The middle value of what lies right around the object. */
  usual: number;
}

const NO_SKIN = -1e9;
/** How much warmer than usual counts. Set on one real scan (a wooden desk) and the made-up ones. */
const WARMER = 14;
/** A hand reaches at least this far from the object, in object sides, or out of the picture. */
const REACH = 0.8;
/** Size of the smallest hand, as a share of the object. */
const SMALLEST = 0.15;
/** Darker than this, colours are noise. */
const DARK = 35;

/** `rgba` and `mask` show the same small picture. Null when the object is not in it. */
export function lookAround(rgba: Uint8ClampedArray, mask: Uint8Array, width: number, height: number): Surroundings | null {
  const area = mask.reduce((sum, v) => sum + (v >= INSIDE ? 1 : 0), 0);
  if (!area) return null;
  const objectSide = Math.sqrt(area);
  const distance = distances(mask, width, height);
  const warmth = new Float32Array(mask.length).fill(NO_SKIN);
  const around: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    if (0.299 * r + 0.587 * g + 0.114 * b < DARK) continue;
    // Brightness-free colour as in video: how much redder and how much bluer than grey.
    const red = 0.5 * r - 0.419 * g - 0.081 * b;
    const blue = -0.169 * r - 0.331 * g + 0.5 * b;
    const warm = 2 * red + blue;
    if (distance[i] >= 2 && distance[i] <= objectSide * 0.25 + 2) around.push(warm);
    if (distance[i] > 0 && red > 12 && red < 55 && blue < 0) warmth[i] = warm;
  }
  return { width, warmth, distance, objectSide, usual: middle(around) };
}

/** One answer per picture, in the same order. Needs the whole scan, to know what is usual. */
export function handsNear(scan: (Surroundings | null)[]): boolean[] {
  const usual = middle(scan.flatMap((s) => (s ? [s.usual] : [])));
  return scan.map((s) => s !== null && largestReach(s, usual + WARMER) >= SMALLEST);
}

/** The same for work that is done ahead while filming, one picture after another. It knows only what was usual so far. */
export class HandWatch {
  private readonly usual: number[] = [];

  add(surroundings: Surroundings | null): boolean {
    if (!surroundings) return false;
    this.usual.push(surroundings.usual);
    return largestReach(surroundings, middle(this.usual) + WARMER) >= SMALLEST;
  }
}

/** Size, as a share of the object, of the largest warm patch that touches the object and reaches away from it. */
function largestReach({ width, warmth, distance, objectSide }: Surroundings, limit: number): number {
  const height = warmth.length / width;
  const seen = new Uint8Array(warmth.length);
  let largest = 0;
  for (let from = 0; from < warmth.length; from++) {
    if (seen[from] || warmth[from] <= limit) continue;
    const patch = [from];
    seen[from] = 1;
    let touches = false;
    let reaches = false;
    for (let n = 0; n < patch.length; n++) {
      const i = patch[n];
      const x = i % width;
      const y = (i - x) / width;
      const atEdge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      if (distance[i] <= 2) touches = true;
      if (distance[i] >= REACH * objectSide || (atEdge && distance[i] > 0.3 * objectSide)) reaches = true;
      for (const next of [x > 0 ? i - 1 : i, x < width - 1 ? i + 1 : i, y > 0 ? i - width : i, y < height - 1 ? i + width : i]) {
        if (seen[next] || warmth[next] <= limit) continue;
        seen[next] = 1;
        patch.push(next);
      }
    }
    if (touches && reaches) largest = Math.max(largest, patch.length / objectSide ** 2);
  }
  return largest;
}

function distances(mask: Uint8Array, width: number, height: number): Float32Array {
  const distance = Float32Array.from(mask, (v) => (v >= INSIDE ? 0 : width + height));
  const relax = (i: number, from: number) => { distance[i] = Math.min(distance[i], distance[from] + 1); };
  for (let i = 0; i < mask.length; i++) {
    if (i % width) relax(i, i - 1);
    if (i >= width) relax(i, i - width);
  }
  for (let i = mask.length - 1; i >= 0; i--) {
    if (i % width < width - 1) relax(i, i + 1);
    if (i < mask.length - width) relax(i, i + width);
  }
  return distance;
}

const middle = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;
