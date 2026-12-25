// The id in a link is when it was made, in minutes, and the hash of a secret that
// only the sharer's device keeps. Nobody can guess a link or write over someone
// else's, the secret alone proves who may delete it, and a link that is gone still
// says whether its time was up.

const MINUTE = 60_000;
const TIME_LENGTH = 5;
const HASH_LENGTH = 32;

export const LIFETIME = 7 * 24 * 60 * MINUTE;
/** Other places in the world may take a minute or more to see a new object. */
const ARRIVING = 5 * MINUTE;

export const isId = (text: string) => /^[0-9a-z]{5}[0-9a-f]{32}$/.test(text);
export const isSecret = (text: string) => /^[0-9a-f]{32}$/.test(text);

export async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function idFor(secret: string, now: number): Promise<string> {
  const time = Math.floor(now / MINUTE).toString(36).padStart(TIME_LENGTH, '0');
  return time + (await sha256(secret)).slice(0, HASH_LENGTH);
}

export async function belongsTo(id: string, secret: string): Promise<boolean> {
  return isSecret(secret) && id.slice(TIME_LENGTH) === (await sha256(secret)).slice(0, HASH_LENGTH);
}

export const sameSecret = (id: string, other: string) => id.slice(TIME_LENGTH) === other.slice(TIME_LENGTH);
export const madeAt = (id: string) => parseInt(id.slice(0, TIME_LENGTH), 36) * MINUTE;
export const goneAt = (id: string) => madeAt(id) + LIFETIME;

export type Missing = 'expired' | 'arriving' | 'unknown';

/** Why there is nothing under an id, as far as the id itself tells. */
export function whyMissing(id: string, now: number): Missing {
  const age = now - madeAt(id);
  if (age >= LIFETIME) return 'expired';
  return age > -MINUTE && age < ARRIVING ? 'arriving' : 'unknown';
}
