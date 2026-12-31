import { beforeEach, expect, it, vi } from 'vitest';
import { askedFor } from './shine';

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
});

it('shows no reflections unless the address says so, and remembers it when the page loads again', () => {
  expect(askedFor('')).toEqual({ shown: false, lamps: 0 });
  expect(askedFor('?shine=1')).toEqual({ shown: true, lamps: 0 });
  expect(askedFor('')).toEqual({ shown: true, lamps: 0 });
  expect(askedFor('?shine=1&lamps=0.4')).toEqual({ shown: true, lamps: 0.4 });
  expect(askedFor('?shine=0')).toEqual({ shown: false, lamps: 0 });
});

it('works without storage', () => {
  vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
  expect(askedFor('?shine=1')).toEqual({ shown: true, lamps: 0 });
  expect(askedFor('')).toEqual({ shown: false, lamps: 0 });
});

it('stays out of the published site, whatever a link says', async () => {
  vi.stubEnv('MODE', 'production');
  vi.stubGlobal('location', { search: '?shine=1&lamps=1' });
  vi.resetModules();
  try {
    expect((await import('./shine')).shine).toEqual({ shown: false, lamps: 0 });
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
