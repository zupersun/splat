// The only code that runs on the hosting side: it adds one to a total when a phone says that a scan was filmed or an
// object was built (src/tally.ts). It keeps nothing about who that was, and there is no address that gives the totals
// out. Whoever holds the Cloudflare account sees them with `npm run count`.
//
// Cloudflare serves the files of the site without asking this. It gets what is left: counts, and addresses without a file.

/** The parts of Cloudflare's own types that this needs. */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  TOTALS: { prepare(query: string): { bind(...values: string[]): { run(): Promise<unknown> } } };
}

const COUNTED = /\/count\/(scans|objects)$/;
const ADD_ONE = 'INSERT INTO totals (what, day, number) VALUES (?, ?, 1) ON CONFLICT (what, day) DO UPDATE SET number = number + 1';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname, origin } = new URL(request.url);
    const what = COUNTED.exec(pathname)?.[1];
    if (!what) return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    // Other websites cannot make their visitors count here. A program still can, so the totals are an estimate.
    if (request.headers.get('Origin') !== origin) return new Response(null, { status: 403 });
    try {
      await env.TOTALS.prepare(ADD_ONE).bind(what, new Date().toISOString().slice(0, 10)).run();
      return new Response(null, { status: 204 });
    } catch {
      return new Response(null, { status: 503 }); // Today's free allowance is used up, most likely. The page does not mind.
    }
  },
};
