// The test objects. Sizes are in metres. Each builder returns a group that
// stands on its base with y up; `makeObject` centres it. The poster hangs on the wall.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TeapotGeometry } from 'three/addons/geometries/TeapotGeometry.js';
import { randomFrom } from './random.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mat = (color, roughness = 0.6, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, ...more });

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

function mesh(geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(...position);
  m.rotation.set(...rotation);
  m.scale.set(...scale);
  return m;
}

const tube = (points, radius, material, closed = false, n = 80) =>
  new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed), n, radius, 12, closed), material);

function roundedShape(w, h, r) {
  // r holds one radius per corner: bottom left, bottom right, top right, top left.
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r[0], -y);
  s.lineTo(x - r[1], -y);
  s.quadraticCurveTo(x, -y, x, -y + r[1]);
  s.lineTo(x, y - r[2]);
  s.quadraticCurveTo(x, y, x - r[2], y);
  s.lineTo(-x + r[3], y);
  s.quadraticCurveTo(-x, y, -x, y - r[3]);
  s.lineTo(-x, -y + r[0]);
  s.quadraticCurveTo(-x, -y, -x + r[0], -y);
  return s;
}

function cube() {
  const g = new THREE.Group(), size = 0.057, q = size / 3;
  g.add(mesh(new RoundedBoxGeometry(size * 0.965, size * 0.965, size * 0.965, 3, 0.002), mat('#0b0b0c', 0.45)));
  const faces = [
    [V(1, 0, 0), '#d8330f'], [V(-1, 0, 0), '#e8820c'], [V(0, 1, 0), '#ecead9'],
    [V(0, -1, 0), '#e9cf16'], [V(0, 0, 1), '#0f4f9e'], [V(0, 0, -1), '#159246'],
  ];
  const logo = canvasTexture(256, 256, (x) => {
    x.fillStyle = '#ecead9';
    x.fillRect(0, 0, 256, 256);
    x.translate(128, 128);
    x.fillStyle = '#1c63b8';
    for (let k = 0; k < 6; k++) {
      x.rotate(Math.PI / 3);
      x.beginPath();
      x.moveTo(8, 10); x.lineTo(74, 0); x.lineTo(58, 40); x.lineTo(24, 34);
      x.fill();
    }
    x.fillStyle = '#ecead9';
    x.fillRect(-6, -90, 12, 90);
  });
  for (const [n, color] of faces) {
    const face = new THREE.Group();
    face.quaternion.setFromUnitVectors(V(0, 0, 1), n);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      const centre = i === 0 && j === 0, w = q * 0.965;
      // Corners that meet at the holes beside the centre piece are cut rounder, as on a speed cube.
      const near = (cx, cy) => (centre ? 0.0062 : Math.abs(i + cx) < 1 && Math.abs(j + cy) < 1 ? 0.006 : i && j ? 0.0012 : 0.0012);
      const shape = roundedShape(w, w, [near(-0.5, -0.5), near(0.5, -0.5), near(0.5, 0.5), near(-0.5, 0.5)]);
      const tile = new THREE.ExtrudeGeometry(shape, { depth: 0.0009, bevelEnabled: true, bevelSize: 0.0004, bevelThickness: 0.0004, bevelSegments: 2, curveSegments: 8 });
      tile.translate(0, 0, size * 0.4825 - 0.0004);
      const m = mat(color, 0.32, { clearcoat: 0.25, clearcoatRoughness: 0.3 });
      face.add(mesh(tile, m, [i * q, j * q, 0]));
      if (centre && n.y === 1) face.add(mesh(new THREE.CircleGeometry(0.0072, 40), mat('#fff', 0.35, { map: logo }), [0, 0, size * 0.4825 + 0.001]));
    }
    g.add(face);
  }
  return g;
}

