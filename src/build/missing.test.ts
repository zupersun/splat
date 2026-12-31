import { expect, it } from 'vitest';
import { whatIsMissing } from './missing';

const all = { flat: false, positions: 1, leftOut: 0, open: false, unseen: 0.02, thin: false, unused: 0 };

it('says nothing about a whole object, even when some pictures were not needed', () => {
  expect(whatIsMissing(all)).toBeNull();
  expect(whatIsMissing({ ...all, unused: 14 })).toBeNull();
});

it('does not blame the person for a side that they did film', () => {
  // The juice box of 2026-12-24: 14 of 33 pictures unused, and its back a hole.
  expect(whatIsMissing({ ...all, open: true, unused: 14 })).toBe('side');
  expect(whatIsMissing({ ...all, leftOut: 6, unused: 6, unseen: 0.1 })).toBe('side');
});

it('says that a side was never filmed', () => {
  expect(whatIsMissing({ ...all, open: true, unused: 2 })).toBe('unfilmed');
});

it('knows that something flat has no other side to miss, unless that was filmed too', () => {
  expect(whatIsMissing({ ...all, flat: true, leftOut: 3, open: true })).toBeNull();
  expect(whatIsMissing({ ...all, flat: true, leftOut: 12 })).toBe('back');
});

it('does not miss a side when others show all that the left out pictures did', () => {
  expect(whatIsMissing({ ...all, leftOut: 6, unused: 6 })).toBeNull();
});

it('misses the underside of a tall box, which was filmed but left out', () => {
  // Far too small to count as open.
  expect(whatIsMissing({ ...all, leftOut: 6, unused: 6, unseen: 0.06 })).toBe('side');
});

it('does not trust that all is there when thin parts are missing', () => {
  expect(whatIsMissing({ ...all, leftOut: 24, unused: 24, thin: true })).toBe('side');
});

it('misses a side that no picture shows although the object was turned over', () => {
  // The chrome glasses case of 2026-12-30: two full rounds, joined as if it had only been turned on the spot.
  expect(whatIsMissing({ ...all, positions: 2, unseen: 0.12 })).toBe('unfilmed');
  expect(whatIsMissing({ ...all, positions: 2, unseen: 0.12, unused: 9 })).toBe('side');
  expect(whatIsMissing({ ...all, positions: 2, unseen: 0.037 })).toBeNull();
});

it('does not ask for the side it stands on when it was never turned over', () => {
  expect(whatIsMissing({ ...all, unseen: 0.12 })).toBeNull();
});
