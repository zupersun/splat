// Draws one scan set. gen.mjs opens this page and calls the functions on `window.studio`.
import * as THREE from 'three';
import { CURVE_GLSL, base64, curve, png } from './image.js';
import { planScan } from './motion.js';
import { makeObject } from './objects.js';
import { halton, randomFrom } from './random.js';
import { makeHand, makeLights, makeRoom } from './room.js';

const WIDTH = 1080, HEIGHT = 1920, HOLD = 512, EXPOSURE_SECONDS = 0.018, LENS_RADIUS = 0.0012, BRIGHTNESS = 1.3;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;

const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true });
renderer.setSize(WIDTH, HEIGHT, false);
renderer.setClearColor(0, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
document.body.append(renderer.domElement);

const target = (w, h, type) => new THREE.WebGLRenderTarget(w, h, { type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = (fragmentShader, uniforms, more = {}) => {
  const material = new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 at;\n' + fragmentShader, ...more });
  const scene = new THREE.Scene();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  m.frustumCulled = false;
  scene.add(m);
  return { scene, uniforms };
};
const add = quad('uniform sampler2D map; uniform float weight; void main() { gl_FragColor = texture2D(map, at) * weight; }', { map: { value: null }, weight: { value: 1 } }, {
  transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
});
/** Like `add`, but each spot counts by how well the scan saw it in this resting position. */
const MOST_FRAMES = 90;
const addSeen = quad(/* glsl */ `
  uniform sampler2D map, normals; uniform float weight, position, positions; uniform int count; uniform vec4 from[${MOST_FRAMES}];
  void main() {
    vec4 light = texture2D(map, at);
    vec3 n = normalize(texture2D(normals, at).xyz + 1e-9);
    float here = 1e-5, all = 1e-5 * positions;
    for (int i = 0; i < count; i++) { float w = pow(max(0., dot(n, from[i].xyz)), 2.); all += w; if (from[i].w == position) here += w; }
    gl_FragColor = light * weight * here / all;
  }`, {
  map: { value: null }, normals: { value: null }, weight: { value: 1 }, position: { value: 0 }, positions: { value: 1 }, count: { value: 0 },
  from: { value: Array.from({ length: MOST_FRAMES }, () => new THREE.Vector4()) },
}, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
/** Which way the surface faces, in the object's own axes. */
const facing = new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: { toObject: { value: new THREE.Matrix3() } },
  vertexShader: 'varying vec3 n; uniform mat3 toObject; void main() { n = toObject * mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec3 n; void main() { gl_FragColor = vec4(normalize(n) * (gl_FrontFacing ? 1. : -1.), 1.); }',
});

/** What the phone does to the light: exposure, white balance, darker corners, curve, noise. */
const develop = quad(/* glsl */ `
  uniform sampler2D map; uniform vec3 gain; uniform float seed;
  ${CURVE_GLSL}
  uint mixed(uint v) { v = v * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }
  float hash(vec2 p, float s) { return float(mixed(uint(p.x) + mixed(uint(p.y) + mixed(uint(s * 100.))))) / 4294967295.; }
  float bell(vec2 p, float s) { return sqrt(-2. * log(max(hash(p, s), 1e-5))) * cos(6.2831853 * hash(p, s + 17.3)); }
  void main() {
    vec2 d = (at - .5) * vec2(1080. / 1920., 1.);
    vec3 light = texture2D(map, at).rgb * gain * (1. - .32 * dot(d, d));
    vec3 c = curve(light);
    float amount = .003 + .007 * sqrt(1. - clamp(dot(c, vec3(.33)), 0., 1.));
    vec2 px = floor(gl_FragCoord.xy);
    c += amount * (bell(px, seed) + .6 * bell(floor(px / 2.), seed + 3.));
    c += amount * .55 * vec3(bell(floor(px / 3.), seed + 5.), 0., bell(floor(px / 3.), seed + 7.));
    gl_FragColor = vec4(c, 1.);
  }`, { map: { value: null }, gain: { value: V(1, 1, 1) }, seed: { value: 0 } });

const black = new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide }), white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });

let set, scene, room, hand, holder, made, plan, lights, camera, buffers;
const LENS = { vertical: 60 * RAD, horizontal: 0 };

