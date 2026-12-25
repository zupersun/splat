/** Fewer than this rarely solves. */
export const MIN_FRAMES = 20;
/** More than this risks running a phone out of memory while it builds the splat. */
export const MAX_FRAMES = 130;
/** With room for fewer than this, filming more of an object is not worth it. */
const FEWEST_MORE = 10;
export const hasRoom = (pictures: number): boolean => pictures <= MAX_FRAMES - FEWEST_MORE;
