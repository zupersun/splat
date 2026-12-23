# Research

Evidence behind [design.md](design.md). Most of it was gathered by 2026-12-20. Entries marked **checked 2026-12-22** were re-read at the source on that date; the rest carry over from the original handoff.

## 1. Changes from the original handoff

| Handoff said | Now known |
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

Checked 2026-12-22 unless noted.
- **Workers Free:** 100,000 requests per day, 10 ms CPU per request (network waits not counted), 100 MB request body. https://developers.cloudflare.com/workers/platform/limits/
- **R2 free tier, monthly:** 10 GB-month, 1M Class A operations, 10M Class B; egress and deletes are free. Beyond that, storage is $0.015 per GB-month, rising to $0.0185 on 2027-01-01, Class A $4.50 per million and Class B $0.36 per million. https://developers.cloudflare.com/r2/pricing/
- **Durable Objects on Workers Free:** SQLite-backed only; 100,000 requests per day, 5 GB stored. Over the limit, operations fail with an error. https://developers.cloudflare.com/durable-objects/platform/pricing
- **Presigned URLs:** S3 API domain only, not custom domains; can lock content type; need CORS rules for browser use. https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- **Lifecycle rules:** objects are typically removed within 24 hours of expiry. https://developers.cloudflare.com/r2/buckets/object-lifecycles/
- **R2 needs a checkout** to add the subscription, even for the free tier. https://developers.cloudflare.com/r2/get-started/
- Plans overview (carried over): https://www.cloudflare.com/plans.md · https://www.cloudflare.com/r2/

## 6. Formats, viewer and previews

- **SPZ** (Niantic, MIT): about 10× smaller than PLY. The current format is v4 (ZSTD); v1–3 use gzip. Has a WASM build · checked 2026-12-22 · https://github.com/nianticlabs/spz
- **Spark** (World Labs, MIT, `@sparkjsdev/spark` 2.4.0): reads ply, spz, splat, ksplat and sog; writes spz · checked 2026-12-22 · https://github.com/sparkjsdev/spark · https://sparkjs.dev · https://worldlabs.ai/blog/spark-2.0
- **Opening files on iPhone:** `.html` attachments show without running JavaScript, on a real iPhone 15 with iOS 27.0.1 (third-party test, 2026-11-11) and in our reviewer's iOS 27.2 simulator. `.spz` and `.ply` show only an icon in the simulator · checked 2026-12-22 · https://hostsmith.net/blog/open-html-file-on-iphone/
- **PLY to SPZ through Spark:** 280K synthetic splats without spherical harmonics went from 19 MB to 3.1–3.7 MB in about 0.1 s in Node (reviewer's test).
- **Size per million splats:** PLY about 240 MB, SPZ about 20–25 MB, SOG about 10–15 MB.
- **Mobile rendering:** 1.06M splats took 38.5 ms per frame (about 26 fps) in Safari on an iPhone 15 Pro Max. That is the WebSplatter research renderer on WebGPU, not Spark on WebGL2 · checked 2026-12-22 · https://arxiv.org/html/2602.03207v1
- **glTF `KHR_gaussian_splatting`:** ratified; a possible later export. It does not cover SPZ compression · checked 2026-12-22 · https://raw.githubusercontent.com/KhronosGroup/glTF/main/extensions/2.0/Khronos/KHR_gaussian_splatting/README.md
- **Messages previews** (Apple TN3156): no JavaScript and no meta redirects, though server redirects are followed; same metadata for every user agent; images at least 900 px wide; HTML up to 1 MB and all resources up to 10 MB; a direct MP4 in `og:video` autoplays · checked 2026-12-22 · https://developer.apple.com/documentation/technotes/tn3156-create-rich-previews-for-messages.md

## 7. Home GPU references

- gsplat: https://github.com/nerfstudio-project/gsplat · SAM 2: https://github.com/facebookresearch/sam2
- Speed: gsplat MCMC, 1M Gaussians, about 15.4 minutes on an A100 (30k iterations), https://arxiv.org/pdf/2409.06765. Faster-GS, about 3–4.5 minutes on an RTX 4090 (licence unstated), https://arxiv.org/html/2602.09999

## 8. Rejected options

| Idea | Why not |
|---|---|
| Native iPhone app with a cloud GPU pipeline ([earlier design](https://claude.ai/code/artifact/9d49b739-5e5a-461b-9844-b9eaac5de84f)) | Jasper wants a web page with no per-scan cost and no accounts. Its research on formats, platforms and licences is still useful. |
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
