// The desk and room around the object, the lights, and the hand.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { randomFrom } from './random.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const NOISE = /* glsl */ `
  varying vec3 vLocal;
  float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { return .5 * noise(p) + .25 * noise(p * 2.03) + .13 * noise(p * 4.1) + .07 * noise(p * 8.3); }
`;

/** A material whose colour is worked out per pixel, so it never repeats and stays sharp up close. */
function procedural(body, options) {
  const m = new THREE.MeshStandardMaterial(options);
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE).replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 p = vLocal; ${body} }`);
  };
  m.customProgramCacheKey = () => body;
  return m;
}

const oak = (light, dark, pores = 1) => procedural(/* glsl */ `
  float bend = .012 * fbm(vec3(p.x * 1.7, p.z * 5., 3.)) + .004 * noise(vec3(p.x * 9., p.z * 20., 1.));
  float across = p.z + bend * 2.5;
  float figure = fbm(vec3(p.x * 1.3, across * 26., 7.));
  float band = smoothstep(.25, .75, fbm(vec3(p.x * 3., across * 110., 2.)));
  float streak = noise(vec3(p.x * 14., across * 900., 5.));
  float fine = noise(vec3(p.x * 60., across * 2600., 9.));
  // Pores: short dark dashes along the grain, denser in the dark bands.
  float dash = 0.;
  for (float k = 0.; k < 2.; k++) {
    float rows = 1050. + 730. * k, row = floor(across * rows);
    vec2 cell = vec2(p.x * (95. + 120. * k) + 31. * hash(vec3(row, 4. + k, 2.)), across * rows);
    float chance = hash(vec3(floor(cell), 11. + k)), reach = .12 + .38 * hash(vec3(floor(cell), 23. + k));
    dash += step(.8 - .25 * band, chance) * (.25 + .75 * hash(vec3(floor(cell), 31.))) * smoothstep(reach, reach * .4, abs(fract(cell.x) - .5)) * smoothstep(.5, .1, abs(fract(cell.y) - .5));
  }
  float t = .55 * figure + .32 * band + .22 * streak + .1 * fine;
  diffuseColor.rgb = mix(${light}, ${dark}, clamp(t * 1.15 - .1, 0., 1.)) * (1. - .4 * min(dash, 1.) * ${pores.toFixed(1)});
  diffuseColor.rgb *= .9 + .2 * fbm(vec3(p.x * 4., p.z * 4., 0.));
`, { roughness: 0.55 });

function picture(w, h, draw, options = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.7, ...options });
}
const plain = (color, roughness = 0.8, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });

