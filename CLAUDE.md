# Splat Scanner

A React web page where anyone can film an object with their phone, get a 3D Gaussian splat of it, turn it around, and save it as a file. Everything is computed in the browser, on the phone that filmed it. The only code on the hosting side adds up how many scans and objects were made.

This file is for everybody who works on the code, and for the tools they use. It holds what decides the scope, and what is easy to get wrong. How it all works is in [docs/design.md](docs/design.md): its first three sections are the place to start.

## Constraints

These decide what is in scope. A change to one of them changes the project, so it is discussed before it is built, with the options and what each gives up.

- **No cost per scan.** No cloud GPUs, no paid services, and nothing on the hosting side that could send a bill: Cloudflare's free plan stops counting when an allowance is used up, and never charges.
- **Everything from the film to the finished object runs on the person's phone.** There is no fallback to a server or another computer. If a phone struggles, the work is made lighter. So nobody's pictures leave their phone.
- **A web page, not an app.** No account, no installation. It keeps nothing outside the browser.
- **It has to work for any object.** A test object that comes out badly is a case of an error. Find the general cause and fix that, never the one object.
- **The person decides what the object is.** It may stand freely or be fixed in place, like a poster on a wall. Capture adapts to the angles that can be reached, and never requires a full circle.
- **People do not film carefully, and it has to work anyway.** They film only from above, go round once in ten seconds, blur, let the object slide out of the picture, or get a hand in the way.
- **Scanning feels like filming.** The screen guides, and asks only for what is still missing. Nobody takes single photos, opens the camera app or imports a video. The normal course is: the object on a flat surface, a slow walk around it, then flipped over to show the underside.
- **The camera is asked for once.** A second question looks suspicious. iPhones ask again after every reload, so nothing may make the page reload or break once filming has begun.
- **At most 10 seconds from the end of filming to the finished object, without losing quality.** This is the goal and not reached yet. It is why work moves into the filming itself.
- **The object has even colours and one soft light, which stays in place while it is turned.** So the light of the room is taken out of the paint, and shading is the viewer's (`src/viewer/light.ts`).
- **The download is a USDZ, for Apple devices.** Other devices scan and show the object, but do not save it. There are no share links.
- **Only MIT, Apache or BSD code and weights.** Several well-known splat projects, including the original Inria 3DGS code, are non-commercial. Eigen, inside MediaPipe, is under MPL-2.0. Whether to accept that is open (`docs/design.md`, section 11).
- **Claims from papers and the web are leads, not facts.** Use one only after proving it here, or when its evidence is solid and named.

Screens and wording are designed as a whole. A change to them is a change of its own, not something done in passing.

## Design in brief

1. **Capture** (`src/capture`): tap the object, see it lit with a border, then move the phone around it, and turn the object over to show its other sides. White dots on the object show what is done. The page keeps sharp pictures from the live camera by itself.
2. **Build** (`src/build`, `src/cutout`, `src/shape`): cut the object out of every picture (MediaPipe), find the cameras from the room (Splat.js), measure the object's surface, lay flat splats on it, small where there is print or an edge and large where it is plain, and paint them from the pictures. **Nothing is optimised or "trained"**, so call it building, in the code and on the page.
3. **View** (`src/viewer`): Spark (three.js) draws it.
4. **Save** (`src/share`, `src/usdz`): a `.usdz`, made on the phone from the finished splat.

Pictures, progress and the finished object are kept in the browser's storage (`src/store`), because a phone may throw the page away at any time. The home page's objects are drawn by a small splat renderer of its own (`src/loading`): each is only a shape with colours in `src/loading/objects`, and `make.mjs` there lays the splats on it by the same rules for all. All words of About and Privacy are in `src/about/words.ts`, and have to stay true when what they describe changes.

## Facts that are easy to get wrong

Read the part you are about to change. The longer story is usually in [docs/discoveries.md](docs/discoveries.md) or [docs/research.md](docs/research.md).

### Filming

