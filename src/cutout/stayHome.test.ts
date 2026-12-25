import { expect, it, vi } from 'vitest';
import { stayHome } from './stayHome';

function scope() {
  const sent: string[] = [];
  class Request { open(_method: string, url: string) { sent.push(url); } }
  class Socket { constructor(url: string) { sent.push(url); } }
  const fake = {
    location: { href: 'https://example.com/assets/cutout.js', origin: 'https://example.com' },
    fetch: vi.fn(async (url: unknown) => { sent.push(String((url as { url?: string }).url ?? url)); return 'answer'; }),
    XMLHttpRequest: Request,
    WebSocket: Socket,
    EventSource: Socket,
    navigator: { sendBeacon: (url: string) => { sent.push(url); return true; } },
  };
  return { fake, sent, blocked: stayHome(fake as never) };
}

it('lets files from our own site through', async () => {
  const { fake, sent, blocked } = scope();
  expect(await fake.fetch('/cutout-files/model.task')).toBe('answer');
  await fake.fetch(new URL('https://example.com/a.wasm'));
  await fake.fetch({ url: 'blob:https://example.com/1-2-3' });
  new fake.XMLHttpRequest().open('GET', '/a.js');
  expect(sent).toHaveLength(4);
  expect(blocked).toEqual([]);
});

it('stops everything that would leave it', async () => {
  const { fake, sent, blocked } = scope();
  const away = 'https://odml.pa.googleapis.com/v1/log';
  await expect(fake.fetch(away)).rejects.toThrow('blocked');
  await expect(fake.fetch({ url: away })).rejects.toThrow('blocked');
  await expect(fake.fetch('//odml.pa.googleapis.com/v1/log')).rejects.toThrow('blocked');
  expect(() => new fake.XMLHttpRequest().open('POST', away)).toThrow('blocked');
  expect(() => new fake.WebSocket('wss://example.com.evil.org')).toThrow('blocked');
  expect(() => new fake.EventSource(away)).toThrow('blocked');
  expect(fake.navigator.sendBeacon(away)).toBe(false);
  expect(sent).toEqual([]);
  expect(blocked).toHaveLength(7);
});