export function makeRoom(name) {
  const room = new THREE.Group(), random = randomFrom('room ' + name);
  const add = (geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], parent = room) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(...position);
    m.rotation.set(...rotation);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const wander = (range) => (random() - 0.5) * range;

  // Desk.
  add(new RoundedBoxGeometry(1.5, 0.028, 0.9, 3, 0.004), oak('vec3(.50,.32,.17)', 'vec3(.25,.14,.065)'), [0.05 + wander(0.2), -0.014, -0.1 + wander(0.05)]);
  for (const [x, z] of [[-0.62, -0.48], [0.72, -0.48], [-0.62, 0.28], [0.72, 0.28]]) add(new THREE.CylinderGeometry(0.02, 0.016, 0.7, 20), plain('#2a2a2c', 0.5), [x, -0.378, z]);

  // Laptop, open, a little to the right.
  const laptop = new THREE.Group();
  laptop.position.set(0.29 + wander(0.05), 0, -0.3 + wander(0.04));
  laptop.rotation.y = -0.42 + wander(0.25);
  room.add(laptop);
  const alu = plain('#8d9096', 0.38, { metalness: 0.6 });
  add(new RoundedBoxGeometry(0.304, 0.011, 0.212, 4, 0.004), alu, [0, 0.0065, 0], [0, 0, 0], laptop);
  const keys = picture(1600, 720, (x, w, h) => {
    x.fillStyle = '#1b1c1e'; x.fillRect(0, 0, w, h);
    const rows = ['`1234567890-=', 'QWERTYUIOP[]', "ASDFGHJKL;'", 'ZXCVBNM,./'];
    x.font = '34px sans-serif'; x.textAlign = 'center';
    rows.forEach((row, r) => { const y = 90 + r * 128, x0 = 26 + r * 52, step = 113; [...row].forEach((c, i) => { x.fillStyle = '#2f3134'; x.beginPath(); x.roundRect(x0 + i * step, y, 101, 114, 12); x.fill(); x.fillStyle = '#d9dadb'; x.fillText(c, x0 + i * step + 50, y + 70); }); });
    x.fillStyle = '#2f3134'; for (let i = 0; i < 14; i++) { x.beginPath(); x.roundRect(26 + i * 112, 14, 100, 62, 10); x.fill(); }
    for (const [a, b] of [[26, 100], [140, 100], [254, 100], [370, 130], [514, 520], [1048, 130], [1192, 100], [1306, 100], [1420, 100]]) { x.beginPath(); x.roundRect(a, 604, b, 104, 12); x.fill(); }
  }, { roughness: 0.6 });
  add(new THREE.PlaneGeometry(0.27, 0.108), keys, [0, 0.0122, -0.036], [-Math.PI / 2, 0, 0], laptop);
  add(new THREE.PlaneGeometry(0.115, 0.066), plain('#85888e', 0.3, { metalness: 0.4 }), [0, 0.0123, 0.066], [-Math.PI / 2, 0, 0], laptop);
  const lid = new THREE.Group();
  lid.position.set(0, 0.011, -0.104);
  lid.rotation.x = -0.36;
  laptop.add(lid);
  add(new RoundedBoxGeometry(0.304, 0.206, 0.005, 3, 0.002), alu, [0, 0.103, -0.003], [0, 0, 0], lid);
  const code = picture(1600, 1060, (x, w, h) => {
    x.fillStyle = '#0c0d16'; x.fillRect(0, 0, w, h);
    x.font = '26px monospace';
    for (let r = 0; r < 28; r++) { let a = 60 + Math.floor(random() * 4) * 44; while (a < w * (0.4 + 0.5 * random())) { x.fillStyle = ['#e59a3b', '#7fd1c7', '#b9bdd8', '#d86d8b', '#7d8fe0'][Math.floor(random() * 5)]; const n = 2 + Math.floor(random() * 9); x.fillText('abcdefghijklmnopqrstuvwxyz(){}=.;'.slice(Math.floor(random() * 22)).slice(0, n), a, 70 + r * 36); a += (n + 1) * 15.6; } }
  }, { roughness: 0.25 });
  code.emissiveMap = code.map;
  code.emissive.set('#ffffff');
  code.emissiveIntensity = 0.7;
  add(new THREE.PlaneGeometry(0.292, 0.193), code, [0, 0.106, 0.0001], [0, 0, 0], lid);

  // Cables lying on the desk.
  const cable = (points, radius, color) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, z, y]) => V(x + wander(0.03), y ?? radius, z + wander(0.03)))), 160, radius, 10), plain(color, 0.45));
  cable([[-0.72, -0.12], [-0.45, -0.2], [-0.24, -0.1], [-0.17, -0.2], [0.0, -0.24], [0.11, -0.2]], 0.0019, '#e9e8e4');
  add(new RoundedBoxGeometry(0.017, 0.006, 0.009, 3, 0.002), plain('#e9e8e4', 0.4), [0.115, 0.003, -0.2], [0, 0.4, 0]);
  cable([[-0.7, -0.4], [-0.4, -0.3], [-0.2, -0.36], [-0.05, -0.42], [0.08, -0.52]], 0.0024, '#26272a');
  cable([[0.62, 0.1], [0.42, 0.16], [0.25, 0.27], [0.05, 0.25], [-0.1, 0.33], [-0.2, 0.42]], 0.0018, '#dcdad4');

  // A printed coaster, a notebook, a pen, a phone-sized dark slab.
  const print = picture(768, 768, (x, w) => {
    x.fillStyle = '#c8c1ba'; x.fillRect(0, 0, w, w);
    for (let i = 0; i < 700; i++) { x.globalAlpha = 0.05 + random() * 0.13; x.fillStyle = random() < 0.55 ? '#4b4a55' : '#f3ebe0'; const r = 5 + random() ** 3 * 120; x.beginPath(); x.arc(random() * w, random() * w, r, 0, 7); x.fill(); }
    x.globalAlpha = 1;
  });
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.005, 64), [plain('#c8c1ba'), print, print], [-0.24 + wander(0.03), 0.0025, -0.24 + wander(0.03)]);
  const notes = picture(1024, 1400, (x, w, h) => {
    x.fillStyle = '#f0ebdd'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#b9c6d6'; x.lineWidth = 2; for (let y = 150; y < h; y += 56) { x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); }
    x.strokeStyle = '#23345e'; x.lineWidth = 4;
    for (let r = 0; r < 15; r++) { let a = 90; const y = 138 + r * 56; while (a < w * (0.55 + random() * 0.35)) { const n = 3 + Math.floor(random() * 7); x.beginPath(); x.moveTo(a, y); for (let i = 0; i < n * 3; i++) { a += 7; x.lineTo(a, y - random() * (i % 3 ? 20 : 34)); } x.stroke(); a += 24; } }
    x.strokeStyle = '#a7352b'; x.lineWidth = 6; x.strokeRect(120, 1050, 330, 210); x.beginPath(); x.arc(640, 1150, 110, 0, 7); x.stroke();
  }, { roughness: 0.9 });
  const cover = plain('#3a4f41');
  add(new THREE.BoxGeometry(0.148, 0.009, 0.21), [cover, cover, notes, cover, cover, cover], [-0.3 + wander(0.05), 0.0045, 0.14 + wander(0.05)], [0, 0.3 + wander(0.5), 0]);
  add(new THREE.CapsuleGeometry(0.0042, 0.128, 6, 20), plain('#1c2c52', 0.3), [-0.19 + wander(0.02), 0.0042, 0.2], [Math.PI / 2, 0, 0.9 + wander(0.5)]);
  add(new RoundedBoxGeometry(0.075, 0.03, 0.045, 4, 0.008), plain('#e2e0da', 0.35), [0.33 + wander(0.05), 0.015, 0.17 + wander(0.05)], [0, 0.5, 0]);
  add(new THREE.CylinderGeometry(0.036, 0.032, 0.09, 48), plain('#394a63', 0.3), [-0.42, 0.045, -0.33 + wander(0.05)]);

  // Walls, floor, and what stands in the room.
  const paint = (r, g, b) => procedural(`diffuseColor.rgb = vec3(${r},${g},${b}) * (.93 + .14 * fbm(p * 1.3) + .05 * noise(p * 160.));`, { roughness: 0.95 });
  const wall = paint('.62', '.57', '.50');
  add(new THREE.PlaneGeometry(4.6, 2.7), wall, [0, 0.62, -0.78]).castShadow = false;
  add(new THREE.PlaneGeometry(4.6, 2.7), paint('.55', '.54', '.52'), [0, 0.62, 2.7], [0, Math.PI, 0]).castShadow = false;
  add(new THREE.PlaneGeometry(3.6, 2.7), wall, [-1.7, 0.62, 1], [0, Math.PI / 2, 0]).castShadow = false;
  add(new THREE.PlaneGeometry(3.6, 2.7), wall, [2.2, 0.62, 1], [0, -Math.PI / 2, 0]).castShadow = false;
  add(new THREE.PlaneGeometry(4.6, 3.6), plain('#cfcac0', 0.95), [0, 1.95, 1], [Math.PI / 2, 0, 0]).castShadow = false;
  const floor = add(new THREE.BoxGeometry(4.6, 0.02, 3.6), procedural(/* glsl */ `
    float row = floor(p.z / .12), plank = floor(p.x / .9 + .37 * row);
    float tone = hash(vec3(plank, row, 3.));
    float grain = fbm(vec3(p.x * 5. + tone * 50., p.z * 130., tone * 9.));
    diffuseColor.rgb = mix(vec3(.17,.10,.06), vec3(.33,.21,.12), .55 * grain + .5 * tone);
    diffuseColor.rgb *= smoothstep(0., .003, abs(fract(p.z / .12) - .0) * .12) * .7 + .3;
  `, { roughness: 0.5 }), [0, -0.74, 1]);
  floor.castShadow = false;
  add(new RoundedBoxGeometry(1.7, 0.02, 1.2, 3, 0.008), procedural(/* glsl */ `
    float weave = .5 + .5 * sin(p.x * 900.) * sin(p.z * 900.);
    vec2 d = abs(fract(p.xz * 4.) - .5);
    float diamond = step(d.x + d.y, .33) - step(d.x + d.y, .2);
    diffuseColor.rgb = mix(vec3(.46,.36,.27), vec3(.30,.09,.07), diamond) * (.75 + .25 * weave) * (.8 + .4 * noise(p * 40.));
  `, { roughness: 1 }), [0.1, -0.725, 1.15]);
  // Seat with a cushion on the near side of the desk.
  add(new RoundedBoxGeometry(0.95, 0.36, 0.6, 5, 0.07), procedural('diffuseColor.rgb = vec3(.23,.27,.29) * (.7 + .5 * noise(p * vec3(700.,700.,700.)) + .2 * fbm(p * 9.));', { roughness: 1 }), [0.35, -0.52, 1.2]);
  add(new RoundedBoxGeometry(0.95, 0.5, 0.18, 5, 0.07), procedural('diffuseColor.rgb = vec3(.22,.26,.28) * (.7 + .5 * noise(p * vec3(700.)) + .2 * fbm(p * 9.));', { roughness: 1 }), [0.35, -0.2, 1.48]);
  const cushion = new THREE.SphereGeometry(0.2, 64, 48);
  const cp = cushion.attributes.position;
  for (let i = 0; i < cp.count; i++) { // Pushes a ball out towards the corners of a square, and flattens it.
    const x = cp.getX(i) / 0.2, y = cp.getY(i) / 0.2, z = cp.getZ(i) / 0.2;
    const f = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.55) * 0.2;
    cp.setXYZ(i, f(x), f(y), z * 0.075 + 0.004 * Math.sin(x * 9 + y * 5));
  }
  cushion.computeVertexNormals();
  add(cushion, procedural(/* glsl */ `
    float stripe = smoothstep(.3, .34, abs(fract((p.x + p.y) * 9.) - .5));
    diffuseColor.rgb = mix(vec3(.62,.30,.08), vec3(.66,.58,.42), stripe) * (.7 + .5 * noise(p * 900.)) * (.8 + .4 * fbm(p * 14.));
  `, { roughness: 1 }), [0.12 + wander(0.2), -0.17, 1.32], [-0.3, 0.2, 0.12 + wander(0.4)]);
  // Pictures, a shelf with books, a plant.
  const art = (seedColour) => picture(512, 700, (x, w, h) => {
    x.fillStyle = '#efe9dc'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) { x.globalAlpha = 0.75; x.fillStyle = `hsl(${seedColour + random() * 90} ${35 + random() * 35}% ${30 + random() * 40}%)`; x.beginPath(); x.ellipse(60 + random() * 390, 70 + random() * 560, 20 + random() * 130, 20 + random() * 90, random() * 3, 0, 7); x.fill(); }
    x.globalAlpha = 1; x.strokeStyle = '#2a2523'; x.lineWidth = 26; x.strokeRect(0, 0, w, h);
  });
  add(new THREE.BoxGeometry(0.42, 0.56, 0.02), art(180), [-0.42 + wander(0.2), 0.5, -0.765]);
  add(new THREE.BoxGeometry(0.3, 0.4, 0.02), art(10), [0.45 + wander(0.2), 0.62, -0.765]);
  add(new THREE.BoxGeometry(0.55, 0.75, 0.02), art(60), [-1.685, 0.5, 0.6], [0, Math.PI / 2, 0]);
  add(new THREE.BoxGeometry(0.6, 0.45, 0.02), art(230), [-0.6, 0.55, 2.68], [0, Math.PI, 0]);
  for (let s = 0; s < 4; s++) {
    add(new THREE.BoxGeometry(0.9, 0.02, 0.26), oak('vec3(.4,.24,.13)', 'vec3(.2,.1,.05)', 0.5), [2.02, -0.45 + s * 0.38, 0.6], [0, Math.PI / 2, 0]);
    for (let z = 0.2; z < 1.0; ) { const w = 0.018 + random() * 0.035, h = 0.18 + random() * 0.12; add(new THREE.BoxGeometry(0.17, h, w), plain(new THREE.Color().setHSL(random(), 0.25 + random() * 0.4, 0.15 + random() * 0.45), 0.8), [2.0, -0.44 + s * 0.38 + h / 2, z + w / 2]); z += w + (random() < 0.12 ? 0.08 : 0.001); }
  }
  add(new THREE.CylinderGeometry(0.13, 0.1, 0.24, 32), plain('#b9684a', 0.9), [-1.25, -0.61, -0.3]);
  for (let i = 0; i < 36; i++) { const a = random() * 7, tilt = 0.2 + random() * 0.9; const leaf = add(new THREE.SphereGeometry(0.16, 16, 10), plain(new THREE.Color().setHSL(0.3 + random() * 0.06, 0.4, 0.13 + random() * 0.12), 0.6), [-1.25 + Math.sin(a) * tilt * 0.25, -0.35 + random() * 0.5, -0.3 + Math.cos(a) * tilt * 0.25], [tilt * Math.cos(a), a, tilt * Math.sin(a)]); leaf.scale.set(0.3, 1, 0.05); }
  return room;
}

