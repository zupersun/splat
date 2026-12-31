import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** One storage for all tabs, like the browser's. */
class Locks {
  private held = false;
  private readonly queue: (() => void)[] = [];
  request(_name: string, { signal }: { signal: AbortSignal }, work: () => Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
      const go = () => {
        this.held = true;
        void work().then(() => { this.held = false; resolve(); this.queue.shift()?.(); });
      };
      if (!this.held) return go();
      this.queue.push(go);
      signal.addEventListener('abort', () => {
        const at = this.queue.indexOf(go);
        if (at < 0) return;
        this.queue.splice(at, 1);
        reject(signal.reason);
      });
    });
  }
}
/** Every tab loads the page for itself. */
const openTab = async () => {
  vi.resetModules();
  return (await import('./oneTab')).takeTurn;
};
beforeEach(() => vi.stubGlobal('navigator', { locks: new Locks() }));
afterEach(() => vi.unstubAllGlobals());

it('lets one tab work at a time', async () => {
  const [a, b] = [await openTab(), await openTab()];
  const leave = await a(20);
  expect(leave).not.toBeNull();
  expect(await b(20)).toBeNull();
  leave!();
  expect(await b(20)).not.toBeNull();
  expect(await a(20)).toBeNull();
});

it('waits a moment, because the other tab may be nearly done', async () => {
  const [a, b] = [await openTab(), await openTab()];
  const leave = await a(20);
  setTimeout(leave!, 30);
  expect(await b(500)).not.toBeNull();
});

it('shares the turn within a tab until its last part is done', async () => {
  const [a, b] = [await openTab(), await openTab()];
  const [filming, building] = [await a(20), await a(20)];
  filming!();
  filming!(); // Twice counts once.
  expect(await b(20)).toBeNull();
  building!();
  expect(await b(20)).not.toBeNull();
});

it('does not stand in the way of a browser without locks', async () => {
  vi.stubGlobal('navigator', {});
  expect(await (await openTab())(20)).not.toBeNull();
});
