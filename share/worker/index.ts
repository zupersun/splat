// The share backend: takes an object and its picture, keeps them for a week, and shows
// them at an address that cannot be guessed. It runs as one Cloudflare Worker with
// KV storage, on an address of its own, so the page that uploads can live anywhere.
//
// Nothing is logged, and nothing about a person is stored but a code that lets the
// day's limit work (limits.ts).

import { isObject, isPoster, LARGEST_OBJECT, LARGEST_POSTER } from './checkUpload.ts';
import { belongsTo, goneAt, idFor, isId, isSecret, sameSecret, sha256, whyMissing } from './ids.ts';
import type { KV } from './kv.ts';
import { codeFor, limitReached, Refused } from './limits.ts';
import { Objects } from './objects.ts';
import { Pages, type Assets } from './pages.ts';

export interface Env {
  SPLATS: KV;
  ASSETS: Assets;
  /** Where the page that uploads lives, such as "https://example.com". Several are separated by spaces. */
  PAGES: string;
  /** Lets its holder delete any object. Uploads wait until it is set. */
  ADMIN_SECRET?: string;
  /** Optional: with it, every upload has to come with a Turnstile token. */
  TURNSTILE_SECRET?: string;
}

/** What went wrong with an upload. src/share/problems.ts has the words for it. */
export type UploadProblem = 'notAllowed' | 'broken' | 'tooLarge' | 'notAnObject' | 'notAPerson' | 'yours' | 'today' | 'full' | 'busy' | 'notSetUp';

const STATUS: Record<UploadProblem, number> = { notAllowed: 403, broken: 400, tooLarge: 413, notAnObject: 415, notAPerson: 403, yours: 429, today: 429, full: 507, busy: 503, notSetUp: 503 };

const LONGEST_TOKEN = 2048;
const SHORTEST_ADMIN_SECRET = 20;
const FARTHEST_VIEW = 1000;
const FIT_STEPS = [0, 1, 2, 3];

export function createWorker() {
  const refused = new Refused();
  let pages: Pages | undefined;

  async function answer(request: Request, env: Env, now: number): Promise<Response> {
    const { pathname, origin } = new URL(request.url);
    const objects = new Objects(env.SPLATS);
    pages ??= new Pages(env.ASSETS);

    if (pathname.startsWith('/api/')) {
      const response = await api(request, env, objects, pathname.slice('/api/'.length), origin, now);
      for (const [name, value] of Object.entries(sharedWith(request, env))) response.headers.set(name, value);
      return response;
    }
    const [, id, what] = /^\/s\/([0-9a-z]+)(\.spz|\.jpg|\/report)?$/.exec(pathname) ?? [];
    if (!id || !isId(id)) return pages.missing('unknown');
    if (what === '/report') return report(request, id, objects, pages, now);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    if (what === '.jpg') return file(request, id, await objects.poster(id), 'image/jpeg');
    const found = await objects.open(id);
    if (what === '.spz') {
      const gone = found?.about.gone;
      if (gone) void found.body.cancel();
      return file(request, id, found && !gone ? found.body : null, 'application/octet-stream');
    }
    void found?.body.cancel().catch(() => {});
    if (!found) return pages.missing(whyMissing(id, now));
    return found.about.gone ? pages.missing('deleted') : pages.object(id, found.about, origin);
  }

  async function api(request: Request, env: Env, objects: Objects, path: string, origin: string, now: number): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
    if (path === 'reports' && request.method === 'GET') return (await isAdmin(request, env)) ? json(200, { reported: await objects.reported() }) : json(403, {});
    if (path === 'objects' && request.method === 'POST') {
      const result = await upload(request, env, objects, now);
      if (typeof result === 'string') return json(STATUS[result], { problem: result });
      return json(200, { id: result.id, url: `${origin}/s/${result.id}`, until: goneAt(result.id) });
    }
    const id = path.replace(/^objects\//, '');
    if (!isId(id)) return json(404, {});
    if (request.method === 'GET') {
      const about = await objects.about(id);
      return json(200, { state: about ? (about.gone ? 'deleted' : 'here') : whyMissing(id, now) });
    }
    if (request.method === 'DELETE') return remove(request, env, objects, id, now);
    return json(405, {});
  }

  /** Cheap checks come first, and those that use up something of the day come last. */
  async function upload(request: Request, env: Env, objects: Objects, now: number): Promise<{ id: string } | UploadProblem> {
    if (!pagesOf(env).includes(request.headers.get('Origin') ?? '')) return 'notAllowed';
    if (!canAdmin(env)) return 'notSetUp';
    const secret = bearer(request);
    const { searchParams } = new URL(request.url);
    const posterSize = Number(searchParams.get('poster'));
    const view = viewFrom(searchParams.get('view'));
    const fit = Number(searchParams.get('fit') ?? 0);
    if (!isSecret(secret) || !Number.isInteger(posterSize) || posterSize < 1 || view === null || !FIT_STEPS.includes(fit)) return 'broken';
    if (posterSize > LARGEST_POSTER) return 'tooLarge';

    const who = await codeFor(request.headers.get('CF-Connecting-IP') ?? '', env.ADMIN_SECRET!, now);
    const already = refused.check(who, now);
    if (already) return already;
    if (env.TURNSTILE_SECRET && !(await isPerson(request.headers.get('X-Turnstile') ?? '', env.TURNSTILE_SECRET))) return 'notAPerson';

    const body = await read(request, LARGEST_POSTER + LARGEST_OBJECT);
    if (typeof body === 'string') return body;
    const poster = body.subarray(0, posterSize);
    const object = body.subarray(posterSize);
    if (object.length > LARGEST_OBJECT) return 'tooLarge';
    if (!isPoster(poster) || !(await isObject(object))) return 'notAnObject';

    try {
      const stored = await objects.list();
      const id = await idFor(secret, now);
      // The answer to an earlier try may have been lost on its way to the phone.
      const earlier = stored.find((one) => !one.gone && sameSecret(one.id, id));
      if (earlier) return { id: earlier.id };
      const limit = limitReached(stored, who, body.length, now);
      if (limit) {
        refused.add(limit, who, now);
        return limit;
      }
      await objects.save(id, object, poster, { size: body.length, made: now, who, view, fit });
      return { id };
    } catch {
      return 'busy'; // One of Cloudflare's own limits, or a fault of theirs.
    }
  }

  async function remove(request: Request, env: Env, objects: Objects, id: string, now: number): Promise<Response> {
    if (!(await belongsTo(id, bearer(request))) && !(await isAdmin(request, env))) return json(403, {});
    const about = await objects.about(id);
    if (!about) return json(404, { state: whyMissing(id, now) });
    if (!about.gone) await objects.remove(id, about, now);
    return json(200, { state: 'deleted' });
  }

  async function report(request: Request, id: string, objects: Objects, pages: Pages, now: number): Promise<Response> {
    if (request.method !== 'POST') return pages.reportForm(id);
    const about = await objects.about(id);
    if (!about) return pages.missing(whyMissing(id, now));
    if (!about.gone) await objects.report(id, now);
    return pages.reported();
  }

  return {
    async fetch(request: Request, env: Env, _context?: unknown, now = Date.now()): Promise<Response> {
      let response: Response;
      try {
        response = await answer(request, env, now);
      } catch {
        // Most likely one of the free plan's daily limits. The words are the same for a fault.
        const forScripts = /^\/api\/|\.(spz|jpg)$/.test(new URL(request.url).pathname);
        response = forScripts || !pages ? json(503, { problem: 'busy' }, sharedWith(request, env)) : await pages.busy().catch(() => new Response('This cannot be opened right now.', { status: 503 }));
      }
      return request.method === 'HEAD' ? new Response(null, response) : response;
    },
  };
}

