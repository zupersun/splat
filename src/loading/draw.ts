// A small Gaussian splat renderer: it squashes every ellipse the way it is seen, and lays
// them over each other from the farthest to the nearest. It uses the graphics chip directly,
// because the 3D library arrives only after this is on the screen.

import type { Quaternion } from './spin';
import { EYE, FIELDS, GLASS, hasGlass, LEADS, type Vector } from './splats';

export interface Moment {
  rotation: Quaternion;
  /** How far the building is, see timeline.ts. */
  built: number;
  /** The part of the object that a finger took hold of, and how firmly from 0 to 1. It turns with the object. */
  held: { part: Vector; press: number };
}

export interface Drawing {
  /** The size in real pixels, how many of them the object's unit takes, and how many make one of the page's. */
  resize(width: number, height: number, unit: number, sharpness: number): void;
  show(splats: Float32Array): void;
  /** The numbers of the splats, the farthest first. */
  sort(order: Uint32Array): void;
  draw(moment: Moment): void;
  stop(): void;
}

const VERTEX = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in uint number;

uniform sampler2D splats;
uniform vec4 turn;
uniform vec2 size;
uniform float unit;
uniform float sharpness;
uniform float built;
uniform vec4 held;

out vec2 at;
out vec4 paint;
out float solid;
out float firm;
out float square;
out float lit;
out float metal;
out float clear;
out float glassy;
out vec2 fade;
out vec3 facing;
out vec3 bendA;
out vec3 bendB;
out vec3 eye;
out vec3 lamp;

const float EYE = ${EYE.toFixed(1)};
const float LEADS = ${LEADS.toFixed(1)};
const float GLASS = ${GLASS.toFixed(1)};
// How far a splat is drawn, soft at first, and then firm: it hides all that is behind it
// up to 1.3 times its reach, and has faded away at 1.7.
const float SOFT = 3.0;
const float ENDS = 1.8;
const float FIRM = 5.0;
const float SOLID = 68.0;

// When the steps of the building begin, in seconds. They run into each other.
const float FIND = 1.3;
const float GROW = 1.35;
const float SPLIT = 1.7;
const float SHARPEN = 1.95;

vec3 turned(vec3 v) {
  return v + 2.0 * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v);
}
float random(float from) {
  return fract(sin(from * 91.345 + 47.13) * 43758.5453);
}
// Dark dots would not show on black.
vec3 lifted(vec3 colour) {
  return colour + 0.16 * (1.0 - smoothstep(0.0, 0.3, dot(colour, vec3(0.4))));
}
vec4 field(int which) {
  int texel = int(number) * 8 + which;
  return texelFetch(splats, ivec2(texel % 1024, texel / 1024), 0);
}

