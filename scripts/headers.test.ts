import { expect, it } from 'vitest';
import headers from '../public/_headers?raw';
import { headersFor } from './headers.ts';

const rule = (text: string, name: string) => new RegExp(`[ ;]${name} ([^;]*)`).exec(text)?.[1];

it('changes nothing when sharing is not set up', () => {
  expect(headersFor(headers)).toBe(headers);
  expect(headersFor(headers, '', 'key')).toBe(headers);
});

it('lets the page reach the share backend, and nothing else new', () => {
  const text = headersFor(headers, 'https://share.test/');
  expect(rule(text, 'connect-src')).toBe("https://share.test 'self' blob: data:");
  expect(rule(text, 'script-src')).toBe(rule(headers, 'script-src'));
  expect(rule(text, 'frame-src')).toBeUndefined();
});

it('lets Turnstile in only when it is used', () => {
  const text = headersFor(headers, 'https://share.test', 'key');
  expect(rule(text, 'script-src')).toContain('https://challenges.cloudflare.com');
  expect(rule(text, 'frame-src')).toBe('https://challenges.cloudflare.com');
});
