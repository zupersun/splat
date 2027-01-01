import { describe, expect, it, vi } from 'vitest';
import { outlinesAgree } from './joining/check';
import { alone, type Crew } from './work/crew';
import type { Side } from './joining/fit';
import { placeOf } from './place';
import { isSeen } from './paint/reflections';
import type { Shot, View } from './shot';
import { lookAt, ring, shoot, trueDepths, type Looks } from './testBox';
import type { Turned } from './positions/turned';
import { chain, degreesApart, multiply, STILL, turn, turnAround, undo, type Motion, type Vec3 } from './vec';

const BOX: Vec3 = [0.5, 0.3, 0.2];
let half = BOX;
let looks: Looks = {};
/** How many pictures were measured, each time. */
let measured: number[] = [];
/** Few pictures from one spot say little about how deep something is. */
let tooDeep = false;
vi.mock('./surface/depth', () => ({ measureDepths: async (_: GPUDevice, views: View[]) => (measured.push(views.length), trueDepths(tooDeep && views.length < 4 ? [half[0] * 0.6, half[1], half[2] * 2.5] : half, views, looks)) }));
const { believable, lineUp, makeObject, shapeless, shareFilled, shapedFrom, withoutLoosePieces } = await import('./makeObject');

const turned = (degrees: number): Motion => ({ R: turnAround([0, 1, 0], (degrees * Math.PI) / 180), t: [0, 0, 0] });
let pictures = 0;
/** A resting position: the box was turned by `degrees` while the phone went around. */
function position(cameras: Motion[], degrees = 0, wrong = 0): Shot[] {
  return cameras.map((camera, i) => shoot(half, chain(camera, turned(degrees)), camera, pictures++, { wrong: i >= 1 && i <= wrong }));
}
async function make(first: Shot[] | { turned: Turned[] }, ...others: Shot[][]) {
  const [positions, told] = Array.isArray(first) ? [[first, ...others], {}] : [others, first];
  const made = await makeObject(null as never, positions, [], { detail: 64, colourPixels: 160, sharpPixels: 160, crew: alone(), onProgress() {}, ...told });
  const { turn: R, scale, slide } = made.toFile;
  const back = undo({ R, t: [0, 0, 0] });
  // Every splat of the outer layer, in the box's own space.
  const outer = made.splats.opacity.filter((v) => v < 1).length;
  const at = Array.from({ length: outer }, (_, i) => turn(back.R, [0, 1, 2].map((k) => (made.splats.centre[i * 3 + k] - slide[k]) / scale) as Vec3));
  // Nobody saw the underside, which sags a little.
  const off = at.filter((p) => p[1] > -half[1] * 0.8).map((p) => Math.max(...p.map((v, k) => Math.abs(v) - half[k])));
  const [least, most] = at.reduce(([low, high], [x]) => [Math.min(low, x), Math.max(high, x)], [Infinity, -Infinity]);
  return { ...made, at, onSurface: off.filter((d) => Math.abs(d) < 0.03).length / off.length, wide: most - least };
}

it('survives one wrong outline in a small group of pictures', async () => {
  half = BOX;
  const made = await make(position(ring(12, 1.4), 0, 1));
  expect(made.onSurface).toBeGreaterThan(0.97);
  expect(made.wide).toBeCloseTo(1, 1);
}, 60_000);

it('keeps pictures for the viewer only of an object that mirrors the room, and only when asked', async () => {
  half = BOX;
  const shots = position(ring(24, 1.4));
  const hand = (picture: number) => picture === shots[3].picture;
  expect((await make(shots)).reflections).toBeUndefined();
  const ask = async (of: 'mirrors' | 'all') => makeObject(null as never, [shots], [], { detail: 64, colourPixels: 160, sharpPixels: 160, crew: alone(), onProgress() {}, reflections: { of, hand } });
  expect((await ask('mirrors')).reflections).toBeUndefined();
  const { reflections, splats } = await ask('all');
  expect(reflections!.pictures).toBe(23);
  const top = splats.opacity.filter((v) => v < 1).length;
  expect(reflections!.seen).toHaveLength(Math.ceil(splats.count / 2048) * 2048 * 2);
  // Those on the sides are hidden from whoever stands behind the box.
  const seen = Array.from({ length: top }, (_, i) => Array.from({ length: 23 }, (_, n) => +isSeen(reflections!.seen, i, n)).reduce((a, b) => a + b));
  expect(seen.filter((n) => n > 0).length / top).toBeGreaterThan(0.6);
  expect(seen.filter((n) => n > 0 && n < 18).length / top).toBeGreaterThan(0.3);
}, 60_000);

