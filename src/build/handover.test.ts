import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearHandover, handedOver, handOver, type Handover } from './handover';
import { clearRestarts } from './restart';

const screen: Handover = { fraction: 0.16, step: 'following', light: false, still: 'data:image/jpeg;base64,AA', note: 'The scan was interrupted.' };

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

it('gives the next page the same screen until the build takes over', () => {
  expect(handedOver()).toBeUndefined();
  handOver(screen);
  expect(handedOver()).toEqual(screen);
  expect(handedOver()).toEqual(screen);
  clearHandover();
  expect(handedOver()).toBeUndefined();
});

it('forgets the screen of a build that is not carried on, so that it never shows up in another', () => {
  handOver(screen);
  clearRestarts();
  expect(handedOver()).toBeUndefined();
});

it('goes without when the picture does not fit in storage', () => {
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
  expect(() => handOver(screen)).not.toThrow();
});
