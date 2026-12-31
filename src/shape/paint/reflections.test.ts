import { describe, expect, it } from 'vitest';
import { exposures, isSeen, markSeen, onePosition, pictureOf, spreadOut, toPicture, WORDS } from './reflections';
import type { View } from '../shot';
import { add, move, scale, turn, type Mat3, type Vec3 } from '../vec';

const around = (degrees: number): Vec3 => [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180), 0];

describe('spreadOut', () => {
  it('takes all when there are few', () => {
    expect(spreadOut([around(0), around(1), around(2)], 5)).toEqual([0, 1, 2]);
  });

  it('leaves out those beside others first, in filming order', () => {
    const ways = [0, 1, 2, 90, 91, 180, 181, 270].map(around);
    const kept = spreadOut(ways, 4);
    expect(kept).toHaveLength(4);
    expect(kept.map((i) => Math.round(i))).toEqual([...kept].sort((a, b) => a - b));
    for (const quarter of [[0, 1, 2], [3, 4], [5, 6], [7]]) expect(kept.filter((i) => quarter.includes(i))).toHaveLength(1);
  });
});

describe('onePosition', () => {
  it('takes the way of lying with the most pictures, and none with a hand', () => {
    const groups = [[1, 2, 3], [4, 5, 6, 7], [8]];
    expect(onePosition(groups, () => false)).toEqual([4, 5, 6, 7]);
    expect(onePosition(groups, (picture) => picture === 5 || picture === 6)).toEqual([1, 2, 3]);
  });
});

describe('the marks for what is seen', () => {
  it('holds one for every picture and splat', () => {
    const seen = new Uint32Array(3 * WORDS);
    markSeen(seen, 0, Int32Array.from([0, 2]));
    markSeen(seen, 31, Int32Array.from([1]));
    markSeen(seen, 39, Int32Array.from([1, 2]));
    const all = [0, 1, 2].map((splat) => [0, 1, 31, 32, 39].filter((picture) => isSeen(seen, splat, picture)));
    expect(all).toEqual([[0], [31, 39], [0, 39]]);
  });
});

describe('toPicture', () => {
  it('finds a point of the file where the camera saw it in the room', () => {
    const R: Mat3 = [0, 0, 1, 1, 0, 0, 0, 1, 0];
    const camera = { R, t: [0.1, -0.2, 4] as Vec3, f: 300, cx: 120, cy: 130 };
    const toFile = { turn: [0, 1, 0, 0, 0, 1, 1, 0, 0], scale: 2.5, slide: [0.3, -0.1, 0.2] as Vec3 };
    const point: Vec3 = [0.2, 0.3, -0.1];
    const [x, y, z] = move(camera, point);
    const [a, b, c] = add(scale(turn(toFile.turn, point), toFile.scale), toFile.slide);
    const m = toPicture(camera, 256, toFile);
    const [u, v, w] = [0, 4, 8].map((row) => m[row] * a + m[row + 1] * b + m[row + 2] * c + m[row + 3]);
    expect(u / w).toBeCloseTo(((camera.f * x) / z + camera.cx) / 256, 6);
    expect(v / w).toBeCloseTo(((camera.f * y) / z + camera.cy) / 256, 6);
    expect(w).toBeGreaterThan(0);
  });
});

/** A grey object on a table that is as bright as told. */
function viewWith(table: Vec3, object: Vec3 = [100, 100, 100]): View {
  const size = 64;
  const rgb = new Uint8ClampedArray(size * size * 3);
  const outline = new Uint8Array(size * size);
  for (let q = 0; q < size * size; q++) {
    const on = Math.hypot((q % size) - 32, Math.floor(q / size) - 32) < 20;
    outline[q] = on ? 255 : 0;
    rgb.set(on ? object : table, q * 3);
  }
  return { size, rgb, outline, camera: { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 5], f: 60, cx: 32, cy: 32 } } as View;
}
const whole = (size = 64) => ({ left: 0, top: 0, right: size, bottom: size });

