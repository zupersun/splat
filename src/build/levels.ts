import type { BuildSettings } from '../shape/fromScan';

/** From normal to lightest, for a phone that ran out of memory. */
export const LEVELS: (BuildSettings & { solvePixels: number })[] = [
  { solvePixels: 960, detail: 128, colourPixels: 480 },
  { solvePixels: 800, detail: 96, colourPixels: 360 },
  { solvePixels: 640, detail: 80, colourPixels: 256 },
];
