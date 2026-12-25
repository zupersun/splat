import { describe, expect, it } from 'vitest';
import { Mailbox } from './phoneLog';

describe('Mailbox', () => {
  it('keeps lines that could not be delivered, and sends them with the next', async () => {
    const got: string[] = [];
    let connected = false;
    const box = new Mailbox(async (body) => {
      if (!connected) throw new Error('no connection');
      got.push(body);
    });
    box.add('one');
    await box.send();
    connected = true;
    box.add('two');
    await box.send();
    expect(got).toEqual(['one\ntwo']);
    await box.send();
    expect(got).toHaveLength(1);
  });

  it('does not send a line twice while it is on its way', async () => {
    const got: string[] = [];
    const box = new Mailbox(async (body) => { got.push(body); });
    box.add('one');
    const first = box.send();
    box.add('two');
    await Promise.all([first, box.send()]);
    await box.send();
    expect(got.join('\n').split('\n')).toEqual(['one', 'two']);
  });

  it('gives up the oldest when there are too many', async () => {
    const got: string[] = [];
    const box = new Mailbox(async (body) => { got.push(body); }, 3);
    for (const line of ['1', '2', '3', '4']) box.add(line);
    await box.send();
    expect(got).toEqual(['2\n3\n4']);
  });
});
