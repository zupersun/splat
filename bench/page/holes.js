// Finds dents, holes and swellings by holding the surface of a splat against the
// true one. Outlines cannot show them: a can with a hole in its side has the same
// outline as one without. Plain functions, without three.js, so that tests can use them.

/** Places on the true surface that are looked at. */
const PLACES = 40_000;
/** Directions from all around, to tell what can be seen from outside at all. */
const AROUND = 80;
/** Pictures of the true surface are this many pixels wide. */
const PIXELS = 320;
/** A picture shows a place when it lies this close behind the front, in object sizes, and is not seen more slanted than this cosine. */
const BEHIND = 0.006, SLANTED = 0.2;
/** Fewer pictures than this cannot measure a place. */
const ENOUGH = 3;
/** The splat is looked for this far outside and inside of the true surface, and this close to the line, in object sizes (the longest side). */
const OUT = 0.05, IN = 0.25, BESIDE = 0.006;
/** What faces away further than this cosine from the true surface is another part of the object. */
const SAME_SIDE = 0.5;
/** In object sizes: from here on it is a dent, a hole, or swollen. A hundredth is about what the eye notices on something smooth. */
const DENT = 0.01, HOLE = 0.04, SWOLLEN = 0.01;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };

/** Directions spread evenly over a ball. */
const directions = (count) => Array.from({ length: count }, (_, i) => {
  const y = 1 - (2 * i + 1) / count, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});

/**
 * Two kinds of eyes: a camera of the scan, zoomed in on the object, and one infinitely far away. Both give u, v
 * and depth. Across a flat triangle, depth changes evenly for the far one, but one over depth for a camera.
 */