/** Lights that are moved a little for every sub-sample, which gives soft shadows and dark corners like real rooms. */
export function makeLights(scene) {
  const lamp = new THREE.SpotLight('#ffd5a6', 3.1, 0, 0.95, 1, 2);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(4096, 4096);
  lamp.shadow.camera.near = 0.4;
  lamp.shadow.camera.far = 4;
  lamp.shadow.bias = -0.0002;
  lamp.shadow.normalBias = 0.0005;
  lamp.shadow.radius = 1;
  const dome = new THREE.DirectionalLight('#fff', 1);
  dome.castShadow = true;
  dome.shadow.mapSize.set(2048, 2048);
  Object.assign(dome.shadow.camera, { left: -0.32, right: 0.32, top: 0.32, bottom: -0.32, near: 0.05, far: 2 });
  dome.shadow.bias = -0.0002;
  dome.shadow.normalBias = 0.0005;
  dome.shadow.radius = 1.5;
  scene.add(lamp, lamp.target, dome, dome.target, new THREE.HemisphereLight('#8f8a80', '#7a5a40', 0.55));
  lamp.target.position.set(0.02, 0, 0);
  const window = V(0.85, 0.45, 0.35).normalize(), warm = new THREE.Color('#ffe6cc'), cool = new THREE.Color('#cfe2ff');
  return {
    /** u1..u4 in 0..1. */
    sample(u1, u2, u3, u4) {
      const r = 0.075 * Math.sqrt(u1), a = u2 * Math.PI * 2;
      lamp.position.set(-0.5 + r * Math.cos(a), 0.82, 0.34 + r * Math.sin(a));
      const s = Math.sqrt(u3), b = u4 * Math.PI * 2, d = V(s * Math.cos(b), Math.sqrt(1 - u3) * 0.98 + 0.02, s * Math.sin(b)).normalize();
      dome.position.copy(d);
      dome.intensity = 0.8;
      const facing = Math.max(0, d.dot(window)) ** 3;
      dome.color.copy(warm).lerp(cool, Math.min(1, facing * 1.6)).multiplyScalar(0.75 + 2.6 * facing);
    },
  };
}