function open(name, vertical = 60) {
  LENS.vertical = vertical * RAD;
  LENS.horizontal = 2 * Math.atan((Math.tan(LENS.vertical / 2) * WIDTH) / HEIGHT);
  const [object, motion] = name.split('-');
  made = makeObject(object);
  plan = planScan(object, motion, made, LENS);
  scene = new THREE.Scene();
  room = makeRoom(name);
  lights = makeLights(scene);
  hand = makeHand(made.grip, made.size.y / 2);
  hand.visible = false;
  holder = new THREE.Group();
  holder.add(made.object);
  scene.add(room, hand, holder);
  camera = new THREE.PerspectiveCamera(vertical, WIDTH / HEIGHT, 0.02, 12);
  buffers = { sample: target(WIDTH, HEIGHT, THREE.HalfFloatType), sum: target(WIDTH, HEIGHT, THREE.FloatType), mask: target(WIDTH, HEIGHT, THREE.HalfFloatType), maskSum: target(WIDTH, HEIGHT, THREE.FloatType) };
  buffers.sample.texture.colorSpace = THREE.LinearSRGBColorSpace;

  // What shiny things reflect: the room itself, seen from where the object stands.
  lights.sample(0.5, 0.3, 0.1, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  holder.visible = false;
  scene.environment = pmrem.fromScene(scene, 0.02, 0.05, 12, { position: V(0, 0.09, 0) }).texture;
  scene.environmentIntensity = 0.45;
  holder.visible = true;
  set = { name, object, motion };
  const focal = HEIGHT / 2 / Math.tan(LENS.vertical / 2);
  return {
    set: name, object, motion, width: WIDTH, height: HEIGHT, fov_vertical_deg: vertical, focal, cx: WIDTH / 2, cy: HEIGHT / 2,
    object_size_m: made.size.toArray(), object_radius_m: made.radius, frame_count: plan.frames.length, holdout_count: HOLDS.length,
  };
}

const place = (group, { p, q }) => { group.position.copy(p); group.quaternion.copy(q); group.updateMatrixWorld(true); };

/** World-to-camera with x right, y down, z forward, for a camera and a body that are both placed in the room. */
function relative(cam, body) {
  const m = new THREE.Matrix4().compose(cam.p, cam.q, V(1, 1, 1)).invert().multiply(new THREE.Matrix4().compose(body.p, body.q, V(1, 1, 1)));
  const e = m.elements;
  return { R: [e[0], e[4], e[8], -e[1], -e[5], -e[9], -e[2], -e[6], -e[10]], t: [e[12], -e[13], -e[14]] };
}

function clear(buffer) {
  renderer.setRenderTarget(buffer);
  renderer.clear();
}

/** Adds one sub-sample of the scene, and of the object's outline, to the running sums. */
function expose(weight, withMask) {
  renderer.shadowMap.needsUpdate = true;
  clear(buffers.sample);
  renderer.render(scene, camera);
  accumulate(buffers.sample, buffers.sum, weight);
  if (!withMask) return;
  const { environment } = scene;
  scene.environment = null;
  clear(buffers.mask);
  renderer.autoClear = false;
  const handWasVisible = hand.visible;
  holder.visible = false;
  scene.overrideMaterial = black;
  renderer.render(scene, camera);
  room.visible = hand.visible = false;
  holder.visible = true;
  scene.overrideMaterial = white;
  renderer.render(scene, camera);
  room.visible = true;
  hand.visible = handWasVisible;
  scene.overrideMaterial = null;
  scene.environment = environment;
  renderer.autoClear = true;
  accumulate(buffers.mask, buffers.maskSum, weight);
}

function exposeAlone(weight) {
  renderer.shadowMap.needsUpdate = true;
  clear(buffers.sample);
  renderer.render(scene, camera);
  drawNormals(buffers.normals, camera);
  addSeen.uniforms.map.value = buffers.sample.texture;
  addSeen.uniforms.normals.value = buffers.normals.texture;
  addSeen.uniforms.weight.value = weight;
  renderer.autoClear = false;
  renderer.setRenderTarget(buffers.sum);
  renderer.render(addSeen.scene, quadCamera);
  renderer.autoClear = true;
}

function drawNormals(buffer, view) {
  const { environment } = scene;
  scene.environment = null;
  scene.overrideMaterial = facing;
  clear(buffer);
  renderer.render(scene, view);
  scene.overrideMaterial = null;
  scene.environment = environment;
}

function accumulate(from, to, weight) {
  add.uniforms.map.value = from.texture;
  add.uniforms.weight.value = weight;
  renderer.autoClear = false;
  renderer.setRenderTarget(to);
  renderer.render(add.scene, quadCamera);
  renderer.autoClear = true;
}

function readTopDown(buffer, w, h) {
  const px = new Float32Array(w * h * 4), out = new Float32Array(w * h * 4);
  renderer.readRenderTargetPixels(buffer, 0, 0, w, h, px);
  for (let y = 0; y < h; y++) out.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  return out;
}

async function frame(i) {
  const f = plan.frames[i], random = randomFrom(`${set.name} frame ${i}`);
  const focal = HEIGHT / 2 / Math.tan(LENS.vertical / 2);
  const smeared = Math.hypot(...f.smear) > 6, samples = smeared || f.hand ? 48 : 32;
  const middle = plan.cameraAt(f.t), body = plan.objectAt(f.t), focus = middle.p.distanceTo(body.p);

  clear(buffers.sum);
  clear(buffers.maskSum);
  for (let s = 0; s < samples; s++) {
    const shutter = (((s * 7 + 3) % samples) + 0.5) / samples - 0.5, t = f.t + shutter * EXPOSURE_SECONDS;
    const cam = plan.cameraAt(t);
    cam.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((f.smear[1] * shutter) / focal, (f.smear[0] * shutter) / focal, 0)));
    const r = LENS_RADIUS * Math.sqrt(halton(s, 5)), a = 2 * Math.PI * halton(s, 7), lx = r * Math.cos(a), ly = r * Math.sin(a);
    camera.position.copy(cam.p).add(V(lx, ly, 0).applyQuaternion(cam.q));
    camera.quaternion.copy(cam.q);
    camera.setViewOffset(WIDTH, HEIGHT, halton(s, 2) - 0.5 - (focal * lx) / focus, halton(s, 3) - 0.5 + (focal * ly) / focus, WIDTH, HEIGHT);
    camera.updateMatrixWorld(true);
    place(holder, plan.objectAt(t));
    const h = plan.handAt(t);
    hand.visible = !!h;
    if (h) { hand.position.copy(h.p); hand.rotation.y = h.yaw; hand.scale.set(1 + 0.25 * h.open, 1, 1); hand.updateMatrixWorld(true); }
    lights.sample(halton(s, 11), halton(s, 13), (((s * 5) % samples) + 0.5) / samples, halton(s, 3));
    expose(1 / samples, true);
  }

  const mask = readTopDown(buffers.maskSum, WIDTH, HEIGHT), grey = new Uint8Array(WIDTH * HEIGHT);
  let covered = 0;
  for (let k = 0; k < grey.length; k++) { grey[k] = Math.round(255 * Math.min(1, mask[k * 4])); covered += mask[k * 4]; }

  const drift = (seconds, k) => Math.sin((f.t * 2 * Math.PI) / seconds + k);
  const level = BRIGHTNESS * (1 + 0.05 * drift(17, 1) + 0.025 * (random() - 0.5)), warmth = 0.025 * drift(23, 2) + 0.01 * (random() - 0.5);
  develop.uniforms.map.value = buffers.sum.texture;
  develop.uniforms.gain.value.set(level * (1 + warmth), level, level * (1 - warmth));
  develop.uniforms.seed.value = (i * 7.31) % 97;
  renderer.setRenderTarget(null);
  renderer.render(develop.scene, quadCamera);
  const jpg = await new Promise((resolve) => renderer.domElement.toBlob(resolve, 'image/jpeg', 0.85));

  // What the phone's own motion sensor would say, a little late and slowly drifting.
  const late = plan.cameraAt(f.t - 0.03), noise = () => 0.4 * RAD * (random() - 0.5);
  const turn = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 0.7 + ((4 * RAD) / 60) * f.t)
    .multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2)).multiply(late.q)
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(noise(), noise(), noise())));

  const project = (t, sign) => {
    const { R, t: d } = relative(plan.cameraAt(t), plan.objectAt(t));
    return [(focal * d[0]) / d[2] + sign * 0.5 * f.smear[0], (focal * d[1]) / d[2] + sign * 0.5 * f.smear[1], R];
  };
  const [x0, y0] = project(f.t - EXPOSURE_SECONDS / 2, -1), [x1, y1] = project(f.t + EXPOSURE_SECONDS / 2, 1);
  const pose = relative(middle, body);
  return {
    jpg: await base64(jpg),
    mask: await base64(await png(grey, WIDTH, HEIGHT, 1)),
    truth: {
      time: Math.round(f.t * 1000), seg: f.seg, hand: !!f.hand, R: pose.R, t: pose.t, f: focal, turn: turn.toArray(),
      blur_px: +Math.hypot(x1 - x0, y1 - y0).toFixed(1), object_share: +(covered / (WIDTH * HEIGHT)).toFixed(4),
      gain: develop.uniforms.gain.value.toArray(), room: relative(middle, { p: V(0, 0, 0), q: new THREE.Quaternion() }),
    },
  };
}