void main() {
  vec4 a = field(0), b = field(1), c = field(2), d = field(3), e = field(4), f = field(5), g = field(6);
  // When this place takes its turn in every step, from 0 to 1. Below that it belongs to nothing.
  float order = d.w;
  float seed = a.w;
  // The same for all splats that come from one point.
  float family = random(dot(e.xyz, vec3(3.1, 7.7, 5.3)));
  vec3 wild = vec3(random(family), random(family + 1.0), random(family + 2.0)) * 2.0 - 1.0;
  float since = built - f.w * FIND;

  vec3 place = a.xyz;
  vec3 out_ = turned(c.xyz), along = turned(b.xyz);
  vec3 across = cross(out_, along);
  float spreadA = b.w, spreadB = c.w, spreadC = 0.002;
  vec3 colour = d.rgb;
  float cover = 1.0;
  float hard = 0.0;
  float shown = 1.0;
  float dot_ = 0.0;
  float whole = 0.0;
  float fine = 1.0;
  float dimmest = 0.25;
  float grownOver = 0.0;

  if (order >= 0.0) {
    float now = built - (1.2 * order + 0.08 * family);
    float grown = smoothstep(0.0, 0.45, now - GROW);
    float split = smoothstep(0.0, 0.5, now - SPLIT);
    float sharp = smoothstep(0.0, 0.62, now - SHARPEN);

    // A point is found roughly at first, and settles as more of the scan comes in.
    float found = smoothstep(0.0, 0.2, since - 0.15 * family);
    float rough = exp(-max(since, 0.0) * 3.0) * (1.0 - grown);
    place = mix(e.xyz, a.xyz, split) + wild * 0.42 * rough;

    // From a point to a ball of colour, and from that to its own shape.
    dot_ = 1.0 - grown;
    float ball = mix(0.0, 0.074 + 0.03 * family, grown);
    spreadA = mix(ball, spreadA, sharp);
    spreadB = mix(ball, spreadB, sharp);
    spreadC = mix(ball * 0.5, spreadC, sharp);
    colour = mix(mix(lifted(f.rgb), g.rgb, grown), d.rgb, sharp);
    hard = sharp * sharp * sharp;
    cover = mix(1.0, 0.5, grown) * pow(SOLID * 2.0, hard);
    shown = found * (mod(e.w, GLASS) >= LEADS ? 1.0 : smoothstep(0.02, 0.5, split));

    // Around the part that a finger holds every splat shrinks to a dot of its own. So do
    // those on the far sides that are seen through the opening, wherever it has turned to.
    vec3 seen = turned(a.xyz), hold = turned(held.xyz);
    float behind = 1.0 - smoothstep(-0.06, 0.02, dot(out_, normalize(vec3(0.0, 0.0, EYE) - seen)));
    float through = length(seen.xy * EYE / (EYE - seen.z) - hold.xy * EYE / (EYE - hold.z));
    float gap = mix(length(a.xyz - held.xyz), through, behind);
    float undone = split * held.w * (1.0 - smoothstep(0.45, 0.95, gap + 0.25 * (seed - 0.5)));
    float shrunk = 1.0 - undone;
    vec3 astray = vec3(random(seed), random(seed + 1.0), random(seed + 2.0)) * 2.0 - 1.0;
    place += astray * 0.022 * undone;
    // The long side goes first, so that nothing is left as a needle.
    spreadA = mix(spreadA, min(spreadA, spreadB), smoothstep(0.0, 0.3, undone)) * shrunk;
    spreadB *= shrunk;
    spreadC *= shrunk;
    dot_ = max(dot_, undone);
    colour = mix(colour, lifted(d.rgb), undone);
    hard *= shrunk;
    cover = mix(1.0, 0.5, grown * shrunk) * pow(SOLID * 2.0, hard);
    fine = mix(1.0, 0.78, undone);
    dimmest = mix(0.25, 0.55, undone);
    whole = sharp * shrunk;
    grownOver = grown * shrunk * (1.0 - sharp);
  } else {
    dot_ = 1.0;
    spreadA = spreadB = spreadC = 0.0;
    shown = smoothstep(0.0, 0.25, since) * (1.0 - smoothstep(0.0, 0.4, built - GROW - 0.5 * seed)) * 0.8;
  }
  if (shown <= 0.003) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  // The ellipsoid as it is seen: the ellipse that has the same spread.
  vec3 p = turned(place);
  vec3 u = along * spreadA, v = across * spreadB, w = out_ * spreadC;
  float near = EYE / (EYE - p.z) * unit;
  vec3 xs = vec3(u.x, v.x, w.x) + vec3(u.z, v.z, w.z) * p.x / (EYE - p.z);
  vec3 ys = vec3(u.y, v.y, w.y) + vec3(u.z, v.z, w.z) * p.y / (EYE - p.z);
  float smallest = mix(0.12, pow(fine * (0.62 + 0.3 * family) * sharpness * EYE / (EYE - p.z), 2.0), dot_);
  float xx = dot(xs, xs) * near * near + smallest;
  float yy = dot(ys, ys) * near * near + smallest;
  float xy = dot(xs, ys) * near * near;
  float middle = 0.5 * (xx + yy);
  float apart = length(vec2(0.5 * (xx - yy), xy));
  vec2 axis = apart > 1e-4 ? normalize(vec2(xy, middle + apart - xx) + vec2(1e-6, 0.0)) : vec2(1.0, 0.0);

  at = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * mix(SOFT, ENDS, smoothstep(0.8, 1.0, hard));
  vec2 spot = p.xy * near + axis * at.x * sqrt(middle + apart) + vec2(-axis.y, axis.x) * at.y * sqrt(max(middle - apart, smallest));
  // A finished one is flat, and has corners. In a row they draw a straight edge, which ovals
  // cannot. The two ways of placing it are the same as long as it is round.
  square = smoothstep(0.96, 1.0, hard);
  if (square > 0.0) spot = (p.xy + vec2(xs.x, ys.x) * at.x + vec2(xs.y, ys.y) * at.y) * near;
  gl_Position = vec4(spot / size * 2.0, 0.0, 1.0);

  lit = metal = clear = glassy = 0.0;
  // Daylight from above on the left. The cloud has no surface yet, so nothing to light.
  if (order >= 0.0) {
    eye = normalize(vec3(0.0, 0.0, EYE) - p);
    lamp = normalize(vec3(-3.0, 4.5, 7.5) - p);
    vec4 h = field(7);
    facing = out_;
    bendA = (along * h.x + across * g.w) * square;
    bendB = (across * h.y + along * g.w * c.w / b.w) * square;
    fade = h.zw * square;
    lit = 1.0 - dot_;
    metal = mod(e.w, LEADS);
    if (e.w >= GLASS) {
      clear = metal;
      metal = 0.0;
      // The dots and blobs that it grows from are only a haze, or they would hide what is in the glass.
      glassy = whole;
      shown *= mix(1.0, 0.22, grownOver);
    }
    // Nobody sees a side from behind once it is closed, only a glow of it around the edges.
    shown *= mix(1.0, smoothstep(-0.06, 0.02, dot(out_, eye)), whole);
    // The far side of the cloud is dimmer, which gives it depth.
    float front = smoothstep(-1.4, 1.0, p.z);
    colour *= mix(1.0, dimmest + (1.2 - dimmest) * front, dot_);
  }
  paint = vec4(colour, 1.0) * shown;
  solid = cover;
  firm = mix(1.0, FIRM, hard);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at;
in vec4 paint;
in float solid;
in float firm;
in float square;
in float lit;
in float metal;
in float clear;
in float glassy;
in vec2 fade;
in vec3 facing;
in vec3 bendA;
in vec3 bendB;
in vec3 eye;
in vec3 lamp;
// All that is not glass. The other two are only kept for objects with glass in them: what it
// adds, and how much it takes away from what is behind it and how far it bends that aside.
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 shine;
layout(location = 2) out vec4 bent;

// What a mirror sees of the room: a table, a dark wall far away, a lit ceiling, a window on
// the right and the glow of a screen on the left. The room stays while the object turns.
vec3 room(vec3 r) {
  vec3 c = mix(vec3(0.44, 0.42, 0.40), vec3(0.13, 0.127, 0.13), smoothstep(-0.95, -0.3, r.y));
  c = mix(c, vec3(0.035, 0.035, 0.042), smoothstep(-0.30, -0.12, r.y));
  c = mix(c, vec3(0.42, 0.42, 0.42), smoothstep(0.06, 0.20, r.y));
  c = mix(c, vec3(1.0, 0.985, 0.955), smoothstep(0.22, 0.56, r.y));
  c = mix(c, vec3(0.46, 0.46, 0.47), smoothstep(0.80, 0.985, r.y));
  float window = smoothstep(0.62, 0.74, r.x) * (1.0 - smoothstep(0.86, 0.95, r.x)) * smoothstep(-0.42, -0.30, r.y) * (1.0 - smoothstep(0.30, 0.42, r.y));
  c = mix(c, vec3(0.93, 0.95, 1.0), 0.9 * window);
  float screen = smoothstep(0.55, 0.75, -r.x) * smoothstep(-0.5, -0.3, r.y) * (1.0 - smoothstep(0.15, 0.4, r.y));
  return mix(c, vec3(0.34, 0.42, 0.58), 0.75 * screen);
}

// The same room in a satin surface, which blurs it: a wide lamp on the left, the window, and the dark behind.
vec3 satin(vec3 r) {
  vec3 c = vec3(0.62, 0.62, 0.63) + 0.12 * r.y;
  c += vec3(0.44, 0.43, 0.41) * exp(-pow((r.x + 0.5) / 0.34, 2.0));
  c += vec3(0.30, 0.31, 0.33) * exp(-pow((r.x - 0.86) / 0.17, 2.0));
  return c * mix(0.55, 1.0, smoothstep(-0.9, 0.35, r.z));
}

// Two lamps as tall as the room, which draw the long bright lines on glass.
float lines(vec3 r) {
  return 0.55 * exp(-pow((r.x + 0.52) / 0.075, 2.0)) + 0.4 * exp(-pow((r.x - 0.84) / 0.05, 2.0));
}

void main() {
  vec2 two = at * at;
  float far = mix(two.x + two.y, length(two), square);
  if (far > 9.0) discard;
  vec4 seen = paint;
  if (lit > 0.0) {
    vec3 way = normalize(facing + bendA * at.x + bendB * at.y);
    float day = (0.72 + 0.42 * max(dot(way, lamp), 0.0)) * exp(dot(fade, at));
    float sheen = pow(max(dot(way, normalize(lamp + eye)), 0.0), 60.0);
    vec3 dull = seen.rgb * day + 0.14 * sheen * seen.a;
    vec3 back = reflect(-normalize(eye), way);
    vec3 mirror = seen.rgb * exp(dot(fade, at)) * (metal > 0.99 ? room(back) : satin(back));
    seen.rgb = mix(seen.rgb, mix(dull, mirror, metal), lit);
  }
  float covers = min(1.0, solid * exp(-0.5 * firm * far));
  colour = seen * covers * (1.0 - glassy);
  // What stands in front of glass takes its place.
  shine = vec4(0.0, 0.0, 0.0, 1.0) * colour.a;
  bent = vec4(0.0, 0.5, 0.5, 1.0) * colour.a;
  if (glassy > 0.0) {
    vec3 way = normalize(facing + bendA * at.x + bendB * at.y);
    vec3 look = -normalize(eye);
    float slant = 1.0 - max(dot(way, -look), 0.0);
    float mirrors = 0.08 + 0.92 * slant * slant * slant * slant;
    vec3 back = reflect(look, way);
    vec3 glint = vec3(pow(max(dot(way, normalize(lamp - look)), 0.0), 260.0));
    // Thick pieces also carry light from the room behind them, turned around as in a lens.
    vec3 into = refract(look, way, 0.67);
    vec3 carried = room(normalize(2.0 * into - look));
    vec3 adds = room(back) * mirrors + lines(back) * (0.35 + 0.65 * mirrors) + 0.8 * glint;
    // Around a thick round edge everything is seen squeezed into rings.
    float rings = 0.3 * exp(-pow((slant - 0.24) / 0.07, 2.0)) + 0.42 * exp(-pow((slant - 0.66) / 0.09, 2.0));
    adds += clear * (0.22 * carried + (0.13 + rings) * vec3(0.92, 1.0, 0.96));
    adds += max(clear, 0.4) * 0.3 * slant * slant * slant;
    float takes = min(0.9, 0.75 * mirrors + 0.36 * clear);
    vec2 aside = clamp(-0.27 * clear * clear * (1.0 - 0.65 * slant) * way.xy, -0.5, 0.5);
    float part = covers * seen.a * glassy;
    shine += vec4(paint.rgb / max(paint.a, 1e-4) * adds, 1.0) * part;
    bent += vec4(takes, 0.5 + aside, 1.0) * part;
  }
}`;

const OVERALL = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;

/** Puts the glass over what is behind it. */
const THROUGH = `#version 300 es
precision highp float;
uniform sampler2D scene;
uniform sampler2D shine;
uniform sampler2D bent;
uniform vec2 size;
uniform float unit;
out vec4 colour;
void main() {
  vec2 at = gl_FragCoord.xy / size;
  vec3 glass = texture(bent, at).rgb;
  vec2 aside = (glass.yz - 0.5) * unit;
  // What is bent is a little blurred too, which also evens out the small steps between splats.
  vec2 blur = min(length(aside) * 0.09, 0.012 * unit) * vec2(0.92, 0.38);
  vec3 behind = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    behind += 0.25 * texture(scene, at + (aside + blur) / size).rgb;
    blur = vec2(-blur.y, blur.x);
  }
  colour = vec4(behind * (1.0 - glass.x) + texture(shine, at).rgb, 1.0);
}`;

/** The width of the picture that carries the numbers of the splats, eight pixels for each. */
const TEXELS = 1024;

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  if (!gl.isContextLost()) console.warn(gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
  return null;
}

/** The pictures that an object with glass is drawn into first, and the way from there to the screen. */
function startLayers(gl: WebGL2RenderingContext) {
  const program = link(gl, OVERALL, THROUGH);
  if (!program) return null;
  gl.useProgram(program);
  const pictures = ['scene', 'shine', 'bent'].map((name, i) => {
    gl.uniform1i(gl.getUniformLocation(program, name), i + 1);
    return gl.createTexture();
  });
  const [size, unit] = [gl.getUniformLocation(program, 'size'), gl.getUniformLocation(program, 'unit')];
  const target = gl.createFramebuffer();
  const parts = pictures.map((_, i) => gl.COLOR_ATTACHMENT0 + i);
  return {
    resize(width: number, height: number, unitNow: number) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      pictures.forEach((picture, i) => {
        gl.activeTexture(gl.TEXTURE1 + i);
        gl.bindTexture(gl.TEXTURE_2D, picture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
        for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, parts[i]!, gl.TEXTURE_2D, picture, 0);
      });
      gl.drawBuffers(parts);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.useProgram(program);
      gl.uniform2f(size, width, height);
      gl.uniform1f(unit, unitNow);
    },
    begin() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]);
      gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 1]);
      gl.clearBufferfv(gl.COLOR, 2, [0, 0.5, 0.5, 1]);
    },
    finish() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(program);
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
    },
  };
}

/** Nothing when the browser cannot draw this. The page then goes without. */
export function startDrawing(canvas: HTMLCanvasElement): Drawing | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = link(gl, VERTEX, FRAGMENT);
  if (!program) return null;
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 1);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.enableVertexAttribArray(0);
  gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 0, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);

  const where = (name: string) => gl.getUniformLocation(program, name);
  const at = {
    turn: where('turn'), size: where('size'), unit: where('unit'), sharpness: where('sharpness'), built: where('built'), held: where('held'),
  };
  let count = 0;
  let throughGlass = false;
  let layers: ReturnType<typeof startLayers> = null;
  let latest: [number, number, number] = [1, 1, 1];

  return {
    resize(width, height, unit, sharpness) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      latest = [width, height, unit];
      layers?.resize(...latest);
      gl.useProgram(program);
      gl.uniform2f(at.size, width, height);
      gl.uniform1f(at.sharpness, sharpness);
      gl.uniform1f(at.unit, unit);
    },
    show(splats) {
      const rows = Math.ceil(splats.length / 4 / TEXELS);
      const all = new Float32Array(rows * TEXELS * 4);
      all.set(splats);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEXELS, rows, 0, gl.RGBA, gl.FLOAT, all);
      count = splats.length / FIELDS;
      throughGlass = hasGlass(splats);
      if (throughGlass && !layers) {
        layers = startLayers(gl);
        layers?.resize(...latest);
      }
    },
    sort: (order) => gl.bufferData(gl.ARRAY_BUFFER, order, gl.DYNAMIC_DRAW),
    draw({ rotation, built, held }) {
      if (throughGlass) layers?.begin();
      else gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform4fv(at.turn, rotation);
      gl.uniform1f(at.built, built);
      gl.uniform4f(at.held, ...held.part, held.press);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      if (throughGlass) layers?.finish();
    },
    // Safari allows only a few of these at once, and the scan needs the graphics chip next.
    stop: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
