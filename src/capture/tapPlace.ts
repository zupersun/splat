export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where a tap on the video landed, in shares of the whole picture. The video
 * fills its box, so parts of the picture stick out past the edges.
 */
export function tapPlace(x: number, y: number, box: Box, pictureWidth: number, pictureHeight: number): { x: number; y: number } {
  const scale = Math.max(box.width / pictureWidth, box.height / pictureHeight);
  const share = (at: number, start: number, size: number, picture: number) =>
    Math.min(1, Math.max(0, 0.5 + (at - start - size / 2) / (picture * scale)));
  return { x: share(x, box.left, box.width, pictureWidth), y: share(y, box.top, box.height, pictureHeight) };
}