export function cameraEye({ R, t, f }, radius) {
  const away = Math.hypot(...t), zoom = (PIXELS * 0.48 * away) / (f * radius * 1.1);
  const x0 = t[0] / t[2], y0 = t[1] / t[2];
  const from = [0, 1, 2].map((k) => -(R[k] * t[0] + R[3 + k] * t[1] + R[6 + k] * t[2]));
  return {
    even: (z) => 1 / z,
    see: (p, out) => {
      const z = R[6] * p[0] + R[7] * p[1] + R[8] * p[2] + t[2];
      out[0] = ((R[0] * p[0] + R[1] * p[1] + R[2] * p[2] + t[0]) / z - x0) * f * zoom + PIXELS / 2;
      out[1] = ((R[3] * p[0] + R[4] * p[1] + R[5] * p[2] + t[1]) / z - y0) * f * zoom + PIXELS / 2;
      out[2] = z;
    },
    towards: (p) => unit(minus(from, p)),
  };
}
function farEye(way, radius) {
  const a = unit(cross(way, Math.abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = cross(way, a), k = (PIXELS * 0.48) / radius;
  return { even: (z) => z, see: (p, out) => { out[0] = dot(p, a) * k + PIXELS / 2; out[1] = dot(p, b) * k + PIXELS / 2; out[2] = -dot(p, way); }, towards: () => way };
}

/** The distance of the front in every pixel. `triangles` holds nine numbers for each. */
export function front(triangles, eye) {
  const depth = new Float32Array(PIXELS * PIXELS).fill(Infinity), c = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  for (let i = 0; i < triangles.length; i += 9) {
    for (let k = 0; k < 3; k++) eye.see(triangles.subarray(i + 3 * k, i + 3 * k + 3), c[k]);
    const [p, q, r] = c, area = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(p[0], q[0], r[0]) - 0.5)), x1 = Math.min(PIXELS - 1, Math.floor(Math.max(p[0], q[0], r[0]) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(p[1], q[1], r[1]) - 0.5)), y1 = Math.min(PIXELS - 1, Math.floor(Math.max(p[1], q[1], r[1]) - 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = x + 0.5, v = y + 0.5;
      const b = ((u - p[0]) * (r[1] - p[1]) - (v - p[1]) * (r[0] - p[0])) / area, g = ((q[0] - p[0]) * (v - p[1]) - (q[1] - p[1]) * (u - p[0])) / area;
      if (b < 0 || g < 0 || b + g > 1) continue;
      const e = eye.even(p[2]), z = eye.even(e + b * (eye.even(q[2]) - e) + g * (eye.even(r[2]) - e));
      if (z < depth[y * PIXELS + x]) depth[y * PIXELS + x] = z;
    }
  }
  return depth;
}

/**
 * Places spread evenly over what can be seen of the true surface, which way it faces there, and
 * whether the scan filmed it. `cameras` are the scan's, without those where a hand hides the object.
 */
export function placesOn(triangles, cameras, count = PLACES) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  let radius = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], triangles[i + k]); high[k] = Math.max(high[k], triangles[i + k]); }
    radius = Math.max(radius, Math.hypot(triangles[i], triangles[i + 1], triangles[i + 2]));
  }
  const size = Math.max(...minus(high, low));
  const at = [], facing = [];
  let total = 0;
  const corners = (i) => [0, 3, 6].map((k) => [triangles[i + k], triangles[i + k + 1], triangles[i + k + 2]]);
  const areaOf = (i) => { const [a, b, c] = corners(i); return Math.hypot(...cross(minus(b, a), minus(c, a))) / 2; };
  for (let i = 0; i < triangles.length; i += 9) total += areaOf(i);
  // One place for every equal share of the area, wherever in the triangle a fixed pattern puts it.
  let owed = 0, n = 0;
  for (let i = 0; i < triangles.length; i += 9) {
    owed += (areaOf(i) / total) * count;
    for (; owed >= 1; owed--) {
      const [a, b, c] = corners(i), s = Math.sqrt((n * 0.7548776662) % 1), r = (n * 0.5698402909) % 1;
      n++;
      at.push([0, 1, 2].map((k) => a[k] * (1 - s) + b[k] * s * (1 - r) + c[k] * s * r));
      facing.push(unit(cross(minus(b, a), minus(c, a))));
    }
  }
  const shows = (eye) => {
    const depth = front(triangles, eye), q = new Float64Array(3);
    return at.map((p, i) => {
      eye.see(p, q);
      const u = Math.floor(q[0]), v = Math.floor(q[1]);
      if (u < 0 || v < 0 || u >= PIXELS || v >= PIXELS || !(q[2] < depth[v * PIXELS + u] + size * BEHIND)) return 0;
      return dot(facing[i], eye.towards(p));
    });
  };
  // Walls made of a single sheet have no outside of their own. It is where they are seen from.
  const side = new Float64Array(at.length), filmed = new Uint8Array(at.length);
  const looks = directions(AROUND).map((way) => shows(farEye(way, radius)));
  for (const look of looks) look.forEach((c, i) => { side[i] += c; });
  const seen = at.map((_, i) => Math.abs(side[i]) > SLANTED);
  for (const camera of cameras) shows(cameraEye(camera, radius)).forEach((c, i) => { if (c * Math.sign(side[i]) > SLANTED) filmed[i]++; });
  const kept = at.map((_, i) => i).filter((i) => seen[i]);
  return { size, radius, looks: looks.map((look) => Uint8Array.from(kept, (i) => (look[i] ? 1 : 0))), at: kept.map((i) => at[i]), facing: kept.map((i) => facing[i].map((v) => v * Math.sign(side[i]))), filmed: kept.map((i) => filmed[i] >= ENOUGH) };
}

/**
 * For every place, how far the splat's surface lies outside (above zero) or inside the true one,
 * in object sizes, or NaN where there is none. `splats` has `at` and `facing`, three numbers each.
 */
