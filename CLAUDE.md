# Splat Scanner

A React web page, hosted as a subpage of Jasper's personal site, where anyone can scan a physical object with their phone camera, get a 3D Gaussian splat of it, rotate it, view it fullscreen, and save it as a file to keep or send.

## Constraints from Jasper

These decide what is in scope. Changing one is Jasper's call.

- **No cost per scan.** A small fixed upfront cost is fine. This rules out cloud GPUs and permanent hosted links.
- **Everything from scan to finished splat runs on the user's phone.** There is no fallback: no laptop hand-off, no server, no home GPU. If the phone struggles, make the work lighter.
- **A web page, not an app.** React, under the personal site (e.g. `/scan`).
- **Scanning, viewing and downloading need no account.** Stateless is fine: a fresh instance on every load is acceptable. The launch has no accounts and no gallery (Jasper, 2026-12-28). A gallery with accounts is an idea for later, and must never be able to bill Jasper.
- **No share links** (dropped by Jasper on 2026-12-25. On 2026-12-28 they looked at links again, and left them out of the launch). The object is packaged as something to download and send on. It has to work flawlessly and stay simple.
- **The download is a USDZ, for Apple devices only** (Jasper, 2026-12-26). Everyone, on Android too, can scan and see their own splat on the website, but downloading is blocked on Android. How that looks is designed later.
- **The camera is asked for once.** A second question looks suspicious to people (Jasper, 2026-12-25). iPhones ask again after every reload, so nothing may make the page reload or break once filming has begun.
- **Backend and capture come first; frontend polish is later.** Jasper designs the UI and UX in Figma and hands them over to be wired up (2026-12-26). Until then, leave screens and wording as they are and ask no design questions, except for screens that Jasper brings up. The first is the loading page (2026-12-27): an object that comes together from Gaussian splats on black, in `src/loading` with a small splat renderer of its own. The objects take turns. Each is only a shape with colours in `src/loading/objects`, and `make.mjs` there lays the splats on it, by the same rules for all. Glass (`clear`) is a shape of its own around what is in it, and `draw.ts` draws it in layers (`docs/discoveries.md`, 47). It is shown at `/loading` in every build but the published one, and is not wired into the scan page yet. The second is the home page (2026-12-27, `src/HomePage.tsx`), in the style of Vercel's, which Jasper chose: the glasses case, taking turns with a sheep matcha in a glass (2026-12-29), a title and one button on black, with the next headline showing at the bottom of the first screen (no mug, no duck, no light behind the objects). Below that, scrolling builds the cube, followed by a short text (2026-12-28). The open problem is how splatting and capture work, including how the system knows which object to scan.
- **At most 10 seconds from the end of filming to the finished object, without losing quality** (set 2026-12-24, when it took 64). So work moves into the filming itself. Several different objects are used to judge quality, not only the cube.
- **Capture should feel like Face ID enrollment.** The user opens the page, grants the camera, and the screen itself becomes a guided scan that asks only for what it has not captured yet. They move the phone continuously, as if filming. They never take individual photos, open the camera app, or import a video.
- **The user decides what counts as an object.** It may be freestanding, or fixed in place like a poster on a wall. Capture adapts to the angles that can actually be reached, so a full circle is never required.
- **People will not film well, and it has to work anyway** (set 2026-12-25). They may film only from above, go round once in ten seconds, blur, let the object slide out of the picture, or get a hand in the way. Never assume a careful scan. The seven real films of 2026-12-25 (earbud case, glass jar, chrome case, eyeglasses, tissue box, car key, chain) are the test for this.
- **The splatting has to work for every object a person could bring** (set 2026-12-26). The objects Jasper shows are cases of error, not targets. Find the general cause and fix it on the broad scope, never with a solution for one object.
- **Claims from papers and the web are leads, not facts.** Use one only after proving it here, or when its evidence is solid and named.
- **It ships when it is polished** (Jasper, 2026-12-28). The date of 2026-12-29 no longer holds.
- **It is hosted on Cloudflare, as a page under `jaspersun.ca`** (Jasper, 2026-12-30). Which path is still open.
- **The object gets even colours and one soft light that stays in place while it is turned** (Jasper, 2026-12-30). So the room's light has to come out of the paint, and shading is the viewer's (`src/viewer/light.ts`).
- **A real Android phone is tried last,** once everything else is finished and polished (Jasper, 2026-12-30).

