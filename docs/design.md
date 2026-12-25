# Design

The current plan. Evidence and sources are in [research.md](research.md). Items marked **Gap** are problems found while reviewing the plan on 2026-12-22 that have no agreed answer yet.

## 1. User flow

Start page (carousel of example objects, Start button) → guided scan → build progress → final page with the rotatable object, Share, Download and a distraction-free fullscreen view.

Routes: `/scan`, `/s/:id` (shared object), `/view` (drag-and-drop viewer; the file stays local).

## 2. Capture

Face ID shows a ring that fills only when an angle has been captured well, so the user always knows what is missing. The scan works the same way.

1. **Start tap** requests camera and motion permission together. iOS requires a user gesture for motion.
2. **Tap the object.** The picture freezes, the object lights up with a border and the rest goes dark. Another tap adds a missing part, takes a lit part off, or picks another object. "Scan this" starts filming with that picture as the first one, "Something else" goes back to the live camera. If the outline model is not ready within 6 seconds, filming starts without this step and the object is outlined as soon as the model is there.
   - EdgeTAM is the preferred model and has browser-ready ONNX exports of about 14–65 MB. SAM 2.1-tiny's export is about 190 MB. Running either on WebGPU in iOS Safari risks killing the tab (research.md section 4), so test it before relying on it.
3. **Walk around the object.** 24 ticks. Relative yaw from the gyroscope gives position on the ring; pitch gives height. Use integrated yaw, not the compass, which is noisy indoors. Drift over about 90 seconds is acceptable.
4. **A tick fills only on a good frame:** mask centred and covering about 30–70% of the frame, sharp (e.g. Laplacian variance), well exposed, phone steady (low gyro rate). Keep the best 1–2 frames per tick. Empty ticks pulse. Hints: "closer", "slower", "keep going left", "tilt down".
5. **Second ring from higher up.** An optional top-down pass follows. No underside pass in v1: show the captured hemisphere on a pedestal with a contact shadow, and never invent geometry that was not scanned.
6. **Calibration check.** Solve poses right after capture, while the object is still in place. Ring segments whose frames failed to register reopen ("one more look at the back"), and only those are recaptured. A cheaper pre-check is feature matches between neighbouring keyframes.

The object is best left still while the user moves, because the cameras are found from the room. Whoever turns it has to move the phone 45 degrees or so around it after every turn. A printed box that was turned in steps of 30 to 45 degrees in front of a phone that stayed put lost a side in two of three builds. A turntable that never stops, or a hand-held object, mostly still breaks it.

