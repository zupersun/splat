// The models look at a square part of a picture: closer means finer outlines.

import type { CropWindow } from '../shape/window';
import { GRID, INSIDE, type Box, type Point } from './masks';

/** A square in picture pixels. It may reach past the edges of the picture. */
export type View = CropWindow;
/** A box in picture pixels. */
export type Region = Box;
export interface PictureSize {
  width: number;
  height: number;
}

/** Object pixels on the rim of a view before the object counts as cut off. */
const CUT_OFF = 2;

/** A view around a region. It only reaches past the picture when it is larger than the picture. */
export function viewAround(region: Region, size: number, { width, height }: PictureSize): View {
  const side = Math.round(Math.min(size, Math.max(width, height)));
  const place = (middle: number, length: number) =>
    Math.round(side <= length ? Math.min(length - side, Math.max(0, middle - side / 2)) : (length - side) / 2);
  return { x: place((region.left + region.right) / 2, width), y: place((region.top + region.bottom) / 2, height), size: side };
}

/** For an object that needs a wider view than the one around the tap. */
const ROOM = 1.6;
export const viewWith = (region: Region, size: PictureSize) => viewAround(region, Math.max(Math.min(size.width, size.height), longSide(region) * ROOM), size);

/** Where a box in a view lies in the picture. */
export const regionOf = (box: Box, view: View): Region => ({
  left: view.x + box.left * view.size,
  top: view.y + box.top * view.size,
  right: view.x + box.right * view.size,
  bottom: view.y + box.bottom * view.size,
});

/** Where a part of the picture lies in a view, as far as it is in there. */
export function boxIn(region: Region, view: View): Box {
  const inside = (v: number, from: number) => Math.min(1, Math.max(0, (v - from) / view.size));
  return { left: inside(region.left, view.x), top: inside(region.top, view.y), right: inside(region.right, view.x), bottom: inside(region.bottom, view.y) };
}

/** The part of a view that the picture fills. */
export const frameOf = ({ width, height }: PictureSize, view: View): Box => boxIn({ left: 0, top: 0, right: width, bottom: height }, view);

/** Where the picture lies in a view. It goes on outside a view that is smaller. */
export const pictureIn = ({ width, height }: PictureSize, { x, y, size }: View): Box => ({ left: -x / size, top: -y / size, right: (width - x) / size, bottom: (height - y) / size });

/** A place in the picture, in pixels, as a place in the view. Null when it is not in there. */
export function pointIn({ x, y }: Point, view: View): Point | null {
  const [u, v] = [(x - view.x) / view.size, (y - view.y) / view.size];
  return u > 0 && v > 0 && u < 1 && v < 1 ? { x: u, y: v } : null;
}

/** A tap on the very edge of a picture, just inside it, because `pointIn` and the models only take places inside. */
export function notOnTheEdge({ x, y }: Point): Point {
  const inside = (v: number) => Math.min(0.998, Math.max(0.002, v));
  return { x: inside(x), y: inside(y) };
}

export const longSide = (region: Region) => Math.max(region.right - region.left, region.bottom - region.top);

/** Whether the object goes on outside the view, where there is more picture. */
export function cutOff(mask: Uint8Array, view: View, { width, height }: PictureSize): boolean {
  const last = GRID - 1;
  const rims: [boolean, (i: number) => number][] = [
    [view.x > 0, (i) => i * GRID],
    [view.x + view.size < width, (i) => i * GRID + last],
    [view.y > 0, (i) => i],
    [view.y + view.size < height, (i) => last * GRID + i],
  ];
  let touching = 0;
  for (const [morePicture, at] of rims) {
    if (morePicture) for (let i = 0; i < GRID; i++) if (mask[at(i)] >= INSIDE) touching++;
  }
  return touching > CUT_OFF;
}

/** Outlines end up to this many pixels before the rim of their view. */
const SHY = 2;

