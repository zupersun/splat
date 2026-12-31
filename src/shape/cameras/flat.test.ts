import { describe, expect, it } from 'vitest';
import type { ObjectFeatures } from './features';
import { findFlat } from './flat';
import type { Outline } from '../shot';
import { add, cross, dice, normalize, scale, turn, type Mat3, type Vec3 } from '../vec';

const [WIDTH, HEIGHT] = [540, 960];
/** Metres. */
const [WIDE, TALL] = [0.28, 0.4];

/** Looks at the middle of a sheet that lies in x (right) and y (down), from `side` degrees to the right and `up` degrees above. */
function camera(side: number, up: number, lens: number, far = 1) {
  const [a, b] = [(side * Math.PI) / 180, (up * Math.PI) / 180];
  const from: Vec3 = [far * Math.sin(a) * Math.cos(b), -far * Math.sin(b), -far * Math.cos(a) * Math.cos(b)];
  const forward = normalize(scale(from, -1));
  const right = normalize(cross([0, 1, 0], forward));
  const R: Mat3 = [...right, ...cross(forward, right), ...forward];
  return (p: Vec3) => {
    const [x, y, z] = turn(R, add(p, scale(from, -1)));
    return [(x / z) * lens * HEIGHT + WIDTH / 2, (y / z) * lens * HEIGHT + HEIGHT / 2];
  };
}

/** `depth` lifts the spots off the sheet. */
function picture(see: (p: Vec3) => number[], depth: (x: number, y: number) => number, seed: number): { features: ObjectFeatures; outline: Outline } {
  const [spots, shake] = [dice(5), dice(seed)];
  const n = 300;
  const f: ObjectFeatures = { n, x: new Float32Array(n), y: new Float32Array(n), scale: new Float32Array(n).fill(2), angle: new Float32Array(n), look: new Uint8Array(n * 128), tint: new Float32Array(n * 3).fill(0.3) };
  for (let i = 0; i < n; i++) {
    const [u, v] = [(spots() - 0.5) * WIDE, (spots() - 0.5) * TALL];
    const [x, y] = see([u, v, depth(u, v)]);
    f.x[i] = x + shake() - 0.5;
    f.y[i] = y + shake() - 0.5;
    for (let k = 0; k < 128; k++) f.look[i * 128 + k] = spots() * 255;
  }
  const [width, height] = [WIDTH / 4, HEIGHT / 4];
  const mask = new Uint8Array(width * height);
  // Dense enough to leave no holes.
  for (let v = -0.5; v <= 0.5; v += 0.002) {
    for (let u = -0.5; u <= 0.5; u += 0.002) {
      const [x, y] = see([u * WIDE, v * TALL, depth(u * WIDE, v * TALL)]);
      if (x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT) mask[Math.floor(y / 4) * width + Math.floor(x / 4)] = 255;
    }
  }
  return { features: f, outline: { mask, width, height } };
}

function scan(lens: number, depth: (x: number, y: number) => number = () => 0, sweep = 45, rise = 15) {
  const all = Array.from({ length: 21 }, (_, i) => picture(camera((i / 10 - 1) * sweep, 10 + rise * Math.sin(i), lens), depth, i + 1));
  return findFlat(all.map((p) => p.features), all.map((p) => p.outline), WIDTH, HEIGHT);
}

describe('findFlat', () => {
  it.each([0.75, 0.8, 0.87])('finds the true proportions of a poster, whatever the lens: %s', (lens) => {
    const flat = scan(lens)!;
    expect(flat.views.length).toBeGreaterThanOrEqual(19);
    // The corners of the sheet, found back through the picture taken from the middle.
    const middle = flat.views.find(({ picture: i }) => i === 10)!;
    const see = camera(0, 10 + 15 * Math.sin(10), lens);
    const at = ([x, y]: number[]) => {
      const p = turn(invert(middle.H), [x, y, 1]);
      return [p[0] / p[2], p[1] / p[2]];
    };
    const [a, b, c] = [[-1, -1], [1, -1], [-1, 1]].map(([u, v]) => at(see([(u * WIDE) / 2, (v * TALL) / 2, 0])));
    const long = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const short = Math.hypot(b[0] - a[0], b[1] - a[1]);
    expect(long / short).toBeGreaterThan((TALL / WIDE) * 0.98);
    expect(long / short).toBeLessThan((TALL / WIDE) * 1.02);
    const square = ((c[0] - a[0]) * (b[0] - a[0]) + (c[1] - a[1]) * (b[1] - a[1])) / long / short;
    expect(Math.abs(square)).toBeLessThan(0.02);
  });

  it('hangs a poster the right way up, however the phone was held', () => {
    // Rolled clockwise by 90 degrees, a phone sees everything turned the other way.
    const all = Array.from({ length: 21 }, (_, i) => {
      const upright = camera((i / 10 - 1) * 45, 10, 0.8);
      return picture((p) => { const [x, y] = upright(p); return [WIDTH / 2 + (y - HEIGHT / 2), HEIGHT / 2 - (x - WIDTH / 2)]; }, () => 0, i + 1);
    });
    const tilt = (degrees: number) => Math.sin((degrees * Math.PI) / 180);
    const flat = findFlat(all.map((p) => p.features), all.map((p) => p.outline), WIDTH, HEIGHT, all.map(() => [-Math.cos((10 * Math.PI) / 180), 0, -tilt(10)] as Vec3))!;
    const { H } = flat.views.find(({ picture: i }) => i === 10)!;
    const at = ([x, y]: number[]) => { const p = turn(H, [x, y, 1]); return [p[0] / p[2], p[1] / p[2]]; };
    const [middle, below] = [at([0, 0]), at([0, 0.05])];
    // What is further down on the sheet is further right in the picture.
    expect(below[0] - middle[0]).toBeGreaterThan(5);
    expect(Math.abs(below[1] - middle[1])).toBeLessThan(1);
  });

  it('tells how many pictures show something else, such as the back', () => {
    const all = Array.from({ length: 27 }, (_, i) => picture(camera((i / 10 - 1) * 30, 10 + 15 * Math.sin(i), 0.8), () => 0, i + 1));
    all.slice(21).forEach(({ features }) => features.look.reverse());
    const flat = findFlat(all.map((p) => p.features), all.map((p) => p.outline), WIDTH, HEIGHT)!;
    expect(flat.others).toBeGreaterThanOrEqual(6);
    expect(flat.views.every((view) => view.picture < 21)).toBe(true);
  });

  it('does not take a bent thing for a flat one', () => {
    expect(scan(0.8, (x) => -0.1 * Math.cos((x / WIDE) * Math.PI))).toBeNull();
  });

  it('does not judge from one side only, where everything looks flat', () => {
    expect(scan(0.8, () => 0, 3, 3)).toBeNull();
  });

  it('does not trip over an object too small to outline', () => {
    const all = Array.from({ length: 21 }, (_, i) => picture(camera((i / 10 - 1) * 45, 10, 0.8), () => 0, i + 1));
    const speck = new Uint8Array((WIDTH / 4) * (HEIGHT / 4));
    speck[120 * (WIDTH / 4) + 60] = 255;
    expect(findFlat(all.map((p) => p.features), all.map((p) => ({ ...p.outline, mask: speck })), WIDTH, HEIGHT)).toBeNull();
  });
});

function invert([a, b, c, d, e, f, g, h, i]: Mat3): Mat3 {
  const [A, B, C] = [e * i - f * h, f * g - d * i, d * h - e * g];
  const s = 1 / (a * A + b * B + c * C);
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v * s);
}
