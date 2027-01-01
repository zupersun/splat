import { expect, it } from 'vitest';
import { distanceToOutline } from '../grid';
import { paint } from './paint';
import type { View } from '../shot';
import type { Points } from '../surface/surface';
import { lookAt } from '../testBox';
import { turn, undo, type Vec3 } from '../vec';

const HALF = 0.5;
const [SIZE, FOCAL] = [200, 480];

/** The front and the right side of a cube, both of one plain colour. In this picture they are lit as given, and the front is hidden from `until` on. */
function picture(from: Vec3, front: number, right: number, until = HALF, own: Vec3 = [200, 200, 200]): View {
  const camera = { ...lookAt(from), f: FOCAL, cx: SIZE / 2, cy: SIZE / 2 };
  const { R, t } = undo(camera);
  const rgb = new Uint8ClampedArray(SIZE * SIZE * 3);
  const outline = new Uint8Array(SIZE * SIZE);
  for (let q = 0; q < SIZE * SIZE; q++) {
    const way = turn(R, [((q % SIZE) + 0.5 - SIZE / 2) / FOCAL, (Math.floor(q / SIZE) + 0.5 - SIZE / 2) / FOCAL, 1]);
    const hit = (axis: number) => t.map((v, k) => v + (way[k] * (HALF - t[axis])) / way[axis]);
    const [onFront, onRight] = [hit(2), hit(0)];
    const isOn = (p: number[], a: number) => Math.abs(p[a]) <= HALF && Math.abs(p[1]) <= HALF;
    const light = t[2] > HALF && isOn(onFront, 0) ? (onFront[0] < until ? front : 0) : t[0] > HALF && isOn(onRight, 2) ? right : 0;
    rgb.set(own.map((v) => light * v), q * 3);
    outline[q] = light ? 255 : 0;
  }
  return { size: SIZE, camera, rgb, outline };
}

it('does not give a side the light of the one beside it', () => {
  const step = 0.02;
  const [at, facing]: number[][] = [[], []];
  for (let a = -HALF + step; a < HALF; a += step) {
    for (let y = -HALF + step; y < HALF; y += step) {
      at.push(a, y, HALF, HALF, y, a);
      facing.push(0, 0, 1, 1, 0, 0);
    }
  }
  const points = { count: at.length / 3, at: Float32Array.from(at), facing: Float32Array.from(facing) };
  // Once the object was turned, its front is in brighter light and its right side in darker. Only those pictures show the front near the edge.
  const views = [-0.3, 0, 0.3].flatMap((y) => [picture([-0.3, y, 3], 0.6, 0.6, 0.35), picture([3, y, 0], 0.6, 0.6), picture([2.1, y, 2.1], 0.9, 0.35)]);
  const { colour } = paint(points, views, step);
  const average = (from: number, to: number) => {
    let [sum, count] = [0, 0];
    for (let i = 0; i < points.count; i++) {
      if (!facing[i * 3 + 2] || Math.abs(at[i * 3 + 1]) > 0.3 || at[i * 3] < from || at[i * 3] > to) continue;
      sum += colour[i * 3];
      count++;
    }
    return sum / count;
  };
  // By place in the picture alone, it was 30% off.
  expect(Math.abs(average(0.4, 0.46) / average(-0.2, 0.2) - 1)).toBeLessThan(0.12);
});

