# Research

The evidence behind [design.md](design.md): sources, measurements, and options that were rejected. It is for looking things up, not for reading from start to end. Sections 1 to 9 are about what others built and wrote, 10 and 11 are about what was measured here.

Entries marked **checked** with a date were read at the source on that day. The rest was carried over from an earlier plan (gathered by 2026-12-20) and not read again. Things change quickly in this field, so check a number before relying on it.

## 1. What turned out differently from the earlier plan

| The earlier plan said | Now known |
|---|---|
| Splat.js upstream GitHub URL not confirmed | https://github.com/arrival-space/splat.js, active, last push 2026-12-20. Not published on npm. |
| Splat.js mask support not mentioned | Supported per file, with a separate path for pose solving (full frame) and training (masked). |
| Checkpointing is ours to build | Raw state export and resume already exist in the library. |
| WebXR AR is unstable on iOS | A WebKit engineer states WebXR is not supported on iOS at all. |
| Construct disabled WebGPU on iOS over a flicker bug | Fixed in Safari 26.4 and confirmed by the reporter on 2026-03-26. No longer a reason to avoid WebGPU. |
| iOS compute command buffer limits | Still open, with a known workaround: few command buffers, each holding several milliseconds of work. |
| Tab reload loop on heavy GPU pages | Still open. The report is about WebGL, not WebGPU. |
| SPZ v4 breaks older readers | Still true in general, but Spark reads v4 from 2.4.0 (2026-10-19) and writes v3 by default. |
| Recalibrate "while the user is still holding the object" | Conflicts with how pose solving works. The object must stay put. |
| Brush has `brush-js` bindings | Its README does not mention them. The web build is a wasm-bindgen app. Treat as unconfirmed. |

## 2. In-browser trainers

**Splat.js** (MIT, Stratum1 GmbH / Arrival.Space) · checked 2026-12-22 at commit `9f698ab`
- SIFT structure-from-motion plus a WebGPU trainer, in plain JavaScript modules. Runs on current Chrome, Edge, Firefox and Safari, including iPhone. Takes photos, video or live camera.
- Desktop timings, Truck scene (251 photos at 979 px), RTX 5080: 26.14 dB after 10 minutes, 26.55 dB after 30. Pose solving adds about 6 minutes, or 3 with the quick solve. Truck is a large outdoor scene, so it says little about one small object.
- **No phone timings are published.** A code comment says an iPhone can train "at hundreds" of iterations per second; that is not a benchmark.
- Phone defaults, from `app/js/app.js`: 480 px training, 960 px solving, no spherical harmonics, 8,000 iterations, quick solve, 280K splat cap (8,000 × 35), `lowMem`. A comment there says iOS kills the tab "long before the GPU is the limit".
- Its phone memory crashes came largely from decoding full-size photos: a 12 MP photo is about 48 MB decoded. Decode straight to the target size.
- Full frames registered 186 of 189; the same frames pre-masked registered 33 of 189 (`src/io/frames.js`).
- Phone photos with focal length in EXIF skip the focal search. Frames grabbed from a live camera stream have no EXIF, so our capture page would not get this for free.
- https://github.com/arrival-space/splat.js · https://arrival.space/splat-js · https://radiancefields.com/arrival.space-splat.js-trains-gaussian-splats-in-browser

**Brush** (Apache-2.0) · checked 2026-12-22
- Browser training works only in Chrome and Edge; Firefox and Safari are "hopefully supported soon". Needs COLMAP or Nerfstudio input. Supports masks. https://github.com/ArthurBrussee/brush

**Frankensplat** · checked 2026-12-22, article partly paywalled
- Browser trainer that needs a COLMAP reconstruction first; pairs with a browser COLMAP tool. Licence not found. https://digitalproduction.com/2026/11/18/frankensplat-browser-gaussian-splat-training/

## 3. iOS Safari

- **Memory:** developers report the web content process being killed at about 2,048 MB, including on a 12 GB iPhone 17 Pro. Other reports differ, one at 2,528 MB, so treat it as an observed value. The Apple thread returned HTTP 429 on 2026-12-22 and was not re-read; a web search supported the figure. https://developer.apple.com/forums/thread/823061
- **Reload loop under memory pressure** (WebGL; open) · checked 2026-12-22 · https://bugs.webkit.org/show_bug.cgi?id=300782
- **WebGPU canvas flicker** (fixed in 26.4) · checked 2026-12-22 · https://bugs.webkit.org/show_bug.cgi?id=301627
- **Compute command buffer limits** (open; combining about 64 passes per buffer was much more stable, and 26.4 seemed better) · checked 2026-12-22 · https://bugs.webkit.org/show_bug.cgi?id=311598
- **WebXR** (not supported on iOS) · checked 2026-12-22 · https://bugs.webkit.org/show_bug.cgi?id=309550
- **Motion permission:** `requestPermission()` exists on iOS Safari 14.5+ and Chrome 152+, not on Firefox or desktop Safari, so feature-detect it · checked 2026-12-22 · https://caniuse.com/mdn-api_deviceorientationevent_requestpermission_static
- The phone must stay awake and in the foreground for the whole run, and long runs produce heat.

## 4. Object selection models

- **EdgeTAM** (Meta, Apache-2.0): 16 FPS on an iPhone 15 Pro Max natively, 22× faster than SAM 2. Expect less in a browser. ONNX exports do exist: `jax-image-tools/edgetam-video-onnx` (about 65 MB, with memory modules) and `onnx-community/EdgeTAM-ONNX` (about 14 MB at int8, single images), both Apache-2.0 · checked 2026-12-22 · https://huggingface.co/facebook/EdgeTAM · https://arxiv.org/html/2501.07256v1
- **SAM 2.1-tiny video ONNX** (Apache-2.0): about 190 MB in total, heavy for a phone page; includes the memory modules and is used by an in-browser WebGPU tracker · checked 2026-12-22 · https://huggingface.co/square-zero-labs/sam2.1-tiny-video-onnx

- **Running models on WebGPU in iOS Safari is risky.** onnxruntime-web users report severe memory growth and killed tabs on Safari 26, including on v1.29 in September 2026; the plain WASM build was reported stable. The onnxruntime issue is closed, but the WebKit bug some commenters blame is still open · checked 2026-12-22 · https://github.com/microsoft/onnxruntime/issues/26827 · https://bugs.webkit.org/show_bug.cgi?id=304810

