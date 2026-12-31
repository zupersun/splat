import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BUILD_VERSION } from '../build/version';
import { diedWhileFilming, noteFilming } from './filmingDied';

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

it('goes without the model once, after a page that died with it', () => {
  noteFilming(true); // The page dies: nothing is called.
  expect(diedWhileFilming()).toBe(true);
  noteFilming(false)();
  expect(diedWhileFilming()).toBe(false);
});

it('says nothing after a scan that ended', () => {
  noteFilming(true)();
  expect(diedWhileFilming()).toBe(false);
});

it('works without storage', () => {
  vi.stubGlobal('localStorage', undefined);
  noteFilming(true)();
  expect(diedWhileFilming()).toBe(false);
});

it('forgets a page that died in another version, which may have needed more', () => {
  localStorage.setItem('splat-filming-with-model', 'yes');
  expect(diedWhileFilming()).toBe(false);
  localStorage.setItem('splat-filming-with-model', String(BUILD_VERSION - 1));
  expect(diedWhileFilming()).toBe(false);
});
