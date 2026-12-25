import { describe, expect, it } from 'vitest';
import { Coverage, SECTORS } from './coverage';
import type { Look } from './sides';

const look = (side: number, more: Partial<Look> = {}): Look => ({
  side, down: 35, stand: 0, unsure: false, round: false, known: false, guessed: false, flat: false, place: { x: 0.5, y: 0.5 }, ...more,
});
/** From one side to another, both included, one picture every 10 degrees. */
const walk = (from: number, to: number, more: Partial<Look> = {}): Look[] =>
  Array.from({ length: Math.abs(to - from) / 10 + 1 }, (_, i) => look(from + Math.sign(to - from) * i * 10, more));
const covered = (count: number) => Array.from({ length: count }, () => look(0, { unsure: true }));

/** Films these, a picture every 600 ms. The scan ends at `stoppedAt`, or `waited` seconds after the last picture. */
function film(looks: Look[]) {
  const coverage = new Coverage();
  let now = 0;
  let stoppedAt: number | undefined;
  looks.forEach((l, i) => {
    now += 600;
    if (coverage.isOver(now)) stoppedAt ??= i;
    coverage.add(l, now);
  });
  const waited = Array.from({ length: 60 }, (_, s) => s).find((s) => coverage.isOver(now + s * 1000));
  return { coverage, now, stoppedAt, waited, end: coverage.progress(now), later: (ms: number) => coverage.progress(now + ms) };
}

