import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculationTime, loadAgainIfSlow } from './pageSpeed';

const reload = vi.fn();
beforeEach(() => {
  reload.mockClear();
  const kept = new Map<string, string>();
  vi.stubGlobal('location', { reload });
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

it('leaves a fast page alone', () => {
  expect(loadAgainIfSlow(1)).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it('loads a slow page again once, even if that does not help', () => {
  expect(loadAgainIfSlow(34)).toBe(true);
  expect(loadAgainIfSlow(34)).toBe(false);
  expect(reload).toHaveBeenCalledOnce();
  // The next time the person opens it, it gets another chance.
  expect(loadAgainIfSlow(34)).toBe(true);
});

it('does not reload when it could not tell that it already had', () => {
  vi.stubGlobal('sessionStorage', { getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error('blocked'); } });
  expect(loadAgainIfSlow(34)).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it('goes by the fastest round, because the first ones are slow on any phone', () => {
  const times = [30, 12, 1];
  let clock = 0;
  expect(calculationTime(() => (clock += times.shift()!), () => clock)).toBe(1);
  expect(times).toEqual([]);
});