it('keeps fine print sharp when the pictures are a little out of line', () => {
  const step = 0.008;
  const [at, facing]: number[][] = [[], []];
  for (let x = -HALF + step; x < HALF; x += step) {
    for (let y = -HALF + step; y < HALF; y += step) {
      at.push(x, y, HALF);
      facing.push(0, 0, 1);
    }
  }
  const points = { count: at.length / 3, at: Float32Array.from(at), facing: Float32Array.from(facing) };
  /** Light and dark squares, about 11 pixels wide, on grey. */
  const print = (x: number, y: number) => (Math.max(Math.abs(x), Math.abs(y)) > 0.35 ? 0.5 : Math.sin(x * 43) * Math.sin(y * 43) > 0 ? 0.8 : 0.2);
  const spots: Vec3[] = [[-0.5, 0, 3], [0, 0.4, 3], [0.5, 0, 3], [0, -0.4, 3], [0.3, 0.3, 3], [-0.3, -0.3, 3]];
  const views = spots.map((from, s): View => {
    const view = picture(from, 0.5, 0.5);
    const { R, t } = undo(view.camera);
    for (let q = 0; q < SIZE * SIZE; q++) {
      const way = turn(R, [((q % SIZE) + 0.5 - SIZE / 2) / FOCAL, (Math.floor(q / SIZE) + 0.5 - SIZE / 2) / FOCAL, 1]);
      const far = (HALF - t[2]) / way[2];
      if (view.outline[q]) view.rgb.fill(print(t[0] + way[0] * far, t[1] + way[1] * far) * 255, q * 3, q * 3 + 3);
    }
    // Where the camera is thought to be is up to six pixels off, for each another way.
    return { ...view, camera: { ...view.camera, cx: SIZE / 2 + 6 * Math.cos(s * 2.4), cy: SIZE / 2 + 6 * Math.sin(s * 2.4) } };
  });
  const { colour } = paint(points, views, step, true);
  const [light, dark]: number[][] = [[], []];
  for (let i = 0; i < points.count; i++) {
    const [x, y] = [at[i * 3], at[i * 3 + 1]];
    // The middles of the squares.
    if (Math.max(Math.abs(x), Math.abs(y)) > 0.3 || Math.min(Math.abs(Math.sin(x * 43)), Math.abs(Math.sin(y * 43))) < 0.8) continue;
    (print(x, y) > 0.5 ? light : dark).push(colour[i * 3]);
  }
  const average = (all: number[]) => all.reduce((sum, v) => sum + v, 0) / all.length;
  expect(average(light) - average(dark)).toBeGreaterThan(0.5);
});

it('paints print from the sharp pictures, though blurred ones were taken from nearer', () => {
  const step = 0.02;
  const dark = (x: number) => Math.sin(x * 60) > 0;
  /** Stripes about 8 pixels wide, smeared sideways as when the phone moved. */
  const striped = (from: Vec3, smear: number): View => {
    const view = picture(from, 0.5, 0.5);
    const { R, t } = undo(view.camera);
    for (let q = 0; q < SIZE * SIZE; q++) {
      if (!view.outline[q]) continue;
      let sum = 0;
      for (let n = -4; n <= 4; n++) {
        const way = turn(R, [((q % SIZE) + 0.5 - SIZE / 2 + (n / 4) * smear) / FOCAL, (Math.floor(q / SIZE) + 0.5 - SIZE / 2) / FOCAL, 1]);
        sum += dark(t[0] + (way[0] * (HALF - t[2])) / way[2]) ? 0.2 : 0.8;
      }
      view.rgb.fill((sum / 9) * 255, q * 3, q * 3 + 3);
    }
    return view;
  };
  const sharp = [-0.6, -0.2, 0.2, 0.6].map((x) => striped([x, 0, 3.2], 0));
  const blurred = [-0.5, -0.1, 0.1, 0.5].map((x) => striped([x, 0.1, 2.8], 7));
  const points = front(step);
  const { colour } = paint(points, [...blurred, ...sharp], step, true);
  const middles = Array.from({ length: points.count }, (_, i) => i).filter((i) => Math.abs(Math.sin(points.at[i * 3] * 60)) > 0.8 && Math.abs(points.at[i * 3]) < 0.4 && Math.abs(points.at[i * 3 + 1]) < 0.4);
  const average = (all: number[]) => all.reduce((sum, i) => sum + colour[i * 3], 0) / all.length;
  const contrast = average(middles.filter((i) => !dark(points.at[i * 3]))) - average(middles.filter((i) => dark(points.at[i * 3])));
  expect(contrast).toBeGreaterThan(0.5);
});

/** The front of the cube as points `step` apart. */
function front(step: number) {
  const at: number[] = [];
  for (let x = -HALF + step; x < HALF; x += step) for (let y = -HALF + step; y < HALF; y += step) at.push(x, y, HALF);
  return { count: at.length / 3, at: Float32Array.from(at), facing: Float32Array.from(at, (_, i) => (i % 3 === 2 ? 1 : 0)) };
}
const AROUND: Vec3[] = [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9].flatMap((x): Vec3[] => [[x, -0.4, 3], [x, 0.4, 3]]);

