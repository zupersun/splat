// What a shiny object shows is the room, and that moves as one goes round it. Paint stays where
// it is. So for such an object some of the pictures themselves are kept, small, and the viewer
// shows on every splat what those taken from the nearest places show there.

import { distanceToOutline } from '../grid';
import { withoutGround } from './ground';
import { looker } from './paint';
import { viewOf, type Shot, type View } from '../shot';
import type { Points } from '../surface/surface';
import type { Placed } from './tiles';
import { add, dot, normalize, positionOf, scale, subtract, turn, type Camera, type Vec3 } from '../vec';

export interface Reflections {
  /** Pixels a side of each picture. */
  size: number;
  pictures: number;
  /** One picture after the other: red, green, blue, and how far that is to be trusted. */
  pixels: Uint8Array<ArrayBuffer>;
  /** Three rows of four numbers for each picture, see toPicture. */
  cameras: Float32Array<ArrayBuffer>;
  /** Where each was taken from, in the file's own space. */
  from: Float32Array<ArrayBuffer>;
  /** For every splat, in the order of the file, one bit for each picture that shows it. The last row of the texture it becomes is filled up. */
  seen: Uint32Array<ArrayBuffer>;
}

/** What can be handed over to another thread without copying it. */
export const buffersOf = (kept?: Reflections) => (kept ? [kept.pixels, kept.cameras, kept.from, kept.seen].map(({ buffer }) => buffer) : []);

/** The most pictures and their size: 10.5 MB. Larger ones came closer to pictures that were held back by 0.25 dB at most. */
const MOST = 40;
const PIXELS = 256;
/** Fewer than this leave most directions to the paint. */
const FEWEST = 8;
/** Numbers of 32 bits for each splat. */
export const WORDS = Math.ceil(MOST / 32);
/** Splats in a row of the texture that says which pictures show them. */
export const ROW = 2048;
/** From so close to the outline on, as shares of the picture's size, a picture is trusted a little, and fully at the second. */
const EDGE = 1 / 240;
const INSIDE = 1 / 48;
/** Outline values up to here are surely beside the object, and one in so many pixels is enough. With fewer than these nothing can be told. */
const BESIDE = 4;
const EVERY = 5;
const ENOUGH = 200;
/** The table's colour is that of a rather bright spot, so that shadows do not count. */
const BRIGHT = 0.7;
/**
 * Added to the table's colours when their tint is compared. Wood has little blue, and what the phone's
 * white balance does shows far more in that than in anything pale: it went from 42 to 90 where a chrome
 * case beside it went from 105 to 158, and in another scan from 51 to 78 and from 131 to 159.
 */
const WEAK = 0.2;
/** The share of the object that counts as its brightest spots, the outline value from which on a pixel is surely on it, and that one in so many is looked at. */
const BRIGHTEST = 0.03;
const ON = 250;
const SOME = 37;
/** What each colour adds to brightness, as in ground.ts. */
const BRIGHTNESS = [0.3, 0.6, 0.1];