export function offsets({ size, at, facing }, splats) {
  const cell = size * BESIDE, cells = new Map(), keyOf = (x, y, z) => (x * 4096 + y) * 4096 + z;
  for (let i = 0; i < splats.at.length; i += 3) {
    const key = keyOf(...[0, 1, 2].map((k) => Math.floor(splats.at[i + k] / cell) + 2048));
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  /** In a groove or on a narrow bevel nothing faces the same way, but the splat is there. */
  const isNear = (p) => {
    const [x, y, z] = p.map((v) => Math.floor(v / cell) + 2048);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
      for (const i of cells.get(keyOf(x + a, y + b, z + c)) ?? []) if (Math.hypot(splats.at[i] - p[0], splats.at[i + 1] - p[1], splats.at[i + 2] - p[2]) < DENT * size) return true;
    }
    return false;
  };
  return at.map((p, n) => {
    const f = facing[n], looked = new Set();
    let outermost = NaN;
    for (let s = OUT * size; s >= -IN * size; s -= cell) {
      if (s < outermost - 2 * cell) break; // Everything further in lies behind.
      const [x, y, z] = p.map((v, k) => Math.floor((v + f[k] * s) / cell) + 2048);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const key = keyOf(x + a, y + b, z + c);
        if (looked.has(key)) continue;
        looked.add(key);
        for (const i of cells.get(key) ?? []) {
          const d = [splats.at[i] - p[0], splats.at[i + 1] - p[1], splats.at[i + 2] - p[2]], along = dot(d, f);
          if (dot(d, d) - along * along > cell * cell || along > OUT * size || along < -IN * size) continue;
          const g = [splats.facing[i], splats.facing[i + 1], splats.facing[i + 2]], same = dot(f, g);
          if (same < SAME_SIDE) continue;
          // Where the line meets the plane of the splat.
          const where = dot(d, g) / same;
          if (!(where <= outermost)) outermost = where;
        }
      }
    }
    if (Number.isNaN(outermost) && isNear(p)) return 0;
    return outermost / size;
  });
}

/** Whether the splat hides a place from most sides that it should show to, as when the hollow of a mug is filled up. */
function covered({ size, radius, looks, at }, splats) {
  const hidden = new Uint16Array(at.length), shown = new Uint16Array(at.length), q = new Float64Array(3);
  directions(AROUND).forEach((way, s) => {
    const eye = farEye(way, radius), depth = new Float32Array(PIXELS * PIXELS).fill(Infinity);
    for (let i = 0; i < splats.at.length; i += 3) {
      eye.see([splats.at[i], splats.at[i + 1], splats.at[i + 2]], q);
      for (let v = Math.floor(q[1]) - 1; v <= q[1] + 1; v++) for (let u = Math.floor(q[0]) - 1; u <= q[0] + 1; u++) {
        if (u >= 0 && v >= 0 && u < PIXELS && v < PIXELS && q[2] < depth[v * PIXELS + u]) depth[v * PIXELS + u] = q[2];
      }
    }
    at.forEach((p, i) => {
      if (!looks[s][i]) return;
      eye.see(p, q);
      shown[i]++;
      if (depth[Math.floor(q[1]) * PIXELS + Math.floor(q[0])] < q[2] - HOLE * size) hidden[i]++;
    });
  });
  return Array.from(hidden, (n, i) => n > shown[i] / 2);
}

/** Shares of the filmed surface that are dented, a hole, swollen, and a hollow filled up; how deep the worst hundredth lies, and the share of all of it that is open. */
export function summarise(places, splats) {
  const { filmed } = places, all = offsets(places, splats), hidden = covered(places, splats);
  const offsetsOf = all.map((v, i) => (hidden[i] && !(Math.abs(v) < HOLE) ? OUT : v));
  const measured = offsetsOf.filter((_, i) => filmed[i]), share = (list, is) => list.filter(is).length / Math.max(1, list.length);
  const deep = measured.map((v) => (Number.isNaN(v) ? IN : Math.max(0, -v))).sort((a, b) => a - b);
  return {
    dented: share(measured, (v) => !(v >= -DENT)),
    holes: share(measured, (v) => !(v >= -HOLE)),
    deepest: deep[Math.floor(deep.length * 0.99)] ?? 0,
    swollen: share(measured, (v) => v > SWOLLEN && v < OUT),
    filled: share(measured, (v) => v >= OUT),
    open: share(offsetsOf, (v) => Number.isNaN(v)),
  };
}
