import type { Vector } from '../splats.ts';
import { within, type Shape } from './shape.ts';
import { CREAM, cream, FINE, foam, MATCHA, surface, swell } from './sheep.ts';

const [PAPER, SILVER, FOLD]: [Vector, Vector, Vector] = [[0.89, 0.89, 0.87], [0.89, 0.89, 0.895], [0.74, 0.74, 0.75]];

/** The top of the cup and its bottom, where the silver sleeve ends, and how high the matcha stands. */
const [TOP, BOTTOM, SLEEVE, FULL] = [1.135, -1.135, -0.87, 1.068];
/** The rolled rim: how far out its middle is, and how thick it is. */
const [RIM, ROLL] = [1.056, 0.044];
/** Where the matcha meets the rim. What is farther out can only be seen from below, and passes for the rim there. */
const BRIM = RIM - ROLL + 0.0065;
/** How wide the sleeve is in the middle, how much wider with every step up, and how far the cup inside it is from its outside. */
const [WIDE, SLANT, SHEET] = [0.898, 0.116, 0.032];
const STEEP = Math.hypot(1, SLANT);
/** The bottom is set in: how deep, and how wide the edge around it is. */
const [HOLLOW, EDGE] = [0.08, 0.05];
/** Where the sleeve is glued together, as an angle, and half the width of the line there: just room for one row of splats. */
const [SEAM, LINE] = [0.95, 0.0106];

/** It ends just below the matcha, inside the rim. */
const sleeve = (y: number, around: number) => within([(around - WIDE - SLANT * y) / STEEP, SLEEVE - y, y - FULL + 0.02], 0.012);

/** The white cup: a rolled rim, and what shows of it below the sleeve. */
const cup = (y: number, around: number) => {
  const roll = Math.hypot(around - RIM, y - (TOP - ROLL)) - ROLL;
  const foot = within([(around - WIDE - SLANT * y + SHEET) / STEEP, BOTTOM - y, y - SLEEVE - 0.1], 0.018);
  const hollow = within([around - (WIDE + SLANT * BOTTOM - SHEET - EDGE), y - BOTTOM - HOLLOW], 0.018);
  return Math.min(roll, Math.max(foot, -hollow));
};

/** It gets deeper from the rim inwards. A thin sheet would show its underside through the top. */
const matcha = ([x, y, z]: Vector): [number, Vector] => {
  const beyond = Math.hypot(x, z) - (BRIM + 0.0135);
  const [distance, colour] = surface(x, y - FULL - swell(x, z), z);
  return [Math.max(distance, beyond, (beyond - (y - FULL + 0.015)) * Math.SQRT1_2), colour];
};

function colour([x, y, z]: Vector): Vector {
  const around = Math.hypot(x, z);
  const isSeam = Math.abs(z * Math.cos(SEAM) - x * Math.sin(SEAM)) < LINE && x * Math.cos(SEAM) + z * Math.sin(SEAM) > 0;
  let [best, nearest] = [isSeam ? FOLD : SILVER, sleeve(y, around)];
  const next = (distance: number, its: Vector) => {
    if (distance < nearest) [best, nearest] = [its, distance];
  };
  next(cup(y, around), PAPER);
  const [distance, its] = matcha([x, y, z]);
  next(distance, around > BRIM ? PAPER : its);
  return best;
}

/** The sheep matcha latte of a shop in Shanghai, in its silver paper cup, without the logo. */
export const sheepMatcha: Shape = {
  metal: (place) => ([SILVER, FOLD].includes(colour(place)) ? 0.8 : 0),
  uneven: 0.025,
  distance([x, y, z]) {
    const around = Math.hypot(x, z);
    return Math.min(sleeve(y, around), cup(y, around), matcha([x, y, z])[0]);
  },
  colour,
  finest: (place) => (colour(place) === MATCHA ? FINE : Infinity),
  tint(place) {
    const [here, [x, y, z]] = [colour(place), place];
    if (here === MATCHA) return foam(place);
    return here === CREAM ? cream(x, y - FULL - swell(x, z), z) : [1, 1, 1];
  },
};