## 5. Cloudflare

Share links were dropped on 2026-12-25. What is said here about storage is kept for the record.

Checked 2026-12-22 unless noted.
- **Workers Free:** 100,000 requests per day, 10 ms CPU per request (network waits not counted), 100 MB request body. https://developers.cloudflare.com/workers/platform/limits/
- **R2 free tier, monthly:** 10 GB-month, 1M Class A operations, 10M Class B; egress and deletes are free. Beyond that, storage is $0.015 per GB-month, rising to $0.0185 on 2027-01-01, Class A $4.50 per million and Class B $0.36 per million. https://developers.cloudflare.com/r2/pricing/
- **Durable Objects on Workers Free:** SQLite-backed only; 100,000 requests per day, 5 GB stored. Over the limit, operations fail with an error. https://developers.cloudflare.com/durable-objects/platform/pricing
- **Presigned URLs:** S3 API domain only, not custom domains; can lock content type; need CORS rules for browser use. https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- **Lifecycle rules:** objects are typically removed within 24 hours of expiry. https://developers.cloudflare.com/r2/buckets/object-lifecycles/
- **R2 needs a checkout** to add the subscription, even for the free tier. https://developers.cloudflare.com/r2/get-started/
- **Not used since 2026-12-25:** R2, Durable Objects, presigned URLs and lifecycle rules. Shared objects were in Workers KV until links were dropped.
- Plans overview (carried over): https://www.cloudflare.com/plans.md · https://www.cloudflare.com/r2/

Workers KV and static files, checked 2026-12-25:
- **KV free plan, per day:** 100,000 keys read, 1,000 written, 1,000 deleted, 1,000 list requests. 1 GB stored. Reading a key that does not exist counts too. The days start at 00:00 UTC. Past a limit, "further operations of that type will fail with an error". https://developers.cloudflare.com/kv/platform/pricing/
- **KV sizes:** 25 MiB per value, 512 bytes per key, 1,024 bytes of metadata, one write per second to the same key. https://developers.cloudflare.com/kv/platform/limits/
- **KV is behind elsewhere:** a change may take 60 seconds or more to be seen in other places. That a key does not exist is remembered as well, so looking for a link before it exists delays it there. No atomic operations. https://developers.cloudflare.com/kv/concepts/how-kv-works/
- **KV expiry:** `expirationTtl` in seconds, at least 60. Lists leave out expired keys and give up to 1,000 keys with their metadata per request, up to a minute behind. https://developers.cloudflare.com/kv/api/write-key-value-pairs/ · https://developers.cloudflare.com/kv/api/list-keys/
- **Workers Free:** still 100,000 requests a day and 10 ms of computing per request. Past the daily limit Cloudflare shows its own error 1027. https://developers.cloudflare.com/workers/platform/limits/
- **Static files of a Worker** are free and unlimited, up to 25 MiB each. https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- **Logs are on by default for new Workers,** one entry per visit. `share/wrangler.jsonc` turns them off. https://developers.cloudflare.com/workers/wrangler/configuration/
- **Turnstile:** the visitor's address is optional when checking a token, and we do not send it. https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
- **Safari's engine loads a file twice** when `<link rel="preload" as="fetch">` announces it (own test on the Mac), so `share/page/public/early.js` starts the download instead.

## 6. Formats, viewer and previews

