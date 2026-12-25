// Independent pieces of work, done side by side on several processor cores.
// Each piece only depends on what it is given, so the outcome is the same as
// doing them one after the other.

import { improve, judge, settleTogether, type Side, type Verdict, type Worth } from './fit';
import { checkPair, type PairToCheck } from './pairCheck';
import { comparePictures } from './positions';
import type { CutShot, ShotOrder } from './shot';
import { layAll, type Known, type Stray } from './strays';
import type { Motion } from './vec';

/** Sides are given by their number in the list the crew was briefed with. */
export type Piece =
  | { kind: 'improve'; a: number; b: number; start: Motion; rounds: number }
  | { kind: 'judge'; a: number; b: number; motion: Motion }
  | { kind: 'settle'; sides: number[]; start: Motion[]; tries: number; spread: number; worth: Worth }
  | { kind: 'shot'; order: ShotOrder }
  | { kind: 'compare'; pictures: Parameters<typeof comparePictures>[0]; only?: number }
  | { kind: 'check'; pairs: PairToCheck[] }
  | { kind: 'lay'; known: Known; strays: Stray[] };

type Outcome<P extends Piece> = P extends { kind: 'improve' }
  ? { motion: Motion; misfit: number }
  : P extends { kind: 'judge' }
    ? Verdict
    : P extends { kind: 'settle' }
      ? Motion[]
      : P extends { kind: 'compare' }
        ? ReturnType<typeof comparePictures>
        : P extends { kind: 'check' }
          ? ReturnType<typeof checkPair>[]
          : P extends { kind: 'lay' }
            ? ReturnType<typeof layAll>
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
  if (piece.kind === 'compare') return comparePictures(piece.pictures, piece.only);
  if (piece.kind === 'check') return piece.pairs.map(checkPair);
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