it('paints other points of the same surface alike, one picture at a time', () => {
  const views = AROUND.map((from) => picture(from, 0.7, 0.7));
  const painted = paint(front(0.03), views, 0.03, true);
  const asked: number[] = [];
  const small = front(0.013);
  const { colour, filmed } = painted.more(small, (s) => (asked.push(s), views[s]));
  expect(asked).toEqual(views.map((_, s) => s));
  let off = 0;
  for (let i = 0; i < small.count; i++) if (filmed[i]) off = Math.max(off, Math.abs(colour[i * 3] - painted.colour[Math.floor(painted.filmed.length / 2) * 3]));
  expect(filmed.reduce((sum, v) => sum + v, 0) / small.count).toBeGreaterThan(0.8);
  expect(off).toBeLessThan(0.03);
});

it('sharpens the small points, because splats blur them again', () => {
  const step = 0.01;
  const views = AROUND.map((from) => {
    const view = picture(from, 0.7, 0.7);
    const { R, t } = undo(view.camera);
    // Dark on the left and bright on the right, within about three pixels.
    for (let q = 0; q < SIZE * SIZE; q++) {
      if (!view.outline[q]) continue;
      const way = turn(R, [((q % SIZE) + 0.5 - SIZE / 2) / FOCAL, (Math.floor(q / SIZE) + 0.5 - SIZE / 2) / FOCAL, 1]);
      const x = t[0] + (way[0] * (HALF - t[2])) / way[2];
      view.rgb.fill(255 * (0.5 + 0.3 * Math.tanh(x / 0.008)), q * 3, q * 3 + 3);
    }
    return view;
  });
  const points = front(step);
  const painted = paint(points, views, step, true);
  const { colour } = painted.more(points, (s) => views[s]);
  const rise = (of: Float32Array) => {
    let [left, right, count] = [0, 0, 0];
    for (let i = 0; i < points.count; i++) if (Math.abs(points.at[i * 3 + 1]) < 0.3) {
      if (Math.abs(points.at[i * 3] + step) < step / 2) (left += of[i * 3], count++);
      if (Math.abs(points.at[i * 3] - step) < step / 2) right += of[i * 3];
    }
    return (right - left) / count;
  };
  expect(rise(colour)).toBeGreaterThan(1.05 * rise(painted.colour));
});

it('tells a shiny surface from a dull one', () => {
  const lampIn = (strength: number) => paint(front(0.02), AROUND.map((from, s) => {
    const view = picture(from, 0.4, 0.4);
    // The lamp shows at another place in every picture.
    const [x, y] = [70 + ((s * 37) % 60), 70 + ((s * 23) % 60)];
    for (let q = 0; q < SIZE * SIZE; q++) if (view.outline[q]) view.rgb.fill(80 + strength * 150 * Math.exp(-(((q % SIZE) - x) ** 2 + (Math.floor(q / SIZE) - y) ** 2) / 200), q * 3, q * 3 + 3);
    return view;
  }), 0.02, true).gloss();
  expect(lampIn(0)).toBeLessThan(0.05);
  expect(lampIn(1)).toBeGreaterThan(0.5);
  expect(lampIn(0.1)).toBeLessThan(lampIn(1));
});

/** Points on the front and the right side in turns. Within `round` of the edge between them the surface seems to turn towards the other side. */
function twoSides(step: number, round = 0): Points {
  const [at, facing]: number[][] = [[], []];
  for (let a = -HALF + step; a < HALF; a += step) {
    const bent = round && (Math.PI / 4) * Math.max(0, 1 - (HALF - a) / round);
    for (let y = -HALF + step; y < HALF; y += step) {
      at.push(a, y, HALF, HALF, y, a);
      facing.push(Math.sin(bent), 0, Math.cos(bent), Math.cos(bent), 0, Math.sin(bent));
    }
  }
  return { count: at.length / 3, at: Float32Array.from(at), facing: Float32Array.from(facing) };
}

