// Splat.js ships no types. These cover only what this folder uses.
declare module 'splat.js' {
  export interface Reconstruction {
    cams: { imgIdx: number; R: ArrayLike<number>; t: ArrayLike<number> }[];
    points: { X: ArrayLike<number> }[];
    k1: number;
    k2: number;
    fFeat: number;
  }

  export function solveTierOpts(tier: 'quick' | 'standard' | 'precise'): Record<string, unknown>;
  export function runSfM(
    images: { name: string; fw: number; fh: number; gray: Uint16Array }[],
    log: (line: string) => void,
    sampleColor: (image: number, x: number, y: number) => number[],
    options: Record<string, unknown>,
  ): Promise<Reconstruction>;
}