function mug() {
  const g = new THREE.Group(), R = 0.037, H = 0.086;
  const print = canvasTexture(2048, 768, (x, w, h) => {
    x.fillStyle = '#f1ece0';
    x.fillRect(0, 0, w, h);
    x.fillStyle = '#f0b429';
    x.beginPath(); x.arc(560, 260, 110, 0, 7); x.fill();
    const hills = ['#8fb8b0', '#3f7f86', '#1f4e5f'];
    hills.forEach((c, k) => {
      x.fillStyle = c;
      x.beginPath(); x.moveTo(0, h);
      for (let i = 0; i <= w; i += 8) x.lineTo(i, 400 + k * 95 - 70 * Math.sin((i / w) * Math.PI * 2 * (3 + k) + k * 2) - 30 * Math.sin((i / w) * Math.PI * 2 * (7 + 3 * k)));
      x.lineTo(w, h); x.fill();
    });
    const r = randomFrom('mug');
    x.fillStyle = '#d5573b';
    for (let i = 0; i < 26; i++) { const a = r() * w, b = 90 + r() * 200; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + 14, b - 16, a + 28, b); x.quadraticCurveTo(a + 42, b - 16, a + 56, b); x.lineTo(a + 28, b + 10); x.fill(); }
    x.fillStyle = '#fdf8ec';
    x.font = 'bold 120px Georgia';
    x.fillText('GOOD', 1230, 640); x.fillText('MORNING', 1130, 740);
    x.fillStyle = '#1f4e5f';
    x.fillRect(0, 24, w, 14);
  });
  const glaze = { clearcoat: 0.6, clearcoatRoughness: 0.12, side: THREE.DoubleSide };
  const wall = [[R - 0.003, 0], [R - 0.001, 0.0015], [R, 0.005], [R, H - 0.0015]].map((p) => new THREE.Vector2(...p));
  const outer = new THREE.LatheGeometry(wall, 96);
  const uv = outer.attributes.uv, pos = outer.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, pos.getY(i) / H);
  g.add(mesh(outer, mat('#fff', 0.35, { map: print, ...glaze })));
  const inner = [[R, H - 0.0015], [R - 0.0008, H], [R - 0.0025, H], [R - 0.0034, H - 0.002], [R - 0.0036, 0.008], [R - 0.008, 0.0045], [0, 0.004]].map((p) => new THREE.Vector2(...p));
  g.add(mesh(new THREE.LatheGeometry(inner, 96), mat('#f1ece0', 0.3, glaze)));
  const foot = [[0, 0.0015], [R - 0.008, 0.0015], [R - 0.007, 0], [R - 0.003, 0]].map((p) => new THREE.Vector2(...p));
  g.add(mesh(new THREE.LatheGeometry(foot, 96), mat('#cfc6b4', 0.7, { side: THREE.DoubleSide })));
  const stamp = canvasTexture(256, 256, (x) => { x.fillStyle = '#cfc6b4'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#444'; x.font = 'bold 44px sans-serif'; x.fillText('N. 27', 70, 120); x.font = '26px sans-serif'; x.fillText('stoneware', 68, 160); });
  g.add(mesh(new THREE.CircleGeometry(0.02, 48), mat('#fff', 0.7, { map: stamp }), [0, 0.0012, 0], [Math.PI / 2, 0, 0]));
  const handle = tube([[R - 0.002, 0.07, 0], [R + 0.012, 0.072, 0], [R + 0.0235, 0.06, 0], [R + 0.024, 0.042, 0], [R + 0.014, 0.024, 0], [R - 0.002, 0.018, 0]], 0.0046, mat('#1f4e5f', 0.3, glaze));
  handle.geometry.scale(1, 1, 1.35);
  g.add(handle);
  return g;
}

function teapot() {
  const geometry = new TeapotGeometry(0.034, 24, true, true, true, true, false);
  const g = new THREE.Group();
  g.add(mesh(geometry, mat('#7fa59a', 0.28, { side: THREE.DoubleSide, clearcoat: 0.35, clearcoatRoughness: 0.2 })));
  return g;
}

function figure() {
  const g = new THREE.Group(), skin = mat('#f0b98d', 0.45), dark = mat('#2b2a33', 0.5);
  const face = canvasTexture(1024, 512, (x, w, h) => {
    x.fillStyle = '#f0b98d'; x.fillRect(0, 0, w, h);
    // Sphere maps put +z a quarter of the way along from the right edge... so the face is drawn at 3/4.
    x.translate(w * 0.25, h * 0.53);
    for (const s of [-1, 1]) {
      x.fillStyle = '#fff'; x.beginPath(); x.ellipse(s * 48, 0, 26, 32, 0, 0, 7); x.fill();
      x.fillStyle = '#20303c'; x.beginPath(); x.ellipse(s * 44, 4, 14, 18, 0, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.beginPath(); x.arc(s * 44 + 5, -3, 5, 0, 7); x.fill();
      x.strokeStyle = '#59341f'; x.lineWidth = 9; x.beginPath(); x.moveTo(s * 24, -46); x.lineTo(s * 72, -52 + s * 5); x.stroke();
      x.fillStyle = '#ea8f7a'; x.beginPath(); x.arc(s * 84, 48, 17, 0, 7); x.fill();
    }
    x.fillStyle = '#8d2430'; x.beginPath(); x.arc(0, 48, 34, 0, Math.PI); x.fill();
    x.fillStyle = '#fff'; x.fillRect(-24, 48, 48, 9);
  });
  const shirt = canvasTexture(1024, 512, (x, w, h) => {
    x.fillStyle = '#e8e2d0'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#c8322d'; for (let i = 0; i < 6; i++) x.fillRect(0, i * 90 + 14, w, 44);
    x.fillStyle = '#f5c62c'; x.beginPath();
    for (let k = 0; k < 10; k++) { const a = (k * Math.PI) / 5 - Math.PI / 2, r = k % 2 ? 42 : 96; x.lineTo(w * 0.25 + Math.cos(a) * r, h * 0.5 + Math.sin(a) * r); }
    x.fill();
    x.fillStyle = '#2b2a33'; x.font = 'bold 190px sans-serif'; x.fillText('7', w * 0.7, h * 0.63);
  });
  const jeans = canvasTexture(512, 512, (x) => {
    x.fillStyle = '#2f5a93'; x.fillRect(0, 0, 512, 512);
    const r = randomFrom('jeans');
    for (let i = 0; i < 90; i++) { x.fillStyle = r() < 0.5 ? '#e8e2d0' : '#79a5d8'; x.beginPath(); x.arc(r() * 512, r() * 512, 7 + r() * 9, 0, 7); x.fill(); }
  });
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.CapsuleGeometry(0.0085, 0.016, 8, 24), mat('#fff', 0.7, { map: jeans }), [s * 0.0105, 0.021, 0]));
    g.add(mesh(new THREE.SphereGeometry(0.011, 32, 20), mat(s < 0 ? '#e8e2d0' : '#e8e2d0', 0.5), [s * 0.0115, 0.0068, 0.004], [0, s * 0.2, 0], [0.92, 0.62, 1.45]));
    g.add(mesh(new RoundedBoxGeometry(0.021, 0.0032, 0.031, 3, 0.0015), mat('#c8322d', 0.6), [s * 0.0115, 0.0016, 0.004], [0, s * 0.2, 0]));
  }
  g.add(mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.0045, 48), mat('#6b4426', 0.5), [0, 0.0375, 0]));
  g.add(mesh(new RoundedBoxGeometry(0.008, 0.0055, 0.003, 2, 0.001), mat('#e6c35a', 0.3), [0, 0.0375, 0.0205]));
  g.add(mesh(new THREE.CapsuleGeometry(0.02, 0.018, 12, 48), mat('#fff', 0.7, { map: shirt }), [0, 0.051, 0]));
  // One arm up, one arm down, so no two sides look alike.
  g.add(tube([[-0.018, 0.063, 0], [-0.028, 0.056, 0.003], [-0.032, 0.045, 0.008]], 0.0062, mat('#c8322d', 0.7)));
  g.add(mesh(new THREE.SphereGeometry(0.0078, 24, 16), skin, [-0.033, 0.041, 0.01]));
  g.add(tube([[0.018, 0.063, 0], [0.03, 0.066, 0.002], [0.036, 0.077, 0.006]], 0.0062, mat('#c8322d', 0.7)));
  g.add(mesh(new THREE.SphereGeometry(0.0078, 24, 16), skin, [0.0375, 0.0825, 0.0075]));
  g.add(mesh(new THREE.SphereGeometry(0.024, 64, 48), mat('#fff', 0.45, { map: face }), [0, 0.092, 0]));
  g.add(mesh(new THREE.SphereGeometry(0.0035, 16, 12), mat('#e39a72', 0.5), [0, 0.0905, 0.0245]));
  for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.005, 16, 12), skin, [s * 0.024, 0.091, 0], [0, 0, 0], [0.6, 1, 0.8]));
  g.add(mesh(new THREE.SphereGeometry(0.0247, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.42), mat('#1d7a5f', 0.75), [0, 0.0935, -0.0005], [-0.12, 0, 0]));
  g.add(mesh(new THREE.CylinderGeometry(0.019, 0.02, 0.0018, 40, 1, false, -Math.PI / 2, Math.PI), mat('#14543f', 0.7), [0, 0.1005, 0.0185], [0.12, 0, 0], [1, 1, 1]));
  g.add(mesh(new THREE.SphereGeometry(0.003, 16, 12), mat('#f5c62c', 0.5), [0, 0.1185, -0.003]));
  g.add(mesh(new THREE.SphereGeometry(0.0243, 40, 24, 0, Math.PI, Math.PI * 0.35, Math.PI * 0.3), mat('#59341f', 0.85), [0, 0.0925, -0.0006], [0, Math.PI, 0]));
  // Backpack.
  g.add(mesh(new RoundedBoxGeometry(0.027, 0.03, 0.014, 4, 0.005), mat('#f08a24', 0.7), [0, 0.053, -0.0225]));
  g.add(mesh(new RoundedBoxGeometry(0.019, 0.011, 0.005, 3, 0.002), dark, [0, 0.047, -0.0295]));
  for (const s of [-1, 1]) g.add(tube([[s * 0.0105, 0.068, -0.017], [s * 0.0115, 0.0735, -0.002], [s * 0.0125, 0.065, 0.0155], [s * 0.0145, 0.051, 0.0165], [s * 0.014, 0.041, 0.008]], 0.0016, dark));
  return g;
}

