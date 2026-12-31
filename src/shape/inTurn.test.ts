import { expect, it } from 'vitest';
import { layInTurn, skinOf } from './inTurn';
import { placeOf } from './place';
import { viewOf, type Shot } from './shot';
import { isSure, layer, newlyShown, type Known, type Laid } from './strays';
import { lookAt, ring, shoot, trueDepths } from './testBox';
import { degreesApart, type Motion, type Vec3 } from './vec';

const CUBE: Vec3 = [0.4, 0.4, 0.4];

/** A cube filmed all around from above, twice, and maybe in more pictures that nobody measured depths in. */
function cube(...more: Shot[]): Known {
  const shots = [...ring(14, 1.3), ...ring(14, 0.2)].map((camera, i) => shoot(CUBE, camera, camera, i));
  const place = placeOf(shots, []);
  const views = shots.map((shot) => viewOf(shot, 128));
  const all = [...shots, ...more];
  return { ...skinOf(all, all.map((shot) => viewOf(shot, 128)), trueDepths(CUBE, views), place, 64), middle: place };
}
/** `light` is how much brighter the camera made it. */
function picture(pose: Motion, light = 1): Shot {
  const shot = shoot(CUBE, pose, pose, 99);
  shot.rgba.forEach((v, i) => { if (i % 4 < 3) shot.rgba[i] = v * light; });
  return shot;
}
const [first, second] = [lookAt([1.6, -1.9, 1.3]), lookAt([-1.4, -1.9, -1.5])];

it('knows a side once a picture has shown it', () => {
  expect(newlyShown(cube(), second)).toBeGreaterThan(0.1);
  expect(newlyShown(cube(picture(first)), second)).toBeLessThan(0.08);
}, 60_000);

it('is surer of a picture once another one has shown the side that nobody had filmed, in whatever light', () => {
  const view = viewOf(picture(second), 128);
  const before = layer(cube())(view)!;
  for (const light of [1, 0.7]) {
    const now = layer(cube(picture(first, light)))(view)!;
    expect(now.lead).toBeGreaterThan(before.lead * 1.3);
    expect(now.misfit).toBeLessThan(before.misfit * 0.7);
    expect(isSure(now)).toBe(true);
    expect(degreesApart(now.pose.R, second.R)).toBeLessThan(3);
  }
}, 60_000);

/** Moments by name. What each looks like depends on what is known by then. A contradiction is a moment that no longer fits where it was. */
const sure = (lead: number): Laid => ({ pose: first, misfit: 0.4, lead });
function set(leads: (known: string, moment: string) => number | null, { uses = (_: string): boolean => true, contradicted = '' } = {}) {
  const asked: string[] = [];
  return {
    asked,
    run: (moments: string[]) => layInTurn('', moments, {
      lay: async (known, some) => some.map((moment) => { asked.push(`${moment} knowing ${known || 'nothing'}`); const lead = leads(known, moment); return [lead === null ? null : sure(lead)]; }),
      check: async (known, moment, laid) => { asked.push(`${moment} still, knowing ${known}`); return contradicted.includes(moment) ? null : laid; },
      use: (moment) => (uses(moment) ? [moment] : []),
      learn: (known, [used]) => known + used[0],
    }),
  };
}

it('uses the surest first, and only checks the others with what that showed', async () => {
  const { run, asked } = set((_, moment) => ({ a: 0.07, b: 0.2, c: 0.1 })[moment]!);
  expect(await run(['a', 'b', 'c'])).toEqual(['b', 'c', 'a']);
  expect(asked).toEqual(['a knowing nothing', 'b knowing nothing', 'c knowing nothing', 'c still, knowing b', 'a still, knowing bc']);
});

it('looks again for one that contradicts what the others showed, once they are all used', async () => {
  const { run, asked } = set((known, moment) => (moment === 'a' ? (known ? 0.5 : 0.15) : { b: 0.2, c: 0.1 }[moment]!), { contradicted: 'a' });
  expect(await run(['a', 'b', 'c'])).toEqual(['b', 'c', 'a']);
  expect(asked.at(-1)).toBe('a knowing bc');
});

it('gives those another chance that fitted nowhere before', async () => {
  const { run } = set((known, moment) => (moment === 'b' || known ? 0.2 : null));
  expect(await run(['a', 'b'])).toEqual(['b', 'a']);
});

it('leaves out what fits nowhere with all that is known, and does not go on for ever', async () => {
  const { run, asked } = set((_, moment) => (moment === 'b' ? 0.2 : null));
  expect(await run(['a', 'b'])).toEqual(['b']);
  expect(asked).toHaveLength(3);
});

it('gives the part of a moment another chance whose other part was laid', async () => {
  const lay = async (known: string, moments: string[]) => moments.map((moment) => [...moment].map((one) => (one === 'a' || known ? sure(0.2) : null)));
  const run = (rest?: (moment: string, laid: (Laid | null)[]) => string | null) => layInTurn('', ['ab'], {
    lay,
    rest,
    check: async (_, __, laid) => laid,
    use: (moment, laid) => [...moment].filter((_, i) => laid[i]),
    learn: (known, used) => known + used.join(''),
  });
  expect(await run((moment, laid) => [...moment].filter((_, i) => !laid[i]).join('') || null)).toEqual(['a', 'b']);
  expect(await run()).toEqual(['a']);
}, 10_000);

it('does not look again when nothing was learned', async () => {
  const { run, asked } = set((_, moment) => (moment === 'b' ? 0.2 : null), { uses: () => false });
  expect(await run(['a', 'b'])).toEqual([]);
  expect(asked).toHaveLength(2);
});
