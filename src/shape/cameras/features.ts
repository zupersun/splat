// Distinctive points in one picture. Those of the room tell where the camera
// was. Those of the object must stay out of that, because the person may turn
// it; they tell when it was turned, and how its sides fit together.

import { detectSift } from 'splat.js/sift';
import { bodyOf } from '../body';
import type { Outline } from '../shot';
import { windowAround } from '../shot';
import type { Vec3 } from '../vec';
import { insidePicture } from '../window';

export interface Features {
  n: number;
  /** In pixels of the picture as it is given to the solver, from its left and top edge. */
  x: Float32Array;
  y: Float32Array;
  scale: Float32Array;
  angle: Float32Array;
  /** What the surroundings look like, 128 numbers each. */
  look: Uint8Array;
}

export interface ObjectFeatures extends Features {
  /** Red, green and blue as shares, so that brightness hardly counts. Three numbers each. */
  tint: Float32Array;
}

export interface PictureFeatures {
  /** Of the picture as it is given to the solver. */
  width: number;
  height: number;
  /**
   * Brightness from 0 to 65535, see `putAway` and `grayIn`. The solver fine-tunes its matches on it. These take half the
   * room of fractions. Bytes took a quarter, but the rounding cost two real scans 2 and 3 of their pictures.
   */
  gray: Blob;
  /** The picture again at a quarter of the size, in red, green and blue. */
  colours: Uint8Array;
  room: Features;
  object: ObjectFeatures;
}

const MOST_IN_ROOM = 2500;
const MOST_ON_OBJECT = 900;
/** The object is looked at this large at most. */
const OBJECT_PIXELS = 480;
/**
 * Accept detail this much fainter than Splat.js does by default. On a plain
 * table the default left a computer-made cube's cameras up to 43 degrees off.
 */
const FAINT_DETAIL = 0.4;
/** Room features may not touch the object, even where the outline is unsure. */
const BESIDE = 40;
const ON = 128;
/** The detector counts from the middle of the first pixel. Everything else here, the solver's cameras included, counts from the picture's edge. */
const TO_EDGE = 0.5;

/**
 * What stands out in a whole picture, room and object alike. It takes the
 * longest and needs no outline, so it is done while the person is still filming.
 */
export interface Sightings extends Features {
  /** Of the picture as it is given to the solver. */
  width: number;
  height: number;
}

export function findSightings(image: ImageBitmap, solvePixels: number, ahead?: Sightings): Sightings {
  const { width: w, height: h } = sizeAt(image, solvePixels);
  if (ahead?.width === w && ahead.height === h) return ahead;
  const { gray, width, height, canvas } = small(image, solvePixels);
  canvas.width = canvas.height = 0;
  return sightingsIn(gray, width, height);
}

function sightingsIn(gray: Float32Array, width: number, height: number): Sightings {
  const { n, x, y, scale, angle, desc } = detectSift(gray, width, height, MOST_IN_ROOM, 0, FAINT_DETAIL);
  return { width, height, n, x: x.map((v) => v + TO_EDGE), y: y.map((v) => v + TO_EDGE), scale, angle, look: desc };
}

function sizeAt(image: ImageBitmap, solvePixels: number) {
  const shrink = Math.min(1, solvePixels / Math.max(image.width, image.height));
  return { shrink, width: Math.round(image.width * shrink), height: Math.round(image.height * shrink) };
}

function small(image: ImageBitmap, solvePixels: number) {
  const { shrink, width, height } = sizeAt(image, solvePixels);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  // Splat.js found that smoother shrinking places fewer cameras, so leave the setting alone.
  context.drawImage(image, 0, 0, width, height);
  const rgba = context.getImageData(0, 0, width, height).data;
  return { gray: grayOf(rgba), rgba, width, height, shrink, canvas, context };
}