// Clean views for scoring: rings around the object from straight above to straight below.
const HOLDS = [[86, 1], [55, 4], [30, 5], [5, 5], [-25, 5], [-55, 3], [-86, 1]].flatMap(([up, n], ring) =>
  Array.from({ length: n }, (_, k) => ({ elevation: up, azimuth: ((k + 0.37 * ring) / n) * 360 })));

const direction = ({ azimuth, elevation }) => V(Math.sin(azimuth * RAD) * Math.cos(elevation * RAD), Math.sin(elevation * RAD), Math.cos(azimuth * RAD) * Math.cos(elevation * RAD));

/** From which directions the scan saw the object, in the object's own frame, by resting position. */
function scannedDirections() {
  return plan.frames.filter((f) => f.seg >= 0).map((f) => {
    const cam = plan.cameraAt(f.t), body = plan.objectAt(f.t);
    return { seg: f.seg, d: cam.p.sub(body.p).applyQuaternion(body.q.clone().invert()).normalize() };
  });
}

function objectCamera(d, distance) {
  const p = d.clone().multiplyScalar(distance), up = Math.abs(d.y) > 0.99 ? V(0, 0, -Math.sign(d.y)) : V(0, 1, 0);
  return { p, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p, V(0, 0, 0), up)) };
}

