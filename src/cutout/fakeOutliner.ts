import type { Picked } from './engine';
import type { Numbered, Outline, Outliner, Pick } from './outliner';

const object = { picture: 0 } as Picked;

/** Stands in for the outline model in tests. Its outlines say in `confidence` which picture they are of. */
export class FakeOutliner {
  calls: string[] = [];
  /** Numbers of the pictures without the object. */
  hidden: number[] = [];
  /** Throws when a call should fail. */
  check: (call: string) => void = () => {};
  picks: (Pick | null)[] = [];
  onLoading: (share: number) => void = () => {};
  keepOpen = true;

  static outline = (index: number, there = true): Outline => ({ mask: there ? new Uint8Array([255]) : null, width: 1, height: 1, confidence: index, around: null });
  static pick = (index: number): Pick => ({ object: { ...object, picture: index }, outline: FakeOutliner.outline(index) });

  open = async (method = 'tracker') => { this.call(`open ${method}`); return method; };
  pick = async ({ index }: Numbered, _tap?: unknown, _object?: unknown, only = false) => {
    this.call(`${only ? 'correct' : 'pick'} ${index}`);
    return this.picks.length ? this.picks.shift()! : FakeOutliner.pick(index);
  };
  begin = async (_: Picked, { index }: Numbered, after?: { shots: Numbered[]; lost: number }) => {
    this.call(after ? `go on after ${after.shots.at(-1)!.index}, lost ${after.lost}` : `begin ${index}`);
    return after ? null : FakeOutliner.outline(index);
  };
  next = async ({ index }: Numbered) => { this.call(`next ${index}`); return FakeOutliner.outline(index, !this.hidden.includes(index)); };
  close = () => { this.calls.push('close'); };

  private call(name: string): void {
    this.calls.push(name);
    this.check(name);
  }
  get real(): Outliner {
    return this as unknown as Outliner;
  }
}
