# Publishing

The site is a folder of static files and one small script, on Cloudflare's free plan, at `jaspersun.ca/splat`. It is a Cloudflare project of its own, called `splat`. The rest of that domain is another project, and neither can break the other. The script only counts ([below](#what-is-counted)). On the free plan nothing can bill: what goes past an allowance fails until the next day.

## Once, before the first time

1. **Fill `cutout-files/`** with the outline models, as the [README](../README.md#run-it-yourself) says. They are too large for git, so the site has to be published from a computer that has them. For the same reason, do not connect the repository to Cloudflare's automatic builds.
2. **Sign in:** `npx wrangler@4.177.0 login`. It opens the browser. Use the Cloudflare account that holds the domain.
3. **Turn on "Always Use HTTPS"** for the domain, in Cloudflare's dashboard under SSL/TLS → Edge Certificates. Phones only allow the camera over HTTPS.
4. **Turn on Web Analytics** for the domain, in Cloudflare's dashboard, if visits should be counted. Cloudflare then adds its script to the pages by itself, and `public/_headers` allows it.

The first `npm run deploy` also makes the database for the totals, and writes its id into `wrangler.jsonc`. Commit that line. The id is no secret: it is of no use without the account.

## Every time

```bash
npm test
npm run deploy
```

`deploy` runs `scripts/build-site.sh`, which checks the types, builds the site into `dist/` for its address, and copies the models that people need. Then it sends `dist/` and `server/count.ts` to Cloudflare, and brings the database up to date (`server/migrations/`). If that last step asks whether to go on, answer yes.

Afterwards, on a phone, open the address, scan something, and save it. Also open `/splat/about` directly.

To look at the site on a computer first, as Cloudflare would serve it:

```bash
scripts/build-site.sh
npx wrangler@4.177.0 dev
```

and open `/splat/` at the address that it prints.

## What is counted

- **Scans and objects.** When filming is over and the first build of a scan begins, the phone sends an empty request to `/splat/count/scans`. When a scan gets its first object, it sends one to `/splat/count/objects` (`src/tally.ts`). `server/count.ts` adds one to that day's number. Nothing else is sent or stored, and no address gives the totals out.
- **To see them:** `npm run count`, on a computer where `wrangler` is signed in to the account. Or in Cloudflare's dashboard: the database is called `splat-totals`.
- **They are an estimate.** A phone without a connection is not counted, and a program can pretend to be a phone. Only builds made by `deploy` count, not those for trying things out.
- **Visits** are Cloudflare's Web Analytics, in its dashboard. It sends the address of the page, the one before it, how fast the page loaded, and the kind of browser. Tried on the site on 2026-12-31, it left no cookie and nothing in the browser's storage.
- **The allowances** are 100,000 calls of the script and 100,000 written rows a day, for the whole Cloudflare account. Past them only the counting fails. The pages and the scanning do not need the script. Whatever else in the account runs scripts shares the allowance.
- The script's logs are off (`observability` in `wrangler.jsonc`), because they would keep more about visitors than the totals do.

What the Privacy page and the README say about this has to change together with it.

## Going back

`npx wrangler@4.177.0 rollback` puts the version before online again. `npx wrangler@4.177.0 delete` takes the site down.

## At another address

The address stands in two places: `routes` and `base_path` in `wrangler.jsonc`, and `base` in `scripts/build-site.sh`. Everything else follows from that. For the top of a domain, leave `base_path` out and make `base` empty.

## What to know

- **The site needs header rules of its own** (`public/_headers`). The rest of the domain forbids the camera, and these pages allow it for themselves. The build puts the address in front of every rule, because Cloudflare compares them with the whole path.
- **A missing file is answered with the start page,** and with the rule for the file that was asked for. So nothing may be kept for long: a phone that asks in the middle of an update would hold on to the wrong thing. That is why the rules say one day.
- **No file may be larger than 25 MiB.** The models are packed in two parts each for that reason (`src/cutout/browser/pack.mjs`).
- **Never publish `dist-phone/`.** It is the build for trying things on a phone, and it writes a log to the computer that serves it.
- **To look at the counting on a computer,** run `npx wrangler@4.177.0 d1 migrations apply splat-totals --local` once before `dev`. `node scripts/count.mjs --local` shows those totals.
- Links to the site should say `https://`, and the domain without `www`.

Cloudflare's own pages on this: [serving from a part of a domain](https://developers.cloudflare.com/workers/static-assets/routing/advanced/serving-a-subdirectory/), [headers](https://developers.cloudflare.com/workers/static-assets/headers/), [limits and prices](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [the script's allowance](https://developers.cloudflare.com/workers/platform/limits/), [the database's allowance](https://developers.cloudflare.com/d1/platform/pricing/), [what Web Analytics collects](https://developers.cloudflare.com/web-analytics/data-metrics/dimensions/).