it('leaves a group out, and says so, when nothing solid comes out of it', async () => {
  half = BOX;
  const made = await make(position(ring(24, 1.4)), position(ring(5, 1.2, 0, 300), 90, 2));
  expect(made.leftOut).toBe(5);
  expect(made.stays.map(({ isUsed }) => isUsed)).toEqual([true, false]);
  expect(made.stays[0].around).toBeGreaterThan(300);
  expect(made.onSurface).toBeGreaterThan(0.97);
}, 60_000);

it('goes on with positions that were set aside when nothing solid comes out of the others', async () => {
  half = BOX;
  // Only the first was filmed from several directions, but its outlines are wrong.
  const made = await make(position(ring(5, 1.2, 0, 300), 90, 2), position(ring(8, 1.4, -8, 16)));
  expect(made.leftOut).toBe(5);
  expect(made.cameras.map(({ picture }) => picture)).toHaveLength(8);
}, 60_000);

it('says so when nothing solid comes out of any position', async () => {
  half = BOX;
  await expect(make(position(ring(5, 1.2, 0, 300), 0, 2), position(ring(5, 1.2, 0, 300), 90, 2))).rejects.toThrow('No solid shape');
}, 60_000);

it('does not call it a left out position when a picture from in between fits nowhere', async () => {
  half = BOX;
  // While a hand turned the box, its outline showed something else.
  const strays = [0, 1, 2].map((i) => ({ shot: shoot([0.15, 0.5, 0.15], ring(12, 1.4, 5, 365)[i * 3], ring(12, 1.4, 5, 365)[i * 3], pictures++) }));
  const lines: string[] = [];
  const made = await makeObject(null as never, [position(ring(16, 1.4))], [], { detail: 64, colourPixels: 160, sharpPixels: 160, crew: alone(), onProgress() {}, strays, log: (line) => lines.push(line) });
  expect(lines.filter((line) => line.includes('fits nowhere'))).toHaveLength(3);
  expect(made.leftOut).toBe(0);
}, 60_000);

it('measures the next position while a helper makes the surface of the one before', async () => {
  half = BOX;
  measured = [];
  const crew = alone();
  const before: number[][] = [];
  const busy: Crew = { ...crew, all: async (pieces) => {
    if (pieces[0]?.kind === 'skin') {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      before.push([...measured]);
    }
    return crew.all(pieces);
  } };
  await makeObject(null as never, [position(ring(16, 1.4)), position(ring(12, 1.4), 90)], [], { detail: 64, colourPixels: 160, sharpPixels: 160, crew: busy, onProgress() {} });
  expect(before[0]).toEqual([16, 12]);
}, 60_000);

it('measures many pictures of the known object once, and keeps the depths that others are laid over when there are few', async () => {
  half = BOX;
  const [camera] = ring(12, 1.4, 5, 365);
  const measuredFor = async (count: number) => {
    measured = [];
    const strays = [{ shot: shoot([0.15, 0.5, 0.15], camera, camera, pictures++) }];
    await makeObject(null as never, [position(ring(count, 1.4))], [], { detail: 64, colourPixels: 160, sharpPixels: 160, crew: alone(), onProgress() {}, strays });
    return measured;
  };
  expect(await measuredFor(48)).toEqual([48]);
  // Asked for twice, but nothing has to be measured again the second time. See stillHolds.
  expect(await measuredFor(16)).toEqual([16, 16]);
}, 60_000);

