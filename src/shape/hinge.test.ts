import { describe, expect, it } from 'vitest';
import type { SolvedScan } from './cameras';
import type { PictureFeatures } from './features';
import { withoutHinges } from './hinge';
import type { Pair } from './mend';
import { findPositions, stillGroups, type Sight } from './positions';
import type { Outline } from './shot';
import { chain, degreesApart, dice, move, multiply, scale, subtract, turn, turnAround, undo, type Motion, type Vec3 } from './vec';

const [WIDTH, HEIGHT, FOCAL] = [540, 960, 800];
const random = dice(3);
const around = (size: number): Vec3 => [(random() - 0.5) * size, (random() - 0.5) * size, (random() - 0.5) * size];
const ROOM = Array.from({ length: 80 }, () => around(3));
/** Has a clear outline from every side. Nothing on it can be recognised, as on chrome. */
const OBJECT = Array.from({ length: 12 }, () => around(0.6));

/** On an arc around the middle, looking down at it. */
const cameraAt = (i: number): Motion => ({ R: multiply(turnAround([1, 0, 0], 0.7), turnAround([0, 1, 0], i * 0.12)), t: [0, 0, 3] });
const seen = (from: Motion, spots: Vec3[]) => {
  const at = spots.map((spot) => move(from, spot));
  const n = spots.length;
  return { n, x: Float32Array.from(at, ([x, , z]) => (FOCAL * x) / z + WIDTH / 2), y: Float32Array.from(at, ([, y, z]) => (FOCAL * y) / z + HEIGHT / 2), scale: new Float32Array(n), angle: new Float32Array(n), look: new Uint8Array(n * 128), tint: new Float32Array(n * 3) };
};

function outlineOf(from: Motion, object: Vec3[]): Outline {
  const grow = 2;
  const [width, height] = [WIDTH / grow, HEIGHT / grow];
  const mask = new Uint8Array(width * height);
  for (const spot of object) {
    const [x, y, z] = move(from, spot);
    const [u, v, r] = [(FOCAL * x) / z / grow + width / 2, (FOCAL * y) / z / grow + height / 2, (FOCAL * 0.04) / z / grow];
    for (let b = Math.floor(v - r - 1); b <= v + r + 1; b++) for (let a = Math.floor(u - r - 1); a <= u + r + 1; a++) mask[b * width + a] = Math.max(mask[b * width + a], 255 * Math.max(0, Math.min(1, r + 0.5 - Math.hypot(a + 0.5 - u, b + 0.5 - v))));
  }
  return { mask, width, height };
}

const numbers = Array.from({ length: 16 }, (_, i) => i);
const GAP = 8;
/** Taken at the end from where the film began, and with the outline of something else, so that they are in neither position. */
const LAST = [16, 17];
const ELSE = OBJECT.map(([x, y, z]): Vec3 => [x + 0.2, y + 0.4, z]);
const whereWas = (i: number) => cameraAt(i < numbers.length ? i : i - 15.5);
const FEATURES = [...numbers, ...LAST].map((i) => ({ width: WIDTH, height: HEIGHT, room: seen(whereWas(i), ROOM) }) as unknown as PictureFeatures);

/** `believed` is where the solver put the cameras after the gap, and `after` how the object lay there. */
function scan(believed: (from: Motion) => Motion, after = OBJECT, pictures = numbers) {
  const cameras = pictures.map((i) => ({ picture: i, ...(i < GAP ? cameraAt(i) : believed(whereWas(i))) }));
  const solved: SolvedScan = { cameras, focal: FOCAL, width: WIDTH, height: HEIGHT, lens: { k1: 0, k2: 0 }, points: [] };
  const sights = cameras.map((camera, i): Sight => ({ ...camera, object: seen(whereWas(i), []), room: seen(whereWas(i), []), outline: outlineOf(whereWas(i), i < GAP ? OBJECT : i < numbers.length ? after : ELSE), hand: false }));
  return { solved, sights, groups: stillGroups(sights, solved) };
}

