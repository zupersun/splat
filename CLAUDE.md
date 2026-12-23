# Splat Scanner

A React web page, hosted as a subpage of Jasper's personal site, where anyone can scan a physical object with their phone camera, get a 3D Gaussian splat of it, rotate it, view it fullscreen, and share it as a link (mostly by text message) or a downloaded file.

## Constraints from Jasper

These decide what is in scope. Changing one is Jasper's call.

- **No cost per scan.** A small fixed upfront cost is fine. This rules out cloud GPUs and permanent hosted links.
- **A web page, not an app.** React, under the personal site (e.g. `/scan`).
- **No accounts.** Stateless is fine: a fresh instance on every load is acceptable.
- **Sharing works flawlessly but stays simple.** A texted link to a page hosting the object, or a file to download and share.
- **Backend and capture come first; frontend polish is later.** The open problem is how splatting and capture work, including how the system knows which object to scan.
- **Capture should feel like Face ID enrollment.** The user opens the page, grants the camera, and the screen itself becomes a guided scan that asks only for what it has not captured yet. They move the phone continuously, as if filming. They never take individual photos, open the camera app, or import a video.
- **The user decides what counts as an object.** It may be freestanding, or fixed in place like a poster on a wall. Capture adapts to the angles that can actually be reached, so a full circle is never required.
- **Ship the whole thing end to end by 2026-12-29,** one week from 2026-12-22.

## Decisions that steer the project

Jasper makes these: architecture, core libraries, file formats, hosting, anything that costs money, scope, and changes to what users experience. Before acting on one, explain in plain language what is being decided, the realistic options, what each gives up, and which you recommend. Jasper wants to fully understand the decision, so define unfamiliar terms, and ask whether they already lean one way. Their preference wins. If evidence points against it, say so once, clearly, then build it their way.

Settle everything else yourself and mention what you chose, so work keeps moving.

## Design in brief

The user's own device does all the compute, in the browser, on WebGPU. The only backend is a small Cloudflare Worker plus an R2 bucket for share links.

1. **Capture:** tap the object to select it, then move the phone around it while the on-screen guide fills in. The page grabs sharp frames from the live camera by itself.
2. **Reconstruct:** Splat.js solves camera poses and trains the splat on the device.
3. **View:** Spark (three.js) renders it.
4. **Share:** upload `.spz` and a poster to R2 behind an unguessable link that expires, or download the file.

Training on a phone is unproven. If it is too slow or crashes, the fallback for launch is to scan on the phone and train in a laptop browser with the same code.

## Facts that are easy to get wrong

- **Solve poses on full frames; apply the object mask only to training.** Background features pin the camera poses. In Splat.js's own test, full frames registered 186 of 189 and pre-masked frames 33 of 189. So the object stays still and the user moves: no turntable, no holding the object while scanning.
- **iOS Safari kills a tab at roughly 2 GB,** as reported by developers, not documented by Apple. The page reloads with no error, so save progress before it is needed.
- **WebXR does not exist on iOS Safari.** Use the gyroscope for ring position. `DeviceOrientationEvent.requestPermission()` must be called from a tap.
- **Flat scenes can solve wrongly while looking successful.** A poster on a bare wall gives Splat.js's starting step no depth to work with. Keep furniture, floor or a frame in view.
- **iPhones do not run JavaScript in an `.html` file opened from Messages or Files,** and nothing opens a `.spz`. A texted 3D file needs `/view`.
- **Splat.js is not on npm.** Install from GitHub (`arrival-space/splat.js`) pinned to a commit.
- **Link previews in Messages do not run JavaScript.** The `/s/:id` HTML must already contain that object's `og:image`.
- **R2 is the only Cloudflare product here that bills past its free tier.** The Worker has to enforce the storage cap.
- **Use only MIT, Apache or BSD code and weights.** Several well-known splat projects, including the original Inria 3DGS code, are non-commercial.

## Current state (2026-12-22)

Planning only: no app code or package.json yet. Next is the feasibility test on Jasper's iPhone 17, which only Jasper can run. Its result decides between training on the phone and training in a laptop browser.

## Where the detail lives

- `docs/design.md`: full spec for capture, compute, backend, viewer and fallback, plus known gaps, open decisions and the build order. Read it before working on any of those parts.
- `docs/roadmap.md`: the agreed decisions, the chunks, what finishes each one, and the day-by-day schedule. Read it at the start of a session.
- `docs/research.md`: evidence and source links, what was verified and when, and rejected options with reasons. Read it before proposing a different library, format or architecture, or when relying on a number.
- `docs/archive/2026-12-20-handoff.md`: the original handoff, kept for history. The two files above replace it.

When a decision or finding changes, update the doc that holds it, and update this file if a line here is no longer true.
