import { turnPoint, turnSize, type Turned } from '../device/quarters';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A picture as it is on the screen, turned anticlockwise and in the middle of its box. */
export interface Shown {
  width: number;
  height: number;
  turned: Turned;
  /** It fills the box, so parts of it stick out past the edges. Otherwise all of it is in the box. */
  fills: boolean;
}

/** Where a tap landed, in shares of the picture as it is kept. */
export function tapPlace(x: number, y: number, box: Box, { fills, turned, ...size }: Shown): { x: number; y: number } {
  const { width, height } = turnSize(size, turned);
  const scale = Math[fills ? 'max' : 'min'](box.width / width, box.height / height);
  const share = (at: number, start: number, room: number, picture: number) =>
    Math.min(1, Math.max(0, 0.5 + (at - start - room / 2) / (picture * scale)));
  return turnPoint({ x: share(x, box.left, box.width, width), y: share(y, box.top, box.height, height) }, turned);
}
