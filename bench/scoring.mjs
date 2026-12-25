import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { align, readCameras } from './align.mjs';
import { SETS } from './lib.mjs';

/** A view counts as seen when the scan has a picture from within this angle. */
const SEEN = 35;

const mean = (list, key) => (list.length ? list.reduce((s, v) => s + v[key], 0) / list.length : null);
const summary = (list) => list.length && { views: list.length, ...Object.fromEntries(['iou', 'psnr', 'psnr_colour_evened', 'ssim', 'extra', 'missing'].map((k) => [k, +mean(list, k).toFixed(4)])) };

/** Scores one splat, writes `<out>.json` and `<out>.png`, and returns the numbers. */
export async function scoreSplat(openPage, { set, spz, cams, out }) {
  const truth = JSON.parse(await readFile(path.join(SETS, set, 'truth.json')));
  const { move, cameras, missing } = align(readCameras(cams), truth.frames);
  const page = await openPage('score.html', 'scorer');
  const splats = await page.evaluate(([b, m]) => scorer.open(b, m), [Buffer.from(spz).toString('base64'), move]);
  const { scores, gain, edges, sheet } = await page.evaluate(([folder, list, name]) => scorer.compare(folder, list, name), [`/bench/out/sets/${set}`, truth.holdouts, truth.object]);
  // The poster is a sheet, scored by its picture alone.
  const shape = truth.object === 'poster' ? null : await page.evaluate(([name, list]) => scorer.holes(name, list), [truth.object, truth.frames]);
  await page.close();
  const worst = scores.reduce((a, b) => (b.iou < a.iou ? b : a));
  const report = {
    set, splats, mean: summary(scores), seen: summary(scores.filter((s) => s.nearest_scan_view_deg <= SEEN)),
    below: summary(scores.filter((s) => s.elevation < 0)), worst: { file: worst.file, elevation: worst.elevation, iou: worst.iou, psnr: worst.psnr, ssim: worst.ssim }, shape, edges,
    cameras: { matched: cameras.length, missing, agreeing: cameras.filter((c) => c.agrees).length }, colour_gain: gain, move, views: scores,
  };
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(`${out}.json`, JSON.stringify(report, null, 1));
  await writeFile(`${out}.png`, Buffer.from(sheet, 'base64'));
  return report;
}

export function describe(r) {
  const line = (name, s) => (s ? `${name.padEnd(13)} IoU ${s.iou.toFixed(3)}  PSNR ${s.psnr.toFixed(1)}  (colour evened ${s.psnr_colour_evened.toFixed(1)})  SSIM ${s.ssim.toFixed(3)}  extra ${(s.extra * 100).toFixed(1)}%  missing ${(s.missing * 100).toFixed(1)}%  [${s.views} views]` : `${name.padEnd(13)} none`);
  const share = (v) => `${(v * 100).toFixed(1)}%`;
  return [
    line('all views', r.mean), line('seen by scan', r.seen), line('from below', r.below),
    ...(r.shape ? [`surface       dented ${share(r.shape.dented)}  holes ${share(r.shape.holes)}  deepest ${share(r.shape.deepest)}  swollen ${share(r.shape.swollen)}  filled ${share(r.shape.filled)}  open ${share(r.shape.open)}`] : []),
    ...(r.edges ? [`edges         colour ${r.edges.colour.toFixed(1)} of 255  off ${r.edges.off.toFixed(2)} mm  worst tenth ${r.edges.far.toFixed(2)} mm`] : []),
    `worst view    ${r.worst.file} (up ${r.worst.elevation}) IoU ${r.worst.iou.toFixed(3)}  PSNR ${r.worst.psnr.toFixed(1)}  SSIM ${r.worst.ssim.toFixed(3)}`,
    `alignment     ${r.cameras.agreeing} of ${r.cameras.matched} cameras agree, ${r.cameras.missing} pictures not placed${r.cameras.agreeing < r.cameras.matched * 0.6 ? '  <- WEAK: the score below may say more about the cameras than the splat' : ''}`,
  ].join('\n');
}