- **SPZ** (Niantic, MIT): about 10× smaller than PLY. The current format is v4 (ZSTD); v1–3 use gzip. Has a WASM build · checked 2026-12-22 · https://github.com/nianticlabs/spz
- **Spark** (World Labs, MIT, `@sparkjsdev/spark` 2.4.0): reads ply, spz, splat, ksplat and sog; writes spz · checked 2026-12-22 · https://github.com/sparkjsdev/spark · https://sparkjs.dev · https://worldlabs.ai/blog/spark-2.0
- **Opening files on iPhone:** `.html` attachments show without running JavaScript, on a real iPhone 15 with iOS 27.0.1 (third-party test, 2026-11-11) and in our reviewer's iOS 27.2 simulator. `.spz` and `.ply` show only an icon in the simulator · checked 2026-12-22 · https://hostsmith.net/blog/open-html-file-on-iphone/
- **PLY to SPZ through Spark:** 280K synthetic splats without spherical harmonics went from 19 MB to 3.1–3.7 MB in about 0.1 s in Node (reviewer's test).
- **Size per million splats:** PLY about 240 MB, SPZ about 20–25 MB, SOG about 10–15 MB.
- **Mobile rendering:** 1.06M splats took 38.5 ms per frame (about 26 fps) in Safari on an iPhone 15 Pro Max. That is the WebSplatter research renderer on WebGPU, not Spark on WebGL2 · checked 2026-12-22 · https://arxiv.org/html/2602.03207v1
- **glTF `KHR_gaussian_splatting`:** ratified; a possible later export. It does not cover SPZ compression · checked 2026-12-22 · https://raw.githubusercontent.com/KhronosGroup/glTF/main/extensions/2.0/Khronos/KHR_gaussian_splatting/README.md
- **Messages previews** (Apple TN3156): no JavaScript and no meta redirects, though server redirects are followed; same metadata for every user agent; images at least 900 px wide; HTML up to 1 MB and all resources up to 10 MB; a direct MP4 in `og:video` autoplays · checked 2026-12-22 · https://developer.apple.com/documentation/technotes/tn3156-create-rich-previews-for-messages.md

## 7. Home GPU references (option dropped 2026-12-23)

- gsplat: https://github.com/nerfstudio-project/gsplat · SAM 2: https://github.com/facebookresearch/sam2
- Speed: gsplat MCMC, 1M Gaussians, about 15.4 minutes on an A100 (30k iterations), https://arxiv.org/pdf/2409.06765. Faster-GS, about 3–4.5 minutes on an RTX 4090 (licence unstated), https://arxiv.org/html/2602.09999

## 8. Rejected options

| Idea | Why not |
|---|---|
| Native iPhone app with a cloud GPU pipeline (an earlier design) | This is a web page with no cost per scan and no accounts. Its research on formats, platforms and licences is still useful. |
| Cloud GPUs (Modal, RunPod, H100) | About $0.50–1.10 per scan. |
| Permanent hosted links | Storage cost grows with every scan. Links expire; the download is the permanent copy. |
| One new file format to share everywhere | No social network renders splats. A link plus a file covers texting. |
| A splat hidden inside an MP4 | iMessage re-encodes video and strips it. |
| WebXR tracking on iPhone | Not supported. |
| Generative fill of unseen sides | Invents geometry and leaves visible seams. |
| Non-commercial code: Difix3D+, Long-LRM weights, MILo, Inria 3DGS, Taming-3DGS | Licence. Usable instead: Splat.js, Brush, gsplat, SAM 2, EdgeTAM, Spark, SPZ. NVIDIA Fixer is also usable, under NVIDIA's Open Model License. |

## 9. Background from the earlier app phase

Useful only if scope grows to social posting, AR or commerce. Carried over, not re-checked.

- No social network shows interactive 3D inline on mobile. Facebook 3D posts are deprecated, X player cards work inline on desktop only, and Discord ignores oEmbed `html`.
- iMessage and Discord play a direct MP4 from `og:video`. Instagram captions and Reels and TikTok captions have no clickable links. Story link stickers work; TikTok bio links need 1,000 followers.
- Instagram, Facebook, TikTok and LinkedIn in-app browsers block Universal Links. Android Instant Apps shut down in December 2025.
- PlayCanvas Streamed SOG is a documented format for streaming levels of detail.
- RealityKit `GaussianSplatComponent`: iOS and visionOS 27+, A14 or newer, no file loader, ignores scene lighting, undisclosed splat cap. The earlier design doc says iOS 27.2+.
- Apple Object Capture was reported broken on iPhone 17 Pro on iOS 26.4 and 26.5: https://developer.apple.com/forums/thread/828928
- Competitors: Luma left capture, Scaniverse moved to enterprise, and Polycam draws complaints about crashes, glossy objects, watermarks and billing. No one does consumer scan-and-share well.

## 10. Our own measurements (2026-12-23)

Desktop Chrome on a Mac, with a computer-made scene: a mug on a table in a patterned room, filmed in a full circle. **Not a phone, and an easier scene than real life.** Runs shared the machine, so treat times as rough. Memory is the peak of the page process plus the peak of our WebGPU buffers.

| Settings, 100 pictures | Page | GPU | Placed | Solve | Build |
|---|---|---|---|---|---|
| Solve 960 px, build 480 px, 100K splats, 3 workers | 1,044 MB | 188 MB | 100 | 65 s | 11 s |
| **Rough (default):** 720 / 400 px, 60K, 2 workers | 608 MB | 111 MB | 100 | 45 s | 7 s |
| **Light (retry):** 560 / 320 px, 40K, 1 worker | 407 MB | 62 MB | 100 | 19 s | 5 s |

- The largest single GPU buffer in Rough is 51 MB, under WebGPU's guaranteed 128 MB.
- Through the real scan page, one 30-second circle kept 46 pictures; all were placed, and the page peaked at 533 MB.
- `finalTrials: 1` and `initTrials: 1` were faster and scored higher here (34.8 against 26.6 dB on unseen pictures). One scene only.
- A flat, sideways-only test feed built "successfully" instead of failing. A flat scene is still not detected.

**Browser support for WebGPU, which building needs:** every iPhone browser uses Safari's engine and needs iOS 26 or later. Chrome on Android has it from version 121 on Android 12+ with Qualcomm or ARM graphics. Firefox on Android does not ship it. Opera and Samsung Internet are Chromium-based and probably match Chrome; not confirmed. https://caniuse.com/webgpu · https://en.wikipedia.org/wiki/WebGPU · https://threejsresources.com/webgpu/browser-support

**Tab memory limits:** no official figures. Developer reports for iPhones range from about 1 to 3 GB. https://github.com/leehack/llama-web-bridge/issues/257 · https://github.com/Nehanth/pooled/issues/207

**First finished build on a phone (the test iPhone, Safari 27.2, 2026-12-23), light settings, saved positions:** 39 pictures, 34 placed, 5 of the placed ones left out as blurry. 31,131 splats, 23 seconds in all, 18 of them building at about 200 steps a second. Match to its own pictures 20.3 dB, against about 33 dB for the computer-made scene, so real scans look much rougher. The phone allows graphics buffers up to 1 GB. Memory use was not measured. The first try, with the default settings, stopped at 70% before logging existed.

**Why the first real scan looked like nothing (2026-12-23).** A Rubik's cube on the iPhone came out as coloured blobs. These faults showed up with a computer-made cube on a desk, before the real pictures arrived. What the real pictures showed is below the list.

| Fault | Seen in tests | Fix |
|---|---|---|
| Splat.js reports every camera as placed while some are far off | Plain desk: half the cameras more than 33 degrees off. Wood grain: worst 47 degrees, 0.2 with `siftPeak` 0.4 | Accept fainter detail, check against the motion sensor |
| Gaps in the scan | Up to 29 degrees without a picture, and the solve broke apart at the gaps | Also take a picture every 6 degrees of turn. Widest gap now about 16 |
| Repeated laps | 100 pictures full of repeats: 22 of 100 cameras right | Skip sides already seen. Same route: 47 pictures, 46 right after the second try |
| Object too small in the pictures | About 35 pixels wide, with most splats spent on the room | Build from close-up windows |
| Spikes past the object's edges | Visible in every build | `blobRatio: 4` |

- Two full laps, low then higher, through the real scan page: 100 of 100 cameras agreed with the simulated sensor, and all sides were clean. About 38 seconds of scanning and 38 of building on the Mac.
- The sensor was simulated with 60 to 80 ms of delay and 4 degrees a minute of drift. **Not yet tried with a real iPhone's sensor.**
- More solver passes (`finalTrials: 3`) made long scans worse: it keeps the pass with the smallest error, which was often the wrong one.
- A cube on a completely plain desk still comes out wrong, with the warning shown.
- Memory with 100 pictures, default settings: page 552 MB; Chrome's whole graphics process 396 MB, of which 148 MB was there before building. Light settings were not measured again.
- Safari's engine on the Mac built 47 pictures in 31 seconds without graphics errors.

**What the real pictures showed (2026-12-23, 39 pictures over 16 seconds).** Camera positions were checked against the cube's own corners, read off 14 of the pictures by hand.

- The solver was right: 13 of the 14 within 2 degrees, one 5 degrees off.
- **The object moved.** A hand was still placing it in the first 9 pictures, and it was turned about a quarter turn by hand between 11.0 and 12.9 seconds. Every pose was mixed into one object. Comparing pictures taken from nearly the same spot finds this: a turned cube differed by 0.14 or more in average colour, a still one by up to 0.11, computer-made scans by up to 0.09.
- **"Up" was about 40 degrees off,** because it was averaged from cameras that covered only part of a circle. Taking the direction square to every camera's sideways axis gives 1 degree.
- **Safari's `drawImage` draws nothing when any of the source rectangle lies outside the picture;** Chrome draws the part that is inside. The close-up step therefore lost about two thirds of these pictures in Safari's engine, without an error (13 of 38 were left).
- With all three fixed, the same pictures give a sharp, upright cube in Safari's engine on the Mac, from the 23 that agree. The unscanned sides stay blurry.
- Solving only 22 of those pictures put a stretch 18 to 20 degrees off, so fewer pictures is not a safe way to save work.

**The build crashed on the iPhone (2026-12-23).** Three of three tries died about 3.4 seconds into matching, after the close-up step had made each step about twice as heavy.

- Safari reports the crash as `destroyed`, which Splat.js takes for a deliberate ending, so it raises no event. In one of the tries Safari then gave no new graphics adapter until the page was reloaded.
- Splat.js queued up to 327 pieces of work, a 2.4 second wait in Safari's engine on the Mac. In batches of 8 with nothing waiting, that is 11 pieces and 0.09 seconds, at the same speed. A WebKit report describes the same kind of trouble from too many waiting command buffers (https://bugs.webkit.org/show_bug.cgi?id=311598).
- That the queue is what killed it is the best explanation, **not proven**: the crash does not happen on the Mac.

## 11. The rebuilt pipeline (2026-12-24)

Measured on a Mac unless a row says iPhone. "Computer-made" scans come from `bench/`, where the right answer is known.

**Why splats laid on a measured surface instead of optimised ones.** The second real scan, with the optimising build, was still unusable. The pictures were fine. Optimising from about 40 hand-held pictures leaves too much freedom, and turning the object breaks its basic assumption that nothing moves. The same 39 pictures now give a clean cube with straight edges, readable maker's logo and the right colour on every side that was filmed.

| Finding | Evidence |
|---|---|
| Splat.js's `uiYield` option spoils the cameras | It adjusts cameras while still adding new ones. A third were up to 7 degrees off; without it all were within 0.2. |
| Its first guess of the lens does not suit phones | Assuming 0.8 instead of 1.2 of the picture's longer side, and refusing cameras that explain under 60% of their points, fixed most failed scans. |
| One wrong outline could empty a whole position | Below 13 pictures no outline was allowed to be wrong. The empty position was then joined at a random angle, without a warning. Fixed. |
| The table could be found on the object itself | With few points on a bare table, a side of the object was taken for it, and up to 43% was cut off. Fixed by leaving out points on the object. |
| A surface reaching the camera made an endless loop | Happened when the table was picked by mistake. Fixed. |
| A cube laid on its side lost that whole side | It fits its own outline standing up too, so the right turn was never tried. Now turns are ranked by colour and pattern as well. |
| One resting position could be split in two and rejoined upside down | It happened to a mug whose blurred pictures broke its longest stretches into halves. Two halves are now recognised as one by their pattern: of 105 test parts that lay the same way all but one were below 0.52, of 85 turned ones none below 0.68. The mug's overlap with the truth went from 0.88 to between 0.94 and 0.97. |
| Lining up against a surface drifts | The surface comes from the same silhouettes, so both move together: five rounds gave worse results than two, and a shiny teapot stayed about 5 degrees off. Planes that touch the object need no surface: one through two cameras has to touch the outline in both pictures. Average error over 21 test scans went from 1.61 to about 0.40 degrees, and everything but a round can was under 0.35. It also saves two rounds of depth work. |
| Outlines cannot tell how far a round can is turned | It was up to 8 degrees off after joining. Comparing the print at every small turn, for all positions together, brought that to about 1 degree. One position after the other ended in a wrong turn that several agreed on. |
| Two ways to join can score nearly the same | A can with one position turned over by 143 degrees came within 0.5 points of the right one. Once both were lined up exactly the right one led by 2.9, so close calls are now decided after lining up. |
| Outlines alone show whether positions belong together | Planes that touch the object, through one camera of each position, are at most 0.009 reaches apart when the object lay the same way or was joined right (0.014 in real scans), and at least 0.023 when it was not, also for wire baskets that have no usable surface. Not so for ways that have the same outline: a box back to front, or a can turned around its axis. |
| Turning a round can about nearly its axis flatters the right answer | Around the middle instead of the true axis, 0.01 reaches off, every other turn scored worse only because it wobbled. Around the true axis the right turn led by 2 to 6 points instead of about 20 on two cans, because the usual score likes filmed sides on top of each other and the light in the room fits best there. Unrolling the label and comparing only what differs from its surroundings found the right turn in the three can scans with whole positions (replayed on its own, one had been joined 166 degrees wrong). In a fourth, of short pieces, it did not. |
| A cube that nobody touched came out in several positions | Blurred neighbouring pictures shared 4 to 20 details on the object, mostly chance matches, which counted as signs of a turn. Outlines now decide. |
| Wrong depth on plain and shiny areas dents the object | Whatever is inside an outline must be hit along that line of sight. Cubes are put back until it is, and those around them lose most of their say. Only in the final surface: in the rough ones it made a can so round that it was joined 170 degrees wrong. And only from 3 pixels inside the outline: 1 pixel scored 0.970 instead of 0.961 on average, but real outlines are less exact than computer-made ones, and it gave a real cube bumpy edges. |
| Plain sides came out wavy | A real cube has straight edges, its splat had waves of about 1%. Trusting outlines more or less changed nothing: the depth itself wobbles on plain plastic. Replacing every depth by the flat patch around it (`steady.ts`) straightened the seams, but lies too deep on round things. Adding back what the patches miss on average cured most of that. Using patches only where depth is unclear brought the waves back. |
| Dents on plain, shiny sides were left after all that | 2026-12-24. Measured depth is too deep nearly everywhere, by 1.3 to 2% of the object's size where it is clear and 3 to 14% where it is not. Two reasons: the space that depth may lie in ended right at the surface, so it could only be wrong to the inside, and a highlight on something round seems to lie behind it. Now that space is one cube larger, and the finished surface is ironed (`iron.ts`), pulled to the outlines that see it from the side. On 6 test scans the surface went from 2.1 to 1.4% off and its facing from 21 to 12 degrees off, in less time than `steady.ts` took, which is no longer used. Tried without success: a narrower range of depths, two cubes more space, ironing further (it rounds small things off) or less far (waves stay), and moving everything outwards by one amount (too fat). |
| Ironing took a shoe's lace bow away | The average error had gone down, so only the pictures showed it. Parts into which no block of 3 x 3 x 3 cubes fits, with little else around, now stay as measured. Asking only for thinness left scars on a mug's wall. |
| Going all the way to the outlines blurred print | A carton with print, measured well, came out 0.9% too fat, and its detail score fell from 0.701 to 0.635. Without the outlines, a plain teapot was 1.6% off instead of 0.9. Weighing the outlines less where depth is clear cost the can (1.2 instead of 0.8). What settles it: compare the small patterns that the pictures show at the same places, once with the outlines, once without and once halfway, and go as far as costs at most 5% more disagreement. |
| A strip in another tint beside a cube's edge | The light of a picture was matched by place in the picture alone, so two sides that meet gave each other their light. Matching by facing first removed it. |
| Splats were laid further apart than the pictures' detail | 1.5 times finer and a little narrower: detail score (SSIM) 0.667 to 0.696 on 18 scans together with the row above, the logo on a real cube became readable, and the file grew from about 1.5 to 3 MB. Larger pictures for the colours changed nothing. |
| Round, plain things came out pinched | Within three pixels of an outline nothing was filled, because real outlines are a pixel or two off. Filling there where six pictures agree raised the overlap from 0.960 to 0.967, but put back cube by cube it made a real cube's rim 40% bumpier. Pushing the surface out in small, spread-out steps keeps the gain and the smooth rim. |
| The first build on an iPhone took 15 minutes | Measured 2026-12-24 13:21, iOS 27.2: after MediaPipe's tracker had run, finding the features of one picture took 16 to 20 seconds (0.3 on the Mac), and everything else in JavaScript was as slow, while graphics work was not. 9.9 seconds for the first picture is what Safari's engine needs on the Mac with compiled code switched off (8.2). After a reload of the page the rest of the build, at lighter settings, took 24 seconds. Why is not known: small limits on the space for compiled code did not cause it on the Mac. The page now reloads after the outlines. |
| The slow iPhone pages are slow from the start | 2026-12-24. Three pages that a person opened took 18 to 34 ms for a fixed calculation, or 10 s for a picture's landmarks. Five pages that a script had reloaded took 0 to 2 ms, also with the outline model loaded and after it had run. On a fast page the outlines of 33 pictures took 4.4 s in all, on a slow one 23 s. So the earlier row that blames the outline model is wrong. Not known: what makes the first page slow, and whether it always is. |
| Memory measured on the Mac says little about a phone | Safari's engine lets unused memory pile up in proportion to what the machine has. The same 130-picture build peaked anywhere from 1.1 to 1.6 GB on a Mac with much memory. Started with `__XPC_JSC_forceRAMSize=3221225472` in its environment, as on a phone with 3 GB, the page peaked at 831 MB. Compare memory only that way. |
| While filming, only what is held counts, not what is thrown away | 2026-12-30, Safari's engine as on a 3 GB phone, the same film of 103 pictures into the scan page. Three rounds of the unchanged page peaked at 1013, 980 and 995 MB, and their averages per 10 seconds differed by less than 20 MB from second 10 to 70. Four changes that make less garbage did not lower that: finding landmarks in the same 19 MB instead of 45 MB of new lists per picture, no list of single numbers for the brightness, freeing downloads piece by piece, and opening the outline model in one piece that is freed at once. The last one took 50 to 110 MB off the highest of the first 6 seconds, but by itself the page then held up to 100 MB more until the end (1074 MB). Probably the browser cleans up only once enough has piled up; that is not proven. What did help was holding less: the brightness of the pictures lies in blobs until the cameras are looked for. In two rounds the page peaked at 931 and 889 MB, page and graphics at 1050 and 1017 instead of 1103 to 1133, and the network process, which takes every reading to storage, at 236 and 257 instead of 341. Before what the search reads back was freed right after it, the peak was still 1002. |
| Painting kept every point of every picture | With finer splats that took hundreds of megabytes. Now it keeps the numbers of the points, and evens out the light on one point in seven. As on a 3 GB phone, the last step of a 130-picture build went from 818 to 516 MB and the build got 15 s faster. All 23 test scans score the same. |
| Overlap with the truth does not see a round object turned wrongly | That can still scored 0.98, with "Torato" on its label. Look at the degrees per position and at the pictures too. |
| Splat.js counts from the middle of the first pixel | The rest counted from its edge. On a box laid upside down, matched details were three times closer to where they belong once that was corrected. |
| Searching for the lens takes long and much memory | Splat.js solves the scan once per candidate lens. Trying 0.8 of the longer side first placed as many cameras. In Safari's engine a scan of 130 pictures took 119 s instead of 136 and at most 1,071 to 1,163 MB instead of 1,261, one of 39 took 31 s instead of 38 and 717 MB. Results on 18 test scans stayed the same on average. A scan with a lens of 1.08 was corrected; one of 1.39 was noticed and searched. |
| One bench score says little by itself | Tiny changes in the cameras move the overlap of a single scan by up to about 0.07. Compare averages. |
| A drinking straw made the rest worse | 2026-12-24. Its outlines were mostly right. But the straw made the window around the box larger, so a third fewer points were found on the print, the resting positions fell apart and one was joined turned over. Now the straw is left out of what the print is read from. |
| The outline model loses thin things from one picture to the next | Glasses were found in 7 to 31 of 60 to 80 pictures. Asked afresh with a box in a view 1.3 times their size, the outline was 0.75 right in every picture (0.49 at twice the size, with the table inside). Carrying the box along: 0.73, 0.47 and 0.44 on three scans, against 0.07, 0.23 and 0.06. The settings were chosen on the first. A closer view did not open the gaps between a basket's wires. |
| One bad outline spoils all later ones of thin things | 2026-12-25. Glasses were cut off by the edge of the picture and blurred. An outline with confidence 0.63 and a piece of table in it was accepted, and every later picture was asked with its box. From then on 1 to 8 of about 10 hand-marked places were found, against nearly all when the model was shown the tapped picture again. Which good picture it was shown hardly mattered. Going on only from sure and whole outlines, and back to the tapped picture with any doubt: 94 of 96 places instead of 33, and none wrongly. |
| Close to a tap the model prefers parts | 2026-12-25. In the whole picture it was 0.96 sure of a tissue box with its paper, close up 0.95 sure of the box alone. Confidence differs with the view, so both are asked for again in views that fit them, and size counts a little. On 162 taps with a known answer the overlap went from 0.825 to 0.862. The numbers were partly chosen on the same taps. |
| A poster comes out folded through the normal steps | A wall has no depth to find cameras from, so flat things have their own path. |

**Outline models,** from Google, both under Apache 2.0 according to their model pages ([EdgeTAM](https://huggingface.co/litert-community/MediaPipe-MaskTracker-EdgeTAM), [MagicTouch](https://huggingface.co/litert-community/MediaPipe-InteractiveSegmenter-MagicTouch)). EdgeTAM's file has no licence text inside.

| File | SHA-256 |
|---|---|
| `edgetam_S512_m2_fp16.task`, 35 MB | `7db57811cc546e85f6437bf84f99b32ed9d01da563e202fd9148124246aa8c5e` |
| `interactive_segmentation.task` (MagicTouch v2), 30 MB | `38431bc66b883404e8397f74c3579404315b9b52b04a46c6346fe906a7309b03` |

On 84 test taps over seven computer-made objects, the first tap gave an outline at least 90% right in 66. Twelve of the others are the wire basket. For the rest, one or two correcting taps were enough.

**Bench, all 18 scans of turned objects, 2026-12-24 13:00:** average overlap with the truth 0.967 (0.913 for the first rebuilt version), lowest 0.944 (the shiny teapot, filmed sloppily). Three scans of a round can: 0.969 to 0.974, turned at most 1.2 degrees wrong. The wire basket gets 0.31.

**Random numbers (2026-12-24).** Seven bench sets (box, can, cube, figure, mug, sneaker, teapot), the same code with other seeds for checking pairs of pictures. Mean PSNR: 19.11 with the seeds of Splat.js, 18.24 to 18.61 with the same scheme shifted (3 tries), 18.28 to 18.85 with seeds from the two picture numbers (4 tries). The teapot alone went from 20.1 down to 15.3. So the two schemes are equally good, the original seeds are a lucky draw, and a difference of less than about 1 dB in one bench run may be chance.

**Why chance mattered, and the fix (2026-12-24).** Splat.js guesses the motion between two pictures from eight matches, and never improves the guess. On 11 sets of saved matches, two draws agreed about only 41 to 49% of the matches they kept, 26% of the right ones were thrown away, and a quarter of the pairs were used or not by chance. `src/shape/cameras/pairCheck.ts` now fine-tunes every promising guess to all matches near it. Two draws agree about 95 to 98%, 1.5 to 2% of the right ones are missed, 0.1 to 0.3% of those kept are wrong, and it takes 2 to 3 ms a pair instead of 23. On 12 whole bench scans, two draws gave a mean IoU of 0.9739 and 0.9738 and a mean PSNR of 19.62 and 19.59. With Splat.js's own check and its lucky seeds it was 0.9738. The figures of single sets still move by up to 0.01 and 0.5 dB.

**Loosely held pictures (2026-12-24).** A few pictures that are fitted on by their print are held by few features. How far off they may be is worked out from those. In 24 bench scans with one position cut down to one or three pictures, a worked-out 0.3 to 1 pixel was 1 to 8 in truth, 1 to 1.7 was 1 to 9, and beyond that up to 200. In the real juice box, the only good picture of one side was at 1.0 or 1.08, depending on the tap, with the limit at 1. Now up to 1.6 will do for a side that no other picture looks at (`turned.ts`), and all four sides are crisp from four different taps.

**Three findings about joining and speed (2026-12-25):**

- **The same print on two sides of a carton.** In one live scan of the real juice box, looks alone folded the back onto the front, 40 degrees off. The outlines noticed, and half the pictures were dropped. The true way was among the other candidates: misfit 10.8, against 21.2 for the fold. So when the best way contradicts itself, the others are lined up too, and one is taken if it is the only one that fits (`fallBack` in `join.ts`). That scan went from 15 to 27 of 32 pictures.
- **The axis of a round thing has to be exact.** It came from tiny movements, so after half a turn one can stood 2.65 times the limit beside itself and was not treated as round. Nobody then checked its label, which was 56 to 155 degrees off. The other can stayed at 0.1 of the limit. Now the thing is turned by 20 and then 60 degrees, the outlines pull it into place, and the axis is read from how it went (`roundAxis` in `rivals.ts`). That can came to within 1 degree, and 17 other test scans did not change.
- **The cameras can be found while the person holds still at the end** (`rehearsal.ts`), for scans of up to 40 pictures, since version 29 up to 80 when half of them may do (`half.ts`; `docs/discoveries.md`, 23), and since version 33 whenever 64 pictures are enough, also after a flip. Memory while filming, in Safari's engine on the Mac with a scan played as a live camera: 996 to 1065 MB at most in five runs of version 32, 1010 to 1181 MB in ten of version 33. The two highest had already begun before the cameras were looked for, in code that both share. Longer scans on 2026-12-29, page and graphics together, with one film made of two joined ones, highest reading after the last picture: at 130 pictures 1102 and 1127 MB in version 46, 1406 and 1517 once such scans were searched ahead too, and 745 to 1088 when the outline model is closed first. At 115 to 125 pictures with the phone held still for 13 seconds, where the model has to stay open: 1258 to 1388 in version 46 (four runs), 1401 to 1494 with cutting out beside the search (four), 1193 to 1451 with cutting out only after filming (six). On the Mac the juice box then took 7 to 9 seconds after filming when the Mac was not too busy. Not measured on the iPhone.

**Where the time goes on the iPhone (2026-12-25, version 33, iOS 27.2, from `phone.log`).** Both pages ran at normal speed. Seconds after filming:

| Step | Cube, turned several times (88 pictures, 40 used) | Open earbud case, filming interrupted (92 pictures, 88 used) |
|---|---|---|
| Last outlines | 2.8 | 1.7 |
| Reading the pictures that were not ready | 0.9 | 15.2 |
| Cameras, and going by the print | 14.0 | 27.9 |
| Shape and joining | 3.8 | 5.6 |
| Final surface and colours | 7.1 | 13.8 |
| In all | 28.0 | 63.5 |

64 of 88 and 47 of 92 pictures had been read while filming. The case was read and solved in full, because the interruption switched off trying every second picture. Version 34 no longer does that. Not measured on the iPhone yet.

**Evening out light between two halves (2026-12-26, not used).** The six rounds in `paint.ts` hardly pass a difference in tint on between halves that overlap little: of 11% in a unit test, 9% were left. Solving one tint per picture at once fixes that test. On a real earbud case the seam stayed, one real cube got a cleaner white, and another a duller yellow. Solving the light by side of the object as well removed the seam, but turned that cube's white salmon and its orange brown, because two sides of a cube only share the pixels at their edge. Counting pictures less near their outline changed little.

**Levelling the seam itself (2026-12-26, not used).** Known as seam levelling: the step in colour along the line where one resting position's pictures end is measured, and both sides take a share of it that fades with distance. Cubes kept their colours, and the case's beige became more even. Its ragged line only became softer, and 19 bench sets lost 0.12 dB on average, 14 of them a little and one gaining, with the same shapes. The line lies where neither position saw the rim well: that scan looked down by 59 degrees in the middle, two cubes by 40 and 45.

**What is left of the shape error (2026-12-26).** Five bench scans of version 37 were held against their true shapes, with the sign kept. The middle of the error is between -0.1 and +0.4% of the object's size, so the surface is not too small or too large as a whole, also where up to 23% of it counts as "dented" (more than 1% too deep). What is left is waves of 0.3 to 1%, half a millimetre on a cube.

**Smudges on a white toe cap are shade (2026-12-26).** The bench shoe has bluish spots there. The guess was that evening out the light between pictures takes paint beside a colour edge for shadow. Four other ways were tried on a shoe, a figure and a carton, with the same shapes: leaving out the light by place gave a hard seam (SSIM of the shoe 0.651 to 0.643), and trusting colour edges or odd pixels less changed nothing. The spots are in the pictures: that side of the shoe lies in shade, and shade is bluer than a yellow lamp. `evenLight.ts` takes out light that depends on which way a surface faces, not shadows that one part throws on another.

**Filming from higher up (2026-12-26).** Seven flipped bench objects filmed 21 degrees higher, with nothing else changed, one run each: six lost 0.3 to 2.5 dB. A can got wavy sides (dented 1.2% before, 14.7% after). A cube lost 3.8 dB, because one half fitted in two ways and was left out. Version 36 keeps that half (4 of 4 builds, 16.4 to about 20.1 dB). The waviness remains.

**Objects never tuned on (2026-12-26).** The usual bench has seven kinds of object, and the limits in the code were set on them and on real scans. So eight objects by others (Poly Haven, CC0: duck, gnome, bust, camera, elephant, cat, apple, video camera) were scanned in four ways: flipped, turned, from high up, and carelessly. With exact outlines and one build each, version 35 had every side in place in 31 of 32 scans, version 36 in 32 of 32 (20.2 to 26.5 dB). The one failure led to a change, so that scan is no longer unseen. A tea set of eight separate pieces fails in all three of its scans: one lump is left. The bench turns the pieces as if they were glued together, which nobody can do, so the scan itself is unfair, but losing the other pieces is not explained yet.

**Fuzzy edges came from the join, and the paint can mend part of it (2026-12-25).** On the real cube the second position sat about 7 to 12 pixels (of 480) off, because the outlines of the app's own model are ragged. It painted the top a little way down the side. `src/shape/joining/byPaint.ts` now lays the paint of each position over the pictures of the others.

- **Test with the app's own outlines.** With the bench's true outlines there is nothing to mend, and the first version made things slightly worse (mean PSNR 20.07 to 20.03, 21 scans). Now the step does not run there: true outlines fit each other to 0.0034 of the reach at worst, and the limit is 0.004.
- **20 computer-made scans with the app's own outlines:** how far positions lie from their true place against each other went from 0.88 to 0.65% of the reach. Mean PSNR 18.93 to 19.19, SSIM 0.690 to 0.709, IoU 0.962 to 0.965, dented surface 8.5 to 6.8%. Six scans did not change at all.
- **Two scans score worse:** `mug-flipped` (19.74 to 19.17 dB) and `cube-sloppy` (18.68 to 18.21), and `box-turned` a little (18.72 to 18.66). The score lines the object up with the truth by all cameras at once. Lined up by the cameras of one position at a time, and averaged, all 14 scans that changed are better (mean 18.93 to 19.12 dB), these three by 0.09, 0.18 and 0.03. This second way of scoring was only thought of after the losses were seen. In `box-turned` the positions did end up slightly further from their true place (0.51 to 0.59%).
- **Measured again on version 23, which joins sides better:** the same 20 scans, mean PSNR 18.86 to 19.09, SSIM 0.686 to 0.701. `cube-flipped` gained most in its surface: 34% of it lay more than 1% too deep, now 15%. `cube-sloppy` and `cube-turned` score 0.5 and 0.4 dB worse, though their sides are turned no worse than before. On real scans (two of the cube, two of the juice box, each with and without) the same pictures were used, and by eye it is a tie: some writing is sharper, one title shows its seam a little more. The long cube of 108 pictures took no longer. It stays off when a side was shaped with the pictures of others (see [discoveries.md](discoveries.md), entry 18).
- **Both limits were set on these same scans.** The real cube and the real juice box are the only other check. The pale band along the cube's edge is nearly gone, and a name on the box that was smeared can be read.
- **Not solved:** a thin strip of the wrong colour beside some edges of the real cube, about 1.2 mm wide. Painting closer to the outline (`EDGE` in `paint.ts`, 1 pixel instead of 3) made the blue strip thinner but the pink one wider, and moved edges on 5 computer-made scans by only 0.51 to 0.49 mm. With 2 pixels, one can was joined 161 degrees wrong without a warning. The margin also shapes the rough paint that chooses the join, so it must not be changed for both at once.

**Using every picture of an object that nobody touched (2026-12-25).** From seven films of 7 to 15 seconds, without a motion sensor:

- **A chrome case fell apart because of wrong cameras first, and reflections second.** One lost link between two pictures left a stretch of cameras wrong, with no error from Splat.js. The matches of a pair tell: with right cameras nearly always 92% or more agree (the middle one of a camera's pairs), with wrong ones 0 to 89%. Two that were only half a degree off had 69 and 75%; placing them again did no harm. Placing those cameras again gave 24 of 32 pictures instead of 8, and a whole case instead of a torn one. On a computer-made mug the worst camera went from 23.5 to 0.2 degrees off, though the finished mug looked the same.
- **Outlines tell a turn from raggedness.** Turned objects were 14 or more times further off than the outlines are within one position (8 computer-made scans and 3 real ones). The untouched chrome case came to 3 times at most. The limit is 2.5 times.
- **A quick flip was taken for lying still.** 40 pictures of one side and 4 of the other became one position in seven of seven computer-made objects. The outlines now take those 4 out, and the print then brought them back for the can and the mug, turned right to within a degree. For the figure, overlap with the true shape rose from 0.83 to 0.96.
- **Solving again less strictly never helped.** Splat.js did so for 2 of 43 scans, and never placed more. It is off now, but that does not always save time: for the earbud case the Mac then worked about 17 seconds instead of 13, because another attempt fell back to searching for the lens. That search is gone since version 25: a solve that places too few pictures now starts again from another pair instead (`src/shape/cameras/starts.ts`, [discoveries.md](discoveries.md), entry 19).
- **Not solved:** the white earbud case (15 of 25 pictures). Between two pictures the phone turned about 35 to 40 degrees, and the next ones are dark and grainy: 5 matches across the gap, where 25 are needed. A trial that compared pieces of the table as seen from the other side did place one such picture, but took over a second per picture and is not built in.

**Fewer pictures and quicker cameras: tried, and mostly not safe (2026-12-25).** The long cube scan has 108 pictures and took 65 seconds on the iPhone.

- **Leaving pictures out can cost a whole side.** Cutting 60 pictures to about 38 made two of the four ways a mug lay pass for one: from 19.9 to 13.6 dB. The small steps between the pictures around a turn tell of it. Leaving out only doubles (within 5 degrees, looking the same), and only down to 60 pictures, was fine for a box and a figure that were flipped. But a teapot went from 80 to 72 pictures and lost its second side: from 22.2 to 19.1 dB, because the sides were no longer joined. On the Mac the long cube scan became about a tenth quicker by it. So it was not kept.
- **A hand must not loosen such a rule.** With twice the tolerance for pictures with a hand, 297 of 1,360 test pictures had a "double" that showed another side. With the normal one it was 12, all of a basket and a cube.
- **Fine-tuning the cameras less exactly in between is not safe either.** The cameras fitted the pictures equally well (0.70 pixels), but a can that is turned three times came out with one side 143 degrees off, 4 times of 4, against 0 of 4 before.
- **Joining the sides is what stands in the way.** In both cases the cameras were fine and the joining tipped over. Until it is steadier, anything that changes the cameras a little can cost a side.
- **Solving four rows of the camera equations at a time** takes about three quarters of the time in Safari's engine, for 108 pictures. The finished cube was the same to the last byte. This was kept.

**Scanning without the motion sensor (2026-12-26).** iPhones ask for it with a question of its own, right before the one for the camera, and that looks like being asked twice. Three real iPhone scans were built with its readings removed (version 38, one run each, on the Mac):

| | With the sensor | Without |
|---|---|---|
| Cube with 88 pictures | upright, 47 pictures used | upright, 68 used |
| Open earbud case, 92 pictures | upright, 65 used | clearly tilted, 89 used |
| Cube with 70 pictures | upright, about 33 used | clearly tilted, green side torn at one edge, 60 used |

All sides were there each time. What is lost: which way is up, the check for wrong cameras, and building from every second picture, which is only trusted when the sensor agrees. The guide while filming is less exact too, which this did not test.

**A second look at dark and blurred pictures: finds their places, and changes nothing that can be seen (2026-12-30).** Two real films, an earbud case and a glass jar, lose 12 to 18 of 33 to 37 pictures, because the second part gets no camera position. Tried on six choices of their pictures, on the Mac, and not built in.

- **The link breaks before anything is compared.** The pictures around the first gaps of the case have 620 to 900 features each, but the finest ones are the grain of the camera. Between the neighbours where the link breaks, 6 to 16 of them match and none agree. A check for flat things, which a table is, does not help.
- **A smaller, smoother copy with even contrast does.** In a picture of half the size, smoothed by 3.5 pixels of the full one, 32 matches agree across the first gap of the case, instead of 0. Added to the cameras that were known, each choice got 4 to 11 places more. By their outlines the new places next to the gap are right to 1 to 5% of the size of the object. It takes 1.5 seconds, and only when pictures are missing.
- **The finished object gains nothing.** Of those, 0 to 3 were used, and in one choice one picture fewer than before. The others are 2 to 3% off by their outlines, just beyond what counts as lying still. Letting the room decide for them let four more fit on the case, each with 2.3% or less that was new, too little to be used. In the jar one was used that showed 7.3% new. Whether it was right was not checked. The jar came out the same to the last byte in three builds of four with other random numbers. On the case the same gray streaks stay.
- **What is still missing was hardly filmed.** Most of the 40% of the case that no picture shows is its underside. The streaks are low on one end, which the film only shows from above, dark, or at the edge of the picture. So asking for it while filming is more likely to help than finding more cameras.
