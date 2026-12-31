declare module 'splat.js/geometry' {
  type V = [number, number, number];
  export function triangulateN(cameras: { R: number[]; t: V }[], rays: ArrayLike<number>[]): V | null;
  /** The motion between two cameras that most matches agree on (the essential matrix), and which those are. */
  export function ransacE(first: [number, number][], second: [number, number][], off: number, random: () => number, tries: number): { inliers: number[] } | null;
  /** The motion that explains the matches with these numbers. U and V are what it consists of. */
  export function estimateE(first: [number, number][], second: [number, number][], numbers: number[]): { E: ArrayLike<number>; U: ArrayLike<number>; V: ArrayLike<number> } | null;
  /** How far off a match is, squared. */
  export function sampsonError2(E: ArrayLike<number>, first: [number, number], second: [number, number]): number;
  /** The one of these motions with the most places in front of both cameras, with the share that is, and the angle at which half of them are seen from the two cameras. */
  export function selectPose(motions: { R: number[]; t: V }[], first: [number, number][], second: [number, number][], numbers: number[]): { R: number[]; t: V; goodFrac: number; medianAngle: number } | null;
  /** Directions that a symmetric table of n by n numbers only makes longer, as columns, and by how much, the most first. */
  export function jacobiEigen(table: number[], n: number): { vals: Float64Array; vecs: Float64Array };
  export function makeRng(seed: number): () => number;
  /** From three points and the directions in which one camera sees them. C is where the camera is. */
  export function p3pBearings(points: V[], directions: V[]): { R: number[]; C: V }[];
}
