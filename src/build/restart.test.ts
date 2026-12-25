import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeDocument } from './fakeDocument';
import { clearRestarts, freshPage, lastBuilding, leftOnPurpose, noteBuilding, noteLeaving, restartCount, restartPage, restartPending, takeRestart } from './restart';

let page: FakeDocument;
const reload = vi.fn();
const storage = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  };
};

beforeEach(() => {
  page = new FakeDocument();
  reload.mockClear();
  vi.stubGlobal('document', page);
  vi.stubGlobal('location', { reload });
  vi.stubGlobal('sessionStorage', storage());
  vi.stubGlobal('localStorage', storage());
});
afterEach(() => vi.unstubAllGlobals());

it('reloads twice, then gives up', async () => {
  expect(await restartPage()).toBe(true);
  expect(restartCount()).toBe(1);
  expect(await restartPage()).toBe(true);
  expect(await restartPage()).toBe(false);
  expect(reload).toHaveBeenCalledTimes(2);
});

it('carries on once per reload, so a page that dies while carrying on does not loop', async () => {
  expect(takeRestart()).toBe(false);
  await restartPage();
  expect(takeRestart()).toBe(true);
  expect(takeRestart()).toBe(false);
  expect(restartCount()).toBe(1);
});

it('loads the page afresh in the middle of a healthy build, which does not count as a failure', async () => {
  await freshPage(new AbortController().signal);
  expect(reload).toHaveBeenCalledOnce();
  expect(restartCount()).toBe(0);
  expect(restartPending()).toBe(true);
  expect(takeRestart()).toBe(true);
  expect(restartPending()).toBe(false);
});

it('does not load the page afresh once the person has stopped the build', async () => {
  const stopped = new AbortController();
  page.show(false);
  const waiting = freshPage(stopped.signal);
  stopped.abort();
  page.show(true);
  await waiting;
  expect(reload).not.toHaveBeenCalled();
  expect(restartPending()).toBe(false);
});

it('starts counting again after a finished build', async () => {
  await restartPage();
  clearRestarts();
  expect(restartCount()).toBe(0);
});

it('waits for the page to be in view, because a hidden page gets no graphics', async () => {
  page.show(false);
  const restarting = restartPage();
  await Promise.resolve();
  expect(reload).not.toHaveBeenCalled();
  page.show(true);
  expect(await restarting).toBe(true);
  expect(reload).toHaveBeenCalledOnce();
});

it('does not reload when it cannot keep count', async () => {
  vi.stubGlobal('sessionStorage', {
    getItem: () => null,
    setItem: () => {
      throw new Error('blocked');
    },
  });
  expect(await restartPage()).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it('tells someone closing the page from the phone killing it', async () => {
  vi.resetModules(); // Earlier tests asked for a reload.
  const fresh = await import('./restart');
  const window = new EventTarget();
  vi.stubGlobal('addEventListener', window.addEventListener.bind(window));
  const over = new AbortController();
  fresh.noteLeaving(over.signal);
  expect(fresh.leftOnPurpose()).toBe(false); // Killed: no event.

  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('pageshow')); // Came back to the same page.
  expect(fresh.leftOnPurpose()).toBe(false);

  window.dispatchEvent(new Event('pagehide'));
  expect(fresh.leftOnPurpose()).toBe(true);
  expect(fresh.leftOnPurpose()).toBe(false);

  over.abort(); // Nothing is being built any more.
  window.dispatchEvent(new Event('pagehide'));
  expect(fresh.leftOnPurpose()).toBe(false);
});

it('still counts a reload that a dying build asked for', async () => {
  const window = new EventTarget();
  vi.stubGlobal('addEventListener', window.addEventListener.bind(window));
  noteLeaving(new AbortController().signal);
  await restartPage();
  window.dispatchEvent(new Event('pagehide'));
  expect(leftOnPurpose()).toBe(false);
});

it('loads a page afresh once per build, because some phones are slow every time', async () => {
  const { signal } = new AbortController();
  await freshPage(signal);
  await freshPage(signal);
  expect(reload).toHaveBeenCalledOnce();
  clearRestarts(); // The next build.
  await freshPage(signal);
  expect(reload).toHaveBeenCalledTimes(2);
});

it('does not blame the build when the phone closes a page that was out of view', async () => {
  vi.resetModules();
  const fresh = await import('./restart');
  vi.stubGlobal('addEventListener', () => {});
  fresh.noteLeaving(new AbortController().signal);
  page.show(false);
  page.show(true);
  expect(fresh.leftOnPurpose()).toBe(false);
  page.show(false);
  expect(fresh.leftOnPurpose()).toBe(true);
});

it('does not blame a build that began while the page was out of view', async () => {
  vi.resetModules();
  const fresh = await import('./restart');
  vi.stubGlobal('addEventListener', () => {});
  page.show(false);
  fresh.noteLeaving(new AbortController().signal);
  expect(fresh.leftOnPurpose()).toBe(true);
});

it('remembers which scan was being built', () => {
  expect(lastBuilding()).toBeUndefined();
  noteBuilding(7);
  expect(lastBuilding()).toBe(7);
});