describe('exposures', () => {
  it('makes the table as bright in all pictures, and keeps how bright they are together', () => {
    const [dark, usual, light] = exposures([viewWith([50, 50, 50]), viewWith([100, 100, 100]), viewWith([200, 200, 200])].map((view) => ({ view, edge: whole() })));
    expect(usual[1]).toBeCloseTo(1, 2);
    expect(50 * dark[1]).toBeCloseTo(100, -1);
    expect(200 * light[1]).toBeCloseTo(100, -1);
  });

  it('does not mind what the object shows', () => {
    const [a, b] = exposures([viewWith([90, 80, 70], [250, 250, 250]), viewWith([90, 80, 70], [5, 5, 5])].map((view) => ({ view, edge: whole() })));
    expect(a).toEqual(b);
  });

  it('does not turn the object blue when the phone sees the wood warmer than before', () => {
    // As filmed: the wood lost half of its blue, and a chrome case on it a third.
    const [warm, usual] = exposures([viewWith([165, 120, 42]), viewWith([165, 120, 90]), viewWith([165, 120, 90])].map((view) => ({ view, edge: whole() })));
    expect(warm[2] / usual[2]).toBeGreaterThan(1.3);
    expect(warm[2] / usual[2]).toBeLessThan(1.6);
    expect(warm[0] / usual[0]).toBeCloseTo(1, 1);
  });

  it('leaves a picture as the others are when it shows no table', () => {
    const none = viewWith([100, 100, 100]);
    none.outline.fill(255);
    const [first, second] = exposures([{ view: viewWith([80, 80, 80]), edge: whole() }, { view: none, edge: whole() }]);
    expect(second[1]).toBeCloseTo(first[1], 5);
  });

  it('takes the colour of the table out of all of them alike, not the brightness', () => {
    const [one, other] = exposures([viewWith([165, 125, 90], [250, 215, 120]), viewWith([165, 125, 90], [250, 215, 120])].map((view) => ({ view, edge: whole() })));
    expect(one).toEqual(other);
    expect(one[0]).toBeLessThan(one[1]);
    expect(one[2]).toBeGreaterThan(one[1]);
    expect(0.3 * Math.log(one[0]) + 0.6 * Math.log(one[1]) + 0.1 * Math.log(one[2])).toBeCloseTo(0, 2);
  });
});

describe('the light of the table', () => {
  const factorFor = (object: Vec3) => exposures([{ view: viewWith([165, 125, 90], object), edge: whole() }])[0];
  const after = (object: Vec3) => object.map((v, k) => v * factorFor(object)[k]);

  it('is taken out no further than until the brightest spots have no colour', () => {
    expect(factorFor([200, 200, 200])).toEqual([1, 1, 1]);
    const [red, green, blue] = after([223, 212, 182]);
    expect(red).toBeGreaterThanOrEqual(green - 1);
    expect(blue).toBeGreaterThan(182);
    expect(blue).toBeLessThanOrEqual(green + 1);
  });

  it('leaves gold golden', () => {
    const [red, green, blue] = after([240, 190, 90]);
    expect(red / green).toBeGreaterThan(1.1);
    expect(blue / green).toBeLessThan(0.65);
  });
});

describe('pictureOf', () => {
  const view = viewWith([10, 20, 30], [100, 200, 250]);
  const at = (pixels: Uint8Array, x: number, y: number) => [...pixels.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)];

  it('counts in the middle of the object and not at its edge', () => {
    const pixels = pictureOf(view, whole(), [1, 1, 1]);
    expect(at(pixels, 32, 32)).toEqual([100, 200, 250, 255]);
    expect(at(pixels, 2, 2)[3]).toBe(0);
    expect(at(pixels, 32, 13)[3]).toBeLessThan(60);
  });

  it('does not count where the picture itself ends', () => {
    expect(at(pictureOf(view, { ...whole(), right: 33 }, [1, 1, 1]), 32, 32)[3]).toBeLessThan(60);
  });

  it('gets no brighter than white', () => {
    expect(at(pictureOf(view, whole(), [1.2, 1.2, 1.2]), 32, 32)).toEqual([120, 240, 255, 255]);
  });
});

