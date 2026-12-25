declare module 'splat.js/geometry' {
  type V = [number, number, number];
  export function triangulateN(cameras: { R: number[]; t: V }[], rays: ArrayLike<number>[]): V | null;
  /** The motion between two cameras that most matches agree on (the essential matrix), and which those are. */
  export function ransacE(first: [number, number][], second: [number, number][], off: number, random: () => number, tries: number): { inliers: number[] } | null;
  /** The motion that explains the matches with these numbers. U and V are what it consists of. */
  export function estimateE(first: [number, number][], second: [number, number][], numbers: number[]): { E: ArrayLike<number>; U: ArrayLike<number>; V: ArrayLike<number> } | null;
  /** How far off a match is, squared. */
  export function sampsonError2(E: ArrayLike<number>, first: [number, number], second: [number, number]): number;
  export function makeRng(seed: number): () => number;
  /** From three points and the directions in which one camera sees them. C is where the camera is. */
  export function p3pBearings(points: V[], directions: V[]): { R: number[]; C: V }[];
}