## Decisions that steer the project

Jasper makes these: architecture, core libraries, file formats, hosting, anything that costs money, scope, and changes to what users experience. Before acting on one, explain in plain language what is being decided, the realistic options, what each gives up, and which you recommend. Jasper wants to fully understand the decision, so define unfamiliar terms, and ask whether they already lean one way. Their preference wins. If evidence points against it, say so once, clearly, then build it their way.

Settle everything else yourself and mention what you chose, so work keeps moving.

## Design in brief

The user's own device does all the compute, in the browser, on WebGPU. There is no backend.

1. **Capture:** tap the object, see it lit with a border, correct that with more taps or accept it, then move the phone around it while the on-screen guide fills in, and turn the object to show its other sides. The page grabs sharp frames from the live camera by itself.
2. **Reconstruct:** cut the object out of every picture (MediaPipe), find the cameras from the room (Splat.js), measure the object's surface, lay flat splats on it, small where there is print or an edge and large where it is plain, and paint them from the pictures. Nothing is optimised or "trained". Say "building the splat" to Jasper and to users.
3. **View:** Spark (three.js) renders it.
4. **Save or share:** the object as a `.usdz` for Apple devices, and nothing else (Jasper, 2026-12-28; the video of one turn is in commit `7cf807f`, `src/share/pictures.ts`). Other devices only show it.

The rebuilt pipeline (2026-12-24) works on the Mac, in Chrome and in Safari's engine. It finished on the iPhone at 13:36, with a shape Jasper called great, but only after 15 minutes. See the outline model below. If a phone struggles, use fewer or smaller pictures.

## Facts that are easy to get wrong

