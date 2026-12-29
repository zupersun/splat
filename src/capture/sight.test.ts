import { expect, it } from 'vitest';
import { InSight, type Sight } from './sight';

/** Looks every 60 ms for so long. Every picture asked for is answered 300 ms later, by whether the model sees the object. */
function watch() {
  const said: { sight: Sight; at: number }[] = [];
  let now = 0;
  const sight = new InSight((what) => said.push({ sight: what, at: now }));
  sight.restart(now);
  let asked = 0;
  let due: number | undefined;
  const look = (ms: number, found: boolean, model: boolean | null = found, mayAsk = true) => {
    for (const end = now + ms; now < end; now += 60) {
      if (due !== undefined && now >= due) {
        due = undefined;
        sight.answered(model!);
      }
      if (sight.look({ found, waits: due !== undefined, mayAsk, now })) {
        asked++;
        if (model !== null) due = now + 300;
      }
    }
  };
  return { sight, said, look, words: () => said.map(({ sight }) => sight), asked: () => asked };
}

it('sees the object at once when its colours are where they were', () => {
  const { look, words, asked } = watch();
  look(2000, true);
  expect(words()).toEqual(['looking', 'seen']);
  expect(asked()).toBe(0);
});

it('says after about a second that it is gone, though the phone is held still, and sees it again', () => {
  const { look, said, words } = watch();
  look(3000, false);
  expect(words()).toEqual(['looking', 'gone']);
  expect(said[1].at).toBeGreaterThanOrEqual(900);
  expect(said[1].at).toBeLessThan(1700);
  look(600, true);
  expect(words()).toEqual(['looking', 'gone', 'seen']);
});

it('goes by the model when only the colours are lost', () => {
  const { look, words, asked } = watch();
  look(500, true);
  look(5000, false, true);
  expect(words()).toEqual(['looking', 'seen']);
  expect(asked()).toBeGreaterThan(0);
});

it('does not mind one odd picture', () => {
  const { sight, look, words } = watch();
  look(500, true);
  sight.answered(false);
  look(500, false, true);
  look(1000, true);
  expect(words()).toEqual(['looking', 'seen']);
});

it('finds it again by itself while the phone is held still', () => {
  const { look, words } = watch();
  look(3000, false);
  look(3000, false, true);
  expect(words()).toEqual(['looking', 'gone', 'seen']);
});

it('leaves nobody waiting when no answer comes, and asks only so often', () => {
  const { look, words, asked } = watch();
  look(4000, false, null, false);
  expect(words()).toEqual(['looking']);
  look(3000, false, null, false);
  expect(words()).toEqual(['looking', 'seen']);
  look(5000, false, true);
  expect(asked()).toBeLessThanOrEqual(3);
  look(120_000, false, true);
  expect(asked()).toBe(12);
});

it('starts over after a pause', () => {
  const { sight, look, words } = watch();
  look(500, true);
  sight.restart(500);
  look(500, true);
  expect(words()).toEqual(['looking', 'seen', 'looking', 'seen']);
});