it('goes on with the final surface while a helper makes the rough shape that others are laid over', async () => {
  half = BOX;
  const [camera] = ring(12, 1.4, 5, 365);
  const strays = [{ shot: shoot([0.15, 0.5, 0.15], camera, camera, pictures++) }];
  const crew = alone();
  const kinds: string[] = [];
  let hasBegun = () => {};
  const begun = new Promise<void>((resolve) => { hasBegun = resolve; });
  // Whoever makes the rough shape only gets to it once the final surface is being worked on.
  const slow: Crew = { ...crew, all: async (pieces) => {
    kinds.push(...pieces.map(({ kind }) => kind));
    if (pieces[0]?.kind === 'skin') await begun;
    return crew.all(pieces);
  } };
  const onProgress = (step: string, share: number) => { if (step === 'finishing' && share === 0.25) setTimeout(hasBegun, 50); };
  await makeObject(null as never, [position(ring(16, 1.4))], [], { detail: 64, colourPixels: 160, sharpPixels: 160, crew: slow, onProgress, strays });
  expect(kinds.slice(0, 2)).toEqual(['skin', 'lay']);
}, 60_000);

it('measures nothing for pictures in between that are all cut off by the edge', async () => {
  half = BOX;
  const [camera] = ring(12, 1.4, 5, 365);
  const shot = shoot([0, 0, 0], camera, camera, pictures++);
  const strays = [{ shot: { ...shot, edge: { ...shot.box } } }];
  measured = [];
  await makeObject(null as never, [position(ring(16, 1.4))], [], { detail: 64, colourPixels: 160, sharpPixels: 160, crew: alone(), onProgress() {}, strays });
  expect(measured).toEqual([16]);
}, 60_000);

it('closes the back of something filmed only from the front, without making up a body behind it', async () => {
  half = [0.35, 0.5, 0.05];
  const cameras = [0, 0.6].flatMap((height) => Array.from({ length: 14 }, (_, i) => ((-50 + (100 * i) / 13) * Math.PI) / 180).map((a) => lookAt([2.6 * Math.sin(a), height, 2.6 * Math.cos(a)])));
  const { at, open } = await make(position(cameras));
  expect(open).toBe(true);
  const behind = at.filter((p) => p[2] < -0.12).length;
  expect(behind / at.length).toBeLessThan(0.03);
  // Some splats everywhere on the back.
  for (const x of [-0.25, 0, 0.25]) {
    for (const y of [-0.35, 0, 0.35]) expect(at.some((p) => p[2] < 0 && Math.hypot(p[0] - x, p[1] - y) < 0.04)).toBe(true);
  }
  half = BOX;
}, 60_000);

it('copes with a surface that reaches past the camera, such as a table', () => {
  const size = 40;
  const view: View = { size, rgb: new Uint8ClampedArray(size * size * 3), outline: new Uint8Array(size * size).fill(255), camera: { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0], f: 40, cx: 20, cy: 20 } };
  // Three layers of cells: just behind the camera, all but level with it, and in front.
  const grid = { side: 3, cell: 1, origin: [-1.5, -1.5, -1.5 + 1e-9] as Vec3, allowed: new Uint8Array(27) };
  const started = performance.now();
  expect(shareFilled({ grid, distance: new Float32Array(27).fill(-1) } as never, [view])).toBe(1);
  expect(performance.now() - started).toBeLessThan(500);
});

describe('a mirror that was turned over', () => {
  const over: Motion = { R: turnAround([1, 0, 0], Math.PI), t: [0, 0, 0] };
  const filmed = (shape: Looks, ways = [STILL, over]) => {
    [half, looks] = [BOX, { mirror: true, ...shape }];
    const positions = ways.map((way, n) => ring(16, 1.6, 5 * n, 360 + 5 * n).map((camera, i) => shoot(half, chain(camera, way), camera, 100 * n + i, looks)));
    return make(positions[0], ...positions.slice(1)).finally(() => { looks = {}; });
  };

  it('is laid as its outlines say, whatever the room looks like in it', async () => {
    const made = await filmed({ cut: { way: [1, 0.7, 0.8], at: 0.6 } });
    expect(made.leftOut).toBe(0);
    // Laid onto itself it would have an underside that nobody filmed.
    expect(made.unseen).toBeLessThan(0.02);
  }, 60_000);

  it('is left out when it fits its own outlines in several ways', async () => {
    expect((await filmed({})).leftOut).toBe(16);
  }, 60_000);

  it('is not joined by its shape alone when it was turned more than once', async () => {
    expect((await filmed({}, [STILL, over, { R: turnAround([0, 0, 1], Math.PI / 2), t: [0, 0, 0] }])).leftOut).toBe(32);
  }, 60_000);
});

