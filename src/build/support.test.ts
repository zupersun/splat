import { describe, expect, it, vi } from 'vitest';
import { checkSupport, unsupportedMessage } from './support';

describe('unsupportedMessage', () => {
  it('tells iPhones to update, whatever the browser, since they all share one engine', () => {
    const chromeOnIphone =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1';
    expect(unsupportedMessage(chromeOnIphone)).toMatch(/iOS 26/);
  });
  it('sends Firefox on Android to Chrome', () => {
    expect(unsupportedMessage('Mozilla/5.0 (Android 16; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0')).toMatch(/Chrome/);
  });
  it('tells other Android phones to update their browser', () => {
    const old = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Mobile Safari/537.36';
    expect(unsupportedMessage(old)).toMatch(/update/i);
  });
  it('sends computers to a phone', () => {
    expect(unsupportedMessage('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0')).toMatch(/phone/);
  });
});

it('does not take a new iPhone for an old one when the address is not secure', async () => {
  vi.stubGlobal('isSecureContext', false);
  expect(await checkSupport()).toContain('https');
  vi.unstubAllGlobals();
});
