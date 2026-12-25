import { expect, it } from 'vitest';
import { belongsTo, goneAt, idFor, isId, LIFETIME, madeAt, whyMissing } from './ids.ts';

const SECRET = '00112233445566778899aabbccddeeff';
const NOW = Date.UTC(2026, 11, 25, 12, 0, 30);

it('makes an id that only the holder of the secret can make', async () => {
  const id = await idFor(SECRET, NOW);
  expect(isId(id)).toBe(true);
  expect(id).not.toContain(SECRET.slice(0, 8));
  expect(await belongsTo(id, SECRET)).toBe(true);
  expect(await belongsTo(id, SECRET.replace('0', '1'))).toBe(false);
  expect(await belongsTo(id, '')).toBe(false);
});

it('refuses ids with anything else in them', () => {
  for (const text of ['', 'abc', '../../etc', `${'a'.repeat(36)}<`, 'A'.repeat(37), `${'a'.repeat(37)}\n`]) expect(isId(text)).toBe(false);
});

it('tells from the id alone why nothing is there', async () => {
  const id = await idFor(SECRET, NOW);
  expect(madeAt(id)).toBe(NOW - 30_000);
  expect(whyMissing(id, NOW + 60_000)).toBe('arriving');
  expect(whyMissing(id, NOW + 3_600_000)).toBe('unknown');
  expect(whyMissing(id, goneAt(id))).toBe('expired');
  expect(whyMissing(id, NOW - 86_400_000)).toBe('unknown');
  expect(goneAt(id) - madeAt(id)).toBe(LIFETIME);
});