/** Next to each other all spots are shared, and across the gap only so many. */
const shared = (across: number): Pair[] => numbers.slice(1).map((b) => {
  const count = b === GAP ? across : ROOM.length;
  return { a: b - 1, b, agreeing: Array.from({ length: count }, (_, k) => [k, k]).flat(), of: count };
});

/** Where such a camera is when all that it knows is turned, made larger and slid. */
const swungBy = (degrees: number, grow: number, slide: Vec3) => ({ R, t }: Motion): Motion => {
  const back = multiply(R, turnAround([0, 1, 0], (-degrees * Math.PI) / 180));
  return { R: back, t: subtract(scale(t, grow), turn(back, slide)) };
};
/** The last pictures share all with those after the gap, and this much with the first one. */
const sharedByLast = (across: number): Pair[] => LAST.flatMap((b) => [[0, across], [GAP + 7, ROOM.length]].map(([a, count]) => ({ a, b, agreeing: Array.from({ length: count }, (_, k) => [k, k]).flat(), of: count })));
const settle = (start: ReturnType<typeof scan>, across: number, more: Pair[] = []) => withoutHinges(start, [...shared(across), ...more], FEATURES, stillGroups);
const asIs = (camera: Motion) => camera;

describe('withoutHinges', () => {
  it('finds an object lying still that the cameras after a gap saw from elsewhere', () => {
    const start = scan(swungBy(12, 1.05, [0.25, 0, 0.1]));
    expect(findPositions(start.sights, start.solved)).toHaveLength(2);
    const { sights, solved } = settle(start, 40);
    expect(findPositions(sights, solved)).toEqual([numbers]);
    for (const { picture, R } of solved.cameras) expect(degreesApart(chain(undo(solved.cameras[0]), { R, t: [0, 0, 0] }).R, chain(undo(cameraAt(0)), cameraAt(picture)).R)).toBeLessThan(0.5);
  });

  it('leaves an object turned that was, where the room says little', () => {
    const R = turnAround([1, 0, 0], 1.5);
    const start = scan(asIs, OBJECT.map((spot) => turn(R, spot)));
    expect(start.groups).toHaveLength(2);
    expect(settle(start, 40)).toBe(start);
  });

  it('believes no outlines alone', () => {
    const start = scan(swungBy(12, 1.05, [0.25, 0, 0.1]));
    expect(settle(start, 10)).toBe(start);
  });

  it('asks pictures in neither position as well, on the side that they are held to', () => {
    const all = [...numbers, ...LAST];
    const start = scan(swungBy(12, 1.05, [0.25, 0, 0.1]), OBJECT, all);
    expect(findPositions(start.sights, start.solved)).toEqual([numbers.slice(0, GAP), numbers.slice(GAP)]);
    const { sights, solved } = settle(start, 10, sharedByLast(20));
    expect(findPositions(sights, solved)).toEqual([numbers]);
    const { R } = solved.cameras[16];
    expect(degreesApart(chain(undo(solved.cameras[0]), { R, t: [0, 0, 0] }).R, chain(undo(cameraAt(0)), whereWas(16)).R)).toBeLessThan(0.5);
  });

  it('finds it where the solver made one side eight times too small, by what the room shows', () => {
    const start = { ...scan(swungBy(60, 1 / 8, [2, 1.5, 1]), OBJECT, [...numbers, ...LAST]), groups: [numbers.slice(0, GAP), numbers.slice(GAP)] };
    const { sights, solved } = settle(start, 10, sharedByLast(40));
    expect(findPositions(sights, solved)).toEqual([numbers]);
  });

  it('leaves an object turned that was, also when only such pictures say so', () => {
    const R = turnAround([1, 0, 0], 1.5);
    const start = scan(asIs, OBJECT.map((spot) => turn(R, spot)), [...numbers, ...LAST]);
    expect(settle(start, 10, sharedByLast(20))).toBe(start);
  });
});
