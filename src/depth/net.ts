// Depth Anything 3 Small (ByteDance, Apache 2.0) on WebGPU, without any library. Pictures of one object go in, how far
// away everything is comes out, up to a factor. It also says what lens it took the pictures to be made with.
//
// Its numbers stay in 8 bits on the graphics chip. The attention never writes its table down: every place adds up its
// answer while it goes over all others. Both keep memory small, which phones are short of.

const WIDTH = 384;
const HEADS = 6;
const LAYERS = 12;
/** Pixels of a patch along a side. */
export const PATCH = 14;
/** From this layer on, every second one looks at all pictures at once. */
const TOGETHER_FROM = 4;
/** After these layers it is written down what was understood, for drawing. */
const KEPT = [5, 7, 9, 11];
const TRUNK = 'backbone.pretrained.';

/** Where each of the model's tables is in the file. With `scale`, it is in 8 bits, with a factor for every row. */
export type Index = Record<string, { shape: number[]; at: number; scale?: number }>;

export interface Seen {
  /** Per picture, a number for every pixel. */
  depths: Float32Array[];
  /** Per picture, the focal length it was taken with, in picture widths. */
  lenses: number[];
}

/** A table for a shader: what to bind, how to declare it, and four rows of it times `v`. */
interface Table {
  buffers: GPUBuffer[];
  declared: string[];
  times(block: string): string;
  after: string;
}

export class DepthNet {
  private readonly pipes = new Map<string, GPUComputePipeline>();
  private readonly held = new Map<string, GPUBuffer>();
  private commands: GPUCommandEncoder | undefined;
  private scrap: GPUBuffer[] = [];
  private bytes = 0;
  /** What is still needed here once the rest is on the graphics chip. */
  private readonly small = new Map<string, Float32Array<ArrayBuffer>>();
  /** The most memory of the graphics chip it had at once. */
  most = 0;

  constructor(private readonly device: GPUDevice, private readonly index: Index, private data: ArrayBuffer | undefined) {}

  /** `pictures`: three colours after each other, each `size` x `size`, evened out as the model wants them. */
  async look(pictures: Float32Array, size: number): Promise<Seen> {
    const across = size / PATCH;
    const patches = across * across;
    const tokens = patches + 1;
    const count = pictures.length / (3 * size * size);
    const rows = count * tokens;

    const cut = this.buffer(inPatches(pictures, size));
    const flat = this.linear(cut, count * patches, TRUNK + 'patch_embed.proj', [WIDTH, 3 * PATCH * PATCH]);
    let x = this.buffer(rows * WIDTH);
    const places = this.keep(`places ${across}`, () => this.places(across));
    this.run(['x', 'p'], [flat, this.hold(`places ${across}`, () => places)], x, [WIDTH / 4, count * patches], `
      let n = id.y % ${patches};
      o[(id.y / ${patches} * ${tokens} + n + 1) * ${WIDTH / 4} + id.x] = x[id.y * ${WIDTH / 4} + id.x] + p[(n + 1) * ${WIDTH / 4} + id.x];`);
    await this.send();
    const start = this.keep('start', () => this.floats(TRUNK + 'cls_token')).map((v, k) => v + places[k]);
    for (let s = 0; s < count; s++) this.device.queue.writeBuffer(x, s * tokens * WIDTH * 4, start);
    this.free(cut, flat);

    const own = this.turns(`own ${across}`, tokens, (i) => (i ? [Math.floor((i - 1) / across) + 1, ((i - 1) % across) + 1] : [0, 0]));
    const alike = this.turns(`alike ${across}`, tokens, (i) => (i ? [1, 1] : [0, 0]));
    const kept: [GPUBuffer, GPUBuffer][] = [];
    let before = x;
    for (let i = 0; i < LAYERS; i++) {
      if (i === TOGETHER_FROM) await this.numberCameras(x, count, tokens);
      const together = i >= TOGETHER_FROM && i % 2 === 1;
      const old = [x, before];
      x = this.block(x, rows, together ? rows : tokens, `${TRUNK}blocks.${i}`, tokens, i < TOGETHER_FROM ? undefined : together ? alike : own);
      if (!together) before = x;
      if (KEPT.includes(i)) kept.push([before, x]);
      this.free(...[...new Set(old)].filter((b) => b !== x && b !== before && !kept.flat().includes(b)));
      await this.send(); // In small pieces, so that the camera's picture and the outlines get their turn.
    }
    const lenses = await this.lenses(kept.at(-1)!, count, tokens);
    const levels: GPUBuffer[] = [];
    for (const [i, [a, b]] of kept.entries()) {
      levels.push(this.level(a, b, rows));
      this.free(...[a, b].filter((one) => !kept.slice(i + 1).flat().includes(one)));
      await this.send();
    }
    const depths: Float32Array[] = [];
    for (let s = 0; s < count; s++) depths.push(await this.draw(levels, s, across, tokens, size));
    this.free(...levels);
    await this.send();
    this.data = undefined; // All of it is on the graphics chip by now.
    return { depths, lenses };
  }

