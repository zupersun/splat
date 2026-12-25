// Uploads a finished object and remembers its link, with the secret that deletes it.
// Both stay in this browser only.

import { phoneLog } from '../phoneLog';

/** Where the share backend lives (share/README.md). Without it there are no links. */
export const SHARE_ADDRESS: string = (import.meta.env.VITE_SHARE_URL ?? '').replace(/\/+$/, '');

export interface Link {
  id: string;
  url: string;
  secret: string;
  /** When it expires, in milliseconds. */
  until: number;
}

export type Trouble = 'tooLarge' | 'yours' | 'today' | 'full' | 'busy' | 'offline' | 'unreachable' | 'notAnObject' | 'notAPerson' | 'failed';

export class ShareProblem extends Error {
  readonly trouble: Trouble;

  constructor(trouble: Trouble) {
    super(trouble);
    this.trouble = trouble;
  }
}

const FULL = 'Shared objects are deleted after a week, which makes room again.';
export const TROUBLE_TEXT: Record<Trouble, string> = {
  tooLarge: 'This object is too large to share as a link. You can save the 3D file and send that.',
  yours: 'You have shared as much as one connection can in a day. Try again tomorrow, or save the 3D file and send that.',
  today: 'Today’s limit for all links together is reached. Try again tomorrow, or save the 3D file and send that.',
  full: `There is no room for more links right now. ${FULL} Until then you can save the 3D file and send that.`,
  busy: 'Links cannot be made right now. Try again in a few minutes, or tomorrow if today’s limit is reached. You can still save the 3D file.',
  offline: 'The upload did not get through. Check your connection, then try again.',
  unreachable: 'The place that keeps links did not answer. Check your connection, then try again. If your connection is fine, try again tomorrow: there is a daily limit. You can still save the 3D file.',
  notAnObject: 'This kind of file cannot be shared as a link.',
  notAPerson: 'The check that you are a person did not work. Try again.',
  failed: 'That did not work. Try again.',
};

const KNOWN: readonly string[] = ['tooLarge', 'yours', 'today', 'full', 'busy', 'notAnObject', 'notAPerson'];
const LARGEST = 8_000_000;
/** A phone that stands still for this long has lost its connection. */
const LONGEST_SILENCE = 30_000;

export interface Upload {
  object: ArrayBuffer;
  poster: Blob;
  /** How much smaller the picture shows it than the viewer, see framing.ts. */
  fit: number;
  /** Where the object is first seen from. */
  start?: ArrayLike<number>;
  /** From Turnstile, when that is set up. */
  token?: string;
  onProgress(fraction: number): void;
  signal: AbortSignal;
}

export async function upload({ object, poster, fit, start, token, onProgress, signal }: Upload): Promise<Link> {
  if (object.byteLength > LARGEST) throw new ShareProblem('tooLarge');
  const key = await keyOf(object);
  // Kept before uploading. If the answer gets lost, the next try gets the same link.
  const secret = remembered(key)?.secret ?? newSecret();
  const view = start && [0, 1, 2].map((i) => start[i].toFixed(3)).join(',');
  const address = `${SHARE_ADDRESS}/api/objects?poster=${poster.size}&fit=${fit}${view ? `&view=${view}` : ''}`;
  remember(key, { secret });
  const link = { ...(await post(address, new Blob([poster, object]), secret, token, onProgress, signal)), secret };
  remember(key, link);
  return link;
}

/** The link that this object already has, if it is still there. */
export async function linkOf(object: ArrayBuffer): Promise<Link | null> {
  const key = await keyOf(object);
  const link = remembered(key);
  if (!isWhole(link)) return null;
  if (link.until < Date.now()) return forgetKey(key);
  try {
    const response = await fetch(`${SHARE_ADDRESS}/api/objects/${link.id}`);
    const { state } = (await response.json()) as { state?: string };
    if (state === 'deleted' || state === 'expired' || state === 'unknown') return forgetKey(key);
  } catch {
    // Without an answer the link is more likely to be there than not.
  }
  return link;
}

/** Deletes the shared object. The one on this phone stays. */
export async function unshare(object: ArrayBuffer, { id, secret }: Link): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${SHARE_ADDRESS}/api/objects/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${secret}` } });
  } catch {
    throw new ShareProblem('offline');
  }
  // Gone already is as good as deleted.
  if (!response.ok && response.status !== 404) throw new ShareProblem('busy');
  forgetKey(await keyOf(object));
}

/** The old way of sending, because the new one does not tell how far it is. */
function post(address: string, body: Blob, secret: string, token: string | undefined, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<Omit<Link, 'secret'>> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    let silence: ReturnType<typeof setTimeout>;
    const listen = () => {
      clearTimeout(silence);
      silence = setTimeout(() => request.abort(), LONGEST_SILENCE);
    };
    const end = (trouble: Trouble) => reject(signal.aborted ? signal.reason : new ShareProblem(trouble));
    request.upload.onprogress = ({ loaded, total }) => {
      listen();
      onProgress(total ? loaded / total : 0);
    };
    request.onload = () => {
      const answer = request.response as { id?: string; url?: string; until?: number; problem?: string } | null;
      if (request.status === 200 && answer?.id && answer.url && answer.until) return resolve({ id: answer.id, url: answer.url, until: answer.until });
      phoneLog('sharing failed:', request.status, answer?.problem ?? '');
      const problem = answer?.problem ?? '';
      end(KNOWN.includes(problem) ? (problem as Trouble) : request.status >= 500 || request.status === 429 ? 'busy' : 'failed');
    };
    // The browser does not say whether it was the connection or Cloudflare's own page for a used-up day.
    request.onerror = () => end(navigator.onLine ? 'unreachable' : 'offline');
    request.onabort = () => end('offline');
    request.onloadend = () => clearTimeout(silence);
    signal.addEventListener('abort', () => request.abort(), { once: true });
    request.open('POST', address);
    request.responseType = 'json';
    request.setRequestHeader('Authorization', `Bearer ${secret}`);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    if (token) request.setRequestHeader('X-Turnstile', token);
    listen();
    request.send(body);
  });
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const newSecret = () => hex(crypto.getRandomValues(new Uint8Array(16)));

/** The same object has the same link, also after the page was closed. */
const keyOf = async (object: ArrayBuffer) => `shared-${hex(new Uint8Array(await crypto.subtle.digest('SHA-256', object), 0, 16))}`;

const isWhole = (link: Partial<Link> | null): link is Link => typeof link?.id === 'string' && typeof link.url === 'string' && typeof link.secret === 'string' && typeof link.until === 'number';

function remembered(key: string): Partial<Link> | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function remember(key: string, link: Partial<Link>): void {
  try {
    forgetExpired();
    localStorage.setItem(key, JSON.stringify(link));
  } catch {
    // The link still works. It cannot be deleted later, only expire.
  }
}

function forgetKey(key: string): null {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing was kept, then.
  }
  return null;
}

function forgetExpired(): void {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('shared-') && (remembered(key)?.until ?? Infinity) < Date.now()) forgetKey(key);
  }
}
