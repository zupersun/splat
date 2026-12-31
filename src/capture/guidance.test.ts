import { describe, expect, it } from 'vitest';
import type { Say } from './coverage';
import { cameraProblem, chooseHint, guide, GUIDE_TEXT, isBlurred, nextRound, shareFilmed, shareOfBoth, showsNothingNew, type Guidance, type HintInput, type Moment, type Round } from './guidance';

const good: HintInput = { brightness: 0.5, texturedFraction: 1, speed: 0.15 };

describe('chooseHint', () => {
  it('encourages a scan that is going well', () => {
    expect(chooseHint(good)).toBe('good');
  });
  it('stops whoever is too fast, but not everybody who is quick', () => {
    expect(chooseHint({ ...good, speed: 1.3 })).toBe('slower');
    expect(chooseHint({ ...good, speed: 0.9 })).toBe('good');
  });
  it('reports a dark room ahead of anything else, since it causes the other problems', () => {
    expect(chooseHint({ brightness: 0.05, texturedFraction: 0, speed: 1.3 })).toBe('dark');
  });
  it('reports a blank view, which gives the cameras nothing to go by', () => {
    expect(chooseHint({ ...good, texturedFraction: 0.1, speed: 0 })).toBe('plain');
  });
});

const SAYS: Say[] = ['more', 'start', 'flat', 'missing', 'turning', 'hold', 'settle', 'nothing-new', 'covered', 'gone', 'reached', 'last-side', 'enough', 'again'];

describe('guide', () => {
  const now = (change: Partial<Moment> = {}): Guidance => guide({ hint: 'good', doubt: null, say: 'missing', canFinish: false, ...change });

  it('says one thing for as long as all is well and there is not enough', () => {
    for (const say of SAYS.filter((say) => say !== 'gone')) expect(now({ say }), say).toBe('move');
  });
  it('says what to put right first', () => {
    expect(now({ hint: 'dark', doubt: 'lost' })).toBe('dark');
    expect(now({ hint: 'slower', doubt: 'cut' })).toBe('slow');
    expect(now({ doubt: 'lost' })).toBe('lost');
    expect(now({ say: 'gone' })).toBe('lost');
    expect(now({ sight: 'gone' })).toBe('lost');
    expect(now({ sight: 'gone', say: 'again', canFinish: true })).toBe('lost');
    expect(now({ hint: 'plain' })).toBe('near');
    expect(now({ doubt: 'aside' })).toBe('near');
    expect(now({ doubt: 'cut' })).toBe('close');
  });
  it('does not call the hand that turns the object a problem', () => {
    for (const doubt of ['grew', 'shrank'] as const) expect(now({ say: 'turning', doubt })).toBe('move');
  });
  it('asks for the underside only after a whole way round, and then for nothing more', () => {
    expect(now({ say: 'enough', canFinish: true })).toBe('flip');
    // Nobody can flip a poster, or something that they only got around halfway.
    for (const say of ['reached', 'again', 'last-side', 'nothing-new'] as const) expect(now({ say, canFinish: true })).toBe('done');
  });
  it('goes on guiding whoever turned the object after there was enough', () => {
    expect(now({ say: 'settle', canFinish: true })).toBe('move');
    expect(now({ say: 'settle', canFinish: true, doubt: 'cut' })).toBe('close');
  });
  it('sends nobody back from a poster, or while a hand is at the object', () => {
    for (const say of ['flat', 'turning', 'hold', 'covered'] as const) expect(now({ say, doubt: 'cut' }), say).not.toBe('close');
  });
  it('lets nothing small hide that there is enough', () => {
    expect(now({ say: 'again', canFinish: true, isOver: true, doubt: 'cut' })).toBe('done');
    expect(now({ say: 'enough', canFinish: true, hint: 'plain', doubt: 'cut' })).toBe('flip');
    expect(now({ say: 'enough', canFinish: true, hint: 'dark' })).toBe('dark');
  });
  it('asks somebody who came back for the side that was never filmed', () => {
    expect(now({ say: 'more', canFinish: true, lack: 'unfilmed' })).toBe('flip');
    expect(now({ say: 'more', canFinish: true, lack: 'side' })).toBe('move');
  });
  it('blurs the picture only for what nothing can be captured with', () => {
    expect((Object.keys(GUIDE_TEXT) as Guidance[]).filter(isBlurred)).toEqual(['slow', 'lost', 'close']);
  });
});

