// The pages that people see when they open a link. They are complete before any script
// runs, because the previews in chat apps do not run scripts.

import { goneAt, type Missing } from './ids.ts';
import type { About } from './objects.ts';

export interface Assets {
  fetch(address: string): Promise<Response>;
}

/** Everything comes from this same address, and no other site may show it in a frame. */
const RULES = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self' blob: data:",
  "img-src 'self' blob: data:",
  "style-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': RULES,
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  // Links are for those who got them, not for search engines.
  'X-Robots-Tag': 'noindex',
  'Cache-Control': 'no-store',
};

const PICTURE_SIDE = 1200;

export class Pages {
  private shell: Promise<string> | undefined;
  private readonly assets: Assets;

  constructor(assets: Assets) {
    this.assets = assets;
  }

  async object(id: string, about: About, origin: string): Promise<Response> {
    const until = dateOf(goneAt(id));
    const address = escape(`${origin}/s/${id}`);
    const head = `
    <title>A 3D object</title>
    <meta name="description" content="Open it to turn it around. Here until ${until}." />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="A 3D object" />
    <meta property="og:description" content="Open it to turn it around. Here until ${until}." />
    <meta property="og:url" content="${address}" />
    <meta property="og:image" content="${address}.jpg" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="${PICTURE_SIDE}" />
    <meta property="og:image:height" content="${PICTURE_SIDE}" />
    <meta property="og:image:alt" content="A 3D object on a dark background" />
    <meta name="twitter:card" content="summary_large_image" />
    <script src="/early.js" data-object="/s/${id}.spz"></script>`;
    const body = `
    <img class="poster fit-${about.fit ?? 0}" src="/s/${id}.jpg" alt="The object, seen from the front" />
    <div id="root" data-id="${id}" data-view="${about.view?.join(',') ?? ''}" data-until="${until}"></div>
    <noscript><footer class="bar bottom"><p>Turning the object needs JavaScript.</p></footer></noscript>`;
    return this.page(200, head, body, true);
  }

  missing(why: Missing | 'deleted'): Promise<Response> {
    switch (why) {
      case 'expired':
        return this.message(410, 'This link has expired', 'Shared objects are deleted after a week. Ask the person who sent it to share it again.');
      case 'deleted':
        return this.message(410, 'This object was deleted', 'It is no longer here.');
      case 'arriving':
        return this.message(404, 'Not here yet', 'This object was shared a moment ago and may take a minute to arrive. This page tries again by itself.', '<meta http-equiv="refresh" content="15" />');
      case 'unknown':
        return this.message(404, 'Nothing here', 'Check that you have the whole link.');
    }
  }

  busy(): Promise<Response> {
    return this.message(503, 'This cannot be opened right now', 'Try again in a few minutes. If that does not help, too many objects were opened today, and it works again tomorrow.');
  }

  reportForm(id: string): Promise<Response> {
    const form = `<form method="post" action="/s/${id}/report"><button class="button primary">Report this object</button></form><a class="button" href="/s/${id}">Back</a>`;
    return this.message(200, 'Report this object?', 'Do this if it shows something illegal or harmful, or something of yours that you did not share. Nothing about you is stored.', '', form);
  }

  reported(): Promise<Response> {
    return this.message(200, 'Thank you', 'The object will be looked at.');
  }

  private message(status: number, title: string, text: string, head = '', more = ''): Promise<Response> {
    return this.page(status, `<title>${title}</title>${head}`, `<main class="page"><h1>${title}</h1><p>${text}</p>${more}</main>`, false);
  }

  private async page(status: number, head: string, body: string, withScripts: boolean): Promise<Response> {
    this.shell ??= this.read();
    this.shell.catch(() => (this.shell = undefined));
    const shell = withScripts ? await this.shell : (await this.shell).replace(/<script[^>]*><\/script>|<link rel="modulepreload"[^>]*>/g, '');
    return new Response(shell.replace('<!--head-->', head).replace('<!--body-->', body), { status, headers: HEADERS });
  }

  /** The page that Vite built, which names the scripts and styles. */
  private async read(): Promise<string> {
    const response = await this.assets.fetch('https://assets.invalid/shell.html');
    if (!response.ok) throw new Error(`The page is missing: ${response.status}`);
    return response.text();
  }
}

const dateOf = (time: number) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
