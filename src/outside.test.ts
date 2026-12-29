import { expect, it } from 'vitest';
import { isInApp, wayOut } from './outside';

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${PHONE} Version/26.1 Mobile/15E148 Safari/604.1`;
const CHROME = `${PHONE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`;
const INSTAGRAM = `${PHONE} Mobile/15E148 Instagram 441.0.0.0 (iPhone17,1; iOS 26_1)`;
const THREADS = `${PHONE} Mobile/15E148 Barcelona 400.0.0.0 (iPhone17,1; iOS 26_1)`;
const UNKNOWN_APP = `${PHONE} Mobile/15E148`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 10; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 441.0.0.0 Android';

it('tells an app that shows the page from a real browser', () => {
  for (const userAgent of [INSTAGRAM, THREADS, UNKNOWN_APP, ANDROID]) expect(isInApp(userAgent), userAgent).toBe(true);
  for (const userAgent of [SAFARI, CHROME]) expect(isInApp(userAgent), userAgent).toBe(false);
});

it('asks an app of Meta by its own address, which opens the default browser', () => {
  expect(wayOut('https://example.com/scan?a=1&b=2', INSTAGRAM)).toBe('instagram://extbrowser/?url=https%3A%2F%2Fexample.com%2Fscan%3Fa%3D1%26b%3D2');
  expect(wayOut('https://example.com/scan', THREADS)).toBe('barcelona://extbrowser/?url=https%3A%2F%2Fexample.com%2Fscan');
});

it('opens Safari from any other app on an iPhone', () => {
  expect(wayOut('https://example.com/scan', UNKNOWN_APP)).toBe('x-safari-https://example.com/scan');
});

it('knows no way yet where that would not work', () => {
  expect(wayOut('https://example.com/scan', ANDROID)).toBeUndefined();
  expect(wayOut('http://localhost:5173/scan', UNKNOWN_APP)).toBeUndefined();
});
