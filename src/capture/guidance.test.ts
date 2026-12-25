import { describe, expect, it } from 'vitest';
import { cameraErrorMessage, chooseHint, whatNow, type HintInput, type Lack } from './guidance';

const good: HintInput = { brightness: 0.5, texturedFraction: 1, speed: 0.15 };

describe('chooseHint', () => {
  it('encourages a scan that is going well', () => {
    expect(chooseHint(good)).toBe('good');
  });
  it('asks to slow down before pictures smear', () => {
    expect(chooseHint({ ...good, speed: 0.9 })).toBe('slower');
  });
  it('reports a dark room ahead of anything else, since it causes the other problems', () => {
    expect(chooseHint({ brightness: 0.05, texturedFraction: 0, speed: 0.9 })).toBe('dark');
  });
  it('reports a blank view, which gives the cameras nothing to go by', () => {
    expect(chooseHint({ ...good, texturedFraction: 0.1, speed: 0 })).toBe('plain');
  });
});

describe('whatNow', () => {
  it('names what is missing', () => {
    expect(whatNow({ say: 'missing', missing: ['back'], isGuess: false }, 30)).toBe('Still missing: the back');
    expect(whatNow({ say: 'missing', missing: ['left', 'back', 'right'], isGuess: false }, 30)).toBe('Still missing: its left side, the back and its right side');
  });
  it('asks somebody who came back for what the finished object lacked, and else for sides that were not filmed', () => {
    const more = (lack?: Lack, missing: 'back'[] = []) => whatNow({ say: 'more', missing, isGuess: false }, 30, lack);
    expect(more('unfilmed', ['back'])).toMatch(/never filmed/);
    expect(more('side')).toMatch(/did not fit/);
    expect(more(undefined, ['back'])).toBe('Still missing: the back');
    // Finish is not there yet.
    expect(whatNow({ say: 'more', missing: [], isGuess: false }, 10)).not.toMatch(/Finish/);
    for (const lack of [undefined, 'side', 'unfilmed', 'back', 'object'] as const) expect(more(lack)).toMatch(/tap Finish/);
  });
  it('names no side when nobody knows which one is missing', () => {
    expect(whatNow({ say: 'missing', missing: [], isGuess: true }, 30)).not.toMatch(/missing|back|left|right|gaps/);
  });
  it('always leaves a way out when nothing new comes in, as soon as there is one', () => {
    expect(whatNow({ say: 'nothing-new', missing: ['back'], isGuess: false }, 30)).toMatch(/Finish/);
    expect(whatNow({ say: 'nothing-new', missing: ['back'], isGuess: false }, 10)).not.toMatch(/Finish/);
  });
  it('does not promise an end that cannot come yet', () => {
    for (const say of ['enough', 'last-side', 'again', 'perhaps-done'] as const) {
      expect(whatNow({ say, missing: [], isGuess: false }, 19)).toMatch(/few more pictures/);
      expect(whatNow({ say, missing: [], isGuess: false }, 20)).toMatch(/stops by itself|hold still to finish/i);
    }
  });
});

describe('cameraErrorMessage', () => {
  const named = (name: string) => new DOMException('x', name);

  it('tells someone who refused the camera how to allow it', () => {
    expect(cameraErrorMessage(named('NotAllowedError'))).toMatch(/allow/i);
  });
  it('separates a missing camera from one another app is using', () => {
    expect(cameraErrorMessage(named('NotFoundError'))).toMatch(/no camera/i);
    expect(cameraErrorMessage(named('NotReadableError'))).toMatch(/another app/i);
  });
  it('still says something useful for an unknown failure', () => {
    expect(cameraErrorMessage('odd')).toMatch(/reload/i);
  });
});
