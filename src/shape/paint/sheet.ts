// Makes the splat of an object that is one flat sheet: see flat.ts. It is
// painted from the sharpest pictures and stands upright, facing the viewer.

import { ScanProblem } from '../../problems';
import { UNFILMED } from './gaps';
import { sample, windowAround, type Outline, type Shot } from '../shot';
import type { Placed } from './tiles';
import { multiply, STILL, turn, type Mat3 } from '../vec';
import { insidePicture } from '../window';

/** One picture, cut down to a square around the object. */
export interface SheetView {
  /** Colours, with the outline as the fourth channel. */
  rgba: Uint8ClampedArray;
  size: number;
  /** Where the picture itself ends. Beyond it there may be more of the sheet. */
  edge: Shot['edge'];
  /** From the sheet, as [right, down, 1], to pixels of the square. */
  H: Mat3;
}

/** `H` leads to pixels of a picture `width` wide, which may be smaller than `image`. */
export function viewSheet(image: ImageBitmap, outline: Outline, H: Mat3, width: number, largest: number): SheetView {
  const window = windowAround(outline, image.width)!;
  const size = Math.min(largest, Math.round(window.size));
  const shrink = size / window.size;
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  const part = insidePicture(window, image.width, image.height, size)!;
  context.drawImage(image, ...part.from, ...part.to);
  const rgba = context.getImageData(0, 0, size, size).data;
  canvas.width = canvas.height = 0; // iOS frees canvas memory late otherwise.
  const toMask = outline.width / image.width / shrink;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      rgba[(y * size + x) * 4 + 3] = sample(outline, (window.x * shrink + x + 0.5) * toMask - 0.5, (window.y * shrink + y + 0.5) * toMask - 0.5);
    }
  }
  const [left, top] = [-window.x * shrink, -window.y * shrink];
  const larger = (image.width / width) * shrink;
  return {
    rgba,
    size,
    edge: { left, top, right: left + image.width * shrink, bottom: top + image.height * shrink },
    H: multiply([larger, 0, left, 0, larger, top, 0, 0, 1], H),
  };
}

/** Steps along the longer side while finding the sheet's edges. */
const ROUGH = 160;
/** A spot belongs to the sheet when this share of the pictures say so. */
const AGREED = 0.5;
/** A sheet that fills this much of the smallest upright box around it has straight sides, which are then made level. */
const STRAIGHT = 0.93;
/** In such a sheet, a row or column belongs to it when this much of it does. */
const MOSTLY = 0.5;
/** Degrees to look for that box. More, and the sheet was probably meant to hang askew. */
const MOST_ASKEW = 20;
/** Pictures that each spot's colour comes from, the sharpest first. Their middle value drops glare and shadows. */
const PAINTERS = 5;
/** Half the longer side becomes this long in the file. */
const HALF = 1;
/** In steps, the distance between neighbouring splats. */
const WIDE = 0.8;
const THIN = 0.1;
/**
 * Behind the front lie a layer in its colours, so that nothing shines through
 * the seams, and the plain back. Both need fewer splats. Viewers draw splats
 * in order of distance, so layers closer than this mix when seen at an angle.
 */
const COARSER = 3;
const BEHIND = [
  { depth: 3, wide: 0.7 * COARSER, plain: false },
  { depth: 7, wide: 0.9 * COARSER, plain: true },
];
/** Steps taken off all round, because the outmost ones have some of the wall in them. */
const TRIM = 2;

interface Area {
  /** Turns the sheet's own axes level. */
  lean: number;
  left: number;
  top: number;
  wide: number;
  tall: number;
  straight: boolean;
}

/** `count` is about how many splats the front gets. */
export function paintSheet(views: SheetView[], count: number): Placed {
  const area = findArea(views);
  const step = Math.sqrt((area.wide * area.tall) / count);
  const [columns, rows] = [Math.max(1, Math.round(area.wide / step)), Math.max(1, Math.round(area.tall / step))];
  const spots = columns * rows;
  const looks = views.map((view) => lookAt(view, area, step, columns, rows));

  let on = new Uint8Array(spots);
  for (let i = 0; i < spots; i++) {
    let [yes, all] = [0, 0];
    for (const { seen } of looks) {
      if (seen[i] === BEYOND) continue;
      all++;
      if (seen[i] === ON) yes++;
    }
    on[i] = all && yes >= all * AGREED ? 1 : 0;
  }
  if (area.straight) on = wholeBox(on, columns, rows);
  for (let i = 0; i < TRIM; i++) on = on.map((v, at) => (v && at % columns && (at + 1) % columns && on[at - 1] && on[at + 1] && on[at - columns] && on[at + columns] ? 1 : 0));
  const colour = colourOf(looks, on, columns);

  const scale = HALF / (Math.max(columns, rows) / 2);
  const front = [...on.keys()].filter((i) => on[i]);
  const some = front.filter((i) => (i % columns) % COARSER === 1 && Math.floor(i / columns) % COARSER === 1);
  const layers = [{ spots: front, depth: 0, wide: WIDE, plain: false }, ...BEHIND.map((layer) => ({ spots: some, ...layer }))];
  const total = layers.reduce((sum, layer) => sum + layer.spots.length, 0);
  const splats = {
    count: total,
    centre: new Float32Array(total * 3),
    size: new Float32Array(total * 3),
    turn: new Float32Array(total * 4),
    colour: new Float32Array(total * 3),
    opacity: new Float32Array(total).fill(1),
  };
  let to = 0;
  for (const { spots: here, depth, wide, plain } of layers) {
    for (const i of here) {
      splats.centre.set([((i % columns) + 0.5 - columns / 2) * scale, (rows / 2 - Math.floor(i / columns) - 0.5) * scale, -depth * scale], to * 3);
      splats.size.set([wide * scale, wide * scale, THIN * scale], to * 3);
      splats.turn[to * 4 + 3] = 1;
      splats.colour.set(plain ? UNFILMED : colour.subarray(i * 3, i * 3 + 3), to * 3);
      to++;
    }
  }
  return { splats, toFile: { turn: STILL.R, scale: 1, slide: [0, 0, 0] } };
}

