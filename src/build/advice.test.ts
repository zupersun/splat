import { expect, it } from 'vitest';
import type { Stay } from '../shape/makeObject';
import { adviceFor } from './advice';

const stay = (around: number, isUsed = true): Stay => ({ around, isUsed });

it('says nothing when all that was filmed is in the object', () => {
  expect(adviceFor([stay(350), stay(350)], null)).toBeNull();
  // Print told how it was turned over, though the phone hardly moved.
  expect(adviceFor([stay(350), stay(80)], null)).toBeNull();
  expect(adviceFor([stay(40), stay(40), stay(40), stay(40), stay(40)], null)).toBeNull();
});

it('asks to go around it again when the side it was turned over to is too short to use', () => {
  expect(adviceFor([stay(350), stay(83, false)], 'side')).toBe('around');
  // Others show that side too, but worse.
  expect(adviceFor([stay(350), stay(5, false)], null)).toBe('around');
});

it('asks to leave it alone when it was moved all the time', () => {
  expect(adviceFor([stay(10), stay(20, false), stay(5), stay(15, false), stay(30)], 'side')).toBe('still');
  // Somebody who goes around it each time does nothing wrong.
  expect(adviceFor([stay(350), stay(300), stay(340), stay(20, false)], 'side')).toBe('around');
});

it('asks for the underside when nobody showed it', () => {
  expect(adviceFor([stay(350)], 'unfilmed')).toBe('under');
  expect(adviceFor([], 'back')).toBe('under');
});

it('does not blame a person who filmed it well', () => {
  expect(adviceFor([stay(350), stay(350, false)], 'side')).toBe('again');
  expect(adviceFor([stay(350)], 'side')).toBe('again');
});
