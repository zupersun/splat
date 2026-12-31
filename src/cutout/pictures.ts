// Reads square views out of the scan's pictures, holding one decoded picture at a time.

import { quarterOf } from '../capture/motion';
import type { Turned } from '../device/quarters';
import { insidePicture } from '../shape/window';
import type { Numbered } from './cutout.worker';
import type { PictureSize, View } from './views';

/** Pixels a side of what the models look at. Both scale everything to this. */
export const VIEW_PIXELS = 512;

export class Pictures {
  private readonly canvas = new OffscreenCanvas(VIEW_PIXELS, VIEW_PIXELS);
  private readonly context = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private open: { index: number; bitmap: ImageBitmap } | null = null;
  private drawn: { index: number; view: View; pixels: ImageData } | null = null;

  private readonly shots = new Map<number, { picture: Blob; turned: Turned }>();

  constructor() {
    this.context.imageSmoothingQuality = 'high';
  }

  /** Gives a picture its number, which may have been another picture's. */
  add({ index, picture, up }: Numbered): void {
    this.shots.set(index, { picture, turned: quarterOf(up) });
    if (this.open?.index === index) this.shut();
    if (this.drawn?.index === index) this.drawn = null;
  }

  /** Lets go of all others. */
  keepOnly(indices: number[]): void {
    for (const index of this.shots.keys()) if (!indices.includes(index)) this.shots.delete(index);
  }

  async size(index: number): Promise<PictureSize> {
    const { width, height } = await this.decode(index);
    return { width, height };
  }

  /** How far clockwise `view` turns this picture, because the phone was not upright. On a picture on its side, the model took the table for the earbud that was tapped. */
  turned(index: number): Turned {
    return this.shot(index).turned;
  }

  /** Upright, see `turned`. Black where the view reaches past the picture. */
  async view(index: number, view: View): Promise<ImageData> {
    const before = this.drawn;
    if (before?.index === index && before.view.x === view.x && before.view.y === view.y && before.view.size === view.size) return before.pixels;
    const bitmap = await this.decode(index);
    this.context.fillRect(0, 0, VIEW_PIXELS, VIEW_PIXELS);
    // Safari draws nothing at all when any of the source lies outside the picture.
    const part = insidePicture(view, bitmap.width, bitmap.height, VIEW_PIXELS);
    const middle = VIEW_PIXELS / 2;
    this.context.setTransform(...turnAbout(middle, this.turned(index)));
    if (part) this.context.drawImage(bitmap, ...part.from, ...part.to);
    this.context.resetTransform();
    const pixels = this.context.getImageData(0, 0, VIEW_PIXELS, VIEW_PIXELS);
    this.drawn = { index, view, pixels };
    return pixels;
  }

  /** The whole picture, scaled down. */
  async small(index: number, width: number, height: number): Promise<ImageData> {
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(await this.decode(index), 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  }

  close(): void {
    this.shut();
    this.drawn = null;
    this.shots.clear();
    this.canvas.width = this.canvas.height = 0; // iOS frees canvas memory late otherwise.
  }

  private async decode(index: number): Promise<ImageBitmap> {
    if (this.open?.index === index) return this.open.bitmap;
    this.shut();
    const bitmap = await createImageBitmap(this.shot(index).picture);
    this.open = { index, bitmap };
    return bitmap;
  }

  private shot(index: number) {
    const shot = this.shots.get(index);
    if (!shot) throw new Error(`Picture ${index} is not here`);
    return shot;
  }

  private shut(): void {
    this.open?.bitmap.close();
    this.open = null;
  }
}

/** Turns a canvas about a place that is as far from the left as from the top. */
function turnAbout(middle: number, turned: Turned): [number, number, number, number, number, number] {
  const [c, s] = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[turned];
  return [c, s, -s, c, middle - c * middle + s * middle, middle - s * middle - c * middle];
}
