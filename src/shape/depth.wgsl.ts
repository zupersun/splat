// The graphics chip's part of measuring depth. For a few pictures at a time:
// `compare` slides every pixel through many distances and notes how well its
// surroundings match the neighbouring pictures there; `settle` runs across the
// picture in eight directions so that plain areas follow their surroundings
// (semi-global matching, Hirschmuller 2008); `choose` takes the best distance.

/** Neighbouring pictures one picture is compared with, at most. */
export const NEIGHBOURS = 6;
/** Distances tried, at most. */
export const MAX_DISTANCES = 128;
/**
 * Pictures at a time, at most. Running across a picture is one long row of small steps, which leaves most of the chip
 * idle, so these share it. Not more: each takes 24 MB, and iPhones give up on a graphics chip with a long queue.
 */
export const AT_ONCE = 3;

export const DEPTH_SHADER = /* wgsl */ `
struct Neighbour { row0: vec4f, row1: vec4f, row2: vec4f, lens: vec4f }; // lens: f, cx, cy, layer
struct Job {
  size: vec4u,      // pixels a side, distances, neighbours, cubes a side
  near: f32, far: f32, jump: f32, bend: f32,
  lens: vec4f,      // f, cx, cy, layer
  origin: vec4f,    // corner of the grid, size of a cube
  room0: vec4f, room1: vec4f, room2: vec4f, // from this camera to the room
  neighbours: array<Neighbour, ${NEIGHBOURS}>,
};
@group(0) @binding(0) var<uniform> jobs: array<Job, ${AT_ONCE}>;
@group(0) @binding(1) var pictures: texture_2d_array<f32>;
@group(0) @binding(2) var smooth_: sampler;
@group(0) @binding(3) var<storage, read_write> cost: array<f32>;
@group(0) @binding(4) var<storage, read_write> total: array<f32>;
@group(0) @binding(5) var<storage, read_write> result: array<vec2f>;
@group(0) @binding(6) var<storage, read> allowed: array<u32>;
struct Direction { step: vec4i };
@group(1) @binding(0) var<uniform> direction: Direction;

var<private> which: u32;   // of the pictures at hand

const REACH = 3;           // the patch is 7 by 7
const PATCH = 49;
const NOISE = 4e-5;        // patches with less contrast than this look the same everywhere
const OUTSIDE = 1.2;       // cost where the outlines rule the object out
const UNSEEN = 0.9;        // cost where no neighbour can see it

fn distanceAt(i: f32) -> f32 {
  let a = 1.0 / jobs[which].near; let b = 1.0 / jobs[which].far;
  return 1.0 / (a + (b - a) * i / (f32(jobs[which].size.y) - 1.0));
}
fn isAllowed(p: vec3f) -> bool {
  let X = vec3f(dot(jobs[which].room0.xyz, p) + jobs[which].room0.w, dot(jobs[which].room1.xyz, p) + jobs[which].room1.w, dot(jobs[which].room2.xyz, p) + jobs[which].room2.w);
  let c = vec3i(floor((X - jobs[which].origin.xyz) / jobs[which].origin.w)); let n = i32(jobs[which].size.w);
  if (any(c < vec3i(0)) || any(c >= vec3i(n))) { return false; }
  let k = u32((c.z * n + c.y) * n + c.x);
  return ((allowed[k >> 5u] >> (k & 31u)) & 1u) == 1u;
}
// where the numbers of a pixel are, among those of all pictures at hand
fn placeOf(q: vec2u) -> u32 { let size = jobs[which].size.x; return (which * size + q.y) * size + q.x; }
fn onObject(outline: f32) -> f32 { return smoothstep(0.3, 0.7, outline); }
fn gray(c: vec4f) -> f32 { return c.r * 0.3 + c.g * 0.5 + c.b * 0.2; }
fn ray(q: vec2f) -> vec3f { return vec3f((q.x - jobs[which].lens.y) / jobs[which].lens.x, (q.y - jobs[which].lens.z) / jobs[which].lens.x, 1.0); }

@compute @workgroup_size(8, 8) fn compare(@builtin(global_invocation_id) id: vec3u) {
  which = id.z;
  let size = jobs[which].size.x; let distances = jobs[which].size.y;
  if (id.x >= size || id.y >= size) { return; }
  let base = placeOf(id.xy) * distances; let side = f32(size); let layer = i32(jobs[which].lens.w);
  let middle = textureLoad(pictures, vec2i(id.xy), layer, 0);
  if (middle.a < 0.5) { return; } // nobody looks at what is beside the object

  // the patch around this pixel; pixels of another colour count less
  var at: array<vec2f, PATCH>; var weight: array<f32, PATCH>; var value: array<f32, PATCH>;
  var sum = 0.0; var mean = 0.0; var k = 0;
  for (var y = -REACH; y <= REACH; y++) { for (var x = -REACH; x <= REACH; x++) {
    let q = vec2f(id.xy) + 0.5 + vec2f(f32(x), f32(y));
    let c = textureSampleLevel(pictures, smooth_, q / side, layer, 0.0); let off = c.rgb - middle.rgb;
    let w = exp(-dot(off, off) * 12.0 - f32(x * x + y * y) * 0.06) * onObject(c.a);
    at[k] = q; weight[k] = w; value[k] = gray(c); sum += w; mean += w * value[k]; k++;
  } }
  mean /= sum; var spread = 0.0;
  for (k = 0; k < PATCH; k++) { value[k] -= mean; spread += weight[k] * value[k] * value[k]; }
  spread /= sum;

  for (var d = 0u; d < distances; d++) {
    total[base + d] = 0.0;
    let z = distanceAt(f32(d));
    if (!isAllowed(ray(vec2f(id.xy) + 0.5) * z)) { cost[base + d] = OUTSIDE; continue; }
    var best = vec3f(9.0); // the three neighbours that match best
    for (var j = 0; j < i32(jobs[which].size.z); j++) {
      let n = jobs[which].neighbours[j]; var m = 0.0; var s = 0.0; var both = 0.0; var own = 0.0; var seen = 0.0; var hidden = false;
      for (k = 0; k < PATCH; k++) {
        if (weight[k] < 0.02) { continue; }
        let r = ray(at[k]) * z;
        let p = vec3f(dot(n.row0.xyz, r) + n.row0.w, dot(n.row1.xyz, r) + n.row1.w, dot(n.row2.xyz, r) + n.row2.w);
        let q = vec2f(n.lens.x * p.x / p.z + n.lens.y, n.lens.x * p.y / p.z + n.lens.z);
        let c = textureSampleLevel(pictures, smooth_, q / side, i32(n.lens.w), 0.0);
        if (k == PATCH / 2 && (c.a < 0.5 || any(q < vec2f(0)) || any(q > vec2f(side)))) { hidden = true; break; }
        let v = gray(c); let w = weight[k] * onObject(c.a);
        seen += w; m += w * v; s += w * v * v; both += w * v * value[k]; own += w * value[k];
      }
      if (hidden || seen < sum * 0.4) { continue; }
      m /= seen; s = max(s / seen - m * m, 0.0);
      let alike = (both / seen - m * own / seen) / sqrt((spread + NOISE) * (s + NOISE));
      let c = (1.0 - alike) * 0.5;
      if (c < best.x) { best = vec3f(c, best.xy); } else if (c < best.y) { best = vec3f(best.x, c, best.y); } else if (c < best.z) { best.z = c; }
    }
    if (best.x > 8.0) { cost[base + d] = UNSEEN; }
    else if (best.y > 8.0) { cost[base + d] = best.x * 0.5 + 0.35; }
    else if (best.z > 8.0) { cost[base + d] = (best.x + best.y) * 0.5; }
    else { cost[base + d] = (best.x + best.y + best.z) / 3.0; }
  }
}

@compute @workgroup_size(16) fn settle(@builtin(global_invocation_id) id: vec3u) {
  which = id.z;
  let size = i32(jobs[which].size.x); let distances = i32(jobs[which].size.y); let line = i32(id.x); let step = direction.step.xy;
  if (line >= 2 * size) { return; }
  // lines start on two edges of the picture
  var p: vec2i;
  if (line < size) {
    if (step.y == 0) { return; }
    p = vec2i(line, select(0, size - 1, step.y < 0));
  } else {
    if (step.x == 0) { return; }
    let q = line - size;
    if (step.y != 0 && q == select(0, size - 1, step.y < 0)) { return; }
    p = vec2i(select(0, size - 1, step.x < 0), q);
  }
  var here: array<f32, ${MAX_DISTANCES}>; var before: array<f32, ${MAX_DISTANCES}>;
  let bend = jobs[which].bend; let edge = jobs[which].jump;
  var low = 0.0; var first = true; var colour = vec3f(0);
  loop {
    if (p.x < 0 || p.y < 0 || p.x >= size || p.y >= size) { break; }
    let base = i32(placeOf(vec2u(p))) * distances; let c = textureLoad(pictures, p, i32(jobs[which].lens.w), 0);
    if (c.a < 0.5) { first = true; p += step; continue; }
    let off = c.rgb - colour; let jump = max(bend * 1.5, edge * exp(-dot(off, off) * 60.0)); // an edge in colour may be an edge in depth
    var next = 1e9;
    for (var d = 0; d < distances; d++) {
      var v = cost[base + d];
      if (!first) {
        var m = min(before[d], low + jump);
        if (d > 0) { m = min(m, before[d - 1] + bend); }
        if (d < distances - 1) { m = min(m, before[d + 1] + bend); }
        if (d > 1) { m = min(m, before[d - 2] + bend * 2.2); }
        if (d < distances - 2) { m = min(m, before[d + 2] + bend * 2.2); }
        v += m - low;
      }
      here[d] = v; next = min(next, v);
    }
    for (var d = 0; d < distances; d++) { before[d] = here[d]; total[base + d] += here[d]; }
    low = next; first = false; colour = c.rgb; p += step;
  }
}

@compute @workgroup_size(8, 8) fn choose(@builtin(global_invocation_id) id: vec3u) {
  which = id.z;
  let size = jobs[which].size.x; let distances = jobs[which].size.y;
  if (id.x >= size || id.y >= size) { return; }
  let to = placeOf(id.xy); let base = to * distances;
  if (textureLoad(pictures, vec2i(id.xy), i32(jobs[which].lens.w), 0).a < 0.5) { result[to] = vec2f(0); return; }
  var best = 0u; var low = 1e9;
  for (var d = 0u; d < distances; d++) { if (total[base + d] < low) { low = total[base + d]; best = d; } }
  var other = 1e9; // the best answer at a clearly different distance
  for (var d = 0u; d < distances; d++) { if (abs(i32(d) - i32(best)) > 5) { other = min(other, total[base + d]); } }
  var x = f32(best);
  if (best > 0u && best < distances - 1u) {
    let a = total[base + best - 1u]; let b = total[base + best + 1u]; let q = a + b - 2.0 * low;
    if (q > 1e-6) { x += clamp((a - b) * 0.5 / q, -0.5, 0.5); }
  }
  result[to] = vec2f(distanceAt(x), clamp((other - low) / 8.0, 0.0, 1.0));
}
`;