/** Everything between the outermost rows and columns that are mostly on the sheet, so that its edges are straight. */
function wholeBox(on: Uint8Array, columns: number, rows: number): Uint8Array<ArrayBuffer> {
  const [across, down] = [new Float32Array(columns), new Float32Array(rows)];
  on.forEach((v, i) => {
    across[i % columns] += v / rows;
    down[Math.floor(i / columns)] += v / columns;
  });
  const ends = (shares: Float32Array) => [shares.findIndex((v) => v >= MOSTLY), shares.findLastIndex((v) => v >= MOSTLY)];
  const [[left, right], [top, bottom]] = [ends(across), ends(down)];
  return on.map((_, i) => (i % columns >= left && i % columns <= right && Math.floor(i / columns) >= top && Math.floor(i / columns) <= bottom ? 1 : 0)) as Uint8Array<ArrayBuffer>;
}

const BEYOND = 0;
const OFF = 1;
const ON = 2;

interface Look {
  /** What this picture says about each spot: BEYOND its edge, OFF the sheet or ON it. */
  seen: Uint8Array;
  rgb: Uint8ClampedArray;
}

/** The sheet as one picture shows it, straightened. */
function lookAt({ rgba, size, edge, H }: SheetView, { lean, left, top }: Area, step: number, columns: number, rows: number): Look {
  const seen = new Uint8Array(columns * rows);
  const rgb = new Uint8ClampedArray(columns * rows * 3);
  const [c, s] = [Math.cos(lean), Math.sin(lean)];
  for (let j = 0, i = 0; j < rows; j++) {
    for (let k = 0; k < columns; k++, i++) {
      const [a, b] = [left + (k + 0.5) * step, top + (j + 0.5) * step];
      const [u, v, w] = turn(H, [c * a - s * b, s * a + c * b, 1]);
      if (w <= 0) continue;
      const [x, y] = [u / w - 0.5, v / w - 0.5];
      if (x < edge.left || y < edge.top || x + 1 > edge.right || y + 1 > edge.bottom) continue;
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      if (x0 < 0 || y0 < 0 || x0 + 1 >= size || y0 + 1 >= size) continue;
      const [fx, fy] = [x - x0, y - y0];
      const at = (y0 * size + x0) * 4;
      const mix = (n: number) =>
        (rgba[at + n] * (1 - fx) + rgba[at + 4 + n] * fx) * (1 - fy) + (rgba[at + size * 4 + n] * (1 - fx) + rgba[at + size * 4 + 4 + n] * fx) * fy;
      seen[i] = mix(3) >= 128 ? ON : OFF;
      for (let n = 0; n < 3; n++) rgb[i * 3 + n] = mix(n);
    }
  }
  return { seen, rgb };
}

