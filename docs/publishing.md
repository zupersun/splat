# Publishing

The site is a folder of static files on Cloudflare's free plan, at `jaspersun.ca/splat`. It is a Cloudflare project of its own, called `splat`. The rest of that domain is another project, and neither can break the other. There is no server code, so there is nothing that can bill.

## Once, before the first time

1. **Fill `cutout-files/`** with the outline models, as the [README](../README.md#run-it-yourself) says. They are too large for git, so the site has to be published from a computer that has them. For the same reason, do not connect the repository to Cloudflare's automatic builds.
2. **Sign in:** `npx wrangler@4.177.0 login`. It opens the browser. Use the Cloudflare account that holds the domain.
3. **Turn on "Always Use HTTPS"** for the domain, in Cloudflare's dashboard under SSL/TLS → Edge Certificates. Phones only allow the camera over HTTPS.
4. **Leave Cloudflare's Web Analytics off.** The Privacy page says that there is none.

## Every time

```bash
npm test
npm run deploy
```

`deploy` runs `scripts/build-site.sh`, which checks the types, builds the site into `dist/` for its address, and copies the models that people need. Then it sends `dist/` to Cloudflare.

Afterwards, on a phone, open the address, scan something, and save it. Also open `/splat/about` directly.

To look at the site on a computer first, as Cloudflare would serve it:

```bash
scripts/build-site.sh
npx wrangler@4.177.0 dev
```

and open `/splat/` at the address that it prints.

## Going back

`npx wrangler@4.177.0 rollback` puts the version before online again. `npx wrangler@4.177.0 delete` takes the site down.

## At another address

The address stands in two places: `routes` and `base_path` in `wrangler.jsonc`, and `base` in `scripts/build-site.sh`. Everything else follows from that. For the top of a domain, leave `base_path` out and make `base` empty.

## What to know

- **The site needs header rules of its own** (`public/_headers`). The rest of the domain forbids the camera, and these pages allow it for themselves. The build puts the address in front of every rule, because Cloudflare compares them with the whole path.
- **A missing file is answered with the start page,** and with the rule for the file that was asked for. So nothing may be kept for long: a phone that asks in the middle of an update would hold on to the wrong thing. That is why the rules say one day.
- **No file may be larger than 25 MiB.** The models are packed in two parts each for that reason (`src/cutout/browser/pack.mjs`).
- **Never publish `dist-phone/`.** It is the build for trying things on a phone, and it writes a log to the computer that serves it.
- Links to the site should say `https://`, and the domain without `www`.

Cloudflare's own pages on this: [serving from a part of a domain](https://developers.cloudflare.com/workers/static-assets/routing/advanced/serving-a-subdirectory/), [headers](https://developers.cloudflare.com/workers/static-assets/headers/), [limits and prices](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).
