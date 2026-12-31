// A rough shape of the object, made while it is filmed, and which parts of it
// were filmed well enough. The outlines are cut out of a ball, one picture after
// the other. The motion sensor tells how the phone was turned, and the outline
// where the object was, so no landmarks are needed. It only has to be good
// enough for dots that stay on the object. The build measures its own shape.

import { cross, degreesApart, dot, normalize, scale, solveSystem, subtract, transpose, turn, type Mat3, type Vec3 } from '../shape/vec';
import type { Outline } from '../cutout/outliner';
import { INSIDE } from '../cutout/masks';
import { LENS, type Quaternion } from './motion';

/** One clear picture of the object. */
export interface Filmed {
  picture: number;
  turn: Quaternion;
  /** Degrees that the object was turned, clockwise seen from above, since it first lay this way. */
  offset: number;
  /** Which of the ways the object lay. Each has a shape of its own. */
  lay: number;
  /** Whether the build can use it. */
  isUseful: boolean;
  outline: Pick<Outline, 'mask' | 'width' | 'height'>;
}

export interface Dot {
  /** From the middle of the object, in distances of the first picture. */
  at: Vec3;
  normal: Vec3;
  lit: boolean;
}

/** A dot in the picture, in shares of its width and height. */
export interface LitSpot {
  /** Always the same for the same dot. */
  id: number;
  x: number;
  y: number;
  /** How much it faces the camera: 1 straight, 0 at the edge. */
  facing: number;
}

/** The middle of the object, in shares of the picture, and how far away it is. */
export interface Place {
  x: number;
  y: number;
  far: number;
  /** How badly the shape and the outline go together. */
  off: number;
}

export interface SurfaceView {
  spots: LitSpot[];
  /** Distance of the object. */
  far: number;
  /** Between two dots that face the camera, as a share of the picture's longer side. */
  apart: number;
}

interface Box { left: number; top: number; right: number; bottom: number }
interface View extends Filmed {
  R: Mat3;
  box: Box;
  /** Half as wide as a disc with the area of the outline, for every step forward. */
  wide: number;
  /** How far the outline reaches in each of `EDGES` directions, in pixels. */
  edge: Float64Array;
  /** Where the middle of the object is, across and down for every step forward, and how far away. */
  at: { u: number; v: number; far: number };
}
interface Lay {
  views: View[];
  /** From the middle to the surface, in every direction. */
  reach: Float32Array;
  normals: Vec3[];
  lit: Uint8Array;
  /** Those that have a dot, and how far apart these are. */
  chosen: number[];
  apart: number;
}

