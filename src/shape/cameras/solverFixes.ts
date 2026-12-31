// Used by vite.config.ts while building, not by the page. Things in Splat.js's
// camera solver that phone scans need changed, and that it has no setting for.

/** On test videos each of these could leave a scan bent or broken in two, with every picture "placed". */
const PLACING: Fix[] = [
  // Before it knows the lens, it checks every two pictures against each other as
  // if they were taken with a long one: 1.2 times the picture's height. Phones
  // film with about 0.78. The matches then fit only if the near ones are
  // dropped, and what is dropped stays out.
  ['f: 1.2 * Math.max(im.fw, im.fh), cx: im.fw / 2, cy: im.fh / 2,', 'f: (opts.pairLens ?? 1.2) * Math.max(im.fw, im.fh), cx: im.fw / 2, cy: im.fh / 2,'],
  // It accepts a place for a picture that explains only a few of its points, and
  // never looks at it again. A picture it refuses gets another chance once more
  // is known.
  ['if (res && res.inliers >= Math.max(8, obj.length * 0.25)) return res;', 'if (res && res.inliers >= Math.max(8, obj.length * (opts.leastAgreeing ?? 0.25))) return res;'],
  ['if (pnp) return {', 'if (pnp && pnp.inliers.length >= obj.length * (opts.leastAgreeing ?? 0)) return {'],
];

const ours = (file: string) => new URL(file, import.meta.url).pathname;
/** Parts that phones were slow at, which ours do faster with the same outcome. */
const REPLACED: Fix[] = [
  ["import { bundleAdjust } from './ba.js';", `import { bundleAdjust } from '${ours('./adjust.ts')}';`],
  ["import { gpuMatchAll } from './gpumatch.js';", `import { matchAll as gpuMatchAll } from '${ours('./match.ts')}';`],
  // Which pairs are to be believed is for links.ts to say.
  ['if (m.length / 2 < 25) continue;', 'if (m.length / 2 < (opts.checkPairs ? opts.fewestMatches : 25)) continue;'],
  ['if (res && res.inliers.length >= (adj ? 15 : 25) && (', 'if (res && (opts.checkPairs || res.inliers.length >= (adj ? 15 : 25)) && ('],
  // What was compared and checked while the person filmed.
  ['gpuAll = await gpuMatchAll(', 'gpuAll = await (opts.matchPairs ?? gpuMatchAll)('],
  ['  if (useWorkers) {', '  if (opts.checkPairs) (await opts.checkPairs(jobs)).forEach((inliers, q) => { inliersOf[jobs[q].pi] = inliers; }); else if (useWorkers) {'],
];

/** It wants brightness as fractions from 0 to 1, which for a long scan are hundreds of MB. Ours are whole numbers up to 65535, half as large. It only ever looks at them here. */
const WHOLE_NUMBERS: Fix[] = [
  ['return g[o] * (1 - fx) * (1 - fy) + g[o + 1] * fx * (1 - fy) +', 'return (g[o] * (1 - fx) * (1 - fy) + g[o + 1] * fx * (1 - fy) +'],
  ['g[o + w] * (1 - fx) * fy + g[o + w + 1] * fx * fy;', 'g[o + w] * (1 - fx) * fy + g[o + w + 1] * fx * fy) / 65535;'],
];

/** Where it starts, and when too few pictures were placed. See starts.ts. The rest of its search is then never reached. */
const REJECTED = "log(`  prior rejected (${final ? final.cams.length : 0}/${n} cameras) — falling back to the focal search`);";
const AGAIN: Fix[] = [
  ['for (const p of useGlobal ? [] : candPairs) {', 'for (const p of useGlobal ? [] : pairsToStart(candPairs, allPairs.filter((p) => !allowed || (allowed.has(p.i) && allowed.has(p.j))), scored)) {'],
  ["import { bundleAdjust } from './ba.js';", `import { inTurn, mostThatFit, pairsToStart, startAgain } from '${ours('./starts.ts')}'; import { startMotion } from '${ours('./startMotion.ts')}'; import { bundleAdjust } from './ba.js';`],
  // How the phone moved between those two. See startMotion.ts.
  ['const res = ransacE(x1s, x2s, 2.5 / favg, rng);', 'const res = startMotion(x1s, x2s, favg);'],
  ['if (!res || res.inliers.length < 30) continue;\n      const pose = selectPose(decomposeE(res.U, res.V), x1s, x2s, res.inliers);', 'if (!res || res.inliers.length < 30) continue;\n      const { pose } = res;'],
  ['scored.sort((a, b) => b.score - a.score);', 'scored.splice(0, scored.length, ...inTurn(scored, tracks, n));'],
  [REJECTED, [
    'const again = await startAgain((lens, start, thorough) => { checkAbort(); return runGeometry(lens / 1.2, thorough, thorough, start); }, final, n, opts.placedBefore, mostThatFit(tracks, n, (final ? final.cams : []).map((c) => c.imgIdx)), log);',
    "if (!again || again.cams.length < 3 || again.points.length < 50) throw new Error('reconstruction too sparse');",
    "Object.defineProperty(again, '_feats', { value: feats, enumerable: false });",
    'return again;',
  ].join(' ')],
];

type Fix = [before: string, after: string];

/** Changes Splat.js's sfm.js, which gets the options `pairLens`, `leastAgreeing`, `matchPairs`, `checkPairs`, `fewestMatches` and `placedBefore` and our own adjust.ts, match.ts, startMotion.ts and starts.ts. */
export function fixSolver(code: string): string {
  for (const [before, after] of [...AGAIN, ...PLACING, ...REPLACED, ...WHOLE_NUMBERS]) {
    const parts = code.split(before);
    if (parts.length !== 2) throw new Error(`Splat.js has changed: solverFixes.ts cannot find "${before}"`);
    code = parts.join(after);
  }
  return code;
}
