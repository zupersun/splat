/** A square in picture pixels. It may reach past the edges of the picture. */
export interface CropWindow {
  x: number;
  y: number;
  size: number;
}

type Rectangle = [x: number, y: number, width: number, height: number];

/**
 * The part of a window that has picture in it, and where that goes on a canvas
 * `pixels` wide. Safari draws nothing at all when any of the source is outside.
 */
export function insidePicture(window: CropWindow, width: number, height: number, pixels: number): { from: Rectangle; to: Rectangle } | null {
  const left = Math.max(0, window.x);
  const top = Math.max(0, window.y);
  const w = Math.min(width, window.x + window.size) - left;
  const h = Math.min(height, window.y + window.size) - top;
  if (w <= 0 || h <= 0) return null;
  const scale = pixels / window.size;
  return { from: [left, top, w, h], to: [(left - window.x) * scale, (top - window.y) * scale, w * scale, h * scale] };
}