/** Directions from the middle in which the surface is known. */
const DOTS = 640;
/** So many of them get a dot, evenly spread over the surface. More look like glitter. */
const SPREAD = 190;
/** Those that have one keep it until they are this much too close to another, so that the dots stay where they are while the shape becomes clearer. */
const KEEPS = 0.65;
/** Neighbours that come one after the other here are far apart, so that dots can be chosen in this order. */
const MIXED = Array.from({ length: DOTS }, (_, i) => (i * 397) % DOTS);
const WAYS: Vec3[] = Array.from({ length: DOTS }, (_, i) => {
  const z = 1 - (2 * i + 1) / DOTS;
  const angle = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.sqrt(1 - z * z) * Math.cos(angle), Math.sqrt(1 - z * z) * Math.sin(angle), z];
});
/** The six dots around each, in turn, so that neighbours tell which way the surface faces. */
const AROUND = WAYS.map((way) => {
  const near = WAYS.map((other, j) => ({ j, off: dot(way, other) })).sort((a, b) => b.off - a.off).slice(1, 7).map(({ j }) => j);
  const side = normalize(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const other = cross(way, side);
  return near.sort((a, b) => Math.atan2(dot(WAYS[a], other), dot(WAYS[a], side)) - Math.atan2(dot(WAYS[b], other), dot(WAYS[b], side)));
});
/** Steps from the outside to the middle in which the surface is looked for. */
const STEPS = 28;
/** A ball this much larger than the first outline holds the object. */
const ROOM = 1.25;
/** Views used for the shape, and degrees by which two have to differ. */
const MOST_VIEWS = 20;
const OTHER_VIEW = 7;
/** Outlines are sometimes wrong. With so many of them, one may disagree. */
const FORGIVE = 8;
/** Where no picture shows the object from the side, it is taken to reach this far, in shares of half its width. Otherwise it would seem to stretch far towards the camera, and the dots there would slide. */
const GUESSED_DEPTH = 0.6;
/** The outline and the shape fit worse than this when the object no longer lies as it did. */
export const MISFIT = 0.8;
/** A spot is done when it was filmed this often, from places this many degrees apart, and looking at it no more slanted than this. */
const PICTURES = 3;
const APART = 18;
const SLANTED = 60;
const STEEPEST = Math.cos((SLANTED * Math.PI) / 180);
/** Seen flatter than this, a dot is at the edge of the object and not drawn. */
const AT_EDGE = 0.12;
/** Squares across, to compare an outline with the shape. */
const SQUARES = 26;

/** Directions in the picture in which an outline and the shape are lined up in the end. */
const EDGES: [number, number][] = Array.from({ length: 32 }, (_, k) => [Math.cos((k * Math.PI) / 16), Math.sin((k * Math.PI) / 16)]);
/** An outline that reaches this share of its size further than the shape does count for half: a part is missing, or something else is in it. */
const BESIDE = 0.03;

const RADIANS = Math.PI / 180;

/** Takes directions on the object to right, down and forward in the picture. */
export function cameraOf([x, y, z, w]: Quaternion, offset: number): Mat3 {
  const [c, s] = [Math.cos(offset * RADIANS), Math.sin(offset * RADIANS)];
  // Clockwise seen from above, like headings.
  const round = (a: number, b: number, up: number): Vec3 => [c * a + s * b, -s * a + c * b, up];
  return [
    ...round(1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)),
    ...round(-2 * (x * y - z * w), -1 + 2 * (x * x + z * z), -2 * (y * z + x * w)),
    ...round(-2 * (x * z + y * w), -2 * (y * z - x * w), -1 + 2 * (x * x + y * y)),
  ] as Mat3;
}

export class Surface {
  private readonly views = new Map<number, View>();
  private readonly lays = new Map<number, Lay>();

  /** Adds a picture, or says something else about one from before. False when it says the same, and nothing had to be done. */
  show(filmed: Filmed): boolean {
    const old = this.views.get(filmed.picture);
    if (old && old.lay === filmed.lay && Math.abs(old.offset - filmed.offset) < 1) {
      if (old.isUseful === filmed.isUseful) return false;
      old.isUseful = filmed.isUseful;
      this.light(this.lays.get(old.lay)!);
      return true;
    }
    if (old) this.forget(filmed.picture);
    const view = viewOf(filmed);
    if (!view) return old !== undefined;
    let lay = this.lays.get(filmed.lay);
    if (lay?.views.length) this.fit(view, lay, true);
    if (!lay) this.lays.set(filmed.lay, (lay = { views: [], reach: new Float32Array(DOTS), normals: [], lit: new Uint8Array(DOTS), chosen: [], apart: 0 }));
    lay.views.push(view);
    this.views.set(filmed.picture, view);
    // Those from before are looked at again in turn, now that more is known.
    if (lay.views.length > 2) this.fit(lay.views[1 + (lay.views.length % (lay.views.length - 1))], lay, false);
    this.carve(lay);
    this.light(lay);
    return true;
  }

  /** A picture turned out not to show the object as it lies. False when nobody had thought so. */
  forget(picture: number): boolean {
    const view = this.views.get(picture);
    if (!view) return false;
    this.views.delete(picture);
    const lay = this.lays.get(view.lay)!;
    lay.views.splice(lay.views.indexOf(view), 1);
    if (!lay.views.length) this.lays.delete(view.lay);
    else {
      this.carve(lay);
      this.light(lay);
    }
    return true;
  }