it('joins a cube that was laid on its side, which fits its own outline standing up as well', async () => {
  half = [0.3, 0.3, 0.3];
  const side: Motion = { R: turnAround([1, 0, 0], Math.PI / 2), t: [0, 0, 0] };
  const first = ring(16, 1.4).map((camera, i) => shoot(half, camera, camera, i));
  const second = ring(16, 1.4, 5, 365).map((camera, i) => shoot(half, chain(camera, side), camera, 100 + i));
  const made = await make(first, second);
  expect(made.leftOut).toBe(0);
  // The first camera of each: the same place in the room, a quarter turn apart around the object.
  const [a, b] = [made.cameras.find((c) => c.picture === 0)!, made.cameras.find((c) => c.picture === 100)!];
  const truth = multiply(chain(ring(16, 1.4)[0], { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] }).R, undo(chain(ring(16, 1.4, 5, 365)[0], side)).R);
  expect(degreesApart(multiply(a.R, undo(b).R), truth)).toBeLessThan(2);
  half = BOX;
}, 60_000);

it('keeps only the largest bunch of pieces when it is unsure how they go together', () => {
  const piece = (count: number, bunch: number, pieced: boolean) => ({ shots: Array(count).fill(null) as Shot[], turned: { bunch, toFirst: turned(0), pieced } });
  const [a, b, c, still] = [piece(9, 5, true), piece(6, 4, true), piece(12, 3, true), piece(6, 2, false)];
  expect(withoutLoosePieces([a, b, c])).toEqual([c]);
  expect(withoutLoosePieces([still, b, c])).toEqual([still, c]);
});

it.each([7, 8])('survives one wrong outline among %i pictures', async (count) => {
  half = BOX;
  const shots = position(ring(count, 1.4));
  // A thin strip across the picture.
  const { rgba, size } = shots[3];
  for (let q = 0; q < size * size; q++) rgba[q * 4 + 3] = Math.abs(Math.floor(q / size) - size / 2) < size * 0.04 ? 255 : 0;
  expect((await make(shots)).filled).toBeGreaterThan(0.85);
}, 60_000);

it('gives up on something too thin to measure, instead of trying forever or handing over nothing', async () => {
  half = [0.5, 0.0145, 0.0145];
  const lying = (turnBy: number, roll: number): Motion => ({ R: multiply(turnAround([1, 0, 0], roll), turnAround([0, 1, 0], turnBy)), t: [0, 0, 0] });
  const rod = (turnBy: number, roll: number) => ring(8, 1.4, -14, 14).map((camera) => shoot(half, chain(camera, lying(turnBy, roll)), camera, pictures++, { size: 480 }));
  let beats = 0;
  const beat = () => { if (++beats > 200) throw new Error('goes on forever'); };
  const options = { detail: 64, colourPixels: 160, sharpPixels: 160, crew: alone(), onProgress: beat };
  await expect(makeObject(null as never, [rod(0, 0), rod(Math.PI, 0), rod(0, Math.PI)], [], options)).rejects.toThrow('No solid shape');
  half = BOX;
}, 60_000);

it('does not believe the print when the outlines rule it out', () => {
  const [a, b] = [position(ring(16, 1.4)), position(ring(12, 1.4, 5, 365), 90)];
  const told = (toFirst: Motion) => believable([a, b], [{ bunch: 0, toFirst: turned(0), pieced: false }, { bunch: 0, toFirst, pieced: false }]).map(({ bunch }) => bunch);
  half = BOX;
  expect(told(undo(turned(90)))).toEqual([0, 0]);
  const [first, wrong] = told(undo(turned(60)));
  expect(wrong).not.toBe(first);
});

it('still tries what the print told when the outlines rule it out, as it may only be a little off', () => {
  half = BOX;
  const [a, b] = [position(ring(16, 1.4)), position(ring(12, 1.4, 5, 365), 90)];
  const elsewhere = { bunch: 3, motion: turned(20), matching: 50 };
  const [, doubted] = believable([a, b], [{ bunch: 0, toFirst: turned(0), pieced: false }, { bunch: 0, toFirst: undo(turned(60)), pieced: false, likely: [elsewhere] }]);
  expect(doubted.likely).toMatchObject([elsewhere, { bunch: 0, motion: STILL }]);
});

