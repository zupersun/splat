// Writes public/examples/mug.spz, a computer-made mug. It stands in for a
// real scan so the viewer and sharing can be built before scans can become splats.
// Run: node scripts/make-sample.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { PackedSplats, writeSpz } from '@sparkjsdev/spark';
import * as THREE from 'three';

const splats = new PackedSplats({ maxSplats: 80_000 });
const FORWARD = new THREE.Vector3(0, 0, 1);

// Repeatable random numbers, so rerunning gives the same file.
let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** A small flat disc lying on the surface. */
function disc(position, normal, color, size) {
  const rotation = new THREE.Quaternion().setFromUnitVectors(FORWARD, normal.clone().normalize());
  const light = 0.72 + 0.28 * Math.max(0, normal.clone().normalize().dot(new THREE.Vector3(0.4, 0.8, 0.45)));
  const shade = light * (0.96 + 0.08 * random());
  splats.pushSplat(position, new THREE.Vector3(size, size, size * 0.12), rotation, 0.95, color.clone().multiplyScalar(shade));
}

const CLAY = new THREE.Color(0.93, 0.89, 0.82);
const GLAZE = new THREE.Color(0.13, 0.42, 0.47);
const INSIDE = new THREE.Color(0.8, 0.75, 0.68);
const COFFEE = new THREE.Color(0.22, 0.12, 0.07);
const WOOD = new THREE.Color(0.66, 0.45, 0.27);

const ring = (angle, radius, y) => new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

// Outside wall, with a glazed band whose edge ripples.
for (let i = 0; i < 26_000; i++) {
  const a = random() * Math.PI * 2;
  const y = random() * 1.1;
  const glazed = y > 0.42 + 0.06 * Math.sin(a * 5);
  disc(ring(a, 0.5, y), ring(a, 1, 0), glazed ? GLAZE : CLAY, 0.0095);
}
// Inside wall, rim, coffee.
for (let i = 0; i < 9_000; i++) {
  const a = random() * Math.PI * 2;
  disc(ring(a, 0.45, 0.85 + random() * 0.25), ring(a, -1, 0), INSIDE, 0.01);
}
for (let i = 0; i < 5_000; i++) {
  const a = random() * Math.PI * 2;
  const t = random() * Math.PI;
  const out = ring(a, Math.cos(t), Math.sin(t));
  disc(ring(a, 0.475 + 0.025 * Math.cos(t), 1.1 + 0.025 * Math.sin(t)), out, GLAZE, 0.008);
}
for (let i = 0; i < 6_000; i++) {
  disc(ring(random() * Math.PI * 2, 0.45 * Math.sqrt(random()), 0.86), new THREE.Vector3(0, 1, 0), COFFEE, 0.011);
}
// Handle: a half loop on the +x side.
for (let i = 0; i < 9_000; i++) {
  const t = (random() - 0.5) * Math.PI;
  const p = random() * Math.PI * 2;
  const along = new THREE.Vector3(Math.cos(t), Math.sin(t), 0);
  const out = along.clone().multiplyScalar(Math.cos(p)).add(new THREE.Vector3(0, 0, Math.sin(p)));
  const middle = new THREE.Vector3(0.48, 0.56, 0).add(new THREE.Vector3(along.x * 0.3, along.y * 0.32, 0));
  disc(middle.add(out.clone().multiplyScalar(0.06)), out, GLAZE, 0.0085);
}
// Wooden coaster: top and edge.
for (let i = 0; i < 17_000; i++) {
  const p = ring(random() * Math.PI * 2, 0.85 * Math.sqrt(random()), -0.01);
  const grain = 0.86 + 0.14 * Math.sin(p.x * 38 + 3 * Math.sin(p.z * 4));
  disc(p, new THREE.Vector3(0, 1, 0), WOOD.clone().multiplyScalar(grain), 0.013);
}
for (let i = 0; i < 6_000; i++) {
  const a = random() * Math.PI * 2;
  disc(ring(a, 0.85, -0.01 - random() * 0.07), ring(a, 1, 0), WOOD.clone().multiplyScalar(0.8), 0.011);
}

const { fileBytes } = await writeSpz(splats, { version: 3, maxSh: 0 });
const target = new URL('../public/examples/mug.spz', import.meta.url);
await mkdir(new URL('.', target), { recursive: true });
await writeFile(target, fileBytes);
console.log(`${splats.numSplats} splats, ${(fileBytes.length / 1024).toFixed(0)} KB`);
process.exit(0);
