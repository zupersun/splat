// Features on the object that look alike, between any two pictures of a scan.

import { lookAlikes, sameTint, type LookAlike, type ObjectFeatures } from './features';
import { matchAll as matchOnChip } from './match';

/** A match must look this much more alike than the next best one, both ways. */
const RATIO = 0.87;

export type Matches = (i: number, j: number) => LookAlike[];

/** Compares all pictures on the graphics chip, in a fraction of a second. Where that fails, each two when they are asked for, which takes longer. */
export async function matchAll(objects: ObjectFeatures[], log: (line: string) => void): Promise<Matches> {
  const known = new Map<number, LookAlike[]>();
  const keyOf = (i: number, j: number) => i * objects.length + j;
  try {
    const pairs = objects.flatMap((a, i) => objects.flatMap((b, j) => (i < j && a.n && b.n ? [[i, j] as [number, number]] : [])));
    const found = pairs.length ? await matchOnChip(objects.map(({ n, look }) => ({ n, desc: look })), pairs, RATIO, log) : [];
    pairs.forEach(([i, j], k) => {
      const list: LookAlike[] = [];
      for (let m = 0; m < found[k].length; m += 2) if (sameTint(objects[i], found[k][m], objects[j], found[k][m + 1])) list.push({ a: found[k][m], b: found[k][m + 1] });
      known.set(keyOf(i, j), list);
    });
  } catch (error) {
    log(`features of the object are compared without the graphics chip: ${error}`);
  }
  return (i, j) => {
    let list = known.get(keyOf(i, j));
    if (!list) {
      const [low, high] = i < j ? [i, j] : [j, i];
      const one = known.get(keyOf(low, high)) ?? lookAlikes(objects[low], objects[high]);
      known.set(keyOf(low, high), one);
      known.set(keyOf(high, low), one.map(({ a, b }) => ({ a: b, b: a })));
      list = known.get(keyOf(i, j))!;
    }
    return list;
  };
}