/** A cube of one colour with its front and its right side each as bright as given: first in three pictures with the front on top, then in two after a turn. */
function turnedOver(own: Vec3, first: [number, number], then: [number, number], up: Vec3, round = 0, fine = false, rounds?: number[]) {
  const step = 0.02;
  const points = twoSides(step, round);
  const front = [-0.3, 0, 0.3].map((y) => picture([1.6, y, 2.6], ...first, HALF, own));
  const right = [-0.2, 0.2].map((y) => picture([2.6, y, 1.6], ...then, HALF, own));
  const ups = [...front.map(({ camera }) => turn(camera.R, [0, 0, 1])), ...right.map(({ camera }) => turn(camera.R, up))];
  const { colour } = paint(points, [...front, ...right], step, fine, { ups, rounds, isMirror: rounds !== undefined });
  /** The mean colour of a side, between two distances from its middle towards the edge. */
  const average = (side: number, from = -0.3, to = 0.3) => {
    const sum = [0, 0, 0];
    let count = 0;
    for (let i = side; i < points.count; i += 2) {
      const along = points.at[i * 3 + side * 2];
      if (Math.abs(points.at[i * 3 + 1]) > 0.3 || along < from || along > to) continue;
      for (let k = 0; k < 3; k++) sum[k] += colour[i * 3 + k];
      count++;
    }
    return sum.map((v) => v / count);
  };
  return { front: average(0), right: average(1), average };
}

it('takes out the light from above, once the object was turned over', () => {
  const { front, right } = turnedOver([200, 200, 200], [0.9, 0.55], [0.55, 0.9], [1, 0, 0]);
  // Both alike, and brighter than halfway between what the pictures show. A little of the shadow stays.
  expect(front[0] / right[0]).toBeCloseTo(1, 1);
  expect(front[0]).toBeGreaterThan((0.75 * 200) / 255);
});

it('shows a mirror as in the first round, also where another one saw it better or is longer', () => {
  // Standing on the table, its front mirrors the dark ceiling and its right side the bright table. Turned over, it is the other way round.
  const shown = (rounds: number[]) => turnedOver([200, 200, 200], [0.2, 0.9], [0.9, 0.2], [1, 0, 0], 0, false, rounds);
  for (const [rounds, front, right] of [[[0, 0, 0, 1, 1], 0.2, 0.9], [[1, 1, 1, 0, 0], 0.9, 0.2]] as const) {
    const mirror = shown([...rounds]);
    expect(mirror.front[0]).toBeCloseTo((front * 200) / 255, 1);
    expect(mirror.right[0]).toBeCloseTo((right * 200) / 255, 1);
  }
});

it('shows a side of a mirror that the first round did not see as in the other one', () => {
  const { front, right } = turnedOver([200, 200, 200], [0.2, 0], [0.9, 0.5], [1, 0, 0], 0, false, [0, 0, 0, 1, 1]);
  expect(front[0]).toBeCloseTo((0.2 * 200) / 255, 1);
  expect(right[0]).toBeCloseTo((0.5 * 200) / 255, 1);
});

it('leaves no band along an edge that was measured too round', () => {
  const { average } = turnedOver([200, 200, 200], [0.9, 0.5], [0.5, 0.9], [1, 0, 0], 0.24, true);
  for (const side of [0, 1]) expect(Math.abs(average(side, 0.4, 0.46)[0] / average(side)[0] - 1)).toBeLessThan(0.05);
});

it('keeps the hue of what that makes too bright', () => {
  // The right side stands beside a window both times. Nothing can be brighter than white, so its orange turned yellow.
  const { right: [red, green] } = turnedOver([140, 70, 14], [1, 1.6], [0.6, 1.6], [0, 1, 0]);
  expect(red).toBeGreaterThan(0.9);
  expect(green / red).toBeCloseTo(0.5, 1);
});

it('keeps fine lines in what that makes very bright', () => {
  // Both would be brighter than white. The line between two tiles vanished.
  const tile = turnedOver([140, 70, 14], [1, 1.6], [0.6, 1.6], [0, 1, 0]).right[0];
  const line = turnedOver([140, 70, 14], [1, 1.4], [0.6, 1.4], [0, 1, 0]).right[0];
  expect(tile - line).toBeGreaterThan(0.02);
});

