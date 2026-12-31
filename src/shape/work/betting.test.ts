import { describe, expect, it } from 'vitest';
import { betOnNone } from './betting';

const soon = <T>(value: T, ms: number) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

/** Works in `steps` of a few milliseconds and stops when it is no longer wanted. Remembers what it was called with, and how far it came. */
function maker(steps: number) {
  const calls: { extra: string[]; done: number }[] = [];
  const make = async (extra: string[], isWanted: () => boolean) => {
    const call = { extra, done: 0 };
    calls.push(call);
    for (; call.done < steps; call.done++) {
      if (!isWanted()) return null;
      await soon(0, 2);
    }
    return `made with ${extra.length}`;
  };
  return { calls, make };
}

describe('betOnNone', () => {
  it('works once when there was never anything to wait for', async () => {
    const { calls, make } = maker(3);
    expect(await betOnNone([], make)).toEqual({ extra: [], made: 'made with 0' });
    expect(calls).toHaveLength(1);
  });

  it('keeps what it made in the meantime when nothing comes', async () => {
    const { calls, make } = maker(3);
    expect(await betOnNone(soon<string[]>([], 30), make)).toEqual({ extra: [], made: 'made with 0' });
    expect(calls).toHaveLength(1);
  });

  it('finishes what it began when nothing comes before that', async () => {
    const { calls, make } = maker(10);
    expect(await betOnNone(soon<string[]>([], 1), make)).toEqual({ extra: [], made: 'made with 0' });
    expect(calls).toEqual([{ extra: [], done: 10 }]);
  });

  it('stops at once and begins anew when something does come', async () => {
    const { calls, make } = maker(50);
    expect(await betOnNone(soon(['one'], 10), make)).toEqual({ extra: ['one'], made: 'made with 1' });
    expect(calls).toHaveLength(2);
    expect(calls[0].done).toBeLessThan(50);
    expect(calls[1]).toEqual({ extra: ['one'], done: 50 });
  });

  it('stops as soon as it is clear that something will come', async () => {
    const { calls, make } = maker(20);
    expect(await betOnNone(soon(['one'], 80), make, soon(0, 6))).toEqual({ extra: ['one'], made: 'made with 1' });
    expect(calls[0].done).toBeLessThan(20);
  });

  it('begins anew when something comes after it was done', async () => {
    const { calls, make } = maker(1);
    expect(await betOnNone(soon(['one'], 30), make)).toEqual({ extra: ['one'], made: 'made with 1' });
    expect(calls).toHaveLength(2);
  });

  it('fails when either side does', async () => {
    const { make } = maker(3);
    await expect(betOnNone(soon(0, 5).then(() => { throw new Error('no answer'); }), make)).rejects.toThrow('no answer');
    await expect(betOnNone(soon<string[]>([], 20), async () => { throw new Error('no chip'); })).rejects.toThrow('no chip');
  });
});
