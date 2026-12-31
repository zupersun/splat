// Draws a splat with Spark at known viewpoints and compares it with the true pictures.
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';
import * as THREE from 'three';
import { compareEdges, edgePlaces, summariseEdges } from './edges.js';
import { placesOn, summarise } from './holes.js';
import { makeObject } from './objects.js';

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
// Left at Spark's defaults, as in the app's own viewer, so the score is for what people see.
const spark = new SparkRenderer({ renderer, autoUpdate: false });
scene.add(spark);
let splat;

/** `move` carries the splat's own space to the object's: scale, then R, then t. */
async function open(base64, move) {
  if (splat) { scene.remove(splat); splat.dispose(); }
  splat = new SplatMesh({ fileBytes: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), fileName: 'result.spz' });
  await splat.initialized;
  const [a, b, c, d, e, f, g, h, i] = move.R;
  splat.quaternion.setFromRotationMatrix(new THREE.Matrix4().set(a, b, c, 0, d, e, f, 0, g, h, i, 0, 0, 0, 0, 1));
  splat.scale.setScalar(move.scale);
  splat.position.set(...move.t);
  scene.add(splat);
  scene.updateMatrixWorld(true);
  return splat.numSplats ?? splat.packedSplats?.numSplats;
}

/** Colour on black (0..1, premultiplied) and coverage, from drawing on black and on white. */
async function draw({ R, t, f, width, height }) {
  renderer.setSize(width, height, false);
  const camera = new THREE.PerspectiveCamera((2 * Math.atan(height / 2 / f) * 180) / Math.PI, width / height, 0.01, 20);
  // From x right, y down, z forward to three.js, where y is up and z points back.
  const view = new THREE.Matrix4().set(R[0], R[1], R[2], t[0], -R[3], -R[4], -R[5], -t[1], -R[6], -R[7], -R[8], -t[2], 0, 0, 0, 1);
  view.invert().decompose(camera.position, camera.quaternion, camera.scale);
  camera.updateMatrixWorld(true);
  // Twice, because the first update may still show the order from the previous view.
  for (let k = 0; k < 2; k++) await spark.update({ scene, camera });
  const gl = renderer.getContext(), grab = (white) => {
    renderer.setClearColor(white ? 0xffffff : 0, 1);
    renderer.render(scene, camera);
    const px = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  const onBlack = grab(false), onWhite = grab(true), rgb = new Float32Array(width * height * 3), alpha = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = ((height - 1 - y) * width + x) * 4, o = y * width + x;
    let through = 0;
    for (let c = 0; c < 3; c++) { rgb[o * 3 + c] = onBlack[i + c] / 255; through += (onWhite[i + c] - onBlack[i + c]) / 765; }
    alpha[o] = Math.min(1, Math.max(0, 1 - through));
  }
  return { rgb, alpha };
}

async function load(url, grey) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const { width, height } = bitmap, x = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  x.drawImage(bitmap, 0, 0);
  const px = x.getImageData(0, 0, width, height).data, rgb = new Float32Array(width * height * 3), alpha = new Float32Array(width * height);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = grey ? px[i * 4] / 255 : px[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = (px[i * 4 + c] / 255) * alpha[i];
  }
  return { rgb, alpha };
}

const overlap = (a, b) => {
  let both = 0, either = 0, extra = 0, truth = 0;
  for (let i = 0; i < a.length; i++) { const p = a[i] > 0.5, q = b[i] > 0.5; both += p && q; either += p || q; extra += q && !p; truth += p; }
  return { iou: either ? both / either : 1, extra: truth ? extra / truth : 0, missing: truth ? (truth - both) / truth : 0 };
};

/** Compares inside the box around both outlines. `gain` evens out a colour cast first. */
function likeness(truth, result, width, height, gain) {
  let x0 = width, x1 = -1, y0 = height, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (truth.alpha[i] > 0.5 || result.alpha[i] > 0.5) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  let error = 0;
  const gray = (p, g) => { const out = new Float32Array(width * height); for (let i = 0; i < out.length; i++) out[i] = 0.299 * g[0] * p[i * 3] + 0.587 * g[1] * p[i * 3 + 1] + 0.114 * g[2] * p[i * 3 + 2]; return out; };
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (let c = 0; c < 3; c++) { const i = (y * width + x) * 3 + c; error += (truth.rgb[i] - Math.min(1, gain[c] * result.rgb[i])) ** 2; }
  const mse = error / Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1) * 3);
  const a = gray(truth.rgb, [1, 1, 1]), b = gray(result.rgb, gain), N = 8, C1 = 1e-4, C2 = 9e-4;
  let total = 0, windows = 0;
  for (let y = y0; y + N <= y1 + 1; y += 4) for (let x = x0; x + N <= x1 + 1; x += 4) {
    let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, touched = false;
    for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) { const i = (y + v) * width + x + u, p = a[i], q = b[i]; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; touched ||= truth.alpha[i] > 0.5 || result.alpha[i] > 0.5; }
    if (!touched) continue; // Empty black would only flatter the score.
    const n = N * N, ma = sa / n, mb = sb / n, va = aa / n - ma * ma, vb = bb / n - mb * mb, cov = ab / n - ma * mb;
    total += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
    windows++;
  }
  return { psnr: Math.min(60, -10 * Math.log10(Math.max(1e-9, mse))), ssim: windows ? total / windows : 0 };
}