it('takes the colours of loose pictures only where the others show little', () => {
  const step = 0.02;
  const [at, facing]: number[][] = [[], []];
  for (let a = -HALF + step; a < HALF; a += step) {
    for (let y = -HALF + step; y < HALF; y += step) {
      at.push(a, y, HALF, HALF, y, a);
      facing.push(0, 0, 1, 1, 0, 0);
    }
  }
  const points = { count: at.length / 3, at: Float32Array.from(at), facing: Float32Array.from(facing) };
  /** A dark line down the front, which the loose pictures show elsewhere because their cameras are a little off. */
  const lined = (from: Vec3, where: number) => {
    const view = picture(from, 0.6, 0.6);
    const { R, t } = undo(view.camera);
    for (let q = 0; q < SIZE * SIZE; q++) {
      const way = turn(R, [((q % SIZE) + 0.5 - SIZE / 2) / FOCAL, (Math.floor(q / SIZE) + 0.5 - SIZE / 2) / FOCAL, 1]);
      const x = t[0] + (way[0] * (HALF - t[2])) / way[2];
      if (view.outline[q] && way[2] < 0 && Math.abs(x - where) < 0.06) view.rgb.fill(20, q * 3, q * 3 + 3);
    }
    return view;
  };
  const firm = [-0.4, 0, 0.4].map((x) => lined([x, 0, 3], 0));
  const loose = [-0.3, -0.1, 0.1, 0.3].map((y) => lined([1.9, y, 2.3], 0.25));
  const { colour, filmed } = paint(points, [...firm, ...loose], step, true, { loose: new Set([3, 4, 5, 6]) });
  const darkness = (where: number) => {
    const on = Array.from({ length: points.count }, (_, i) => i).filter((i) => facing[i * 3 + 2] && Math.abs(at[i * 3] - where) < 0.03 && Math.abs(at[i * 3 + 1]) < 0.3);
    return on.reduce((sum, i) => sum + colour[i * 3], 0) / on.length;
  };
  expect(darkness(0)).toBeLessThan(0.2);
  expect(darkness(0.25)).toBeGreaterThan(0.38);
  // The right side is theirs alone.
  const right = Array.from({ length: points.count }, (_, i) => i).filter((i) => facing[i * 3] && Math.abs(at[i * 3 + 1]) < 0.3 && Math.abs(at[i * 3 + 2]) < 0.3);
  expect(right.every((i) => filmed[i] && colour[i * 3] > 0.3)).toBe(true);
});

/** The same picture with more pixels, and with some of the dark behind the object in the colours near its outline. */
function softEdged(view: View, times = 3): View {
  const size = view.size * times;
  const { f, cx, cy } = view.camera;
  const large: View = { size, camera: { ...view.camera, f: f * times, cx: cx * times, cy: cy * times }, rgb: new Uint8ClampedArray(size * size * 3), outline: new Uint8Array(size * size) };
  const from = (q: number) => Math.floor(Math.floor(q / size) / times) * view.size + Math.floor((q % size) / times);
  for (let q = 0; q < size * size; q++) large.outline[q] = view.outline[from(q)];
  const away = distanceToOutline(large);
  for (let q = 0; q < size * size; q++) for (let k = 0; k < 3; k++) large.rgb[q * 3 + k] = view.rgb[from(q) * 3 + k] * Math.max(0, Math.min(1, -away[q] / 10));
  return large;
}

it('takes the colour of a place from pictures that show it well inside the object', () => {
  const step = 0.005;
  const points = front(step);
  // Those from a little nearer count for more, but there something hides the right part of the front.
  const near = [-0.2, 0.2].map((y) => softEdged(picture([0, y, 3], 0.7, 0.7, 0.2)));
  const far = [-0.2, 0.2].map((y) => softEdged(picture([0.1, y, 3.2], 0.7, 0.7)));
  const { colour, sure } = paint(points, [...near, ...far], step, true);
  const among = (from: number, to: number) => Array.from({ length: points.count }, (_, i) => i).filter((i) => points.at[i * 3] > from && points.at[i * 3] < to && Math.abs(points.at[i * 3 + 1]) < 0.3);
  const average = (list: ArrayLike<number>, some: number[], each = 1) => some.reduce((sum, i) => sum + list[i * each], 0) / some.length;
  expect(average(colour, among(0.186, 0.196), 3) / average(colour, among(-0.2, 0.1), 3)).toBeGreaterThan(0.95);
  expect(average(sure!, among(-0.2, 0.2))).toBeCloseTo(1);
  // Only what every picture shows at its edge stays unsure.
  expect(average(sure!, among(0.488, 0.494))).toBeLessThan(0.6);
});