const smooth = (from: number, to: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The pictures to keep of an object, or null when there are too few of them. `hand` says which show one: it would hide the object, and be mirrored. */
export function reflectionsOf(groups: Shot[][], hand: (picture: number) => boolean, [top, under]: Points[], step: number, { toFile }: Pick<Placed, 'toFile'>, middle: Vec3): Reflections | null {
  const lying = new Map(groups.flat().map((shot) => [shot.picture, shot]));
  const all = onePosition(groups.map((shots) => shots.map(({ picture }) => picture)), hand).map((picture) => lying.get(picture)!);
  if (all.length < FEWEST) return null;
  const shots = spreadOut(all.map(({ camera }) => normalize(subtract(positionOf(camera), middle))), MOST).map((i) => all[i]);
  const views = shots.map((shot) => viewOf(shot, PIXELS));
  const edges = shots.map(({ edge, size }) => {
    const to = PIXELS / size;
    return { left: edge.left * to, top: edge.top * to, right: edge.right * to, bottom: edge.bottom * to };
  });
  const gains = exposures(views.map((view, i) => ({ view, edge: edges[i], up: shots[i].up })));
  const pixels = new Uint8Array(shots.length * PIXELS * PIXELS * 4);
  const cameras = new Float32Array(shots.length * 12);
  const from = new Float32Array(shots.length * 3);
  const seen = new Uint32Array(Math.ceil((top.count + under.count) / ROW) * ROW * WORDS);
  // The lower layer shows a little between the splats of the upper one.
  const looks = [looker(top, step), looker(under, step, top)];
  const layers = [seen, seen.subarray(top.count * WORDS)];
  shots.forEach((shot, i) => {
    pixels.set(pictureOf(views[i], edges[i], gains[i]), i * PIXELS * PIXELS * 4);
    cameras.set(toPicture(views[i].camera, PIXELS, toFile), i * 12);
    from.set(add(scale(turn(toFile.turn, positionOf(shot.camera)), toFile.scale), toFile.slide), i * 3);
    const whole = viewOf(shot, shot.size);
    looks.forEach((look, layer) => markSeen(layers[layer], i, look(whole)));
  });
  return { size: PIXELS, pictures: shots.length, pixels, cameras, from, seen };
}

/** The pictures of the way the object lay for most of them. In another way it mirrored the room from another side. */
export function onePosition(groups: number[][], hand: (picture: number) => boolean): number[] {
  const free = groups.map((group) => group.filter((picture) => !hand(picture)));
  return free.reduce((most, group) => (group.length > most.length ? group : most), []);
}

/** As many of these directions, always the one that is furthest from those taken so far. */
export function spreadOut(ways: Vec3[], many: number): number[] {
  if (ways.length <= many) return ways.map((_, i) => i);
  const nearest = ways.map(() => -1);
  const taken: number[] = [];
  for (let next = 0; taken.length < many; next = nearest.reduce((far, v, i) => (v < nearest[far] ? i : far), 0)) {
    taken.push(next);
    ways.forEach((way, i) => { nearest[i] = Math.max(nearest[i], dot(way, ways[next])); });
    nearest[next] = Infinity;
  }
  return taken.sort((a, b) => a - b);
}

export function markSeen(seen: Uint32Array, picture: number, splats: Int32Array): void {
  const [word, bit] = [picture >> 5, 1 << (picture & 31)];
  for (const splat of splats) seen[splat * WORDS + word] |= bit;
}

export const isSeen = (seen: Uint32Array, splat: number, picture: number): boolean => (seen[splat * WORDS + (picture >> 5)] & (1 << (picture & 31))) !== 0;

/** Three rows that take a point of the file to its place in the picture, as shares of its size, after dividing by the third. */
export function toPicture({ R, t, f, cx, cy }: Camera, size: number, { turn: T, scale: s, slide }: Placed['toFile']): number[] {
  const rows = [0, 1, 2].map((r) => [R[r * 3], R[r * 3 + 1], R[r * 3 + 2]] as Vec3);
  const [x, y, z] = rows.map((row, r) => {
    // Back into the room first: the turn undone, on what is left after sliding and scaling back.
    const back = scale(turn(T, row), 1 / s);
    return [...back, t[r] - dot(back, slide)];
  });
  return [...x.map((v, i) => (f * v + cx * z[i]) / size), ...y.map((v, i) => (f * v + cy * z[i]) / size), ...z];
}

interface Lit {
  view: View;
  /** Where the picture itself ends. */
  edge: Shot['edge'];
  up?: Vec3;
}

/**
 * A factor for each picture's red, green and blue. The phone exposes every picture anew, and an
 * object that shows the room cannot tell how. The table beside it can: it is the same in all of
 * them. What the table adds to the light is taken out too, but alike for all pictures and all
 * sides, because a mirror shows it wherever that is.
 */
export function exposures(pictures: Lit[]): Vec3[] {
  const tables = pictures.map(tableIn);
  const known = tables.filter((table) => table !== null);
  const usual = [0, 1, 2].map((k) => known.map((table) => table[k]).sort((a, b) => a - b)[known.length >> 1] ?? 0);
  const mean = (light: number[]) => light.reduce((sum, v, k) => sum + BRIGHTNESS[k] * v, 0);
  const alike = tables.map((table) => {
    if (!table) return [0, 0, 0];
    const brighter = Math.log(mean(usual) / mean(table));
    const change = usual.map((v, k) => Math.log((v + WEAK) / (table[k] + WEAK)));
    return change.map((v) => brighter + v - mean(change));
  });
  const lamps = brightestOf(pictures, alike).map(Math.log);
  const tint = [0, 1, 2].map((k) => {
    let sum = 0;
    for (const { view, up } of pictures) withoutGround(view, up).forEach((v, i) => { if (i % 3 === k) sum += v; });
    // No further than until what it mirrors most brightly, mostly lamps and windows, has no colour.
    const most = mean(lamps) - lamps[k];
    return Math.max(Math.min(0, most), Math.min(Math.max(0, most), sum / (pictures.length * 6)));
  });
  return alike.map((change) => change.map((v, k) => Math.exp(v + tint[k] - mean(tint))) as Vec3);
}

/** The average colour of the brightest spots on the object, from all pictures together. */
function brightestOf(pictures: Lit[], alike: number[][]): number[] {
  const spots: number[][] = [];
  pictures.forEach(({ view: { size, rgb, outline } }, i) => {
    const gain = alike[i].map(Math.exp);
    for (let q = 0; q < size * size; q += SOME) if (outline[q] >= ON) spots.push(gain.map((v, k) => v * Math.max(1, rgb[q * 3 + k])));
  });
  const light = (spot: number[]) => spot[0] * BRIGHTNESS[0] + spot[1] * BRIGHTNESS[1] + spot[2] * BRIGHTNESS[2];
  const some = spots.sort((a, b) => light(b) - light(a)).slice(0, Math.ceil(spots.length * BRIGHTEST));
  return [0, 1, 2].map((k) => some.reduce((sum, spot) => sum + spot[k], 0) / some.length || 1);
}

/** Its colour, from 0 to 1, or null when hardly any of it is in the picture. */
function tableIn({ view: { size, rgb, outline }, edge }: Lit): Vec3 | null {
  const found: number[][] = [[], [], []];
  for (let q = 0; q < size * size; q += EVERY) {
    const [x, y] = [q % size, Math.floor(q / size)];
    if (outline[q] > BESIDE || x < edge.left + 2 || y < edge.top + 2 || x > edge.right - 2 || y > edge.bottom - 2) continue;
    found.forEach((list, k) => list.push(rgb[q * 3 + k]));
  }
  if (found[0].length < ENOUGH) return null;
  return found.map((list) => Math.max(1, list.sort((a, b) => a - b)[Math.floor(list.length * BRIGHT)]) / 255) as Vec3;
}

/** The picture in the right light. Near the object's edge it may show what is behind, and is trusted less. */
export function pictureOf(view: View, edge: Shot['edge'], gain: Vec3): Uint8Array {
  const { size, rgb } = view;
  const away = distanceToOutline(view);
  const out = new Uint8Array(size * size * 4);
  for (let q = 0; q < size * size; q++) {
    const x = (q % size) + 0.5;
    const y = Math.floor(q / size) + 0.5;
    for (let k = 0; k < 3; k++) out[q * 4 + k] = Math.min(255, Math.round(rgb[q * 3 + k] * gain[k]));
    const inside = Math.min(-away[q], x - edge.left, edge.right - x, y - edge.top, edge.bottom - y);
    out[q * 4 + 3] = Math.round(255 * smooth(EDGE * size, INSIDE * size, inside));
  }
  return out;
}