  destroy(): void {
    for (const b of this.held.values()) b.destroy();
    this.held.clear();
  }

  // The model's numbers

  private floats(name: string): Float32Array<ArrayBuffer> {
    const { shape, at, scale } = this.index[name];
    const count = product(shape);
    if (scale === undefined) return new Float32Array(this.data!, at, count);
    const whole = new Int8Array(this.data!, at, count);
    const factors = new Float32Array(this.data!, scale, shape[0]);
    return Float32Array.from(whole, (v, i) => v * factors[Math.floor((i * shape[0]) / count)]);
  }

  private keep(key: string, make: () => Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
    const kept = this.small.get(key) ?? make();
    this.small.set(key, kept);
    return kept;
  }

  private vector(name: string): GPUBuffer {
    return this.hold(name, () => padded(this.floats(name)));
  }

  /** Four rows by four numbers lie together, first by row, then by place in the kernel, then along the row. */
  private table(name: string, shape = this.index[name].shape): Table {
    const [rows, along, kernel = 1, other = 1] = shape;
    const places = kernel * other;
    const [rows4, along4] = [Math.ceil(rows / 4), Math.ceil(along / 4)];
    const sorted = <T extends Int8Array | Float32Array>(from: T, to: T): T => {
      for (let r = 0, i = 0; r < rows; r++) for (let a = 0; a < along; a++) for (let k = 0; k < places; k++, i++) to[(((r >> 2) * places + k) * along4 + (a >> 2)) * 16 + (r & 3) * 4 + (a & 3)] = from[i];
      return to;
    };
    const { at, scale } = this.index[name];
    const [count, all] = [rows * along * places, rows4 * places * along4 * 16];
    if (scale === undefined) {
      const four = (k: number) => `dot(w[(BLOCK) * 4 + ${k}], v)`;
      return {
        buffers: [this.hold(name, () => sorted(new Float32Array(this.data!, at, count), new Float32Array(all)))],
        declared: ['w'],
        times: (block) => `vec4f(${[0, 1, 2, 3].map(four).join(', ')})`.replaceAll('BLOCK', block),
        after: '',
      };
    }
    return {
      buffers: [
        this.hold(name, () => sorted(new Int8Array(this.data!, at, count), new Int8Array(all))),
        this.hold(name + ' scale', () => padded(new Float32Array(this.data!, scale, rows).map((v) => v * 127))),
      ],
      declared: ['w: vec4u', 'scale'],
      times: (block) => `vec4f(dot(unpack4x8snorm(w[${block}].x), v), dot(unpack4x8snorm(w[${block}].y), v), dot(unpack4x8snorm(w[${block}].z), v), dot(unpack4x8snorm(w[${block}].w), v))`,
      after: 's *= scale[id.x];',
    };
  }

  // Memory and running

