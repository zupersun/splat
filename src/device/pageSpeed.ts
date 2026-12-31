// On the test iPhone a page that the person opens may do ordinary calculations
// about 20 times slower than it should, from start to end. A page that a script
// loaded again never did. Why is not known. So a slow page loads itself again
// before anything is shown.

import { phoneLog } from '../phoneLog';

/** Fast phones take 1 ms, slow pages 20 to 35. */
const SLOW_MS = 8;
const ROUNDS = 6;
const KEY = 'splat-loaded-again';

function calculate(): number {
  const numbers = new Float32Array(1000);
  for (let round = 0; round < 200; round++) for (let i = 1; i < numbers.length; i++) numbers[i] = numbers[i - 1] * 0.5 + (i % 7) + round;
  return numbers[999];
}

/** Milliseconds for a fixed calculation. The first rounds are slow everywhere, until the browser has translated it. */
export function calculationTime(work: () => unknown = calculate, now = () => performance.now()): number {
  let best = Infinity;
  for (let i = 0; i < ROUNDS && best >= SLOW_MS / 4; i++) {
    const before = now();
    work();
    best = Math.min(best, now() - before);
  }
  return best;
}

export function isSlow(when: string, time = calculationTime()): boolean {
  phoneLog(`speed ${when}: ${time.toFixed(1)} ms`);
  return time > SLOW_MS;
}

/** True when the page is being loaded again, so nothing should be started. Once at most, or an old phone would never get anywhere. */
export function loadAgainIfSlow(time?: number): boolean {
  try {
    const again = sessionStorage.getItem(KEY) !== null;
    sessionStorage.removeItem(KEY);
    if (!isSlow(again ? 'after loading again' : 'when opened', time) || again) return false;
    sessionStorage.setItem(KEY, 'yes');
  } catch {
    return false;
  }
  location.reload();
  return true;
}
