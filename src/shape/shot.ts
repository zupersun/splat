// One picture of the scan, cut down to a window around the object. Everything
// after finding the cameras works on these, never on the whole pictures.

import { bodyOf } from './body';
import { insidePicture, type CropWindow } from './window';
import type { ObjectFeatures } from './cameras/features';
import type { Camera, Motion, Vec3 } from './vec';

/** The object in a picture: 255 on it, 0 beside it. Any size, as long as it has the picture's proportions. */
export interface Outline {
  mask: Uint8Array;
  width: number;
  height: number;
}

export interface Shot {
  /** Number of the picture in the scan. */
  picture: number;
  /** Measured in this window's pixels, with the lens distortion taken out. */
  camera: Camera;
  /** Pixels a side. */
  size: number;
  /** How much larger the window is than it would be without thin parts such as a straw. */
  stretch: number;
  /** Colours, with the outline as the fourth channel. */
  rgba: Uint8ClampedArray;
  /** The box around the object. */
  box: { left: number; top: number; right: number; bottom: number };
  /** Distinctive points on the object, and their directions from the camera with z = 1. */
  features: ObjectFeatures;
  rays: Vec3[];
  /** Up in the room as this camera sees it, by the motion sensor. */
  up?: Vec3;
  /** A level direction in the room, the same one in every picture, as this camera sees it. */
  across?: Vec3;
  /** Where the picture itself ends. Beyond it there may be more object. */
  edge: { left: number; top: number; right: number; bottom: number };
}

/** A smaller copy, for the steps that look at many pictures at once. */
export interface View {
  size: number;
  camera: Camera;
  /** 0 to 255. */
  rgb: Uint8ClampedArray;
  outline: Uint8Array;
}

export interface Lens {
  k1: number;
  k2: number;
}

/**
 * With a thin part that sticks out, the window is larger, and that much more
 * pixels keep the rest as fine as it was: a juice box lost a quarter of its
 * print to its straw. No more than this, because every picture is held in memory.
 */
const MOST_STRETCH = 1.4;
/** Room around the object, in object sizes. */
const ROOM = 1.2;
/** Smaller than this, in pixels, says too little. */
const SMALLEST = 24;
/** Outline value where there is no picture: neither object nor not. Whoever asks where the object is for sure looks for more than this. */
export const UNKNOWN = 128;
/** Extra pixels to sample from when straightening. */
const LENS_MARGIN = 0.08;

/** Whether the picture's edge seems to cut the object off. */
export function touchesEdge({ mask, width, height }: Outline): boolean {
  const shown = (x: number, y: number) => mask[y * width + x] >= UNKNOWN;
  for (let x = 0; x < width; x++) if (shown(x, 0) || shown(x, height - 1)) return true;
  for (let y = 0; y < height; y++) if (shown(0, y) || shown(width - 1, y)) return true;
  return false;
}

/** The square around the object, in picture pixels, or null without an object. */
export function windowAround({ mask, width, height }: Outline, pictureWidth: number): (CropWindow & { box: Shot['box'] }) | null {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] < UNKNOWN) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const grow = pictureWidth / width;
  const box = { left: left * grow, top: top * grow, right: (right + 1) * grow, bottom: (bottom + 1) * grow };
  const size = Math.max(box.right - box.left, box.bottom - box.top) * ROOM;
  if (size < SMALLEST) return null;
  return { x: (box.left + box.right - size) / 2, y: (box.top + box.bottom - size) / 2, size, box };
}

/** `window` is the one around the outline, and `pixels` the most it may have along a side. */
export function shotSize(outline: Outline, window: CropWindow, pixels: number): Pick<Shot, 'size' | 'stretch'> {
  const body = windowAround(bodyOf(outline), outline.width);
  const stretch = body ? Math.min(MOST_STRETCH, Math.max(1, windowAround(outline, outline.width)!.size / body.size)) : 1;
  return { size: Math.round(Math.min(pixels * stretch, window.size)), stretch };
}

/** What it takes to cut the window out of a picture. Plain data, so that a worker can do it. */
export interface ShotOrder {
  image: Blob;
  outline: Outline;
  pose: Motion;
  /** In pixels of a picture `width` wide. */
  focal: number;
  width: number;
  lens: Lens;
  /** The most pixels along a side. All are held in memory at once. */
  pixels: number;
}
/** A shot without what is known already. */
export interface CutShot extends Omit<Shot, 'picture' | 'features' | 'rays'> {
  /** How wide the picture is that it was cut out of, and how many of the shot's pixels go on one of those. */
  from: { wide: number; shrink: number };
}

