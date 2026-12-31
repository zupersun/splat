import { expect, it } from 'vitest';
import { smallShot, turnedByHand } from './byHand';
import { placeOf } from '../place';
import { viewOf } from '../shot';
import { lookAt, shoot, trueDepths } from '../testBox';
import { chain, degreesApart, turnAround, type Motion, type Vec3 } from '../vec';

const spun = (degrees: number): Motion => ({ R: turnAround([0, 1, 0], (degrees * Math.PI) / 180), t: [0, 0, 0] });
/** The phone hardly moves, and a hand turns a box between the pictures. */
const eyes = [-6, 0, 6].map((a) => lookAt([3 * Math.sin((a * Math.PI) / 180), 1.6, 3 * Math.cos((a * Math.PI) / 180)]));
const BOX: Vec3 = [0.5, 0.4, 0.3];

function filmed(turns: number[], half = BOX) {
  const positions = turns.map((by, k) => eyes.map((eye, i) => smallShot(shoot(half, chain(eye, spun(by)), eye, k * 10 + i), 160)));
  const [known, ...others] = positions;
  const middle = { ...placeOf(known, []), up: [0, 1, 0] as Vec3, floor: -half[1] };
  return { known, maps: trueDepths(half, known.map((shot) => viewOf(shot, 160))), middle, others };
}

it('finds how a box was turned by hand in front of a phone that stayed in one spot', () => {
  const turns = [0, 70, 135, 230, 300];
  const { ways } = turnedByHand(filmed(turns));
  expect(ways).not.toBeNull();
  ways!.forEach((way, i) => expect(degreesApart(way!.R, spun(turns[i + 1]).R)).toBeLessThan(3));
}, 120_000);

it('believes nothing when one of the positions shows something else', () => {
  const box = filmed([0, 70, 135, 230]);
  const other = filmed([0, 70, 135, 230], [0.5, 0.15, 0.5]);
  expect(turnedByHand({ ...box, others: [box.others[0], other.others[1], box.others[2]] }).ways).toBeNull();
}, 120_000);

it('lays nothing again where hardly any of what it shows was filmed, as anything fits there', () => {
  const turns = [0, 41, 96, 141, 181];
  const { ways } = turnedByHand(filmed(turns, [0.5656, 0.4816, 0.5283]));
  ways?.forEach((way, i) => { if (way) expect(degreesApart(way.R, spun(turns[i + 1]).R)).toBeLessThan(10); });
}, 120_000);
