// Makes scan sets. node bench/gen.mjs cube-around figure-turned | first | rest | all | list
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SETS, readArguments, withChrome } from './lib.mjs';

const OBJECTS = ['cube', 'figure', 'mug', 'teapot', 'sneaker', 'basket', 'box', 'can'];
const MOTIONS = ['around', 'turned', 'flipped', 'sloppy'];
/** Made on request, for the same reason as below. */
const EXTRA = ['glasses', 'plaincase', 'plainbox', 'plaincup', 'bulb'];
/** Motions in which the object is turned all the time, or only at the end. Not in `all`, which older results are compared over. */
const TURNING = ['steps', 'spun', 'turning', 'late'];
const PARALLEL = 4;

const { options, rest } = readArguments(['preview']);
const every = (objects) => objects.flatMap((o) => MOTIONS.map((m) => `${o}-${m}`));
const groups = { all: every(OBJECTS), first: every(['cube', 'figure']), rest: every(OBJECTS.slice(2)) };
for (const object of OBJECTS) groups[object] = every([object]);
for (const motion of MOTIONS) groups[motion] = OBJECTS.map((o) => `${o}-${motion}`);
for (const motion of TURNING) groups[motion] = OBJECTS.map((o) => `${o}-${motion}`);
for (const object of EXTRA) groups[object] = every([object]);
groups.poster = ['poster-front'];
groups.all.push(...groups.poster);
const known = [...groups.all, ...EXTRA.flatMap((object) => groups[object]), ...TURNING.flatMap((motion) => groups[motion])];
if (rest.length === 0 || rest[0] === 'list') {
  console.log(`Sets: ${known.join(' ')}\nGroups: ${Object.keys(groups).join(' ')}`);
  process.exit(rest.length ? 0 : 1);
}
const names = [...new Set(rest.flatMap((word) => groups[word] ?? [word]))];
for (const name of names) if (!known.includes(name)) throw new Error(`Unknown set: ${name}`);

const number = (i, digits) => String(i).padStart(digits, '0');
await withChrome(async (openPage) => {
  const waiting = [...names];
  await Promise.all(Array.from({ length: Math.min(PARALLEL, names.length) }, async () => {
    for (let name; (name = waiting.shift()); ) {
      const started = performance.now(), folder = path.join(SETS, name);
      const page = await openPage('studio.html', 'studio');
      const save = (file, data) => writeFile(path.join(folder, file), Buffer.from(data, 'base64'));
      await rm(folder, { recursive: true, force: true });
      await mkdir(folder, { recursive: true });
      const { frame_count, holdout_count, ...truth } = await page.evaluate(([n, fov]) => studio.open(n, fov), [name, Number(options.fov ?? 60)]);
      truth.frames = [];
      const step = options.preview ? 10 : 1;
      truth.holdouts = [];
      for (let i = 0; i < frame_count; i += i < 8 && options.preview ? 3 : step) {
        const { jpg, mask, truth: pose } = await page.evaluate((k) => studio.frame(k), i);
        const file = `frame_${number(i, 4)}.jpg`, outline = `mask_${number(i, 4)}.png`;
        truth.frames.push({ file, mask: outline, ...pose });
        await Promise.all([save(file, jpg), save(outline, mask)]);
      }
      for (let k = 0; k < holdout_count; k++) {
        const { png, truth: pose } = await page.evaluate((n) => studio.hold(n), k);
        const file = `hold_${number(k, 2)}.png`;
        truth.holdouts.push({ file, ...pose });
        await save(file, png);
      }
      await writeFile(path.join(folder, 'truth.json'), JSON.stringify(truth, null, 1));
      // The same facts in the shape the app stores them in, without the answers.
      await writeFile(path.join(folder, 'frames.json'), JSON.stringify(truth.frames.map(({ time, turn }) => ({ time, focus: 0, turn }))));
      await page.close();
      console.log(`${name}: ${truth.frames.length} pictures, ${((performance.now() - started) / 1000).toFixed(0)} s`);
    }
  }));
});
