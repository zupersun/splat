// How far away the object is at every pixel of every picture, found by
// comparing the picture with its neighbours. Runs on the graphics chip.

import { AT_ONCE, DEPTH_SHADER, MAX_DISTANCES, NEIGHBOURS } from './depth.wgsl';
import type { Grid } from '../grid';
import type { View } from '../shot';
import { chain, dot, normalize, positionOf, subtract, turn, undo, type Motion, type Vec3 } from '../vec';

export interface DepthMap {
  view: View;
  /** Along the camera's z. 0 beside the object. */
  depth: Float32Array;
  /** 0 when other distances fitted just as well, as on plain areas. */
  clear: Float32Array;
  /** How many neighbouring pictures measured the same place. */
  agree: Uint8Array;
  /** Its camera may be a little off, so it only says what others do not. */
  loose?: boolean;
  /** Pictures with the same number were taken while the object lay in the same way. */
  round?: number;
}

const DISTANCES = 80;
/** Neighbours are looked for this far around the object, in degrees, and best at IDEAL. */
const NEAREST = 5;
const IDEAL = 14;
const FARTHEST = 40;
/** Two neighbours closer together than this say the same thing. */
const TOO_ALIKE = 4;
/** Another resting position has other light on the object, which is worth this many degrees. */
const OTHER_LIGHT = 12;
/** Cost of a small and of a large step in depth between two pixels. */
const BEND = 0.03;
const JUMP = 0.6;
/** Two depths this close together, in reaches, are the same place. */
const SAME = 0.03;
/** Bytes of the Job struct, of which there is one for each of the pictures measured at once. */
const JOB_BYTES = 112 + NEIGHBOURS * 64;

/** Depths that were measured before, by number of the picture. */
export type Measured = Map<number, { map: DepthMap; /** The pictures it was compared with, and their cameras as seen from it. */ beside: { picture: number; step: Motion }[] }>;

/**
 * The pictures that a depth was compared with, as places in `pictures`, if it still holds: none of them moved against
 * it, so it does not matter that the object as a whole did, and there is no better one by now: `best` has those that
 * would be chosen today.
 */
export function stillHolds(measured: Measured, pictures: number[], views: View[], i: number, best: number[]): number[] | null {
  const before = measured.get(pictures[i]);
  if (!before || before.beside.length < best.length || best.some((j) => !measured.has(pictures[j]))) return null;
  const { camera, size } = views[i];
  const old = before.map.view;
  if (old.size !== size || old.camera.f !== camera.f || old.camera.cx !== camera.cx || old.camera.cy !== camera.cy) return null;
  const from = undo(camera);
  const beside = before.beside.map(({ picture, step }) => {
    const j = pictures.indexOf(picture);
    if (j < 0) return -1;
    const now = chain(views[j].camera, from);
    const moved = Math.max(...now.R.map((v, k) => Math.abs(v - step.R[k])), Math.hypot(...subtract(now.t, step.t)) / Math.hypot(...camera.t));
    return moved < UNMOVED ? j : -1;
  });
  return beside.includes(-1) ? null : beside;
}
/** Share of a picture's depths that may lie where the object cannot be, by finer outlines or those of new pictures. Mostly it is under 0.01, and where it was 0.04 to 0.16 the surface got worse. */
const OUTSIDE = 0.03;
/** Other work fills this share of the time that the graphics chip needs, so that the chip never waits for it. */
const BUSY = 0.5;
/** What rounding may do to a camera. */
const UNMOVED = 1e-4;