/** Scores every holdout view and draws the comparison sheet: truth above, result below. */
async function compare(folder, holdouts, name) {
  const views = [];
  for (const h of holdouts) views.push({ h, truth: await load(`${folder}/${h.file}`, false), result: await draw(h) });
  const gain = [0, 1, 2].map((c) => {
    let top = 0, bottom = 0;
    for (const { truth, result } of views) for (let i = 0; i < truth.alpha.length; i++) if (truth.alpha[i] > 0.5 && result.alpha[i] > 0.5) { top += truth.rgb[i * 3 + c] * result.rgb[i * 3 + c]; bottom += result.rgb[i * 3 + c] ** 2; }
    return bottom ? top / bottom : 1;
  });
  const scores = views.map(({ h, truth, result }) => {
    const plain = likeness(truth, result, h.width, h.height, [1, 1, 1]), even = likeness(truth, result, h.width, h.height, gain);
    return { file: h.file, elevation: h.elevation, azimuth: h.azimuth, nearest_scan_view_deg: h.nearest_scan_view_deg, ...overlap(truth.alpha, result.alpha), ...plain, psnr_colour_evened: even.psnr };
  });
  const { size: whole } = makeObject(name), places = edgePlaces(name, [whole.x / 2, whole.y / 2, whole.z / 2]);
  const edges = places && summariseEdges(views.map(({ h, truth, result }) => compareEdges(places, h, truth, result, gain)));

  const across = 8, size = 256, label = 22, rows = Math.ceil(views.length / across), sheet = document.createElement('canvas');
  sheet.width = across * size;
  sheet.height = rows * (2 * size + label);
  const x = sheet.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, sheet.width, sheet.height);
  x.font = '14px sans-serif';
  views.forEach(({ h, truth, result }, k) => {
    const left = (k % across) * size, top = Math.floor(k / across) * (2 * size + label), s = scores[k];
    [truth, result].forEach((p, row) => {
      const image = new ImageData(h.width, h.height);
      for (let i = 0; i < p.alpha.length; i++) { for (let c = 0; c < 3; c++) image.data[i * 4 + c] = p.rgb[i * 3 + c] * 255; image.data[i * 4 + 3] = 255; }
      const c = new OffscreenCanvas(h.width, h.height);
      c.getContext('2d').putImageData(image, 0, 0);
      x.drawImage(c, left, top + label + row * size, size, size);
    });
    x.fillStyle = '#262626';
    x.fillRect(left, top, size, label);
    x.fillStyle = s.iou < 0.8 ? '#ff9a7a' : '#ddd';
    x.fillText(`${String(k).padStart(2, '0')}  up ${h.elevation}  IoU ${s.iou.toFixed(2)}  ${s.psnr.toFixed(1)} dB${h.nearest_scan_view_deg > 35 ? '  unseen' : ''}`, left + 6, top + 16);
  });
  return { scores, gain, edges, sheet: sheet.toDataURL('image/png').split(',')[1] };
}

/** Overlap with the scan's own masks, to check that the pictures' poses are true. */
async function againstMasks(folder, frames) {
  const out = [];
  for (const f of frames) out.push({ file: f.file, seg: f.seg, ...overlap((await load(`${folder}/${f.mask}`, true)).alpha, (await draw({ ...f, width: 1080, height: 1920 })).alpha) });
  return out;
}

/** The truth held against itself must come out perfect. */
async function itself(folder, holdouts) {
  const out = [];
  for (const h of holdouts) { const p = await load(`${folder}/${h.file}`, false); out.push({ ...overlap(p.alpha, p.alpha), ...likeness(p, p, h.width, h.height, [1, 1, 1]) }); }
  return out;
}

/** Holds the open splat against the true shape. `frames` are the scan's pictures. The numbers are shares of the surface; see holes.js. */
function holes(name, frames) {
  const triangles = [], p = new THREE.Vector3(), { object } = makeObject(name);
  object.traverse((m) => {
    if (!m.isMesh) return;
    const { position } = m.geometry.attributes, order = m.geometry.index;
    for (let i = 0; i < (order ?? position).count; i++) triangles.push(...p.fromBufferAttribute(position, order ? order.getX(i) : i).applyMatrix4(m.matrixWorld));
  });
  const places = placesOn(Float32Array.from(triangles), frames.filter((f) => !f.hand));
  const splats = { at: [], facing: [] }, q = new THREE.Quaternion();
  splat.forEachSplat((_, centre, scales, turn, opacity) => {
    if (opacity < 0.5) return;
    splats.at.push(...p.copy(centre).applyMatrix4(splat.matrixWorld));
    // Opacity 251 of 255 marks a splat that lies face down, see FACE_DOWN in src/shape/paint/tiles.ts.
    splats.facing.push(...p.set(0, 0, Math.round(opacity * 255) === 251 ? -1 : 1).applyQuaternion(q.copy(splat.quaternion).multiply(turn)));
  });
  return summarise(places, splats);
}

window.scorer = { open, compare, holes, againstMasks, itself };