describe('the pictures that a position is shaped from', () => {
  const told = (bunch: number, degrees = 0) => ({ bunch, toFirst: undo(turned(degrees)), pieced: false });
  const numbers = (shots: Shot[]) => shots.map(({ picture }) => picture);
  half = BOX;
  const [still, wide, alone] = [position(ring(5, 1.4, 0, 10)), position(ring(9, 1.4, 0, 90), 90), position(ring(5, 1.4, 0, 10), 40)];

  it('are its own first, and when the phone hardly moved also those that its print ties it to', () => {
    const from = shapedFrom(still, told(0), [still, wide, alone], [told(0), told(0, 90), told(1)]);
    expect(numbers(from)).toEqual(numbers([...still, ...wide]));
    expect(from.slice(0, 5)).toEqual(still);
    // Laid as if the box had never been turned: its real corners are where the outlines say.
    expect(outlinesAgree(still, from.slice(5), placeOf(from, []))).toBe(true);
    expect(outlinesAgree(still, wide, placeOf(from, []))).toBe(false);
  });

  it('are only its own when the phone moved enough, or no print tells', () => {
    expect(shapedFrom(wide, told(0, 90), [still, wide, alone], [told(0), told(0, 90), told(1)])).toEqual(wide);
    expect(shapedFrom(alone, told(1), [still, wide, alone], [told(0), told(0, 90), told(1)])).toEqual(alone);
    expect(shapedFrom(still, undefined, [still, wide, alone], undefined)).toEqual(still);
  });
});

it('lines up without the rough shapes when those were made as the print laid the pictures', () => {
  half = BOX;
  const [a, b] = [position(ring(6, 1.4, 0, 12)), position(ring(6, 1.4, 0, 12), 80)];
  const table = placeOf(a, []);
  const none = {} as Side; // Looking at it would throw.
  const { motions, middle } = lineUp([a, b], [none, none], [STILL, undo(turned(90))], table, true);
  const moved = (motion: Motion) => b.map((shot) => ({ ...shot, camera: { ...shot.camera, ...chain(shot.camera, undo(motion)) } }));
  expect(outlinesAgree(a, moved(undo(turned(90))), middle)).toBe(false);
  expect(outlinesAgree(a, moved(motions[1]), middle)).toBe(true);
}, 60_000);

it('puts sides right that were each filmed from one spot, when their print told the turn but not quite the place', async () => {
  half = BOX;
  const aside = (motion: Motion): Motion => ({ ...motion, t: [0.09, 0, 0] });
  const spots = [0, 80, 160, 250].map((degrees) => ({ shots: position(ring(6, 1.4, 0, 12), degrees), told: { bunch: 0, toFirst: undo(turned(degrees)), pieced: false } }));
  const turns = spots.map(({ told }, i) => (i === 2 ? { ...told, toFirst: aside(told.toFirst) } : told));
  const made = await make({ turned: turns }, ...spots.map(({ shots }) => shots));
  expect(made.leftOut).toBe(0);
  expect(made.onSurface).toBeGreaterThan(0.95);
}, 180_000);

describe('a position that was filmed from one spot and that no print ties to another', () => {
  half = BOX;
  const [around, more, spot] = [position(ring(16, 1.4)), position(ring(12, 1.4, 5, 365), 90), position(ring(5, 1.4, 0, 8), 40)];
  const told = (bunch: number, degrees = 0) => ({ bunch, toFirst: undo(turned(degrees)), pieced: false });

  it('has no shape of its own to join by', () => {
    expect(shapeless([around, more, spot], [told(0), told(0, 90), told(1)])).toEqual([false, false, true]);
    expect(shapeless([around, more, spot], undefined)).toEqual([false, false, true]);
  });

  it('does when its print ties it to one that was filmed all round', () => {
    expect(shapeless([around, more, spot], [told(0), told(0, 90), told(0, 40)])).toEqual([false, false, false]);
  });

  it('is joined all the same when there is nothing better', () => {
    expect(shapeless([spot, spot], undefined)).toEqual([false, false]);
  });

  it('is left out, and counted', async () => {
    const made = await make(around, spot);
    expect([made.cameras.length, made.leftOut]).toEqual([16, 5]);
    expect(made.onSurface).toBeGreaterThan(0.97);
  }, 90_000);
});

