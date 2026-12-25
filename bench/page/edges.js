// How well a splat keeps clear-cut edges: across every edge of the true object
// lies a strip, in which its picture and the splat's are compared. Plain
// functions, without three.js, so that tests can use them.

/** Metres between the places along an edge, and how much of its ends is left out, because corners belong to three edges. */
const EVERY = 0.001, ENDS = 0.005;
/** Metres to either side of the edge that are compared, and that the strip is slid at most. */
const BESIDE = 0.0025, SLIDE = 0.0025;
/** Both sides of an edge seen more slanted than this cosine show nothing of it. */
const SLANTED = 0.15;
/** A strip with less contrast than this (standard deviation, 0 to 1) does not tell where the edge is. */
const PLAIN = 0.04;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Places on the edges of an object of this half size around 0: where, which way the edge runs, and which way the sides beside it face. Null for things without such edges. */
export function edgePlaces(name, half) {
  if (name === 'can') return [-1, 1].flatMap((s) => Array.from({ length: Math.round((2 * Math.PI * half[0]) / EVERY) }, (_, i, all = Math.round((2 * Math.PI * half[0]) / EVERY)) => {
    const a = (i / all) * 2 * Math.PI, c = Math.cos(a), d = Math.sin(a);
    return { at: [c * half[0], s * half[1], d * half[0]], along: [-d, 0, c], sides: [[c, 0, d], [0, s, 0]] };
  }));
  if (name !== 'cube' && name !== 'box') return null;
  const places = [];
  for (let k = 0; k < 3; k++) for (const p of [-1, 1]) for (const q of [-1, 1]) {
    const a = (k + 1) % 3, b = (k + 2) % 3, axis = (i, v) => [0, 1, 2].map((j) => (j === i ? v : 0));
    for (let v = ENDS - half[k]; v <= half[k] - ENDS; v += EVERY) {
      const at = axis(k, v);
      at[a] = p * half[a];
      at[b] = q * half[b];
      places.push({ at, along: axis(k, 1), sides: [axis(a, p), axis(b, q)] });
    }
  }
  return places;
}

/** The mean of a strip's channel `c` and its spread around it. */
function channel(strip, c) {
  let sum = 0, squares = 0;
  for (let i = c; i < strip.length; i += 3) { sum += strip[i]; squares += strip[i] ** 2; }
  const n = strip.length / 3;
  return { mean: sum / n, spread: Math.max(0, squares / n - (sum / n) ** 2) };
}
const contrastOf = (strip) => [0, 1, 2].reduce((s, c) => s + channel(strip, c).spread / 3, 0);

/** What is left of the wanted pattern once the other strip is made as bright and as strong in every channel. So a wrong colour does not pass for a wrong place. */
function unlike(wanted, strip) {
  let left = 0;
  for (let c = 0; c < 3; c++) {
    const a = channel(wanted, c), b = channel(strip, c), n = wanted.length / 3;
    let both = 0;
    for (let i = c; i < wanted.length; i += 3) both += ((wanted[i] - a.mean) * (strip[i] - b.mean)) / n;
    left += a.spread - (both > 0 && b.spread > 1e-9 ? both ** 2 / b.spread : 0);
  }
  return left;
}

/** Compares one true picture with the splat's, both as `{ rgb }`. Gives one entry for every place that shows. */
export function compareEdges(places, { R, t, f, width, height, cx = width / 2, cy = height / 2 }, truth, result, gain) {
  const project = (p) => {
    const z = R[6] * p[0] + R[7] * p[1] + R[8] * p[2] + t[2];
    return [(f * (R[0] * p[0] + R[1] * p[1] + R[2] * p[2] + t[0])) / z + cx, (f * (R[3] * p[0] + R[4] * p[1] + R[5] * p[2] + t[1])) / z + cy, z];
  };
  const from = [0, 1, 2].map((k) => -(R[k] * t[0] + R[3 + k] * t[1] + R[6 + k] * t[2]));
  const at = ({ rgb }, x, y, c) => {
    const u = Math.max(0, Math.min(width - 1.001, x - 0.5)), v = Math.max(0, Math.min(height - 1.001, y - 0.5)), a = Math.floor(u), b = Math.floor(v), i = (b * width + a) * 3 + c, down = width * 3;
    return (rgb[i] * (1 - u + a) + rgb[i + 3] * (u - a)) * (1 - v + b) + (rgb[i + down] * (1 - u + a) + rgb[i + down + 3] * (u - a)) * (v - b);
  };
  const out = [];
  for (const { at: p, along, sides } of places) {
    const way = minus(from, p), away = Math.hypot(...way);
    // All these objects bulge outwards everywhere, so a side that faces the camera shows.
    if (Math.max(...sides.map((side) => dot(side, way) / away)) < SLANTED) continue;
    const [x, y, z] = project(p), [x1, y1] = project(p.map((v, k) => v + along[k] * EVERY)), long = Math.hypot(x1 - x, y1 - y), pixels = f / z;
    if (long < 0.3 * EVERY * pixels) continue; // Seen from its end.
    const nx = -(y1 - y) / long, ny = (x1 - x) / long, wide = Math.round(BESIDE * pixels), slide = Math.round(SLIDE * pixels * 2);
    const strip = (picture, by, scale) => { const s = []; for (let r = -wide; r <= wide; r++) for (let c = 0; c < 3; c++) s.push(Math.min(1, at(picture, x + nx * (r + by), y + ny * (r + by), c) * scale[c])); return s; };
    const wanted = strip(truth, 0, [1, 1, 1]);
    const now = strip(result, 0, gain);
    let squared = 0;
    for (let i = 0; i < now.length; i++) squared += (now[i] - wanted[i]) ** 2 / now.length;
    let off = null;
    if (Math.sqrt(contrastOf(wanted)) >= PLAIN) {
      let best = unlike(wanted, now);
      off = 0;
      for (let s = 1; s <= slide; s++) for (const by of [s / 2, -s / 2]) { const e = unlike(wanted, strip(result, by, gain)); if (e < best - 1e-9) { best = e; off = Math.abs(by) / pixels; } }
    }
    out.push({ squared, off });
  }
  return out;
}

/** `colour`: typical error beside the edges, 0 to 255. `off`: how far off they lie on average, `far`: the worst tenth, both in millimetres. */
export function summariseEdges(views) {
  const all = views.flat(), offs = all.flatMap(({ off }) => (off === null ? [] : [off * 1000])).sort((a, b) => a - b);
  if (!all.length || !offs.length) return null;
  return { places: all.length, colour: Math.sqrt(all.reduce((s, v) => s + v.squared, 0) / all.length) * 255, off: offs.reduce((s, v) => s + v, 0) / offs.length, far: offs[Math.floor(offs.length * 0.9)] };
}
