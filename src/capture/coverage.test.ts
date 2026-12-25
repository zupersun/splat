import { describe, expect, it } from 'vitest';
import { Coverage, SECTORS } from './coverage';
import type { Portrait } from './portrait';
import type { Look } from './sides';

const look = (side: number, more: Partial<Look> = {}): Look => ({
  side, heading: side, zero: 0, stayed: true, down: 35, stand: 0, unsure: false, round: false, known: false, guessed: false, flat: false, place: { x: 0.5, y: 0.5 }, ...more,
});
/** From one side to another, both included, one picture every 10 degrees. */
const walk = (from: number, to: number, more: Partial<Look> = {}): Look[] =>
  Array.from({ length: Math.abs(to - from) / 10 + 1 }, (_, i) => look(from + Math.sign(to - from) * i * 10, more));

/** What a picture shows by its outline: the side of the object in view, or something that covers it. */
type Shows = number | 'covered' | 'gone';
/** Of things that look different from every side, and change slowly on the way. From 1000 on they lie on their side. */
const portrait = (shows: Shows, count: number): Portrait => ({
  filled: new Uint8Array(400).fill(255),
  colours: Uint8Array.from({ length: 1200 }, (_, i) => (shows === 'covered' ? (i * 7919 * (count + 3)) % 251 : 128 + 100 * Math.sin(i * (Number(shows) >= 1000 ? 2.3 : 1.7) + ((Number(shows) * Math.PI) / 180) * (1 + (i % 2))))),
});
interface Shot { look: Look; shows: Shows }
/** The phone goes from one direction to another while the object is turned by `turned` degrees from how it lay first. */
const around = (from: number, to: number, turned = 0, more: Partial<Look> = {}): Shot[] =>
  walk(from, to, more).map((l) => ({ look: l, shows: l.side + turned }));
const hand = (side: number, count = 3): Shot[] => Array.from({ length: count }, () => ({ look: look(side, { stayed: false, unsure: true }), shows: 'covered' }));

/** Films these, a picture every 600 ms, and the page says at once what there is to say. The scan ends at `stoppedAt`, or `waited` seconds after the last picture. */
function film(shots: (Look | Shot)[]) {
  const coverage = new Coverage();
  let now = 0;
  let stoppedAt: number | undefined;
  const isOver = (at: number) => {
    const { say } = coverage.progress(at);
    coverage.told(['reached', 'last-side', 'enough', 'again'].includes(say) ? say : undefined, at);
    return coverage.isOver(at);
  };
  const add = (one: Look | Shot, i: number) => {
    now += 600;
    if (isOver(now)) stoppedAt ??= i;
    const shot = 'look' in one ? one : { look: one, shows: undefined };
    coverage.add(shot.look, now, i);
    if (shot.shows !== undefined) coverage.outlined(i, shot.shows === 'gone' ? { mask: null, portrait: null } : { mask: new Uint8Array(1), portrait: portrait(shot.shows, i) });
  };
  shots.forEach(add);
  const end = coverage.progress(now);
  /** Also says what is on screen at every second until then. */
  const wait = (seconds = 60) => {
    for (let s = 0; s < seconds; s++) if (isOver(now + s * 1000)) return s;
    return undefined;
  };
  return { coverage, now, stoppedAt, isOver, waited: wait(), end, later: (ms: number) => coverage.progress(now + ms) };
}