/** `groups` says which resting position each view belongs to. What is `measured` is not measured again, and what is new is added there. Gives nothing once `isWanted` says no, which it is asked after every few pictures. `meanwhile` is called again and again while the graphics chip is busy, for as long as it says that there is more to do. Each time must take less than one picture. */
export async function measureDepths(
  device: GPUDevice,
  views: View[],
  groups: number[],
  { centre, reach }: { centre: Vec3; reach: number },
  grid: Grid,
  neighbours: number,
  isWanted: () => boolean = () => true,
  { pictures: named, measured, log, meanwhile }: { pictures: number[]; measured: Measured; log?: (line: string) => void; meanwhile?: () => boolean } = { pictures: views.map((_, i) => i), measured: new Map() },
): Promise<DepthMap[]> {
  const { size } = views[0];
  const chosen = chooseNeighbours(views, groups, centre, neighbours);
  const held = views.map((view, i) => {
    const beside = stillHolds(measured, named, views, i, chosen[i]);
    return beside && shareOutside(measured.get(named[i])!.map.depth, view, grid) < OUTSIDE ? beside : null;
  });
  held.forEach((beside, i) => { if (beside) chosen[i] = beside; });
  const missing = views.flatMap((_, i) => (held[i] ? [] : [i]));
  log?.(`depths of ${missing.length} of ${views.length} pictures to measure`);
  const finish = (fresh: Map<number, DepthMap>) => {
    const maps = views.map((view, i): DepthMap => {
      const { depth, clear } = fresh.get(i) ?? measured.get(named[i])!.map;
      return { view, depth, clear, agree: new Uint8Array(size * size) };
    });
    maps.forEach((map, i) => { if (!held[i]) measured.set(named[i], { map, beside: chosen[i].map((j) => ({ picture: named[j], step: chain(views[j].camera, undo(views[i].camera)) })) }); });
    countAgreement(maps, chosen, reach * SAME);
    return maps;
  };
  if (!missing.length) return finish(new Map());
  const owned: { destroy(): void }[] = [];
  const buffer = (bytes: number, usage: number) => {
    const made = device.createBuffer({ size: bytes, usage });
    owned.push(made);
    return made;
  };
  // Otherwise a phone without enough graphics memory would answer with zeros, and that would pass for a depth.
  const watched = ['validation', 'out-of-memory'] as const;
  for (const kind of watched) device.pushErrorScope(kind);
  try {
    const { STORAGE, COPY_DST, COPY_SRC, UNIFORM, MAP_READ } = GPUBufferUsage;
    const pictures = device.createTexture({
      size: [size, size, Math.max(2, views.length)],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    owned.push(pictures);
    views.forEach((view, i) => {
      device.queue.writeTexture({ texture: pictures, origin: [0, 0, i] }, bytesOf(view), { bytesPerRow: size * 4, rowsPerImage: size }, [size, size, 1]);
    });
    const cells = size * size * DISTANCES * Math.min(AT_ONCE, missing.length);
    const [cost, total] = [buffer(cells * 4, STORAGE), buffer(cells * 4, STORAGE)];
    const result = buffer(size * size * 8 * AT_ONCE, STORAGE | COPY_SRC);
    const read = buffer(size * size * 8 * missing.length, COPY_DST | MAP_READ);
    const bits = new Uint32Array(Math.ceil(grid.allowed.length / 32));
    grid.allowed.forEach((v, i) => { if (v) bits[i >> 5] |= 1 << (i & 31); });
    const allowed = buffer(bits.byteLength, STORAGE | COPY_DST);
    device.queue.writeBuffer(allowed, 0, bits);
    const jobs = buffer(JOB_BYTES * AT_ONCE, UNIFORM | COPY_DST);
    const steps = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].map((step) => {
      const made = buffer(16, UNIFORM | COPY_DST);
      device.queue.writeBuffer(made, 0, new Int32Array([...step, 0, 0]));
      return made;
    });

    const { main, side, compare, settle, choose } = await programsOf(device);
    const group = device.createBindGroup({
      layout: main,
      entries: [
        { binding: 0, resource: { buffer: jobs } },
        { binding: 1, resource: pictures.createView({ dimension: '2d-array' }) },
        { binding: 2, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
        ...[cost, total, result, allowed].map((made, i) => ({ binding: i + 3, resource: { buffer: made } })),
      ],
    });
    const directions = steps.map((made) => device.createBindGroup({ layout: side, entries: [{ binding: 0, resource: { buffer: made } }] }));

    const tiles = Math.ceil(size / 8);
    /** How long the pictures before these took, in ms. */
    let took = 0;
    let hasMore = !!meanwhile;
    for (let from = 0; from < missing.length; from += AT_ONCE) {
      const some = missing.slice(from, from + AT_ONCE);
      some.forEach((i, n) => device.queue.writeBuffer(jobs, n * JOB_BYTES, describe(views, i, chosen[i], centre, reach, grid)));
      const pass = (work: (pass: GPUComputePassEncoder) => void, copy = false) => {
        const encoder = device.createCommandEncoder();
        const made = encoder.beginComputePass();
        made.setBindGroup(0, group);
        made.setBindGroup(1, directions[0]);
        work(made);
        made.end();
        if (copy) encoder.copyBufferToBuffer(result, 0, read, from * size * size * 8, some.length * size * size * 8);
        device.queue.submit([encoder.finish()]);
      };
      pass((p) => {
        p.setPipeline(compare);
        p.dispatchWorkgroups(tiles, tiles, some.length);
      });
      pass((p) => {
        p.setPipeline(settle);
        for (const direction of directions) {
          p.setBindGroup(1, direction);
          p.dispatchWorkgroups(Math.ceil((2 * size) / 16), 1, some.length);
        }
        p.setPipeline(choose);
        p.dispatchWorkgroups(tiles, tiles, some.length);
      }, true);
      // No more than these at a time: iPhones give up on a graphics chip with a long queue.
      const began = performance.now();
      const isMeasured = device.queue.onSubmittedWorkDone();
      for (let n = 0; hasMore && (took ? performance.now() - began < took * BUSY : n < some.length); n++) hasMore = meanwhile!();
      await isMeasured;
      took = performance.now() - began;
      if (!isWanted()) break;
    }
    for (const _ of watched) {
      const error = await device.popErrorScope();
      if (error) throw new Error(`Measuring depth failed: ${error.constructor.name} ${error.message}`);
    }
    if (!isWanted()) return [];
    await read.mapAsync(GPUMapMode.READ);
    const all = new Float32Array(read.getMappedRange());
    const fresh = new Map(missing.map((i, place) => {
      const depth = new Float32Array(size * size);
      const clear = new Float32Array(size * size);
      for (let q = 0, at = place * size * size * 2; q < size * size; q++, at += 2) {
        depth[q] = all[at];
        clear[q] = all[at + 1];
      }
      return [i, { view: views[i], depth, clear, agree: new Uint8Array(0) }] as const;
    }));
    read.unmap();
    return finish(fresh);
  } finally {
    for (const made of owned) made.destroy();
  }
}

/** Share of the depths in a picture that lie where the outlines do not allow the object, by what is known now. */
export function shareOutside(depth: Float32Array, { camera, size }: View, { side, cell, origin, allowed }: Grid): number {
  const { R, t } = undo(camera);
  let outside = 0;
  let all = 0;
  for (let q = 0; q < depth.length; q++) {
    const z = depth[q];
    if (!z) continue;
    all++;
    const x = (((q % size) + 0.5 - camera.cx) / camera.f) * z;
    const y = ((Math.floor(q / size) + 0.5 - camera.cy) / camera.f) * z;
    const [a, b, c] = [0, 1, 2].map((k) => Math.floor((R[k * 3] * x + R[k * 3 + 1] * y + R[k * 3 + 2] * z + t[k] - origin[k]) / cell));
    if (Math.min(a, b, c) < 0 || Math.max(a, b, c) >= side || !allowed[(c * side + b) * side + a]) outside++;
  }
  return all ? outside / all : 0;
}

type Programs = { main: GPUBindGroupLayout; side: GPUBindGroupLayout } & Record<'compare' | 'settle' | 'choose', GPUComputePipeline>;
/** Kept, because depth is measured once for every resting position and again for all together. */
const programs = new WeakMap<GPUDevice, Promise<Programs>>();

function programsOf(device: GPUDevice): Promise<Programs> {
  let made = programs.get(device);
  if (!made) programs.set(device, (made = compile(device)));
  return made;
}

/** Gets the graphics chip ready, so that the first call of measureDepths does not wait for it. */
export function prepareDepths(device: GPUDevice): void {
  programsOf(device).catch(() => {}); // measureDepths hears of it too.
}

async function compile(device: GPUDevice): Promise<Programs> {
  const module = device.createShaderModule({ code: DEPTH_SHADER });
  const visibility = GPUShaderStage.COMPUTE;
  const main = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility, buffer: {} },
      { binding: 1, visibility, texture: { viewDimension: '2d-array' } },
      { binding: 2, visibility, sampler: {} },
      ...[3, 4, 5].map((binding) => ({ binding, visibility, buffer: { type: 'storage' as const } })),
      { binding: 6, visibility, buffer: { type: 'read-only-storage' as const } },
    ],
  });
  const side = device.createBindGroupLayout({ entries: [{ binding: 0, visibility, buffer: {} }] });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [main, side] });
  const [compare, settle, choose] = await Promise.all(
    ['compare', 'settle', 'choose'].map((entryPoint) => device.createComputePipelineAsync({ layout, compute: { module, entryPoint } })),
  );
  return { main, side, compare, settle, choose };
}