function sneaker() {
  const g = new THREE.Group(), L = 0.108;
  // Foot outline seen from above, heel at -x, toe at +x. `a` runs once around.
  const outline = (a, grow = 0) => {
    const c = Math.cos(a), s = Math.sin(a), x = c * L * 0.5;
    const width = 0.0168 + 0.0036 * Math.sin((x / L) * 3.4 + 0.35) - 0.0012 * Math.cos((x / L) * 9);
    const z = Math.sign(s) * Math.pow(Math.abs(s), 0.72) * width + 0.0035 * Math.pow(x / L + 0.1, 2) * 4;
    return [x * (1 + grow / (L / 2)), z * (1 + grow / 0.018)];
  };
  const surface = (nu, nv, point) => {
    const p = [], uv = [], index = [];
    for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) { p.push(...point((u / nu) * Math.PI * 2, v / nv)); uv.push(u / nu, v / nv); }
    for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) { const i = v * (nu + 1) + u, j = i + nu + 1; index.push(i, j, i + 1, j, j + 1, i + 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  };
  const toeLift = (x) => 0.004 * Math.max(0, x / (L / 2) - 0.45) ** 2 * 3.3;
  const soleH = (x) => 0.0125 - 0.0035 * THREE.MathUtils.smoothstep(x / L, -0.2, 0.3);
  const soleTex = canvasTexture(2048, 256, (x, w, h) => {
    x.fillStyle = '#efece4'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#e4572e'; x.fillRect(0, h * 0.42, w, h * 0.13);
    x.fillStyle = '#c9c4b8'; for (let i = 0; i < w; i += 16) x.fillRect(i, h * 0.72, 6, h * 0.2);
  });
  const sole = surface(200, 12, (a, v) => {
    const [x, z] = outline(a, v > 0.95 ? -0.003 : 0.0012 * Math.sin(v * Math.PI) + 0.0006); // The top edge folds in under the upper.
    return [x, toeLift(x) + Math.min(1, v * 1.09) * soleH(x), z];
  });
  g.add(mesh(sole, mat('#fff', 0.65, { map: soleTex, side: THREE.DoubleSide })));
  const tread = canvasTexture(1024, 512, (x, w, h) => {
    x.fillStyle = '#d9853b'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#8c4d18'; x.lineWidth = 12;
    for (let i = -8; i < 40; i++) { x.beginPath(); for (let y = 0; y <= h; y += 32) x.lineTo(i * 40 + 18 * ((y / 32) % 2), y); x.stroke(); }
    x.fillStyle = '#efece4'; x.beginPath(); x.ellipse(540, 256, 90, 60, 0, 0, 7); x.fill();
    x.fillStyle = '#333'; x.font = 'bold 60px sans-serif'; x.fillText('RUN', 475, 277);
  });
  const disc = (height, material, grow = 0) => {
    const geo = surface(200, 10, (a, v) => { const [x, z] = outline(a, grow); return [x * v, toeLift(x * v) + height(x * v), z * v]; });
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / L + 0.5, p.getZ(i) / 0.05 + 0.5);
    return mesh(geo, material);
  };
  g.add(disc(() => 0, mat('#fff', 0.8, { map: tread, side: THREE.DoubleSide }), 0.0006));
  g.add(disc((x) => soleH(x) + 0.0012, mat('#d8cdb6', 0.9, { side: THREE.DoubleSide }), -0.0022));
  // Upper: from the sole's edge up to the collar, an oval opening above the heel.
  const collar = (a) => {
    const x = -0.0235 + Math.cos(a) * 0.0285, z = Math.sin(a) * 0.0128;
    return [x, 0.0405 + 0.0075 * Math.pow(Math.abs(Math.cos(a)), 3) + 0.004 * (Math.cos(a) < 0 ? 1 : 0.2), z];
  };
  const upperAt = (a, v, inset) => {
    const [x0, z0] = outline(a, -0.0006 - inset), y0 = toeLift(x0) + soleH(x0), [x1, y1, z1] = collar(a);
    const toe = Math.max(0, Math.cos(a));
    // Rise first, then lean in: a rounded toe box and near-straight heel.
    const rise = Math.pow(v, 0.62 - 0.05 * toe), lean = Math.pow(v, 1.9 - 0.55 * toe);
    const slim = 1 - inset / 0.013;
    return [x0 + (x1 * (inset ? 0.985 : 1) - x0) * lean, y0 + (y1 - y0) * (toe ? rise * (1 - 0.22 * toe * Math.sin(v * Math.PI)) : rise), z0 + (z1 * slim - z0) * lean];
  };
  const upperTex = canvasTexture(4096, 1024, (x, w, h) => {
    // Across: 0 toe, 0.25 one side, 0.5 heel, 0.75 other side. Up: sole at the bottom.
    x.fillStyle = '#27496d'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#ffffff14'; for (let i = 0; i < w; i += 22) for (let j = 0; j < h; j += 22) { x.beginPath(); x.arc(i + ((j / 22) % 2) * 11, j, 5, 0, 7); x.fill(); }
    x.fillStyle = '#e8e4da'; for (const c of [0, w]) { x.beginPath(); x.ellipse(c, h * 0.98, w * 0.1, h * 0.5, 0, 0, 7); x.fill(); }
    x.fillStyle = '#e4572e'; x.fillRect(w * 0.44, 0, w * 0.12, h);
    x.fillStyle = '#fff'; x.font = 'bold 110px sans-serif'; x.textAlign = 'center'; x.fillText('RUN', w * 0.5, h * 0.35);
    for (const s of [-1, 1]) {
      x.save(); x.translate(w * (0.5 + s * 0.23), h * 0.6); x.transform(1, 0, s * 0.45, 1, 0, 0);
      for (const k of [-1, 0, 1]) { x.fillStyle = k ? '#f4f1e8' : '#e4572e'; x.fillRect(k * 130 - 38, -190, 76, 400); } x.restore();
    }
    x.strokeStyle = '#f4f1e8'; x.lineWidth = 5; x.setLineDash([20, 12]);
    for (const s of [0.41, 0.59]) { x.beginPath(); x.moveTo(w * s, 0); x.lineTo(w * s, h); x.stroke(); }
    x.beginPath(); x.moveTo(0, h * 0.09); x.lineTo(w, h * 0.09); x.stroke();
  });
  g.add(mesh(surface(200, 40, (a, v) => upperAt(a, v, 0)), mat('#fff', 0.8, { map: upperTex, side: THREE.DoubleSide })));
  g.add(mesh(surface(200, 30, (a, v) => upperAt(a, v, 0.0022)), mat('#c9b48e', 0.95, { side: THREE.DoubleSide })));
  const rim = [];
  for (let i = 0; i < 48; i++) { const [x, y, z] = collar((i / 48) * Math.PI * 2); rim.push([x * 0.997, y, z * 0.95]); }
  g.add(tube(rim, 0.0019, mat('#1b3350', 0.9), true, 160));
  g.add(mesh(new RoundedBoxGeometry(0.0235, 0.0024, 0.017, 3, 0.001), mat('#e8e4da', 0.85), [0.0045, 0.0465, 0], [0, 0, 2.29]));
  const lace = mat('#fbfaf5', 0.85);
  for (let k = 0; k < 4; k++) {
    const v = 0.93 - k * 0.12, at = (s) => upperAt(s * (0.42 + 0.05 * k), v, 0);
    const [x, y, z] = at(1), [x2, y2, z2] = at(-1), top = upperAt(0, v, 0);
    g.add(tube([[x, y, z], [top[0] + 0.0012, top[1] + 0.0022, 0], [x2 + 0.002, y2, z2]], 0.00135, lace, false, 30));
  }
  const knot = upperAt(0, 0.97, 0);
  for (const s of [-1, 1]) g.add(tube([[knot[0], knot[1] + 0.002, 0], [knot[0] + 0.004, knot[1] + 0.005, s * 0.008], [knot[0] + 0.009, knot[1] - 0.004, s * 0.0135], [knot[0] + 0.006, knot[1] - 0.004, s * 0.006], [knot[0], knot[1] + 0.002, 0]], 0.0011, lace, false, 50));
  return g;
}

