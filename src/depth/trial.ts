// Guessing the depths with a model is a trial, and off unless the address says ?depth=1. It takes up to 142 MB beside the
// camera and the outline model. Of the two scans on an iPhone that were filmed with it, the phone killed the page in one,
// and in none of the six without it. The published site has nothing of it: a link could switch it on for others.

import { phoneLog } from '../phoneLog';
import { GuessAhead } from './guessAhead';

export const asksForDepth = (address: string): boolean => new URLSearchParams(address).get('depth') === '1';

export const guessesDepth = import.meta.env.MODE !== 'production' && asksForDepth(globalThis.location?.search ?? '');

export const startGuessing = (): GuessAhead | undefined => (guessesDepth ? new GuessAhead(phoneLog) : undefined);
