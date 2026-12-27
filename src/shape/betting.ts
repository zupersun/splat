// Goes on with the next step while something is still being looked for that is
// rarely found. When it is found after all, the step is done again with it.

/**
 * `make` is called with what was found. It gives up, with null, once `isWanted` says no.
 * So the outcome is the same as waiting first, and mostly there sooner. `found` may
 * come before everything was looked at, and says that something will be there.
 */
export async function betOnNone<X, T>(looking: X[] | Promise<X[]>, make: (found: X[], isWanted: () => boolean) => Promise<T | null>, found?: Promise<unknown>): Promise<{ extra: X[]; made: T }> {
  let lost = false;
  const looked = Promise.resolve(looking).then((extra) => {
    lost = extra.length > 0;
    return extra;
  });
  void found?.then(() => { lost = true; });
  looked.catch(() => { lost = true; }); // Heard of below.
  const early = await make([], () => !lost);
  const extra = await looked;
  const made = extra.length || early === null ? await make(extra, () => true) : early;
  return { extra, made: made! };
}
