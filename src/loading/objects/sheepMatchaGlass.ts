import type { Vector } from '../splats.ts';
import { both, melt, noise, soft, type Shape } from './shape.ts';
import { CREAM, cream, FINE, foam, MATCHA, surface, swell } from './sheep.ts';

/** The top of the glass and its bottom, how high the drink stands in it, and how deep it goes. Below that is thick glass. */
const [TOP, BOTTOM, FULL, FLOOR] = [1.25, -1.25, 1.12, -0.93];
/** The rolled rim: how far out its middle is, and how thick it is. */
const [RIM, ROLL] = [1.105, 0.088];
/** How thick the wall is. */
const WALL = 0.045;
/** It has this many flat sides, which turn round between these heights. */
const [SIDES, FLAT, ROUND] = [10, -0.1, 1.08];

/** How far a place is out from the side of the glass. */
function beside(x: number, y: number, z: number, around: number): number {
  const up = Math.min(1, Math.max(0, (y - BOTTOM) / (TOP - BOTTOM)));
  const wide = 0.83 + 0.215 * (1 - (1 - up) ** 1.6);
  const round = soft(FLAT, ROUND, y);
  if (round === 1) return around - wide;
  const step = (2 * Math.PI) / SIDES;
  const angle = Math.abs((((Math.atan2(z, x) % step) + 1.5 * step) % step) - step / 2);
  const flat = both(around * Math.cos(angle), around * Math.cos(step - angle), 0.05);
  return flat + (around - flat) * round - wide;
}

/** The glass itself, empty. */
const glass: Shape = {
  distance([x, y, z]) {
    const around = Math.hypot(x, z);
    const side = beside(x, y, z, around);
    const body = both(both(side, BOTTOM - y, 0.15), y - (TOP - ROLL), 0.02);
    const roll = Math.hypot(around - RIM, y - (TOP - ROLL)) - ROLL;
    // The hollow goes up through the rim.
    const hollow = Math.max(side + WALL, FLOOR - y);
    return both(melt(body, roll, 0.08), -hollow, 0.05);
  },
  // The drink lies against the inside.
  isHidden: ([x, y, z]) => y < FULL - 0.015 && beside(x, y, z, Math.hypot(x, z)) < -WALL / 2 && y > BOTTOM + 0.1,
  colour: () => [1, 1, 1],
  clear([x, y, z]) {
    // The wall is thin, so it bends little: from the outside up to the rim, and inside up to its top.
    const isInside = beside(x, y, z, Math.hypot(x, z)) < -WALL / 2;
    const rim = isInside ? 0.38 + 0.62 * soft(FULL, TOP - 0.03, y) : soft(FULL - 0.16, FULL - 0.02, y);
    return 0.12 + 0.88 * Math.max(rim, 1 - soft(FLOOR - 0.02, FLOOR + 0.2, y));
  },
  tint([x, y, z]) {
    // Inside it mirrors the matcha that it stands around.
    const isInside = Math.hypot(x, z) < RIM - ROLL * 0.6 && y > FULL - 0.02;
    return isInside ? mix([1, 1, 1], [0.85, 1, 0.35], 0.9 * (1 - soft(FULL, FULL + 0.09, y))) : [1, 1, 1];
  },
};

/** Glass makes a drink look as if it filled the wall too, so it does here. */
const drinkSide = (x: number, y: number, z: number) => beside(x, y, z, Math.hypot(x, z)) + WALL - 0.036;
const above = (x: number, y: number, z: number) => y - FULL - (Math.abs(y - FULL) < 0.12 ? swell(x, z) : 0);
const drinkDistance = ([x, y, z]: Vector) => Math.max(both(drinkSide(x, y, z), FLOOR - y, 0.08), surface(x, above(x, y, z), z)[0]);

const drinkColour = ([x, y, z]: Vector): Vector => {
  if (y < FULL - 0.05) return MILK;
  const up = above(x, y, z);
  return up > -0.012 ? surface(x, up, z)[1] : MILK;
};
const MILK: Vector = [0.98, 0.94, 0.84];
/** Matcha as it is seen from the side: deep at the top, and pale where it mixes with the milk. */
const [DEEP, PALE]: [Vector, Vector] = [[0.36, 0.48, 0.07], [0.7, 0.77, 0.5]];

/** Which pour it is: any number gives another one. This one has a long drip. */
const POUR = 137;

/** It sinks in round clouds, some of them far down, with veils between them that are half mixed already. */
function clouds(x: number, y: number, z: number): Vector {
  // What sinks drags the rest along, so everything is bent and drawn out downwards.
  const [u, v] = [x + 0.3 * (noise(x * 2.2 + POUR, y * 1.6, z * 2.2) - 0.5), z + 0.3 * (noise(x * 2.2, y * 1.6 + 7, z * 2.2 + POUR) - 0.5)];
  const billow = Math.abs(noise(u * 3.4 + 9 + POUR, y * 2.3, v * 3.4) - 0.5) * 2;
  const deep = y - 0.12 + 1.15 * (noise(u * 1.6 + POUR, y * 0.6, v * 1.6) - 0.5) + 0.5 * (billow - 0.4) + 0.16 * (noise(u * 8, y * 4 + 4, v * 8 + POUR) - 0.5);
  const veil = 0.3 * soft(0.35, 0, billow) * soft(0.95, 0.2, y);
  return mix(mix(MILK, PALE, soft(-0.3, 0.06, deep)), DEEP, soft(-0.04, 0.38, deep) * (1 - veil));
}

/** Matcha that sinks into milk, with the sheep on it. */
const drink: Shape = {
  uneven: 0.03,
  finest: (place) => (drinkColour(place) === MATCHA ? FINE : Infinity),
  distance: drinkDistance,
  colour: drinkColour,
  tint(place) {
    const here = drinkColour(place);
    const [x, y, z] = place;
    // Where it meets the glass, the wall takes some of its light.
    if (here === MATCHA) return mix(foam(place), [0.62, 0.68, 0.5], 0.7 * soft(-0.05, 0, drinkSide(x, y, z)));
    if (here !== MILK) return here === CREAM ? cream(x, above(x, y, z), z) : [1, 1, 1];
    const mixed = clouds(x, y, z);
    return mixed.map((value, i) => value / MILK[i]!) as Vector;
  },
};

const mix = (a: Vector, b: Vector, share: number) => a.map((value, i) => value + (b[i]! - value) * share) as Vector;

/** The sheep matcha over milk, in a chubby glass with flat sides, a thick rim and a thick bottom. */
export const sheepMatchaGlass = [drink, glass];