/** `ahead` is what findSightings found in this picture. `onPart` is told whenever a part of the work is done. */
export function findFeatures(image: ImageBitmap, outline: Outline | null, solvePixels: number, ahead?: Sightings, onPart: (part: 'pixels' | 'room' | 'object') => void = () => {}): PictureFeatures & { whole: Sightings } {
  const { gray, rgba, width, height, shrink, canvas, context } = small(image, solvePixels);
  onPart('pixels');
  const whole = ahead?.width === width && ahead.height === height ? ahead : sightingsIn(gray, width, height);
  const beside: number[] = [];
  for (let i = 0; i < whole.n; i++) if (!outline || valueAt(outline, whole.x[i] / width, whole.y[i] / height) <= BESIDE) beside.push(i);
  const room: Features = {
    n: beside.length,
    x: Float32Array.from(beside, (i) => whole.x[i]),
    y: Float32Array.from(beside, (i) => whole.y[i]),
    scale: Float32Array.from(beside, (i) => whole.scale[i]),
    angle: Float32Array.from(beside, (i) => whole.angle[i]),
    look: new Uint8Array(beside.length * 128),
  };
  beside.forEach((i, to) => room.look.set(whole.look.subarray(i * 128, i * 128 + 128), to * 128));
  onPart('room');
  const object = outline ? onObject(image, bodyOf(outline), canvas, context, shrink) : nothing();
  onPart('object');
  canvas.width = canvas.height = 0;
  return { width, height, gray: putAway(gray), colours: fewerColours(rgba, width, height), room, object, whole };
}

/**
 * Out of the page's memory. This is 1 MB for every picture, more than all else that is found in it, and only looking for
 * cameras and sorting by print need it.
 */
export const putAway = (gray: Float32Array): Blob => new Blob([Uint16Array.from(gray, (v) => Math.round(v * 65535))]);

export const grayIn = async ({ gray }: Pick<PictureFeatures, 'gray'>): Promise<Uint16Array<ArrayBuffer>> => new Uint16Array(await gray.arrayBuffer());

/** How much smaller `colours` is. */
export const FEWER = 4;

function fewerColours(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const [w, h] = [Math.floor(width / FEWER), Math.floor(height / FEWER)];
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let k = 0; k < 3; k++) {
        let sum = 0;
        for (let b = 0; b < FEWER; b++) for (let a = 0; a < FEWER; a++) sum += rgba[((y * FEWER + b) * width + x * FEWER + a) * 4 + k];
        out[(y * w + x) * 3 + k] = sum / FEWER ** 2;
      }
    }
  }
  return out;
}

const nothing = (): ObjectFeatures => ({ n: 0, x: new Float32Array(0), y: new Float32Array(0), scale: new Float32Array(0), angle: new Float32Array(0), look: new Uint8Array(0), tint: new Float32Array(0) });

function onObject(image: ImageBitmap, outline: Outline, canvas: OffscreenCanvas, context: OffscreenCanvasRenderingContext2D, shrink: number): ObjectFeatures {
  const window = windowAround(outline, image.width);
  if (!window) return nothing();
  const size = Math.min(OBJECT_PIXELS, Math.round(window.size));
  const part = insidePicture(window, image.width, image.height, size);
  if (!part) return nothing();
  canvas.width = canvas.height = size;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, ...part.from, ...part.to);
  const rgba = context.getImageData(0, 0, size, size).data;
  const found = detectSift(grayOf(rgba), size, size, MOST_ON_OBJECT, 0, FAINT_DETAIL);
  const grow = window.size / size;
  const kept: number[] = [];
  for (let i = 0; i < found.n; i++) {
    const around = found.scale[i] * 1.5 + 2;
    // Detail that reaches past the outline belongs to what is behind the object.
    const inside = [[0, 0], [around, 0], [-around, 0], [0, around], [0, -around]].every(
      ([a, b]) => valueAt(outline, (window.x + (found.x[i] + TO_EDGE + a) * grow) / image.width, (window.y + (found.y[i] + TO_EDGE + b) * grow) / image.height) >= ON,
    );
    if (inside) kept.push(i);
  }
  const look = new Uint8Array(kept.length * 128);
  const tint = new Float32Array(kept.length * 3);
  kept.forEach((i, to) => {
    look.set(found.desc.subarray(i * 128, i * 128 + 128), to * 128);
    tint.set(tintAround(rgba, size, found.x[i], found.y[i], Math.max(2, found.scale[i] * 2.5)), to * 3);
  });
  return {
    n: kept.length,
    x: Float32Array.from(kept, (i) => (window.x + (found.x[i] + TO_EDGE) * grow) * shrink),
    y: Float32Array.from(kept, (i) => (window.y + (found.y[i] + TO_EDGE) * grow) * shrink),
    scale: Float32Array.from(kept, (i) => found.scale[i] * grow * shrink),
    angle: Float32Array.from(kept, (i) => found.angle[i]),
    look,
    tint,
  };
}

function grayOf(rgba: Uint8ClampedArray): Float32Array {
  const gray = new Float32Array(rgba.length / 4);
  for (let i = 0; i < gray.length; i++) gray[i] = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
  return gray;
}