**Review findings, 2026-12-22.** These change the steps above.
- **Pick frames by image movement, not by tick:** the sharpest frame each time the picture shifts about 10% of its width, up to about 100. In Splat.js's tests on a close phone orbit, 20% spacing registered 27 of 96 frames and 10% registered 176 of 181. The guide only shows progress.
- **Grab frames from the live camera** instead of recording and decoding a video. This also avoids Mediabunny, which is MPL-2.0.
- **Partial arcs:** progress grows left and right from where the user starts. If one side stops growing or the user turns back, treat that as the limit. If the ends meet, it is a full circle.
- **Do not use raw `alpha`.** With the phone tilted 80° and 5° of hand roll it is off by about 27°. Rebuild the rotation from all three angles and use the camera's forward direction on the floor plane, which had no error in the same calculation.
- **Turning on the spot looks like progress** but gives no depth. Hint "step sideways, don't turn".
- **Focal length:** live frames carry none. 0.8 of the longer side is passed as `focalPrior` and corrected from the pictures (Jasper's iPhone came out at about 0.75). Use the single wide camera and check that iOS does not switch lenses up close.
- **Recapturing only weak segments** needs a full second solve in Splat.js, so leave it out of v1 and offer a rescan.
- **Will fail whatever the guide does:** blank surfaces in blank surroundings, mirrors, clear glass, chrome, anything moving, very dark rooms, anything seen from one spot only. Detect early and say why.

**Built (2026-12-24), in `src/capture`:**
- The person taps the object in the live picture, then films around it, above and lower down, and turns it or lays it on its side to show the rest. A ring shows which directions still need filming.
- `sides.ts` works out which side of the object every picture shows, whether the person walked or the object was turned. It compares landmarks and small colour patches with earlier pictures, in the worker that finds the landmarks. A big turn hides its own size, so it counts as a guess. Outlines come a picture or two later and correct where it believes the object is.
- `portrait.ts` keeps what the object looks like in every picture, made with its outline. `rests.ts` compares those. When the object looks different though the phone hardly moved, it is being turned or covered, and those pictures do not count. When it looks the same from picture to picture again, it was put down. If it then looks as it did before from the same place, it was turned back, and shows nothing new. This works for any skin, glove or sleeve, because it never looks at those. In films with hands in 16 tones and gloves it found nearly every one while an object was turned. It cannot see a hand that holds on without moving from the first picture to the last. Something open and finely patterned, like the test basket, looks so different from step to step that it is sometimes taken for turned while people only walk.
- `coverage.ts` decides what is missing and when the scan ends by itself. It never ends without having said so on screen, and people then get 15 seconds to show the underside or another side. It ends when:
  - the phone went all the way round while the object lay still, or
  - the object was turned and at least 270 degrees of it were filmed. A resting position counts only with 5 clear pictures over 35 degrees, because the build cannot use less: with 15 degrees after every turn it used about half of the pictures at best, with 30 it depended on the object, with 45 it used nearly all. Or
  - both ends of what can be reached were gone over twice, or 50 degrees of a poster, and the phone is held still.
  It never ends on a guess, while something moves at the object, while the object is not in the picture, or before 20 pictures.
  Whoever still walks after a whole round gets twice the time, because they may be on their way to the underside.
- While the phone stays put, every new way the object lies is filmed at once, though nothing moves: a picture every 0.35 seconds until there are 5, and the scan does not end before that (`pace` in `coverage.ts`). Whoever moves the phone gets their pictures from that. It is not settled whether these extra pictures make it harder for the build to join the ways it lay: on two test films it lost a side more often with them, but both films also go either way without. A real scan on the iPhone showed why: the person paused 1.5 to 5 seconds after every turn, and each pause gave only 2 to 4 clear pictures, because nothing moved.
- While a hand turns the object in front of a still phone, a picture is due whenever the object has moved by 4% of the picture's width, or after 0.6 seconds, but at most five times a second (`framePicker.ts`). With only the 0.6 seconds, a bottle turned by 45 degrees between two pictures.
- A picture that is much less sharp than the ones just before was taken while the phone swung round, and says nothing about whether the object was touched (`SMEARED` in `rests.ts`).
- Someone who turns the object and films it from one spot is asked, after every turn, to move the phone part of the way around it. Without that the scan goes on, and they can tap Finish.
- The page names missing sides only while it knows them. An object that looks the same from several sides, and is turned out of sight, cannot be told from one that nobody touched. Such a scan does not end by itself, and the page points to Finish.
- Messages are short, and `steady.ts` keeps every one up long enough to read its length. `lookAhead.ts` goes on by the phone's direction if its worker is silent for 15 seconds.
- At most 130 pictures are kept. As they run low, they are taken further apart, so that the sides still missing fit (`sparing` in `coverage.ts`). They are also taken further apart where an earlier pass covered the same direction and height, but not when something moves at the object.
- A picture is kept when the view slides 10% of its width **or the phone turns 6 degrees**. Sliding alone missed up to 30 degrees at a time around a centred object, because near and far things slide opposite ways.
- Every picture is saved with the phone's own reading of how it was turned (`src/capture/motion.ts`). If the person refuses the motion permission, the scan still works, without the turn trigger and the check in section 3.
- The outline is shown as soon as the build starts. Tapping it adds a missing part or removes something extra. A tap that would lose the object, or take the table along, is refused, and nothing already built is thrown away until a new outline has been accepted.
- What an accepted correction reuses: the pictures and landmarks always, and the open outline model as long as the build has not reached the shape. The outlines, cameras and shape are made again, because they depend on what the object is. The finished object stays until the new one is saved, and "Back to the last object" returns to it. A tap in a later picture also becomes the start for the outlines when the person films more.

**Flat subjects** have a path of their own, see section 3.

**Gap: plain backgrounds.** A plain object on a plain table gives the solver little to match. Detect this early and tell the user, for example to put a newspaper under the object.

## 3. On-device compute

**The finished object is not optimised the usual splatting way.** The shape is measured from the pictures, flat splats are laid on it like roof tiles, and they are painted from the pictures. The first version did optimise, with Splat.js. On a real scan it gave fog and spikes, because nothing told it where the surface was, and it could not use pictures from before and after the object was turned. Splat.js still works out where the camera was.

Each step runs in a worker that is ended afterwards, because iPhones otherwise keep its memory. Up to three helper workers (`helpers.ts`) cut out the pictures, try ways to join, and compare pictures while the cameras are being found. The outcome does not depend on how many there are.

1. **Outline** (`src/cutout`). EdgeTAM follows the tapped object through all pictures. Browsers that cannot run it get MagicTouch, which outlines each picture by itself. Both run through Google's MediaPipe. `stayHome.ts` blocks the usage statistics that MediaPipe would send to Google.
   - A tap is asked about twice, close up and in the whole picture (`wholeObject.ts`), because close up the model stops at a part: a tissue box without its paper, a key without its loop. The larger answer counts when it holds the smaller one and the model is as sure of it, with both asked for in a view that fits them.
   - When the view cuts the object off, it is moved. A sudden jump in size is believed when the model says the same after it was shown the last good picture again.
   - The model leaves a straw out when asked for the whole object, but often shows it in one of its answers to larger boxes. `src/cutout/strand.ts` looks for that among the answers there already are, and only then asks two to four more questions. A cable gets just as sure an answer, so it is told apart by how it lies: a straw hangs on by one narrow end, its other end is far from the object, and it does not run on to the edge of the picture.
   - An object with parts as thin as a straw gets a second, closer look, from the first picture that shows such a part (`Follower.closer`). Its outline is that look, with the thin parts of the first one. Taking all of both closed the openings of handles. What the print is read from leaves thin parts out (`src/shape/body.ts`), because they made everything else on it look smaller. For the same reason the pictures of an object with a straw are cut out larger, and it gets more splats per cube (`Shot.stretch`). The straw itself is only two or three cubes wide, so it stays a little bumpy.
   - An object that is thin all over, such as the frame of glasses, has its own follower (`followThin.ts`): it looks twice at every picture, roughly and then close up. Only an outline that is sure and whole is something to go on from. With any doubt the model is shown the tapped picture again. Those outlines are made one pixel thicker.
2. **Is it one flat sheet?** (`src/shape/flat.ts`). Any two pictures of a flat thing are stretched copies of each other. If at least 70% of the pictures fit one sheet, the poster is straightened and painted directly (`sheet.ts`), without cameras or graphics chip. A back that was filmed too is not shown, and the page says so.
3. **Cameras** (`cameras.ts`). Found from the room, with the object left out, so turning the object does not matter. If the room says too little, once more with the object included. Splat.js is changed while building the site (`solverFixes.ts`): two settings for phone scans, brightness as whole numbers instead of fractions, and our own matching (`match.ts`) and fine-tuning of the cameras (`adjust.ts`), which do the same steps faster. The fine-tuning also takes bolder steps and stops sooner, for 40% less work and the same cameras within 0.002 degrees, on eight real scans. Splat.js adds one picture after the other, and one wrong step takes the next ones along. So `mend.ts` compares each camera with what the pictures show in pairs, places the wrong and the missing ones again from points that the right ones see, and keeps the outcome only if more matches agree. Cameras that disagree with the motion sensor are dropped. They are only compared with others from between the same two pauses, because the phone may count from a new zero after each.
4. **Resting positions** (`positions.ts`). The scan is split where the object was turned. Pictures with a hand on the object are left out. Blurred pictures share too few details to show that the object lay still, so groups whose outlines fit together become one: turning something always moves it a little as well. How well they have to fit goes by how ragged the outlines of this scan are. On chrome and glass the details are reflections that slide, so how often details agree between neighbouring pictures sets how much they count. A picture whose outline contradicts its group is taken out, for instance when somebody turned the object over and filmed the other side for only a moment.
   - **By the print** (`turned.ts`, `byPrint.ts`). Groups with the same print are put together, one after another, starting with the surest. Before two are joined, the surroundings of many points are compared in all their pictures. The front of a carton that lies on its back differs in the same places in every picture, and is refused. Pictures taken from nearly the same spot repeat each other, so what they say about a place is not simply added up: several weak doubts once outvoted the right way, and the back of the real juice box was left open. Groups of 5 pictures and more stay positions of their own, but with a known turn, so nothing has to be tried in step 6. Smaller ones and single pictures are added to the one that shows most of the same.
   - It is only used when it brings more pictures together than the room alone. Plain things find nothing here, and go on as before.
   - When less than half of the pictures can be used, cameras are looked for from the object alone, then checked the same way.
5. **Shape of each position** (`depth.ts` on the graphics chip, then `surface.ts`). Depth is often wrong on plain or shiny areas and then cuts into the object. So in the final surface, wherever an outline is not filled, it is put back. Close to the outline, where one picture may be a pixel or two off, six must agree, and the surface is pushed out gently. Narrow pits are closed. Highlights only ever look farther away than they are, so in the final surface a picture that is plain at a place counts for less when it says "empty" there. Wider holes get a lid, and the pictures decide (`hollows.ts`): over a bored hole they agree about what is on the lid, over a real hollow such as the inside of a cup they do not. What is left of the dents is ironed out in the final surface (`iron.ts`): every part moves to where its surroundings that face the same way say it should be, and to the outlines that see it from the side, but only as far as the pictures still agree about the print on it (`agree.ts`). Edges stay. So do strands such as a shoelace, which ironing would take away.
6. **Joining** (`join.ts`, `fit.ts`). Tries many ways to fit the positions together, by shape, colour and pattern, unless the print already told. One that does not fit is left out, and the page says a side is missing. Then the fit is made exact in four steps:
   - by the outlines alone (`touching.ts`). A plane through two cameras that just touches the object must touch its outline in both pictures. This needs no surface, so mistakes in the surface cannot spread.
   - by the print (`spin.ts`), only when the outlines leave a turn open, as with a round can.
   - by details that show in several positions (`details.ts`), only for what the outlines are unsure of.
   - by the paint (`byPaint.ts`), only when the outlines within a position fit each other worse than 0.4% of the object's reach. The rough painted shape of every position is laid over a few small pictures of the others and moved until it fits. Tint counts more than brightness, and the average of every small patch is taken out, because the light changes when the object is turned. The outlines hold against it, but the more ragged they are, the less they count. If the paint does not fit at least 2% better afterwards, nothing is moved.

   When two clearly different ways fit about equally well, both are lined up exactly before one is chosen. When the best one then contradicts itself, all are lined up, and the one that fits best is taken.
   Then the result is checked. A position whose outlines or surface contradict most of the others is left out (`check.ts`). Outlines cannot tell the front of a box from its back, or how far a can is turned, so those rivals are tried as well (`rivals.ts`): a box on its other sides, by shape, colour and pattern, and a round thing at every turn, by its label unrolled. A better one is taken. When two are about as good, the position is left out, unless the thing is plain and looks the same either way. The page says that a side is missing only when some side is unseen in the pictures that were used, or thin parts are missing (`missing.ts`).
7. **Final surface and paint** (`makeObject.ts`, `paint.ts`, `gaps.ts`, `tiles.ts`). All pictures together. The surface is already measured while the helpers still look where the left-out pictures belong, as if none did (`betting.ts`). If one is used after all, it is measured again with it, so the outcome is the same. The light of the pictures is matched by which way a surface faces, then by place in the picture. The side it stood on gets one plain colour, a shadow of the colours around it, and only where it faces down, so that it does not show from the side. A whole side that nobody filmed is closed too, as the outlines leave it, and the colours around it fade into one calm, darker colour. Something filmed only from the front ends just behind the last place that was filmed (`back.ts`), because its outlines leave a deep wedge there.

**While filming,** landmarks are already found in every picture (`lookAhead.ts`) and kept with the scan. That is about 10 of the 64 seconds the cube took on the iPhone. What is not ready when filming ends, the build does itself, with the same outcome.

Outlines are made while filming too (`src/cutout/liveOutlines.ts`), one picture at a time and in order, each saved as soon as it is there. The follower never looks ahead, so they are the same as outlines made afterwards. The border on the live picture comes from the last outline, moved to where its colours are now (`src/capture/spot.ts`), and is hidden while they are not found. When the outlines jump in size, lose the object or keep touching the picture's edge, the page says what to do (`src/capture/doubt.ts`). If the page dies while filming, the next scan films without the model.

As soon as a picture's outline is there, a worker (`src/build/solveAhead.ts`, `src/shape/pictureWork.ts`) reads the picture's details and compares them with every earlier picture. That worker then finds the cameras. A picture's details take about 1.6 MB there. A worker that gives no answer for 20 seconds is replaced, or its work is left to the build (`src/shape/patience.ts`). Another tap gives other outlines, and then all of this is thrown away and done again. Which matches one motion of the camera explains is checked ahead too, with random numbers that depend only on the two pictures (`pairCheck.ts`): Splat.js takes them from the pair's place in the full list, which is not known yet. Our check also fine-tunes its guesses, so the outcome hardly depends on those numbers any more. When a scan of up to 40 pictures has probably ended, that worker finds the cameras already, while the page waits to be sure (`rehearsal.ts`). If another picture comes, that is thrown away and done again.

**When filming is interrupted** (page hidden, camera taken by something else, phone turned sideways) the scan pauses (`ScanSession.pause`). "Continue" gets a new camera of the same picture size and films on in the same scan. The outline model is closed meanwhile, and goes on from the last outlines. Time stands still during a pause. If the phone threw the page away, the first screen offers "Continue last scan", which shows the guide all earlier pictures again.

**A scan that has ended can be filmed on.** It ends by itself, and that is sometimes too soon. "Film more" is offered with the finished object, after a failed build and while building.
- The camera opens in the same scan, and all its pictures, outlines and landmarks are kept. The new pictures count as after a pause. The guide is shown the earlier pictures again, as they were filmed, and the object is lit up from its last outlines.
- The first message asks for what the build missed (`Lack` in `guidance.ts`).
- The scan does not end by itself until four new sides were shown (`MORE` in `coverage.ts`), and then only after 15 seconds of holding still. The button says "Back" until there is a new picture, then "Finish".
- Nothing is written before a new picture is. The object belongs to the number of pictures it was made from (`isCurrent` in `version.ts`), so without new ones it is simply shown again. With new ones everything after the outlines and landmarks is made again.
- The object from before stays until the new one is saved. If the new one uses fewer pictures, the page says that it came out worse and offers "Back to the last object".
- There has to be room for 10 more pictures, so it is not offered above 120. The page says why.
- On the Mac the outcome was the same, byte for byte, as building the same pictures again with a pause at that place. Without the pause it differs slightly, because the outlines after a pause go on from the last 16 pictures only (1 to 3% of the outline's area in those pictures, and 1 of 33 pictures more or less used).

**Which scans stay on the phone** (`src/store/lastScans.ts`): the newest, the newest with enough pictures to build, and the last finished object. Once a new object is saved, the others go. When space runs out, they go as soon as the new scan has 20 pictures. A scan that ends with fewer is deleted.

**One tab at a time** films, builds or deletes (`src/oneTab.ts`, with the browser's Web Locks). The other one says so.

**A slow page reloads itself when it opens,** before anything is shown (`pageSpeed.ts`). If it is still slow once the outlines are saved, it reloads there and carries on, with the same screen (`handover.ts`), because a visible reload scares people.

**When a build dies,** the page reloads itself and carries on from the last saved step with lighter settings (`restart.ts`), twice at most, then offers "Try again". Safari gives no new graphics until the page is reloaded. A failed download is not a crash: it shows "Check your connection" and keeps the normal settings. Results saved by an older version of these steps are built again from their pictures (`src/build/version.ts`).

**Known limits:**
- An object that never stops turning in front of a still phone: no object, or a very partial one, from the test scans of that kind (`spun`). A new side turns up faster than there are points on it to go by.
- Print can be tied together only in pieces. If the pieces then fit in two ways about equally well, all but the largest are left out, and the page says a side is missing (a can, 12 of 39 pictures).
- The table shows between the wires of a basket, because the model's outlines have no holes that small. Glasses came out whole in one of three computer-made scans, and as the front of the frame in the other two. One real pair came out right in nearly all pictures of one film. Computer-made glasses with gold hinges still lose their arms.
- A resting position with fewer than 5 pictures is not used, so turning the object often with few pictures in between leaves a side out. The page says so.
- When the print does not tie the two positions of a carton together, its back is folded onto its front, which has the same print, and fits better there than where it belongs. A whole side is then closed with a plain colour and the page says that one is missing, but the object is wrong. The real juice box did this in every live scan until build version 18. Since then 4 of 4 live scans on the Mac came out whole. Of 99 versions of that scan with one picture taken out, 89 were joined rightly, 10 stayed apart and none was joined wrongly.
- A position can still be joined the wrong way without a warning if the outlines allow it and it is neither one of a box's sides nor a turn around a round thing's axis, such as a sixth of a turn of something six-sided. No test scan shows this.
- Shiny, plain things such as a teapot get smudged paint near the base. Parts under an overhang, such as a cap's brim, are filled up to the outlines and get the paint of what is behind them.
- The middle of a cup's floor, which no picture shows, keeps a heap. Emptying what lies between two seen empty places bored through the floor of the test mug.
- Low steps, such as the rim of a shoe's sole, come out softer than they are. Where two colours meet at an edge, the line is slightly jagged close up. Tried without any gain in the scores: painting each side of an edge only from the pictures that look squarely at it, evening out the line afterwards, and trusting blurred pictures less.
- Between two feet that stand close together the underside is closed, because no picture shows the gap from below.
- Measured in Safari's engine told to tidy up as on a phone with 3 GB: page plus graphics take at most about 1.1 GB, for a moment after the first tap and at the end of the largest scan (127 pictures), and 0.95 GB in between for a normal one of 40. All of that is while filming, when the outline model runs. Building stays under 0.9 GB. See research section 11 for how. Filming more of a finished object took 1.16 to 1.22 GB in three runs with 33 pictures, next to 1.10 to 1.28 for the first filming in the same runs. That is above the goal of 1 GB. Building came to between 0.91 and 1.04 there.
- A side seen only at a slant keeps the light of the room in its colours.
- The first scan downloads about 55 MB of outline models and the program that runs them, less when compressed. They stay on the phone.

**Weak or unsupported devices:** on Start, check WebGPU and the adapter limits (and `navigator.deviceMemory` where it exists). If the phone cannot do it, say so before the scan starts, not after. On a computer, say to open the page on a phone.

## 4. Viewer and formats

- **Viewer:** Spark (MIT, three.js, WebGL2, fits react-three-fiber). Cap device pixel ratio at about 2. PlayCanvas is the alternative.
- **Delivery and download format:** `.spz`, about 10× smaller than `.ply`. Splat.js exports `.ply`; Spark can write `.spz`, so a separate Niantic WASM build may not be needed.
- **SPZ version:** write v3. Spark reads v4 from 2.4.0, but older readers elsewhere do not.
- **Optional advanced download:** `.ply` (lossless, about 240 MB per million splats).

**Gap: the downloaded file.** Someone who receives a `.spz` by text cannot open it by tapping; they need `/view`. A self-contained `.html` viewer does not solve this: iPhones do not run its scripts from Messages or Files. So Save also makes a video (section 5). A splat inside a `.usdz` file might open on tap; that needs one check on a real iPhone.

**Orientation and scale:** the finished file is upright on the table it stood on, centred, and scaled to one standard size.

**Files from other people** are checked before opening (`src/viewer/checkFile.ts`), because a tiny crafted file can unpack to gigabytes. `public/_headers` limits what the pages may load to our own site. It applies to every page of the site it is published with, so inside the personal site it has to be narrowed to these pages.

## 5. Save and share

**Save** (`src/share`): "Save or share" on the finished object and on `/view`. It offers the 3D file (`.spz`) and a video of one full turn: six seconds, 720 by 720, filmed from the viewer itself. Phones open the share sheet only straight from a tap, so the video and the link are made first and then offered in a second button. Safari and Chrome make an mp4 that plays everywhere. A browser that can only make webm says that not every phone plays it, and one that can make neither says so.

**Share:** the phone uploads the `.spz` and a 1200 by 1200 JPEG of the first view to a Cloudflare Worker (`share/worker`), which keeps them in Workers KV for seven days. KV and not R2, because KV needs no payment card and so can never bill (Jasper, 2026-12-25; roadmap.md, D5). How to put it online: `share/README.md`.

- The Worker has an address of its own and also serves the page behind the link, so the page host may change. The only ties are two settings: the page knows the Worker's address (`VITE_SHARE_URL`), and the Worker the page's (`PAGES`). Without the first, the page offers no links.
- An id is the time of sharing plus the hash of a random secret that stays in the sharer's browser. So nobody can guess a link or write over someone else's, the secret alone proves who may delete, and trying again after a lost answer gives the same link. The same object gives the same link while it lives.
- `/s/<id>` is complete before any script runs: `og:image` and the rest are in it for every visitor, and the picture shows at once, in the place and size where the viewer then draws the object. Parts that stick out, such as a straw, make the picture show more (`FITS` in `src/viewer/framing.ts`).
- There are no names or texts from people anywhere, so there is nothing to put a script in.

**What fits in the free plan.** Sources and dates are in research.md, section 5.

| Cloudflare's free limit | Our own, reached first | When it is reached |
|---|---|---|
| 1 GB stored | 900 MB, objects up to 8 MB | "There is no room for more links right now" |
| 1,000 writes a day | 100 objects a day, of 2 writes each | "Today's limit for all links together is reached" |
| 1,000 lists a day | one for each upload | "Links cannot be made right now", until midnight UTC |
| 100,000 reads a day | none. Opening a link takes 3 reads, so about 33,000 openings | "This cannot be opened right now" |
| 100,000 requests to Workers a day | none. Opening a link takes 3 as well | Cloudflare's own error page, which we cannot change |

Finished objects have 3 to 5 MB, so about 200 to 280 fit at once. If every link lives its full week, that is about 30 to 40 new ones a day. The 100 are for single busy days. These allowances belong to the whole Cloudflare account and are shared with any other Workers on it.

**What the limits cannot promise.** KV has no safe counters. So each upload lists what is stored and counts that, which also notices what has expired. The list can be a minute behind, so many uploads within one minute can go over a limit. Then Cloudflare's own limit stops them, with an error and not a bill. One address may share 20 objects a day, because mobile carriers put many people behind one. Someone with many addresses can still use up a day, or in the worst case fill the storage for a week. Turnstile is built in for that, and off until its keys are set.

**Checks on uploads:** the size, while reading. The origin, which stops other websites and not programs. The JPEG's headers. The `.spz`'s header, and that it unpacks to exactly the size that its number of splats needs. It is not unpacked in full, because the free plan gives 10 ms of computing per request. The page that shows it checks the whole file again (`checkFile.ts`).

**Privacy:** nothing is logged. With each object the Worker keeps a code made from the sharer's address, the day and the admin secret, to count by. It changes every day and cannot be turned back without the secret.

**Known limits:**
- A deleted object can be seen for up to about a minute more, in places where it was just opened. A new link may take as long to reach places where someone opened it too early. That page says so and tries again by itself.
- Deleting works only in the browser that shared, while it keeps its data. Safari may throw that away after a week without a visit.
- Reports have to be looked up. Nothing tells Jasper about them.
- Not tried on Cloudflare itself. Whether an upload stays under 10 ms of computing is not known: it took about 4 to 6 ms on the Mac, with peaks above 10.

## 6. No fallback

All compute between the scan and the finished splat happens on the user's phone (Jasper, 2026-12-23). The laptop-browser and home-GPU options are dropped; the home-GPU design is in `docs/archive/2026-12-20-handoff.md`.

## 7. Open decisions

- [ ] Final link lifetime. Built as seven days, Jasper's working number (`LIFETIME` in `share/worker/ids.ts`).
- [ ] What does "good enough" quality from an iPhone 17 look like?

From Jasper, 2026-12-22: the site is on Cloudflare today and may move to Vercel or elsewhere, so keep the share backend independent of the page host.

- [ ] MediaPipe contains a maths library (Eigen) under MPL-2.0, which the "only MIT, Apache or BSD" rule does not allow. Accept it with its notice, or drop MediaPipe?
- [ ] Where the outline models are served from. One file is 35 MB, over the 25 MB that Cloudflare's free static hosting allows per file.

## 8. Build order

See [roadmap.md](roadmap.md).
