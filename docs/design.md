# How Splat Scanner works

This is the place to start before changing the code. Sections 1 to 3 explain the idea, the words, and the path that one scan takes through the code. The rest goes through each part in detail: read the one you are about to work on.

Why things are done this way, with evidence, is in [discoveries.md](discoveries.md). Sources, measurements and rejected options are in [research.md](research.md), and what is left to do is in [roadmap.md](roadmap.md). The rules that every change has to keep are in [CLAUDE.md](../CLAUDE.md).

**Contents:** [1 The idea](#1-the-idea) · [2 Words](#2-words-used-here) · [3 One scan through the code](#3-one-scan-through-the-code) · [4 Screens](#4-screens) · [5 Capture](#5-capture) · [6 Building the object](#6-building-the-object) · [7 Storage and interruptions](#7-storage-and-interruptions) · [8 Viewer](#8-viewer) · [9 Saving](#9-saving) · [10 Known limits](#10-known-limits) · [11 Decisions](#11-decisions)

## 1. The idea

Someone films an object with their phone, and a moment later turns a 3D copy of it on the same screen. No picture is uploaded: a web page does all of the work on the phone.

The copy is a **Gaussian splat**, a cloud of small, soft, coloured discs. The usual way to make one starts with loose discs and adjusts them thousands of times until they look like the pictures. The first version of this project did that. On a real scan it gave fog and spikes, because nothing told it where the surface was, and it could not use pictures from before and after the object was turned.

So this one works like a tiler instead. It first **measures the shape** of the object from the pictures, then **lays flat discs on it** like roof tiles, and **paints** them from the pictures. Nothing is adjusted afterwards.

Three things shape nearly every decision:

- **The object may be turned over while it is filmed,** or its underside would always be missing. So the page has to find out by itself when the object moved, measure it separately for each way it lay, and put those parts together again. This is the hardest step, and the one most likely to go wrong.
- **A phone has little memory, and gives no warning.** Safari ends a page at about 2 GB. So every step saves what it has, and can go on from there.
- **People wait at the end.** So whatever can be worked out while somebody still films is worked out then, in a way that gives the same result as doing it afterwards.

## 2. Words used here

| Word | Means |
|---|---|
| **Splat** | One soft disc, or the whole object made of them |
| **Scan** | Everything kept from one filming: up to 130 pictures, and how the phone was turned for each |
| **Outline** | Which pixels of a picture show the object. Also called its mask |
| **Outline model** | The neural network that makes outlines (EdgeTAM, run by Google's MediaPipe) |
| **Camera** | Where the phone was for one picture, and which way it looked. To *solve* is to find all of them |
| **Room** | Everything in the pictures that is not the object. The cameras are found from it |
| **Position** | One way the object lay, with all pictures of it. Turning the object begins a new one |
| **Side** | What one position shows. *Joining* puts the sides together into one object |
| **Glimpse**, or **moment** | A few pictures of the object in a position too short to measure by itself |
| **Print** | Anything on the surface that can be recognised again: letters, a pattern, scratches |
| **Landmarks**, **details**, **features** | Single points in a picture that can be found again in another one |
| **Tiles** | The flat splats as they lie on the surface |
| **Cubes** | The cells of the grid, 128 along each side, in which the shape is measured |
| **Reach** | How far the object extends from its middle. Distances are given as shares of it, because its real size is not known |

## 3. One scan through the code

| | Step | Where |
|---|---|---|
| 1 | The home page fetches all parts of the page and the outline model, before anybody can start | `src/site/HomePage.tsx`, `src/tools.ts`, `src/scanTools.ts` |
| 2 | "Scan now" opens the guide within the same page. Its last tap asks for the motion sensor, and the camera follows | `src/App.tsx`, `src/guide`, `src/device/permissions.ts` |
| 3 | The person taps the object, and its outline lights up | `src/capture/ScanPage.tsx`, `src/cutout/outliner.ts` |
| 4 | Filming. Sharp pictures are chosen and saved, and the screen says what is missing | `src/capture/scanSession.ts`, with `framePicker.ts`, `coverage.ts`, `guidance.ts` |
| 5 | Meanwhile outlines are made, pictures are compared and, near the end, the cameras are found | `src/cutout/liveOutlines.ts`, `src/build/solveAhead.ts` |
| 6 | "Done". The build goes on from there, step by step | `src/build/BuildScreen.tsx`, `buildScan.ts` |
| 7 | In a worker: cameras, positions, shape, joining, paint | `src/build/object.worker.ts`, `src/shape/fromScan.ts`, `src/shape/makeObject.ts` |
| 8 | The finished object is saved as `.spz` and shown | `src/shape/spz.ts`, `src/viewer` |
| 9 | "Save" gives a `.usdz` | `src/share`, `src/usdz` |

`src/shape` is the heart of it, and has a folder for each part of the work:

| Folder | Holds |
|---|---|
| `cameras/` | Finding the cameras with Splat.js, checking them, and repairing wrong ones |
| `positions/` | Finding out when the object was turned, and which pictures belong together |
| `surface/` | Measuring depth on the graphics chip, and turning it into a closed surface |
| `joining/` | Putting the sides together, and checking that against other ways |
| `paint/` | Colours, light, and laying the tiles |
| `work/` | Doing things early, in parallel or in halves without changing the result |

**To try things out,** run `npm run dev` and open `/scan` on a computer with a camera. That works in every build but the published one. For working on `src/shape` without a camera, `node bench/build.mjs cube-turned` builds a computer-made scan with the code as it is and scores it ([bench](../bench/README.md)). Tests stand next to the file they test.

## 4. Screens

Home page → three drawings that say how to scan (`src/guide`) → filming → the object comes together from dots while it is built → the finished object, with "New scan" and "Save". The cross while filming leads to the home page, also after "New scan": the last object stays in storage, and the menu has it.

The addresses are `/`, `/scan`, `/about` and `/privacy`, and `/loading` in every build but the published one (the objects of the home page, for designing them). They start wherever Vite's `base` says, so every address goes through `src/address.ts`.

- **The home page** (`src/site/HomePage.tsx`) shows an object that builds itself, the title and "Scan now". Further down, scrolling builds a cube, and a short text leads to About. On a device that cannot scan, "Scan now" says why. On a computer it gives a QR code that comes together from dots (`src/capture/DotCode.tsx`).
- **Going between the home page, About and Privacy** (`src/site/Site.tsx`) does not load the page again, so nothing flashes, and going back returns to where somebody had scrolled. The home page stays in the document, hidden, or its objects would be fetched and unpacked again. Links between these three are a `PageLink`, which is still a real link for a new tab. "Open last object" does load the page, because only then does `/scan` show what was there before.
- **The menu** (`src/site/SiteFrame.tsx`) is the same on the home page, About and Privacy. "Open last object" is only in it when opening `/scan` would show a finished object (`lastObject`). A dot on the menu's icon, and the same one beside that line, says that it is there. It goes once the object was opened from the menu (`src/site/opened.ts`), and comes back with the next one. Seeing the object at the end of its build does not count, since somebody who leaves then has yet to learn where to find it again.
- **About and Privacy** (`src/about`) take all their words from `words.ts`. They say how the page works and what it keeps, so they change together with that.
- **Before the camera is asked for** (`src/tools.ts`), every part of the page has to be here and the outline model on its way. Until then the scan page shows loose dots and "Getting ready". If something does not arrive, the page says so and offers to load itself again, since Safari does not fetch a failed part a second time. `public/_headers` lets the browser keep all parts, so a connection that goes away while filming does no harm.
- **After a scan that was not finished,** "Scan now" on the home page always begins a new one. Only when the phone itself loads the scan page again, or it is opened at `/scan`, does it offer to go on with the old one.
- **The finished object** is shown without any text, also when a side is missing.

## 5. Capture

In `src/capture`. Scanning is meant to feel like enrolling a face on a phone: people move, and the screen shows what is done and asks for what is missing. They never take single photos.

1. **Permissions.** The guide's last tap asks for the motion sensor, because an iPhone only allows that straight from a tap. The camera is asked for right after, once every part of the page is here. A later scan asks for both from the tap (`src/device/permissions.ts`). If somebody refuses the sensor, the scan still works, with less to check itself by.
2. **Tap the object.** The picture freezes, the object lights up with a border, and the rest goes dark. Another tap adds a missing part, takes a lit part off, or picks another object. "Scan this" starts filming, with that picture as the first one.
3. **Move around it.** White dots appear on the object wherever enough has been filmed. Where there are none, something is missing.
4. **Flip it.** After the first round the page asks for the object to be turned over, and shows its underside the same way.
5. **Done.** When nothing new is to be expected, the page offers "Done", and goes on filming until somebody taps it.

The object is best left still while the person moves, because the cameras are found from the room. Whoever turns it has to move the phone about 45 degrees around it after every turn. A printed box that was turned in steps of 30 to 45 degrees in front of a phone that stayed put lost a side in two of three builds. An object that never stops turning, or is held in the hand, mostly still fails.

### Which pictures are kept

- A picture is kept when the view slides 10% of its width **or the phone turns 6 degrees**. Sliding alone missed up to 30 degrees at a time around a centred object, because near and far things slide opposite ways.
- While a hand turns the object in front of a still phone, a picture is due whenever the object has moved by 4% of the picture's width, or after 0.6 seconds, but at most five times a second (`framePicker.ts`). With only the 0.6 seconds, a bottle turned by 45 degrees between two pictures.
- While the phone stays put, every new way the object lies is filmed at once, though nothing moves: a picture every 0.35 seconds until there are 5, and the scan does not end before that (`pace` in `coverage.ts`). Whoever moves the phone gets their pictures from that. It is not settled whether these extra pictures make it harder for the build to join the ways it lay: on two test films it lost a side more often with them, but both films also go either way without. A real scan on an iPhone showed why it is needed: the person paused 1.5 to 5 seconds after every turn, and each pause gave only 2 to 4 clear pictures, because nothing moved.
- At most 130 pictures are kept. As they run low, they are taken further apart, so that the sides still missing fit (`sparing` in `coverage.ts`). They are also taken further apart where an earlier pass covered the same direction and height, but not when something moves at the object.
- Every picture is saved with the phone's own reading of how it was turned (`src/capture/motion.ts`). If the person refuses the motion permission, the scan still works, without the turn trigger and the check of the cameras in section 6.
- A picture that is much less sharp than the ones just before was taken while the phone swung round, and says nothing about whether the object was touched (`SMEARED` in `rests.ts`).

### Knowing what was filmed

- `sides.ts` works out which side of the object every picture shows, whether the person walked or the object was turned. It compares landmarks and small colour patches with earlier pictures, in the worker that finds the landmarks. A big turn hides its own size, so it counts as a guess. Outlines come a picture or two later and correct where it believes the object is.
- `portrait.ts` keeps what the object looks like in every picture, made with its outline. `rests.ts` compares those. When the object looks different though the phone hardly moved, it is being turned or covered, and those pictures do not count. When it looks the same from picture to picture again, it was put down. If it then looks as it did before from the same place, it was turned back, and shows nothing new. This works for any skin, glove or sleeve, because it never looks at those. In films with hands in 16 tones and gloves it found nearly every one while an object was turned. It cannot see a hand that holds on without moving from the first picture to the last. Something open and finely patterned, like the test basket, looks so different from step to step that it is sometimes taken for turned while people only walk.
- `src/capture/surface.ts` makes a rough shape while filming, by cutting the outlines out of a ball. The motion sensor tells how the phone was turned, and the outline where the object was. A dot lights up when three pictures the build can use show that spot, from places at least 18 degrees apart, and none more slanted than 60 degrees. So after every turn of the object the new way it lies starts dark, until the phone went 35 degrees around it, as the build needs. `lights.ts` decides whether dots can be shown at all: not while something moves at the object, not when it is out of sight, and not when the outline does not fit the shape. `dots.ts` draws them, about 80 at a time.

### Knowing when it is enough

- **"Done"** comes about in three places. `coverage.ts` says when there is enough (`canFinish`). `nextRound` in `guidance.ts` turns that into rounds: the first one, flipping the object, the second one, over. "Done" is there once it is over. Two timers in `ScanPage.tsx` also offer it when nothing new comes (`NOTHING_NEW_MS`, `OFFER_MS`).
- `coverage.ts` takes a scan for whole when:
  - the phone went all the way round while the object lay still, or
  - the object was turned and at least 270 degrees of it were filmed. A resting position counts only with 5 clear pictures over 35 degrees, because the build cannot use less: with 15 degrees after every turn it used about half of the pictures at best, with 30 it depended on the object, with 45 it used nearly all. Or
  - both ends of what can be reached were gone over twice, or 50 degrees of a poster, and the phone is held still.
  It is never whole on a guess, while something moves at the object, while the object is not in the picture, or before 20 pictures.
- Someone who turns the object and films it from one spot is asked, after every turn, to move the phone part of the way around it. Without that the scan goes on.
- The page does not name missing sides. An object that looks the same from several sides, and is turned out of sight, cannot be told from one that nobody touched. So "Done" is also offered once nothing new has come for a while.

### Words on the screen

- Messages are short, and `steady.ts` keeps every one up long enough to read its length. `lookAhead.ts` goes on by the phone's direction if its worker is silent for 15 seconds.

### What to know about the camera and the sensor

- **Pictures come straight from the live camera,** not from a recorded video. That saves decoding one, and a library with a licence that this project does not use.
- **The lens is not known.** Live pictures do not say their focal length. The solver starts from 0.8 of the picture's longer side and corrects that from the pictures (the test iPhone came out at about 0.75).
- **Do not use the sensor's raw `alpha`.** With the phone tilted by 80 degrees and a hand that rolls it by 5, it is off by about 27. `src/capture/motion.ts` rebuilds the rotation from all three angles.
- **Turning on the spot gives no depth,** although it looks like progress. Only moving sideways does.
- **Some things fail whatever the guide does:** blank surfaces in blank surroundings, mirrors, clear glass, anything that moves, very dark rooms, and anything seen from one spot only. A plain object on a plain table gives the solver little to match. A newspaper under it helps.

**Flat things** such as posters have a path of their own, see section 6.

## 6. Building the object

In `src/cutout` (outlines) and `src/shape` (everything else), started by `src/build`.

Each step runs in a worker that is ended afterwards, because iPhones otherwise keep its memory. Up to three helper workers (`helpers.ts`) cut out the pictures, try ways to join, and compare pictures while the cameras are being found. The outcome does not depend on how many there are.

1. **Outline** (`src/cutout`). EdgeTAM follows the tapped object through all pictures. Browsers that cannot run it get MagicTouch, which outlines each picture by itself. Both run through Google's MediaPipe. `stayHome.ts` blocks the usage statistics that MediaPipe would send to Google.
   - A tap is asked about twice, close up and in the whole picture (`wholeObject.ts`), because close up the model stops at a part: a tissue box without its paper, a key without its loop. The larger answer counts when it holds the smaller one and the model is as sure of it, with both asked for in a view that fits them.
   - When the view cuts the object off, it is moved. A sudden jump in size is believed when the model says the same after it was shown the last good picture again.
   - The model leaves a straw out when asked for the whole object, but often shows it in one of its answers to larger boxes. `src/cutout/strand.ts` looks for that among the answers there already are, and only then asks two to four more questions. A cable gets just as sure an answer, so it is told apart by how it lies: a straw hangs on by one narrow end, its other end is far from the object, and it does not run on to the edge of the picture.
   - An object with parts as thin as a straw gets a second, closer look, from the first picture that shows such a part (`Follower.closer`). Its outline is that look, with the thin parts of the first one. Taking all of both closed the openings of handles. What the print is read from leaves thin parts out (`src/shape/body.ts`), because they made everything else on it look smaller. For the same reason the pictures of an object with a straw are cut out larger, and it gets more splats per cube (`Shot.stretch`). The straw itself is only two or three cubes wide, so it stays a little bumpy.
   - An object that is thin all over, such as the frame of glasses, has its own follower (`followThin.ts`): it looks twice at every picture, roughly and then close up. Only an outline that is sure and whole is something to go on from. With any doubt the model is shown the tapped picture again. Those outlines are made one pixel thicker.
2. **Is it one flat sheet?** (`src/shape/cameras/flat.ts`). Any two pictures of a flat thing are stretched copies of each other. If at least 70% of the pictures fit one sheet, the poster is straightened and painted directly (`sheet.ts`), without cameras or graphics chip. A back that was filmed too is not shown.
3. **Cameras** (`cameras.ts`). Found from the room, with the object left out, so turning the object does not matter. If the room says too little, once more with the object included. Splat.js is changed while building the site (`solverFixes.ts`): two settings for phone scans, brightness as whole numbers instead of fractions, and our own matching (`match.ts`) and fine-tuning of the cameras (`adjust.ts`), which do the same steps faster. The fine-tuning also takes bolder steps and stops sooner, for 40% less work and the same cameras within 0.002 degrees, on eight real scans. Splat.js adds one picture after the other, and one wrong step takes the next ones along. So `mend.ts` compares each camera with what the pictures show in pairs, places the wrong and the missing ones again from points that the right ones see, and keeps the outcome only if more matches agree. Cameras that disagree with the motion sensor are dropped. They are only compared with others from between the same two pauses, because the phone may count from a new zero after each.
4. **Resting positions** (`positions.ts`). The scan is split where the object was turned. Pictures with a hand on the object are left out, unless its details show that it lies as before and its outline is whole (`realHands`).
   - Loose parts of outlines are taken out when the object then turns out never to have been moved, and when they are seen from no more than a quarter of the sides that were filmed (`looseParts.ts`).
   - Blurred pictures share too few details to show that the object lay still, so groups whose outlines fit together become one: turning something always moves it a little as well. How well they have to fit goes by how ragged the outlines of this scan are.
   - On chrome and glass the details are reflections that slide, so how often details agree between neighbouring pictures sets how much they count.
   - A picture whose outline contradicts its group is taken out, for instance when somebody turned the object over and filmed the other side for only a moment.
   - **By the print** (`turned.ts`, `byPrint.ts`). Groups with the same print are put together, one after another, starting with the surest. Before two are joined, the surroundings of many points are compared in all their pictures. The front of a carton that lies on its back differs in the same places in every picture, and is refused. Pictures taken from nearly the same spot repeat each other, so what they say about a place is not simply added up: several weak doubts once outvoted the right way, and the back of a real juice box was left open. Groups of 5 pictures and more stay positions of their own, but with a known turn, so nothing has to be tried in step 6. Smaller ones and single pictures are added to the one that shows most of the same.
   - It is only used when it brings more pictures together than the room alone. Plain things find nothing here, and go on as before.
   - When less than half of the pictures can be used, cameras are looked for from the object alone, then checked the same way.
5. **Shape of each position** (in `src/shape/surface`: `depth.ts` on the graphics chip, then `surface.ts`). Depth is often wrong on plain or shiny areas and then cuts into the object. So in the final surface, wherever an outline is not filled, it is put back.
   - Close to the outline, where one picture may be a pixel or two off, six must agree, and the surface is pushed out gently. Narrow pits are closed.
   - On sides without print, where depth fails in all pictures alike, the smoothest shape through print and outlines decides instead (`smoothShape.ts`), unless the pictures disagree about what would be filled, as they do over the inside of a cup (`refused.ts`).
   - Highlights only ever look farther away than they are, so in the final surface a picture that is plain at a place counts for less when it says "empty" there.
   - Wider holes get a lid, and the pictures decide (`hollows.ts`): over a bored hole they agree about what is on the lid, over a real hollow such as the inside of a cup they do not.
   - What is left of the dents is ironed out in the final surface (`iron.ts`): every part moves to where its surroundings that face the same way say it should be, and to the outlines that see it from the side, but only as far as the pictures still agree about the print on it (`agree.ts`). Edges stay. So do strands such as a shoelace, which ironing would take away.
6. **Joining** (`join.ts`, `fit.ts`). Tries many ways to fit the positions together, by shape, colour and pattern, unless the print already told. One that does not fit is left out. Then the fit is made exact in four steps:
   - by the outlines alone (`touching.ts`). A plane through two cameras that just touches the object must touch its outline in both pictures. This needs no surface, so mistakes in the surface cannot spread.
   - by the print (`spin.ts`), only when the outlines leave a turn open, as with a round can.
   - by details that show in several positions (`details.ts`), only for what the outlines are unsure of.
   - by the paint (`byPaint.ts`), only when the outlines within a position fit each other worse than 0.4% of the object's reach. The rough painted shape of every position is laid over a few small pictures of the others and moved until it fits. Tint counts more than brightness, and the average of every small patch is taken out, because the light changes when the object is turned. The outlines hold against it, but the more ragged they are, the less they count. If the paint does not fit at least 2% better afterwards, nothing is moved.

   When two clearly different ways fit about equally well, both are lined up exactly before one is chosen. When the best one then contradicts itself, all are lined up, and the one that fits best is taken.
   Two halves of something white may share almost no surface, and the right way then scores badly until it is lined up exactly. So when the best way is over the limit, contradicts itself, or shows too little of the same, all ways that were found are lined up, together with half turns of the closest one. The outlines then decide: planes through two cameras that touch the object must touch it in both halves. A way is only taken when all clearly different ones miss by at least 1.4 times as much (`provenByOutlines`, `clearest`).
   Then the result is checked:
   - A position whose outlines or surface contradict most of the others is left out (`check.ts`).
   - Outlines cannot tell the front of a box from its back, or how far a can is turned, so those rivals are tried as well (`rivals.ts`): a box on its other sides, by shape, colour and pattern, and a round thing at every turn, by its label unrolled. A better one is taken. When two are about as good, the position is left out, unless the thing is plain and looks the same either way.
   - `missing.ts` works out whether some side is unseen in the pictures that were used, or thin parts are missing. The finished page does not show it.
7. **Final surface and paint** (`makeObject.ts`, `paint.ts`, `gaps.ts`, `tiles.ts`). All pictures together.
   - **Left-out pictures.** The surface is already measured while the helpers still look where the left-out pictures belong, as if none did (`betting.ts`). If one is used after all, it is measured again with it, so the outcome is the same.
   - Left-out pictures of one moment are laid on the object as one, held together by where the room says their cameras were (`moment.ts`), and one by one only when their outlines contradict that. Several such moments are laid in turn, the surest first, and each has to fit what the ones before it showed (`inTurn.ts`). How the object lay in one is decided by up to four of its pictures together, which share one position (`strays.ts`). A moment that fits nowhere as a whole is split where the object was seen to move, but only once 65% of the surface was filmed: before that, wrong ways fit just as well.
   - **Light.** The colour that the table throws onto the sides is taken out of each picture (`ground.ts`). Then the light of the pictures is matched by which way a surface faces, and by place in the picture. Near the edge between two sides a place counts as facing like the side whose colour it has (`rims.ts`), because the measured surface is too round there.
   - **What nobody filmed.** The side it stood on gets one plain colour, a shadow of the colours around it, and only where it faces down, so that it does not show from the side. A whole side that nobody filmed is closed too, as the outlines leave it, and the colours around it fade into one calm, darker colour. Something filmed only from the front ends just behind the last place that was filmed (`back.ts`), because its outlines leave a deep wedge there.
   - **Paint.** Before they are mixed, the pictures are bent by a few pixels to agree with each other, or fine print blurs. Then the light of the room is taken out where the surface curves (`evenLight.ts`): a white thing between a lamp and a window came out half yellow, half blue.
   - **Tiles.** At last the splats are divided anew (`refine.ts`): half as wide where there is print or an edge, painted from pictures of 720 pixels (`sharpPixels`), and wider where it is plain. An object gets about 500,000 at most. When they run out, the small ones go to the parts that large ones would blur most, so small print comes before a bold border. Faint print on something dark counts as much as bold print on something bright. Splats are soft discs, which blurs whatever is painted with them, so those pictures are sharpened first (`sharpen.ts`). Which way they face is evened out (`facings.ts`), so that the viewer's light glides over them, and one number says how shiny the object is.

### Doing it while filming

Everything here is only about time. Whatever is not ready when filming ends is done by the build, with the same outcome.

Landmarks are already found in every picture (`lookAhead.ts`) and kept with the scan. That was about 10 of the 64 seconds that a cube took on an iPhone.

Outlines are made while filming too (`src/cutout/liveOutlines.ts`), one picture at a time and in order, each saved as soon as it is there. The follower never looks ahead, so they are the same as outlines made afterwards. The border on the live picture comes from the last outline, moved to where its colours are now (`src/capture/spot.ts`), and is hidden while they are not found.

When the outlines jump in size, lose the object or keep touching the picture's edge, the page says what to do (`src/capture/doubt.ts`). If the page dies while filming, the next scan films without the model.

As soon as a picture's outline is there, a worker (`src/build/solveAhead.ts`, `src/shape/work/pictureWork.ts`) reads the picture's details and compares them with every earlier picture. That worker then finds the cameras.

**In halves.** Long scans are read and solved with every second picture first (`half.ts`), also after a pause, and the cameras found that way are kept however many pictures are added around a turn. While filming, the newest of the other pictures are read first, because only those around a turn are ever needed.

**Memory.** A picture's details take about 0.6 MB there. Its brightness, another 1 MB, lies in a blob outside the page's memory (`putAway` in `features.ts`), as only the search for cameras and the sorting by print need it. The search frees it again at once.

**When something goes wrong.** A worker that gives no answer for 20 seconds is replaced, or its work is left to the build (`src/shape/work/patience.ts`). Another tap gives other outlines, and then all of this is thrown away and done again.

**Random numbers.** Which matches one motion of the camera explains is checked ahead too, with random numbers that depend only on the two pictures (`pairCheck.ts`): Splat.js takes them from the pair's place in the full list, which is not known yet. Our check also fine-tunes its guesses, so the outcome hardly depends on those numbers any more.

**Finding the cameras before the end.** When a scan has probably ended, that worker finds the cameras already, while the page waits to be sure (`rehearsal.ts`), as long as that takes no more than 65 pictures (`ROOM_TO_REHEARSE`), half of a full scan. A full scan can get no other picture, so there it begins at once, after the outline model was closed. With the model still open, a joined film of 130 pictures took 1406 and 1517 MB in Safari's engine while the cameras were found, and 753 and 789 MB with it closed. If another picture comes, that is thrown away and begun again. The cameras are not kept with the last few pictures placed among them: tried with 2 to 8 such pictures, a chrome case that was turned over halfway counted as never moved. In scans of 48 pictures or more it takes every second picture first, because those may be enough (`src/shape/work/half.ts`).

### After filming

A phone is behind when filming ends. From that moment (`SolveAhead.over`) the pictures that nobody has read yet are read, two at a time, while the page changes over to the build, and later while half of the cameras are looked for (`readRest` in `pictureWork.ts`). A picture that turned out not to be needed is not waited for, and what is read is compared while the next is being read (`relateRest`).

The object is cut out first of the pictures in which it lay still. As soon as those are there the shape is begun, and the others are cut out while it is measured (`cutFor`, `buildObject`). Cutting out begins as soon as half of the cameras are known, but not before filming is over (`cutOutOnceOver`), as the outline model takes memory until then. Pictures added around a turn change the focal length by about 0.5%, but such a solve ends with a lens that does not bend the picture, and then the focal length changes no pixel (`inFocus`).

While the graphics chip measures the final depths, the page prepares what joining them needs from the outlines (`prepareToJoin` in `src/shape/surface/surface.ts`).

## 7. Storage and interruptions

A phone may stop the camera or throw the page away at any time. So everything is kept in the browser's own database (IndexedDB, `src/store/scanStore.ts`): each picture as it is taken, the outlines, what was worked out so far, and the finished object.

**When filming is interrupted** (page hidden, camera taken by something else) the scan pauses (`ScanSession.pause`). "Continue" gets a new camera of the same picture size and films on in the same scan. The outline model is closed meanwhile, and goes on from the last outlines. Time stands still during a pause. If the phone threw the page away, the scan page opens with "Scan paused" and "Continue", which shows the guide all earlier pictures again. It knows such a scan by `isFilming`, which stands in storage from the first picture until the build begins.

**More pictures for a scan that was built once.** No screen offers this since the finished page has only "New scan" and "Save". A build still leaves its readings, comparisons and cameras in storage (`src/shape/work/kept.ts`; the stores `readings`, `pairs` and `guides`), because a build that died or got another tap goes on from them. With new pictures it would read only those and place them among the known cameras (`more.ts`). If fewer than 90% of the old or the new pictures fit, or the motion sensor is missing or disagrees, everything is solved again. When storage is full, `readings` and `pairs` are cleared first.
- Nothing is written before a new picture is. The object belongs to the number of pictures it was made from (`isCurrent` in `version.ts`), so without new ones it is simply shown again. With new ones everything after the outlines and landmarks is made again.
- The object from before stays until the new one is saved.
- A scan that was broken off is offered for going on only while there is room for 10 more pictures, so not above 120.
- In a test on a computer the outcome was the same, byte for byte, as building the same pictures again with a pause at that place. Without the pause it differs slightly, because the outlines after a pause go on from the last 16 pictures only (1 to 3% of the outline's area in those pictures, and 1 of 33 pictures more or less used).

**Which scans stay on the phone** (`src/store/lastScans.ts`): the newest, the newest with enough pictures to build, and the last finished object. Once a new object is saved and on the screen, the others go. Nobody waits for that: deleting takes longer the larger the last scan was. When space runs out, they go as soon as the new scan has 20 pictures. A scan that ends with fewer is deleted.

**One tab at a time** films, builds or deletes (`src/device/oneTab.ts`, with the browser's Web Locks). The other one says so.

**A slow page reloads itself when it opens,** before anything is shown (`pageSpeed.ts`). If it is still slow once the outlines are saved, it reloads there and carries on, with the same screen (`handover.ts`), because a visible reload scares people.

**When a build dies,** the page reloads itself and carries on from the last saved step with lighter settings (`restart.ts`), twice at most, then offers "Try again". Safari gives no new graphics until the page is reloaded. A failed download is not a crash: it shows "Check your connection" and keeps the normal settings. Unfinished work from an older version of these steps is thrown away and done again from the pictures. A finished object is shown as it is, whichever version made it (`src/build/version.ts`).

**Weak or unsupported devices** (`src/device/obstacle.ts`, `src/build/support.ts`) are told so before anything is asked or filmed. A computer gets a QR code for the phone.

## 8. Viewer

In `src/viewer`. Spark (three.js, WebGL 2) draws the object.

- **Light:** the paint has even colours, and `light.ts` adds one soft light that stays in place while the object turns. How shiny the object is stands in the file as a single number.
- **Orientation and size:** the object is upright as it stood on the table (up comes from gravity, or from the pictures without a motion sensor), centred, and scaled to one standard size.
- **Format:** the finished object is kept as `.spz`, about a tenth of the size of a `.ply`. Version 2 is written, which every viewer reads (`src/shape/spz.ts`), and `readTiles.ts` accepts only that.
- **The site opens no files from other people,** and `public/_headers` limits what the pages may load to our own site.

## 9. Saving

In `src/share` and `src/usdz`. On iPhones, iPads and Macs, "Save" gives the object as a `.usdz`, which opens there with a tap and can be put into the room with AR. On other devices the button is not there, because nothing on them opens the file with a tap. The same is true of a `.spz` everywhere, and iPhones do not run the scripts of an `.html` file from Messages or Files.

Quick Look shows painted surfaces, not splats. The finished splat holds the surface as tiles, so they are read back (`readTiles.ts`), joined to a closed mesh of about 25,000 faces (`mesh.ts`), unfolded into one picture of 2048 by 2048 (`unfold.ts`), and painted (`bake.ts`). That runs in a worker as soon as the object is on the screen, because phones open the share sheet only straight from a tap. It takes about a second on a computer and gives about 2 MB. How large the object really is does not follow from a scan, so the longest side is always 15 cm.

## 10. Known limits

**Turning and joining**

- An object that never stops turning in front of a still phone: no object, or a very partial one, from the test scans of that kind (`spun`). A new side turns up faster than there are points on it to go by.
- Print can be tied together only in pieces. If the pieces then fit in two ways about equally well, all but the largest are left out (a can, 12 of 39 pictures).
- A resting position with fewer than 5 pictures is not used, so turning the object often with few pictures in between leaves a side out. 
- When the print does not tie the two positions of a carton together, its back is folded onto its front, which has the same print, and fits better there than where it belongs. A whole side is then closed with a plain colour, and the object is wrong. A real juice box did this in every scan until build version 18. Since then 4 of 4 came out whole. Of 99 versions of that scan with one picture taken out, 89 were joined rightly, 10 stayed apart and none was joined wrongly.
- A position can still be joined the wrong way without a warning if the outlines allow it and it is neither one of a box's sides nor a turn around a round thing's axis, such as a sixth of a turn of something six-sided. No test scan shows this.

**Shape and paint**

- The table shows between the wires of a basket, because the model's outlines have no holes that small. Glasses came out whole in one of three computer-made scans, and as the front of the frame in the other two. One real pair came out right in nearly all pictures of one film. Computer-made glasses with gold hinges still lose their arms.
- Shiny, plain things such as a teapot get smudged paint near the base. Parts under an overhang, such as a cap's brim, are filled up to the outlines and get the paint of what is behind them.
- The middle of a cup's floor, which no picture shows, keeps a heap. Emptying what lies between two seen empty places bored through the floor of the test mug.
- Low steps, such as the rim of a shoe's sole, come out softer than they are. Where two colours meet at an edge, the line is slightly jagged close up. Tried without any gain in the scores: painting each side of an edge only from the pictures that look squarely at it, evening out the line afterwards, and trusting blurred pictures less.
- Between two feet that stand close together the underside is closed, because no picture shows the gap from below.
- A side seen only at a slant keeps the light of the room in its colours.

**Memory and download**

- **Memory:** filming peaks at 1.0 to 1.3 GB of page and graphics memory, while the outline model runs, and building at 0.9 to 1.04. The goal is 1 GB. This was measured in Safari's engine on a computer, told to tidy up as on a phone with 3 GB. [research.md](research.md), section 11, says how.
- The first scan downloads about 55 MB of outline models and the program that runs them, less when compressed. They stay on the phone.

## 11. Decisions

What was decided, and why. A change to one of these changes the project.

| Decision | Why |
|---|---|
| Everything runs on the phone, with no fallback | No cost per scan, and nobody's pictures leave their phone. Cloud GPUs, a laptop's browser and a GPU at home were all considered |
| A measured surface instead of optimised splats | Sharper from few hand-held pictures, faster, and the object may be turned ([discoveries, 1](discoveries.md)) |
| No accounts, no gallery | Nothing to look after, nothing to pay, nothing to leak |
| No share links | They worked, but a file is simpler and never expires. The code is in commit `b452427`, in `share/` |
| `.usdz` for Apple devices only | The only format that opens with a tap and shows a 3D object. No equal was found for Android |
| One soft light, even colours | Light that is painted on looks wrong as soon as the object is turned |
| Static hosting, and one small script that counts | Two totals, scans filmed and objects built, show whether the site is used and how often a build comes to nothing. They hold a kind, a day and a number, and nothing about who it was. On the free plan nothing can bill. See [publishing.md](publishing.md#what-is-counted) |
| The outline models are served by the site itself | Free, and private. Packed and in two parts of about 13 MB, every file stays under the host's 25 MiB. An outside service that outlines pictures would cost money per scan, need a server to hide its key, and receive people's pictures |

**Open:**

- MediaPipe contains a maths library, Eigen, under MPL-2.0, which the rule "only MIT, Apache or BSD" does not cover. Accept it with its notice, which the site already ships, or drop MediaPipe?
- Moving reflections on shiny objects (`?shine=1`) and depth guessed by a model (`?depth=1`) are trials. Whether they become part of the site is not decided.
- What a phone's result has to look like to count as good enough has no agreed measure.