/** `x` and `y` run from 0 to 1 across the picture. */
function valueAt({ mask, width, height }: Outline, x: number, y: number): number {
  const u = Math.floor(x * width);
  const v = Math.floor(y * height);
  return u < 0 || v < 0 || u >= width || v >= height ? 0 : mask[v * width + u];
}

function tintAround(rgba: Uint8ClampedArray, size: number, x: number, y: number, radius: number): Vec3 {
  const sum = [0, 0, 0];
  for (let b = -2; b <= 2; b++) {
    for (let a = -2; a <= 2; a++) {
      const u = Math.max(0, Math.min(size - 1, Math.round(x + (a * radius) / 2)));
      const v = Math.max(0, Math.min(size - 1, Math.round(y + (b * radius) / 2)));
      for (let k = 0; k < 3; k++) sum[k] += rgba[(v * size + u) * 4 + k];
    }
  }
  const total = sum[0] + sum[1] + sum[2] + 600; // Keeps dark spots from having a wild tint.
  return sum.map((v) => v / total) as Vec3;
}

export interface LookAlike {
  /** Numbers of the two features. */
  a: number;
  b: number;
}

/** A match must look this much more alike than the next best one. */
const RATIO = 0.8;
/**
 * And differ less than this, squared, for looks of length 512. Only for a
 * feature without a second candidate: at the usual limit of 0.7 radians, a
 * blurred scan of a teapot lost the matches that told which way up it was.
 */
const UNRELATED = (2 - 2 * Math.cos(1)) * 512 ** 2;
/** Tints further apart than this are not the same spot. */
const OTHER_TINT = 0.07;

export function sameTint(a: ObjectFeatures, i: number, b: ObjectFeatures, j: number): boolean {
  let apart = 0;
  for (let k = 0; k < 3; k++) apart += Math.abs(a.tint[i * 3 + k] - b.tint[j * 3 + k]);
  return apart <= OTHER_TINT;
}

/** Features that look alike in two pictures. Of b's, only every so many are tried. */
export function lookAlikes(a: Features & { tint?: Float32Array }, b: Features & { tint?: Float32Array }, every = 1): LookAlike[] {
  // The best partner of every feature in a, among those that chose it.
  const taken = new Map<number, { partner: number; off: number }>();
  const found = { partner: -1, best: 0, next: 0 };
  for (let i = 0; i < b.n; i += every) {
    mostAlike(a, b, i, found);
    const { partner, best, next } = found;
    if (partner < 0 || best >= RATIO ** 2 * next) continue;
    const rival = taken.get(partner);
    if (!rival || best < rival.off) taken.set(partner, { partner: i, off: best });
  }
  return [...taken].map(([j, { partner }]) => ({ a: j, b: partner }));
}

/** Finds the feature of `a` that looks most like feature `i` of `b`, and how far off it and the second best are. */
function mostAlike({ n, look, tint }: Features & { tint?: Float32Array }, b: Features & { tint?: Float32Array }, i: number, found: { partner: number; best: number; next: number }): void {
  const [lookB, tintB] = [b.look, b.tint];
  let best = UNRELATED / RATIO ** 2;
  let next = best;
  let partner = -1;
  for (let j = 0; j < n; j++) {
    if (tint && tintB && Math.abs(tint[j * 3] - tintB[i * 3]) + Math.abs(tint[j * 3 + 1] - tintB[i * 3 + 1]) + Math.abs(tint[j * 3 + 2] - tintB[i * 3 + 2]) > OTHER_TINT) continue;
    let off = 0;
    // Most are given up after a few numbers. Asking that after every single one would take longer than it saves.
    for (let p = j * 128, q = i * 128, end = p + 128; p < end && off < next; p += 8, q += 8) {
      const d0 = look[p] - lookB[q];
      const d1 = look[p + 1] - lookB[q + 1];
      const d2 = look[p + 2] - lookB[q + 2];
      const d3 = look[p + 3] - lookB[q + 3];
      const d4 = look[p + 4] - lookB[q + 4];
      const d5 = look[p + 5] - lookB[q + 5];
      const d6 = look[p + 6] - lookB[q + 6];
      const d7 = look[p + 7] - lookB[q + 7];
      off += d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3 + d4 * d4 + d5 * d5 + d6 * d6 + d7 * d7;
    }
    if (off < best) {
      next = best;
      best = off;
      partner = j;
    } else if (off < next) next = off;
  }
  found.partner = partner;
  found.best = best;
  found.next = next;
}
