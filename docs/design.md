# Design

The current plan. Evidence and sources are in [research.md](research.md). Items marked **Gap** are problems found while reviewing the plan on 2026-12-22 that have no agreed answer yet.

## 1. User flow

Start page (carousel of example objects, Start button) → guided scan → training progress → final page with the rotatable object, Share, Download and a distraction-free fullscreen view.

Routes: `/scan`, `/s/:id` (shared object), `/view` (drag-and-drop viewer; the file stays local).

## 2. Capture

Face ID shows a ring that fills only when an angle has been captured well, so the user always knows what is missing. The scan works the same way.

1. **Start tap** requests camera and motion permission together. iOS requires a user gesture for motion.
2. **Tap the object.** A segmentation model outlines it: "This one?" → confirm. The tap point is also the prompt for the final training masks. Run the model a few times per second, not on every frame.
   - EdgeTAM is the preferred model and has browser-ready ONNX exports of about 14–65 MB. SAM 2.1-tiny's export is about 190 MB. Running either on WebGPU in iOS Safari risks killing the tab (research.md section 4), so test it before relying on it.
3. **Walk around the object.** 24 ticks. Relative yaw from the gyroscope gives position on the ring; pitch gives height. Use integrated yaw, not the compass, which is noisy indoors. Drift over about 90 seconds is acceptable.
4. **A tick fills only on a good frame:** mask centred and covering about 30–70% of the frame, sharp (e.g. Laplacian variance), well exposed, phone steady (low gyro rate). Keep the best 1–2 frames per tick. Empty ticks pulse. Hints: "closer", "slower", "keep going left", "tilt down".
5. **Second ring from higher up.** An optional top-down pass follows. No underside pass in v1: show the captured hemisphere on a pedestal with a contact shadow, and never invent geometry that was not scanned.
6. **Calibration check.** Solve poses right after capture, while the object is still in place. Ring segments whose frames failed to register reopen ("one more look at the back"), and only those are recaptured. A cheaper pre-check is feature matches between neighbouring keyframes.

The object must stay still while the user moves. Pose solving relies on the background, so a turntable or a hand-held object breaks it.

**Review findings, 2026-12-22.** These change the steps above.
- **Pick frames by image movement, not by tick:** the sharpest frame each time the picture shifts about 10% of its width, up to about 100. In Splat.js's tests on a close phone orbit, 20% spacing registered 27 of 96 frames and 10% registered 176 of 181. The guide only shows progress.
- **Grab frames from the live camera** instead of recording and decoding a video. This also avoids Mediabunny, which is MPL-2.0.
- **Partial arcs:** progress grows left and right from where the user starts. If one side stops growing or the user turns back, treat that as the limit. If the ends meet, it is a full circle.
- **Do not use raw `alpha`.** With the phone tilted 80° and 5° of hand roll it is off by about 27°. Rebuild the rotation from all three angles and use the camera's forward direction on the floor plane, which had no error in the same calculation.
- **Turning on the spot looks like progress** but gives no depth. Hint "step sideways, don't turn".
- **Focal length:** live frames carry none. Measure the iPhone 17's once and pass it as `focalPrior`. Use the single wide camera and check that iOS does not switch lenses up close.
- **Recapturing only weak segments** needs a full second solve in Splat.js, so leave it out of v1 and offer a rescan.
- **Will fail whatever the guide does:** blank surfaces in blank surroundings, mirrors, clear glass, chrome, anything moving, very dark rooms, anything seen from one spot only. Detect early and say why.

**Gap: flat subjects.** A full ring does not suit a poster on a wall, which can only be seen from the front. Splat.js also starts its pose solve with an 8-point method (`src/sfm/geometry.js`), which is known to be unreliable when everything in view lies on one plane. Things with depth in the frame should help. A simulation of the same method got the camera wrong every time on a bare flat scene while matching about 100% of points; with 30% of points off the wall it was right every time. Not yet tested on a real poster.

**Gap: plain backgrounds.** A plain object on a plain table gives the solver little to match. Detect this early and tell the user, for example to put a newspaper under the object.

## 3. On-device compute

**Library: Splat.js** (MIT). It covers pose solving, training and `.ply` export, and runs on iPhone Safari. How it maps onto this project:

