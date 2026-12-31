// The outline model needs a few hundred megabytes, next to the camera. When the
// phone kills the page while filming with it, the next scan goes without. Another
// version of the page may need less, so what an older one noted does not count.

import { BUILD_VERSION } from '../build/version';

const KEY = 'splat-filming-with-model';

const store = <T>(use: (storage: Storage) => T): T | undefined => {
  try {
    return use(localStorage);
  } catch {
    return undefined; // Private browsing, perhaps. Then it is not remembered.
  }
};

/** Call when filming starts. What it returns must be called when filming ends in whatever way that the page survives. */
export function noteFilming(withModel: boolean): () => void {
  if (withModel) store((s) => s.setItem(KEY, String(BUILD_VERSION)));
  return () => store((s) => s.removeItem(KEY));
}

export const diedWhileFilming = (): boolean => store((s) => s.getItem(KEY)) === String(BUILD_VERSION);