function bytesOf({ size, rgb, outline }: View): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size * size * 4);
  for (let q = 0; q < size * size; q++) {
    for (let k = 0; k < 3; k++) bytes[q * 4 + k] = rgb[q * 3 + k];
    bytes[q * 4 + 3] = outline[q];
  }
  return bytes;
}

/** Pictures from a little to the side: too close shows no depth, too far shows another face. */
export function chooseNeighbours(views: View[], groups: number[], centre: Vec3, count: number): number[][] {
  const looks = views.map(({ camera }) => normalize(subtract(positionOf(camera), centre)));
  const between = (a: number, b: number) => (Math.acos(Math.max(-1, Math.min(1, dot(looks[a], looks[b])))) * 180) / Math.PI;
  return views.map((_, i) => {
    const candidates = views
      .map((_, j) => ({ j, angle: between(i, j) }))
      .filter(({ j, angle }) => j !== i && angle > NEAREST && angle < FARTHEST)
      .map(({ j, angle }) => ({ j, worse: Math.abs(angle - IDEAL) + (groups[j] === groups[i] ? 0 : OTHER_LIGHT) }))
      .sort((a, b) => a.worse - b.worse);
    const chosen: number[] = [];
    for (const { j } of candidates) {
      if (chosen.length >= Math.min(count, NEIGHBOURS)) break;
      if (!chosen.some((other) => between(other, j) < TOO_ALIKE)) chosen.push(j);
    }
    return chosen;
  });
}

