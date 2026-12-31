// Lays splats on the objects of the loading page and writes them next to this file. That takes
// up to two minutes each, too long for a phone that is just opening the page.
// Run after changing an object or cover.ts: node src/loading/objects/make.mjs [name]
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { cover } from './cover.ts';
import { duck } from './duck.ts';
import { pack } from './file.ts';
import { glassesCase } from './glassesCase.ts';
import { glassesCaseOpen } from './glassesCaseOpen.ts';
import { mug } from './mug.ts';
import { puzzleCube } from './puzzleCube.ts';
import { sheepMatcha } from './sheepMatcha.ts';
import { sheepMatchaGlass } from './sheepMatchaGlass.ts';

for (const [name, shape] of Object.entries({ puzzleCube, glassesCase, glassesCaseOpen, sheepMatcha, sheepMatchaGlass, mug, duck })) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  const start = Date.now();
  // Glass is a shape of its own, around what is in it.
  const splats = [shape].flat().flatMap((part) => cover(part));
  // Neighbours next to each other, which gzip likes.
  const place = ({ place: [x, y, z] }) => Math.floor((y + 2) * 12) * 1e6 + Math.floor((x + 2) * 12) * 1e3 + z;
  const file = gzipSync(pack(splats.sort((a, b) => place(a) - place(b))), { level: 9 });
  writeFileSync(new URL(`${name}.splats`, import.meta.url), file);
  console.log(`${name}: ${splats.length} splats, ${Math.round(file.length / 1000)} KB, ${((Date.now() - start) / 1000).toFixed(1)} s`);
}