  dots(lay: number): Dot[] {
    const known = this.lays.get(lay);
    return known ? WAYS.map((way, i) => ({ at: scale(way, known.reach[i]), normal: known.normals[i], lit: !!known.lit[i] })) : [];
  }

  /** The lit dots as the camera sees them now, with the middle of the object at `place`. */
  view(lay: number, turned: Quaternion, offset: number, place: { x: number; y: number }, width: number, height: number, far = this.lays.get(lay)?.views.at(-1)!.at.far): SurfaceView | undefined {
    const known = this.lays.get(lay);
    if (!known || far === undefined) return undefined;
    const spots = this.places(lay, turned, offset, { ...place, far }, width, height).filter(({ id }) => known.lit[id]);
    return { spots, far, apart: this.apart(lay) / far };
  }

  /** Between two dots, where the object is one step away. */
  apart(lay: number): number {
    return LENS * (this.lays.get(lay)?.apart ?? 0);
  }

  /** Those that are not lit as well. */
  places(lay: number, turned: Quaternion, offset: number, { x: across, y: down, far }: Omit<Place, 'off'>, width: number, height: number): (LitSpot & { isLit: boolean })[] {
    const known = this.lays.get(lay);
    if (!known) return [];
    const R = cameraOf(turned, offset);
    const focal = LENS * Math.max(width, height);
    const middle: Vec3 = [((across - 0.5) * width * far) / focal, ((down - 0.5) * height * far) / focal, far];
    return known.chosen.flatMap((i) => {
      const [a, b, c] = turn(R, scale(WAYS[i], known.reach[i]));
      const [x, y, z] = [a + middle[0], b + middle[1], c + middle[2]];
      const facing = -dot(turn(R, known.normals[i]), normalize([x, y, z]));
      return facing < AT_EDGE || z <= 0 ? [] : [{ id: i, x: 0.5 + (focal * x) / z / width, y: 0.5 + (focal * y) / z / height, facing, isLit: !!known.lit[i] }];
    });
  }

  /** Where the object is in a picture that is not added, if it still lies this way, and how badly that fits. */
  locate(lay: number, turned: Quaternion, offset: number, outline: Filmed['outline']): Place | undefined {
    const known = this.lays.get(lay);
    const view = known && viewOf({ picture: -1, turn: turned, offset, lay, isUseful: false, outline });
    if (!view) return undefined;
    const off = this.fit(view, known, true);
    return { ...placeOf(view), off };
  }

  /**
   * How far what one sees of the object goes across the picture when the phone
   * turns around it like this and the middle stays in place, in shares of the
   * picture's width and height.
   */
  passing(lay: number, from: Quaternion, to: Quaternion, offset: number, { x, y, far }: Omit<Place, 'off'>, width: number, height: number): { dx: number; dy: number } {
    const known = this.lays.get(lay);
    const focal = LENS * Math.max(width, height);
    const middle: Vec3 = [((x - 0.5) * width * far) / focal, ((y - 0.5) * height * far) / focal, far];
    const [before, after] = [cameraOf(from, offset), cameraOf(to, offset)];
    let [dx, dy, all] = [0, 0, 0];
    for (const i of known?.chosen ?? []) {
      const at = scale(WAYS[i], known!.reach[i]);
      const [p, q] = [before, after].map((R) => { const [a, b, c] = turn(R, at); return [a + middle[0], b + middle[1], c + middle[2]] as Vec3; });
      const facing = -dot(turn(before, known!.normals[i]), normalize(p));
      if (facing <= 0) continue;
      dx += facing * (q[0] / q[2] - p[0] / p[2]);
      dy += facing * (q[1] / q[2] - p[1] / p[2]);
      all += facing;
    }
    return all ? { dx: (dx * focal) / all / width, dy: (dy * focal) / all / height } : { dx: 0, dy: 0 };
  }