function describe(views: View[], i: number, neighbours: number[], centre: Vec3, reach: number, grid: Grid): ArrayBuffer {
  const { camera, size } = views[i];
  const data = new ArrayBuffer(JOB_BYTES);
  const numbers = new Float32Array(data);
  new Uint32Array(data).set([size, Math.min(DISTANCES, MAX_DISTANCES), neighbours.length, grid.side]);
  const away = turn(camera.R, centre)[2] + camera.t[2];
  numbers.set([Math.max(reach * 0.05, away - reach * 1.02), away + reach * 1.02, JUMP, BEND], 4);
  numbers.set([camera.f, camera.cx, camera.cy, i], 8);
  numbers.set([...grid.origin, grid.cell], 12);
  const toRoom = undo(camera);
  const rows = ({ R, t }: typeof toRoom, at: number) => {
    for (let r = 0; r < 3; r++) numbers.set([R[r * 3], R[r * 3 + 1], R[r * 3 + 2], t[r]], at + r * 4);
  };
  rows(toRoom, 16);
  neighbours.forEach((j, k) => {
    const other = views[j].camera;
    rows(chain(other, toRoom), 28 + k * 16);
    numbers.set([other.f, other.cx, other.cy, j], 28 + k * 16 + 12);
  });
  return data;
}

function countAgreement(maps: DepthMap[], neighbours: number[][], tolerance: number): void {
  maps.forEach(({ view: { camera, size }, depth, agree }, i) => {
    const toRoom = undo(camera);
    const across = neighbours[i].map((j) => ({ map: maps[j], ...chain(maps[j].view.camera, toRoom) }));
    for (let q = 0; q < depth.length; q++) {
      const z = depth[q];
      if (!z) continue;
      const x = (((q % size) + 0.5 - camera.cx) / camera.f) * z;
      const y = ((Math.floor(q / size) + 0.5 - camera.cy) / camera.f) * z;
      for (const { map, R, t } of across) {
        const c = map.view.camera;
        const w = R[6] * x + R[7] * y + R[8] * z + t[2];
        const u = Math.floor((c.f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / w + c.cx);
        const v = Math.floor((c.f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / w + c.cy);
        if (u < 0 || v < 0 || u >= size || v >= size) continue;
        const other = map.depth[v * size + u];
        if (other && Math.abs(other - w) < tolerance) agree[q]++;
      }
    }
  });
}
