// Fits a solver's own space onto the truth. A solver picks its own size,
// direction and centre, so nothing can be compared before this is worked out.
// Cameras are world-to-camera: R row by row, x right, y down, z forward.

const DEGREES = 180 / Math.PI;
const turn = (R, v) => [0, 1, 2].map((r) => R[r * 3] * v[0] + R[r * 3 + 1] * v[1] + R[r * 3 + 2] * v[2]);
const flip = (R) => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
const times = (A, B) => A.map((_, i) => { const r = i - (i % 3), c = i % 3; return A[r] * B[c] + A[r + 1] * B[c + 3] + A[r + 2] * B[c + 6]; });
const away = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const centre = ({ R, t }) => turn(flip(R), t).map((v) => -v);
const angle = (A, B) => Math.acos(Math.min(1, Math.max(-1, (A.reduce((s, v, i) => s + v * B[i], 0) - 1) / 2))) * DEGREES;
export const quaternionToMatrix = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];

/** Reads cameras from a list, from { cams }, or from the app's own { recon: { cams } }. */
export function readCameras(file) {
  const list = Array.isArray(file) ? file : (file.cams ?? file.recon?.cams ?? file.solve?.recon?.cams ?? file.frames);
  if (!list) throw new Error('No cameras in this file');
  let cams = list.map((c, i) => {
    const label = c.imgIdx ?? c.index ?? String(c.name ?? c.file ?? i).match(/(\d+)(?=\D*$)/)?.[1] ?? i;
    return { index: Number(label), R: Array.from(c.R).flat(), t: Array.from(c.t) };
  });
  // The app moves the finished splat so that the object is upright and centred. The cameras have to follow.
  const move = file.transform;
  if (move) {
    const Q = quaternionToMatrix(move.quaternion ?? [0, 0, 0, 1]), s = move.scale ?? 1, d = move.translate ?? [0, 0, 0];
    cams = cams.map((c) => { const p = turn(Q, centre(c)).map((v, i) => v * s + d[i]), R = times(c.R, flip(Q)); return { ...c, R, t: turn(R, p).map((v) => -v) }; });
  }
  return cams;
}

/** The size change, rotation and shift that best carry points `from` onto `to` (Horn's method). */
function fit(from, to) {
  const mean = (list) => [0, 1, 2].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);
  const a = mean(from), b = mean(to), S = Array(9).fill(0);
  let spreadA = 0, spreadB = 0;
  from.forEach((p, i) => {
    const u = p.map((v, k) => v - a[k]), w = to[i].map((v, k) => v - b[k]);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r * 3 + c] += u[r] * w[c];
    spreadA += u[0] ** 2 + u[1] ** 2 + u[2] ** 2;
    spreadB += w[0] ** 2 + w[1] ** 2 + w[2] ** 2;
  });
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  const [w, x, y, z] = largestDirection(N), R = quaternionToMatrix([x, y, z, w]);
  const scale = Math.sqrt(spreadB / spreadA), moved = turn(R, a);
  return { scale, R, t: b.map((v, k) => v - scale * moved[k]) };
}

/** The eigenvector of a symmetric 4 x 4 matrix with the largest eigenvalue (Jacobi rotations). */
function largestDirection(A) {
  A = A.map((r) => [...r]);
  const V = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => +(i === j)));
  for (let round = 0; round < 60; round++) for (let p = 0; p < 3; p++) for (let q = p + 1; q < 4; q++) {
    if (Math.abs(A[p][q]) < 1e-18) continue;
    const h = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(h), s = Math.sin(h);
    for (let k = 0; k < 4; k++) { const u = A[k][p], v = A[k][q]; A[k][p] = c * u - s * v; A[k][q] = s * u + c * v; }
    for (let k = 0; k < 4; k++) { const u = A[p][k], v = A[q][k]; A[p][k] = c * u - s * v; A[q][k] = s * u + c * v; }
    for (let k = 0; k < 4; k++) { const u = V[k][p], v = V[k][q]; V[k][p] = c * u - s * v; V[k][q] = s * u + c * v; }
  }
  const best = [0, 1, 2, 3].reduce((a, b) => (A[b][b] > A[a][a] ? b : a));
  return V.map((row) => row[best]);
}

const CLOSE = 0.05, STRAIGHT = 8;

/**
 * Finds the move from solver space to truth space, trusting the largest group
 * of cameras that agree. `move` carries x to scale * R x + t. Every camera also
 * gets its error after that move: degrees, and share of its distance to the object.
 */
export function align(solved, truthFrames) {
  const truthByNumber = new Map(truthFrames.map((f, i) => [f.file ? Number(f.file.match(/(\d+)/)[1]) : i, f]));
  const pairs = solved.filter((c) => truthByNumber.has(c.index)).map((c) => {
    const f = truthByNumber.get(c.index), to = centre(f);
    return { index: c.index, from: centre(c), to, R: c.R, truthR: f.R, spin: times(flip(f.R), c.R), distance: Math.hypot(...to), seg: f.seg };
  });
  if (pairs.length < 3) throw new Error(`Only ${pairs.length} cameras match pictures of this set`);
  const errors = (move) => pairs.map((p) => {
    const at = turn(move.R, p.from).map((v, k) => v * move.scale + move.t[k]);
    return { position: away(at, p.to) / p.distance, degrees: angle(p.spin, move.R) };
  });
  const agree = (list) => list.map((e) => e.position < CLOSE && e.degrees < STRAIGHT);
  const count = (flags) => flags.filter(Boolean).length;

  let best = null;
  for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
    const a = pairs[i], b = pairs[j], apart = away(a.to, b.to);
    if (apart < 0.25 * a.distance || angle(a.spin, b.spin) > STRAIGHT) continue;
    const scale = apart / away(a.from, b.from);
    if (!Number.isFinite(scale)) continue;
    const move = { scale, R: a.spin, t: a.to.map((v, k) => v - scale * turn(a.spin, a.from)[k]) };
    const list = errors(move), n = count(agree(list)), off = list.reduce((s, e) => s + Math.min(CLOSE, e.position), 0);
    if (!best || n > best.n || (n === best.n && off < best.off)) best = { move, n, off };
  }
  if (!best || best.n < 3) throw new Error('No three cameras agree on how the solve fits the truth. The camera positions are wrong, or belong to another set.');

  let { move } = best, group = agree(errors(move));
  for (let round = 0; round < 12; round++) {
    // Points ahead of and beside each camera let its direction count too, not only its place.
    const from = [], to = [];
    pairs.forEach((p, i) => {
      if (!group[i]) return;
      from.push(p.from);
      to.push(p.to);
      for (let axis = 0; axis < 3; axis++) for (const sign of [-0.5, 0.5]) {
        from.push(p.from.map((v, k) => v + (sign * p.distance * p.R[axis * 3 + k]) / move.scale));
        to.push(p.to.map((v, k) => v + sign * p.distance * p.truthR[axis * 3 + k]));
      }
    });
    move = fit(from, to);
    const next = agree(errors(move));
    if (count(next) < 3) break;
    group = next;
  }
  const list = errors(move);
  return { move, cameras: pairs.map((p, i) => ({ index: p.index, seg: p.seg, degrees: list[i].degrees, position: list[i].position, agrees: group[i] })), missing: truthByNumber.size - pairs.length };
}

export const middle = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];
