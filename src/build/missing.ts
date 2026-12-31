// What to tell the person about sides that the finished object lacks.

/** So many pictures of something flat may be too blurred to use. More, and they probably show its back. */
const A_FEW = 8;
/** With so many unused pictures, the open side was probably filmed. */
const UNUSED = 5;

/**
 * An area this large that no picture shows is a side, if only the one the object
 * stood on. In 43 builds of solid things the largest such area was at most 0.037 of the surface when
 * all sides were filmed and used, and at least 0.060 without one.
 */
const A_SIDE = 0.05;

/** `side`: filmed, but it could not be used. `unfilmed`: no picture shows it. `back`: of something flat. */
export type Missing = 'side' | 'unfilmed' | 'back' | null;

export interface Outcome {
  flat: boolean;
  /** Ways the object lay in the pictures that were used. */
  positions: number;
  /** Pictures of positions that did not fit onto the others. Single ones from in between are not counted. They are mostly of a hand that turns the object, so a side that was only shown for a moment goes missing without a word. */
  leftOut: number;
  /** No picture that was used shows a large part of the surface, which was closed with a plain colour. */
  open: boolean;
  /** The largest area that no picture shows, as a share of the surface. */
  unseen: number;
  /** Thin parts are missing, so there is no telling what else is. */
  thin: boolean;
  /** Pictures that were not used, for whatever reason. */
  unused: number;
}

export function whatIsMissing({ flat, positions, leftOut, open, unseen, thin, unused }: Outcome): Missing {
  if (flat) return leftOut < A_FEW ? null : 'back';
  // Pictures that were left out may show nothing but what others show as well.
  if (leftOut && (open || thin || unseen > A_SIDE)) return 'side';
  // Whoever turns an object over wants to see the side it stood on. Without that, it is left plain and nobody asks for it.
  if (!open && (positions < 2 || unseen <= A_SIDE)) return null;
  return unused < UNUSED ? 'unfilmed' : 'side';
}
