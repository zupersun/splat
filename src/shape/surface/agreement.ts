// How well depths of different pictures agree. Measured depths go wrong together on plain and shiny sides, and guessed
// ones on fine detail, and both show in what the other pictures of the same spot say.

import type { View } from '../shot';

/** One spot in so many pixels, across and down, is looked up in the other pictures. It and what it meets lie at least this far inside the outline. */
const EVERY = 9;
const INSIDE = -4;
/** Pictures from nearly the same place agree about anything, and those from far apart see other sides: the cosine between their directions. */
const FAR = 0.7;
const NEAR = 0.995;
/** What differs by more than this, in reaches, is another part of the object. */
const OTHER_PART = 0.4;
/** Guessed pictures may each be nearer or farther by a little. That is found in so many rounds. */
const ROUNDS = 12;
/** Fewer spots than this say nothing. */
const FEWEST = 100;

/** By how much two pictures differ about a spot in the middle, in reaches. Infinity when too little can be compared. `mayShift` moves every picture to where it agrees best. */
export function disagreement(depths: Float32Array[], views: View[], edges: Float32Array[], reach: number, mayShift: boolean): number {
  const shifts = new Float64Array(views.length);
  const cameras = views.map(({ camera: { R, t, f, cx, cy } }) => Float64Array.from([...R, ...t, f, cx, cy]));
  const spots = views.map(({ size }, i) => spotsOn(size, depths[i], edges[i]));
  const others = cameras.map((R, i) => cameras.flatMap((w, j) => {
    const cos = R[6] * w[6] + R[7] * w[7] + R[8] * w[8];
    return j !== i && cos >= FAR && cos <= NEAR ? [j] : [];
  }));
  const found = new Float64Array(Math.max(0, ...others.map((list, i) => list.length * spots[i].length)));
  let middle = Infinity;
  for (let round = 0; round < (mayShift ? ROUNDS : 1); round++) {
    const all: Float64Array[] = [];
    const wanted = views.map(({ size }, i) => {
      let count = 0;
      const places = placesOf(spots[i], size, cameras[i], depths[i], shifts[i]);
      for (const j of others[i]) count = compare(places, views[j].size, cameras[j], depths[j], edges[j], shifts[j], OTHER_PART * reach, found, count);
      if (!count) return 0;
      const off = found.slice(0, count);
      all.push(off.map(Math.abs));
      return median(off);
    });
    const count = all.reduce((sum, { length }) => sum + length, 0);
    if (count < FEWEST) return Infinity;
    const joined = new Float64Array(count);
    let at = 0;
    for (const some of all) { joined.set(some, at); at += some.length; }
    middle = median(joined) / reach;
    if (mayShift) wanted.forEach((by, i) => (shifts[i] += by / 2));
  }
  return middle;
}

/** The pixels of a picture that are looked up in the others. */
function spotsOn(size: number, depth: Float32Array, edge: Float32Array): number[] {
  const out: number[] = [];
  for (let y = EVERY >> 1; y < size; y += EVERY) {
    for (let x = EVERY >> 1; x < size; x += EVERY) {
      const q = y * size + x;
      if (!(edge[q] > INSIDE) && depth[q] > 0) out.push(q);
    }
  }
  return out;
}

/** Where they lie in space, one after the other. A camera is a list of how it is turned, where it is, its focal length and its middle. */
function placesOf(spots: number[], size: number, camera: Float64Array, depth: Float32Array, shift: number): Float64Array {
  const out = new Float64Array(spots.length * 3);
  for (let i = 0; i < spots.length; i++) {
    const q = spots[i];
    const z = depth[q] + shift;
    const a = (((q % size) + 0.5 - camera[13]) / camera[12]) * z - camera[9];
    const b = ((Math.floor(q / size) + 0.5 - camera[14]) / camera[12]) * z - camera[10];
    const c = z - camera[11];
    out[i * 3] = camera[0] * a + camera[3] * b + camera[6] * c;
    out[i * 3 + 1] = camera[1] * a + camera[4] * b + camera[7] * c;
    out[i * 3 + 2] = camera[2] * a + camera[5] * b + camera[8] * c;
  }
  return out;
}

/** Writes into `out`, from `count` on, how much farther away another picture says each of them is. Gives the new count. Numbers and lists of numbers only, as phones run that much faster. */
function compare(places: Float64Array, size: number, camera: Float64Array, depth: Float32Array, edge: Float32Array, shift: number, most: number, out: Float64Array, count: number): number {
  for (let i = 0; i < places.length; i += 3) {
    const x = places[i];
    const y = places[i + 1];
    const z = places[i + 2];
    const d = camera[6] * x + camera[7] * y + camera[8] * z + camera[11];
    const u = Math.floor((camera[12] * (camera[0] * x + camera[1] * y + camera[2] * z + camera[9])) / d + camera[13]);
    const v = Math.floor((camera[12] * (camera[3] * x + camera[4] * y + camera[5] * z + camera[10])) / d + camera[14]);
    if (!(d > 0 && u >= 0 && v >= 0 && u < size && v < size)) continue;
    const p = v * size + u;
    if (edge[p] > INSIDE || !(depth[p] > 0)) continue;
    const by = depth[p] + shift - d;
    if (Math.abs(by) <= most) out[count++] = by;
  }
  return count;
}

/** The one in the middle, which gets there without sorting the rest. Changes the order of the list. */
export function median(list: Float64Array): number {
  const k = list.length >> 1;
  let low = 0;
  let high = list.length - 1;
  while (low < high) {
    const pivot = list[(low + high) >> 1];
    let i = low;
    let j = high;
    while (i <= j) {
      while (list[i] < pivot) i++;
      while (list[j] > pivot) j--;
      if (i > j) break;
      const held = list[i];
      list[i++] = list[j];
      list[j--] = held;
    }
    if (k <= j) high = j;
    else if (k >= i) low = i;
    else break;
  }
  return list[k];
}
