// Finds in every two pictures the features that look alike, on the graphics
// chip. Takes the place of gpumatch.js in Splat.js (MIT, Stratum1 GmbH) and
// finds exactly the same matches: each other's nearest, and both clearly nearer
// than the second nearest. That one compares everything in both directions, and
// hands the chip all of it as one piece of work, which on an iPhone ran for more
// than two seconds.

/** Pairs in one round, and rounds under way at the same time, so that the chip never waits for the next. */
const PAIRS = 64;
const ROUNDS = 2;
/** Searches handed over at once. iPhones end work that runs long, and this is some 15 ms there. Fewer would be slower: Safari takes about a millisecond to hand anything over. They take up 512 bytes, and a buffer can only be cut at multiples of 256. */
const JOBS = 16;
const NOTHING = 0xffffffff;
/** Numbers that describe a job, and that come back for every feature. */
const JOB = 8;
const ANSWER = 3;
/** Numbers that describe a feature: 128 bytes. */
const LOOK = 32;

const SHADER = /* wgsl */ `
struct Job { a: u32, b: u32, bCount: u32, count: u32, wanted: u32, out: u32, all: u32, unused: u32 }
@group(0) @binding(0) var<storage, read> looks: array<u32>;
@group(0) @binding(1) var<storage, read> jobs: array<Job>;
@group(0) @binding(2) var<storage, read> wanted: array<u32>;
@group(0) @binding(3) var<storage, read_write> found: array<u32>;

// Whole numbers, four to a word. Unpacked into floats this took four to six
// times as long, because the chip then has to move four times as much.
fn product(x: u32, y: u32) -> u32 {
  return (x & 255u) * (y & 255u) + ((x >> 8u) & 255u) * ((y >> 8u) & 255u) + ((x >> 16u) & 255u) * ((y >> 16u) & 255u) + (x >> 24u) * (y >> 24u);
}

const LOT = 64u;
var<workgroup> others: array<u32, 2048>;
var<workgroup> lengths: array<u32, 64>;

@compute @workgroup_size(64)
fn nearest(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) me: u32) {
  let job = jobs[group.y];
  let n = group.x * LOT + me;
  let busy = n < job.count;
  var mine: array<u32, 32>;
  var length = 0u;
  if (busy) {
    var number = n;
    if (job.all == 0u) { number = wanted[job.wanted + n]; }
    for (var k = 0u; k < 32u; k++) {
      mine[k] = looks[job.a + number * 32u + k];
      length += product(mine[k], mine[k]);
    }
  }
  var best = 0xffffffffu;
  var second = 0xffffffffu;
  var at = 0xffffffffu;
  for (var start = 0u; start < job.bCount; start += LOT) {
    if (start + me < job.bCount) {
      var sum = 0u;
      for (var k = 0u; k < 32u; k++) {
        let word = looks[job.b + (start + me) * 32u + k];
        others[me * 32u + k] = word;
        sum += product(word, word);
      }
      lengths[me] = sum;
    }
    workgroupBarrier();
    if (busy) {
      let many = min(LOT, job.bCount - start);
      for (var i = 0u; i < many; i++) {
        var alike = 0u;
        for (var k = 0u; k < 32u; k++) { alike += product(mine[k], others[i * 32u + k]); }
        let off = length + lengths[i] - 2u * alike; // The square of the distance.
        if (off < best) {
          second = best;
          best = off;
          at = start + i;
        } else if (off < second) { second = off; }
      }
    }
    workgroupBarrier();
  }
  if (busy) {
    found[job.out + n * 3u] = at;
    found[job.out + n * 3u + 1u] = best;
    found[job.out + n * 3u + 2u] = second;
  }
}`;

interface Looks {
  n: number;
  /** 128 bytes for every feature. */
  desc: Uint8Array;
}
/** For the features `wanted` of picture `a`, or all, find the nearest in picture `b`. */
interface Search {
  a: number;
  b: number;
  wanted?: number[];
}

/** Per pair, the numbers of the features that match: one in the first picture, one in the second, and so on. */
export async function matchAll(features: Looks[], pairs: [number, number][], ratio: number, log: (line: string) => void, _device?: unknown, onProgress?: (done: number, total: number) => void): Promise<number[][]> {
  const began = performance.now();
  const matcher = await Matcher.open(features.reduce((sum, { n }) => sum + n, 0));
  try {
    const numbers = features.map((looks) => matcher.add(looks));
    const matches = await matcher.match(pairs.map(([a, b]) => [numbers[a], numbers[b]]), ratio, onProgress);
    log(`  GPU matching: ${pairs.length} pairs in ${((performance.now() - began) / 1000).toFixed(1)}s`);
    return matches;
  } finally {
    matcher.close();
  }
}

/** Holds the features of pictures on the graphics chip, to compare any two. More can be added at any time. */
export class Matcher {
  private readonly pictures: { start: number; n: number }[] = [];
  /** How much of `looks` is in use, in fours of bytes. */
  private words = 0;
  private looks: GPUBuffer;

  private constructor(
    private readonly device: GPUDevice,
    private readonly pipeline: GPUComputePipeline,
    room: number,
  ) {
    this.looks = this.buffer(room);
  }

