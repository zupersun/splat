import { describe, expect, it, vi } from 'vitest';
import { Tools } from './tools';

const later = () => {
  let resolve = () => {};
  let reject = (_: Error) => {};
  const promise = new Promise<void>((yes, no) => { [resolve, reject] = [yes, no]; });
  return { promise, resolve, reject };
};
const soon = () => new Promise((resolve) => setTimeout(resolve));

function set() {
  const [parts, model] = [later(), later()];
  let arriving = (_: number) => {};
  const seen: string[] = [];
  const tools = new Tools({ parts: () => parts.promise, model: (onArriving) => { arriving = onArriving; return model.promise; } });
  tools.watch((state) => seen.push(state));
  return { parts, model, tools, seen, arrive: (share: number) => arriving(share) };
}

describe('Tools', () => {
  it('lets nobody start before the parts of the page are here', async () => {
    const { parts, seen, tools, arrive } = set();
    tools.fetch();
    await soon();
    expect(seen).toEqual(['arriving']);
    parts.resolve();
    await soon();
    arrive(0.1);
    await soon();
    expect(seen).toEqual(['arriving', 'here']);
  });

  it('fetches the outline model only after the parts, so that both do not share a weak signal', async () => {
    let asked = false;
    let done = () => {};
    const tools = new Tools({ parts: () => new Promise<void>((resolve) => (done = resolve)), model: async () => void (asked = true) });
    tools.fetch();
    await soon();
    expect(asked).toBe(false);
    done();
    await soon();
    expect(asked).toBe(true);
  });

  it('does not wait for the whole outline model, only until it is on its way', async () => {
    const { parts, seen, tools, arrive } = set();
    tools.fetch();
    parts.resolve();
    await soon();
    expect(seen).toEqual(['arriving']);
    arrive(0.01);
    await soon();
    expect(seen).toEqual(['arriving', 'here']);
  });

  it.each(['parts', 'model'] as const)('says so when the %s did not arrive', async (which) => {
    const all = set();
    all.tools.fetch();
    if (which === 'model') all.parts.resolve();
    all[which].reject(new Error('no connection'));
    await soon();
    expect(all.seen.at(-1)).toBe('missing');
  });

  it('says so when the model stops arriving halfway', async () => {
    const { parts, model, seen, tools, arrive } = set();
    tools.fetch();
    parts.resolve();
    await soon();
    arrive(0.5);
    await soon();
    model.reject(new Error('it stopped arriving'));
    await soon();
    expect(seen).toEqual(['arriving', 'here', 'missing']);
  });

  it('tells how much of the parts has arrived', () => {
    const shares: number[] = [];
    const tools = new Tools({ parts: async (onArriving) => onArriving(0.5), model: async () => {} });
    tools.watch((_, share) => shares.push(share));
    tools.fetch();
    expect(shares).toEqual([0, 0.5]);
  });

  it('tells whoever waits when everything is here, or will not come', async () => {
    const [good, bad] = [set(), set()];
    const waiting = Promise.all([good.tools.settled(), bad.tools.settled()]);
    for (const { tools } of [good, bad]) tools.fetch();
    good.parts.resolve();
    bad.parts.reject(new Error('no connection'));
    await soon();
    good.arrive(0.01);
    expect(await waiting).toEqual(['here', 'missing']);
    expect(await good.tools.settled()).toBe('here');
  });

  it('fetches once, however often it is asked', () => {
    const parts = vi.fn(async () => {});
    const tools = new Tools({ parts, model: async () => {} });
    tools.fetch();
    tools.fetch();
    expect(parts).toHaveBeenCalledTimes(1);
  });
});
