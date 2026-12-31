// When the phone takes the graphics chip away, Safari refuses to hand out a new
// one until the page is loaded again. So a build that dies reloads the page and
// carries on by itself, with lighter settings each time.

import { inView } from '../device/inView';
import { clearHandover } from './handover';

const KEY = 'splat-build-restarts';
const RESUME = 'splat-build-resume';
const MAX_RESTARTS = 2;
const LEFT = 'splat-build-left';
const AFRESH = 'splat-build-afresh';
const SCAN = 'splat-build-scan';
let reloading = false;

/** Reloads the page once it is in view. False when that has been tried enough. */
export async function restartPage(): Promise<boolean> {
  const restarts = restartCount();
  if (restarts >= MAX_RESTARTS) return false;
  try {
    sessionStorage.setItem(KEY, String(restarts + 1));
    sessionStorage.setItem(RESUME, 'yes');
  } catch {
    return false; // Without a count this could go on forever.
  }
  await inView();
  reloading = true;
  location.reload();
  return true;
}

/**
 * Reloads the page in the middle of a healthy build, which then carries on from
 * what was saved. For a page that is slow, see pageSpeed.ts: 15 minutes for what
 * then took 24 seconds. Returns without a reload when it cannot carry on after
 * one, or when this build had one already: some phones may always be slow.
 */
export async function freshPage(signal: AbortSignal): Promise<void> {
  await inView();
  if (signal.aborted) return;
  try {
    if (sessionStorage.getItem(AFRESH) !== null) return;
    sessionStorage.setItem(AFRESH, 'yes');
    sessionStorage.setItem(RESUME, 'yes');
  } catch {
    return;
  }
  reloading = true;
  location.reload();
}

/**
 * Notes when the person leaves the page during a build, or closes or reloads it.
 * A page that dies of the work itself is in view and gets no such chance, which
 * tells the two apart.
 */
export function noteLeaving(signal: AbortSignal): void {
  const note = (write: (storage: Storage) => void) => {
    try {
      write(localStorage);
    } catch {
      // Then it counts as a crash, and the next try is a little rougher.
    }
  };
  const left = () => { if (!reloading) note((s) => s.setItem(LEFT, 'yes')); };
  const back = () => note((s) => s.removeItem(LEFT));
  if (document.hidden) left(); // A build may begin while nobody looks. No event follows then.
  addEventListener('pagehide', left, { signal });
  addEventListener('pageshow', back, { signal });
  // The phone may close a page that is out of view without any further word.
  document.addEventListener('visibilitychange', () => (document.hidden ? left() : back()), { signal });
}

/** True once after the person left during a build. */
export function leftOnPurpose(): boolean {
  try {
    const left = localStorage.getItem(LEFT) !== null;
    localStorage.removeItem(LEFT);
    return left;
  } catch {
    return false;
  }
}

/** True once after each reload the build asked for. If the phone kills the page after that, the person decides. */
export function takeRestart(): boolean {
  try {
    const resume = sessionStorage.getItem(RESUME) !== null;
    sessionStorage.removeItem(RESUME);
    return resume;
  } catch {
    return false;
  }
}

/** Which scan is being built, for the page after this one. There may be two on the phone. */
export function noteBuilding(scanId: number): void {
  try {
    sessionStorage.setItem(SCAN, String(scanId));
  } catch {
    // Then the newest is taken.
  }
}

export function lastBuilding(): number | undefined {
  try {
    return Number(sessionStorage.getItem(SCAN)) || undefined;
  } catch {
    return undefined;
  }
}

/** Whether this page was loaded to carry on with a build. */
export function restartPending(): boolean {
  try {
    return sessionStorage.getItem(RESUME) !== null;
  } catch {
    return false;
  }
}

/** How often this build has died and reloaded the page. */
export function restartCount(): number {
  try {
    return Number(sessionStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}

export function clearRestarts(): void {
  clearHandover();
  try {
    for (const key of [KEY, RESUME, AFRESH]) sessionStorage.removeItem(key);
  } catch {
    // Nothing was kept, so there is nothing to clear.
  }
}