  /** `room` is for so many features to begin with. */
  static async open(room: number): Promise<Matcher> {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('no graphics chip');
    const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 2 ** 28) } });
    try {
      const module = device.createShaderModule({ code: SHADER });
      return new Matcher(device, await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'nearest' } }), room * LOOK);
    } catch (error) {
      device.destroy();
      throw error;
    }
  }

  close(): void {
    this.device.destroy();
  }

  private buffer(words: number): GPUBuffer {
    const { STORAGE, COPY_DST, COPY_SRC } = GPUBufferUsage;
    return this.device.createBuffer({ size: Math.max(4, words * 4), usage: STORAGE | COPY_DST | COPY_SRC });
  }

  /** Gives the number of the picture. Not while `match` is at work. */
  add({ n, desc }: Looks): number {
    const start = this.words;
    this.words += n * LOOK;
    if (this.words * 4 > this.looks.size) {
      const larger = this.buffer(this.words * 2);
      const encoder = this.device.createCommandEncoder();
      encoder.copyBufferToBuffer(this.looks, 0, larger, 0, start * 4);
      this.device.queue.submit([encoder.finish()]);
      this.looks.destroy();
      this.looks = larger;
    }
    this.device.queue.writeBuffer(this.looks, start * 4, desc as Uint8Array<ArrayBuffer>, 0, n * LOOK * 4);
    return this.pictures.push({ start, n }) - 1;
  }

  /** See matchAll. The pairs have the numbers that `add` gave. */
  async match(pairs: [number, number][], ratio: number, onProgress?: (done: number, total: number) => void): Promise<number[][]> {
    const { device } = this;
    // Without this, a buffer that found no room gives no matches at all, and the person is told that the pictures do not fit together.
    device.pushErrorScope('out-of-memory');
    device.pushErrorScope('validation');
    const matches: number[][] = pairs.map(() => []);
    let next = 0;
    let done = 0;
    const work = async () => {
      while (next < pairs.length) {
        const from = next;
        const some = pairs.slice(from, (next += PAIRS));
        const there = await this.search(some.map(([a, b]) => ({ a, b })));
        const clear = there.map((found) => clearlyNearest(found, ratio));
        // The way back is only needed for features that something is near to.
        const wanted = clear.map((list, i) => [...new Set(list.map((n) => there[i][n * ANSWER]))]);
        const back = await this.search(some.map(([a, b], i) => ({ a: b, b: a, wanted: wanted[i] })));
        some.forEach((_, i) => {
          const partner = new Map(clearlyNearest(back[i], ratio).map((n) => [wanted[i][n], back[i][n * ANSWER]]));
          for (const n of clear[i]) if (partner.get(there[i][n * ANSWER]) === n) matches[from + i].push(n, there[i][n * ANSWER]);
        });
        onProgress?.((done += some.length), pairs.length);
      }
    };
    await Promise.all(Array.from({ length: ROUNDS }, work));
    for (const error of [await device.popErrorScope(), await device.popErrorScope()]) if (error) throw new Error(`matching failed: ${error.message}`);
    return matches;
  }

  /** Does many searches at once. The answer to each has three numbers per feature: the nearest, how far off it is, and how far off the second nearest is. */
  private async search(searches: Search[]): Promise<Uint32Array[]> {
    const { device, pictures, looks, pipeline } = this;
    const { STORAGE, COPY_DST, COPY_SRC, MAP_READ } = GPUBufferUsage;
    const numbers: number[] = [];
    const wantedAll: number[] = [];
    const outs: number[] = [];
    let size = 0;
    for (const { a, b, wanted } of searches) {
      const count = wanted ? wanted.length : pictures[a].n;
      numbers.push(pictures[a].start, pictures[b].start, pictures[b].n, count, wantedAll.length, size, wanted ? 0 : 1, 0);
      outs.push(size);
      size += count * ANSWER;
      for (const n of wanted ?? []) wantedAll.push(n);
    }
    if (!size) return searches.map(() => new Uint32Array());
    const owned: GPUBuffer[] = [];
    const buffer = (bytes: number, usage: number, data?: number[]) => {
      const made = device.createBuffer({ size: bytes, usage });
      owned.push(made);
      if (data) device.queue.writeBuffer(made, 0, new Uint32Array(data));
      return made;
    };
    const jobs = buffer(numbers.length * 4, STORAGE | COPY_DST, numbers);
    const wanted = buffer(Math.max(4, wantedAll.length * 4), STORAGE | COPY_DST, wantedAll);
    const found = buffer(size * 4, STORAGE | COPY_SRC);
    const read = buffer(size * 4, COPY_DST | MAP_READ);
    for (let from = 0; from < searches.length; from += JOBS) {
      const many = Math.min(JOBS, searches.length - from);
      const most = Math.max(...Array.from({ length: many }, (_, i) => numbers[(from + i) * JOB + 3]));
      const part = { buffer: jobs, offset: from * JOB * 4, size: many * JOB * 4 };
      const resources = [{ buffer: looks }, part, { buffer: wanted }, { buffer: found }];
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: resources.map((resource, binding) => ({ binding, resource })) }));
      pass.dispatchWorkgroups(Math.ceil(most / 64), many);
      pass.end();
      if (from + JOBS >= searches.length) encoder.copyBufferToBuffer(found, 0, read, 0, size * 4);
      device.queue.submit([encoder.finish()]);
    }
    await read.mapAsync(GPUMapMode.READ);
    const all = new Uint32Array(read.getMappedRange()).slice();
    for (const made of owned) made.destroy();
    return outs.map((from, i) => all.subarray(from, outs[i + 1] ?? size));
  }
}

/** Which features have a nearest one that is clearly nearer than the second. */
function clearlyNearest(found: Uint32Array, ratio: number): number[] {
  const clear: number[] = [];
  for (let n = 0; n * ANSWER < found.length; n++) {
    if (found[n * ANSWER] !== NOTHING && found[n * ANSWER + 1] < ratio * ratio * found[n * ANSWER + 2]) clear.push(n);
  }
  return clear;
}