/** In pixels of the shot, for a focal length in those of a picture `width` wide. */
const focalIn = ({ wide, shrink }: CutShot['from'], focal: number, width: number) => ((focal * wide) / width) * shrink;

/** The same, taken through a lens with another focal length. Only for one that does not bend the picture, or the pixels would change. */
export const withFocal = (shot: CutShot, focal: number, width: number): CutShot => ({ ...shot, camera: { ...shot.camera, f: focalIn(shot.from, focal, width) } });

/** The object cut out of the pictures. Where each was taken from is not in it yet. */
export interface CutOut {
  focal: number;
  lens: Lens;
  /** By number of the picture. Null without an object in it, undefined when it was not cut out yet. */
  shots: (CutShot | null | undefined)[];
}

/** What can be handed over to another worker without copying it. */
export const pixelsOf = (cut?: CutOut) => cut?.shots.flatMap((shot) => (shot ? [shot.rgba.buffer as ArrayBuffer] : [])) ?? [];

/** Null when the picture shows no object. */
export async function cutShot({ image, outline, pose, focal, width, lens, pixels }: ShotOrder): Promise<CutShot | null> {
  const picture = await createImageBitmap(image);
  try {
    return cutWindow(picture, outline, pose, focal, width, lens, pixels);
  } finally {
    picture.close();
  }
}

function cutWindow(image: ImageBitmap, outline: Outline, pose: Motion, focal: number, width: number, lens: Lens, pixels: number): CutShot | null {
  const window = windowAround(outline, image.width);
  if (!window) return null;
  const { size, stretch } = shotSize(outline, window, pixels);
  const shrink = size / window.size;
  const margin = Math.ceil(size * LENS_MARGIN);
  const full = size + 2 * margin;
  const pad = margin / shrink;
  const canvas = new OffscreenCanvas(full, full);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  const part = insidePicture({ x: window.x - pad, y: window.y - pad, size: window.size + 2 * pad }, image.width, image.height, full);
  if (!part) return null;
  context.drawImage(image, ...part.from, ...part.to);
  const source = context.getImageData(0, 0, full, full).data;
  canvas.width = canvas.height = 0; // iOS frees canvas memory late otherwise.

  const from = { wide: image.width, shrink };
  const camera: Camera = { R: pose.R, t: pose.t, f: focalIn(from, focal, width), cx: (image.width / 2 - window.x) * shrink, cy: (image.height / 2 - window.y) * shrink };
  const at = (v: number, start: number) => (v - start) * shrink;
  return {
    from,
    camera,
    size,
    stretch,
    rgba: straighten(source, margin, size, camera, lens, outline, { ...window, picture: image.width }),
    box: { left: at(window.box.left, window.x), top: at(window.box.top, window.y), right: at(window.box.right, window.x), bottom: at(window.box.bottom, window.y) },
    edge: { left: at(0, window.x), top: at(0, window.y), right: at(image.width, window.x), bottom: at(image.height, window.y) },
  };
}

/** Takes the lens distortion out and puts the outline in the fourth channel. `source` has `margin` extra pixels on every side. */
export function straighten(
  source: Uint8ClampedArray,
  margin: number,
  size: number,
  { f, cx, cy }: Pick<Camera, 'f' | 'cx' | 'cy'>,
  { k1, k2 }: Lens,
  outline: Outline,
  window: CropWindow & { picture: number },
): Uint8ClampedArray {
  const full = size + 2 * margin;
  const out = new Uint8ClampedArray(size * size * 4);
  const grow = window.size / size;
  const shrink = outline.width / window.picture;
  const isStraight = !k1 && !k2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5 - cx) / f;
      const ny = (y + 0.5 - cy) / f;
      const r2 = nx * nx + ny * ny;
      const bend = 1 + k1 * r2 + k2 * r2 * r2;
      // Without a bend, exactly where it is, whatever the focal length.
      const u = isStraight ? x + 0.5 : nx * bend * f + cx;
      const v = isStraight ? y + 0.5 : ny * bend * f + cy;
      const to = (y * size + x) * 4;
      if (blend(source, full, u - 0.5 + margin, v - 0.5 + margin, out, to)) {
        out[to + 3] = sample(outline, (window.x + u * grow) * shrink - 0.5, (window.y + v * grow) * shrink - 0.5);
      } else out[to + 3] = UNKNOWN;
    }
  }
  return out;
}

