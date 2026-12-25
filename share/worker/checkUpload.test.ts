import { gunzipSync, gzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { jpeg, own, spz } from '../test/files.ts';
import { isObject, isPoster, LARGEST_OBJECT, LARGEST_POSTER } from './checkUpload.ts';

const packed = (bytes: Uint8Array) => own(gzipSync(bytes));
const changed = (change: (header: DataView) => void) => {
  const bytes = own(gunzipSync(spz()));
  change(new DataView(bytes.buffer));
  return packed(bytes);
};

it('takes objects made here, and those of the other versions', async () => {
  expect(await isObject(spz())).toBe(true);
  const newer = new Uint8Array(16 + 100 * (20 + 9));
  const header = new DataView(newer.buffer);
  [0x5053474e, 3, 100].forEach((value, i) => header.setUint32(i * 4, value, true));
  newer[12] = 1; // With colours for other angles.
  expect(await isObject(packed(newer))).toBe(true);
});

it('refuses anything else, whatever it says it is', async () => {
  const refused = {
    empty: new Uint8Array(0),
    'a web page': own(new TextEncoder().encode('<script>alert(1)</script>'.repeat(10))),
    'a packed web page': packed(new TextEncoder().encode('<script>alert(1)</script>'.repeat(10))),
    'packed zeros': packed(new Uint8Array(5000)),
    'almost nothing': packed(new Uint8Array(3)),
    'a damaged file': Uint8Array.of(0x1f, 0x8b, ...new Array(100).fill(7)),
    'version 4': changed((header) => header.setUint32(4, 4, true)),
    'no splats': changed((header) => header.setUint32(8, 0, true)),
    'too many splats': changed((header) => header.setUint32(8, 3_000_000, true)),
    'fewer splats than it says': changed((header) => header.setUint32(8, 501, true)),
    'a picture': jpeg(),
  };
  for (const [name, bytes] of Object.entries(refused)) expect(await isObject(bytes), name).toBe(false);
});

it('refuses something that unpacks to more than its splats', async () => {
  const bomb = new Uint8Array(50_000_000);
  bomb.set(gunzipSync(spz()));
  expect(await isObject(packed(bomb))).toBe(false);
});

it('refuses an object that is too large', async () => {
  const large = new Uint8Array(LARGEST_OBJECT + 1);
  large.set(spz());
  expect(await isObject(large)).toBe(false);
});

it('takes a JPEG of a sensible size and nothing else', () => {
  expect(isPoster(jpeg())).toBe(true);
  expect(isPoster(jpeg(300, 300))).toBe(false);
  expect(isPoster(jpeg(9000, 1200))).toBe(false);
  expect(isPoster(jpeg(1200, 1200, LARGEST_POSTER + 1))).toBe(false);
  expect(isPoster(jpeg().slice(0, -2))).toBe(false);
  expect(isPoster(new TextEncoder().encode('<svg onload="alert(1)">'.repeat(20)))).toBe(false);
  expect(isPoster(Uint8Array.of(0xff, 0xd8, ...new Array(200).fill(0), 0xff, 0xd9))).toBe(false);
  // A part that says it has no length must not be walked over forever.
  expect(isPoster(Uint8Array.of(0xff, 0xd8, ...new Array(50).fill([0xff, 0xe0, 0, 0]).flat(), 0xff, 0xd9))).toBe(false);
});
