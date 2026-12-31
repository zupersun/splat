import { useEffect, useRef } from 'react';
import { EYE } from '../loading/splats';
import { roomOf } from '../viewer/room';

/** Nine numbers for every point of the rough shape: where it is, which way is out, and its colour from 0 to 1. */
export interface RoughShape {
  points: Float32Array;
  up: [number, number, number];
}

const POINT = 9;
const DOTS = 1800;
/** 30 pictures a second are enough for this, and leave the graphics chip to the build. */
const EVERY_MS = 30;
/** An object that was never turned has its shape only two or three seconds before the end. Then the dots go there twice as fast. */
const LATE = 0.8;
/** The furthest part of the object from its middle, in the units of the cloud, which reaches about 1.9. */
const REACH = 1.6;
/** How far the object leans towards the viewer, so that its top shows. */
const LEAN = 0.5;
/** How far the dots are from each other, compared with usual, how bright they are, and in how many seconds they mostly get there. */
const APART = { gathered: [0, 1, 0.5], lost: [0.34, 0.42, 0.8], open: [1.5, 1, 0.45] } as const;

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 to;
layout(location = 1) in vec3 way;
layout(location = 2) in vec3 colour;
layout(location = 3) in vec3 loose;
layout(location = 4) in vec4 dice;
uniform vec4 turn;
uniform vec2 size;
uniform float unit, lift, pixels, time, born, gather, tint, form, solid, calm, wide, bright;
out vec4 paint;
const float EYE = ${EYE.toFixed(1)};
vec3 turned(vec3 v) { return v + 2.0 * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v); }
void main() {
  // Loose: a cloud that is nothing yet. It turns slowly and draws together as the build goes on.
  float round_ = time * 0.3 * calm;
  vec3 a = loose * mix(1.0, 0.8, gather);
  a += 0.07 * calm * vec3(sin(time * (0.6 + dice.x) + dice.y * 40.0), cos(time * (0.5 + dice.y) + dice.z * 40.0), sin(time * (0.4 + dice.z) + dice.x * 40.0));
  a = turned(vec3(a.x * cos(round_) + a.z * sin(round_), a.y, a.z * cos(round_) - a.x * sin(round_)));
  // Each finds its place on the object, some sooner than others.
  float go = smoothstep(0.0, 1.0, clamp(form * 1.8 - 0.8 * dice.w, 0.0, 1.0));
  vec3 b = turned(to);
  vec3 p = mix(a, b, go);
  p.xy *= 1.0 + wide * (0.4 + 1.2 * dice.w);
  float n = EYE / (EYE - p.z);
  gl_Position = vec4((p.xy * n * unit + vec2(0.0, lift)) / size * 2.0, 0.0, 1.0);
  float front = smoothstep(0.04, 0.22, dot(turned(way), normalize(vec3(0.0, 0.0, EYE) - b)));
  float near = smoothstep(-1.7, 1.6, p.z);
  float light = mix(mix(0.22, 1.0, near * near), mix(mix(0.3, 0.0, solid), 1.06, front), go);
  // White like the dots of the scan at first. Each takes its colour on the way. Dark ones would not show on black.
  float hue = max(smoothstep(0.0, 1.0, clamp(tint * 1.7 - 0.7 * dice.z, 0.0, 1.0)), go);
  vec3 c = mix(vec3(0.93), colour + 0.1 * (1.0 - smoothstep(0.0, 0.3, dot(colour, vec3(0.4)))), hue);
  float here = smoothstep(0.0, 0.22, born - dice.y * 0.55);
  float across = mix(mix(2.4, 5.6, near * (0.55 + 0.45 * dice.x)) * (0.4 + 0.6 * here), mix(4.9, 8.8, solid * front), go);
  gl_PointSize = across * n * unit / 84.0 * pixels;
  paint = vec4(c * light, 1.0) * bright * here * mix(1.0, step(0.02, light), go);
}`;
const FRAGMENT = `#version 300 es
precision mediump float;
in vec4 paint;
out vec4 colour;
void main() { colour = paint * (1.0 - smoothstep(0.35, 1.0, length(gl_PointCoord - 0.5) * 2.0)); }`;

const UNIFORMS = ['turn', 'size', 'unit', 'lift', 'pixels', 'time', 'born', 'gather', 'tint', 'form', 'solid', 'calm', 'wide', 'bright'] as const;
type Numbers = Record<Exclude<(typeof UNIFORMS)[number], 'turn' | 'size' | 'unit' | 'lift' | 'pixels'>, number>;

/**
 * While the object is built: loose dots at once, because a black screen looks broken, which
 * draw together. Once the build knows the rough `shape`, they take on its colours and stream
 * into it. Without one they just go on. `progress` goes from 0 to 1. It is one small drawing
 * call for each picture, and when it cannot be drawn at all, the page does without.
 *
 * The scan page shows the same cloud while its own parts arrive. `lost`, the dots drift apart and
 * grow dim, because nothing comes of it. `open`, they make way for what is behind them.
 */
export function Gathering({ progress, shape, apart = 'gathered' }: { progress: number; shape?: RoughShape; apart?: keyof typeof APART }) {
  const frame = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const latest = useRef({ progress, shape, apart });
  latest.current = { progress, shape, apart };

  useEffect(() => {
    // A new one every time: one that was let go of cannot be drawn on again.
    const canvas = frame.current!.appendChild(document.createElement('canvas'));
    const cloud = startCloud(canvas, room.current!);
    if (!cloud) return () => canvas.remove();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    const resized = new ResizeObserver(cloud.fit);
    resized.observe(canvas);
    const began = performance.now();
    let [before, knownSince, haste, gather, solid, placed] = [began, 0, 1, 0, 0, undefined as RoughShape | undefined];
    let [wide, bright] = [0, 1];
    let next = requestAnimationFrame(function step(now) {
      next = requestAnimationFrame(step);
      if (now - before < EVERY_MS) return;
      const seconds = Math.min(0.1, (now - before) / 1000);
      before = now;
      const { progress: far, shape: rough, apart } = latest.current;
      const [toWide, toBright, slowness] = APART[apart];
      const closer = 1 - Math.exp(-seconds / slowness);
      wide += (toWide * calm - wide) * closer;
      bright += (toBright - bright) * closer;
      if (rough && rough !== placed) {
        cloud.place((placed = rough));
        if (!knownSince) [knownSince, haste] = [now, far > LATE ? 2 : 1];
      }
      // The build goes on in jumps. This evens them out.
      const nearer = 1 - Math.exp(-seconds / 0.8);
      gather += (ease(0, 0.55, far) - gather) * nearer;
      const known = knownSince ? ((now - knownSince) / 1000) * haste : 0;
      solid += ((known > 3.2 ? ease(0.85, 1, far) : 0) - solid) * nearer;
      const time = (now - began) / 1000;
      cloud.draw({ time, born: time, gather, tint: ease(0, 2, known), form: ease(0.8, 3.6, known), solid, calm, wide, bright }, leaning(-0.12 * Math.max(0, known - 0.8) * calm));
    });
    return () => {
      cancelAnimationFrame(next);
      resized.disconnect();
      cloud.stop();
      canvas.remove();
    };
  }, []);

  return (
    <div ref={frame} aria-hidden="true">
      <div ref={room} className="room" />
    </div>
  );
}

const ease = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Turned about the upright, and then leaning towards the viewer. */
function leaning(yaw: number): [number, number, number, number] {
  const [a, b, c, d] = [Math.sin(LEAN / 2), Math.cos(LEAN / 2), Math.sin(yaw / 2), Math.cos(yaw / 2)];
  return [a * d, b * c, a * c, b * d];
}

function startCloud(canvas: HTMLCanvasElement, room: HTMLElement) {
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.warn(gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
    return null;
  }
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<(typeof UNIFORMS)[number], WebGLUniformLocation>;

  const attribute = (index: number, size: number, stride: number, offset: number) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride * 4, offset * 4);
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, looseDots(), gl.STATIC_DRAW);
  attribute(3, 3, 7, 0);
  attribute(4, 4, 7, 3);
  const places = gl.createBuffer();
  const place = (all: Float32Array) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, places);
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) attribute(i, 3, POINT, i * 3);
  };
  place(new Float32Array(DOTS * POINT));

  return {
    fit() {
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height) return;
      const sharpness = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(width * sharpness);
      canvas.height = Math.round(height * sharpness);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at.size, width, height);
      const free = roomOf(room, height);
      gl.uniform1f(at.unit, Math.min(width * 0.215, height * free.height * 0.18));
      gl.uniform1f(at.lift, height * (0.5 - free.middle));
      gl.uniform1f(at.pixels, sharpness);
    },
    place: (shape: RoughShape) => place(fitted(shape, DOTS)),
    draw(numbers: Numbers, turn: [number, number, number, number]) {
      gl.uniform4fv(at.turn, turn);
      for (const [name, value] of Object.entries(numbers)) gl.uniform1f(at[name as keyof Numbers], value);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, DOTS);
    },
    // Safari allows only a few of these at once, and the viewer comes next.
    stop: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

/** Anywhere in a ball, with four random numbers each. The same every time, so that a page that was loaded again goes on with the same cloud. */
function looseDots(): Float32Array {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const all = new Float32Array(DOTS * 7);
  for (let i = 0; i < DOTS; i++) {
    let way: number[], far: number;
    do {
      way = [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1];
      far = Math.hypot(...way);
    } while (far > 1 || far < 0.1);
    all.set([...way.map((v) => (v / far) * 1.9 * far ** 0.55), random(), random(), random(), random()], i * 7);
  }
  return all;
}

/** One place on the object for every dot: upright, around its middle, and always as large. */
export function fitted({ points, up }: RoughShape, dots: number): Float32Array {
  const count = Math.floor(points.length / POINT);
  const all = new Float32Array(dots * POINT);
  if (!count) return all;
  const upright = standing(up);
  const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < dots; i++) {
    // With more points than dots some are left out, and with fewer some take two.
    const from = (count >= dots ? Math.floor((i * count) / dots) : i % count) * POINT;
    all.set(upright(points.subarray(from, from + 3)), i * POINT);
    all.set(upright(points.subarray(from + 3, from + 6)), i * POINT + 3);
    all.set(points.subarray(from + 6, from + 9), i * POINT + 6);
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k], all[i * POINT + k]);
      high[k] = Math.max(high[k], all[i * POINT + k]);
    }
  }
  const middle = low.map((v, k) => (v + high[k]) / 2);
  let reach = 0;
  for (let at = 0; at < all.length; at += POINT) reach = Math.max(reach, Math.hypot(...middle.map((v, k) => all[at + k] - v)));
  const scale = reach ? REACH / reach : 1;
  for (let at = 0; at < all.length; at += POINT) for (let k = 0; k < 3; k++) all[at + k] = (all[at + k] - middle[k]) * scale;
  return all;
}

/** Turns `up` to where up is on the screen, the short way. */
function standing([x, y, z]: [number, number, number]): (v: ArrayLike<number>) => number[] {
  const long = Math.hypot(x, y, z) || 1;
  const [a, b, c] = [x / long, y / long, z / long];
  if (b < -0.9999) return (v) => [v[0], -v[1], -v[2]];
  // The axis is up x y, which is (-c, 0, a).
  const k = 1 / (1 + b);
  return (v) => {
    const [p, q, r] = [v[0], v[1], v[2]];
    return [(b + c * c * k) * p - a * q - a * c * k * r, a * p + b * q + c * r, -a * c * k * p - c * q + (b + a * a * k) * r];
  };
}
