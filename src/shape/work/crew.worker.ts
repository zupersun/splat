import { doPiece, type Piece } from './crew';
import type { Side } from '../joining/fit';
import { cutShot } from '../shot';

export type Order = Piece | { kind: 'sides'; sides: Side[] };
export type Answer = { outcome: unknown } | { problem: string };

let sides: Side[] = [];

self.onmessage = async ({ data: order }: MessageEvent<Order>) => {
  if (order.kind === 'sides') {
    sides = order.sides;
    return;
  }
  try {
    if (order.kind === 'shot') {
      const shot = await cutShot(order.order);
      self.postMessage({ outcome: shot } satisfies Answer, { transfer: shot ? [shot.rgba.buffer as ArrayBuffer] : [] });
    } else self.postMessage({ outcome: doPiece(sides, order) } satisfies Answer);
  } catch (error) {
    self.postMessage({ problem: String(error) } satisfies Answer);
  }
};
