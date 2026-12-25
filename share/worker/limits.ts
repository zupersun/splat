// How much may be shared. Cloudflare's free plan allows 1 GB, and 1,000 writes and
// 1,000 lists a day. Past those it answers with an error and never with a bill, so
// these limits are there to stop earlier, with a clear message, and so that one
// person cannot use up what is there for all.
//
// The numbers come from one list of everything stored, not from counters: KV cannot
// add to a number safely, and a list also notices what has expired. A list can be a
// minute behind, so uploads within the same minute may go over a limit by a few.

import { LIFETIME } from './ids.ts';
import type { Listed } from './objects.ts';

/** Mobile carriers put many people behind one address. */
export const PER_ADDRESS = 20;
/** Of all people together. With a week's life this also keeps the list within one page. */
export const PER_DAY = 100;
/** Of the 1,000,000,000 there are. */
export const MOST_STORED = 900_000_000;

const DAY = 24 * 60 * 60 * 1000;

export type Limit = 'yours' | 'today' | 'full';

/** Cloudflare starts its own days at midnight in UTC too. */
export const dayOf = (time: number) => Math.floor(time / DAY);

export function limitReached(stored: Listed[], who: string, size: number, now: number): Limit | null {
  const alive = stored.filter(({ made }) => now - made < LIFETIME);
  const today = alive.filter(({ made }) => dayOf(made) === dayOf(now));
  if (today.filter((one) => one.who === who).length >= PER_ADDRESS) return 'yours';
  if (today.length >= PER_DAY) return 'today';
  return alive.reduce((sum, one) => sum + one.size, size) > MOST_STORED ? 'full' : null;
}

/**
 * A code for an address, to count by. It needs the Worker's secret to make and changes
 * every day, so it does not tell who shared something or that two days had the same person.
 */
export async function codeFor(address: string, secret: string, now: number): Promise<string> {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const code = await crypto.subtle.sign('HMAC', key, bytes(`${dayOf(now)} ${network(address)}`));
  return Array.from(new Uint8Array(code, 0, 6), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** One home or phone has billions of IPv6 addresses, which share their first half. */
export function network(address: string): string {
  if (!address.includes(':')) return address;
  const [front, back] = address.split('::');
  const parts = front ? front.split(':') : [];
  if (back !== undefined) {
    const after = back ? back.split(':').length : 0;
    while (parts.length + after < 8) parts.push('0');
  }
  return parts.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}

/**
 * Remembers in this copy of the Worker who has reached a limit today, so that trying
 * on does not use up the day's lists. Nothing of it is stored.
 */
export class Refused {
  private day = 0;
  private readonly people = new Set<string>();
  private everyone = false;

  add(limit: Limit, who: string, now: number): void {
    this.begin(now);
    if (limit === 'yours') this.people.add(who);
    if (limit === 'today') this.everyone = true;
  }

  check(who: string, now: number): Limit | null {
    this.begin(now);
    if (this.people.has(who)) return 'yours';
    return this.everyone ? 'today' : null;
  }

  private begin(now: number): void {
    if (dayOf(now) === this.day) return;
    this.day = dayOf(now);
    this.people.clear();
    this.everyone = false;
  }
}