/** How much of the picture's edge the object lies on, in pixels of the outline. There it goes on outside the picture. */
export function onPictureEdge(mask: Uint8Array, view: View, { width, height }: PictureSize): number {
  const cell = (at: number, from: number) => Math.floor(((at - from) / view.size) * GRID);
  const [left, right] = [cell(0.5, view.x), cell(width - 0.5, view.x)];
  const [top, bottom] = [cell(0.5, view.y), cell(height - 0.5, view.y)];
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < GRID && y < GRID && mask[y * GRID + x] >= INSIDE;
  const near = [...Array(SHY + 1).keys()];
  let count = 0;
  for (let i = 0; i < GRID; i++) {
    for (const reached of [(d: number) => on(left + d, i), (d: number) => on(right - d, i), (d: number) => on(i, top + d), (d: number) => on(i, bottom - d)]) if (near.some(reached)) count++;
  }
  return count;
}

/** The same for something as thin as a straw, of which only a pixel or two may touch the rim. `box` is around the outline. */
export function reachesRim({ left, top, right, bottom }: Box, view: View, { width, height }: PictureSize): boolean {
  const near = SHY / GRID;
  return (view.x > 0 && left <= near) || (view.y > 0 && top <= near) || (view.x + view.size < width && right >= 1 - near) || (view.y + view.size < height && bottom >= 1 - near);
}

/** The outline in a view as an outline of the whole picture, `outWidth` by `outHeight`. */
export function paste(mask: Uint8Array, view: View, picture: PictureSize, outWidth: number, outHeight: number): Uint8Array {
  const whole = new Uint8Array(outWidth * outHeight);
  const step = picture.width / outWidth;
  const perPixel = (step / view.size) * GRID;
  /** For every row or column that comes out, where it starts and ends in the view. */
  const spans = (count: number, origin: number) => {
    const span = new Int32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const from = ((i * step - origin) / view.size) * GRID;
      span[i * 2] = Math.floor(from);
      span[i * 2 + 1] = Math.max(Math.floor(from) + 1, Math.ceil(from + perPixel));
    }
    return span;
  };
  const rows = spans(outHeight, view.y);
  const columns = spans(outWidth, view.x);
  for (let y = 0; y < outHeight; y++) {
    const top = rows[y * 2];
    const bottom = rows[y * 2 + 1];
    if (bottom <= 0 || top >= GRID) continue;
    for (let x = 0; x < outWidth; x++) {
      const left = columns[x * 2];
      const right = columns[x * 2 + 1];
      if (right <= 0 || left >= GRID) continue;
      let sum = 0;
      for (let v = Math.max(0, top); v < Math.min(GRID, bottom); v++) for (let u = Math.max(0, left); u < Math.min(GRID, right); u++) sum += mask[v * GRID + u];
      whole[y * outWidth + x] = Math.round(sum / ((bottom - top) * (right - left)));
    }
  }
  return whole;
}

/** An outline in one view as it is in another. */
export function moved(mask: Uint8Array, from: View, to: View): Uint8Array {
  const cell = (i: number, start: number) => Math.floor(((start + ((i + 0.5) / GRID) * to.size) / from.size) * GRID);
  return Uint8Array.from(mask, (_, i) => {
    const x = cell(i % GRID, to.x - from.x);
    const y = cell(Math.floor(i / GRID), to.y - from.y);
    return x < 0 || y < 0 || x >= GRID || y >= GRID ? 0 : mask[y * GRID + x];
  });
}

/** The other way round: what a view shows of an outline of the whole picture. */
export function cutFrom(whole: Uint8Array, width: number, view: View, picture: PictureSize): Uint8Array {
  const height = whole.length / width;
  const mask = new Uint8Array(GRID * GRID);
  const at = (i: number, from: number, scale: number) => Math.floor((from + ((i + 0.5) / GRID) * view.size) * scale);
  for (let y = 0; y < GRID; y++) {
    const v = at(y, view.y, height / picture.height);
    if (v < 0 || v >= height) continue;
    for (let x = 0; x < GRID; x++) {
      const u = at(x, view.x, width / picture.width);
      if (u >= 0 && u < width) mask[y * GRID + x] = whole[v * width + u];
    }
  }
  return mask;
}
