import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Steady } from './steady';

let shown: (string | undefined)[];
let steady: Steady;
beforeEach(() => {
  vi.useFakeTimers();
  shown = [];
  steady = new Steady((text) => shown.push(text));
});
afterEach(() => { vi.useRealTimers(); });

it('leaves a message up long enough to read, and then shows the newest', () => {
  steady.say('Still missing: the back');
  vi.advanceTimersByTime(200);
  steady.say('Slow down a little');
  vi.advanceTimersByTime(200);
  steady.say('Still missing: a few gaps in between');
  expect(shown).toEqual(['Still missing: the back']);
  vi.advanceTimersByTime(3000);
  expect(shown).toEqual(['Still missing: the back', 'Still missing: a few gaps in between']);
});

it('does not change at all when a message comes back before it was replaced', () => {
  steady.say('a');
  steady.say('b');
  steady.say('a');
  vi.advanceTimersByTime(5000);
  expect(shown).toEqual(['a']);
});

it('shows the next one at once when the last was up for a while, and after a break', () => {
  steady.say('a');
  vi.advanceTimersByTime(5000);
  steady.say('b');
  expect(shown).toEqual(['a', 'b']);
  steady.say(undefined);
  steady.say('c');
  expect(shown).toEqual(['a', 'b', undefined, 'c']);
});
