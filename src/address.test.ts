import { expect, it } from 'vitest';
import { address, placeIn } from './address';

it('finds the page within a site that has others', () => {
  expect(placeIn('/', '/')).toBe('');
  expect(placeIn('/', '/scan/')).toBe('/scan');
  expect(placeIn('/thing/', '/thing')).toBe('');
  expect(placeIn('/thing/', '/thing/')).toBe('');
  expect(placeIn('/thing/', '/thing/scan')).toBe('/scan');
  // A neighbour whose name begins alike.
  expect(placeIn('/thing/', '/things/scan')).toBe('/things/scan');
});

it('names every page and file from where the site begins', () => {
  expect(address('/')).toBe('/');
  expect(address('/scan')).toBe('/scan');
  expect(address('/scan', '/thing/')).toBe('/thing/scan');
  expect(address('/', '/thing/')).toBe('/thing/');
});
