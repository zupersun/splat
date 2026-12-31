import { expect, it, vi } from 'vitest';
import { SolveAhead } from '../build/solveAhead';
import { asksForDepth } from './trial';

it('guesses depths only where the address asks for it', () => {
  expect(asksForDepth('')).toBe(false);
  expect(asksForDepth('?shine=1')).toBe(false);
  expect(asksForDepth('?depth=1')).toBe(true);
});

it('starts nothing for it while filming otherwise', () => {
  const ahead = new SolveAhead(1);
  expect(ahead.guessing).toBeUndefined();
  ahead.outline(0, new Blob(), { mask: null, width: 4, height: 4, around: null } as never, 0);
  ahead.over();
  ahead.stop();
});

it('stays out of the published site, whatever a link says', async () => {
  vi.stubGlobal('location', { search: '?depth=1' });
  vi.resetModules();
  try {
    expect((await import('./trial')).guessesDepth).toBe(true);
    vi.stubEnv('MODE', 'production');
    vi.resetModules();
    expect((await import('./trial')).guessesDepth).toBe(false);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