- **The white dots on the object while filming mean "done", not "seen"** (they replaced a ring, which people did not understand). They need three pictures the build can use, so the object goes dark after every turn by hand until the phone went about 35 degrees around it. The shape under them (`src/capture/surface.ts`) is only a guess from outlines and the motion sensor, and the build never uses it. When nobody can be sure where they belong, none are shown (`lights.ts`).
- **Pictures are kept as the upright phone sees them,** with `turned` on each for how the screen showed it (`src/device/quarters.ts`, `src/capture/videoTurn.ts`). Up comes from gravity, never from the picture's top edge. The outline model has to be shown upright views. Do not trust the sign of `screen.orientation.angle`: iPhones and Android phones differ. Turning the phone while filming is only tested on the Mac so far.
- **Nothing people see while filming goes by skin colour.** That a hand is there shows in the object looking different from the same place (`src/capture/portrait.ts`, `rests.ts`). The build still uses `src/cutout/hands.ts`, which knows only some tones: on the "sloppy" test films it finds more hands of those than the other way does.
- **Nobody films before all of the page is here** (`src/tools.ts`, `src/scanTools.ts`). Until then the scan page shows loose dots and "Getting ready", and the camera stays off. The home page begins to fetch once its first object shows: every part, and only then the outline model, which would otherwise share a weak signal with them. Otherwise somebody without a connection films, and only then learns that the build screen never arrived (seen on an iPhone, 2026-12-25). `public/_headers` lets the browser keep the parts, so that the connection may go away while filming. The phone server reads those rules only when it starts.
- **"Scan now" opens the scan within the page** (`src/App.tsx`), because an iPhone only asks for motion straight from a tap, and a newly loaded page has had none. The browser's own way back out of a scan loads the page again on purpose: a scan that was going on then stays in storage. Only between the home page, About and Privacy does it stay within the page (`src/site/Site.tsx`).
- **An iPhone asks two questions before a scan: the camera, and motion and orientation.** The page opens the camera once. The second one is `askForMotion`, which is easily taken for the camera again. Without the sensor two of three real scans came out tilted, one with a torn edge, and builds used more pictures (`docs/research.md`).
- **An iPhone ends the camera when the page is hidden, and may count directions from a new zero afterwards.** This is assumed, not seen. A pause therefore gets a new camera, and the first picture after it is marked (`afterPause`), so that `sides.ts` compares looks and not directions across it, and `sensor.ts` judges cameras only by others from the same stretch. So does going on after the phone threw the page away (`wasInterrupted` in `src/store/lastScans.ts`).
- **WebXR does not exist on iOS Safari.** Use the motion sensor to know how the phone is turned. `DeviceOrientationEvent.requestPermission()` must be called from a tap.
- **Not every device can scan** (`src/device/obstacle.ts`, `src/capture/CantScan.tsx`): iPhones need iOS 26, Android a recent Chrome. Others are told so when they tap "Scan now", before any question, and the home page fetches nothing for them. A computer gets a QR code for the phone. In builds that are not the published one, opening `/scan` directly on a computer still scans, for trying things out.
- **The published site counts scans and objects** (`src/tally.ts`, `server/count.ts`): a scan once its first build begins, an object when a scan gets its first one. It sends nothing else, and the Privacy page says so: whatever more is sent has to be written there first.
- **Only one tab works at a time** (`src/device/oneTab.ts`). Whatever films, builds or deletes has to take the turn first.
- **Guessing depths with a model while filming is off** (`src/depth/trial.ts`, only with `?depth=1`). It took about 130 MB more, and one of the two scans filmed with it ended in a crash on the test iPhone (2026-12-30).

### Outlines

- **The outline model remembers what it last looked at.** After a question about something else it has to be shown the tapped picture and the last 16 again (`Follower.interrupt`), or the outlines come out differently. The same after it was shown another picture to find the object again, or it forgets parts that were hidden there, such as a mug's handle. It costs about 300 MB while open, so `Outliner.keepOpen` closes it before the shape is measured.
- **Outlines are only trimmed when that shows the object never moved** (`src/shape/positions/looseParts.ts`). A turned object loses real parts otherwise. Pictures from one spot count as one there: holding still at the end takes the same picture, with the same mistake, up to eight times.
- **The outline model travels packed** (`src/cutout/browser/pack.mjs`, `packed.ts`): 25.2 MB in two parts instead of 36.7, and the same file to the last bit once unpacked. The phone keeps it unpacked.
- **MediaPipe sends usage statistics to Google** unless `src/cutout/stayHome.ts` blocks it. Keep that, and the matching line in `public/_headers`. The one outside script that line allows is Cloudflare's Web Analytics, which counts visits.

### Cameras and joining the sides