  /** Finds from where a picture was taken: the shape, as far as it is known, has to fill the outline and not more. */
  private fit(view: View, { views, reach }: Lay, isNew: boolean): number {
    const { R, outline: { mask, width, height }, box } = view;
    const focal = LENS * Math.max(width, height);
    const turned = WAYS.map((way, i) => turn(R, scale(way, reach[i])));
    const [wide, high] = [box.right - box.left, box.bottom - box.top];
    const size = (Math.max(wide, high) * 1.4) / SQUARES;
    const [left, top] = [(box.left + box.right) / 2 - (size * SQUARES) / 2, (box.top + box.bottom) / 2 - (size * SQUARES) / 2];
    const shown = new Uint8Array(SQUARES ** 2);
    for (let i = 0; i < shown.length; i++) {
      const [x, y] = [left + ((i % SQUARES) + 0.5) * size, top + (Math.floor(i / SQUARES) + 0.5) * size].map(Math.floor);
      shown[i] = x < 0 || y < 0 || x >= width || y >= height ? 2 : mask![y * width + x] >= INSIDE ? 1 : 0;
    }
    const filled = new Uint8Array(SQUARES ** 2);
    const off = ({ u, v, far }: View['at']) => {
      filled.fill(0);
      let beside = 0;
      for (const [a, b, c] of turned) {
        const z = c + far;
        if (z < 0.1) return Infinity;
        const [x, y] = [((focal * (a + u * far)) / z + width / 2 - left) / size, ((focal * (b + v * far)) / z + height / 2 - top) / size];
        const [i, j] = [Math.floor(x), Math.floor(y)];
        if (i < 0 || j < 0 || i >= SQUARES || j >= SQUARES) {
          beside++;
          continue;
        }
        const at = j * SQUARES + i;
        if (shown[at] === 0) beside += toOutline(shown, x, y);
        filled[at] = 1;
      }
      // A square counts as filled when a dot is in it or next to it.
      let empty = 0;
      for (let i = 0; i < shown.length; i++) {
        if (shown[i] !== 1 || filled[i]) continue;
        const x = i % SQUARES;
        const next = (x > 0 && filled[i - 1]) || (x < SQUARES - 1 && filled[i + 1]) || filled[i - SQUARES] || filled[i + SQUARES];
        if (!next) empty++;
      }
      // The shape is still too large where nobody looked, so what it lacks says more.
      return (3 * empty) / SQUARES + (6 * beside) / DOTS;
    };
    let { at } = view;
    if (isNew) {
      // Larger in the picture means nearer.
      const last = views.at(-1)!;
      const sizeOf = ({ box: b, outline: o }: View) => Math.hypot(b.right - b.left, b.bottom - b.top) / Math.max(o.width, o.height);
      at = { ...at, far: Math.max(0.2, Math.min(5, (last.at.far * sizeOf(last)) / sizeOf(view))) };
    }
    let least = off(at);
    const across = Math.max(wide, high) / focal;
    for (let step = isNew ? 0.12 : 0.05; step > 0.012; step /= 2) {
      for (let round = 0, better = true; better && round < 6; round++) {
        better = false;
        for (const [du, dv, times] of [[step, 0, 1], [-step, 0, 1], [0, step, 1], [0, -step, 1], [0, 0, 1 + step], [0, 0, 1 / (1 + step)]]) {
          const next = { u: at.u + du * across, v: at.v + dv * across, far: at.far * times };
          const value = off(next);
          if (value < least - 1e-6) [at, least, better] = [next, value, true];
        }
      }
    }
    view.at = lineUp(view, turned, at);
    return least;
  }