function basket() {
  const g = new THREE.Group(), copper = mat('#b8683a', 0.35, { metalness: 0.75 }), dark = mat('#3b3a3c', 0.5, { metalness: 0.3 });
  const radius = (t) => 0.026 + 0.021 * Math.pow(t, 0.7), H = 0.052, N = 22;
  const ring = (r, y, w, m) => g.add(mesh(new THREE.TorusGeometry(r, w, 10, 96), m, [0, y, 0], [Math.PI / 2, 0, 0]));
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, line = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8; line.push([Math.cos(a) * radius(t), 0.0015 + H * t, Math.sin(a) * radius(t)]); }
    g.add(tube(line, 0.0008, copper, false, 24));
  }
  ring(radius(0), 0.0016, 0.0016, dark);
  for (const t of [0.33, 0.66]) ring(radius(t), 0.0015 + H * t, 0.0009, copper);
  ring(radius(1), 0.0015 + H, 0.0021, dark);
  for (let i = -3; i <= 3; i++) { const z = i * 0.0072, x = Math.sqrt(Math.max(0, 0.026 ** 2 - z * z)); g.add(tube([[-x, 0.0016, z], [0, 0.0016, z], [x, 0.0016, z]], 0.0008, copper, false, 8)); }
  const R = radius(1);
  g.add(tube([[-R, 0.053, 0], [-R * 0.93, 0.078, 0], [-R * 0.5, 0.097, 0], [0, 0.102, 0], [R * 0.5, 0.097, 0], [R * 0.93, 0.078, 0], [R, 0.053, 0]], 0.0013, dark));
  const grip = tube([[-0.019, 0.0985, 0], [0, 0.102, 0], [0.019, 0.0985, 0]], 0.0042, mat('#c69a63', 0.6));
  g.add(grip);
  g.add(mesh(new RoundedBoxGeometry(0.018, 0.013, 0.0014, 3, 0.0006), mat('#fff', 0.7, { map: canvasTexture(256, 192, (x) => { x.fillStyle = '#f3ead2'; x.fillRect(0, 0, 256, 192); x.fillStyle = '#a3281e'; x.font = 'bold 76px Georgia'; x.fillText('No.4', 44, 118); }) }), [0, 0.03, 0.0445], [-0.33, 0, 0]));
  return g;
}

