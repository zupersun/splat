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
    arrive(0.1);
    await soon();
    expect(seen).toEqual(['arriving']);
    parts.resolve();
    await soon();
    expect(seen).toEqual(['arriving', 'here']);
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
    arrive(0.5);
    await soon();
    model.reject(new Error('it stopped arriving'));
    await soon();
    expect(seen).toEqual(['arriving', 'here', 'missing']);
  });

  it('fetches once, however often it is asked', () => {
    const parts = vi.fn(async () => {});
    const tools = new Tools({ parts, model: async () => {} });
    tools.fetch();
    tools.fetch();
    expect(parts).toHaveBeenCalledTimes(1);
  });
});
