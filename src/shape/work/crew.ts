// Independent pieces of work, done side by side on several processor cores.
// Each piece only depends on what it is given, so the outcome is the same as
// doing them one after the other.

import { turnedByHand, type ByHand } from '../joining/byHand';
import { evenFacings } from '../paint/facings';
import { improve, judge, misfitOf, settleTogether, type Side, type Verdict, type Worth } from '../joining/fit';
import { skinIn, type Seen } from '../joining/inTurn';
import { checkPair, type PairToCheck } from '../cameras/pairCheck';
import { comparePictures } from '../positions/positions';
import type { CutShot, ShotOrder } from '../shot';
import { layAll, type Known, type Stray } from '../joining/strays';
import type { Points } from '../surface/surface';
import type { Motion } from '../vec';

/** Sides are given by their number in the list the crew was briefed with. */
export type Piece =
  | { kind: 'improve'; a: number; b: number; start: Motion; rounds: number }
  | { kind: 'judge'; a: number; b: number; motion: Motion }
  | { kind: 'settle'; sides: number[]; start: Motion[]; tries: number; spread: number; worth: Worth }
  | { kind: 'misfit'; sides: number[]; motions: Motion[]; worth: Worth }
  | { kind: 'shot'; order: ShotOrder }
  | { kind: 'compare'; pictures: Parameters<typeof comparePictures>[0]; only?: number }
  | { kind: 'check'; pairs: PairToCheck[] }
  | { kind: 'lay'; known: Known; strays: Stray[] }
  | { kind: 'byHand'; positions: ByHand }
  | ({ kind: 'skin' } & Seen)
  | { kind: 'facings'; grid: Parameters<typeof evenFacings>[0]; points: Points };

type Outcome<P extends Piece> = P extends { kind: 'improve' }
  ? { motion: Motion; misfit: number }
  : P extends { kind: 'judge' }
    ? Verdict
    : P extends { kind: 'settle' }
      ? Motion[]
      : P extends { kind: 'misfit' }
        ? number
        : P extends { kind: 'compare' }
          ? ReturnType<typeof comparePictures>
          : P extends { kind: 'check' }
            ? ReturnType<typeof checkPair>[]
            : P extends { kind: 'lay' }
              ? ReturnType<typeof layAll>
              : P extends { kind: 'byHand' }
                ? ReturnType<typeof turnedByHand>
                : P extends { kind: 'skin' }
                  ? ReturnType<typeof skinIn>
                  : P extends { kind: 'facings' }
                    ? Float32Array
                    : CutShot | null;

export interface Crew {
  /** What the next pieces are about. Forgets the sides before. */
  brief(sides: Side[]): void;
  /** The outcomes, in the order of the pieces. */
  all<P extends Piece>(pieces: P[]): Promise<Outcome<P>[]>;
}

/** Those that need nothing a browser has and tests do not. */
export type PlainPiece = Exclude<Piece, { kind: 'shot' }>;

export function doPiece(sides: Side[], piece: PlainPiece): Outcome<PlainPiece> {
  if (piece.kind === 'improve') return improve(sides[piece.a], sides[piece.b], piece.start, piece.rounds);
  if (piece.kind === 'judge') return judge(sides[piece.a], sides[piece.b], piece.motion);
  if (piece.kind === 'misfit') return misfitOf(piece.sides.map((i) => sides[i]), piece.motions, piece.worth);
  if (piece.kind === 'compare') return comparePictures(piece.pictures, piece.only);
  if (piece.kind === 'check') return piece.pairs.map(checkPair);
  if (piece.kind === 'byHand') return turnedByHand(piece.positions);
  if (piece.kind === 'skin') return skinIn(piece);
  if (piece.kind === 'facings') return evenFacings(piece.grid, piece.points);
  if (piece.kind === 'lay') return layAll(piece.known, piece.strays);
  return settleTogether(piece.sides.map((i) => sides[i]), piece.start, piece.tries, piece.spread, piece.worth);
}

/** Does everything itself, one after the other. For tests. */
export function alone(): Crew {
  let sides: Side[] = [];
  return {
    brief: (next) => { sides = next; },
    all: async <P extends Piece>(pieces: P[]) => pieces.map((piece) => {
      if (piece.kind === 'shot') throw new Error('Pictures need a worker');
      return doPiece(sides, piece) as Outcome<P>;
    }),
  };
}