describe('when the scan ends by itself', () => {
  it('ends after every side was filmed, whichever way round, with 15 seconds to show the underside', () => {
    for (const { waited } of [film(walk(0, 350)), film(walk(0, -350))]) {
      expect(waited).toBeGreaterThanOrEqual(13);
      expect(waited).toBeLessThanOrEqual(16);
    }
  });

  it('counts that time from when the message is on screen, and never ends without it', () => {
    const { coverage, now } = film(walk(0, 360));
    coverage.told(undefined, now + 60_000);
    expect(coverage.isOver(now + 120_000)).toBe(false);
    coverage.told('It ends soon', now + 120_000);
    expect(coverage.isOver(now + 134_000)).toBe(false);
    expect(coverage.isOver(now + 135_000)).toBe(true);
  });

  it('gives whoever still walks after a whole round twice the time', () => {
    const { coverage, now } = film(walk(0, 360));
    coverage.told('It ends soon', now);
    // To and fro where it was filmed before.
    for (let s = 1; s <= 28; s++) {
      expect(coverage.isOver(now + s * 1000)).toBe(false);
      coverage.add(look(360 + (s % 2) * 20), now + s * 1000, 100 + s);
    }
    expect(coverage.isOver(now + 31_000)).toBe(true);
  });

  it('starts that time again when another message takes its place', () => {
    const { coverage, now } = film(walk(0, 360));
    coverage.told('one', now + 60_000);
    coverage.told('other', now + 74_000);
    expect(coverage.isOver(now + 80_000)).toBe(false);
  });

  it('does not call it enough while a side is known to be missing', () => {
    // Nearly a quarter of the way round is missing, and nobody turned back.
    const most = film(around(0, 280));
    expect(most.end.say).toBe('missing');
    expect(most.coverage.isEnough).toBe(false);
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

  it('ends during further laps at the same height, but films all of a second lap from higher up', () => {
    expect(film([...walk(0, 360), ...walk(370, 1080)]).stoppedAt).toBeLessThan(90);
    expect(film([...walk(0, 360), ...walk(370, 720, { down: 60 })]).stoppedAt).toBeUndefined();
  });

  it('films all the way round again after the object was laid on its side', () => {
    const laid = film([...around(0, 360), ...hand(0), ...around(0, 360, 0, { down: 36 }).map((shot) => ({ ...shot, shows: Number(shot.shows) + 1080 }))]);
    expect(laid.stoppedAt).toBeUndefined();
    expect(laid.end.say).toBe('again');
    expect(laid.waited).toBeLessThanOrEqual(10);
  });

  it('never ends while something moves at the object', () => {
    expect(film([...around(0, 360), ...hand(0, 40)]).stoppedAt).toBeUndefined();
  });

  it('gives time to lay the object on its side, even when nobody saw that', () => {
    const { coverage, now, isOver } = film(walk(0, 360));
    let at = now + 7500;
    // A plain thing looks the same as before, but whoever goes on after a break has a reason.
    walk(370, 720).forEach((l, i) => {
      coverage.add(l, at += 600, 100 + i);
      expect(isOver(at)).toBe(false);
    });
  });

  it('ends for a poster, which has one side', () => {
    const poster = film([...walk(0, 30, { flat: true }), ...walk(20, -30, { flat: true })]);
    expect(poster.end.say).toBe('reached');
    expect(poster.waited).toBeLessThanOrEqual(6);
  });

  it('ends for something in a corner, once all that can be reached was gone over twice and the phone is held still', () => {
    const there = [...walk(0, 60), ...walk(50, -60)];
    expect(film([...there, ...walk(-50, -20)]).waited).toBeUndefined();
    const corner = film([...there, ...walk(-50, 60), ...walk(50, 0)]);
    expect(corner.end.say).toBe('reached');
    expect(corner.stoppedAt).toBeUndefined();
    expect(corner.waited).toBeLessThanOrEqual(16);
  });

  it('counts a turn once the phone went around the object enough after it', () => {
    const turns = (arc: number, count: number) => Array.from({ length: count }, (_, k) => [...(k ? hand(0) : []), ...around(0, arc, k * 90), ...around(arc, 0, k * 90)]).flat();
    const all = film(turns(80, 4));
    expect(all.coverage.isEnough).toBe(true);
    expect(all.waited).toBeLessThanOrEqual(16);
    // Two or three pictures from one spot after every turn: the build cannot place those.
    const thin = film(turns(20, 12));
    expect(thin.coverage.isEnough).toBe(false);
    expect(thin.waited).toBeUndefined();
    expect(thin.end.say).toBe('settle');
  });

  it('counts nothing for turning it back to a side from before', () => {
    const wiggle = Array.from({ length: 8 }, (_, k) => [...hand(0), ...around(0, 60, (k % 2) * 90), ...around(60, 0, (k % 2) * 90)]).flat();
    expect(film(wiggle).coverage.isEnough).toBe(false);
  });

  it('does not end on a guess, however long it takes', () => {
    const three = film([...around(0, 60), ...hand(60), ...around(60, 0, 120), ...hand(0), ...around(0, 60, 240)]);
    expect(three.coverage.isEnough).toBe(false);
    expect(three.waited).toBeUndefined();
  });

  it('counts nothing when the outline is empty either', () => {
    const coverage = new Coverage();
    walk(0, 100).forEach((l, i) => {
      coverage.add(l, i * 600, i);
      coverage.outlined(i, { mask: new Uint8Array(1), portrait: null });
    });
    expect(coverage.progress(6000).say).toBe('gone');
  });

  it('counts nothing while the object is not in the picture', () => {
    const gone = film(walk(0, 360).map((l) => ({ look: l, shows: 'gone' as const })));
    expect(gone.end.filled.filter(Boolean)).toHaveLength(0);
    expect(gone.end.say).toBe('gone');
    expect(gone.waited).toBeUndefined();
  });
});

describe('a phone that stays put while the object is turned', () => {
  const still = (shows: number, count: number, at = 360): Shot[] => Array.from({ length: count }, () => ({ look: look(at), shows }));

  it('asks for pictures of every new way the object lies, though nothing moves, until there are enough', () => {
    expect(film(still(0, 5, 0)).coverage.pace(100).every).toBe(Infinity);
    const paused = film([...around(0, 360), ...hand(360), ...still(90, 2)]);
    expect(paused.coverage.pace(80).every).toBeLessThanOrEqual(350);
    // A lap showed that side, so five have to do.
    expect(film([...around(0, 360), ...hand(360), ...still(90, 5)]).coverage.pace(80).every).toBe(Infinity);
    const flipped = (count: number) => film([...around(0, 360), ...hand(360), ...still(1080, count)]).coverage.pace(80).every!;
    expect(flipped(2)).toBeLessThanOrEqual(350);
    expect(flipped(5)).toBeGreaterThan(flipped(2));
    expect(flipped(5)).toBeLessThan(Infinity);
    expect(flipped(9)).toBe(Infinity);
    // The last picture still shows the hand.
    expect(film([...around(0, 360), ...hand(360)]).coverage.pace(80).every).toBeLessThanOrEqual(350);
  });

  it('leaves it to the movement when the phone goes on, because pictures from one spot more often confuse the build', () => {
    const walker = film([...around(0, 360), ...around(375, 385, 1080)]);
    expect(walker.coverage.pace(80).every).toBe(Infinity);
    expect(walker.waited).toBeDefined();
    const leaving = film([...around(0, 60), ...hand(60), ...around(60, 80, 90)]);
    expect(leaving.coverage.pace(80).every).toBe(Infinity);
    // A hand in front of somebody who walks.
    expect(film([...around(0, 60), ...hand(75)]).coverage.pace(80).every).toBe(Infinity);
  });

  it('takes fewer pictures of a hand the longer that stays', () => {
    const { every } = film([...around(0, 90), ...hand(90, 20)]).coverage.pace(80);
    expect(every!).toBeGreaterThan(1000);
  });

  it('neither ends nor calls it enough before the newest way it lies was filmed', () => {
    const begun = film([...around(0, 360), ...hand(360), ...still(1080, 3)]);
    expect(begun.end.say).toBe('hold');
    expect(begun.waited).toBeUndefined();
    const done = film([...around(0, 360), ...hand(360), ...still(1080, 6)]);
    expect(done.end.say).toBe('again');
    expect(done.waited).toBeLessThanOrEqual(10);
  });

  it('says something else while it is being turned', () => {
    expect(film([...around(0, 360), ...hand(360)]).end.say).toBe('turning');
  });

  it('does not tell somebody who walks to hold still', () => {
    expect(film([...around(0, 60), ...hand(60), ...around(60, 30, 90)]).end.say).not.toBe('hold');
    // It suddenly looks different, but the phone went on meanwhile.
    expect(film([...around(0, 60), ...around(75, 85, 120)]).end.say).not.toBe('hold');
    expect(film([...around(0, 360), ...around(375, 385, 1080)]).end.say).toBe('again');
  });

  it('counts the pictures that the page has not got round to yet', () => {
    const { coverage } = film([...around(0, 360), ...hand(360), ...still(1080, 2)]);
    expect(coverage.pace(80, 2).every).toBeLessThanOrEqual(350);
    expect(coverage.pace(80, 3).every).toBeGreaterThan(1000);
    expect(film([...around(0, 90), ...hand(90, 3)]).coverage.pace(80, 9).every).toBeGreaterThan(1000);
  });

  it('takes what a new way needs, however few pictures are left', () => {
    const begun = film([...around(0, 360), ...hand(360), ...still(1080, 2)]);
    expect(begun.coverage.pace(8).sparing).toBeGreaterThan(1);
    expect(begun.coverage.pace(8).every).toBeLessThanOrEqual(350);
  });

  it('is sparing with sides that are covered at that height', () => {
    expect(film(walk(0, 100)).coverage.pace(100).sparing).toBe(1);
    const twice = walk(0, 440);
    // Not more, or a turn that nobody noticed would leave the build too few pictures of a side.
    expect(film(twice).coverage.pace(100).sparing).toBe(2);
    expect(film([...twice, look(450, { down: 60 })]).coverage.pace(100).sparing).toBe(1);
    // Slowly, but for the first time.
    expect(film(Array.from({ length: 40 }, (_, i) => look(i * 3))).coverage.pace(100).sparing).toBe(1);
  });
});

describe('after somebody came back to a scan that had ended, to film more', () => {
  /** Every side was filmed before, and now all of that was added again. */
  const back = (before: Look[] = [...walk(0, 360), ...walk(370, 520)]) => {
    const coverage = new Coverage();
    coverage.expectMore();
    before.forEach((l, i) => coverage.add(l, i * 600, i));
    const now = before.length * 600;
    expect(coverage.isOver(now + 60_000)).toBe(false);
    expect(coverage.progress(now)).toMatchObject({ say: 'more', missing: [] });
    coverage.cameBack(now);
    return { coverage, now };
  };
  const film = (coverage: Coverage, from: number, looks: Look[]) => looks.reduce((now, l, i) => {
    coverage.add(l, now + 600, 1000 + i);
    return now + 600;
  }, from);
  /** The page says at once what there is to say. */
  const isOver = (coverage: Coverage, now: number) => {
    const { say } = coverage.progress(now);
    coverage.told(['reached', 'last-side', 'enough', 'again'].includes(say) ? say : undefined, now);
    return coverage.isOver(now);
  };

  it('never ends before something was shown, however long the phone is held still', () => {
    const { coverage, now } = back();
    expect(coverage.isEnough).toBe(true);
    for (let s = 0; s < 300; s++) expect(isOver(coverage, now + s * 1000)).toBe(false);
    expect(coverage.progress(now + 60_000).say).toBe('more');
  });

  it('does not end because of one more picture, nor of going to and fro in one spot', () => {
    const { coverage, now } = back();
    const later = film(coverage, now + 20_000, Array.from({ length: 12 }, () => [...walk(160, 180), ...walk(170, 170)]).flat());
    expect(isOver(coverage, later)).toBe(false);
    expect(isOver(coverage, later + 60_000)).toBe(false);
  });

  it('ends by itself once more was shown and nothing else comes, with more patience than before', () => {
    const { coverage, now } = back();
    const later = film(coverage, now + 20_000, walk(160, 320, { stand: 1 }));
    expect(isOver(coverage, later)).toBe(false);
    expect(isOver(coverage, later + 10_000)).toBe(false);
    expect(isOver(coverage, later + 16_000)).toBe(true);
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
    [{ look: look(0), shows: 0 as Shows }, ...hand(0)].forEach(({ look, shows }, i) => {
      coverage.add(look, i * 600, i);
      coverage.outlined(i, { mask: new Uint8Array(1), portrait: portrait(shows, i) });
    });
    coverage.cameBack(3000);
    expect(coverage.progress(60_000).say).toBe('more');
  });

  it('still says when the object is out of the picture', () => {
    const { coverage, now } = back();
    coverage.add(look(160, { place: { x: 0.02, y: 0.5 } }), now + 600, 1000);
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
    const turned = film([...around(0, 110), ...hand(110), ...around(110, 30, 180)]);
    expect(turned.end).toMatchObject({ say: 'missing', isGuess: true, missing: [] });
    // Back over the same sides: there is no way further, or the object was turned without anybody seeing it.
    expect(film([...walk(0, 110), ...walk(100, 40)]).end).toMatchObject({ isGuess: true, missing: [] });
    // Then the ring shows how much was filmed, because nobody knows where.
    expect(turned.end.filled.filter(Boolean).length).toBeGreaterThan(5);
    expect(turned.end.here).toBeUndefined();
  });

  it('never asks for the back of a poster', () => {
    expect(film(walk(0, 40, { flat: true })).end).toMatchObject({ say: 'flat', missing: [] });
  });

  it('says so when nothing new comes in, but not to somebody who is turning the object', () => {
    expect(film(walk(0, 90)).later(6000).say).toBe('nothing-new');
    expect(film([...around(0, 60), ...hand(60, 2)]).later(5500).say).toBe('turning');
  });

  it('says so when something keeps covering the object', () => {
    expect(film([...around(0, 60), ...hand(60, 20)]).end.say).toBe('covered');
  });

  it('gives time after a pause before it says that nothing new comes', () => {
    const { coverage, now } = film(walk(0, 90));
    coverage.goOn(now + 60_000);
    expect(coverage.progress(now + 63_000).say).toBe('missing');
  });
});

it('spaces pictures further apart only when they run out', () => {
  const start = new Coverage();
  expect(start.pace(129).sparing).toBe(1);
  expect(start.pace(40).sparing).toBeGreaterThan(2);
  expect(start.pace(1).sparing).toBeLessThanOrEqual(3);
  expect(film(walk(0, 340)).coverage.pace(40).sparing).toBe(1);
});
