// Outlines sometimes have a second part that is not the object: a strip of the
// keyboard behind it, for one. A real part, such as what a hand cuts off from
// the rest, is at a place in the room where the other pictures show the object
// as well. Without this, a cube that nobody had touched seemed to lie in two ways.
// Once an object is turned, its own parts are elsewhere in the room, and they
// would go too. So what is left has to show that it was not.

import { patches } from '../../cutout/masks';
import type { SolvedScan } from '../cameras/cameras';
import { spread } from '../joining/fit';
import { cornersOf, eyeOf, middleOf } from './planes';
import { straightRays } from './positions';
import type { Outline } from '../shot';
import { add, dot, length, move, normalize, positionOf, scale, STILL, subtract, transpose, turn, type Motion, type Vec3 } from '../vec';

/** A scan in which the object was not touched has at least this share of its pictures in one position. */
const NEARLY_ALL = 0.8;
/** What is behind the object is in the outlines from few sides: on a real cube, in 7 of 46. What is loose from more of them is a part of the object. */
const FEW = 0.25;

export interface Outlined extends Motion {
  picture: number;
  outline: Outline;
}

/** Places tried in each part, and along the line of sight through each, and pictures that they are looked for in. */
const PLACES = 24;
const DEPTHS = 24;
const PICTURES = 30;
/** From nearly the same spot anything beside the object looks right. As a cosine, 10 degrees. */
const NEAR_BY = 0.985;
/** A part stays when at least this share as many pictures bear it out as the largest part of the same picture. */
const BORNE_OUT = 0.5;

type Lens = Pick<SolvedScan, 'focal' | 'width' | 'height' | 'lens'>;

/** New outlines for the pictures in which a part was not of the object. Only right when the object lay still all the time, see `sortWithout`. */
export function withoutLooseParts<O extends Outlined>(sights: O[], { focal, width, height, lens }: Lens, log: (line: string) => void = () => {}): Map<number, O['outline']> {
  // Nothing is kept of those in one piece: it takes half a megabyte each.
  const parts = sights.map(({ outline: { mask, width: wide } }) => {
    const list = patches(mask, wide, true).map(({ pixels }) => pixels);
    return list.length > 1 ? list.sort((a, b) => b.length - a.length) : [];
  });
  const changed = new Map<number, O['outline']>();
  if (parts.every((list) => list.length < 2)) return changed;
  const only = (outline: Outline, keep: Int32Array[]) => {
    const mask = new Uint8Array(outline.mask.length);
    // With the soft rim around what stays.
    for (const pixels of keep) for (const i of pixels) for (const near of [i, i - 1, i + 1, i - outline.width, i + outline.width]) mask[near] = outline.mask[near];
    return mask;
  };
  const eyes = sights.map((sight, i) => {
    const { cutOff, ...corners } = cornersOf(parts[i].length ? { ...sight.outline, mask: only(sight.outline, parts[i].slice(0, 1)) } : sight.outline, width);
    return eyeOf(sight, STILL, { rays: straightRays(corners, focal, width, height, lens), cutOff });
  });
  const { centre, reach } = middleOf(eyes.filter(({ rays }) => rays.length));
  const ways = eyes.map(({ from }) => normalize(subtract(from, centre)));

  /** The share of the other pictures that show the object where this part may be. */
  const support = (i: number, pixels: Int32Array): number => {
    const { outline } = sights[i];
    const from = positionOf(sights[i]);
    const back = transpose(sights[i].R);
    const others = sights.flatMap((_, j) => (dot(ways[i], ways[j]) < NEAR_BY ? [j] : []));
    const asked = spread(others.length, PICTURES).map((n) => others[n]);
    if (!asked.length) return 1;
    const chosen = spread(pixels.length, PLACES).map((n) => pixels[n]);
    const grow = width / outline.width;
    const rays = straightRays({ n: chosen.length, x: Float32Array.from(chosen, (p) => ((p % outline.width) + 0.5) * grow), y: Float32Array.from(chosen, (p) => (Math.floor(p / outline.width) + 0.5) * grow) }, focal, width, height, lens);
    const best = rays.map((ray) => {
      const way = normalize(turn(back, ray));
      let most = 0;
      for (let step = 0; step < DEPTHS; step++) {
        const at = add(from, scale(way, length(subtract(centre, from)) + ((step + 0.5) / DEPTHS * 2 - 1) * reach));
        most = Math.max(most, asked.filter((j) => shows(sights[j], at)).length / asked.length);
      }
      return most;
    });
    return best.reduce((sum, share) => sum + share, 0) / best.length;
  };
  /** The bend of the lens is less than what an outline may be off by. */
  const shows = ({ outline, ...camera }: Outlined, at: Vec3): boolean => {
    const [x, y, z] = move(camera, at);
    if (z <= 0) return false;
    const grow = width / outline.width;
    const u = Math.floor(((focal * x) / z + width / 2) / grow);
    const v = Math.floor(((focal * y) / z + height / 2) / grow);
    return u >= 0 && v >= 0 && u < outline.width && v < outline.height && outline.mask[v * outline.width + u] > 128;
  };

  const said: string[] = [];
  sights.forEach(({ picture, outline }, i) => {
    const [largest, ...rest] = parts[i];
    if (!rest.length) return;
    const usual = support(i, largest);
    const shares = rest.map((part) => support(i, part));
    const real = rest.filter((_, n) => shares[n] >= BORNE_OUT * usual);
    said.push(`${picture} (${shares.map((share) => share.toFixed(2)).join(', ')} of ${usual.toFixed(2)})`);
    if (real.length < rest.length) changed.set(picture, { ...outline, mask: only(outline, [largest, ...real]) });
  });
  log(`loose parts in ${said.join(', ')}; taken out of ${changed.size} pictures`);
  return changed;
}

/**
 * Which pictures show the object lying in the same way, by `find`. Without the
 * loose parts when all is one position then, and as it was otherwise.
 */
export function sortWithout<O extends Outlined>(sights: O[], lens: Lens, find: (sights: O[]) => number[][], log: (line: string) => void = () => {}): { positions: number[][]; outlines: Map<number, O['outline']> } {
  const outlines = withoutLooseParts(sights, lens, log);
  if (outlines.size && shareOfSides(sights, lens, outlines) <= FEW) {
    const positions = find(sights.map((sight) => ({ ...sight, outline: outlines.get(sight.picture) ?? sight.outline })));
    if (positions.length === 1 && positions[0].length >= sights.length * NEARLY_ALL) return { positions, outlines };
  }
  if (outlines.size) log('the loose parts stay, as the object may have been turned');
  return { positions: find(sights), outlines: new Map() };
}

/**
 * From which share of the sides that were filmed the pictures in `some` are.
 * Pictures from one spot count as one together: whoever holds the phone still at
 * the end takes the same picture many times, with the same mistake in it.
 */
function shareOfSides(sights: Outlined[], { focal, width, height, lens }: Lens, some: Map<number, unknown>): number {
  const eyes = sights.map((sight) => {
    const { cutOff, ...corners } = cornersOf(sight.outline, width);
    return eyeOf(sight, STILL, { rays: straightRays(corners, focal, width, height, lens), cutOff });
  });
  const { centre } = middleOf(eyes.filter(({ rays }) => rays.length));
  const ways = eyes.map(({ from }) => normalize(subtract(from, centre)));
  const counts = ways.map((way) => 1 / ways.filter((other) => dot(way, other) > NEAR_BY).length);
  const sum = (chosen: number[]) => chosen.reduce((all, count) => all + count, 0);
  return sum(counts.filter((_, i) => some.has(sights[i].picture))) / sum(counts);
}