function json(status: number, content: unknown, more: Record<string, string> = {}): Response {
  return Response.json(content, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...more } });
}

/**
 * An object or its picture. The browser may keep it, but has to ask each time whether it is
 * still there, so a deleted object is gone for those who have seen it too.
 */
function file(request: Request, id: string, body: ReadableStream<Uint8Array> | null, type: string): Response {
  const headers: Record<string, string> = {
    'Cache-Control': 'private, no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
    // Other sites may link to an object, but not show it as theirs.
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
  if (!body) return new Response(null, { status: 404, headers });
  headers.ETag = `"${id}"`;
  if (request.headers.get('If-None-Match')?.includes(id)) {
    void body.cancel().catch(() => {});
    return new Response(null, { status: 304, headers });
  }
  headers['Content-Type'] = type;
  if (type !== 'image/jpeg') headers['Content-Disposition'] = 'attachment; filename="object.spz"';
  return new Response(body, { headers });
}

/** Lets the page's own site read the answers, and no other. */
function sharedWith(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  if (!pagesOf(env).includes(origin)) return { Vary: 'Origin' };
  return {
    Vary: 'Origin',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Turnstile',
    'Access-Control-Max-Age': '86400',
  };
}

const pagesOf = (env: Env) => (env.PAGES ?? '').split(/\s+/).filter(Boolean);

const bearer = (request: Request) => /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '')?.[1] ?? '';

/** A short secret could be guessed, and the codes for addresses with it. */
const canAdmin = (env: Env) => (env.ADMIN_SECRET?.length ?? 0) >= SHORTEST_ADMIN_SECRET;

/** Compares hashes, because how long comparing takes would give the secret away bit by bit. */
async function isAdmin(request: Request, env: Env): Promise<boolean> {
  return canAdmin(env) && (await sha256(bearer(request))) === (await sha256(env.ADMIN_SECRET!));
}

/** Three numbers, nothing, or null when it is neither. */
function viewFrom(text: string | null): number[] | undefined | null {
  if (!text) return undefined;
  const view = text.split(',').map(Number);
  return view.length === 3 && view.every((v) => Math.abs(v) < FARTHEST_VIEW) ? view.map((v) => Number(v.toFixed(3))) : null;
}

/** The whole body, or nothing as soon as more arrives than was announced or allowed. */
async function read(request: Request, most: number): Promise<Uint8Array<ArrayBuffer> | 'tooLarge' | 'broken'> {
  const announced = Number(request.headers.get('Content-Length'));
  if (!request.body || !Number.isInteger(announced) || announced < 1) return 'broken';
  if (announced > most) return 'tooLarge';
  const bytes = new Uint8Array(announced);
  let size = 0;
  for (const reader = request.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) return size === announced ? bytes : 'broken';
    if (size + value.length > announced) {
      void reader.cancel().catch(() => {});
      return 'tooLarge';
    }
    bytes.set(value, size);
    size += value.length;
  }
}

/** Asks Cloudflare's Turnstile. The visitor's address is optional there and is not sent. */
async function isPerson(token: string, secret: string): Promise<boolean> {
  if (!token || token.length > LONGEST_TOKEN) return false;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token }),
    });
    return ((await response.json()) as { success?: boolean }).success === true;
  } catch {
    return false;
  }
}

export default createWorker();