| Need | Splat.js support |
|---|---|
| Object masks | `load()` accepts `{source, name, mask}` per file. Poses use the full photo; training uses the mask. |
| Phone settings | `lowMem: true`, 3 solver workers, `uiYield: true`, quick solve |
| Resume after a crash | State export exists, but `recover()` appears to fail in `lowMem` mode because the frames were freed. For v1, save photos, masks and solved cameras, and restart training only. |
| Progress UI | `stage` and `metrics` events |
| Video input | Available, picks the sharpest frames. Not needed if the ring selects frames. |

**Budget to measure:** 60–100 frames at about 1000 px, 200–300K splats, a fixed iteration count, GPU memory well under 1 GB.

Splat.js's own phone defaults are lower on resolution: 480 px training images, no spherical harmonics (no view-dependent shine), 8,000 iterations, a 280K splat cap, and 960 px for pose solving. Start there and raise one setting at a time.

**Memory estimates (not measured), peak at trainer setup:** 60 frames at 480 px about 0.45 GB; 100 at 480 px about 0.6 GB; 60 at 1000 px about 1.15 GB; 100 at 1000 px about 1.75 GB. The tab limit is about 2 GB, so 1000 px is a stretch goal.

**Cutout is unproven.** Masked training works, but Splat.js's author dropped it for people because it produced spiky surfaces, and now trains the whole scene and cuts afterwards. Compare both on two objects. `maskPoints()` also throws an error when too few solved points land on the subject, which a plain object can trigger.

**Around training:** Wake Lock, a "keep this tab open" progress screen, and pausing when the tab is hidden, because iOS clears GPU data in hidden tabs. Most phone-specific settings live in Splat.js's demo app, not the library, and must be ported. Save the finished `.spz` and poster to IndexedDB the moment training ends.

**Weak or unsupported devices:** on Start, check WebGPU and the adapter limits (and `navigator.deviceMemory` where it exists). In v1, show "open this on a computer" with a QR code. How frames would move across is an open decision.

## 4. Viewer and formats

- **Viewer:** Spark (MIT, three.js, WebGL2, fits react-three-fiber). Cap device pixel ratio at about 2. PlayCanvas is the alternative.
- **Delivery and download format:** `.spz`, about 10× smaller than `.ply`. Splat.js exports `.ply`; Spark can write `.spz`, so a separate Niantic WASM build may not be needed.
- **SPZ version:** write v3. Spark reads v4 from 2.4.0, but older readers elsewhere do not.
- **Optional advanced download:** `.ply` (lossless, about 240 MB per million splats).

**Gap: the downloaded file.** Someone who receives a `.spz` by text cannot open it by tapping; they need `/view`. A self-contained `.html` viewer does not solve this: iPhones do not run its scripts from Messages or Files. Options are in roadmap.md, D2. A splat inside a `.usdz` file might open on tap; that needs one check on a real iPhone.

**Orientation and scale:** Splat.js's world has no true "up" and uses y-down, while three.js uses y-up. At export, rotate to the average camera up, centre, and scale to a standard size. Limit rotation in the viewer to the scanned range so nobody sees a poster's empty back.

## 5. Share backend

**Pieces:** the static React page, a Cloudflare Worker for the API and `/s/:id` HTML, and an R2 bucket served through a custom domain (e.g. `cdn.yoursite.com`) with CDN caching.

**Flow**

1. The device produces `.spz` and a poster PNG.
2. Share → `POST /api/uploads` with a Turnstile token.
3. The Worker checks the per-IP daily limit (about 3–5), total stored bytes (under about 8 GB) and file size (about 15 MB max), then returns an upload URL and an unguessable id (nanoid, about 21 characters).
4. The browser uploads `objects/<id>.spz` and `objects/<id>.png`.
5. The link is `yoursite.com/s/<id>`.
6. Download saves the file locally and never touches the server.

**Keeping it free**

- Storage cap near 8 GB of R2's free 10 GB. At 3–8 MB per object that is roughly 1,000–2,700 live objects.
- An R2 lifecycle rule deletes objects after N days. Deletion can lag expiry by about 24 hours. The downloaded file is the permanent copy.
- Workers and Durable Objects on the free plan fail with an error when over limit; they do not bill.