describe('a soft thing that settles in another shape when it is turned over', () => {
  const over: Motion = { R: turnAround([1, 0, 0], Math.PI), t: [0, 0, 0] };
  const filmed = async (settled: Vec3) => {
    [half, pictures] = [BOX, 0];
    const first = position(ring(16, 1.4));
    return make(first, ring(12, 1.4, 5, 365).map((camera) => shoot(settled, chain(camera, over), camera, pictures++)));
  };

  it('keeps the shape of the first round, and gets its underside from the second', async () => {
    const made = await filmed([0.56, 0.265, 0.2]);
    expect(made.leftOut).toBe(0);
    expect(made.unseen).toBeLessThan(0.02);
    expect(made.stays.every(({ isUsed }) => isUsed)).toBe(true);
    expect(made.wide).toBeCloseTo(1, 1);
    // The underside is white, and the lid yellow.
    const under = made.at.flatMap((p, i) => (p[1] < -half[1] * 0.9 && Math.abs(p[0]) < 0.4 && Math.abs(p[2]) < 0.15 ? [i] : []));
    const mean = [0, 1, 2].map((k) => under.reduce((sum, i) => sum + made.splats.colour[i * 3 + k], 0) / under.length);
    expect(under.length).toBeGreaterThan(20);
    expect(mean[2]).toBeGreaterThan(mean[0] * 0.8);
  }, 90_000);

  it('goes without its underside when the second round is of quite another shape', async () => {
    const made = await filmed([0.5, 0.18, 0.3]);
    expect(made.leftOut).toBe(12);
    expect(made.unseen).toBeGreaterThan(0.1);
  }, 90_000);
});

it('leaves out, and counts, a position that contradicts the others after joining', async () => {
  half = BOX;
  // The third is of a box that was squashed.
  const [a, b] = [position(ring(16, 1.4)), position(ring(16, 1.4, 5, 365), 90)];
  const other = ring(8, 1.4, 9, 369).map((camera) => shoot([0.5, 0.18, 0.3], camera, camera, pictures++));
  const made = await make(a, b, other);
  expect(made.leftOut).toBe(8);
  expect(made.onSurface).toBeGreaterThan(0.95);
}, 180_000); // Takes over a minute when the computer is busy.

it('puts a box together that a hand turned in front of a phone that stayed in one spot', async () => {
  half = BOX;
  tooDeep = true;
  // The motion sensor tells which way is up.
  const spot = (degrees = 0) => position(ring(3, 1.6, -6, 12), degrees).map((shot) => ({ ...shot, up: turn(shot.camera.R, [0, 1, 0]) }));
  const made = await make(spot(), spot(70), spot(135), spot(230), spot(300)).finally(() => { tooDeep = false; });
  expect(made.leftOut).toBe(0);
  // All of them together say how deep it is, though none of them does.
  expect(Math.max(...made.at.map(([x, , z]) => Math.hypot(x, z)))).toBeCloseTo(Math.hypot(half[0], half[2]), 1);
}, 180_000);

it('also uses the moments in which the object lay still too shortly for a position, when a hand turned it', async () => {
  half = BOX;
  tooDeep = true;
  const spot = (degrees = 0) => position(ring(3, 1.6, -6, 12), degrees).map((shot) => ({ ...shot, up: turn(shot.camera.R, [0, 1, 0]) }));
  const positions = [spot(), spot(230)];
  const strays = [70, 135, 300].flatMap((degrees, lay) => spot(degrees).map((shot) => ({ shot, room: shot.camera, lay })));
  const lines: string[] = [];
  const made = await makeObject(null as never, positions, [], { detail: 64, colourPixels: 160, sharpPixels: 160, crew: alone(), onProgress() {}, strays, log: (line) => lines.push(line) }).finally(() => { tooDeep = false; });
  expect(lines.some((line) => line.startsWith('turned by hand') && line.includes('and sure of it'))).toBe(true);
  expect(made.cameras).toHaveLength(15);
}, 180_000);