function box() {
  const g = new THREE.Group(), W = 0.066, H = 0.098, D = 0.036;
  const side = (w, h, draw) => mat('#fff', 0.35, { map: canvasTexture(w, h, draw), clearcoat: 1, clearcoatRoughness: 0.08 });
  const back = (x, w, h) => { x.fillStyle = '#143d59'; x.fillRect(0, 0, w, h); x.strokeStyle = '#f4b41a'; x.lineWidth = 10; for (let i = -h; i < w; i += 56) { x.globalAlpha = 0.18; x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke(); } x.globalAlpha = 1; };
  const front = side(768, 1140, (x, w, h) => {
    back(x, w, h);
    x.fillStyle = '#f4b41a'; x.beginPath(); x.arc(w / 2, 650, 250, 0, 7); x.fill();
    x.fillStyle = '#c1442e'; for (let k = 0; k < 9; k++) { x.save(); x.translate(w / 2, 650); x.rotate((k * Math.PI * 2) / 9); x.beginPath(); x.ellipse(0, -120, 34, 92, 0, 0, 7); x.fill(); x.restore(); }
    x.fillStyle = '#fff8e7'; x.beginPath(); x.arc(w / 2, 650, 52, 0, 7); x.fill();
    x.textAlign = 'center'; x.font = 'bold 128px Georgia'; x.fillText('SUNNY', w / 2, 170); x.fillText('TEA', w / 2, 300);
    x.font = '46px sans-serif'; x.fillText('hibiscus & orange', w / 2, 1000); x.fillText('20 bags  40 g', w / 2, 1070);
  });
  const rear = side(768, 1140, (x, w, h) => {
    back(x, w, h);
    x.fillStyle = '#fff8e7'; x.fillRect(60, 80, w - 120, 620); x.fillStyle = '#143d59'; x.font = 'bold 60px Georgia'; x.fillText('How to brew', 100, 170);
    x.font = '35px sans-serif'; ['One bag for each cup.', 'Pour on boiling water.', 'Wait for five minutes.', 'Add honey if you like.', 'Keep in a cool, dry place.', 'Ingredients: hibiscus,', 'orange peel, rose hip,', 'apple, liquorice root.'].forEach((s, i) => x.fillText(s, 100, 250 + i * 54));
    x.fillStyle = '#fff'; x.fillRect(420, 800, 270, 230); x.fillStyle = '#000'; const r = randomFrom('bars'); for (let i = 440; i < 670; i += 5 + r() * 8) x.fillRect(i, 820, 2 + r() * 4, 170);
  });
  const flank = (word, colour) => side(420, 1140, (x, w, h) => { x.fillStyle = colour; x.fillRect(0, 0, w, h); x.save(); x.translate(w / 2 + 50, h / 2); x.rotate(-Math.PI / 2); x.textAlign = 'center'; x.fillStyle = '#fff8e7'; x.font = 'bold 150px Georgia'; x.fillText(word, 0, 0); x.restore(); x.fillStyle = '#f4b41a'; for (let i = 0; i < 12; i++) { x.beginPath(); x.arc(40 + (i % 2) * 340, 60 + i * 92, 18, 0, 7); x.fill(); } });
  const lid = side(768, 420, (x, w, h) => { back(x, w, h); x.fillStyle = '#fff8e7'; x.textAlign = 'center'; x.font = 'bold 90px Georgia'; x.fillText('OPEN HERE', w / 2, 240); });
  const base = side(768, 420, (x, w, h) => { x.fillStyle = '#e9e2d0'; x.fillRect(0, 0, w, h); x.fillStyle = '#143d59'; x.font = '44px monospace'; x.fillText('BEST BEFORE 11 2027', 90, 190); x.fillText('LOT 5583-B', 90, 260); });
  const geo = new RoundedBoxGeometry(W, H, D, 3, 0.0012);
  g.add(mesh(geo, [flank('SUNNY', '#c1442e'), flank('TEA', '#3b7a57'), lid, base, front, rear]));
  return g;
}

