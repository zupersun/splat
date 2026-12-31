// Guesses how far away the object is in every picture, a few pictures at a time. The model compares them, so which ones it
// sees together matters. They go by their numbers, never by what happened to be ready, so that a scan always gives the same.

import type { WindowGuess } from '../shape/surface/guessed';
import { windowAround, type Outline } from '../shape/shot';
import { insidePicture } from '../shape/window';
import type { DepthNet } from './net';

/** So many pictures after each other are looked at together. With four, the guesses were less alike, and more take more memory. */
export const TOGETHER = 8;
/** Pixels a side that the model gets to see. With 392 the shapes were no better, and it took twice as long. */
const SIDE = 280;
/** The model was trained with colours that were evened out by these: red, green, blue. */
const [MIDDLE, SPREAD] = [[0.485, 0.456, 0.406], [0.229, 0.224, 0.225]];

export interface Pictured {
  image: Blob;
  /** Null when the object is not in the picture. */
  outline: Outline | null;
}

/** Collects pictures, in any order, until all of a group are there. */
export class Groups<T> {
  private readonly open = new Map<number, Map<number, T>>();

  constructor(private readonly ready: (group: { index: number; one: T }[]) => void) {}

  add(index: number, one: T): void {
    const group = Math.floor(index / TOGETHER);
    const some = this.open.get(group) ?? new Map<number, T>();
    this.open.set(group, some.set(index, one));
    if (some.size === TOGETHER) this.close(group);
  }

  /** There will be no more. */
  finish(): void {
    for (const group of [...this.open.keys()].sort((a, b) => a - b)) this.close(group);
  }

  private close(group: number): void {
    const some = [...this.open.get(group)!].sort(([a], [b]) => a - b);
    this.open.delete(group);
    this.ready(some.map(([index, one]) => ({ index, one })));
  }
}

/** In the order of `pictures`. Null where the object is not to be seen. */
export async function guessTogether(net: DepthNet, pictures: Pictured[]): Promise<(WindowGuess | null)[]> {
  const cut = [];
  for (const picture of pictures) cut.push(await cutFor(picture));
  const shown = cut.filter((one) => one !== null);
  if (!shown.length) return cut.map(() => null);
  const all = new Float32Array(shown.length * 3 * SIDE * SIDE);
  shown.forEach(({ colours }, i) => all.set(colours, i * colours.length));
  const { depths, lenses } = await net.look(all, SIDE);
  let next = 0;
  return cut.map((one) => {
    if (!one) return null;
    const i = next++;
    return { depth: depths[i], lens: lenses[i], size: SIDE, window: one.window };
  });
}

/** The square around the object, as the model wants it: all reds, then all greens, then all blues. */
async function cutFor({ image, outline }: Pictured): Promise<{ colours: Float32Array; window: WindowGuess['window'] } | null> {
  if (!outline) return null;
  const picture = await createImageBitmap(image);
  try {
    const { width, height } = picture;
    const window = windowAround(outline, width);
    const part = window && insidePicture(window, width, height, SIDE);
    if (!part) return null;
    const canvas = new OffscreenCanvas(SIDE, SIDE);
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(picture, ...part.from, ...part.to);
    const { data } = context.getImageData(0, 0, SIDE, SIDE);
    canvas.width = canvas.height = 0; // iOS frees canvas memory late otherwise.
    return { colours: evened(data), window: { x: window.x / width, y: window.y / width, size: window.size / width } };
  } finally {
    picture.close();
  }
}

function evened(rgba: Uint8ClampedArray): Float32Array {
  const count = rgba.length / 4;
  const out = new Float32Array(3 * count);
  for (let k = 0; k < 3; k++) for (let q = 0; q < count; q++) out[k * count + q] = (rgba[q * 4 + k] / 255 - MIDDLE[k]) / SPREAD[k];
  return out;
}