- **Cameras come from the room, with the object left out.** So the room has to stay still. The object may be turned, or laid on its side, as often as people like. After every turn the phone has to go about 45 degrees around it: with pictures from one spot (under 30 degrees) a side has no shape of its own. It then borrows the pictures of sides with the same print, or is left out, and the label may show a step. Filming asks for that (`src/capture/coverage.ts`). Print helps (`src/shape/positions/byPrint.ts`), but not reliably enough to skip it. An object that never stops turning still fails mostly, and so does one held in the hand.
- **Splat.js can place every camera and still be wrong.** A stretch of the scan can be tens of degrees off with no error. Trust the motion-sensor check and `src/shape/cameras/mend.ts`, which compares cameras with what pairs of pictures show and places wrong ones again, not its "registered" count.
- **Splat.js writes into the features it is given.** `solveCameras` hands it copies, and `refined` goes only with the cameras it came from. Otherwise a rejected trial spoils the solve after it (a can's label ended up 163 degrees off).
- **Never set Splat.js's `uiYield`.** It silently puts cameras up to 7 degrees off.
- **Splat.js is not on npm.** It is installed from a GitHub tarball pinned to a commit. Its `index.js` can also load Mediabunny (MPL-2.0) for video files; we do not use that, and the build leaves it out.
- **Long scans are first tried with every second picture** (`src/shape/work/half.ts`), which is only safe while nobody moves the object. Around a turn every picture is added. A picture that was not used may therefore simply not have been needed (`spared`).
- **Flat things such as posters take their own path** (`src/shape/cameras/flat.ts`, `sheet.ts`), because a wall gives no depth to find cameras from.
- **Every large resting position is measured by itself, then joined** (`src/shape/positions/positions.ts`, `join.ts`). Smaller ones are added to a large one by their print (`turned.ts`). A carton may have the same print on two sides, and a matching print alone then folds one onto the other, so how things look all over decides. Joining is the step most likely to go wrong: compare against `bench/` after any change to it, with the outline model's own outlines too: true ones hid a side that was 145 degrees off. Whatever contradicts the rest afterwards, or fits as well in another way, is left out (`check.ts`, `rivals.ts`).
- **When every position was filmed from one spot, their shapes say too little to join them by.** They are laid in turn over each position that has a shape (`src/shape/joining/byHand.ts`), and only what holds for all is believed. When that is not sure, they are joined by shape as before, which was wrong in four builds of eight. Judge it by eight whole builds with other random numbers: tried on one recorded set of measurements it looked perfect, and worked in three builds of eight.
- **Sides are chosen with strict colours and accepted with shine allowed for** (`clash` and `surelyClash` in `src/shape/joining/fit.ts`). Using the tolerant count to choose as well turned a pale box by 179 degrees.
- **Two halves of a white object may share almost no surface,** and the right way of joining them then ranks last and scores badly until it is lined up exactly. Raising the limit (`UNFIT`) is no cure. In doubt, the outlines decide between all ways that were found (`provenByOutlines` in `src/shape/makeObject.ts`, `docs/discoveries.md`, 31).
- **Glimpses of the object are laid in turn, the surest first** (`src/shape/joining/inTurn.ts`). Each by itself, two of them claimed the same unknown side of a cube, and its colours were mixed. What a glimpse is good for is still judged by what was known at first: skipping those that show nothing new cost a side its only good view. All pictures of a glimpse share one position exactly (`layAsOne` in `strays.ts`). Letting each shift the object a little made wrong ways fit too well, and lost sides. A glimpse is split where the object was turned only once most of the object was filmed (`mostlyFilmed`): before that, sure and right are not the same.

### Surface and paint

- **On plain, shiny sides all pictures measure depth wrongly, and alike, so agreement proves nothing there.** The smoothest shape through print and outlines votes instead (`src/shape/surface/smoothShape.ts`), and the pictures may refuse it (`refused.ts`): without that, a white cup was filled and its wall torn. Check `plaincup` as well as `plaincase` in `bench/` after any change to either.
- **Depths are kept from the rough shape to the final one** (`stillHolds` and `OUTSIDE` in `src/shape/surface/depth.ts`), so both have to be measured with the same settings. Whatever changes how depth is measured must not make them differ.
- **The table colours the sides of an object.** Its light is taken out of each picture before they are mixed (`src/shape/paint/ground.ts`), by the colour right beside the object and by which way is up.
- **The measured surface is rounder at an edge than the object is.** Light taken out by its facing leaves a dark or bright band along the edge, so `paint.ts` uses the facings from `src/shape/paint/rims.ts`, which finds the edge in the colours.

### Viewer and file

- **The viewer lights our own objects** (`src/viewer/light.ts`), by changing Spark's shader text. After a Spark update `light.test.ts` says whether it still fits; if not, objects are shown unlit. How shiny an object is stands in the spare byte 15 of the `.spz` (`GLOSS_AT`), where 0 means: not ours, no light. It is one number on purpose: measured spot by spot it shows where the lamps were, not the material.
- **Moving reflections on shiny objects are a trial** (`src/shine.ts`, only with `?shine=1`). Whether they become part of the site is open.
- **`src/usdz/readTiles.ts` reads the surface back out of our own `.spz`.** It knows it by how `src/shape/paint/tiles.ts` writes it: a change there needs one here. Splats have different sizes, there are fewer below than above, and those with opacity 251 lie face down (`FACE_DOWN`): `.spz` tilts whatever faces away from the z axis by up to 10 degrees otherwise.

### Phones and browsers

- **iOS Safari kills a tab at roughly 2 GB,** as reported by developers, not documented by Apple. The page reloads with no error, so save progress before it is needed.
- **A page that a person opens on an iPhone may run ordinary code 13 to 34 times slower, from start to end.** Seen on the test iPhone. Once a script had reloaded the page, it never did (5 of 5). Why is not known. The outline model is not the cause. So the page measures itself when it opens and reloads once if it is slow (`src/device/pageSpeed.ts`). Judge phone timings only next to the `speed` lines in `phone.log`. The Mac and the simulator do not show this.
- **iOS Safari reports a crashed graphics chip as `destroyed`, and may give no new one until the page reloads.** Splat.js mistakes that for a normal shutdown. Keep the queue of graphics work short.
- **Safari draws nothing when a `drawImage` source rectangle reaches past the picture,** where Chrome draws the part inside. Test picture code in Safari's engine too.
- **On a weak signal a download gets stuck, and a new try works** (`fetchPatiently` in `src/cutout/files.ts`). The page tries for three minutes, and goes on with the model where it stopped.
- **iPhones do not run JavaScript in an `.html` file opened from Messages or Files,** and nothing opens a `.spz`. That is why the download is a `.usdz`.
- **Times from the Mac say little about the iPhone.** Scans that a Mac built in 10 to 13 seconds took 28 to 63 on the phone.

### Changing and measuring the build

- **Work done while filming must give the same result as doing it afterwards.** What is not ready in time, the build does itself (landmarks: `src/capture/lookAhead.ts`, outlines: `src/cutout/liveOutlines.ts`, comparing pictures: `src/shape/work/pictureWork.ts`).
- **A finished build leaves its readings, comparisons and cameras in storage** (`src/shape/work/kept.ts`), and a build with more pictures of the same scan only places the new ones among them. Whatever changes how pictures are read or matched must raise `BUILD_VERSION`.
- **One bench run says little about a small change.** Other random numbers alone still move a single set by up to 0.5 dB, and the mean of 12 sets by 0.03. A side joined wrongly now and then hides in that: build a doubtful scan 8 times with other random numbers, with and without the change. Before `src/shape/cameras/pairCheck.ts` it was 4.8 and 0.9. See `docs/research.md`, section 11.

## Rules for changes

- **Memory:** keep the page and its graphics memory under about 1 GB, and measure before raising anything.
- **`BUILD_VERSION`** (`src/build/version.ts`) goes up when the build steps change. Saved outlines are thrown away with it.
- **Trials stay out of the published build** (`import.meta.env.MODE === 'production'`): "Send pictures to my Mac", the phone log, `/loading`, `?shine=1` and `?depth=1`. Whatever is only for trying things out has to stay out in the same way, because a link could switch it on for others.
- **Quality is judged on real films of real objects,** by somebody who does not know which result is the new one. The computer-made scans in `bench/` are for finding out what went wrong, since their answers are known.
- **Every new finding, or departure from the usual way, gets an entry in `docs/discoveries.md`:** the problem, what is done instead, the evidence, what failed, and the limits.
- When a decision or finding changes, update the document that holds it, and this file if a line here is no longer true.

## Commands

- `npm run dev`: local server.
- `npm test`, `npm run build` (includes the type check).
- `npm run dev:phone`: builds, then serves to your own devices through Tailscale with a real certificate, because phones only allow the camera over HTTPS. It serves the finished build because the development server can reload the page when a phone reconnects, which looks like a memory crash. The phone's log (steps, timings, errors, no pictures) lands in `phone.log`, and pictures that are sent from the phone in `test-scans/`. This build goes to `dist-phone/` and must never be published.
- `npm run deploy`: builds the published site and sends it to Cloudflare. See [docs/publishing.md](docs/publishing.md).
- `npm run count`: how many scans were filmed and objects built on the published site, for whoever is signed in to its Cloudflare account.
- `node bench/build.mjs cube-turned`: builds a computer-made scan with the code as it is, and scores it. See the README in `bench/`. Two builds at a time are plenty for a laptop.

Not in git: `cutout-files/` (the outline models, filled by `src/cutout/browser/files.mjs`), `local/`, `test-scans/` and `bench/out/`.

## Where the detail lives

- `README.md`: for visitors. Its claims, like those in `src/about/words.ts`, have to stay true.
- `docs/design.md`: how capture, build, viewer and saving work, and why. Read it before working on any of them.
- `docs/roadmap.md`: what is left to do, and what counts as done.
- `docs/discoveries.md`: what was found or is done differently here, with evidence and limits, for readers from outside.
- `docs/research.md`: evidence and source links, what was verified and when, and rejected options with reasons. Read it before proposing a different library, format or architecture, or when relying on a number.
- `docs/publishing.md`: how the site gets online.
