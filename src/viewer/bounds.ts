export interface Bounds {
  center: [number, number, number];
  radius: number;
}

/** Further out than this many times the bulk of the object, a splat is a stray. */
const STRAY = 2.5;
/** Share of splats ignored at each side, so one loose speck does not shift the middle. */
const TRIM = 0.01;

/**
 * Where the object is, from splat centres packed as x, y, z.
 * Splats made from real scans nearly always include a few strays far away, which would
 * make a plain bounding box shrink the object to a dot. The middle is halfway between
 * the object's edges, not the average splat: detailed sides hold far more splats, and
 * turning about a point near one of them makes the object swing instead of spin.
 */
export function objectBounds(centers: Float32Array): Bounds {
  const crowd: Bounds['center'] = [0, 1, 2].map((axis) => at(sortedAxis(centers, axis), 0.5)) as Bounds['center'];
  const bulk = at(sortedDistances(centers, crowd), 0.9);
  const near: number[] = [];
  for (let i = 0; i < centers.length; i += 3) {
    if (distance(centers, i, crowd) <= bulk * STRAY) near.push(centers[i], centers[i + 1], centers[i + 2]);
  }
  const kept = new Float32Array(near);
  const center = [0, 1, 2].map((axis) => {
    const values = sortedAxis(kept, axis);
    return (at(values, TRIM) + at(values, 1 - TRIM)) / 2;
  }) as Bounds['center'];
  return { center, radius: at(sortedDistances(kept, center), 0.98) };
}

const at = (sorted: Float32Array, share: number) => sorted[Math.floor((sorted.length - 1) * share)];

const distance = (points: Float32Array, i: number, from: Bounds['center']) =>
  Math.hypot(points[i] - from[0], points[i + 1] - from[1], points[i + 2] - from[2]);

const sortedAxis = (points: Float32Array, axis: number) => points.filter((_, i) => i % 3 === axis).sort();

const sortedDistances = (points: Float32Array, from: Bounds['center']) =>
  new Float32Array(points.length / 3).map((_, i) => distance(points, i * 3, from)).sort();