describe('shareFilmed', () => {
  const filled = (sides: number) => ({ filled: Array.from({ length: 16 }, (_, i) => i < sides) });

  it('grows with the sides, and never looks finished before Done is there', () => {
    expect(shareFilmed(filled(8), 40)).toBeCloseTo(0.48);
    expect(shareFilmed(filled(16), 40)).toBeLessThan(1);
  });
  it('is no further than the pictures are', () => {
    expect(shareFilmed(filled(16), 5)).toBeLessThan(0.3);
  });
});

describe('nextRound', () => {
  const after = (...says: Say[]) => says.reduce<Round>((round, say) => nextRound(round, { say, canFinish: true }, 40), 'first');

  it('waits until there is enough', () => {
    for (const say of SAYS) expect(nextRound('first', { say, canFinish: false }, 40)).toBe('first');
  });
  it('asks for the flip once, and is over when the bottom was filmed', () => {
    expect(after('enough')).toBe('asking');
    expect(after('enough', 'enough')).toBe('asking');
    expect(nextRound('flipping', { say: 'enough', canFinish: true }, 40)).toBe('flipping');
    expect(nextRound('flipping', { say: 'turning', canFinish: true }, 40)).toBe('second');
    expect(after('enough', 'settle', 'settle')).toBe('second');
    expect(after('enough', 'settle', 'again')).toBe('over');
  });
  it('does not ask again after the flip', () => {
    expect(after('enough', 'turning', 'hold', 'enough')).toBe('over');
    expect(guide({ hint: 'good', doubt: null, say: 'enough', canFinish: true, wasFlipped: true })).toBe('done');
  });
  it('asks nobody who flips it without being asked', () => {
    expect(after('enough', 'turning')).toBe('second');
    expect(after('settle')).toBe('second');
  });
  it('is over at once for what cannot be flipped', () => {
    for (const say of ['reached', 'nothing-new', 'missing', 'last-side'] as const) expect(after(say), say).toBe('over');
  });
  it('keeps Done, and never holds back a scan that is full', () => {
    expect(after('reached', 'settle', 'enough')).toBe('over');
    expect(nextRound('second', { say: 'settle', canFinish: true }, 130)).toBe('over');
  });
  it('does not go on because the object is out of the picture', () => {
    expect(after('enough', 'gone')).toBe('asking');
  });
});

it('goes on from two thirds of the line after the flip', () => {
  expect(shareOfBoth()).toBeCloseTo(2 / 3);
  expect(shareOfBoth(0.5)).toBeGreaterThan(0.8);
  expect(shareOfBoth(1)).toBeLessThan(1);
});

describe('cameraProblem', () => {
  const named = (name: string) => new DOMException('x', name);
  const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
  const INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0.0.0';

  it('tells someone who refused the camera where to allow it', () => {
    expect(cameraProblem(named('NotAllowedError'), SAFARI)).toEqual({ title: 'Camera is off', more: 'Allow it in your browser settings' });
  });
  it('sends people out of an app that keeps the camera to itself', () => {
    for (const name of ['NotAllowedError', 'NotSupportedError']) expect(cameraProblem(named(name), INSTAGRAM)).toMatchObject({ title: 'Open in your browser', isInApp: true });
    // There the app is not to blame.
    expect(cameraProblem(named('NotReadableError'), INSTAGRAM).isInApp).toBeUndefined();
  });
  it('separates a missing camera from one another app is using', () => {
    expect(cameraProblem(named('NotFoundError'), SAFARI).title).toMatch(/no camera/i);
    expect(cameraProblem(named('NotReadableError'), SAFARI).more).toMatch(/other apps/i);
  });
  it('still says something useful for an unknown failure', () => {
    expect(cameraProblem('odd', SAFARI).more).toMatch(/reload/i);
  });
});

it('fits every sentence on one line of a small phone', () => {
  for (const { title, more } of Object.values(GUIDE_TEXT)) {
    expect((title ?? '').length).toBeLessThan(34);
    expect((more ?? '').length).toBeLessThan(44);
  }
});

it('knows when somebody who goes on with a scan shows nothing new', () => {
  for (const moment of [{ sight: 'looking', say: 'more' }, { sight: 'gone', say: 'missing' }, { say: 'more' }, { say: 'gone' }] as const) expect(showsNothingNew(moment)).toBe(true);
  for (const say of ['missing', 'enough', 'turning'] as const) expect(showsNothingNew({ sight: 'seen', say })).toBe(false);
});