/** Bilinear sample of the colours. False when any of the four pixels lies outside the picture. */
function blend(source: Uint8ClampedArray, width: number, x: number, y: number, out: Uint8ClampedArray, to: number): boolean {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 + 1 >= width || y0 + 1 >= width) return false;
  const a = (y0 * width + x0) * 4;
  const c = a + width * 4;
  if (source[a + 3] < 255 || source[a + 7] < 255 || source[c + 3] < 255 || source[c + 7] < 255) return false;
  const fx = x - x0;
  const fy = y - y0;
  for (let i = 0; i < 3; i++) {
    const top = source[a + i] * (1 - fx) + source[a + 4 + i] * fx;
    const bottom = source[c + i] * (1 - fx) + source[c + 4 + i] * fx;
    out[to + i] = top * (1 - fy) + bottom * fy;
  }
  return true;
}

/** Between the outline's own pixels. */
export function sample({ mask, width, height }: Outline, x: number, y: number): number {
  const u = Math.max(0, Math.min(width - 1.001, x));
  const v = Math.max(0, Math.min(height - 1.001, y));
  const a = Math.floor(v) * width + Math.floor(u);
  const fx = u % 1;
  const fy = v % 1;
  return (mask[a] * (1 - fx) + mask[a + 1] * fx) * (1 - fy) + (mask[a + width] * (1 - fx) + mask[a + width + 1] * fx) * fy;
}

/** Kept for the next picture, because phones are slow to free memory. */
let rows = new Float32Array(0);

/** The whole window at another size. */
export function viewOf({ rgba, size: from, camera }: Shot, size: number): View {
  const rgb = new Uint8ClampedArray(size * size * 3);
  const outline = new Uint8Array(size * size);
  const step = from / size;
  const view = { size, rgb, outline, camera: { ...camera, f: camera.f / step, cx: camera.cx / step, cy: camera.cy / step } };
  if (size === from) {
    for (let q = 0; q < size * size; q++) {
      rgb[q * 3] = rgba[q * 4];
      rgb[q * 3 + 1] = rgba[q * 4 + 1];
      rgb[q * 3 + 2] = rgba[q * 4 + 2];
      outline[q] = rgba[q * 4 + 3];
    }
    return view;
  }
  const taps = Math.max(1, Math.ceil(step));
  // Where every tap falls along a side: in which pixel, and how far into it.
  const pixel = new Int32Array(size * taps);
  const into = new Float64Array(size * taps);
  for (let n = 0; n < pixel.length; n++) {
    const at = Math.max(0, Math.min(from - 1.001, (Math.floor(n / taps) + ((n % taps) + 0.5) / taps) * step - 0.5));
    pixel[n] = Math.floor(at);
    into[n] = at - pixel[n];
  }
  // First along the rows, then down the columns: the same as looking at every tap in the square, with far fewer looks.
  const wide = size * 4;
  if (rows.length < from * wide) rows = new Float32Array(from * wide);
  for (let y = 0; y < from; y++) {
    for (let x = 0; x < size; x++) {
      const to = y * wide + x * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      let on = 0;
      for (let a = x * taps; a < (x + 1) * taps; a++) {
        const far = into[a];
        const near = 1 - far;
        const i = (y * from + pixel[a]) * 4;
        r += rgba[i] * near + rgba[i + 4] * far;
        g += rgba[i + 1] * near + rgba[i + 5] * far;
        b += rgba[i + 2] * near + rgba[i + 6] * far;
        on += rgba[i + 3] * near + rgba[i + 7] * far;
      }
      rows[to] = r;
      rows[to + 1] = g;
      rows[to + 2] = b;
      rows[to + 3] = on;
    }
  }
  const share = 1 / (taps * taps);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let on = 0;
      for (let a = y * taps; a < (y + 1) * taps; a++) {
        const far = into[a];
        const near = 1 - far;
        const i = pixel[a] * wide + x * 4;
        r += rows[i] * near + rows[i + wide] * far;
        g += rows[i + 1] * near + rows[i + wide + 1] * far;
        b += rows[i + 2] * near + rows[i + wide + 2] * far;
        on += rows[i + 3] * near + rows[i + wide + 3] * far;
      }
      const to = y * size + x;
      rgb[to * 3] = r * share;
      rgb[to * 3 + 1] = g * share;
      rgb[to * 3 + 2] = b * share;
      outline[to] = Math.round(on * share);
    }
  }
  return view;
}