/** Where the sheet lies, level if it has straight sides. */
function findArea(views: SheetView[]): Area {
  // Every picture shows the whole sheet, and one taken at a slant reaches far beyond it.
  const reach = 2 * middleOf(views.map(({ size, H }) => {
    const back = inverse(H);
    return Math.max(...[[0, 0], [size, 0], [0, size], [size, size]].map(([x, y]) => {
      const [u, v, w] = turn(back, [x, y, 1]);
      return w > 0 ? Math.max(Math.abs(u / w), Math.abs(v / w)) : 0;
    }));
  }));
  const spotsIn = (area: Area, step: number) => {
    const [columns, rows] = [Math.ceil(area.wide / step), Math.ceil(area.tall / step)];
    const votes = new Int16Array(columns * rows);
    for (const view of views) lookAt(view, area, step, columns, rows).seen.forEach((v, i) => { if (v !== BEYOND) votes[i] += v === ON ? 1 : -1; });
    const spots: [number, number][] = [];
    votes.forEach((v, i) => { if (v > 0) spots.push([area.left + ((i % columns) + 0.5) * step, area.top + (Math.floor(i / columns) + 0.5) * step]); });
    return spots;
  };
  const boxOf = (spots: [number, number][], lean: number, step: number): Area => {
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [a, b] of spots) {
      const [u, v] = [c * a + s * b, -s * a + c * b];
      left = Math.min(left, u - step / 2);
      right = Math.max(right, u + step / 2);
      top = Math.min(top, v - step / 2);
      bottom = Math.max(bottom, v + step / 2);
    }
    return { lean, left, top, wide: right - left, tall: bottom - top, straight: false };
  };
  // First roughly, over everything any picture shows, then closely.
  let area: Area = { lean: 0, left: -reach, top: -reach, wide: 2 * reach, tall: 2 * reach, straight: false };
  let spots: [number, number][] = [];
  let step = 0;
  for (let round = 0; round < 3; round++) {
    step = Math.max(area.wide, area.tall) / ROUGH;
    spots = spotsIn(area, step);
    if (!spots.length) throw new ScanProblem('No solid shape came out of these pictures. Scan again, closer to the object and all around it.');
    const { left, top, wide, tall } = boxOf(spots, 0, step);
    area = { lean: 0, left: left - 2 * step, top: top - 2 * step, wide: wide + 4 * step, tall: tall + 4 * step, straight: false };
  }
  let level = boxOf(spots, 0, step);
  for (let d = -MOST_ASKEW; d <= MOST_ASKEW; d += 0.25) {
    const box = boxOf(spots, (d * Math.PI) / 180, step);
    if (box.wide * box.tall < level.wide * level.tall) level = box;
  }
  return (spots.length * step * step) / (level.wide * level.tall) >= STRAIGHT ? { ...level, straight: true } : boxOf(spots, 0, step);
}

/** The middle value of the sharpest pictures that show each spot. */
function colourOf(looks: Look[], on: Uint8Array, columns: number): Float32Array {
  const average = new Float32Array(on.length * 3);
  on.forEach((v, i) => {
    if (!v) return;
    const by = looks.filter(({ seen }) => seen[i] === ON);
    for (let n = 0; n < 3; n++) average[i * 3 + n] = by.reduce((sum, { rgb }) => sum + rgb[i * 3 + n], 0) / (by.length || 1);
  });
  // The camera's exposure drifts, so every picture is first brought to the average brightness of what it shows.
  const gains = looks.map(({ seen, rgb }) => {
    const [mine, usual] = [[0, 0, 0], [0, 0, 0]];
    on.forEach((v, i) => {
      if (!v || seen[i] !== ON) return;
      for (let n = 0; n < 3; n++) {
        mine[n] += rgb[i * 3 + n];
        usual[n] += average[i * 3 + n];
      }
    });
    return mine.map((sum, n) => (sum ? usual[n] / sum : 1));
  });
  const sharpness = looks.map(({ seen, rgb }, l) => {
    let [sum, all] = [0, 0];
    on.forEach((v, i) => {
      if (!v || seen[i] !== ON || seen[i + 1] !== ON || seen[i + columns] !== ON) return;
      const g = i * 3 + 1;
      sum += ((rgb[g] - rgb[g + 3]) ** 2 + (rgb[g] - rgb[g + columns * 3]) ** 2) * gains[l][1] ** 2;
      all++;
    });
    return all ? sum / all : 0;
  });
  const order = looks.map((_, l) => l).sort((a, b) => sharpness[b] - sharpness[a]);
  const colour = new Float32Array(on.length * 3);
  const painted = new Uint8Array(on.length);
  const unseen: number[] = [];
  on.forEach((v, i) => {
    if (!v) return;
    const painters: number[] = [];
    // Beside the outline a picture may show the wall, so ask those that are sure first.
    for (const sure of [ON, OFF]) for (const l of order) if (painters.length < (sure === ON ? PAINTERS : 1) && looks[l].seen[i] === sure) painters.push(l);
    if (!painters.length) return void unseen.push(i);
    painted[i] = 1;
    for (let n = 0; n < 3; n++) colour[i * 3 + n] = Math.min(1, middleOf(painters.map((l) => looks[l].rgb[i * 3 + n] * gains[l][n])) / 255);
  });
  // A corner that no picture shows goes on in the colour beside it.
  for (let left = unseen; left.length; ) {
    const next = left.map((i) => [i - 1, i + 1, i - columns, i + columns].find((j) => painted[j]) ?? -1);
    if (next.every((j) => j < 0)) break;
    next.forEach((j, n) => { if (j >= 0) colour.copyWithin(left[n] * 3, j * 3, j * 3 + 3); });
    next.forEach((j, n) => { if (j >= 0) painted[left[n]] = 1; });
    left = left.filter((_, n) => next[n] < 0);
  }
  return colour;
}

function middleOf(values: number[]): number {
  const sorted = values.sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

function inverse([a, b, c, d, e, f, g, h, i]: Mat3): Mat3 {
  const [A, B, C] = [e * i - f * h, f * g - d * i, d * h - e * g];
  const s = 1 / (a * A + b * B + c * C);
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v * s);
}
