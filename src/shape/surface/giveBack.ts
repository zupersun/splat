// Guessed depths sometimes cut away a corner that the outlines prove to be there. Filling such a bite up from the outlines
// alone left a torn patch. The shape from before the guesses is whole there, so around the bite it counts again.

interface Votes {
  voted: Float32Array;
  held: Float32Array;
}

/** So many cubes around a lost place get something back, and up to half as far they get all of it. */
const AROUND = 5;

/** Goes back from `now` to `before` around the cubes in `lost`, where that adds to the object. Changes `now`. */
export function giveBack(now: Votes, before: Votes, lost: Iterable<number>, side: number): void {
  const share = new Float32Array(now.voted.length);
  for (const j of lost) {
    const x = j % side;
    const y = Math.floor(j / side) % side;
    const z = Math.floor(j / (side * side));
    for (let c = Math.max(0, z - AROUND); c <= Math.min(side - 1, z + AROUND); c++) {
      for (let b = Math.max(0, y - AROUND); b <= Math.min(side - 1, y + AROUND); b++) {
        for (let a = Math.max(0, x - AROUND); a <= Math.min(side - 1, x + AROUND); a++) {
          const i = (c * side + b) * side + a;
          const far = Math.sqrt((a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2);
          share[i] = Math.max(share[i], Math.min(1, 2 * (1 - far / (AROUND + 1))));
        }
      }
    }
  }
  for (let i = 0; i < share.length; i++) {
    if (!share[i] || before.voted[i] >= now.voted[i]) continue;
    now.voted[i] += share[i] * (before.voted[i] - now.voted[i]);
    now.held[i] += share[i] * (before.held[i] - now.held[i]);
  }
}
