// Reads square views out of the scan's pictures, holding one decoded picture at a time.

import { insidePicture } from '../shape/window';
import type { PictureSize, View } from './views';

/** Pixels a side of what the models look at. Both scale everything to this. */
export const VIEW_PIXELS = 512;

export class Pictures {
  private readonly canvas = new OffscreenCanvas(VIEW_PIXELS, VIEW_PIXELS);
  private readonly context = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private open: { index: number; bitmap: ImageBitmap } | null = null;
  private drawn: { index: number; view: View; pixels: ImageData } | null = null;

  private readonly blobs = new Map<number, Blob>();

  constructor() {
    this.context.imageSmoothingQuality = 'high';
  }

  /** Gives a picture its number, which may have been another picture's. */
  add(index: number, blob: Blob): void {
    this.blobs.set(index, blob);
    if (this.open?.index === index) this.shut();
    if (this.drawn?.index === index) this.drawn = null;
  }

  /** Lets go of all others. */
  keepOnly(indices: number[]): void {
    for (const index of this.blobs.keys()) if (!indices.includes(index)) this.blobs.delete(index);
  }

  async size(index: number): Promise<PictureSize> {
    const { width, height } = await this.decode(index);
    return { width, height };
  }

  /** Black where the view reaches past the picture. */
  async view(index: number, view: View): Promise<ImageData> {
    const before = this.drawn;
    if (before?.index === index && before.view.x === view.x && before.view.y === view.y && before.view.size === view.size) return before.pixels;
    const bitmap = await this.decode(index);
    this.context.fillRect(0, 0, VIEW_PIXELS, VIEW_PIXELS);
    // Safari draws nothing at all when any of the source lies outside the picture.
    const part = insidePicture(view, bitmap.width, bitmap.height, VIEW_PIXELS);
    if (part) this.context.drawImage(bitmap, ...part.from, ...part.to);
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
    this.blobs.clear();
    this.canvas.width = this.canvas.height = 0; // iOS frees canvas memory late otherwise.
  }

  private async decode(index: number): Promise<ImageBitmap> {
    if (this.open?.index === index) return this.open.bitmap;
    this.shut();
    const blob = this.blobs.get(index);
    if (!blob) throw new Error(`Picture ${index} is not here`);
    const bitmap = await createImageBitmap(blob);
    this.open = { index, bitmap };
    return bitmap;
  }

  private shut(): void {
    this.open?.bitmap.close();
    this.open = null;
  }
}