/** Hardly anything but frame. The lenses are left out, because they show the table all the same. */
function glasses() {
  const g = new THREE.Group(), frame = mat('#1d2a4d', 0.35), metal = mat('#c9a227', 0.3, { metalness: 0.8 });
  const W = 0.05, H = 0.04, y = H / 2 + 0.0015;
  for (const s of [-1, 1]) {
    const rim = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2, [c, d] = [Math.cos(a), Math.sin(a)];
      return [s * 0.034 + (W / 2) * Math.sign(c) * Math.abs(c) ** 0.7, y + (H / 2) * Math.sign(d) * Math.abs(d) ** 0.7, 0];
    });
    g.add(tube(rim, 0.0018, frame, true, 120));
    g.add(tube([[s * 0.0585, y + 0.01, 0], [s * 0.067, y + 0.0105, -0.004], [s * 0.069, y + 0.0105, -0.02]], 0.0016, metal, false, 30));
    g.add(tube([[s * 0.069, y + 0.0105, -0.02], [s * 0.068, y + 0.0105, -0.095], [s * 0.066, y - 0.004, -0.122], [s * 0.065, 0.0016, -0.135]], 0.0017, frame, false, 60));
  }
  g.add(tube([[-0.0095, y + 0.004, 0], [0, y + 0.0075, 0.002], [0.0095, y + 0.004, 0]], 0.0018, frame, false, 20));
  return g;
}

