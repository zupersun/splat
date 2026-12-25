// The build has to load the page afresh part-way (see freshPage). What was on
// screen goes along, so that the person does not notice.

import type { BuildStep } from './overallProgress';

export interface Handover {
  fraction: number;
  step: BuildStep;
  note?: string;
  light: boolean;
  /** The picture with the object, as it was shown. */
  still?: string;
}

const KEY = 'splat-build-screen';

export function handOver(screen: Handover): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(screen));
  } catch {
    // Then the next page starts with an emptier screen.
  }
}

/** What the page before this one showed. Undefined once the build has ended, or when nothing was handed over. */
export function handedOver(): Handover | undefined {
  try {
    const screen = sessionStorage.getItem(KEY);
    return screen === null ? undefined : JSON.parse(screen);
  } catch {
    return undefined;
  }
}

export function clearHandover(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