- **Cameras come from the room, with the object left out.** So the room has to stay still. The object may be turned, or laid on its side, as often as people like. After every turn the phone has to go about 45 degrees around it: with pictures from one spot (under 30 degrees) a side has no shape of its own. It then borrows the pictures of sides with the same print, or is left out, and the label may show a step. Filming asks for that and does not end by itself without it (`src/capture/coverage.ts`). Print helps (`src/shape/byPrint.ts`), but not reliably enough to skip it. An object that never stops turning still fails mostly, and so does one held in the hand.
- **When every position was filmed from one spot, their shapes say too little to join them by.** They are laid in turn over each position that has a shape (`src/shape/byHand.ts`), and only what holds for all is believed. When that is not sure, they are joined by shape as before, which was wrong in four builds of eight. Judge it by eight whole builds with other random numbers: tried on one recorded set of measurements it looked perfect, and worked in three builds of eight.
- **The table colours the sides of an object.** Its light is taken out of each picture before they are mixed (`src/shape/ground.ts`), by the colour right beside the object and by which way is up.
- **The measured surface is rounder at an edge than the object is.** Light taken out by its facing leaves a dark or bright band along the edge, so `paint.ts` uses the facings from `src/shape/rims.ts`, which finds the edge in the colours.
- **iOS Safari kills a tab at roughly 2 GB,** as reported by developers, not documented by Apple. The page reloads with no error, so save progress before it is needed.
- **Splat.js can place every camera and still be wrong.** A stretch of the scan can be tens of degrees off with no error. Trust the motion-sensor check and `src/shape/mend.ts`, which compares cameras with what pairs of pictures show and places wrong ones again, not its "registered" count.
- **Every large resting position is measured by itself, then joined** (`src/shape/positions.ts`, `join.ts`). Smaller ones are added to a large one by their print (`turned.ts`). A carton may have the same print on two sides, and a matching print alone then folds one onto the other, so how things look all over decides. Joining is the step most likely to go wrong: compare against `bench/` after any change to it, with the outline model's own outlines too: true ones hid a side that was 145 degrees off. Whatever contradicts the rest afterwards, or fits as well in another way, is left out with a warning (`check.ts`, `rivals.ts`).
- **A page that the person opens on Jasper's iPhone may run ordinary code about 20 to 40 times slower, from start to end.** Once a script has reloaded it, it never did (5 of 5). Why is not known. The outline model is not the cause, as was first thought. So the page measures itself when it opens and reloads once if it is slow (`src/pageSpeed.ts`). Judge phone timings only next to the `speed` lines in `phone.log`. The Mac and the simulator do not show this.
- **Work done while filming must give the same result as doing it afterwards.** What is not ready in time, the build does itself (landmarks: `src/capture/lookAhead.ts`, outlines: `src/cutout/liveOutlines.ts`, comparing pictures: `src/shape/pictureWork.ts`).
- **Guessing depths with a model while filming is off** (`src/depth/trial.ts`, only with `?depth=1`). It took about 130 MB more, and one of the two scans filmed with it ended in a crash on Jasper's iPhone (2026-12-30).
- **Moving reflections on shiny objects are a trial** (`src/shine.ts`, only with `?shine=1`). Jasper has not decided on them.
- **Long scans are first tried with every second picture** (`src/shape/half.ts`), which is only safe while nobody moves the object. Around a turn every picture is added. A picture that was not used may therefore simply not have been needed (`spared`).
- **One bench run says little about a small change.** Other random numbers alone still move a single set by up to 0.5 dB, and the mean of 12 sets by 0.03. A side joined wrongly now and then hides in that: build a doubtful scan 8 times with other random numbers, with and without the change. Before `src/shape/pairCheck.ts` it was 4.8 and 0.9. See `docs/research.md`, section 11.
- **Pictures are kept as the upright phone sees them,** with `turned` on each for how the screen showed it (`src/quarters.ts`, `src/capture/videoTurn.ts`). Up comes from gravity, never from the picture's top edge. The outline model has to be shown upright views. Do not trust the sign of `screen.orientation.angle`: iPhones and Android phones differ. Turning the phone while filming is only tested on the Mac so far.
- **A finished build leaves its readings, comparisons and cameras in storage** (`src/shape/kept.ts`), and "Film more" only places the new pictures among them. Whatever changes how pictures are read or matched must raise `BUILD_VERSION`.
- **Sides are chosen with strict colours and accepted with shine allowed for** (`clash` and `surelyClash` in `src/shape/fit.ts`). Using the tolerant count to choose as well turned a pale box by 179 degrees.
- **Splat.js writes into the features it is given.** `solveCameras` hands it copies, and `refined` goes only with the cameras it came from. Otherwise a rejected trial spoils the solve after it (a can's label ended up 163 degrees off).
- **Outlines are only trimmed when that shows the object never moved** (`src/shape/looseParts.ts`). A turned object loses real parts otherwise. Pictures from one spot count as one there: holding still at the end takes the same picture, with the same mistake, up to eight times.
- **Nothing people see while filming goes by skin colour.** That a hand is there shows in the object looking different from the same place (`src/capture/portrait.ts`, `rests.ts`). The build still uses `src/cutout/hands.ts`, which knows only some tones: on the "sloppy" test films it finds more hands of those than the other way does.
- **The outline model remembers what it last looked at.** After a question about something else it has to be shown the tapped picture and the last 16 again (`Follower.interrupt`), or the outlines come out differently. The same after it was shown another picture to find the object again, or it forgets parts that were hidden there, such as a mug's handle. It costs about 300 MB while open, so `Outliner.keepOpen` closes it before the shape is measured.
- **Glimpses of the object are laid in turn, the surest first** (`src/shape/inTurn.ts`). Each by itself, two of them claimed the same unknown side of a cube, and its colours were mixed. What a glimpse is good for is still judged by what was known at first: skipping those that show nothing new cost a side its only good view. All pictures of a glimpse share one position exactly (`layAsOne` in `strays.ts`). Letting each shift the object a little made wrong ways fit too well, and lost sides. A glimpse is split where the object was turned only once most of the object was filmed (`mostlyFilmed`): before that, sure and right are not the same.
- **The white dots on the object while filming mean "done", not "seen"** (Jasper, 2026-12-28, instead of a ring). They need three pictures the build can use, so the object goes dark after every turn by hand until the phone went about 35 degrees around it. The shape under them (`src/capture/surface.ts`) is only a guess from outlines and the motion sensor, and the build never uses it. When nobody can be sure where they belong, none are shown (`lights.ts`).
- **Depths are kept from the rough shape to the final one** (`stillHolds` and `OUTSIDE` in `src/shape/depth.ts`), so both have to be measured with the same settings. Whatever changes how depth is measured must not make them differ.
- **Never set Splat.js's `uiYield`.** It silently puts cameras up to 7 degrees off.
- **MediaPipe sends usage statistics to Google** unless `src/cutout/stayHome.ts` blocks it. Keep that, and the matching line in `public/_headers`.
- **Not every device can scan** (`src/obstacle.ts`, `src/capture/CantScan.tsx`): iPhones need iOS 26, Android a recent Chrome. Others are told so when they tap "Scan now", before any question, and the home page fetches nothing for them. A computer gets a QR code for the phone. In builds that are not the published one, opening `/scan` directly on a computer still scans, for trying things out.
- **"Scan now" opens the scan within the page** (`src/App.tsx`), because an iPhone only asks for motion straight from a tap, and a newly loaded page has had none. The browser's own way back loads the page again on purpose: a scan that was going on then stays in storage.
- **iOS Safari reports a crashed graphics chip as `destroyed`, and may give no new one until the page reloads.** Splat.js mistakes that for a normal shutdown. Keep the queue of graphics work short.
- **Safari draws nothing when a `drawImage` source rectangle reaches past the picture,** where Chrome draws the part inside. Test picture code in Safari's engine too.
- **An iPhone ends the camera when the page is hidden, and may count directions from a new zero afterwards.** This is assumed, not seen. A pause therefore gets a new camera, and the first picture after it is marked (`afterPause`), so that `sides.ts` compares looks and not directions across it, and `sensor.ts` judges cameras only by others from the same stretch. "Film more" on a finished scan counts as such a pause.
- **Only one tab works at a time** (`src/oneTab.ts`). Whatever films, builds or deletes has to take the turn first.
- **An iPhone asks two questions before a scan: the camera, and motion and orientation.** The page opens the camera once (checked in the log of 2026-12-26). The second one is `askForMotion`, and Jasper took it for the camera again. Without the sensor two of three real scans came out tilted, one with a torn edge, and builds used more pictures (`docs/research.md`).
- **WebXR does not exist on iOS Safari.** Use the gyroscope for ring position. `DeviceOrientationEvent.requestPermission()` must be called from a tap.
- **Flat things such as posters take their own path** (`src/shape/flat.ts`, `sheet.ts`), because a wall gives no depth to find cameras from.
- **iPhones do not run JavaScript in an `.html` file opened from Messages or Files,** and nothing opens a `.spz`. That is why the download is a `.usdz`.
- **`src/usdz/readTiles.ts` reads the surface back out of our own `.spz`.** It knows it by how `src/shape/tiles.ts` writes it: a change there needs one here. Splats have different sizes, there are fewer below than above, and those with opacity 251 lie face down (`FACE_DOWN`): `.spz` tilts whatever faces away from the z axis by up to 10 degrees otherwise.
- **The viewer lights our own objects** (`src/viewer/light.ts`), by changing Spark's shader text. After a Spark update `light.test.ts` says whether it still fits; if not, objects are shown unlit. How shiny an object is stands in the spare byte 15 of the `.spz` (`GLOSS_AT`), where 0 means: not ours, no light. It is one number on purpose: measured spot by spot it shows where the lamps were, not the material.
- **Splat.js is not on npm.** It is installed from a GitHub tarball pinned to a commit. Its `index.js` can also load Mediabunny (MPL-2.0) for video files; we do not use that, and the build leaves it out.
- **Nothing here can bill.** Use nothing on Cloudflare that needs a payment card.
- **On a weak signal a download gets stuck, and a new try works** (`fetchPatiently` in `src/cutout/files.ts`). The page tries for three minutes, and goes on with the model where it stopped.
- **The outline model travels packed** (`src/cutout/browser/pack.mjs`, `packed.ts`): 25.2 MB in two parts instead of 36.7, and the same file to the last bit once unpacked. The phone keeps it unpacked.
- **Nobody films before all of the page is here** (`src/tools.ts`, `src/scanTools.ts`). Until then "Scan now" shows loose dots and "Getting ready", and the camera stays off. The home page begins to fetch once its first object shows: every part, and only then the outline model, which would otherwise share a weak signal with them (7.4 s until ready at 4 Mbit/s, now 3.4). Otherwise somebody without a connection films, and only then learns that the build screen never arrived (Jasper's iPhone, 2026-12-25). `public/_headers` lets the browser keep the parts, so that the connection may go away while filming. The phone server reads those rules only when it starts.
- **Use only MIT, Apache or BSD code and weights.** Several well-known splat projects, including the original Inria 3DGS code, are non-commercial.
- **On plain, shiny sides all pictures measure depth wrongly, and alike, so agreement proves nothing there.** The smoothest shape through print and outlines votes instead (`src/shape/smoothShape.ts`), and the pictures may refuse it (`refused.ts`): without that, a white cup was filled and its wall torn. Check `plaincup` as well as `plaincase` in `bench/` after any change to either.
- **Two halves of a white object may share almost no surface,** and the right way of joining them then ranks last and scores badly until it is lined up exactly. Raising the limit (`UNFIT`) is no cure. In doubt, the outlines decide between all ways that were found (`provenByOutlines` in `src/shape/makeObject.ts`, `docs/discoveries.md`, 31).
- **Times from the Mac say little about the iPhone.** Version 33 took 28 s there for a cube that was turned several times, and 63.5 s for an earbud case. The Mac had promised 10 to 13.

## Current state (2026-12-24)

Built: guided scan with a tap on the object, which can be filmed on after it has ended (`src/capture`), storage (`src/store`), outlines (`src/cutout`), shape and paint (`src/shape`), the steps around them (`src/build`), and the viewer (`src/viewer`, `/view`). Jasper's second real scan was unusable with the old, optimising build, so building was replaced. The same pictures now give a clean cube on the Mac. **On the iPhone the old cube pictures gave a good object (13:36), in the lighter version.** Timings per picture are in `phone.log`.

Saving is built (`src/share`): a USDZ, made on the phone from the finished splat (`src/usdz`). Only Apple devices get it. The code of the dropped share links is in commit `b452427`, in `share/`. The last object stays until a newer one is finished (`src/store/lastScans.ts`). On the iPhone the cube with 91 pictures took 68 s on 2026-12-25, with nothing done ahead, because the page had lost its connection.

Keep page plus GPU memory under about 1 GB, and measure before raising anything. If a build dies, the page reloads itself and carries on with lighter settings, twice at most. Raise `BUILD_VERSION` (`src/build/version.ts`) when the build steps change; saved outlines are thrown away with it.

Before launch: remove the "Send pictures to my Mac" button, publish `cutout-files/` with the site (only the programs and the `.packed` parts, never the `.task` files: free static hosting takes no file over 25 MiB), and settle the page's addresses. Addresses such as `/`, `/scan` and `/view` assume it owns the whole site.

## Commands

- `npm run dev`: local server.
- `npm run dev:phone`: builds, then serves to Jasper's own devices through Tailscale with a real certificate, because phones only allow the camera over HTTPS. It serves the finished build because the development server can reload the page when a phone reconnects, which looks like a memory crash. The phone's build log (steps, timings, errors, no pictures) lands in `phone.log`; read it before asking Jasper what happened. Pictures that Jasper sends land in `test-scans/`. This build goes to `dist-phone/` and must never be published.
- `npm test`, `npm run build` (includes the type check).
- `node scripts/make-sample.mjs`: rebuilds the sample mug.
- `bench/`: computer-made test scans with known answers, and the scoring. See its README. Run at most two builds at a time on Jasper's Mac, and the full checks after code changes, not on a schedule (Jasper, 2026-12-26).
- `cutout-files/` is not in git: `src/cutout/browser/files.mjs` fills it.

## Where the detail lives

- `docs/design.md`: full spec for capture, compute, backend and viewer, plus known gaps, open decisions and the build order. Read it before working on any of those parts.
- `docs/roadmap.md`: the agreed decisions, the chunks, what finishes each one, and the day-by-day schedule. Read it at the start of a session.
- `docs/discoveries.md`: what was found or is done differently here, with evidence and limits, for readers from outside. Jasper wants every new one added there, technical and presentable.
- `docs/research.md`: evidence and source links, what was verified and when, and rejected options with reasons. Read it before proposing a different library, format or architecture, or when relying on a number.
- `docs/archive/2026-12-20-handoff.md`: the original handoff, kept for history. The two files above replace it.

When a decision or finding changes, update the doc that holds it, and update this file if a line here is no longer true.