  /** The surface in every direction is where the outermost place is that all outlines have inside. */
  private carve(lay: Lay): void {
    const { views, reach } = lay;
    const some: View[] = [];
    for (const view of views.toReversed()) if (some.length < MOST_VIEWS && !some.some((other) => degreesApart(other.R, view.R) < OTHER_VIEW)) some.push(view);
    const [first] = views;
    const { width, height } = first.outline;
    const ball = (ROOM * Math.max(first.box.right - first.box.left, first.box.bottom - first.box.top) * first.at.far) / 2 / (LENS * Math.max(width, height));
    const forgiven = some.length < FORGIVE ? 0 : 1;
    const guessed = (GUESSED_DEPTH * some.reduce((sum, { wide, at }) => sum + wide * at.far, 0)) / some.length;
    const isOn = (point: Vec3) => {
      let outside = 0;
      for (const { R, at: { u, v, far }, outline } of some) {
        const [a, b, c] = turn(R, point);
        const focal = LENS * Math.max(outline.width, outline.height);
        const x = Math.floor((focal * (a + u * far)) / (c + far) + outline.width / 2);
        const y = Math.floor((focal * (b + v * far)) / (c + far) + outline.height / 2);
        // Nobody knows what is beside the picture.
        if (x < 0 || y < 0 || x >= outline.width || y >= outline.height) continue;
        if (outline.mask![y * outline.width + x] < INSIDE && ++outside > forgiven) return false;
      }
      return true;
    };
    WAYS.forEach((way, i) => {
      let [out, inside] = [ball, 0];
      for (let step = STEPS; step > 0; step--) {
        const at = (ball * step) / STEPS;
        if (isOn(scale(way, at))) {
          inside = at;
          break;
        }
        out = at;
      }
      for (let round = 0; round < 3 && out > inside; round++) {
        const at = (out + inside) / 2;
        if (isOn(scale(way, at))) inside = at;
        else out = at;
      }
      const unseen = Math.min(...some.map(({ R }) => Math.abs(dot(way, [R[6], R[7], R[8]]))));
      reach[i] = inside + unseen * (Math.min(inside, guessed) - inside);
    });
    let area = 0;
    lay.normals = WAYS.map((way, i) => {
      const near = AROUND[i].map((j) => scale(WAYS[j], reach[j]));
      let sum: Vec3 = [0, 0, 0];
      near.forEach((one, k) => {
        const part = cross(one, near[(k + 1) % near.length]);
        sum = [sum[0] + part[0], sum[1] + part[1], sum[2] + part[2]];
      });
      // Around the middle these areas add up to what the ring encloses, whatever the middle is.
      const all = normalize(sum);
      // The ring encloses about three times the part that belongs to one dot.
      area += Math.hypot(...sum) / 6;
      return Number.isFinite(all[0]) ? (dot(all, way) < 0 ? scale(all, -1) : all) : way;
    });
    this.spread(lay, area);
  }

  /** Spreads the dots evenly, whatever the shape. */
  private spread(lay: Lay, area: number): void {
    const { reach, chosen } = lay;
    lay.apart = Math.sqrt(area / SPREAD);
    const places: Vec3[] = [];
    const choose = (i: number, apart: number) => {
      const at = scale(WAYS[i], reach[i]);
      if (places.some((other) => Math.hypot(other[0] - at[0], other[1] - at[1], other[2] - at[2]) < apart)) return false;
      places.push(at);
      return true;
    };
    const kept = chosen.filter((i) => choose(i, KEEPS * lay.apart));
    lay.chosen = [...kept, ...MIXED.filter((i) => !kept.includes(i) && choose(i, 0.85 * lay.apart))];
  }

  private light(lay: Lay): void {
    const useful = lay.views.filter(({ isUseful }) => isUseful);
    const eyes = useful.map(({ R, at: { u, v, far } }) => turn(transpose(R), [-u * far, -v * far, -far]));
    for (let i = 0; i < DOTS; i++) {
      const at = scale(WAYS[i], lay.reach[i]);
      const from = lay.reach[i] ? eyes.map((eye) => normalize(subtract(eye, at))).filter((way) => dot(way, lay.normals[i]) > STEEPEST) : [];
      lay.lit[i] = from.length >= PICTURES && from.some((a, k) => from.some((b, j) => j > k && dot(a, b) < Math.cos(APART * RADIANS))) ? 1 : 0;
    }
  }
}

function viewOf(filmed: Filmed): View | undefined {
  const { outline: { mask, width, height } } = filmed;
  const box = boxOf(filmed.outline);
  if (!box) return undefined;
  const focal = LENS * Math.max(width, height);
  const area = mask!.reduce((sum, value) => sum + (value >= INSIDE ? 1 : 0), 0);
  const at = { u: (box.left + box.right - width) / 2 / focal, v: (box.top + box.bottom - height) / 2 / focal, far: 1 };
  return { ...filmed, R: cameraOf(filmed.turn, filmed.offset), box, edge: edgeOf(filmed.outline), wide: Math.sqrt(area / Math.PI) / focal, at };
}