/** Perfectly round, so only the label shows how it is turned. */
function can() {
  const g = new THREE.Group(), R = 0.033, H = 0.101;
  const label = canvasTexture(2048, 1000, (x, w, h) => {
    x.fillStyle = '#b3261e'; x.fillRect(0, 0, w, h / 2); x.fillStyle = '#f6efe0'; x.fillRect(0, h / 2, w, h / 2);
    x.fillStyle = '#d9a441'; x.fillRect(0, h / 2 - 14, w, 28);
    x.fillStyle = '#f6efe0'; x.textAlign = 'center'; x.font = 'bold 190px Georgia'; x.fillText('Tomato', 520, 330);
    x.fillStyle = '#b3261e'; x.font = 'bold 120px Georgia'; x.fillText('SOUP', 520, 720);
    x.font = '44px sans-serif'; x.fillText('with basil  400 g', 520, 830);
    x.beginPath(); x.arc(1160, 740, 120, 0, 7); x.fill(); x.fillStyle = '#3f7a3a'; x.beginPath(); x.ellipse(1160, 620, 70, 24, 0.3, 0, 7); x.fill();
    x.fillStyle = '#222'; x.textAlign = 'left'; x.font = '34px sans-serif';
    ['Heat gently, do not boil.', 'Tomatoes 82%, onion,', 'basil, salt, pepper.', 'Best before: see lid.'].forEach((line, i) => x.fillText(line, 1420, 600 + i * 52));
    const r = randomFrom('can'); for (let i = 1440; i < 1700; i += 5 + r() * 8) x.fillRect(i, 820, 2 + r() * 4, 130);
  });
  const steel = mat('#b9bcc0', 0.35, { metalness: 0.7, side: THREE.DoubleSide });
  g.add(mesh(new THREE.CylinderGeometry(R, R, H - 0.008, 96, 1, true), mat('#fff', 0.5, { map: label }), [0, H / 2, 0]));
  const end = [[0, 0.003], [R - 0.004, 0.003], [R - 0.0015, 0.0005], [R + 0.0005, 0], [R + 0.001, 0.0015], [R, 0.004]].map((p) => new THREE.Vector2(...p));
  g.add(mesh(new THREE.LatheGeometry(end, 96), steel));
  g.add(mesh(new THREE.LatheGeometry(end, 96), steel, [0, H, 0], [Math.PI, 0, 0]));
  return g;
}

function poster() {
  const paper = canvasTexture(1400, 2000, (x, w, h) => {
    const sky = x.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#f2c57c'); sky.addColorStop(0.55, '#e2725b'); sky.addColorStop(1, '#4b2e4f');
    x.fillStyle = sky; x.fillRect(0, 0, w, h);
    x.fillStyle = '#fff3d6'; x.beginPath(); x.arc(w * 0.64, 780, 230, 0, 7); x.fill();
    ['#7a3b52', '#4f2b4c', '#2c1f3a'].forEach((colour, k) => { const r = randomFrom('hills' + k); x.fillStyle = colour; x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= 14; i++) x.lineTo((i / 14) * w, 1050 + k * 200 + 170 * (r() - 0.5)); x.lineTo(w, h); x.fill(); });
    x.fillStyle = '#2c1f3a'; x.textAlign = 'center'; x.font = 'bold 190px Georgia'; x.fillText('NIGHT', w / 2, 270); x.fillText('TRAIN', w / 2, 460);
    x.fillStyle = '#fff3d6'; x.font = '62px Georgia'; x.fillText('Every evening from platform 3', w / 2, 1830); x.fillText('Lisbon  ·  Porto  ·  Braga', w / 2, 1920);
  });
  const g = new THREE.Group(), edge = mat('#e8e2d4', 0.8);
  g.add(mesh(new THREE.BoxGeometry(0.28, 0.4, 0.001), [edge, edge, edge, edge, mat('#fff', 0.45, { map: paper }), edge]));
  return g;
}

