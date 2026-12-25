import { expect, it } from 'vitest';
import { LIFETIME } from './ids.ts';
import { codeFor, limitReached, MOST_STORED, network, PER_ADDRESS, PER_DAY, Refused } from './limits.ts';
import type { Listed } from './objects.ts';

const NOW = Date.UTC(2026, 11, 25, 12);
const YESTERDAY = NOW - 24 * 3_600_000;
const some = (count: number, change: Partial<Listed> = {}): Listed[] => Array.from({ length: count }, (_, i) => ({ id: String(i), size: 1000, made: NOW, who: 'a', ...change }));

it('stops one address after its share of the day', () => {
  expect(limitReached(some(PER_ADDRESS - 1), 'a', 1000, NOW)).toBe(null);
  expect(limitReached(some(PER_ADDRESS), 'a', 1000, NOW)).toBe('yours');
  expect(limitReached(some(PER_ADDRESS), 'b', 1000, NOW)).toBe(null);
  expect(limitReached(some(PER_ADDRESS, { made: YESTERDAY }), 'a', 1000, NOW)).toBe(null);
});

it('counts deleted objects for the day but not for the space', () => {
  expect(limitReached(some(PER_ADDRESS, { gone: true, size: 0 }), 'a', 1000, NOW)).toBe('yours');
  expect(limitReached(some(PER_DAY, { gone: true, size: 0 }), 'b', 1000, NOW)).toBe('today');
  expect(limitReached(some(300, { gone: true, size: 0, made: YESTERDAY }), 'b', MOST_STORED, NOW)).toBe(null);
});

it('stops when the storage is full, until something expires', () => {
  const large = some(100, { size: MOST_STORED / 100, made: YESTERDAY });
  expect(limitReached(large, 'b', 1, NOW)).toBe('full');
  expect(limitReached(large, 'b', 1, YESTERDAY + LIFETIME)).toBe(null);
});

it('gives an address another code every day', async () => {
  const code = await codeFor('192.0.2.7', 'secret', NOW);
  expect(code).toMatch(/^[0-9a-f]{12}$/);
  expect(await codeFor('192.0.2.7', 'secret', NOW + 60_000)).toBe(code);
  expect(await codeFor('192.0.2.7', 'secret', YESTERDAY)).not.toBe(code);
  expect(await codeFor('192.0.2.7', 'another', NOW)).not.toBe(code);
  expect(await codeFor('192.0.2.8', 'secret', NOW)).not.toBe(code);
});

it('takes all addresses of one connection for the same', () => {
  expect(network('192.0.2.7')).toBe('192.0.2.7');
  expect(network('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
  expect(network('2001:0DB8:0001:0002::1')).toBe('2001:db8:1:2');
  expect(network('2001:db8::1')).toBe('2001:db8:0:0');
  expect(network('::1')).toBe('0:0:0:0');
});

it('remembers who was refused until the day ends', () => {
  const refused = new Refused();
  refused.add('yours', 'a', NOW);
  expect([refused.check('a', NOW), refused.check('b', NOW)]).toEqual(['yours', null]);
  refused.add('today', 'b', NOW);
  expect(refused.check('c', NOW)).toBe('today');
  expect(refused.check('a', NOW + 86_400_000)).toBe(null);
  // Space comes back whenever something is deleted.
  refused.add('full', 'd', NOW + 86_400_000);
  expect(refused.check('d', NOW + 86_400_000)).toBe(null);
});