/** How far the outline reaches in each direction. Where the picture cuts it off, nobody knows. */
function edgeOf({ mask, width, height }: Filmed['outline']): Float64Array {
  const edge = new Float64Array(EDGES.length).fill(-Infinity);
  const isCut = new Uint8Array(EDGES.length);
  for (let y = 0; y < height; y++) {
    let [left, right] = [0, width - 1];
    while (left < width && mask![y * width + left] < INSIDE) left++;
    if (left === width) continue;
    while (mask![y * width + right] < INSIDE) right--;
    for (const x of [left, right]) {
      const isAtBorder = !x || !y || x === width - 1 || y === height - 1;
      EDGES.forEach(([c, s], k) => {
        const reach = c * (x + 0.5) + s * (y + 0.5);
        if (reach <= edge[k]) return;
        edge[k] = reach;
        isCut[k] = isAtBorder ? 1 : 0;
      });
    }
  }
  return edge.map((reach, k) => (isCut[k] ? NaN : reach));
}

/** Moves the shape until it reaches as far as the outline on all sides. That tells its place to a fraction of what comparing squares does. */
function lineUp({ edge, box, outline: { width, height } }: View, turned: Vec3[], at: View['at']): View['at'] {
  const focal = LENS * Math.max(width, height);
  const loose = BESIDE * Math.max(box.right - box.left, box.bottom - box.top);
  for (let round = 0; round < 4; round++) {
    const { u, v, far } = at;
    const places = turned.map(([a, b, c]) => [(focal * (a + u * far)) / (c + far) + width / 2, (focal * (b + v * far)) / (c + far) + height / 2]);
    const [middleX, middleY] = [focal * u + width / 2, focal * v + height / 2];
    const [A, b] = [new Float64Array(9), new Float64Array(3)];
    EDGES.forEach(([c, s], k) => {
      if (Number.isNaN(edge[k])) return;
      let reach = -Infinity;
      for (const [x, y] of places) reach = Math.max(reach, c * x + s * y);
      const off = edge[k] - reach;
      const weight = 1 / (1 + (off / loose) ** 2);
      const row = [c, s, reach - c * middleX - s * middleY];
      row.forEach((p, i) => {
        b[i] += weight * p * off;
        row.forEach((q, j) => { A[i * 3 + j] += weight * p * q; });
      });
    });
    const [dx, dy, larger] = solveSystem(A, b);
    if (![dx, dy, larger].every(Number.isFinite) || Math.abs(larger) > 0.3) return at;
    at = { u: u + dx / focal, v: v + dy / focal, far: far / (1 + larger) };
  }
  return at;
}

function placeOf({ at: { u, v, far }, outline: { width, height } }: View): Omit<Place, 'off'> {
  const focal = LENS * Math.max(width, height);
  return { x: 0.5 + (u * focal) / width, y: 0.5 + (v * focal) / height, far };
}

/** Roughly how many squares away the outline is from a place outside of it, as a share of all, up to a quarter. */
function toOutline(shown: Uint8Array, x: number, y: number): number {
  const most = SQUARES / 4;
  for (let ring = 1; ring < most; ring++) {
    for (const [a, b] of [[ring, 0], [-ring, 0], [0, ring], [0, -ring]]) {
      const [i, j] = [Math.floor(x + a), Math.floor(y + b)];
      if (i >= 0 && j >= 0 && i < SQUARES && j < SQUARES && shown[j * SQUARES + i] === 1) return ring / most;
    }
  }
  return 1;
}

function boxOf({ mask, width }: Filmed['outline']): Box | undefined {
  if (!mask) return undefined;
  const box = { left: Infinity, top: Infinity, right: -1, bottom: -1 };
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < INSIDE) continue;
    const [x, y] = [i % width, Math.floor(i / width)];
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x + 1);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y + 1);
  }
  return box.right > 0 ? box : undefined;
}
