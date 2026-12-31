// Two tabs with this page share one storage, one camera and one graphics chip.
// So only one at a time films, builds or deletes.

const NAME = 'splat-scanner';
/** Another tab may be done any moment, and a page that has just been reloaded has to wait until its old self is gone. */
const WAIT_MS = 1000;

export const OTHER_TAB = 'This page is open in another tab, which is busy with a scan. Go on there, or close that tab, then try again here.';

/** Parts of this page that are at work. They share the turn. */
let users = 0;
let turn: Promise<(() => void) | null> | undefined;

/** Null when another tab is at work. Otherwise call what it returns when done. */
export async function takeTurn(wait = WAIT_MS): Promise<(() => void) | null> {
  users++;
  const mine = (turn ??= ask(wait));
  let left = false;
  const leave = () => {
    if (left) return;
    left = true;
    if (--users > 0) return;
    turn = undefined;
    void mine.then((end) => end?.());
  };
  if (await mine) return leave;
  leave();
  return null;
}

function ask(wait: number): Promise<(() => void) | null> {
  // Every browser that can build has locks. Without them, a scan notices when it is gone (scanStore.ts).
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((resolve) => {
    navigator.locks
      .request(NAME, { signal: AbortSignal.timeout(wait) }, () => new Promise<void>((end) => resolve(end)))
      .catch(() => resolve(null));
  });
}