/**
 * Draws the object alone. A splat holds the light that fell on the object while
 * it was scanned, so when it lay in several positions, each spot is lit like the
 * positions in which the scan saw it. That must not depend on the viewpoint, or
 * no splat could ever match all views.
 */
function drawAlone(d, distance, size, samples) {
  const seen = scannedDirections();
  seen.forEach((s, i) => addSeen.uniforms.from.value[i].set(s.d.x, s.d.y, s.d.z, s.seg));
  addSeen.uniforms.count.value = seen.length;
  addSeen.uniforms.positions.value = plan.poses.length;
  const cam = objectCamera(d, distance), fov = 2 * Math.atan(Math.tan(Math.asin(Math.min(0.9, made.radius / distance))) * 1.08);
  const view = new THREE.PerspectiveCamera(fov / RAD, 1, 0.02, 5);
  room.visible = hand.visible = false;
  const large = camera, kept = buffers;
  camera = view;
  buffers = holdBuffers(size);
  clear(buffers.sum);
  plan.poses.forEach((pose, k) => {
    place(holder, pose);
    facing.uniforms.toObject.value.setFromMatrix4(holder.matrixWorld).transpose();
    addSeen.uniforms.position.value = k;
    view.position.copy(cam.p).applyQuaternion(pose.q).add(pose.p);
    view.quaternion.copy(pose.q).multiply(cam.q);
    for (let s = 0; s < samples; s++) {
      view.setViewOffset(size, size, halton(s, 2) - 0.5, halton(s, 3) - 0.5, size, size);
      view.updateMatrixWorld(true);
      lights.sample(halton(s, 11), halton(s, 13), (s + 0.5) / samples, halton(s, 3));
      exposeAlone(1 / samples);
    }
  });
  const px = readTopDown(buffers.sum, size, size);
  camera = large;
  buffers = kept;
  room.visible = true;
  const pose = relative(cam, { p: V(0, 0, 0), q: new THREE.Quaternion() });
  return { px, pose, focal: size / 2 / Math.tan(fov / 2), cam, fov, nearest: Math.min(...seen.map((s) => d.angleTo(s.d))) / RAD };
}

const sized = new Map();
function holdBuffers(size) {
  if (!sized.has(size)) sized.set(size, { sample: target(size, size, THREE.HalfFloatType), normals: target(size, size, THREE.HalfFloatType), sum: target(size, size, THREE.FloatType) });
  return sized.get(size);
}