  private buffer(from: number | ArrayBufferView<ArrayBuffer>): GPUBuffer {
    const size = typeof from === 'number' ? from * 4 : from.byteLength;
    const buffer = this.device.createBuffer({ size: Math.ceil(size / 16) * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.bytes += buffer.size;
    if (typeof from !== 'number') this.device.queue.writeBuffer(buffer, 0, from);
    return buffer;
  }

  private hold(key: string, make: () => ArrayBufferView<ArrayBuffer>): GPUBuffer {
    const held = this.held.get(key) ?? this.buffer(make());
    this.held.set(key, held);
    return held;
  }

  /** After the work that is waiting. */
  private free(...buffers: GPUBuffer[]): void {
    this.scrap.push(...buffers);
  }

  private get encoder(): GPUCommandEncoder {
    return (this.commands ??= this.device.createCommandEncoder());
  }

  /** Does `code` for every x and y below `most`. It reads `names`, four numbers at a time if nothing else is said, and writes `o`. */
  private run(names: string[], buffers: GPUBuffer[], out: GPUBuffer, most: [number, number], code: string, group = [8, 8], functions = ''): void {
    const declared = [...names, 'o'].map((name, i) => {
      const [called, type = 'vec4f'] = name.split(': ');
      return `@group(0) @binding(${i}) var<storage, ${i < names.length ? 'read' : 'read_write'}> ${called}: array<${type}>;`;
    });
    const shader = `${declared.join('\n')}
${functions}
@compute @workgroup_size(${group.join(', ')}) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${most[0]} || id.y >= ${most[1]}) { return; }
  ${code}
}`;
    let pipe = this.pipes.get(shader);
    if (!pipe) {
      pipe = this.device.createComputePipeline({ layout: 'auto', compute: { module: this.device.createShaderModule({ code: shader }) } });
      this.pipes.set(shader, pipe);
    }
    const pass = this.encoder.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...buffers, out].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    pass.dispatchWorkgroups(Math.ceil(most[0] / group[0]), Math.ceil(most[1] / group[1]));
    pass.end();
  }

  private async send(): Promise<void> {
    if (this.commands) this.device.queue.submit([this.commands.finish()]);
    this.commands = undefined;
    this.most = Math.max(this.most, this.bytes);
    await this.device.queue.onSubmittedWorkDone();
    for (const buffer of this.scrap.splice(0)) {
      this.bytes -= buffer.size;
      buffer.destroy();
    }
  }

  private async read(buffer: GPUBuffer, count: number): Promise<Float32Array> {
    const copy = this.device.createBuffer({ size: count * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this.encoder.copyBufferToBuffer(buffer, 0, copy, 0, count * 4);
    await this.send();
    await copy.mapAsync(GPUMapMode.READ);
    const numbers = new Float32Array(copy.getMappedRange().slice(0));
    copy.destroy();
    return numbers;
  }

  // Layers. Each gives a new buffer, and leaves it to the caller to free what went in.

  /** A row of numbers times a table. With `onto`, the answer is weighed and added to that. */
  private linear(x: GPUBuffer, rows: number, name: string, shape = this.index[name + '.weight'].shape.slice(0, 2), { then = 's', onto }: { then?: string; onto?: { base: GPUBuffer; weighed: string } } = {}): GPUBuffer {
    const [to4, from4] = [Math.ceil(shape[0] / 4), Math.ceil(shape[1] / 4)];
    const table = this.table(name + '.weight', shape);
    const out = this.buffer(rows * to4 * 4);
    this.run(['x', 'bias', ...table.declared, ...(onto ? ['base', 'weighed'] : [])], [x, this.vector(name + '.bias'), ...table.buffers, ...(onto ? [onto.base, this.vector(onto.weighed)] : [])], out, [to4, rows], `
  var s = vec4f();
  for (var j = 0u; j < ${from4}; j++) { let v = x[id.y * ${from4} + j]; s += ${table.times(`id.x * ${from4} + j`)}; }
  ${table.after}
  s += bias[id.x];
  s = ${then};
  o[id.y * ${to4} + id.x] = ${onto ? `base[id.y * ${to4} + id.x] + weighed[id.x] * s` : 's'};`, undefined, then.includes('gelu') ? GELU : '');
    return out;
  }

  private norm(x: GPUBuffer, rows: number, width: number, name: string, least: string): GPUBuffer {
    const out = this.buffer(rows * width);
    const width4 = width / 4;
    this.run(['x', 'weight', 'bias'], [x, this.vector(name + '.weight'), this.vector(name + '.bias')], out, [rows, 1], `
  let at = id.x * ${width4};
  var middle = 0.0;
  for (var j = 0u; j < ${width4}; j++) { middle += dot(x[at + j], vec4f(1)); }
  middle /= ${width}.0;
  var spread = 0.0;
  for (var j = 0u; j < ${width4}; j++) { let d = x[at + j] - middle; spread += dot(d, d); }
  let s = inverseSqrt(spread / ${width}.0 + ${least});
  for (var j = 0u; j < ${width4}; j++) { o[at + j] = (x[at + j] - middle) * s * weight[j] + bias[j]; }`, [64, 1]);
    return out;
  }

  /** Rows look at each other in groups of `group`: those of one picture, or of all. `turns` tells them where they are. */
  private attention(asked: GPUBuffer, rows: number, group: number, name: string, tokens: number, turns?: GPUBuffer): GPUBuffer {
    const [part, row] = [WIDTH / HEADS / 4, WIDTH / 4];
    let [keys, stride] = [asked, 3 * row];
    if (turns) {
      [keys, stride] = [this.buffer(rows * row * 2 * 4), 2 * row];
      const norms = ['q_norm.weight', 'q_norm.bias', 'k_norm.weight', 'k_norm.bias'].map((n) => this.vector(`${name}.${n}`));
      // A quarter of the numbers each for the cosines and sines of a place's row, then of its column.
      this.run(['x', 'qw', 'qb', 'kw', 'kb', 'turns'], [asked, ...norms, turns], keys, [HEADS, rows], `
  let t = (id.y % ${tokens}) * ${2 * part};
  for (var w = 0u; w < 2; w++) {
    let at = id.y * ${3 * row} + w * ${row} + id.x * ${part};
    var v: array<vec4f, ${part}>;
    var middle = 0.0;
    for (var j = 0u; j < ${part}; j++) { v[j] = x[at + j]; middle += dot(v[j], vec4f(1)); }
    middle /= ${part * 4}.0;
    var spread = 0.0;
    for (var j = 0u; j < ${part}; j++) { v[j] -= middle; spread += dot(v[j], v[j]); }
    let s = inverseSqrt(spread / ${part * 4}.0 + 1e-5);
    for (var j = 0u; j < ${part}; j++) { v[j] = v[j] * s * select(qw[j], kw[j], w == 1) + select(qb[j], kb[j], w == 1); }
    for (var j = 0u; j < ${part}; j++) {
      let quarter = j / 4;
      let first = quarter % 2 == 0;
      let other = select(v[max(j, 4) - 4], -v[min(j + 4, ${part - 1})], first);
      o[id.y * ${2 * row} + w * ${row} + id.x * ${part} + j] = v[j] * turns[t + j] + other * turns[t + ${part} + j];
    }
  }`, [HEADS, 16]);
    }
    const out = this.buffer(rows * WIDTH);
    const key = turns ? 'keys' : 'x';
    // The largest so far counts as one, and what was added before shrinks when a larger one comes.
    this.run(turns ? ['x', 'keys'] : ['x'], turns ? [asked, keys] : [asked], out, [HEADS, rows], `
  let first = id.y / ${group} * ${group};
  var q: array<vec4f, ${part}>;
  var a: array<vec4f, ${part}>;
  for (var j = 0u; j < ${part}; j++) { q[j] = ${key}[id.y * ${stride} + id.x * ${part} + j]; }
  var top = -1e30;
  var sum = 0.0;
  for (var k = first; k < first + ${group}; k++) {
    let at = k * ${stride} + ${row} + id.x * ${part};
    let value = k * ${3 * row} + ${2 * row} + id.x * ${part};
    var s = 0.0;
    for (var j = 0u; j < ${part}; j++) { s += dot(q[j], ${key}[at + j]); }
    s *= ${1 / Math.sqrt(part * 4)};
    if (s > top) {
      let less = exp(max(top - s, -80.0));
      sum *= less;
      for (var j = 0u; j < ${part}; j++) { a[j] *= less; }
      top = s;
    }
    let e = exp(s - top);
    sum += e;
    if (e > 1e-7) { for (var j = 0u; j < ${part}; j++) { a[j] += e * x[value + j]; } }
  }
  for (var j = 0u; j < ${part}; j++) { o[id.y * ${row} + id.x * ${part} + j] = a[j] / sum; }`, [HEADS, 8]);
    if (turns) this.free(keys);
    return out;
  }

  private block(x: GPUBuffer, rows: number, group: number, name: string, tokens: number, turns?: GPUBuffer): GPUBuffer {
    const a = this.norm(x, rows, WIDTH, name + '.norm1', '1e-6');
    const b = this.linear(a, rows, name + '.attn.qkv');
    const c = this.attention(b, rows, group, name + '.attn', tokens, turns);
    const y = this.linear(c, rows, name + '.attn.proj', undefined, { onto: { base: x, weighed: name + '.ls1.gamma' } });
    const d = this.norm(y, rows, WIDTH, name + '.norm2', '1e-6');
    const e = this.linear(d, rows, name + '.mlp.fc1', undefined, { then: 'gelu(s)' });
    const z = this.linear(e, rows, name + '.mlp.fc2', undefined, { onto: { base: y, weighed: name + '.ls2.gamma' } });
    this.free(a, b, c, y, d, e);
    return z;
  }

  /** The first row of each picture stands for its camera. The first picture is the one that the others are told from. */
  private async numberCameras(x: GPUBuffer, count: number, tokens: number): Promise<void> {
    await this.send();
    const both = this.keep('cameras', () => this.floats(TRUNK + 'camera_token'));
    for (let s = 0; s < count; s++) this.device.queue.writeBuffer(x, s * tokens * WIDTH * 4, both.slice(s ? WIDTH : 0, s ? 2 * WIDTH : WIDTH));
  }

  private async lenses(last: [GPUBuffer, GPUBuffer], count: number, tokens: number): Promise<number[]> {
    const cameras = this.buffer(count * 2 * WIDTH);
    for (let s = 0; s < count; s++) last.forEach((b, k) => this.encoder.copyBufferToBuffer(b, s * tokens * WIDTH * 4, cameras, (2 * s + k) * WIDTH * 4, WIDTH * 4));
    const a = this.linear(cameras, count, 'cam_dec.backbone.0', undefined, { then: 'max(s, vec4f())' });
    const b = this.linear(a, count, 'cam_dec.backbone.2', undefined, { then: 'max(s, vec4f())' });
    const angles = this.linear(b, count, 'cam_dec.fc_fov.0', undefined, { then: 'max(s, vec4f())' });
    const found = await this.read(angles, count * 4);
    this.free(cameras, a, b, angles);
    return Array.from({ length: count }, (_, s) => 0.5 / Math.tan(found[s * 4] / 2));
  }

  /** What two layers after each other understood, side by side. */
  private level(a: GPUBuffer, b: GPUBuffer, rows: number): GPUBuffer {
    const even = this.norm(b, rows, WIDTH, TRUNK + 'norm', '1e-5');
    const both = this.buffer(rows * 2 * WIDTH);
    this.run(['a', 'b'], [a, even], both, [WIDTH / 4, rows], `
  o[id.y * ${WIDTH / 2} + id.x] = a[id.y * ${WIDTH / 4} + id.x];
  o[id.y * ${WIDTH / 2} + ${WIDTH / 4} + id.x] = b[id.y * ${WIDTH / 4} + id.x];`);
    const out = this.norm(both, rows, 2 * WIDTH, 'head.norm', '1e-5');
    this.free(even, both);
    return out;
  }

  // Drawing: from here on, rows are pixels of a picture `side` x `side`.

  private async draw(levels: GPUBuffer[], picture: number, across: number, tokens: number, size: number): Promise<Float32Array> {
    const H = 'head.scratch.';
    const sides = [4 * across, 2 * across, across, Math.ceil(across / 2)];
    const maps = levels.map((level, i) => {
      const own = this.buffer(across * across * 2 * WIDTH);
      this.encoder.copyBufferToBuffer(level, (picture * tokens + 1) * 2 * WIDTH * 4, own, 0, own.size);
      const width = this.index[`head.projects.${i}.weight`].shape[0];
      const less = this.linear(own, across * across, `head.projects.${i}`);
      const placed = this.withPlace(less, across, width);
      const sized = i === 0 ? this.spread(placed, across, 'head.resize_layers.0', 4) : i === 1 ? this.spread(placed, across, 'head.resize_layers.1', 2) : i === 3 ? this.conv(placed, across, 'head.resize_layers.3', { stride: 2 }) : placed;
      const out = this.conv(sized, sides[i], `${H}layer${i + 1}_rn`);
      this.free(...new Set([own, less, placed, sized]));
      return out;
    });
    await this.send();
    let y: GPUBuffer | undefined;
    for (let i = 3; i >= 0; i--) {
      const name = `${H}refinenet${i + 1}`;
      const to = i ? sides[i - 1] : 2 * sides[0];
      let z = maps[i];
      if (y) {
        const beside = this.unit(maps[i], sides[i], name + '.resConfUnit1');
        z = this.sum(y, beside, sides[i] ** 2 * 64);
        this.free(y, beside, maps[i]);
      }
      const finer = this.unit(z, sides[i], name + '.resConfUnit2');
      const larger = this.grow(finer, sides[i], to, 64);
      y = this.linear(larger, to * to, name + '.out_conv');
      this.free(z, finer, larger);
      await this.send();
    }
    const a = this.conv(y!, 2 * sides[0], H + 'output_conv1');
    const b = this.grow(a, 2 * sides[0], size, 32);
    const c = this.withPlace(b, size, 32);
    this.free(y!, a, b);
    await this.send();
    const d = this.conv(c, size, H + 'output_conv2.0', { then: 'max(s, vec4f())' });
    const e = this.linear(d, size * size, H + 'output_conv2.2');
    this.free(c, d, e);
    const found = await this.read(e, size * size * 4);
    return Float32Array.from({ length: size * size }, (_, q) => Math.exp(found[q * 4]));
  }

  private conv(x: GPUBuffer, side: number, name: string, { stride = 1, first = 'v', then = 's', onto }: { stride?: number; first?: string; then?: string; onto?: GPUBuffer } = {}): GPUBuffer {
    const [to, from] = this.index[name + '.weight'].shape;
    const [to4, from4, wide] = [Math.ceil(to / 4), Math.ceil(from / 4), Math.ceil(side / stride)];
    const table = this.table(name + '.weight');
    const bias = this.index[name + '.bias'] && this.vector(name + '.bias');
    const out = this.buffer(wide * wide * to4 * 4);
    this.run(['x', ...table.declared, ...(bias ? ['bias'] : []), ...(onto ? ['base'] : [])], [x, ...table.buffers, ...(bias ? [bias] : []), ...(onto ? [onto] : [])], out, [to4, wide * wide], `
  var s = vec4f();
  let cx = i32(id.y % ${wide}) * ${stride};
  let cy = i32(id.y / ${wide}) * ${stride};
  for (var k = 0; k < 9; k++) {
    let px = cx + k % 3 - 1;
    let py = cy + k / 3 - 1;
    if (px < 0 || py < 0 || px >= ${side} || py >= ${side}) { continue; }
    let start = u32(py * ${side} + px) * ${from4};
    let at = (id.x * 9 + u32(k)) * ${from4};
    for (var j = 0u; j < ${from4}; j++) { var v = x[start + j]; v = ${first}; s += ${table.times('at + j')}; }
  }
  ${table.after}
  ${bias ? 's += bias[id.x];' : ''}
  s = ${then};
  o[id.y * ${to4} + id.x] = s${onto ? ` + base[id.y * ${to4} + id.x]` : ''};`);
    return out;
  }

  private unit(x: GPUBuffer, side: number, name: string): GPUBuffer {
    const a = this.conv(x, side, name + '.conv1', { first: 'max(v, vec4f())' });
    const b = this.conv(a, side, name + '.conv2', { first: 'max(v, vec4f())', onto: x });
    this.free(a);
    return b;
  }

  /** Every pixel becomes a square of `by` x `by`. */
  private spread(x: GPUBuffer, side: number, name: string, by: number): GPUBuffer {
    const [from, to] = this.index[name + '.weight'].shape;
    const [to4, from4, wide] = [to / 4, from / 4, side * by];
    const out = this.buffer(wide * wide * to);
    const table = this.hold(name + '.weight', () => {
      const all = this.floats(name + '.weight');
      const sorted = new Float32Array(all.length);
      for (let a = 0; a < from; a++) for (let b = 0; b < to; b++) for (let k = 0; k < by * by; k++) sorted[((k * to4 + (b >> 2)) * from4 + (a >> 2)) * 16 + (b & 3) * 4 + (a & 3)] = all[(a * to + b) * by * by + k];
      return sorted;
    });
    this.run(['x', 'w', 'bias'], [x, table, this.vector(name + '.bias')], out, [to4, wide * wide], `
  let px = id.y % ${wide};
  let py = id.y / ${wide};
  let start = (py / ${by} * ${side} + px / ${by}) * ${from4};
  let at = ((py % ${by} * ${by} + px % ${by}) * ${to4} + id.x) * ${from4 * 4};
  var s = bias[id.x];
  for (var j = 0u; j < ${from4}; j++) { let v = x[start + j]; let a = at + j * 4; s += vec4f(dot(w[a], v), dot(w[a + 1], v), dot(w[a + 2], v), dot(w[a + 3], v)); }
  o[id.y * ${to4} + id.x] = s;`);
    return out;
  }

  private grow(x: GPUBuffer, side: number, to: number, width: number): GPUBuffer {
    const width4 = width / 4;
    const out = this.buffer(to * to * width);
    this.run(['x'], [x], out, [width4, to * to], `
  let p = vec2f(f32(id.y % ${to}), f32(id.y / ${to})) * ${(side - 1) / (to - 1)};
  let a = vec2u(min(floor(p), vec2f(${side - 2})));
  let t = p - vec2f(a);
  let at = (a.y * ${side} + a.x) * ${width4} + id.x;
  o[id.y * ${width4} + id.x] = mix(mix(x[at], x[at + ${width4}], t.x), mix(x[at + ${side * width4}], x[at + ${(side + 1) * width4}], t.x), t.y);`);
    return out;
  }

  private sum(a: GPUBuffer, b: GPUBuffer, count: number): GPUBuffer {
    const out = this.buffer(count);
    this.run(['a', 'b'], [a, b], out, [16, count / 64], 'let i = id.y * 16 + id.x; o[i] = a[i] + b[i];');
    return out;
  }

  /** Where in the picture a pixel is, as waves, added at a tenth. */
  private withPlace(x: GPUBuffer, side: number, width: number): GPUBuffer {
    const waves = this.hold(`waves ${side} ${width}`, () => {
      const span = (Math.SQRT1_2 * (side - 1)) / side;
      const at = (i: number) => -span + (2 * span * i) / (side - 1);
      const quarter = width / 4;
      const all = new Float32Array(width * side * side);
      for (let v = 0; v < side; v++) {
        for (let u = 0; u < side; u++) {
          for (let k = 0; k < quarter; k++) {
            const often = 100 ** (-k / quarter);
            [Math.sin(at(u) * often), Math.cos(at(u) * often), Math.sin(at(v) * often), Math.cos(at(v) * often)].forEach((w, j) => { all[(v * side + u) * width + j * quarter + k] = 0.1 * w; });
          }
        }
      }
      return all;
    });
    const out = this.buffer(side * side * width);
    this.run(['x', 'p'], [x, waves], out, [width / 4, side * side], `let i = id.y * ${width / 4} + id.x; o[i] = x[i] + p[i];`);
    return out;
  }

  /** For every place, the cosines and then the sines by which its numbers are turned: half by its row, half by its column. */
  private turns(key: string, tokens: number, placeOf: (token: number) => number[]): GPUBuffer {
    return this.hold(key, () => {
      const all = new Float32Array(tokens * 128);
      for (let i = 0; i < tokens; i++) {
        placeOf(i).forEach((place, half) => {
          for (let j = 0; j < 32; j++) {
            const angle = place * 100 ** ((-2 * (j % 16)) / 32);
            all[i * 128 + half * 32 + j] = Math.cos(angle);
            all[i * 128 + 64 + half * 32 + j] = Math.sin(angle);
          }
        });
      }
      return all;
    });
  }

  /** The learned places of 37 x 37 patches, for `across` x `across`: cubic, with the offset of 0.1 that DINOv2 was trained with. */
  private places(across: number): Float32Array<ArrayBuffer> {
    const LEARNED = 37;
    const all = this.floats(TRUNK + 'pos_embed');
    const out = new Float32Array((across * across + 1) * WIDTH);
    out.set(all.subarray(0, WIDTH));
    const a = -0.75;
    const near = (d: number) => ((a + 2) * d - (a + 3)) * d * d + 1;
    const far = (d: number) => ((a * d - 5 * a) * d + 8 * a) * d - 4 * a;
    const weights = (i: number) => {
      const at = ((i + 0.5) * LEARNED) / (across + 0.1) - 0.5;
      const before = Math.floor(at);
      const t = at - before;
      return [far(t + 1), near(t), near(1 - t), far(2 - t)].map((w, k) => [Math.min(LEARNED - 1, Math.max(0, before - 1 + k)), w]);
    };
    for (let y = 0; y < across; y++) {
      for (let x = 0; x < across; x++) {
        for (const [row, wr] of weights(y)) for (const [column, wc] of weights(x)) for (let k = 0; k < WIDTH; k++) out[(1 + y * across + x) * WIDTH + k] += wr * wc * all[(1 + row * LEARNED + column) * WIDTH + k];
      }
    }
    return out;
  }
}

/** Abramowitz and Stegun, 7.1.26. */
const GELU = `fn gelu(v: vec4f) -> vec4f {
  let a = abs(v) * ${Math.SQRT1_2};
  let t = 1 / (1 + 0.3275911 * a);
  let e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-a * a);
  return 0.5 * v * (1 + sign(v) * e);
}`;

const product = (list: number[]) => list.reduce((a, b) => a * b, 1);

function padded(numbers: Float32Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.ceil(numbers.length / 4) * 4);
  out.set(numbers);
  return out;
}

/** Each patch as one row, so that the first layer is a table like all others. */
function inPatches(pictures: Float32Array, size: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(pictures.length);
  const plane = size * size;
  let to = 0;
  for (let at = 0; at < pictures.length; at += 3 * plane) {
    for (let y = 0; y < size; y += PATCH) {
      for (let x = 0; x < size; x += PATCH) {
        for (let colour = 0; colour < 3; colour++) {
          for (let row = 0; row < PATCH; row++, to += PATCH) {
            const from = at + colour * plane + (y + row) * size + x;
            out.set(pictures.subarray(from, from + PATCH), to);
          }
        }
      }
    }
  }
  return out;
}
