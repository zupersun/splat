/** Repeatable random numbers from a name, so every run makes the same scan. */
export function randomFrom(name) {
  let h = 1779033703;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), (h = (h << 13) | (h >>> 19));
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Evenly spread numbers in 0..1. Different bases do not line up with each other. */
export function halton(index, base) {
  let f = 1, r = 0;
  for (let i = index + 1; i > 0; i = Math.floor(i / base)) (f /= base), (r += f * (i % base));
  return r;
}
