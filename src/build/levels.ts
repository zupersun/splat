import { MAX_FRAMES } from '../capture/limits';
import type { BuildSettings } from '../shape/fromScan';

/** With so many pictures to find the cameras of and the outline model still open, it took 0.95 to 1.0 GB in Safari's engine, and every picture adds to that. */
export const ROOM_FOR_MODEL = 40;

/** The same while the person films. All pictures were read by then, so that finding their cameras adds little. Half of the longest scan has to fit: whoever has a full one waits longest for its end. */
export const ROOM_TO_REHEARSE = Math.ceil(MAX_FRAMES / 2);

/** From normal to lightest, for a phone that ran out of memory. */
export const LEVELS: (BuildSettings & { solvePixels: number })[] = [
  { solvePixels: 960, detail: 128, colourPixels: 480, sharpPixels: 720 },
  { solvePixels: 800, detail: 96, colourPixels: 360, sharpPixels: 600 },
  { solvePixels: 640, detail: 80, colourPixels: 256, sharpPixels: 480 },
];
