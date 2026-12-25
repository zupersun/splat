# Share links

A small Cloudflare Worker that keeps a shared object and its picture for a week, and shows them at `/s/<id>`. It has its own address, so the page that uploads can be hosted anywhere. Why it is built this way: `docs/design.md`, section 5.

- `worker/`: the Worker. `index.ts` has the addresses, `limits.ts` how much may be shared.
- `page/`: the page behind a link. It uses the viewer from `src/viewer`.
- `test/`: a stand-in for Cloudflare's storage, and a server to try it all on this computer.

## Try it here

    npm run build:share
    node share/test/serve.mjs 5638 http://127.0.0.1:5637

In another window:

    VITE_SHARE_URL=http://127.0.0.1:5638 npm run build && npx vite preview --host 127.0.0.1 --port 5637

Open `http://127.0.0.1:5637/view`. Everything shared is gone when the server stops.

## Put it online

Needed: a free Cloudflare account. No payment card. `npx` downloads Cloudflare's tool, Wrangler, when it is first used. In the `share` folder:

    cp wrangler.jsonc wrangler.local.jsonc
    npx wrangler login
    npx wrangler kv namespace create SPLATS

1. The last command prints an `id`. Put it into `wrangler.local.jsonc`, and put the address of the page where people scan into `PAGES`, such as `https://example.com`. Git ignores that file, because this project is public.
2. Build and upload. The first time it asks for a name for your `workers.dev` address.

        npm --prefix .. run build:share
        npx wrangler deploy -c wrangler.local.jsonc

   It prints the address of the Worker.
3. Make up a password for deleting any object, and keep it somewhere safe. Uploads are refused until it is set, and it needs at least 20 characters. `openssl rand -hex 24` makes one. Then:

        npx wrangler secret put ADMIN_SECRET -c wrangler.local.jsonc

4. Tell the page where the Worker is: in the project's main folder, make a file `.env.production.local` with this line, then build and publish the page.

        VITE_SHARE_URL=https://splat-share.<your name>.workers.dev

   For `npm run dev:phone`, put the same line into `.env.phone.local` and add the address of that page to `PAGES`, after a space.

To use an address of your own instead of `workers.dev`, add `"routes": [{ "pattern": "share.example.com", "custom_domain": true }]` to `wrangler.local.jsonc`. The domain has to be on Cloudflare. Links keep working only as long as their address does, so choose before sharing in earnest.

After a change to the Worker or the viewer, repeat step 2.

## Look after it

    curl -H "Authorization: Bearer <admin secret>" https://<worker>/api/reports
    curl -X DELETE -H "Authorization: Bearer <admin secret>" https://<worker>/api/objects/<id>

The first lists the ids that people reported. Nothing tells you when a report comes in, so look now and then. The second deletes an object. The `<id>` is the last part of its link.

**Optional check against programs that upload:** make a Turnstile widget in Cloudflare's dashboard for the address of the page. Put its site key into `.env.production.local` as `VITE_TURNSTILE_KEY=...`, run `npx wrangler secret put TURNSTILE_SECRET -c wrangler.local.jsonc` with its secret key, and publish both again. The page then loads a script from Cloudflare when someone shares.