/** A right hand holding something `halfWidth` wide and `halfHeight` high around the origin. */
export function makeHand(halfWidth, halfHeight) {
  const g = new THREE.Group(), r = halfWidth, H = halfHeight;
  const skin = procedural(/* glsl */ `
    diffuseColor.rgb = mix(vec3(.62,.31,.20), vec3(.74,.43,.30), fbm(p * 45.)) * (.92 + .12 * noise(p * 1500.));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.60,.20,.14), .35 * smoothstep(.55, .8, fbm(p * 70. + 8.)));
  `, { roughness: 0.5 });
  const nail = plain('#e6b3a0', 0.25);
  const add = (geometry, material) => { const m = new THREE.Mesh(geometry, material); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const limb = (points, radii, material = skin) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p))), n = 40, geo = new THREE.TubeGeometry(curve, n, 1, 20);
    const pos = geo.attributes.position, c = V(0, 0, 0), q = V(0, 0, 0);
    const at = (t) => { const k = t * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(k)); return radii[i] + (radii[i + 1] - radii[i]) * (k - i); };
    for (let i = 0; i <= n; i++) { curve.getPointAt(i / n, c); for (let j = 0; j <= 20; j++) { const k = i * 21 + j; q.fromBufferAttribute(pos, k).sub(c).multiplyScalar(at(i / n)).add(c); pos.setXYZ(k, q.x, q.y, q.z); } }
    add(geo, material);
    for (const [p, radius] of [[points[0], radii[0]], [points[points.length - 1], radii[radii.length - 1]]]) add(new THREE.SphereGeometry(radius, 20, 14), material).position.set(...p);
  };
  const lengths = [1, 1.12, 1.05, 0.8];
  lengths.forEach((l, k) => {
    const z = 0.026 - k * 0.0175, thick = 0.0082 - 0.0006 * k;
    const tip = [r + 0.0075, H * (1.02 - 1.1 * l), z * 0.8];
    limb([[0.026, H + 0.043, z * 1.1 + 0.004], [r + 0.02, H + 0.032, z], [r + 0.0215, H * 0.55 + 0.006, z * 0.9], tip], [thick * 1.25, thick * 1.1, thick, thick * 0.86]);
    const n = add(new THREE.SphereGeometry(0.0055, 16, 10), nail);
    n.scale.set(0.35, 1.05, 0.8);
    n.position.set(tip[0] + 0.0062, tip[1] + 0.001, tip[2]);
  });
  const t = [-r - 0.0085, H * 0.1, 0.021];
  limb([[0.004, H + 0.042, 0.04], [-r * 0.6 - 0.008, H + 0.038, 0.044], [-r - 0.017, H * 0.75, 0.034], t], [0.014, 0.0118, 0.0102, 0.0092]);
  const n = add(new THREE.SphereGeometry(0.0068, 16, 10), nail);
  n.scale.set(0.35, 1.1, 0.85);
  n.position.set(t[0] - 0.0068, t[1] + 0.001, t[2]);
  limb([[-0.004, H + 0.045, 0.028], [0.012, H + 0.047, 0.012], [0.022, H + 0.043, -0.012]], [0.02, 0.022, 0.016]);
  limb([[0.008, H + 0.047, 0.01], [0.002, H + 0.062, 0.07], [-0.008, H + 0.085, 0.135]], [0.024, 0.024, 0.028]);
  limb([[-0.006, H + 0.08, 0.12], [-0.03, H + 0.12, 0.24], [-0.08, H + 0.18, 0.48]], [0.038, 0.043, 0.05], procedural('diffuseColor.rgb = vec3(.10,.13,.20) * (.7 + .6 * noise(p * 800.)) * (.7 + .6 * fbm(p * 22.));', { roughness: 1 }));
  return g;
}