/** `flip` turns the object onto its side, for the scans that show the underside. `grip` is half the width a hand closes to, where that is not half the object's depth. */
const OBJECTS = {
  cube: { build: cube, flip: [Math.PI / 2, 0, 0] },
  mug: { build: mug, flip: [Math.PI / 2, 0, 0] },
  teapot: { build: teapot, flip: [Math.PI / 2, 0, 0] },
  figure: { build: figure, grip: 0.022, flip: [-Math.PI / 2, 0, 0] },
  sneaker: { build: sneaker, flip: [Math.PI / 2, 0, 0] },
  basket: { build: basket, flip: [Math.PI / 2, 0, 0] },
  box: { build: box, flip: [Math.PI / 2, 0, 0] },
  glasses: { build: glasses, flip: [Math.PI / 2, 0, 0] },
  can: { build: can, flip: [Math.PI / 2, 0, 0] },
  poster: { build: poster, flip: [0, 0, 0] },
};
export const OBJECT_NAMES = Object.keys(OBJECTS);

export function makeObject(name) {
  const { build, flip, grip } = OBJECTS[name];
  const inner = build();
  const centre = new THREE.Box3().setFromObject(inner, true).getCenter(V(0, 0, 0));
  inner.position.sub(centre);
  const object = new THREE.Group();
  object.add(inner);
  object.updateMatrixWorld(true);
  const points = [];
  object.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) points.push(V(0, 0, 0).fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  });
  const size = new THREE.Box3().setFromPoints(points).getSize(V(0, 0, 0));
  const radius = Math.max(...points.map((p) => p.length()));
  /** How far the object's middle is above the desk when it lies like this. */
  const restHeight = (q) => -Math.min(...points.map((p) => V(0, 0, 0).copy(p).applyQuaternion(q).y));
  return { object, size, radius, restHeight, grip: grip ?? Math.min(size.x, size.z) / 2, flip: new THREE.Quaternion().setFromEuler(new THREE.Euler(...flip)) };
}

// Plain and white, with hardly anything to see on them: a rounded case with a slot, a carton, a cup and a bulb.
// Depth fails on the first and the last, and must not be corrected inside the cup.
function smoothShape(rx, ry, rz, power, bulge = 0) {
  const g = new THREE.SphereGeometry(1, 160, 110), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = (Math.abs(x) ** power + Math.abs(y) ** power + Math.abs(z) ** power) ** (-1 / power), wide = 1 + bulge * y * k;
    p.setXYZ(i, x * k * rx * wide, y * k * ry, z * k * rz * wide);
  }
  g.computeVertexNormals();
  return g;
}
const plainWhite = () => new THREE.MeshPhysicalMaterial({ color: '#f1f1ef', roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.12 });
OBJECTS.plaincase = { flip: [Math.PI / 2, 0, 0], build: () => {
  const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.6 });
  g.add(new THREE.Mesh(smoothShape(0.031, 0.0108, 0.0225, 3.6), plainWhite()));
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.0028, 0.001), dark);
  slot.position.set(0.004, 0, 0.0223);
  g.add(slot);
  return g;
} };
OBJECTS.plainbox = { flip: [Math.PI / 2, 0, 0], build: () => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(smoothShape(0.045, 0.02, 0.03, 24), new THREE.MeshPhysicalMaterial({ color: '#efeeea', roughness: 0.55 })));
  return g;
} };
OBJECTS.plaincup = { flip: [Math.PI, 0, 0], build: () => {
  const g = new THREE.Group(), white = plainWhite(); white.side = THREE.DoubleSide;
  // Up the outside, over the rim, and down to the inside of the bottom.
  const line = [[0, -0.045], [0.026, -0.045], [0.029, -0.043], [0.035, 0.02], [0.038, 0.043], [0.0372, 0.045], [0.036, 0.045], [0.0352, 0.043], [0.0318, 0.02], [0.0262, -0.036], [0.022, -0.04], [0, -0.0405]];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), 120), white));
  return g;
} };
OBJECTS.bulb = { flip: [Math.PI / 2, 0, 0], build: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(smoothShape(0.03, 0.042, 0.03, 2.4, -0.28), plainWhite())); return g; } };