describe('when the scan ends by itself', () => {
  it('ends soon after every side was filmed, whichever way round', () => {
    expect(film(walk(0, 350)).waited).toBeLessThanOrEqual(9);
    expect(film(walk(0, -350)).waited).toBeLessThanOrEqual(9);
  });

  it('never ends halfway, however long the phone is held still or put down', () => {
    const half = film(walk(0, 180));
    expect(half.waited).toBeUndefined();
    expect(half.stoppedAt).toBeUndefined();
  });

  it('gets nowhere from panning on the spot, where the side stays the same', () => {
    const pan = film(Array.from({ length: 60 }, () => look(0)));
    expect(pan.end.filled.filter(Boolean)).toHaveLength(1);
    expect(pan.waited).toBeUndefined();
  });

  it('ends during a second lap at the same height, but films all of a second lap from higher up', () => {
    expect(film([...walk(0, 360), ...walk(370, 720)]).stoppedAt).toBeLessThan(50);
    const higher = film([...walk(0, 360), ...walk(370, 720, { down: 60 })]);
    expect(higher.stoppedAt).toBeUndefined();
    expect(higher.waited).toBeLessThanOrEqual(9);
  });

  it('films all the way round again after the object was laid on its side', () => {
    const noticed = film([...walk(0, 360), ...walk(360, 720, { stand: 1 })]);
    expect(noticed.stoppedAt).toBeUndefined();
    // A plain object looks the same as before, but there was a hand.
    const plain = film([...walk(0, 360), ...covered(3), ...walk(360, 720)]);
    expect(plain.stoppedAt).toBeUndefined();
  });

  it('waits longer while a hand is on the object, counted from when the hand came', () => {
    expect(film([...walk(0, 360), ...covered(2)]).waited).toBeGreaterThan(10);
  });

  it('gives time to lay the object on its side, even when no hand was seen', () => {
    const { coverage, now } = film(walk(0, 360));
    // Holding still for 7 seconds is reading the message and reaching for the object.
    expect(coverage.isOver(now + 7000)).toBe(false);
    let at = now + 7500;
    // A plain thing looks the same as before, but whoever goes on after a break has a reason.
    for (const l of walk(370, 720)) {
      coverage.add(l, at += 600);
      expect(coverage.isOver(at)).toBe(false);
    }
    expect(coverage.isOver(at + 7000)).toBe(true);
  });

  it('ends for a poster, which has one side', () => {
    const poster = film([...walk(0, 30, { flat: true }), ...walk(20, -30, { flat: true })]);
    expect(poster.end.say).toBe('last-side');
    expect(poster.waited).toBeLessThanOrEqual(6);
  });

  it('ends for something in a corner, once all that can be reached was gone over twice and the phone is held still', () => {
    const there = [...walk(0, 60), ...walk(50, -60)];
    expect(film([...there, ...walk(-50, -20)]).waited).toBeUndefined();
    const corner = film([...there, ...walk(-50, 60), ...walk(50, 0)]);
    expect(corner.end.say).toBe('last-side');
    expect(corner.stoppedAt).toBeUndefined();
    expect(corner.waited).toBeLessThanOrEqual(9);
  });

  /** A third of a circle, then a turn that nobody could follow, and so on. */
  const quarters = (count: number, how: Partial<Look> = { guessed: true }) =>
    Array.from({ length: count }, (_, k) => {
      const arc = walk(k * 45 + (k % 2 ? 110 : 0), k * 45 + (k % 2 ? 0 : 110), { stand: k });
      return k ? [{ ...arc[0], ...how }, ...arc.slice(1)] : arc;
    }).flat();

  it('ends when the object was turned until every side was shown, however far each turn was', () => {
    const all = film(quarters(4));
    expect(all.stoppedAt).toBeUndefined();
    expect(all.waited).toBeLessThanOrEqual(9);
    expect(film(quarters(2)).waited).toBeUndefined();
  });

  it('needs more patience the less was shown, and says how to end it', () => {
    const three = film(quarters(3).slice(0, 27));
    expect(three.coverage.isEnough).toBe(false);
    expect(three.later(6000).say).toBe('perhaps-done');
    expect(three.waited).toBeGreaterThan(12);
  });

  it('counts a hand that was on a plain object as a turn, because such a thing looks the same afterwards', () => {
    const turns = (count: number) => [look(0), ...Array.from({ length: count }, () => [...covered(3), look(0), look(3)]).flat()];
    expect(film(turns(7)).waited).toBeDefined();
    expect(film(turns(3)).waited).toBeGreaterThan(12);
    expect(film(turns(2)).waited).toBeUndefined();
  });

  it('counts a hand that was seen as a turn too, even when the guide noticed nothing', () => {
    const coverage = new Coverage();
    let now = 0;
    for (let turn = 0; turn < 6; turn++) {
      if (turn) coverage.handSeen(true, now += 600);
      if (turn) coverage.handSeen(false, now += 600);
      for (const l of [look(0), look(3)]) coverage.add(l, now += 600);
    }
    expect(coverage.isEnough).toBe(true);
    expect(coverage.isOver(now + 9000)).toBe(true);
    coverage.handSeen(true, now + 3000);
    expect(coverage.isOver(now + 10_000)).toBe(false);
    expect(coverage.progress(now + 10_000).say).toBe('hand');
  });

  it('gives no less time to turn the object again when it only thinks that it saw every side', () => {
    const { coverage, now } = film([look(0), ...Array.from({ length: 5 }, () => [...covered(3), look(0), look(3)]).flat()]);
    expect(coverage.isEnough).toBe(true);
    // In the test films, turning it takes up to 7 seconds without a hand in the picture.
    expect(coverage.isOver(now + 8000)).toBe(false);
    expect(coverage.isOver(now + 10_000)).toBe(true);
  });

  it('counts one turn once, whether the looks tell of it first or the hand', () => {
    for (const handFirst of [false, true]) {
      const coverage = new Coverage();
      let now = 0;
      const see = (l: Look, hand: boolean) => {
        now += 600;
        if (handFirst) coverage.handSeen(hand, now);
        coverage.add(l, now);
        if (!handFirst) coverage.handSeen(hand, now + 300);
      };
      see(look(0), false);
      for (let turn = 1; turn <= 4; turn++) {
        for (const l of covered(3)) see(l, true);
        // The outline of the last picture with the hand comes after the first clear look.
        see(look(turn * 45, { guessed: true, stand: turn }), !handFirst);
        for (let i = 0; i < 4; i++) see(look(turn * 45, { stand: turn }), false);
      }
      // Four turns of an eighth each: a little more than half was shown.
      expect(coverage.isEnough, `hand first: ${handFirst}`).toBe(false);
    }
  });

  it('never ends while the person is still going, unless they go over the same sides again and again', () => {
    const going = film([...quarters(4), ...walk(135, 200, { stand: 3 })]);
    expect(going.stoppedAt).toBeUndefined();
    const onAndOn = Array.from({ length: 6 }, () => [...walk(135, 235, { stand: 3 }), ...walk(235, 135, { stand: 3 })]).flat();
    expect(film([...quarters(4), ...onAndOn]).stoppedAt).toBeDefined();
  });
});

