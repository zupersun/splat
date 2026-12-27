// One picture of the scan, cut down to a window around the object. Everything
// after finding the cameras works on these, never on the whole pictures.

import { bodyOf } from './body';
import { insidePicture, type CropWindow } from './window';
import type { ObjectFeatures } from './features';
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

/** Largest window, in pixels. More would cost memory and show no more: the pieces of the surface are larger. */
const SHOT_PIXELS = 480;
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
/** Outline value where there is no picture: neither object nor not. */
const UNKNOWN = 128;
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

/** `window` is the one around the outline. */
export function shotSize(outline: Outline, window: CropWindow): Pick<Shot, 'size' | 'stretch'> {
  const body = windowAround(bodyOf(outline), outline.width);
  const stretch = body ? Math.min(MOST_STRETCH, Math.max(1, windowAround(outline, outline.width)!.size / body.size)) : 1;
  return { size: Math.round(Math.min(SHOT_PIXELS * stretch, window.size)), stretch };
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
}
/** A shot without what is known already. */
export type CutShot = Omit<Shot, 'picture' | 'features' | 'rays'>;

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
export async function cutShot({ image, outline, pose, focal, width, lens }: ShotOrder): Promise<CutShot | null> {
  const picture = await createImageBitmap(image);
  try {
    return cutWindow(picture, outline, pose, (focal * picture.width) / width, lens);
  } finally {
    picture.close();
  }
}

/** `focal` is in pixels of the whole picture. */
function cutWindow(image: ImageBitmap, outline: Outline, pose: Motion, focal: number, lens: Lens): CutShot | null {
  const window = windowAround(outline, image.width);
  if (!window) return null;
  const { size, stretch } = shotSize(outline, window);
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

  const camera: Camera = { R: pose.R, t: pose.t, f: focal * shrink, cx: (image.width / 2 - window.x) * shrink, cy: (image.height / 2 - window.y) * shrink };
  const at = (v: number, from: number) => (v - from) * shrink;
  return {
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
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5 - cx) / f;
      const ny = (y + 0.5 - cy) / f;
      const r2 = nx * nx + ny * ny;
      const bend = 1 + k1 * r2 + k2 * r2 * r2;
      const u = nx * bend * f + cx;
      const v = ny * bend * f + cy;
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

/** The whole window at another size. */
export function viewOf({ rgba, size: from, camera }: Shot, size: number): View {
  const rgb = new Uint8ClampedArray(size * size * 3);
  const outline = new Uint8Array(size * size);
  const step = from / size;
  const taps = Math.max(1, Math.ceil(step));
  // Where every tap falls along a side: in which pixel, and how far into it.
  const pixel = new Int32Array(size * taps);
  const into = new Float64Array(size * taps);
  for (let n = 0; n < pixel.length; n++) {
    const at = Math.max(0, Math.min(from - 1.001, (Math.floor(n / taps) + ((n % taps) + 0.5) / taps) * step - 0.5));
    pixel[n] = Math.floor(at);
    into[n] = at - pixel[n];
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const to = y * size + x;
      for (let k = 0; k < 4; k++) {
        let sum = 0;
        for (let b = y * taps; b < (y + 1) * taps; b++) {
          const fy = into[b];
          for (let a = x * taps; a < (x + 1) * taps; a++) {
            const fx = into[a];
            const i = (pixel[b] * from + pixel[a]) * 4 + k;
            sum += (rgba[i] * (1 - fx) + rgba[i + 4] * fx) * (1 - fy) + (rgba[i + from * 4] * (1 - fx) + rgba[i + from * 4 + 4] * fx) * fy;
          }
        }
        if (k < 3) rgb[to * 3 + k] = sum / (taps * taps);
        else outline[to] = Math.round(sum / (taps * taps));
      }
    }
  }
  return { size, rgb, outline, camera: { ...camera, f: camera.f / step, cx: camera.cx / step, cy: camera.cy / step } };
}