async function hold(k) {
  const { px, pose, focal, nearest } = drawAlone(direction(HOLDS[k]), 0.3, HOLD, 48), out = new Uint8Array(px.length);
  for (let i = 0; i < px.length; i += 4) {
    const a = Math.min(1, px[i + 3]);
    if (a > 0) for (let c = 0; c < 3; c++) out[i + c] = Math.round(255 * Math.min(1, curve((BRIGHTNESS * px[i + c]) / a)));
    out[i + 3] = Math.round(255 * a);
  }
  return { png: await base64(await png(out, HOLD, HOLD, 4)), truth: { ...pose, f: focal, cx: HOLD / 2, cy: HOLD / 2, width: HOLD, height: HOLD, ...HOLDS[k], nearest_scan_view_deg: +nearest.toFixed(1) } };
}

/**
 * A splat made straight from the model, to prove the scorer right: many small
 * discs on the surface, coloured from clean pictures taken from other
 * directions than the holdout views. `move` places it in a solver's own space.
 */
async function idealSplat(move) {
  const cell = set.object === 'basket' ? 0.00016 : 0.0003; // Wires need finer discs.
  const { PackedSplats, writeSpz } = await import('@sparkjsdev/spark');
  const VIEWS = 60, size = 1024, distance = 0.3, cells = new Map();
  const surface = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { toObject: { value: new THREE.Matrix4() } },
    vertexShader: 'varying vec3 where; uniform mat4 toObject; void main() { vec4 w = modelMatrix * vec4(position, 1.); where = (toObject * w).xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec3 where; void main() { gl_FragColor = vec4(where, 1.); }',
  });
  for (let v = 0; v < VIEWS; v++) {
    const y = 1 - (2 * (v + 0.5)) / VIEWS, r = Math.sqrt(1 - y * y), d = V(r * Math.cos(v * 2.39996), y, r * Math.sin(v * 2.39996));
    const { px, cam, fov } = drawAlone(d, distance, size, 8), spot = target(size, size, THREE.FloatType), sides = target(size, size, THREE.FloatType);
    const view = new THREE.PerspectiveCamera(fov / RAD, 1, 0.02, 5);
    place(holder, { p: V(0, 0, 0), q: new THREE.Quaternion() });
    view.position.copy(cam.p);
    view.quaternion.copy(cam.q);
    view.updateMatrixWorld(true);
    room.visible = hand.visible = false;
    scene.overrideMaterial = surface;
    clear(spot);
    renderer.render(scene, view);
    scene.overrideMaterial = null;
    facing.uniforms.toObject.value.identity();
    drawNormals(sides, view);
    room.visible = true;
    const at = readTopDown(spot, size, size), side = readTopDown(sides, size, size);
    spot.dispose();
    sides.dispose();
    const P = (i) => V(at[i], at[i + 1], at[i + 2]);
    for (let yy = 1; yy < size - 1; yy++) for (let x = 1; x < size - 1; x++) {
      const i = (yy * size + x) * 4;
      if (px[i + 3] < 0.999 || !at[i + 3] || !at[i + 7] || !at[i + size * 4 + 3]) continue;
      const p = P(i), dx = P(i + 4).sub(p), dy = P(i + size * 4).sub(p);
      if (dx.length() > 0.003 || dy.length() > 0.003) continue; // The next pixel is on another part.
      const n = V(side[i], side[i + 1], side[i + 2]), front = n.dot(d);
      if (front < 0.25) continue;
      const key = `${Math.round(p.x / cell)},${Math.round(p.y / cell)},${Math.round(p.z / cell)}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { w: 0, p: V(0, 0, 0), n: V(0, 0, 0), rgb: [0, 0, 0] }));
      const w = front * front;
      c.w += w;
      c.p.addScaledVector(p, w);
      c.n.addScaledVector(n, w);
      for (let k = 0; k < 3; k++) c.rgb[k] += w * curve(BRIGHTNESS * px[i + k]);
    }
  }
  const splats = new PackedSplats({ maxSplats: cells.size }), spin = new THREE.Quaternion(...move.quaternion), shift = V(...move.translate);
  // Discs reach past the surface at the outline, so they sit a little below it.
  const wide = cell * 0.7 * move.scale, inset = cell;
  for (const c of cells.values()) {
    const q = spin.clone().multiply(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), c.n.normalize()));
    splats.pushSplat(c.p.divideScalar(c.w).addScaledVector(c.n, -inset).multiplyScalar(move.scale).applyQuaternion(spin).add(shift), V(wide, wide, wide * 0.15), q, 1, new THREE.Color(...c.rgb.map((v) => v / c.w)));
  }
  const { fileBytes } = await writeSpz(splats, { version: 3, maxSh: 0 });
  return { spz: await base64(new Blob([fileBytes])), count: cells.size };
}

window.studio = { open, frame, hold, idealSplat };