describe('after somebody came back to a scan that had ended, to film more', () => {
  /** Every side was filmed before, and now all of that was added again. */
  const back = (before: Look[] = [...walk(0, 360), ...walk(370, 520)]) => {
    const coverage = new Coverage();
    coverage.expectMore();
    before.forEach((l, i) => coverage.add(l, i * 600));
    const now = before.length * 600;
    expect(coverage.isOver(now + 60_000)).toBe(false);
    expect(coverage.progress(now)).toMatchObject({ say: 'more', missing: [] });
    coverage.cameBack(now);
    return { coverage, now };
  };
  const film = (coverage: Coverage, from: number, looks: Look[]) => looks.reduce((now, l) => {
    coverage.add(l, now + 600);
    return now + 600;
  }, from);

  it('never ends before something was shown, however long the phone is held still', () => {
    const { coverage, now } = back();
    expect(coverage.isEnough).toBe(true);
    for (let s = 0; s < 300; s++) expect(coverage.isOver(now + s * 1000)).toBe(false);
    expect(coverage.progress(now + 60_000).say).toBe('more');
  });

  it('does not end because of one more picture, nor of going to and fro in one spot', () => {
    const { coverage, now } = back();
    const later = film(coverage, now + 20_000, Array.from({ length: 12 }, () => [...walk(160, 180), ...walk(170, 170)]).flat());
    expect(coverage.isOver(later + 60_000)).toBe(false);
  });

  it('ends by itself once more was shown and nothing else comes, with more patience than before', () => {
    const { coverage, now } = back();
    const later = film(coverage, now + 20_000, walk(160, 320, { stand: 1 }));
    expect(coverage.isOver(later + 10_000)).toBe(false);
    expect(coverage.isOver(later + 16_000)).toBe(true);
  });

  it('names what is missing when not every side was filmed before, and goes on until those were', () => {
    const { coverage, now } = back(walk(0, 180));
    expect(coverage.progress(now + 100)).toMatchObject({ say: 'more', missing: ['right'] });
    const later = film(coverage, now + 5000, walk(190, 260));
    expect(coverage.progress(later).say).toBe('missing');
    expect(coverage.isOver(later + 60_000)).toBe(false);
  });

  it('does not speak of a hand that was there when the scan ended', () => {
    const coverage = new Coverage();
    coverage.expectMore();
    coverage.add(look(0), 0);
    coverage.handSeen(true, 600);
    covered(3).forEach((l, i) => coverage.add(l, 600 + i * 600));
    coverage.cameBack(3000);
    expect(coverage.progress(60_000).say).toBe('more');
  });

  it('still says when the object is out of the picture', () => {
    const { coverage, now } = back();
    coverage.add(look(160, { place: { x: 0.02, y: 0.5 } }), now + 600);
    expect(coverage.progress(now + 700).say).toBe('gone');
  });
});

describe('what the page says', () => {
  it('names the sides that are missing, clockwise from the first', () => {
    const { end } = film(walk(0, 180));
    expect(end.say).toBe('missing');
    expect(end.missing).toEqual(['right']);
    expect(end.filled).toHaveLength(SECTORS);
  });

  it('names no side once the object was turned nobody knows how far, or may have been', () => {
    const turned = film([...walk(0, 110), { ...look(155), guessed: true, stand: 1 }, ...walk(150, 100, { stand: 1 })]);
    expect(turned.end).toMatchObject({ say: 'missing', isGuess: true, missing: [] });
    // Back over the same sides: there is no way further, or the object was turned without anybody seeing it.
    expect(film([...walk(0, 110), ...walk(100, 40)]).end).toMatchObject({ isGuess: true, missing: [] });
    // Then the ring shows how much was filmed, because nobody knows where.
    expect(turned.end.filled.filter(Boolean).length).toBeGreaterThan(5);
    expect(turned.end.here).toBeUndefined();
  });

  it('never asks for the back of a poster', () => {
    const { end } = film(walk(0, 40, { flat: true }));
    expect(end).toMatchObject({ say: 'flat', missing: [] });
  });

  it('asks for another round once the object was laid down differently', () => {
    expect(film([...walk(0, 360), ...covered(3), ...walk(360, 420)]).end.say).toBe('again');
  });

  it('says so when nothing new comes in', () => {
    expect(film(walk(0, 90)).later(6000).say).toBe('nothing-new');
  });

  it('tells an object that left the picture from a hand in the way, and counts neither', () => {
    const gone = film([look(0), look(90, { place: { x: 0.02, y: 0.5 } })]);
    expect(gone.end.say).toBe('gone');
    expect(gone.end.filled.filter(Boolean)).toHaveLength(1);
    const hand = film([look(0), ...covered(2)]);
    expect(hand.later(6000).say).toBe('hand');
    expect(hand.end.here).toBeUndefined();
  });
});

it('does not speak of a hand when outlines say that there is none', () => {
  const coverage = new Coverage();
  coverage.add(look(0), 0);
  coverage.handSeen(false, 100);
  for (const l of covered(5)) coverage.add(l, 1000);
  expect(coverage.progress(9000).say).not.toBe('hand');
});

it('spaces pictures further apart only when they run out', () => {
  const start = new Coverage();
  expect(start.sparing(129)).toBe(1);
  expect(start.sparing(40)).toBeGreaterThan(2);
  expect(start.sparing(1)).toBeLessThanOrEqual(3);
  expect(film(walk(0, 360)).coverage.sparing(40)).toBe(1);
});
