import { describe, expect, it } from 'vitest';
import { inChrome, obstacleOf } from './obstacle';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Android 16; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const of = (userAgent: string, hasGraphics: boolean, isTouched = true) => obstacleOf({ userAgent, hasGraphics, isTouched });

describe('obstacleOf', () => {
  it('has none on a phone that reaches its graphics chip', () => {
    for (const phone of [IPHONE, MAC, CHROME, FIREFOX]) expect(of(phone, true), phone).toBeUndefined();
  });
  it('knows an old iPhone, in any browser, and an old iPad, which says that it is a Mac', () => {
    expect(of(IPHONE, false)).toBe('iphone');
    expect(of(MAC, false)).toBe('ipad');
  });
  it('sends people on Android to Chrome, unless they are there', () => {
    expect(of(FIREFOX, false)).toBe('browser');
    expect(of(CHROME.replace('Mobile', 'SamsungBrowser/29.0 Mobile'), false)).toBe('browser');
    expect(of(CHROME.replace('; K)', '; K; wv)'), false)).toBe('browser');
    expect(of(CHROME, false)).toBe('phone');
  });
  it('takes a computer for one, whatever it could do, but not a phone that asks for the computer page', () => {
    for (const computer of [MAC, LINUX]) for (const hasGraphics of [true, false]) expect(of(computer, hasGraphics, false)).toBe('computer');
    expect(of(LINUX, true)).toBeUndefined();
    expect(of(LINUX, false)).toBe('phone');
  });
});

it('opens a page in Chrome', () => {
  expect(inChrome('https://example.com/scan')).toBe('intent://example.com/scan#Intent;scheme=https;package=com.android.chrome;end');
  expect(inChrome('http://127.0.0.1/scan')).toBeUndefined();
});