**Abuse:** Turnstile on Share, per-IP limits, no public gallery, unguessable ids, a delete token in localStorage for the owner, a report link, and an admin delete.

**Link previews:** the Worker (or Vercel middleware, depending on hosting) serves `/s/:id` with that object's `og:image`, the same for every user agent. Images should be at least 900 px wide. Page HTML must be 1 MB or less and all preview resources 10 MB or less. A looping `og:video` is a v2 idea.

**Gap: the storage counter.** Lifecycle deletions do not call the Worker, so a simple running total only goes up and would eventually block all uploads. Storing id, size and expiry per object in a Durable Object's SQLite, and summing the unexpired rows plus a day of slack, avoids that. KV is a poor fit because its counters are not atomic.

**Agreed: everything through one Worker** (roadmap.md, D5). This replaces the public bucket domain and presigned URLs described above. Public R2 reads bypass the Worker and have no billing ceiling. With a private bucket and all uploads and reads through a Worker on its own subdomain, the free plan's 100,000 requests a day stops service before R2's free read allowance runs out. It also removes the S3 keys, CORS rules and public bucket domain, and links survive a site move as long as DNS stays on Cloudflare. The quota is shared with any other Workers on the account.

**Gap: per-IP limits.** Mobile carriers share one IP address among many people, so 3–5 a day could block strangers. Consider about 20 a day plus a global daily cap.

**Gap: size enforcement.** The presigned-URL docs describe restricting content type, not size, so a client could upload more than it declared. Uploading through the Worker instead allows a real size check, needs no S3 credentials, and fits under the 100 MB request limit. Compare the two before building. Presigned URLs also need bucket CORS rules and do not work on the custom domain.

## 6. Fallback: home GPU worker

Not in v1. If the phone cannot train, v1 uses a laptop browser instead (roadmap.md, D3). Kept as a later option; it is the only part that needs a queue.

- Jasper's desktop (RTX 4070, 12 GB) runs a Docker container that connects **outbound** to a Durable Object acting as a first-in-first-out queue. No open ports, no tunnel.
- Frames go from the browser to R2; the worker downloads, processes, uploads `.spz` and poster, and deletes the raw frames.
- One job at a time, about 5–10 minutes each (an estimate, not measured), so 6–12 scans per hour. Cap the queue at about 5. Check that the worker is online and the queue is short **before** the user scans; otherwise show "scanner busy, try later".
- Pipeline: SAM 2 masks from the tap point → GLOMAP or COLMAP poses → gsplat MCMC, about 500K splats, with a custom BCE alpha loss → prune floaters by mask consistency and nearest neighbours → `.spz` and poster.
- The custom loss is needed because gsplat masks only drop pixels from the L1 loss; they do not teach the background to be transparent.
- Security: container isolation, credentials scoped to the bucket, and untrusted images decoded only inside the container.
- Trade-off: raw frames leave the phone, and scanning depends on the desktop being on.

## 7. Open decisions

- [ ] Final link lifetime. Jasper's working number is about one week, to be settled when the share backend is built.
- [ ] What does "good enough" quality from an iPhone 17 look like?
- [ ] "Continue on a computer": recapture, or a short-lived upload of the frames?

From Jasper, 2026-12-22: the site is on Cloudflare today and may move to Vercel or elsewhere, so keep the share backend independent of the page host.

Resolved 2026-12-22: Splat.js is the in-browser trainer to test first. Its upstream repo is found, it can be embedded as a library, and it supports masks and resume. Brush does not yet train in Safari.

## 8. Build order

See [roadmap.md](roadmap.md).

**iPhone test (Jasper).** Film each subject slowly for 30–60 seconds with the camera app and import the clip at https://arrival.space/splat-js in Safari. Use one freestanding object, one poster close up, and the same poster from further back with furniture or floor in view. Record solve time, training time, crashes or reloads, heat and quality. Filming in the camera app is only for this test: the demo has in-page video recording switched off (`VIDEO_CAPTURE = false` in `app/js/camera.js`). The demo trains the whole scene, not an isolated object.
