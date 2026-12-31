// Quarter turns of pictures, and of places and outlines in them. All go
// clockwise. Places are in shares of the picture.

import { GRID, type Box, type Point } from '../cutout/masks';

/** Degrees. */
export type Turned = 0 | 90 | 180 | 270;
interface Size {
  width: number;
  height: number;
}

export const back = (turned: Turned) => ((360 - turned) % 360) as Turned;

export const turnSize = ({ width, height }: Size, turned: Turned): Size => (turned % 180 ? { width: height, height: width } : { width, height });

/** Where a place is after its picture was turned. */
export function turnPoint({ x, y }: Point, turned: Turned): Point {
  return { 0: { x, y }, 90: { x: 1 - y, y: x }, 180: { x: 1 - x, y: 1 - y }, 270: { x: y, y: 1 - x } }[turned];
}

export function turnBox({ left, top, right, bottom }: Box, turned: Turned): Box {
  const [a, b] = [turnPoint({ x: left, y: top }, turned), turnPoint({ x: right, y: bottom }, turned)];
  return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
}

/** For an outline as the models give it, GRID squares both ways. */
export function turnMask(mask: Uint8Array, turned: Turned): Uint8Array {
  if (!turned) return mask;
  const out = new Uint8Array(mask.length);
  const last = GRID - 1;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const to = turned === 90 ? x * GRID + last - y : turned === 180 ? (last - y) * GRID + last - x : (last - x) * GRID + y;
      out[to] = mask[y * GRID + x];
    }
  }
  return out;
}

/** Fills the canvas with a picture that is turned on the way. */
export function drawTurned(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, picture: CanvasImageSource, turned: Turned): void {
  const { width, height } = context.canvas;
  if (!turned) return context.drawImage(picture, 0, 0, width, height);
  const from = turnSize({ width, height }, turned);
  context.save();
  context.translate(width / 2, height / 2);
  context.rotate((turned * Math.PI) / 180);
  context.drawImage(picture, -from.width / 2, -from.height / 2, from.width, from.height);
  context.restore();
}
