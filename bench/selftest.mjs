// Proves the bench right on a set that exists already: node bench/selftest.mjs [set]
//
// A splat made straight from the model is put in a made-up solver's space,
// with slightly wrong cameras and a few that are plain wrong. The scorer must
// find its way back and give it a high score, and must give a low one to the
// same splat turned by 90 degrees. The splat is also held against the scan's own
// masks, which checks the poses in truth.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { align, centre, quaternionToMatrix, readCameras } from './align.mjs';
import { OUT, SETS, readArguments, withChrome } from './lib.mjs';
import { describe, scoreSplat } from './scoring.mjs';

const { rest: [set = 'figure-flipped'] } = readArguments();
const truth = JSON.parse(await readFile(path.join(SETS, set, 'truth.json')));
const folder = path.join(OUT, 'selftest', set);
await mkdir(folder, { recursive: true });

let seed = 11;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, spread = (size) => (random() + random() + random() - 1.5) * size;
const unit = (q) => { const n = Math.hypot(...q); return q.map((v) => v / n); };
const times = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const turned = (R, v) => [0, 1, 2].map((r) => R[r * 3] * v[0] + R[r * 3 + 1] * v[1] + R[r * 3 + 2] * v[2]);
const product = (A, B) => A.map((_, i) => { const r = i - (i % 3), c = i % 3; return A[r] * B[c] + A[r + 1] * B[c + 3] + A[r + 2] * B[c + 6]; });
const transpose = (R) => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];

const space = { scale: 3.7, quaternion: unit([0.4, -0.7, 0.2, 0.55]), translate: [1.3, -0.8, 2.1] };
/** The true cameras as a solver would report them: in its own space, a little off, and every 13th badly off. */
const cams = truth.frames.map((f, i) => {
  const Q = quaternionToMatrix(space.quaternion), lost = i % 13 === 5, small = lost ? 0.9 : 0.006;
  const wobble = quaternionToMatrix(unit([spread(small), spread(small), spread(small), 1]));
  const R = product(wobble, product(f.R, transpose(Q))), at = turned(Q, centre(f)).map((v, k) => v * space.scale + space.translate[k] + spread(lost ? 1 : 0.008));
  return { imgIdx: Number(f.file.match(/\d+/)[0]), R, t: turned(R, at).map((v) => -v) };
});
await writeFile(path.join(folder, 'cams.json'), JSON.stringify({ cams }));

const quarter = Math.SQRT1_2;
const cases = {
  ideal: space,
  'turned-90-sideways': { ...space, quaternion: times(space.quaternion, [0, quarter, 0, quarter]) },
  'turned-90-over': { ...space, quaternion: times(space.quaternion, [quarter, 0, 0, quarter]) },
};
const failures = [], check = (what, good) => { console.log(`${good ? 'ok  ' : 'FAIL'} ${what}`); if (!good) failures.push(what); };

const { cameras } = align(readCameras({ cams }), truth.frames);
const wrong = truth.frames.filter((_, i) => i % 13 === 5).length;
check(`alignment sets aside the ${wrong} wrong cameras of ${cams.length}`, cameras.filter((c) => !c.agrees).length === wrong);

await withChrome(async (openPage) => {
  const studio = await openPage('studio.html', 'studio');
  await studio.evaluate(([n, fov]) => window.studio.open(n, fov), [set, truth.fov_vertical_deg]);
  const reports = {};
  for (const [name, move] of Object.entries(cases)) {
    const { spz } = await studio.evaluate((m) => window.studio.idealSplat(m), move);
    const file = path.join(folder, `${name}.spz`);
    await writeFile(file, Buffer.from(spz, 'base64'));
    reports[name] = await scoreSplat(openPage, { set, spz: await readFile(file), cams: { cams }, out: path.join(folder, name) });
    console.log(`\n${name}\n${describe(reports[name])}`);
  }
  console.log('');
  // Below perfect for known reasons: shine changes with the viewpoint, which a plain splat cannot follow, the
  // made-up camera errors shift it by a fraction of a pixel, and the basket's wires are only a few pixels wide.
  const overlap = truth.object === 'basket' ? 0.88 : 0.97;
  check(`the ideal splat scores IoU over ${overlap} on average`, reports.ideal.mean.iou > overlap);
  const likeness = truth.object === 'box' ? 22 : 24; // The box is the shiniest.
  check(`the ideal splat scores PSNR over ${likeness}`, reports.ideal.mean.psnr > likeness);
  for (const name of ['turned-90-sideways', 'turned-90-over']) check(`${name} scores at least 8 dB lower`, reports[name].mean.psnr < reports.ideal.mean.psnr - 8);

  const page = await openPage('score.html', 'scorer');
  const own = await page.evaluate(([f, list]) => scorer.itself(f, list), [`/bench/out/sets/${set}`, truth.holdouts]);
  check('the truth against itself is perfect', own.every((s) => s.iou === 1 && s.psnr === 60 && s.ssim > 0.9999));
  const plain = { scale: 1 / space.scale, R: transpose(quaternionToMatrix(space.quaternion)) };
  plain.t = turned(plain.R, space.translate).map((v) => -v * plain.scale);
  await page.evaluate(([b, m]) => scorer.open(b, m), [(await readFile(path.join(folder, 'ideal.spz'))).toString('base64'), plain]);
  // A hand hides part of the object, and a smeared outline has no exact edge.
  const usable = truth.frames.filter((f) => !f.hand && f.blur_px < 6).filter((_, i) => i % 4 === 0);
  const masks = await page.evaluate(([f, list]) => scorer.againstMasks(f, list), [`/bench/out/sets/${set}`, usable]);
  const lowest = masks.reduce((a, b) => (b.iou < a.iou ? b : a));
  check(`poses match the scan's own masks: lowest IoU ${lowest.iou.toFixed(3)} of ${masks.length} pictures`, lowest.iou > 0.93);
});
process.exit(failures.length ? 1 : 0);
