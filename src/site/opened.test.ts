import { afterEach, expect, it, vi } from 'vitest';
import { noteOpened, wasOpened } from './opened';

afterEach(() => vi.unstubAllGlobals());

it('remembers only the object that was opened last', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) });
  expect(wasOpened(1)).toBe(false);
  noteOpened(1);
  expect(wasOpened(1)).toBe(true);
  expect(wasOpened(2)).toBe(false);
});

it('goes without where nothing can be stored', () => {
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } });
  noteOpened(1);
  expect(wasOpened(1)).toBe(false);
});
