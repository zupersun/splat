import type { Vector } from '../splats.ts';
import { melt, within, type Shape } from './shape.ts';

const SILVER: Vector = [0.97, 0.96, 0.94];
const LINE: Vector = [0.05, 0.05, 0.055];

/** Half its length and depth, and how high the bottom, the line between lid and tray, and the lip above that line are. */
const [LONG, DEEP, BOTTOM, SEAM, LIP] = [1.5, 0.64, -0.5, -0.2, -0.07];
/** The front curves in and the back curves out. */
const BENT = 0.07;
/** Half the dark line between lid and tray: just room for one row of splats. */
const GAP = 0.0106;
/** The hinge at the back: half its length, how thick it is, and how long its links are. */
const [HINGE, ROD, LINK] = [0.78, 0.022, 0.13];

/** What is in both, with an edge about this round. */
const both = (a: number, b: number, size: number) => -melt(-a, -b, size);

/** A chrome spectacle case: a lid with a scoop like a half moon and slanted ends, on a shallow tray. */
export const glassesCase: Shape = {
  metal: 1,
  distance([x, y, z]) {
    const w = z - BENT * (x * x - 0.9);
    const side = Math.abs(x);
    const outline = within([side - LONG, Math.abs(w) - DEEP], 0.13);

    // From the side: a long slope up from the front, over the top, and round to the back.
    const front = 0.625 * w + 0.781 * y - 0.378;
    const top = -0.42 * w + 0.907 * y - 0.53;
    const back = -0.985 * w + 0.17 * y - 0.605;
    let lid = both(both(front, top, 0.3), back, 0.42);
    // The ends are cut off at a slant, and very slightly hollow.
    const hollow = 0.03 * Math.max(0, 1 - (w / 0.6) ** 2 - ((y - 0.1) / 0.4) ** 2);
    lid = both(lid, 0.88 * side + 0.475 * y - 1.268 + hollow, 0.06);
    // The scoop: its rim is an arc from one front corner over the middle to the other.
    const up = Math.max(0, -0.781 * (w - 0.6) + 0.625 * y);
    const inside = 1 - (x / 1.4) ** 2 - (up / 0.8) ** 2;
    lid = both(lid, front + 0.2 * inside * (0.6 + 0.5 * up), 0.035);
    lid = both(lid, outline + 0.012, 0.05);
    const lip = within([outline, y - LIP, SEAM - y], 0.045);
    lid = both(melt(lid, lip, 0.03), SEAM - y, 0.03);

    // Its sides lean in towards a flat bottom, all in one curve.
    const lean = 0.69 * (SEAM - 0.03 - y);
    const belly = both(both(0.72 * (side - LONG) + lean, 0.72 * (Math.abs(w) - DEEP) + lean, 0.24), BOTTOM - y, 0.3);
    const rim = within([outline, y - SEAM, SEAM - 0.07 - y], 0.03);
    const tray = melt(both(both(outline, belly, 0.1), y - SEAM, 0.03), rim, 0.04);
    const rod = Math.max(Math.hypot(w + DEEP + 0.004, y - SEAM) - ROD, side - HINGE);
    return Math.min(melt(lid, tray, 0.035), rod);
  },
  colour([x, y, z]) {
    const w = z - BENT * (x * x - 0.9);
    const side = Math.abs(x);
    const behind = Math.hypot(w + DEEP, y - SEAM) < 0.045 && side < HINGE;
    if (!behind) return Math.abs(y - SEAM) < GAP ? LINE : SILVER;
    const link = Math.abs(((side + LINK / 2) % LINK) - LINK / 2);
    return link < GAP ? LINE : SILVER;
  },
};
