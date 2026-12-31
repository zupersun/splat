import type { Vector } from '../splats.ts';
import { BENT, betweenLinks, bodyAt, DEEP, GAP, halfAt, LINE, outlineAt, rodAt, SILVER, unbent } from './glassesCase.ts';
import { both, melt, noise, soft, type Shape } from './shape.ts';

/** A pale baby blue, nearly white, and the crease between it and the rim. */
const LINING: Vector = [0.9, 0.965, 1];
const CREASE: Vector = [0.26, 0.29, 0.31];
/** How thick the walls are, how far inside the rim the lining begins, and how thick it is. */
const [WALL, BELOW, THICK] = [0.044, 0.03, 0.014];
/** The lining runs on from the tray into the lid between the slits at both ends of the hinge. */
const [WEB, WEB_OUT] = [0.81, 0.095];
/** The lid turns around this line, just behind the rim. */
const AXIS = -DEEP - BENT * 0.7;
/** The largest reach of a splat on the lining, small enough for its nap. */
const FINE = 0.016;

/** How far a place in there is from the inner edge of the rim, along the wall. */
const fromRim = (x: number, up: number, w: number) => Math.hypot(Math.min(0, outlineAt(x, w) + WALL), up);
/** The hollow of a half. The scoop only shows as a gentle swelling in there. */
const hollowAt = (x: number, up: number, w: number) => both(bodyAt(x, up, w, 0.2), outlineAt(x, w), 0.1) + WALL + THICK * soft(BELOW - 0.01, BELOW + 0.014, fromRim(x, up, w));

/** The case with its lid open by this many radians. `middle` is where the middle of it all is, seen from the middle of the closed case. */
export function openCase(open: number, middle: Vector, size: number): Shape {
  const [cos, sin, halfCos, halfSin] = [Math.cos(open), Math.sin(open), Math.cos(open / 2), Math.sin(open / 2)];
  const inCase = (place: Vector) => place.map((value, i) => value / size + middle[i]!) as Vector;

  /** All parts there: how far away each is, and where the place is, seen from the half it is nearer to. */
  function measure(place: Vector) {
    const [x, y, z] = place;
    const front = z - AXIS;
    // From one rim straight across to the other.
    const [out, aside] = [front * halfCos + y * halfSin, y * halfCos - front * halfSin];
    const isLid = aside > 0;
    // Both halves are the same, so the lid is a tray that is turned over.
    const up = isLid ? y * cos - front * sin : -y;
    const w = unbent(x, isLid ? y * sin + front * cos + AXIS : z);
    const half = both(halfAt(x, up, w, 0.06, 0.06), -hollowAt(x, up, w), 0.035);
    const web = both(both(out - WEB_OUT, 0.035 - out, 0.04), both(Math.hypot(aside, 0.02) * halfCos - out * halfSin - 0.03, Math.abs(x) - WEB, 0.03), 0.03);
    return { half, web, rod: rodAt(x, y, unbent(x, z) + 0.02), x, up, w, out };
  }

  // The same place is asked about several times in a row.
  let last: { place: Vector; found: ReturnType<typeof measure> } | null = null;
  function parts(place: Vector) {
    if (!last || last.place.some((value, i) => value !== place[i])) last = { place, found: measure(place) };
    return last.found;
  }

  function colour(place: Vector): Vector {
    const { half, web, rod, x, up, w, out } = parts(place);
    const nearest = Math.min(half, web, rod);
    if (nearest === rod) return betweenLinks(x) ? LINE : SILVER;
    if (nearest === web) return LINING;
    if (hollowAt(x, up, w) > WALL / 2) return SILVER;
    // Between the slits nothing interrupts the lining.
    if (Math.abs(x) < WEB - 0.02 && out < 0.3) return LINING;
    const far = fromRim(x, up, w);
    return far < BELOW - GAP ? SILVER : far < BELOW + GAP ? CREASE : LINING;
  }

  return {
    metal: (place) => ([SILVER, LINE].includes(colour(inCase(place))) ? 1 : 0),
    distance(place) {
      const { half, web, rod } = parts(inCase(place));
      return size * Math.min(melt(half, web, 0.1), rod);
    },
    colour: (place) => colour(inCase(place)),
    tint(place) {
      const there = inCase(place);
      if (colour(there) !== LINING) return [1, 1, 1];
      // Less light gets in between the two towards the hinge.
      return grey((0.84 + 0.16 * soft(-0.1, 1, parts(there).out)) * nap(there));
    },
    // What light gets into a pale case goes back and forth in it.
    bounce: (place) => (colour(inCase(place)) === LINING ? 0.4 : 0),
    finest: (place) => (colour(inCase(place)) === LINING ? FINE : 1),
  };
}

const grey = (light: number): Vector => [light, light, light];
/** The nap of the lining: short fibres that lie this way and that, in soft patches. */
function nap([x, y, z]: Vector): number {
  const fibres = noise(x * 75, y * 40, z * 40) - 0.5 + 0.6 * (noise(x * 34 + 9, y * 60, z * 60) - 0.5);
  return 1 + 0.085 * fibres + 0.04 * (noise(x * 5, y * 5 + 3, z * 5) - 0.5);
}

/** Just over 2 cm between the lips of a case that is 17 cm long. */
const OPEN = (18 * Math.PI) / 180;
export const glassesCaseOpen = openCase(OPEN, [0, 0.06, -0.02], 1);
