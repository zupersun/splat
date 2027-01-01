# What we found, and what we do differently

Splat Scanner is a web page. Someone films an object with their phone, and the phone builds a 3D object from the film. The film never leaves the phone, and nobody needs an account.

The result is a **Gaussian splat**: a 3D object made of hundreds of thousands of small, soft, coloured discs, called splats. The usual way to make one takes minutes on a strong graphics card. The page has to work inside Safari on an iPhone, where a tab is ended at about 2 GB of memory.

These are the five most unusual things in it:

1. **The splats are never adjusted to match the pictures.** The page measures the object's surface, lays flat splats on it like roof tiles, and paints them. ([1](#1-a-splat-can-be-built-without-optimising-it))
2. **The object may be turned over in the middle of the film.** The room tells where the phone was. The object itself tells when somebody moved it. ([2](#2-the-object-can-be-turned-while-filming-because-the-cameras-come-from-the-room))
3. **It looks for reasons why its own answer is wrong.** Two halves of an object can fit together in several ways. The page tries the rivals, and leaves a side out if it cannot tell which is right. ([3](#3-when-sides-are-put-together-the-second-best-answer-is-checked-too))
4. **A hole in the surface has to prove that it is real.** Highlights bore false holes into shiny things. The page lays a lid over each hole and asks the pictures whether the lid is the true surface. ([5](#5-on-plain-and-shiny-things-depth-is-wrong-in-one-direction))
5. **An iPhone may run a page 13 to 34 times slower than normal, and one reload cures it.** The page times itself when it opens. ([8](#8-an-iphone-may-run-a-page-far-too-slowly-until-it-is-reloaded))

It is not finished. On the iPhone the last measured scan took 65 seconds after filming, and the goal is 10. Wire baskets and clear glass still come out badly, and the picture that chrome reflects is painted onto it.

## How to read this

**How new is it?** Every entry says one of three things: *known, used as published*; *known idea, new combination or setting*; or *we found nobody describing it*. The last one means that a few web searches on 2026-12-25 found nothing. It does not mean that nobody has done it.

| | Finding | How new |
|---|---|---|
| 1 | Building without optimising | Known idea, new setting |
| 2 | Cameras from the room, object turned | Known idea, new combination |
| 3 | Checking rival ways to join sides | Known idea, new combination |
| 4 | Finding the axis of a round thing by turning it a little | We found nobody describing it |
| 5 | Depth that is wrong in one direction, and lids over holes | Effect known; for the lid test we found nobody describing it |
| 6 | Working while filming, with the same result | Known idea, new setting |
| 7 | How much luck is in a score, and the cause | Known, used as published |
| 8 | The slow iPhone page | Problem partly known; for the cure we found nobody describing it |
| 9 | Showing the outline model its last pictures again | Behaviour known; for the cure we found nobody describing it |
| 10 | All cameras placed, and still wrong | Known, used as published |
| 11 | The underside from single pictures | Known idea, new combination |
| 12 | Share links that cannot cost anything (built, then dropped) | Known, used as published |
| 13 | One lost link tears an object in half | Known idea, new setting |
| 14 | Thin things are lost after one bad outline | Known idea, new setting |
| 15 | Fewer pictures are not free speed | Known, a failed experiment |
| 16 | Two sides that share nothing seem to fit perfectly | Known idea, new setting |
| 17 | The outline model forgets a handle for good | Behaviour known; for the cure we found nobody describing it |
| 18 | A shape cannot vouch for the guess it was made from | Known, used as published |
| 19 | A broken camera solve needs another start, not another lens | Known idea, new setting |
| 20 | A page that films must be complete before it asks for the camera | Known, used as published |
| 21 | Taking the lamp off an object without taking its colours | Known idea, new setting |
| 22 | The print was filmed sharp and mixed blurred | Known idea, new setting |
| 23 | Half the pictures, but only while nothing is moved | Known idea, new safeguard |
| 24 | Holding the phone still could ruin a good scan | A fix for a weakness in the library we use |
| 25 | A shiny colour is not another colour | Known physics, our own use of it |
| 26 | What the outline model adds is told by where it is | Our own, from standard geometry |
| 27 | A hand is only a hand if something changed | Our own |
| 28 | The phone may be held any way | Good engineering, not a discovery |
| 29 | Filming more costs what is new, not everything again | Known idea |
| 30 | A trial has to leave nothing behind | An ordinary mistake, worth telling because it hid behind chance |
| 31 | Two halves that never saw the same thing | Known parts |
| 32 | Pictures of one moment belong together | Known principle |
| 33 | A crumb fills nothing that was open | Known principle |
| 34 | Sorting a model's bytes before compressing it | Known |
| 35 | From a splat to a file that opens with a tap | Known parts |
| 36 | Several glimpses of the object must be placed in turn | Known principle |
| 37 | All pictures of a glimpse must agree on one position | Known principle |
| 38 | The depth of a picture need not be measured again when the object is laid anew | Plain engineering |
| 39 | A glimpse in which the object was turned fits nowhere as a whole | Known steps, combined |
| 40 | Small splats where there is something to see | Known idea, new setting |
| 41 | A file format that tilts half of the splats | The weakness follows from the format's own description |
| 42 | Light that stays in the room | Known idea, new combination |
| 43 | The table colours the object, and every picture shows the table | That neighbouring surfaces colour each other is well known, and methods that calculate all the light of a scene handle it |
| 44 | Where depth fails, ask what the outlines and the print leave possible | Known idea, new combination |
| 45 | Dots that light up on the object itself while it is filmed | Known idea, new combination |
| 46 | A side that was shown from one spot only | Known idea, new combination |
| 47 | Glass made of splats, without the mosaic | Known idea, new combination |
| 48 | What a mirror shows is not its colour | Known physics, our own use of it |
| 49 | A phone that stands still while a hand turns the object | Known idea, new combination |
| 50 | A few matches hold a scan together where nothing better does | Known idea, new setting |
| 51 | A gap between cameras that looks like a turned object | Known idea, new combination |
| 52 | The nearest picture is not the sharpest | Known idea, new combination |
| 53 | Turning an object over shows which part of its colour is shadow | Known idea, new setting |
| 54 | The colours know where an edge is better than the shape does | Known idea, new setting |
| 55 | Two ways of writing a number that slow Safari down many times over | Plain engineering |
| 56 | Half a film lost where the phone moved fast | Known ideas, new combination |
| 57 | Two sides became one, depending on when a pair was checked | An ordinary mistake, and a failed experiment |
| 58 | Two pictures of a table say little about how the camera moved | Known ideas, new combination |
| 59 | The guide fell silent right after the flip | An ordinary mistake, and what we measured on the way |
| 60 | How sure the outlines of a mirror have to be | Our own use of known physics, measured anew |
| 61 | The torn line around an object that was turned over | Known ideas, new setting |
| 62 | A toy that lost its hood when it was turned over | Known idea, new setting |
| 63 | A mirror that was turned over looks like paint | Our own use of known physics |
| 64 | Turning an object over also shows the colour of the lamp | Known idea, extends entry 53 |
| 65 | What was sure before a turn is not sure after it | A mistake of ours, and what it taught |
| 66 | A soft thing has another shape once it is turned over | Our own arrangement |
| 67 | Beside a lamp, the right way of joining two rounds has the wrong colours | Our own arrangement |
| 68 | Rounds are compared with rounds, not with the paint | Known from panoramas, arranged for this |
| 69 | Sharing out small splats, and sharpening against the blur of the discs | Known idea, new setting |
| 70 | Small splats go where large ones would lose most, not where colours differ most | Known idea, new setting |

**Words used below**

- **Camera**: where the phone was, and which way it looked, for one picture.
- **Outline**: which pixels of a picture show the object.
- **Resting position**: a stretch of the film in which the object lay still in one way.
- **Reach**: how far the object extends from its centre. Errors are given as a share of it, because the real size is unknown.
- **Bench**: computer-made scans of eight objects, for which the right answer is known ([bench/README.md](../bench/README.md)).
- **IoU**: how much the outlines of the result overlap the true ones, from 0 to 1.
- **PSNR**: how close the colours are, in decibels (dB). Higher is better. On this bench even a perfect splat reaches only 23 to 30 dB, because shine changes with the viewpoint.
- **SSIM**: how well fine detail matches, from 0 to 1.

**Where the numbers come from**

- **[R]** is [research.md](research.md). R11 is its section 11.
- **[D]** is [design.md](design.md).
- **[C]** is a comment in the source file that is named.
- **[S]** is the project's list of hourly test results, and **[P]** the log that the test iPhone writes. Both are kept outside git, so a reader of this repository cannot check them.

All of these are the project's own measurements. Nobody else has repeated them. Many limits in the code were set on the same scans that they were tested on.

---

## 1. A splat can be built without optimising it

**The problem.** A phone film gives some 40 usable pictures, taken by hand. The result has to look solid from every side, and has to be ready while the person waits.

**What is normally done.** [3D Gaussian Splatting](https://arxiv.org/abs/2308.04079) starts with loose points. It then adjusts the place, size, turn, colour and transparency of all splats, thousands of times, until renderings match the pictures. On a phone, [PocketGS](https://arxiv.org/abs/2601.17354) does this in about four minutes as a native app, with a peak just under 3 GB.

Our first version did the same with [Splat.js](https://github.com/arrival-space/splat.js), inside the browser. A real scan of a cube came out as fog and spikes. Nothing told the splats where the surface was, and so few pictures leave too much freedom [D, R11].

**What we do instead.**

![Left: loose splats, some floating beside the object. Right: flat splats laid on a measured surface.](figures/measured-surface.svg)

1. *Depth.* For every picture, the graphics chip tries up to 80 distances per pixel and compares the picture with up to 5 neighbours. Plain areas follow their surroundings ([semi-global matching](https://doi.org/10.1109/TPAMI.2007.1166)). See [`depth.ts`](../src/shape/surface/depth.ts).
2. *Surface.* The depths vote on 128 × 128 × 128 small cubes, each inside or outside. The outlines limit what may be inside. See [`surface.ts`](../src/shape/surface/surface.ts).
3. *Tiles.* The surface gets a point in every third of a cube's width. Each point gets one flat splat that faces the way the surface does, 0.5 steps wide and 0.2 thick, with 99% opacity. A second, thicker one lies just under it, so that the far side cannot shine through. See [`tiles.ts`](../src/shape/paint/tiles.ts).
4. *Paint.* The pictures are first brought to one shared light. Then the best six of them decide the colour of each point, and colours that disagree with the others are left out. See [`paint.ts`](../src/shape/paint/paint.ts).

One part of the pipeline is still optimised in the classic sense: the cameras (`adjust.ts`). The splats are not.

**Evidence.**

| What | Result | Kind | Source |
|---|---|---|---|
| Same 39 pictures, before and after | From "unusable" to a clean cube with straight edges and a readable logo. Judged by eye | 1 real scan | R11 |
| Bench, first rebuilt version to 2026-12-25 | IoU 0.913 to 0.974 | 18 computer-made scans, baskets left out; the set may have changed in between | S |
| Bench on 2026-12-25 | PSNR 20.0 dB, SSIM 0.740 | the same 18 | S |
| Time on the iPhone, 39 pictures | 64 s, 362,540 splats | 1 real scan | S, P |
| Time on the iPhone, 108 pictures, outlines made while filming | 65.5 s after filming, 345,320 splats | 1 real scan | P |

**Limits.**

- The old and the new way were never scored on the same bench. The comparison rests on real scans, judged by eye.
- Each splat has one colour for all directions. Chrome and glass look painted.
- Thin wires fail: a basket scores 0.34 to 0.35 [S].
- A wrong surface stays wrong. An optimiser could still hide it.
- For hard-edged solid things a mesh with a picture on it may look sharper than splats do. That has not been tested.

**How new.** *Known idea, new setting.* [Mesh2Splat](https://github.com/electronicarts/mesh2splat) turns finished 3D models into splats without optimising. PocketGS starts from discs laid on a measured surface, and then optimises. We found nobody going from phone pictures to a finished splat inside a browser without optimising. We searched for splats "without optimisation", "training-free" and "optimisation-free", from stereo depth, from meshes, and in WebGPU.

---

## 2. The object can be turned while filming, because the cameras come from the room

**The problem.** An object on a table hides its underside, and often its back. The easy way to show those is to turn it. But software that works out where a camera was assumes that nothing in the picture moves.

**What is normally done.** Guides ask for a [backdrop without any features](https://pix4d.com/3d-model-small-object-using-photogrammetry/), so that only the object counts. The object is filmed once per side, and the parts are tied together by hand-picked points. Apple's Object Capture has a [separate pass after a flip](https://developer.apple.com/videos/play/wwdc2023/10191/), and an extra check whether the object has enough texture for it.

Neither suits someone filming a mug in a kitchen. Leaving the room out also loses most of what there is to go by: in Splat.js's own test, 186 of 189 full pictures could be placed, and 33 of 189 with the background removed [R2].

**What we do instead.** The other way round.

![In the second picture a point on the still object lies on the predicted line. In the third the object was turned and the point lies elsewhere.](figures/room-and-object.svg)

1. *The room gives the cameras.* Distinctive points on the object are left out. One solve then covers the whole film, however often the object is turned. If the room says too little, the object is taken along after all ([`cameras.ts`](../src/shape/cameras/cameras.ts)).
2. *The object tells when it was turned.* The cameras of two pictures fix the line on which a point must reappear, if it did not move. For every picture and the six before it, we count the matches on the object that lie within 3 pixels of their line. On a still object about 95% do at 5 degrees between the cameras, and 63% at 35. On a turned one about 10% do, at any angle [C]. The counts become a likelihood, and pictures are grouped until only contradictions are left ([`positions.ts`](../src/shape/positions/positions.ts)).
3. *The outlines have a say as well.* Blurred pictures share too few points, and then look like a turn. Whoever turns an object also shifts it a little, and that shows in the outlines (see entry 3).
4. *Print bridges small turns.* A group needs five pictures to be measured by itself. Smaller ones are added to a large one by what is printed on them ([`byPrint.ts`](../src/shape/positions/byPrint.ts)).

Nobody has to say when they turned the object.

**Evidence.**

| What | Result | Kind | Source |
|---|---|---|---|
| Groups of pictures, compared by outline | Same position: at most 0.009 reaches apart. Turned: at least 0.026 | 100 pairs, computer-made | C, `positions.ts` |
| Printed carton, turned by hand about 8 times | 19 of 33 pictures used; 27 of 33 once print was used too (version 19) | 1 real scan, on the Mac | S |
| Cube, turned once by hand during the film | 31 of 39 pictures used; the first build had mixed both positions into one object | 1 real scan, on the Mac | S, R10 |

**Limits.**

- The newest real scan on the iPhone shows a gap. All 108 cameras were found, but only 66 pictures were used, all from one resting position [P]. The person who filmed reported that a turn at the end is missing from the result.
- The room has to stay still, and needs some texture. A plain object on a plain table fails.
- An object that never stops turning mostly fails, and so does one held in the hand [D].
- Plain objects need at least 5 pictures of each way they lie [D].

**How new.** *Known idea, new combination.* [Hruby and Pajdla](https://arxiv.org/abs/2105.11352) (2021) rebuild small objects that were moved in front of a textured background. They solve each arrangement separately and then merge. [PFGS](https://arxiv.org/abs/2510.15386) (2025) also takes cameras from the background, one set of pictures per pose, and merges splats. In both, each arrangement is reconstructed by itself. The differences here are one solve over a continuous film, turns that are found without being told, and all of it on a phone. We searched for multibody structure from motion, flipped-object photogrammetry and multi-pose splatting.

---

## 3. When sides are put together, the second-best answer is checked too

**The problem.** Each resting position gives a part of the object. To put two parts together, the page has to know how the object was turned in between. A search always finds a best answer, even when all answers are wrong. A cube fits its own outline in 24 ways. A carton may have the same print on its front and back.

**What is normally done.** PFGS scores many turns by how well outlines overlap, and then fine-tunes them by colour. That took it [22.6 minutes on an RTX 4090](https://arxiv.org/html/2510.15386v1). The usual final step is to line one surface up with the other.

That last step misled us. The surface comes from the same outlines, so both drift together, and five rounds were worse than two [R11]. Good overlap also proves little: a can with its label turned the wrong way still scored an IoU of 0.98 [R11].

**What we do instead.**

![A plane through two cameras touches both outlines when the join is right, and misses one when it is wrong.](figures/touching-planes.svg)

1. *Try many ways.* Turns in steps of 15 degrees standing up, and laid on eight sides or upside down if that does not settle it. They are ranked by shape, colour and pattern together ([`join.ts`](../src/shape/joining/join.ts)).
2. *Line up by outlines alone.* A plane through two cameras that just touches the object must touch its outline in both pictures. This is called epipolar tangency. It needs no surface and no print, so mistakes in the surface cannot spread ([`touching.ts`](../src/shape/joining/touching.ts)).
3. *Settle close calls late.* If two clearly different ways score within 5 points, both are lined up exactly before one is chosen.
4. *Look for contradictions.* If a part's outlines disagree with most of the others, it is thrown out ([`check.ts`](../src/shape/joining/check.ts)). If the best way contradicts itself, the other candidates are lined up too, and the one that then fits best is taken. What still contradicts the rest is thrown out.
5. *Look for rivals.* A box is laid on each of its other sides, and a round thing is tried at every turn ([`rivals.ts`](../src/shape/joining/rivals.ts)). A clearly better way is taken. If two are about equal, the part is left out, unless the object is plain and looks the same either way. A way that is only a little behind is no rival if at least 15 percentage points more of it surely shows other colours: a cube filmed from high up lost a half that was joined right, in 4 of 4 builds, and keeps it now.
6. *Touch up by paint, if the outlines are ragged.* The painted shape of each part is laid over the pictures of the others and moved until it fits ([`byPaint.ts`](../src/shape/joining/byPaint.ts)). It is skipped when the outlines are clean, and undone when the paint does not clearly fit better afterwards.

The rule behind it: a side that is missing is better than a wrong object.

**Evidence.**

| What | Before | After | Kind | Source |
|---|---|---|---|---|
| Average error of a join | 1.61° | about 0.40° | 21 computer-made scans | R11 |
| The carton, filmed live and built | 0 whole | 4 of 4 whole | replays of a real scan as a live camera, on the Mac | S, D |
| The carton, one live scan with front and back confused | 15 of 32 pictures | 27 of 32 | 1 replay | R11 |
| Parts off from their true place, before and after the paint step | 0.88% of the reach | 0.65% | 20 computer-made scans, outlines by the app's own model | R11 |

In that last scan the wrong way had a misfit of 21.2 and the right one 10.8. In 99 versions of the carton scan with one picture taken out, 89 were joined rightly, 10 stayed apart and none was joined wrongly [D].

**Limits.**

- The 99 versions are variations of one real scan.
- Outlines cannot tell a box back to front, or a can turned around its axis. Print has to decide.
- Something six-sided could be joined a sixth of a turn off without a warning. No test scan shows it [D].
- The paint step raised the mean PSNR of those 20 scans from 18.93 to 19.19 dB, but two of them score about half a decibel worse. Its two limits were set on the same scans [R11].

**How new.** *Known idea, new combination.* Epipolar tangency has been used to [calibrate cameras from outlines](https://microsoft.com/en-us/research/wp-content/uploads/2016/07/SinhaCVPR2004.pdf) since at least 2004. [Cheung, Baker and Kanade](https://publications.ri.cmu.edu/visual-hull-alignment-and-refinement-across-time-a-3d-reconstruction-algorithm-combining-shape-from-silhouette-with-stereo) (2003) aligned an object that moved between moments by outlines and coloured surface points. That symmetric things fit in several ways is well known. We found nobody describing this set of checks for turned objects. We searched for ambiguous and symmetric registration, rejecting close second-best poses, and alignment from outlines.

---

## 4. To find the axis of a round thing, turn it a little and watch

**The problem.** A can looks the same from all sides, except for its label. To find out how far it was turned, the page tries every turn and compares the labels. For that it has to know the exact axis.

**What is normally done.** The way a shape can slide along itself without leaving a gap can be read from its points and facings. [Slippage analysis](https://geometry.stanford.edu/lgl_2024/papers/gg-ssulsa-04/gg-ssulsa-04.pdf) (2004) does that. We did something similar: the least-squares fit of the outlines also tells which movement they do not notice. That gives the axis from tiny movements, and it was not exact enough. After half a turn, one can stood beside itself, 2.65 times further off than allowed. The page took it for not round, and nobody checked its label [R11].

**What we do instead.**

![A small turn around a guessed axis, then a pull by the outlines, shows where the real axis is.](figures/round-axis.svg)

1. Turn the part by 20 degrees around the guessed axis.
2. Let the outlines pull it into place (step 2 of entry 3).
3. Turn and pull together are one movement. The axis of that movement is the better guess.
4. Repeat with 60 degrees. If the outlines pull the part back by more than half of the turn, it is not round.
5. Check that the outlines still fit after 40 and 110 degrees. No edge or handle repeats itself after both.

Whether the outlines fit is only asked at the end. Until 2026-12-25 it was also asked after step 1, with the guessed axis, and that was too early: a can was refused for standing beside itself, which is the very thing the next steps correct.

Then the label is unrolled into 120 columns and 32 rows. Only what differs from its surroundings counts, because the light in the room would otherwise favour the wrong turn. See `roundAxis` and `tryTurns` in [`rivals.ts`](../src/shape/joining/rivals.ts).

**Evidence.** All computer-made. In the scan that failed, the label had been 56 to 155 degrees off, and is now within 1 degree. 17 other test scans did not change [R11].

Another test can, with the model's own outlines, was built eight times with other random numbers. While step 1 still asked, 3 of 8 came out 22 to 144 degrees wrong, without a warning. Those three had gaps of 23 to 26 thousandths of the object's reach after the first turn, and 20 are allowed. The other five had 8 to 17. Now all eight are within 2.4 degrees. A teapot gave the same eight results with and without the change, and left a side out in 3 of them, with a warning. A mug, a carton and another can had every side within 0.6 degrees in all eight.

**A print alone is not proof (2026-12-26).** Where two parts hardly show the same places, a turn has little against it, because nothing is compared with nothing. A computer-made apple, filmed from high up, had been joined 0.6 degrees from the truth. This step then turned it 27 degrees wrong, and half of the pictures were left out. The misfit of the whole object tells the two cases apart (lower is better):

| Turn found by the print | Whole object before | after |
|---|---|---|
| Four cans, turn right | -13.4 to -15.4 | -15.0 to -19.6 |
| Apple, turn wrong | -23.8 | 0.0 |

So a turn counts only when the whole object fits better with it. That needs no new limit. The apple is whole in 3 of 3 builds. Refusing turns whose print matches badly would have been wrong: one can matched as badly as the apple and was put right by it.

**Limits.** Two scans were cured. No real can or bottle has been tried. Print that exists only in short pieces can still fit in two ways, and then part of the object is left out [D].

**How new.** *We found nobody describing it.* The parts are textbook: any rigid movement has an axis, and alignment by outlines is known. We did not find the trick of turning an object on purpose and reading the axis from how it settles. We searched for the axis of a surface of revolution, slippable motions, symmetry in registration, and the axis of a cylinder from outlines.

---

## 5. On plain and shiny things, depth is wrong in one direction

**The problem.** Depth is found by looking for the same spot in two pictures. A white mug has few spots. On a shiny teapot the brightest spot is a reflection, which moves when the camera does. The surface then gets dents and holes that are not there.

**What is normally done.** Wrong depths are treated as noise in both directions. They are averaged, smoothed, or closed with a method that prefers a smooth, watertight surface. [Some methods](https://cvai.cit.tum.de/_media/spezial/bib/cremers_kolev_pami11.pdf) use outlines as a limit too. In our tests, smoothing alone took a shoe's lace bow away and rounded off small things [R11]. Closing all holes would close mugs.

**What we found.** The errors have a direction. Nearly everywhere the measured depth was too far away: by 1.3 to 2% of the object's size where it was clear, and by 3 to 14% where it was not [R11]. In areas with next to no contrast half of all depths were too deep, and in areas with good contrast a fifth [C, `surface.ts`].

There were two reasons. The space we searched ended right at the surface, so depth could only be wrong to the inside. And a reflection on something that bulges outwards seems to lie *behind* it. That was described in [1985](https://ijcai.org/proceedings/1985/195).

**What we do instead.**

![Two cameras agree about a lid over a false hole, and disagree about one over a real hollow.](figures/lids.svg)

1. *One cube more room.* The search may now go slightly outside the surface.
2. *A plain picture counts for less when it says "empty".* Its vote for "inside" keeps its full weight ([`surface.ts`](../src/shape/surface/surface.ts)).
3. *Lids.* Every closed-off empty space well inside the outlines gets a lid, stretched over its rim. If the pictures agree about what is on the lid, the surface really is there, and the hole is closed. If they disagree, they are looking past the lid at the walls behind it, and the hollow stays ([`hollows.ts`](../src/shape/surface/hollows.ts)).
4. *Ironing.* Each bit of surface moves to where its neighbours that face the same way say it should be, and towards the outlines that see it from the side ([`iron.ts`](../src/shape/surface/iron.ts)). It goes only as far as the pictures still agree about the print on it ([`agree.ts`](../src/shape/surface/agree.ts)). Edges and laces stay.

**Evidence.** Computer-made scans.

| What | Before | After | Scans | Source |
|---|---|---|---|---|
| Steps 1 and 4: distance from the true surface | 2.1% | 1.4% | 6 | R11 |
| Steps 1 and 4: error of facing | 21° | 12° | 6 | R11 |
| Step 2: dented part of a shiny can | 17% | 13% | 1 | C, `surface.ts` |
| Step 2: dented part of a teapot | 8% | 2.5% | 1 | C, `surface.ts` |

For step 3 we have the measurement that it rests on, not a before and after. Over holes that depth had bored under print, pictures disagreed by up to 0.22 of the print's contrast. Over real hollows they did by 0.32 to 0.88. The limit is 0.3 [C, `hollows.ts`]. After all steps, 3.2% of the filmed surface was more than 1% too deep, and 0.37% more than 4% [S].

**Limits.**

- On nearly plain things the share says nothing, and a second rule takes over. Its limits lie close to the measured cases: 0.05, where a plain mug has 0.058.
- Holes larger than 12,000 cubes are never closed. The inside of the test mug has 42,000.
- The middle of a cup's floor, which no picture shows, keeps a heap [D].
- Mirrors are not solved.

**How new.** The effect is *known*. For the lid test, *we found nobody describing it*. Testing whether pictures agree about a surface is the basis of [space carving](https://www.cs.toronto.edu/~kyros/pubs/00.ijcv.carve.pdf), so the step from there is small. We searched for false concavities from highlights, telling them from real ones, and capping holes by photo-consistency.

---

## 6. Work moves into the filming, and the result stays the same

**The problem.** The goal is an object within 10 seconds after filming. The first iPhone run that went well took 64. But the phone could already work while the person films.

**What is normally done.** [On-the-fly methods](https://arxiv.org/abs/2503.13086) build while pictures come in. They work with what they have so far, so the result depends on timing. That makes every fault hard to repeat, and it makes a slow phone give a worse object.

**What we do instead.**

![Outlines, landmarks and comparing run during filming, and the cameras are found while the person holds still.](figures/while-filming.svg)

Everything done early has to give exactly what the build would have found later. What is not ready when filming ends, the build does itself. That asked for a few rules:

- *Never look ahead.* The outline of a picture may depend on earlier pictures only ([`liveOutlines.ts`](../src/cutout/liveOutlines.ts)).
- *Random numbers come from the two pictures being compared.* Splat.js takes them from the pair's place in the full list, and that list is unknown while filming ([`pairCheck.ts`](../src/shape/cameras/pairCheck.ts)).
- *The number of helpers must not matter.* Each piece of work depends only on what it is given ([`crew.ts`](../src/shape/work/crew.ts)).
- *Rehearse the end.* Whoever is done holds still for some seconds. The page uses them to find the cameras. If another picture comes, that work is thrown away ([`rehearsal.ts`](../src/shape/work/rehearsal.ts)).

**Evidence.** On the Mac unless noted.

| What | Before | After | Source |
|---|---|---|---|
| Reading 50 pictures after filming | about 8 s | 0.8 s, with the same 348,560 splats | S |
| All steps after the landmarks, printed carton | 24.0 s | 7.2 s | S |
| All steps after the landmarks, cube | 25.4 s | 8.5 s | S |
| Waiting time after filming, the carton replayed as a live camera | no figure taken the same way | 7 to 14 s | S |

The second and third row also contain other speed work.

**Limits.**

- On the iPhone the wait is still about a minute: 65.5 s for 108 pictures. In that scan the guide left out 37 pictures to keep up, so the build had to find their landmarks [P].
- The rehearsal looks at no more than 65 pictures. It begins with every second one of a long scan (entry 23), and since version 33 it goes on with those around a turn. One more picture no longer ends it for good: it begins again. The cube that is flipped while filming, played as a live camera in Safari's engine on the Mac, was then finished 10.3 to 10.8 s after filming in three of four runs, against 14.7 s in one run before. In the fourth it needed all 82 pictures, which is over the limit, and took 21.9 s. Since version 34 the cameras of the half are kept then, and only the rest is added: 14.2 and 15.4 s in two runs that were forced into that case, against 20.4 and 21.9 s [D].
- It only helps whoever holds still at the end. After a tap on Finish the build does all of it.
- "The same" holds for an uninterrupted scan. After a pause, outlines go on from the last 16 pictures only and differ by 1 to 3% of their area [D].

**How new.** *Known idea, new setting.* Working during capture is common. We found no other project that asks for the same result as afterwards, but we only searched for on-the-fly structure from motion and on-the-fly splatting.

---

## 7. Half a decibel may be nothing but luck

**The problem.** To see whether a change helps, one compares scores before and after. That only works if the same code gives about the same score twice.

**What is normally done.** Many papers report one run per scene. Some measured the spread: [0.37 dB between five runs](https://arxiv.org/html/2609.38525) that differ only in their random numbers, or [± 0.36 dB over ten](https://arxiv.org/html/2605.03337).

**What we found.** Our mean over seven scans moved by up to 0.87 dB, although our splats involve no chance at all. The chance came in earlier, where the solver checks which matches between two pictures belong together. It guesses the camera's movement from eight random matches. Splat.js never improved that guess. Two draws agreed about only 41 to 49% of the matches they kept, and 26% of the right ones were thrown away.

**What we do instead.** Every promising guess is fine-tuned to all matches near it, beginning with a wide limit that narrows over 12 rounds ([`pairCheck.ts`](../src/shape/cameras/pairCheck.ts)). And we compare averages over many scans.

![Bars: the spread falls from 4.8 to 0.5 dB for one scan, and from 0.87 to 0.03 dB for the mean.](figures/luck.svg)

**Evidence.** All from R11, computer-made scans unless noted.

| What | Splat.js's check | Ours |
|---|---|---|
| Two draws agree about the matches (11 sets of saved matches) | 41 to 49% | about 95 to 98% |
| Right matches thrown away | 26% | 1.5 to 2% |
| Time for a pair | 23 ms | 2 to 3 ms |
| Mean PSNR, other random numbers | 18.24 to 19.11 dB (8 draws, 7 scans) | 19.59 and 19.62 dB (2 draws, 12 scans) |
| Single scan | the teapot went from 20.1 to 15.3 dB | moves by up to 0.5 dB |

**Added on 2026-12-25: a mean can hide a failure that comes and goes.** With the outline model's own outlines, one can was right on the bench and wrong in 3 of 8 builds that differed only in their random numbers (entry 4). A chrome case that was really filmed used anywhere from 11 to 29 of its 32 pictures. So a change that makes one scan worse is now built 8 to 24 times, half of them without the change, before it is blamed or believed.

**Limits.** The two columns of the PSNR rows come from different sets of scans, and the second has only two draws. The fix made results steadier. It did not make them better: the mean IoU was 0.9738 before, with a lucky draw, and 0.9738 to 0.9739 after.

**How new.** *Known, used as published.* Improving promising guesses is [LO-RANSAC](https://link.springer.com/doi/10.1007/978-3-540-45243-0_31) from 2003. That results differ between runs is known too. What we add is where it came from in this pipeline: the check of matches, long before any splat is made.

---

## 8. An iPhone may run a page far too slowly, until it is reloaded

**The problem.** The first complete build on the iPhone took 15 minutes and was given up. Finding the landmarks in one picture took 16 to 20 seconds, against 0.3 on the Mac. After the page had reloaded, the rest of the build took 24 seconds, at lighter settings [R11].

**What is normally done.** Browsers translate code that runs often into fast machine code. Slow pages are normally blamed on the page's own code, or on memory. We blamed the outline model, and that was wrong: the page had been slow from the moment it opened.

**What we found.** We timed one fixed calculation on the test iPhone (iOS 27.2) [P, R11].

| Page | Time for the same calculation |
|---|---|
| Opened by the person, 2026-12-24 | 18 to 34 ms (one page, timed four times) |
| Opened by the person, 2026-12-25 | 13 ms |
| Loaded again by a script | 0 to 2 ms (5 of 5 pages on 2026-12-24, and 1 of 1 on 2026-12-25) |

Other pages opened by the person were slow as well, going by how long they took per picture. Work on the graphics chip was not slowed down. With compiled code switched off on the Mac, Safari's engine takes 8.2 seconds for a picture that took the slow phone 9.9. So the page probably runs without compiled code.

**What we do instead.** The page times that calculation before it shows anything. Above 8 ms it reloads itself, once at most ([`pageSpeed.ts`](../src/device/pageSpeed.ts)). If it is still slow when the outlines are saved, it reloads there and carries on with the same screen.

**Evidence.** The cure has worked by itself in the one logged visit since it was built: 13 ms when opened, 1 ms after loading again [P].

**Limits.** One phone. We do not know the cause, nor whether other phones do it. The Mac and the simulator do not show it. The factor of 13 to 34 assumes 1 ms as normal, on a clock that counts in whole milliseconds.

**A lead that we have not tested.** On iOS 27, WebKit runs some pages without compiled code on purpose, as part of a protection called Enhanced Security. A [bug report](https://bugs.webkit.org/show_bug.cgi?id=324968) measures slowdowns of about 4 to 55 times for pages opened over plain `http://`. Ours is served over `https://`. Whether the way a page is first opened can still set that protection off is worth checking.

**How new.** *Problem partly known; for the cure we found nobody describing it.* A [WebKit report from 2022](https://bugs.webkit.org/show_bug.cgi?id=235114) describes pages that are stuck at one of two speeds until they are reloaded or brought back to the front. We found no page that times itself and reloads. We searched for slow JavaScript on iOS that a reload cures, and for detecting missing compiled code.

---

## 9. The outline model remembers what it saw, so it has to be reminded

**The problem.** The page follows the object through the film with an outline model. Sometimes the person taps on something meanwhile, and the same model has to answer a question about another picture. After that, its outlines of the film came out differently.

**What is normally done.** Models such as [SAM 2](https://arxiv.org/abs/2408.00714) and [EdgeTAM](https://arxiv.org/abs/2501.07256) keep a memory of recent pictures. A program that runs them directly can keep a separate memory for each object. Here EdgeTAM runs inside Google's MediaPipe, in a browser, and follows one object at a time. An open model takes about 300 MB, so a second one is out of the question.

**What we do instead.** After any interruption, the model is shown the tapped picture again (before version 21, the picture it last started from, see entry 17), and then the last 16 views it had looked at, in order. Then it goes on (`Follower.interrupt` in [`followObject.ts`](../src/cutout/followObject.ts)). Things with thin parts get two looks per picture, so there it is 32.

**Evidence.** With 6 pictures, outlines differed by 1 to 3%. With 16, the model went on exactly as if nothing had been asked [C, `followObject.ts`]. How many scans that was tested on is not written down.

The number has a likely explanation, which we did not test. EdgeTAM's code keeps full memories of [the last 6 pictures, but short notes on up to 16](https://github.com/facebookresearch/EdgeTAM/blob/main/sam2/modeling/sam2_base.py), called object pointers. Showing it 6 restores only the first kind.

**Limits.** It costs up to 17 extra looks per interruption. Going on after a *pause* is not exact: there the views are worked out again from saved outlines, and outlines differ by 1 to 3% of their area [D].

**How new.** The memory is *known*; it is how these models work. For replaying it to get the same outlines, *we found nobody describing it*. We searched for interrupting and resuming SAM 2 and EdgeTAM, and for replaying frames.

---

## 10. All cameras placed, and the result still wrong

**The problem.** Everything rests on knowing where the phone was. The solver reports how many pictures it could place. That number can be perfect while the answer is wrong.

**What is normally done.** The count of placed pictures and the average error in pixels are used as signs of success. That repeated patterns fool solvers without an error is [known](https://arxiv.org/abs/2309.02420), and is usually met by filtering suspicious pairs of pictures.

**What we found in Splat.js** [R10, R11]. In the first two scenes it reported every picture as placed.

| Scene | Error |
|---|---|
| Plain desk (computer-made) | half of the cameras more than 33 degrees off |
| Wood grain (computer-made) | the worst 47 degrees off, and 0.2 once fainter detail was accepted |
| Solver option `uiYield` switched on | a third of the cameras up to 7 degrees off; without it all within 0.2 |
| 22 of 39 pictures of a real scan | one stretch 18 to 20 degrees off |

**What we do instead.**

- *Ask the phone.* Its motion sensor felt how it was turned. Each camera is compared with up to six before and six after it. If it disagrees with more than half of them by over 5 degrees, it is dropped ([`sensor.ts`](../src/shape/cameras/sensor.ts)). Only neighbours count, because the sensor drifts.
- *Start from a phone's lens.* Splat.js first assumes a focal length of 1.2 times the picture's longer side. Phones film at about 0.8.
- *Refuse weak placements.* A camera has to explain 60% of its points, where 25% was enough before ([`solverFixes.ts`](../src/shape/cameras/solverFixes.ts)).

**Evidence.** The last two fixed most failed scans [R11]. In the newest iPhone scan all 108 cameras were placed, and all 108 agreed with the motion sensor [P].

**Limits.** The sensor feels turns and not places, so a camera that looks the right way from the wrong spot passes. If the person refuses access to the sensor, the check is missing. A cube on a completely plain desk still comes out wrong, with a warning [R10]. All this concerns one version of Splat.js, `9f698ab`. Newer ones have a check for contradictions of their own.

**How new.** *Known, used as published.* Motion sensors have long been combined with cameras. The findings about the option and the settings of Splat.js are our own.

---

## 11. One picture of the underside is enough, once the rest is known

**The problem.** People film round an object, and at the end tip it up for a second to show the bottom. In a real scan of a cube, 4 clear pictures showed the underside, out of 108. The finished cube had a plain grey bottom, and no message said so.

**What is normally done.** An object that was turned over is filmed all round once more. The two sets of pictures are then joined ([PFGS](https://arxiv.org/abs/2510.15386)), or the object is followed without a break while it is turned, with a depth camera ([GTR](https://arxiv.org/abs/2505.11905)). Our own build needs at least 5 pictures of each way the object lies, because fewer give no shape that could be joined.

**What we do instead.** By then the object is known from its other sides. So a leftover picture needs no shape of its own. It only has to be laid over the object, in the right way ([`strays.ts`](../src/shape/joining/strays.ts)).

![The known object is turned in 3,000 ways, the way that fits the picture best is found, and the picture then paints the side that was missing.](figures/single-picture.svg)

1. *Try all turns.* 3,000 evenly spread turns are drawn with 700 points, 32 pixels wide. Size and place follow from the outline. The best 30 are improved with 1,500 points, and the best 5 of those with 5,000.
2. *Score.* A pixel on one side of the outline only costs most. Next comes a wrong colour, after allowing for a different light in the whole picture. A side that nobody has filmed may have any colour, at a cost of 0.6 of a wrong one. Otherwise the unknown side would fit everywhere.
3. *Doubt.* The best way has to be clearly better than the best one that is over 25 degrees away. If it is not, a neighbouring picture may help: the object mostly lay still from one picture to the next, so a picture that is sure tells where to look for the one beside it.
4. *Use only what is new.* A picture that shows less than 5% of the surface for the first time is not used. What is left is lined up exactly by its outlines, checked against the others, and then paints.
5. *Do not wait for the answer.* Mostly no picture is used: of 261 test builds that had such pictures, many of them of the same scans, 46 used one. So the final surface is measured in the meantime as if none were ([`betting.ts`](../src/shape/work/betting.ts)). If one is used after all, the work stops and starts again with it. The object is the same to the last byte either way (6 real scans). On a Mac, two scans that used none were finished 1.5 and 1.8 seconds sooner, and one that used four 0.3 seconds later. In Safari's engine two scans gained 1.2 and 0.3 seconds.

**Evidence.**

*Computer-made, right answer known.* Seven objects, with 40 pictures standing and only 2 + 2 pictures of each turned over. Of those 28 single pictures, 11 were used, and none was more than 1.3 degrees off.

| Object | Pictures used | PSNR without | PSNR with |
|---|---|---|---|
| Sneaker | 2 | 16.7 | 18.7 |
| Mug | 2 | 16.7 | 18.3 |
| Teapot | 2 | 19.1 | 20.2 |
| Cube | 2 | 18.1 | 19.0 |
| Box | 1 | 17.5 | 18.3 |
| Figure | 2 | 19.7 | 20.3 |
| Can | 0 | 17.5 | 17.6 |
| **Mean** | | **17.9** | **18.9** |

SSIM rose from 0.695 to 0.724. The overlap of the outlines (IoU) stayed at 0.973. One run of each, so differences around 0.5 dB may be luck (entry 7).

*Real.* In the cube scan above, 13 leftover pictures were tried. The 4 that show the underside were used, and no others. The object now has its yellow side, judged by eye.

**Limits.**

- A round thing without a pattern, or one that looks alike on several sides, fits in more than one way and is left out. That is why the can gained nothing.
- The limits for a good fit were set on these same scans. The first ones were too loose: in two other scans with known answers, a wire basket and a mug, three pictures were used that were 32, 134 and 147 degrees off. They are tighter now, but the closest right and wrong fits are not far apart.
- A picture that is cut off at the edge, or has a hand in it, is not tried.
- Joins between the new side and the rest can show a thin line in the colour of the neighbour.
- One picture takes about half a second on a Mac. It has not been timed on a phone.

**How new.** *Known idea, new combination.* Finding how a known object is turned by drawing it and comparing is standard, for example in [MegaPose](https://arxiv.org/abs/2212.06870). Joining an object that was turned over is known as well. We found nobody who uses the first to add single leftover pictures of the underside to a scan. We searched for scanning flipped objects, unseen undersides, and registering one picture to a partial reconstruction.

---

## 12. Share links that cannot cost anything

*Dropped on 2026-12-25, before it was ever online: a finished object is now packaged as a file instead. The code is in commit `b452427`, in `share/`.*

The idea was to keep shared objects in Cloudflare's Workers KV, a store meant for small settings, on a plan without a payment card. When an allowance is used up, Cloudflare answers with an error and not with a bill. Our own limits were lower and came first. Links ended after seven days by the store's own expiry, and a secret in the sharer's browser decided who may delete. It worked in Chrome and in Safari's engine against a stand-in for Cloudflare's store, and was never tried on Cloudflare itself.

**How new.** *Known, used as published*, in a use it was not made for. KV [allows values of up to 25 MB](https://developers.cloudflare.com/kv/platform/limits/).

---

## 13. One lost link between two pictures can tear an object in half

**The problem.** A chrome case, filmed for some ten seconds without touching it, came out torn. Only 8 of 32 pictures were used. We blamed the reflections.

**What is normally done.** The solver places one camera after the other and then adjusts all of them together. What it reports afterwards is how many cameras it placed, and how well the points it kept fit them.

**What we found.** The reflections were the smaller cause. The solver had lost one link between two pictures. It put the next camera in the wrong place, and all after that were placed relative to it. It reported no error, because it had thrown away the matches that disagreed.

**What we do instead.** Those thrown-away matches are the evidence ([`mend.ts`](../src/shape/cameras/mend.ts)).

1. For every two pictures, count how many of their matches agree with where their cameras are now.
2. Take the middle value for each camera. In 14 scans, right cameras had 92% or more, except one with 69%. Wrong ones had 0 to 89%.
3. Cameras below 90% are taken out and placed again, using only points that the right cameras see. So are pictures that the solver never placed.

**Evidence.** The chrome case went from 8 to 24 of 32 used pictures, and is whole. On a computer-made mug the worst camera went from 23.5 to 0.2 degrees off, though the finished mug looked the same [R11].

**Limits.**

- The limit of 90% was set on those same 14 scans. A right camera that falls below it is placed again, which did no harm in the cases seen.
- It cannot bridge a true gap. In a film of a white earbud case the phone swung 35 to 40 degrees between two pictures and 5 matches were left. 25 are needed, so 10 of its 25 pictures stay unused.

**How new.** *Known idea, new setting.* Finding wrong cameras by pairs that contradict each other is an established part of structure from motion. We did not search for this exact version.

---

## 14. Thin things are lost for good after one bad outline

**The problem.** The arms and rims of glasses are a few pixels wide. In a careless film of a pair of glasses the outlines were good at first. Then the arms disappeared, and pieces of table came in.

**What is normally done.** A model that follows an object through a film goes on from its own last answers. That works well for solid things.

**What we found.** One picture was enough. The glasses were blurred and cut off by the edge of the picture. The model gave an outline with a piece of table in it, with confidence 0.63, and it was accepted. Every later question was built on it. Before that picture nearly all marked places were found, and after it 1 to 8 of about 10.

**What we do instead** ([`followThin.ts`](../src/cutout/followThin.ts)). An outline may be shown to the person without being good enough to go on from. The page goes on only from outlines that are both sure and whole. With any doubt, the model is shown the picture that the person tapped again. It also looks twice at every picture: once to see where the glasses went, and once close up.

**Evidence.** We marked 96 places on the glasses by hand, over the whole film. The old way covered 33 of them, the new way 94. The old way also took in one marked place of the background, the new way none. All 39 pictures can now be used, and the result is a whole pair of glasses, judged by eye on a Mac.

**Limits.**

- The rules were tuned on this same film.
- Four computer-made pairs of glasses are still poor: they overlap the truth by 0.16 to 0.53, and one of them got worse, from 0.59 to 0.53. Differently coloured hinges still make the arms disappear.
- The lenses are not in the result.
- On two of those four scans a picture takes about twice as long. It has not been timed on a phone.

**How new.** *Known idea, new setting.* That such models drift is well known. We did not search for this exact cure.

---

## 15. Fewer pictures look like free speed, and are not

**The idea.** The build of a long scan with 108 pictures took 65 seconds on the iPhone. Many of its pictures look nearly the same. Leaving out the doubles, and adjusting the cameras less exactly in between, should cost nothing.

**What happened.**

| Change | Gain on a Mac | What it broke |
|---|---|---|
| Leave out doubles, down to 72 of 80 pictures | Up to a tenth of the time | A teapot lost its whole second side: from 22.2 to 19.1 dB |
| Adjust the cameras less exactly in between | About 1 second | A can came out with one side 143 degrees off, 4 times of 4, against 0 of 4 before |

In both cases the cameras fitted the pictures as well as before. The step that joins the sides tipped over: it stood so close to the edge that a very small change was enough.

**What we do instead.** Both were taken back. Joining has to become steadier first. One change was kept: solving four rows of the camera equations at a time takes about three quarters of the time in Safari's engine, and gives the same object to the last byte.

**Why this is here.** An average over many scans hides it. Over 18 scans the mean fell by only 0.4 dB, while two objects were ruined. So every scan is now compared with itself, one by one.

**How new.** *Known, used as published.* A failed experiment, written down so that nobody repeats it.

---

## 16. Two sides that share nothing seem to fit perfectly

**The problem.** A mug was turned by hand in six steps of about 60 degrees while it was filmed. In 9 of 12 such films the finished mug had at least one side 89 to 180 degrees off, with no warning.

**What is normally done.** Two measured parts are laid over each other, and every place where they disagree costs points. The way with the fewest points wins.

**What we found.** Each part is a thin shell: only the side that was filmed. Turned to face away from each other, two shells share no spot at all. Then nothing can disagree, and the cost is zero. The right way pays 10 to 20 points for small differences, so it loses.

![Left: two parts of a mug overlap, and small differences cost points. Right: they face away from each other, nothing is compared, and the cost is zero.](figures/nothing-shared.svg)

**What we do instead** ([`join.ts`](../src/shape/joining/join.ts)). Every way now gets two numbers.

1. *What speaks against it.* This decides whether a way is any good, as before.
2. *Its price.* It starts from the first number. Up to 20 points are added when less than 6% of the spots show in both parts. This only decides between several ways.

The print helps in the same careful manner. Until now it either decided alone, or was thrown away when more than three places contradicted it. Now a likely match makes a way 12 points cheaper, and proves nothing.

**Why two numbers.** The first version had one. An independent review showed what it broke. A book-shaped box, filmed from above and turned over, truly shares almost nothing, and it lost a side. A wrong hint could also stop the search before the right way was tried. Both are tests now.

**Evidence.**

| What | Before | After | Kind |
|---|---|---|---|
| Films in which a side ended 89 to 180 degrees off | 9 of 12 | 1 of 12 | One computer-made mug, filmed 12 times through the page |
| Bench | 20.0 dB | 20.0 dB, single sets between -0.1 and +0.2 | 17 computer-made scans, with their true outlines |
| Juice box and cubes | right | right, same pictures used | 4 real scans, on the Mac |

**Limits.**

- The numbers 20, 12 and 6% were set on the same scans that they were tested on.
- Print alone would be wrong. On the juice box, whose front and back look nearly the same, folding one onto the other matches in 62 places and is contradicted in 9.
- In three more of the 12 films one side was still about 30 degrees off, and in another only one position was left. The cause lay elsewhere, see entry 17.
- The bench used the true outlines, and that hid a fault. With the outline model's own, a carton turned over once came out with one side 145 degrees off. Its front and back look alike. Folded onto each other they were the best way before they were lined up exactly, and by far the worst afterwards. Now, when the best way contradicts itself, all are lined up and compared again. The bench is run with both kinds of outlines since.
- One more safeguard did harm. It threw out the loosest part when the average misfit was above 15, and the back of the real juice box went missing. Over 34 scans it never once helped. Now each pair is judged by itself: of 588 right pairs none had a misfit above 22, and above 30 a pair is called contradictory.

**How new.** *Known idea, new setting.* That a fit must also reward overlap is well known where laser scans are joined. We did not search for this exact version.

---

## 17. The outline model forgets a handle for good

**The problem.** In 4 of the 5 films of a mug that we measured, the outlines lost the handle at some point and never got it back, although it was in plain sight again. Without the handle nothing tells how far a plain mug was turned, so sides were joined about 30 degrees off, or left out.

**What is normally done.** A model such as [EdgeTAM](https://arxiv.org/abs/2501.07256) is shown the object once, and then follows it by what it remembers. When it loses the object, a program can show it another good picture and go on from there. We did that too, when a hand hid the mug.

**What we found.** That other picture stayed the model's idea of the object. If the handle was behind the mug in it, the handle was no longer part of the object, for the rest of the film.

**What we do instead.** The other picture is now only used while the hand is in the way. As soon as a picture works without that help, the model is shown the one that the person tapped, then the last good views from before and after the hand, and goes on from those ([`followObject.ts`](../src/cutout/followObject.ts)).

**Evidence.**

| What | Before | After | Kind |
|---|---|---|---|
| Pictures that miss more than 4% of the object | 153 | 47 | 23 computer-made films |
| Pictures with more than 4% too much | 28 | 27 | The same |
| Looks at the model for each picture | 1.58 | 1.99 | The same |
| Mug films in which every side is right, within 2 degrees, and none is left out | 2 of 12 | 12 of 12 | One computer-made mug, filmed 12 times |
| Bench with the model's own outlines | 18.4 dB | 18.9 dB | 20 computer-made scans |

The last two rows include the change to joining in entry 16. Nearly all of the gain on the bench is one carton, which went from 9.7 to 19.3 dB.

**What we tried first, and dropped.**

- *Asking twice*, once with each memory, and taking what only the older one saw. It helped only because it also showed the tapped picture again.
- *Going back straight after every restart, without the views from before.* It scored just as well on the bench. An independent review showed the catch with a simulated model: once the object shows another side than in the tapped picture, the model no longer recognises it, restarts, and forgets again. Every later picture then costs six looks instead of one, which a phone cannot keep up with.
- *Showing the tapped picture again every 4, 5 or 8 pictures.* It brought the handle back just as well. But it took two to three times as many looks, and a shoe came out worse, by up to 2.3 dB.

**Limits.** It is one mug, and computer-made. A hand that turns the object is now taken for a part of it a little more often. Those are pictures that the build leaves out anyway, because the object moves in them.

**How new.** That such models drift away from the first picture is *known*. For going back to it after every restart, *we found nobody describing it*, but we did not search for that in particular.

---

## 18. A shape cannot vouch for the guess it was made from

**The problem.** A real bottle was turned by hand, about 60 degrees at a time, while the phone hardly moved. Each side was filmed from within 1 to 27 degrees. In eleven scans that went well, every resting position had 32 or more. From so narrow a view no depth can be measured. Two of the six sides came out as made-up shapes, 1.9 deep instead of 0.75, and one of those pulled a good side 28 degrees along with it.

**What is normally done.** Each side is measured by itself, and then the measured parts are laid over each other.

**What we do instead** ([`makeObject.ts`](../src/shape/makeObject.ts)).

1. A side that was filmed from within less than 30 degrees borrows the pictures of the sides that its print ties it to. Together they see enough to measure a shape.
2. A side with nothing to borrow is left out, and the page says so.
3. While somebody turns the object, pictures now come faster the faster it turns, up to five a second ([`framePicker.ts`](../src/capture/framePicker.ts)). Before, the bottle could turn by 45 degrees between two of them.

**The trap.** A borrowed shape is built on the print's guess of how the object was turned. Such shapes therefore agree with the guess, whether it is right or not. A side that was 6% out of place gave the bottle two necks, and still had the best score of all. So where a shape is borrowed, only the pictures are compared: the outlines and the print, which know nothing of the guess.

**Evidence.** One real film, played into the page twice as if it were the camera, which gave two sets of pictures. Both versions built each set four times, with the same random numbers.

| | Before | After |
|---|---|---|
| Finished bottles with a torn or invented shape | 3 of 8 | 0 of 8 |
| Pictures used of the first set (60) | 15, 15, 15, 15 | 21, 28, 28, 28 |
| Pictures used of the second set (53) | 14, 17, 22, 22 | 15, 15, 23, 23 |

Eleven other real scans and films used the same number of pictures as before.

**What we tried, and dropped.**

- *Following the turn from picture to picture*, with the place of the bottle read off the table. It worked by itself, and gave the finished bottle nothing.
- *Trusting the outlines less.* A step closed in one place and opened in another.
- *Laying the left-out pictures over the finished bottle one by one.* On its blank back they fit anywhere. They were used in one of eight builds, and chewed that back up.
- *Being less strict with sides that face away from each other.* The test for it showed that the reason we had for it was wrong.

**Limits.**

- It is one film of one bottle. In one of the eight builds the older version used more pictures, 22 against 15.
- The blank back is still missing, and the page says so. The label does not line up exactly.
- That is probably as far as this film goes. Solved by itself, the bottle gave only about 130 points, and every lens from 0.85 to 1.01 of the picture's height fitted them equally well. Moving the phone part of the way around after each turn is still what helps most, and the page asks for it.

**How new.** *Known, used as published.* That a test must not use what went into the answer is a rule of statistics.

---

## 19. A broken camera solve needs another start, not another lens

**The problem.** On carelessly filmed scans, most of the wait after filming went into one step. When Splat.js places fewer than 60% of the pictures, it concludes that the lens must be unusual, solves the scan again for six lenses, and then once more for the best of them.

**What we found.** We let it solve seven recordings of four of the films with four lenses and five starting pairs each. The solver builds on two pictures, and a scan often hangs together by a few pictures in the middle. Which two it starts from, and its random numbers, decided how many pictures found their place: 8 to 23 of 31 in one film, with the same lens. All lenses from 0.80 to 0.96 of the picture's longer side reached the same best result. In the logs of 459 such searches, only 16 ended at one of the three longest lenses.

**What we do instead** ([`starts.ts`](../src/shape/cameras/starts.ts)). Start again from another pair, each time with a slightly different lens a phone may have, and stop as soon as 60% are placed. If no start places more than the first solve did, the first one stays.

**Evidence.** Three recordings that need this, each built with the same random numbers before and after: six times for the two of the glass jar, four times for the earbud case. On the Mac, four at once.

| | Finding cameras, before | After | Pictures used, before | After |
|---|---|---|---|---|
| Glass jar, first recording (31 pictures) | 13.0 s | 7.7 s | 18.7 | 21.7 |
| Glass jar, second recording (31) | 13.3 s | 9.3 s | 19.8 | 18.8 |
| Earbud case (25) | 7.5 s | 6.2 s | 15 | 15 |

Scans whose first solve works never get here. All 20 computer-made scans came out identical.

**Limits.**

- The number of pictures still varies a lot from run to run, before and after: 14 to 23 for the jar. The gain is time. More pictures on one recording and fewer on the other is no more than luck.
- The order of the starts was chosen on these same recordings.
- A scan that was filmed zoomed in was the reason to be careful. Two copies of a real scan, cropped to lenses of about 1.1 and 1.4, needed no second start at all: the first solve corrected the lens by itself.

**How new.** *Known idea, new setting.* Trying several starting pairs is common, and Splat.js can do it too, for the solve that works. Using it in place of the lens search is what fits phones, whose lenses are all much alike.

---

## 20. A page that films must be complete before it asks for the camera

**The problem.** On an iPhone the page opened, the tapped object could not be lit up, and after filming came "Something went wrong". After a reload the camera had to be allowed a second time.

**What we found.** Web pages usually fetch their large parts only when they are needed. Here those were the outline model, the background workers, and the screen that builds the object. The page itself was there, but the connection was not. So everything up to the end of filming seemed to work, and the 89 pictures were filmed for a page that could not build. Cutting the connection right after opening the page gave the same messages in the same order. Why it was gone on that day is not known for certain.

**What we do instead** ([`tools.ts`](../src/tools.ts)). The page fetches all of its parts as soon as it opens. Nobody can start before they are here and the outline model is on its way. If something is missing, the page says so while there is still nothing to lose. The browser is told to keep the parts, because by default many hosts have it ask again every time, and that fails without a connection.

**Evidence.** A film was played into the page in Chrome, and the server was stopped for good at different moments:

| Server stopped | Before | After |
|---|---|---|
| Right after the page opened | Filmed, then an error | Says so, and does not ask for the camera |
| Before the object was tapped | Not tried | Object finished |
| While filming | Not tried | Object finished |

**Limits.** Tried on a Mac, not on the iPhone yet. On a slow connection the first visit waits longer before filming.

**How new.** *Known, used as published.* Fetching ahead is common for pages that work offline.

---

## 21. Taking the lamp off an object without taking its colours

**The problem.** A white earbud, filmed between a yellow lamp and a window, came out half yellow and half blue. The person's own shadow made the far side darker.

**What we thought first, and why it was wrong.** Phones change brightness and colour while they film. The table shows by how much: the same places on it were up to 26% brighter and 28% darker than usual from picture to picture, and their balance of red to blue moved by about 20% either way. We took that out of all 66 pictures and built the earbud again. The yellow and the blue side stayed. So most of it was real light, and not the camera.

**What we do instead** ([`evenLight.ts`](../src/shape/paint/evenLight.ts)). Light and paint look the same in one spot, but not between neighbours. Light changes gently as a surface curves. Paint changes at sharp borders, or on flat parts, where all is lit alike. So the page compares up to 60,000 pairs of neighbours that face slightly different ways, and finds the smooth light, by direction, that explains most of their differences. That light is divided out.

Three rules keep it from taking real colours:

1. *Sharp bends do not count.* At an edge, the colours of both sides run into each other.
2. *Pure colours do not count.* A green square holds almost no red, so a trace of red there looks like a great change of light.
3. *The whole surface has to speak for it.* Otherwise the few white parts of a cube decide for all of it.

**Evidence.** Seven finished objects, before and after. The numbers say how far the balance of red to blue moved, from the 5% of the surface that moved most one way to the 5% that moved most the other way.

| | Moved by |
|---|---|
| White earbud, lamp on one side | -15% to +17% |
| White bottle with a label | -12% to +6% |
| Coloured cube, under a warm lamp | -10% to +6% |
| Two other scans of coloured cubes | -2% to +3% |
| Juice box, car key | -1% to +2% |

It takes about 0.1 seconds on a Mac.

**Limits.**

- Colours that change gently around a round thing, such as an apple that goes from red to green, look like light to it and are partly evened out. We have not filmed one.
- Shadows with an edge stay, and so does the dark in a fold.
- Part of the lamp stays on the earbud. The strength was chosen by eye on these same objects.
- Our computer-made scans score 0.1 dB lower with it (19.09 to 18.98 dB, 20 scans), because their right answers have the light in them.

**How new.** *Known idea, new setting.* Telling light from paint by how fast each changes is [Retinex](https://en.wikipedia.org/wiki/Color_constancy), from 1971. Here the measured surface says where light may change at all.

---

## 22. The print was filmed sharp and mixed blurred

**The problem.** In the pictures of the earbud one can read the small "R" on its stem. On the finished object it was a smudge.

**What we found.** Up to six pictures decide the colour of every point. The surface is measured a little wrong, above all on plain white plastic, so each picture puts the "R" in a slightly different place. Mixing them blurs it.

**What we do instead** ([`paint.ts`](../src/shape/paint/paint.ts)). Paint once, roughly. Then bend every picture a little, smoothly, by a few pixels, to where it agrees best with that paint. Paint again, and repeat: four rounds, with one in five points. Where there is nothing to see, a picture stays as it was.

**Evidence.** The "R" can be read, the lettering and the orange on a juice box are crisper, and smears along the earbud's lower edge are gone. On 20 computer-made scans nothing changed: 18.98 dB before and after, and the same shapes. Used for the rough paint too, which helps to join sides, it made some of those scans worse, so only the final paint does it. It adds about half a second on a Mac.

**Limits.** It corrects where colours go, not the shape: a rim that was measured too soft stays soft. It cannot make anything sharper than the pictures.

**How new.** *Known idea, new setting.* Bending pictures until they agree is known from [colour maps for scanned rooms](https://dl.acm.org/doi/10.1145/2601097.2601134) (Zhou and Koltun, 2014). We bend by a coarse grid across each picture, as they do.

---

## 23. Half the pictures, but only while nothing is moved

**The problem.** While it films, a phone takes about three pictures a second and reads fewer than two. Of a real scan with 66 pictures, 31 had been read when filming ended. Reading and matching the others was the largest part of the 33 seconds that followed. Leaving pictures out had been tried before, and it cost a teapot its second side (entry 15).

**What we found.** That harm came from objects that were turned. One that nobody moved shows as much in every second picture as in all of them.

**What we do instead** ([`half.ts`](../src/shape/work/half.ts)).

1. Scans of 48 pictures or more are tried with every second picture first. A phone that falls behind while filming leaves out the others, never the newest.
2. That result only counts if the motion sensor agrees with the cameras, the object lay in one single way, at most one picture in twenty is of no use, and no two of those follow each other. Two in a row may be another side that was held up for a moment.
3. If the object lay still for a long stretch and was turned after it, every picture around the turn is added (`whichToAdd`). They are placed by the points that the found cameras know, and then all cameras are adjusted together. No second solve is needed.
4. Otherwise all pictures are used, as before. Half is not even tried when there is no motion sensor, or the guide saw a turn in a scan of fewer than 64 pictures.
5. With half as many cameras to find, they can be looked for before the scan ends for up to 80 pictures instead of 40, in the same memory.

**Evidence.**

| Scans | Before | After |
|---|---|---|
| Real earbud, 66 pictures, played in as a live camera on a Mac: wait after filming | 17.6 s | 9.1 s |
| The same in Safari's engine, with nothing done ahead | 28 s | 18.5 s |
| 8 computer-made objects that were not moved, 60 pictures, four at a time | 36 s | 18.5 s |
| Real cube, 91 pictures, not moved but wrongly taken for turned (see below), played in as a live camera on a Mac: wait after filming | 21.0 s | 11.2 s |
| 7 computer-made objects that were turned at the end, 90 pictures, four at a time | 60 s, 20.9 dB | 37 s, 21.0 dB |
| 20 computer-made objects that were turned or filmed badly | 18.98 dB | 19.02 dB |

In none of the 14 scans that were turned and tried with half was half accepted. The seven that were turned at the end kept every side, each within 0.2 degrees of the truth. (An eighth, a wire basket, fails either way.)

**Correction, 2026-12-25.** This page first said that the real cube had been turned at the end. Its pictures show that nobody touched it. A strip of a laptop's keyboard had been cut out together with the cube, so the end of the scan looked like another resting position, and the pictures around it were added. The times are right, but they say nothing about real objects that are turned. Only the computer-made ones do.

The adjustment at the end of step 3 is needed. Without it all added pictures seemed well placed, and yet the edges of the real cube came out wavy.

**After a pause (version 34).** Half was at first not tried once the filming had been interrupted, because the object may have been moved meanwhile. On the iPhone that made a scan of an earbud case take 63.5 s: the camera had stopped after 7 of 92 pictures, so all of them were worked through. But an object that was moved shows in the half too, as one that lies in two ways. Now half is tried there as well. On the Mac, two scans at a time, that case went from 65 to 49 s, and a cube that was flipped during a made-up pause from 70 to 53 s, with both halves joined as before.

**Which pictures first (version 35).** An iPhone read 64 of 88 pictures of a cube while filming. 44 were the half, and 20 more were the earliest of the others, which nobody ever needed. The needed ones, around the turns at the end, were read afterwards, in about 5 of 28 seconds. Now the newest of the others come first.

**Never start again (version 35).** A first stretch with fewer than 24 pictures of the half used to give up the half, with all cameras already right. In 3 of 4 live runs of that cube this made 14 to 15 seconds out of 6. Now all pictures are added to those cameras instead. Over 15 bench runs with other random numbers the mean stayed the same (18.34 and 18.32 dB). Of the five objects, a carelessly filmed mug lost 0.5 dB in all three of its runs, and a box gained 0.2.

**Waiting for one reader (version 35).** Cameras are looked for early when the scan seems to be over. That first waited until every picture was read, by one worker, and nothing ended the wait when filming went on or stopped. With reading slowed on the Mac to 0.77 seconds a picture, where the iPhone needed 0.42, the cube then took 33.5 and 34.0 seconds after filming. With all three changes it took 12.4, 16.2 and 21.7. On an iPhone the gain should be smaller, and is not measured yet.

**Limits.** It is not free. The 8 objects that were not moved lost 0.1 dB on average, and one or two more hundredths of their surface were slightly dented. Of those turned at the end, 5% of the surface was dented instead of 3%, most of it on the teapot, and the lower edge of the real cube is a little more ragged. On the real earbud no difference was visible. An object that is turned often, or early, gains nothing, and loses a few seconds when neither the guide nor a hand gave the turn away. The time on an iPhone is not measured yet.

**How new.** *Known idea, new safeguard.* Using fewer frames is common. Trying half first, and deciding by the result whether that was safe, is our own answer to entry 15.

---

## 24. Holding the phone still could ruin a good scan

**The problem.** A film of a glass jar sometimes gave "the pictures did not fit together", and sometimes an object, from the same film.

**What we found.** The failed scans ended with about nine pictures of one and the same view. The solver starts from two pictures. It lists the 40 pairs that share the most, and only then drops those between which the phone did not move. Pictures of one view share nearly everything, so nine of them fill the whole list. All 40 are dropped, and it gives up without a look at the good pairs.

**What we do instead** ([`starts.ts`](../src/shape/cameras/starts.ts)). When nothing on the list is of use, the other pairs get their turn, 40 at a time. When something is, nothing changes.

**Evidence.** Two saved scans that failed every time now give an object. A third, without the repeated view, comes out the same as before.

**Limits.** Only seen in a test that repeats the last picture of a film. A hand that holds a phone still should come close to that, but this was not tried. The two rescued scans use 13 of 40 and 15 of 41 pictures, against 21 of 30 for the one without the repeated view, so such pictures still do harm.

**How new.** *A fix for a weakness in the library we use.*

---

## 25. A shiny colour is not another colour

**The problem.** The underside of a real cube was filmed, measured and lined up correctly, and then left out. The owner was told that a side was missing, and to film it again.

**What we found.** Two sides may only be joined when the colours they both show agree. The green side lay on top in one half of the scan, right under a lamp, and on the side in the other. Under the lamp it was paler, and 44% of the compared places counted as another colour. The join scored 21.9, where 10 is the limit, although the shapes fitted to 1.1.

**What we do instead** ([`fit.ts`](../src/shape/joining/fit.ts), [`join.ts`](../src/shape/joining/join.ts)). Shine adds white. It makes a colour paler and leaves its hue. So there are two counts. The strict one, as before, *chooses* between ways of joining. The other leaves out differences that shine explains, and *decides whether the chosen way is good enough*.

**Evidence.** In five builds with different random numbers the same join now scores between -3.5 and 0.6, and all six sides of the cube are there. The first attempt used the tolerant count for both jobs. It turned a pale computer-made box by 179 degrees and moved a can from 0.8 to 1.7 degrees off. With the two jobs apart, both were as before.

**Limits.** Seen on one real object. White and grey things have no hue, so for them only the strict count exists.

**How new.** *Known physics, our own use of it.* That highlights shift colours towards the lamp's white is textbook knowledge. Choosing strictly and accepting leniently is our answer to what happened here.

---

## 26. What the outline model adds is told by where it is

**The problem.** A cube that nobody touched was reported as turned, with a side missing.

**What we found.** In 7 of 46 pictures a strip of a laptop's keyboard had been cut out together with the cube. The object's shape then changed from one picture to the next, which is how a turn looks.

**What we do instead** ([`looseParts.ts`](../src/shape/positions/looseParts.ts)). For every loose part of an outline we ask in how many other pictures the object is seen where that part could be. The keyboard got at most 0.28 of what the cube itself got, two shaded spots next to the cube 0.62 and 0.64, and loose parts of real eyeglasses 0.68 or more. The limit is 0.5.

**The trap.** That reasoning holds only while the object lies still. A reviewer who had not written it showed that an object of two parts, turned to lie in three ways, lost a real part in 40 of 60 pictures. So trimmed outlines are only used when they prove the assumption: the object has to come out as never having been turned, and at most a quarter of the pictures may be trimmed. Otherwise every outline stays as it was.

**One spot is one witness (version 33).** A part that is loose in more than a quarter of the pictures is taken for a part of the object. Whoever holds the phone still at the end takes nearly the same picture up to eight times, and a mistake in it is then there eight times. On a cube that nobody touched, a strip of the keyboard was in 10 of 39 outlines. It had been found and taken out correctly, all 39 pictures then showed one position, and the count still threw that away: the end of the scan was taken for another side and left out, with a warning that a side was missing. Now the share of the *sides* counts, where all pictures from within 10 degrees are one together. The same pictures and outlines give one whole cube, with two sets of random numbers. None of 20 computer-made scans and 15 replays of real ones changed. In live runs on the Mac it had happened in 3 of 7 with the version that was being tested and in 0 of 5 with the one before, but on the same pictures both failed alike [D].

**Limits.** The shaded spots stay in. An object that is turned *and* has such a strip gets no help.

**How new.** *Our own, from standard geometry.* Checking an outline against the other views is as old as carving shapes from outlines. Accepting the result only if it proves its own assumption is the part worth copying.

---

## 27. A hand is only a hand if something changed

**The problem.** The same kind of false alarm, from a wooden desk. In 12 of 67 pictures the glow of an orange cube on the wood passed for skin. Pictures with a hand are left out, so the scan fell into two pieces.

**What we do instead** (`realHands` in [`positions.ts`](../src/shape/positions/positions.ts)). A suspected hand is ignored when the details on the object say that it lies as before *and* its outline is whole. The second half matters. With the first alone, a finger that covered the tip of a car key was let through, and the finished key had a dent there.

**Evidence.** The untouched cube is one piece again, and half of its pictures are enough. The finger on the key is still noticed in 2 of its 3 pictures. In the third its outline is whole.

**Which outlines to compare with** (version 32). "Whole" means: like the outlines of the clear pictures taken shortly before and after. Next to a turn, some of those show the object lying another way. Just before a cube was flipped, up to 8 good pictures of it were therefore thrown out, and after filming more one of its edges came out wavy. Now only pictures count that show the object lying the same way, linked from one to the next by the details they share. In two runs of filming that cube once and then its underside, the first part kept 25 of 25 and 24 of 24 pictures, where it had kept 20 of 24.

What counts as a normal difference is still measured over the whole scan. Measured only nearby, the finger passed: the outlines around it were ragged too, and the finished key lost its tip. No score showed that, only looking at it did.

Six computer-made scans with hands in the picture score the same as before, 18.4 dB on average.

**How new.** *Our own.*

---

## 28. The phone may be held any way

**The problem.** A scan with the phone upside down gave an object that the floor had cut through. A half turn midway tilted it. A poster came out on its side.

**What we found.** "Up" was taken from the top edge of the picture. And the outline model does worse on rolled pictures: with an earbud upside down it chose the table.

**What we do instead** ([`quarters.ts`](../src/device/quarters.ts), [`videoTurn.ts`](../src/capture/videoTurn.ts)). Every picture is stored as the upright phone would see it, whichever way the screen shows it, so a scan has one picture size and the motion sensor fits without conversion. Gravity says where up is. The outline model is always shown the nearest upright quarter turn, and its outlines are turned back.

**Evidence.** The real cube, with its pictures turned on their side, upside down, by 90 and by 180 degrees midway, gradually, and swaying: six of six finished objects stand upright and have all six sides.

**Limits.** The turned films were made from upright ones on a Mac. No phone has been turned while filming yet. iPhones and Android phones give the angle of the page with opposite signs ([WebKit bug 254863](https://bugs.webkit.org/show_bug.cgi?id=254863)), so gravity is asked first.

**How new.** *Good engineering, not a discovery.*

---

## 29. Filming more costs what is new, not everything again

**The problem.** Adding the underside to a finished object took 65 seconds on an iPhone, where the first build had taken 25. The second build began from nothing.

**What we do instead** ([`kept.ts`](../src/shape/work/kept.ts), [`more.ts`](../src/shape/work/more.ts)). A build leaves in the phone's storage what it found in each picture, which pictures match, and where the cameras were. When the person films on, only the new pictures are read, and their cameras are found among the known ones. That counts only if the motion sensor agrees and at least nine in ten of the old and of the new pictures hold. If not, everything is solved again. All of this is the first thing to go when storage runs out.

**Evidence.** Mac, the same real cube, 48 or so pictures and then 33 of its underside.

| Two runs each, played in as a live camera | Before | After |
|---|---|---|
| First object | 8.1 s and 7.8 s | 4.6 s and 4.5 s |
| After filming the underside | 16.4 s and 16.7 s, underside missing | 10.9 s and 10.9 s, all six sides |

Against building the same pictures in one go, the cameras differ by 0.08 degrees in the middle and 0.27 at most. With the second part filmed in another room, the new pictures were refused after about a second and everything was solved anew.

**Limits.** The iPhone has not been timed. The shape is still measured again from the start, which is now most of the wait. It takes 1 to 2 MB of storage per picture until the scan is deleted.

**How new.** *Known idea.* Adding cameras to a finished solve is common. Doing it across a pause, in a web page, with a check that notices a changed room, is our own arrangement.

---

## 30. A trial has to leave nothing behind

**The problem.** Entry 23 tries a long scan with half of its pictures first. When that is not enough, everything is solved again, "as before". It was not as before. A computer-made can that is turned three times came out worse with each of four sets of random numbers, and once its label was up to 163 degrees off.

**What we found.** The solver looks at each detail a second time, more closely, and corrects its position by a fraction of a pixel. It writes the correction into the arrays it was given. After a trial that was turned down, half of the pictures therefore carried positions that suited the cameras just rejected, and the real solve began from those.

**What we do instead** ([`cameras.ts`](../src/shape/cameras/cameras.ts)). The solver gets copies. Its corrected positions are handed on together with the cameras that they belong to, and with nothing else.

**Evidence.** The can, turned three times, with a hand in the picture:

| Random numbers | Without a trial | Rejected trial, before | Rejected trial, now |
|---|---|---|---|
| 0 | 17.0 dB, 0.9 degrees off | 16.3 dB, 1.7 | 17.0 dB, 0.9 |
| 1 | 16.5 dB, 1.3 | 15.6 dB, 3.3 | 16.5 dB, 1.3 |
| 2 | 17.0 dB, 1.3 | 15.5 dB, 163 | 17.0 dB, 1.3 |
| 3 | 17.1 dB, 0.7 | 16.6 dB, 1.7 | 17.1 dB, 0.7 |

**The other side of it.** The leftovers did not always do harm. On two other objects, also with four sets of random numbers each, they happened to help: a mug that was turned over once loses 0.2 dB without them, and another scan of the can 0.3. Over all 20 test scans version 31 scores 19.00 dB and version 30 scored 19.02, so this buys no better average. It buys that a trial cannot turn a label round any more.

**What it teaches.** A single run showed a loss of 0.7 dB, which is close to what chance does. Only the repetition showed that it was always a loss. Switching off one suspect at a time then took a few minutes.

**How new.** *An ordinary mistake, worth telling because it hid behind chance.*

---

## 31. Two halves that never saw the same thing

**The problem.** An open case for earbuds, white all over, was filmed leaning back and then laid on its face. On the iPhone that object came out rough. Built again from the same pictures on the Mac, it lost the half with the earbuds in 3 of 4 runs that differed only in their random numbers.

**What we found.** The two halves share 1 to 2% of their surface. The first shows the front and the inside, the second the back.

- Joining looks for what matches in both. A way in which little can be compared counts as unproven, and rightly so (entry 6).
- Wrong ways, with one half folded over the other, share 14%. They fit badly, but they were ranked first. The best of them scored 10 to 13, above the limit of 10, and so the half was left out.
- The right way scored about 1 once it was lined up exactly. Nobody looked, because the limit came before the lining up.
- With one set of random numbers the search had not found the right way at all, only the same one back to front.

A higher limit would have been the obvious cure, and the wrong one. It would have let a folded case through.

**What we do instead** (`provenByOutlines` in [`makeObject.ts`](../src/shape/makeObject.ts), `clearest` in [`join.ts`](../src/shape/joining/join.ts)). When a join is in doubt, because it scores badly, contradicts itself or shares next to nothing, every way that was found is lined up exactly. Then only the outlines are asked: how far apart are the planes that touch the object, as seen from one half and from the other? Outlines need no shared surface, because both halves have a silhouette from every side.

A way is proven when four things hold. Its outlines fit about as closely as those within one half. Every clearly different way is at least 1.4 times as far off. Nothing else contradicts it. And it beats itself turned half round.

| Way of joining the case | Planes apart, in thousandths of the object's reach |
|---|---|
| Within one half | 8.8 |
| The right way, 3 runs | 7.4 to 7.6 |
| The same back to front | 14.4 to 16.4 |
| All others | 16.9 to 84.5 |

**Limits.** One real object has shown this so far. A cube fits its own outline on any side, so there it proves nothing, and colours decide as before. It is only done for two halves, not for three or more. In doubtful cases it takes about 2 seconds on the Mac.

**How we fooled ourselves on the way.** To know the right answer, we worked out from the pictures how the case had been turned, and took it to have stood upright at first. It leaned back by about 45 degrees, so every candidate looked wrong, the right one too. Drawing the measured halves over each other showed it at once.

**How new.** *Known parts.* Comparing silhouettes to line up cameras is old. Using it as the judge between ways of joining two halves that share no surface, only when the usual evidence runs out, is our own arrangement. We have not searched for an earlier example.

---

## 32. Pictures of one moment belong together

**The problem.** A real cube was turned over several times, and between the turns it lay still for only 3 to 5 pictures. All six sides were there in the end, but one corner was torn off, with crumbs of the next side's colour along the edge. The pictures show that corner sharply.

**What we found.** Such pictures are too few for a shape of their own. So each one was laid on the known object by itself (entry 11 tells how), and then lined up by its outline. One outline does not hold a picture firmly. The room knows how the cameras of one moment go together, so the error can be read off without knowing the truth:

| Pictures of the same moment | Apart from the first of them |
|---|---|
| Turned | 1.2 to 2.5 degrees |
| Moved | 0.6 to 3.7% of the object's reach |

Each of them passed the check of its outline. Together they contradicted each other, and an outline that lies a little wrong cuts off what it does not cover.

**What we do instead** ([`moment.ts`](../src/shape/joining/moment.ts)). Every picture says how the object must have lain in the room. The answer that is closest to all others is taken for the whole moment, the cameras are set as the room says, and all of them are lined up with the object as one. Every outline then has to agree. If one does not, somebody moved the object in between, and each picture is laid by itself as before.

**Evidence.** The corner is whole in 4 of 4 builds that differed only in their random numbers. In the unit test, pictures laid 2.5 degrees wrong, one of them 25, end up within 0.6 degrees of the truth.

**Limits.** One real scan has shown the damage and the cure so far. It needs a room in which the cameras were found.

**How new.** *Known principle.* Moving several cameras as one rigid group is common in photogrammetry. Reading the error of single placements off the room, without knowing the truth, is what made us see it.

---

## 33. A crumb fills nothing that was open

**The problem.** The measured surface comes with crumbs, so only its largest piece was kept. What someone taps may be several things, though. Of four boots one was left, and of a tea set the teapot. A real juice box lost its straw, which had come loose from it in the build. Nothing said so.

**What we do instead** ([`pieces.ts`](../src/shape/surface/pieces.ts)). Size does not tell a piece from a crumb, but the outlines do. Pieces are looked at from the largest down. One stays when it fills at least 1% of the outline that nothing before it fills, in at least half of the pictures. In the others it may be hidden.

**Evidence.** Shape match (IoU) before and after, all computer-made: boots 0.27 and 0.95, a tea set 0.24 and 0.85, a camera on a strap 0.73 and 0.80. Twenty other test scans did not change. Of eight real scans seven are the same to the last byte, and the eighth is the juice box with its straw.

**Limits.** Pieces that are moved against each other between two resting positions cannot be joined. Whether the outline model follows several things at once was not part of these tests, which used exact outlines, except for the real scans.

**How new.** *Known principle.* Explaining silhouettes is the idea behind shape from outlines. Using it to choose among pieces is a small step from there.

---

## 34. Sorting a model's bytes before compressing it

**The problem.** The outline model is 36.7 MB. It has to reach a phone on a weak signal, and free static hosting takes no file over 25 MiB.

**What we do instead** ([`pack.mjs`](../src/cutout/browser/pack.mjs), [`packed.ts`](../src/cutout/packed.ts)). The model's numbers are 16 bits long. Their first halves are much alike, and their second halves are close to noise. So within every megabyte we put all first halves together, then all second ones, and only then use gzip. The phone undoes it a block at a time with what the browser has built in.

**Evidence.** 36.7 MB as it is, 27.4 with gzip alone, 25.2 sorted first. Unpacked it has the same checksum as the original, and unpacking takes 0.2 s on a Mac (not measured on a phone). In two equal parts it fits free hosting with room to spare. The other model, for browsers that cannot run the first, gains almost nothing: 30.5, 26.8 and 26.7 MB.

**Limits.** This changes no number in the model, so it also makes nothing faster once the model is open.

**How new.** *Known.* Byte shuffling is common for scientific data. We only use it for a model on its way to a web page.

---

## 35. From a splat to a file that opens with a tap

**The problem.** Nothing on a phone opens a splat file. iPhones do open `.usdz`, but Quick Look draws textured surfaces, not splats. Turning splats into a clean surface is usually hard, because optimised splats float around it.

**What we do instead** ([`src/usdz`](../src/usdz)). Our splats are not optimised but laid on a measured surface like roof tiles, so every one says where the surface is, which way it faces and what colour it has. The page reads them back out of the finished file. In a coarse grid, each corner asks the tiles around it whether it lies in front of them or behind, and the mesh runs where that changes. It is then unfolded into patches that each face one of six ways, and painted from the tiles. The colours glow by themselves, because they already hold the light of the room and must not be lit twice.

**Evidence.** Eight real scans were converted and looked at from three to five sides: they look like their splats, and Apple's `usdchecker --arkit` passes all eight. The files are 1.9 to 2.9 MB, against about 3 MB for the splats. In Safari's engine on a Mac it takes 0.9 seconds.

**Limits.** Colours do not change with the angle, which ours do not either. A scan full of loose pieces (a glass jar) keeps a few edges where more than two faces meet. How the colours look in Quick Look on an iPhone is not checked yet.

**How new.** *Known parts.* Surface nets and texture baking are standard. That a splat file can be turned back into its surface this directly follows from how ours are made.

---

## 36. Several glimpses of the object must be placed in turn

**The problem.** Whoever tips an object over and then turns it a few times often leaves it for only a second each time. Such a glimpse makes no shape of its own, so its pictures are laid on the object as it is known from the rest ([`strays.ts`](../src/shape/joining/strays.ts)). A side that nobody filmed may have any colour. Each glimpse was laid by itself, and on a real cube two of them claimed the same unknown side: the first showed it green, which was right, and the second put red there. Two sides came out as a murky mix of green, orange and red.

**What we do instead** ([`inTurn.ts`](../src/shape/joining/inTurn.ts)). The surest glimpse comes first, and the rough shape and its colours are made again with its pictures. The next one has to fit what is known by then. If it no longer does, it is searched for once more at the end, with everything that the others showed.

**Evidence.** Replayed with the cameras that the iPhone had found, the cube has six clean sides, and the glimpse that had been a quarter turn off is used in its right place. Seven computer-made objects were cut down to 15 pictures of one way they lay, which go only part of the way around, and four pictures of every other way, in three variations. Before, 5 sides were added right and 3 wrong (more than 10 degrees off), now 7 and 2. Seven of eight real scans did not change by a byte, and the eighth looks the same.

**Limits.** The first glimpse has nothing to be checked against. If that one is wrong, the others may follow it. The two wrong ones above were such a case, a cube in both versions. Entry 37 is about that. Looking again takes about 1.5 seconds on a Mac, and only when there are several glimpses.

**How new.** *Known principle.* Adding pictures one at a time, the surest first, is how cameras are usually found. Here it is used for how an object lay.

---

## 37. All pictures of a glimpse must agree on one position

**The problem.** A single picture can be sure and wrong. A shadow, or a side that nobody has filmed and that may have any colour, can make a wrong way fit better than the right one. Of 188 glimpses with known answers (14 computer-made objects, four pictures each), 124 were laid right and 19 wrong, by up to 180 degrees.

**What we do instead** (`layAsOne` in [`strays.ts`](../src/shape/joining/strays.ts)). Between the pictures of one glimpse only the phone moved, and the room says by how much. So the first and the last picture propose ways in which the object may have lain, and up to four pictures judge every proposal together. They share one position exactly.

**What went wrong first.** In a first version every picture could shift the object a little for itself. That also got rid of the wrong ones, but in full builds it left out sides that had been right before. Wrong ways had fitted almost as well, because the object could lie a little differently in each picture. With one position for all, they no longer do.

**Evidence.** Of the 188 glimpses, 130 are now right and 2 wrong. In full builds, with the seven objects in three variations and eight others in one, 13 sides were added right and 2 wrong before, and 13 right and none wrong now. The limits were chosen with the same 188 glimpses, so on new objects the result may be a little worse. Seven of nine real scans did not change by a byte. The other two are cubes, and all six sides of both look clean.

**Limits.** An object that looks alike from several sides, such as a can or an apple, may still be laid wrongly. Which sides are found changed a little too: a box lost two, a figure gained four. If the first and the last picture are both sure of different ways, the object was turned in between, and every picture stands for itself as before.

**How new.** *Known principle.* Solving for one motion from several pictures is common. Here it decides how an object lay that is only partly known.

---

## 38. The depth of a picture need not be measured again when the object is laid anew

**The problem.** To lay a glimpse on the object, a rough shape is needed first. Afterwards the depths of nearly the same pictures were measured a second time for the final shape. On an iPhone that took 2.2 and then 4.1 seconds.

**What we do instead** (`stillHolds` in [`depth.ts`](../src/shape/surface/depth.ts)). How far away the object is in a picture depends only on that picture and the ones it was compared with. Turning or moving the whole object changes nothing. So the first measurement is made as fine as the final one, and is kept wherever none of those pictures moved against each other and no better one has come. New outlines may show that the object cannot be where a depth says. When that is so for more than 3% of a picture, it is measured again.

**Evidence.** In a real cube scan only the 7 new ones of 35 pictures were measured the second time. On a Mac everything after the cameras took 6.8 seconds instead of 8.2. In 14 computer-made builds most scores moved by 0.2 dB or less. The larger changes, in both directions, came from glimpses that were laid a few degrees differently, not from the kept depths. Without the 3% rule a duck lost 0.4 dB, with it 0.2.

**Limits.** Only scans with short glimpses gain from it. The time on an iPhone is not measured yet.

**How new.** *Plain engineering*, but the 3% rule was needed, and nothing but the scores showed that.

---

## 39. A glimpse in which the object was turned fits nowhere as a whole

**The problem.** All pictures of a glimpse share one position ([37](#37-all-pictures-of-a-glimpse-must-agree-on-one-position)). But somebody may turn the object without a break in the usable pictures. Such a glimpse then holds two positions, fits nowhere as one, and was given up whole. The underside stayed grey, and nothing was said about it. Whether it happened depended on which pictures the page happened to take: the same film gave a complete cube in one run and lost two sides in the next.

**What we do instead** (`partsOf` and `mostlyFilmed` in [`strays.ts`](../src/shape/joining/strays.ts)). The page already compares neighbouring pictures to see whether the object moved between them. Only groups of eight pictures and more were kept from that. Now the small groups are kept too, and a glimpse that fits nowhere as a whole is split between them. Each part then has to be as sure as a whole glimpse.

**The trap.** Splitting everywhere would have done harm. In 189 test glimpses with a turn in them it raised the pictures laid right from 68 to 116, and those laid wrong from 155 to 412. The parts were not too short: two pictures were as reliable as four. What mattered was how much of the object was known. A surface that nobody has filmed may have any colour, so wrong ways fit it just as well and look just as sure. So a glimpse is only split when at least 65% of the surface was filmed.

| Filmed when the parts were laid | Right | Wrong |
|---|---|---|
| 65% or more | 105 | 4 |
| Less | 21 | 48 |

**A measure that failed.** At first we asked how far around the object the cameras had gone. It separated the computer-made scans perfectly, at 100 degrees. Two real cubes, filmed all round but from above, only reach 87 and 98 degrees, and the repair switched itself off for the very film it was made for.

**Evidence.** The cube film that lost its underside, played to the page as a live camera and ended early: three of three runs now use two glimpses and three positions, with 43 or 44 of about 56 pictures. The version before used 36 of 57 and one position. One of the new objects was looked at from five sides, and all six faces are right. Four recorded scans come out the same to the last byte.

**Limits.** The 65% was chosen on the same scans that it is judged by. Only one real film shows the problem. A glimpse of an object that is mostly unknown is still given up when it was turned in the middle, and the page still does not say so.

**How new.** *Known steps, combined.* Asking how much is known before trusting a match is common sense. We had to learn that the certainty of the match itself does not show it.

---

## 40. Small splats where there is something to see

**The problem.** All splats were the same size, about 350,000 of them. That is too coarse for small print and for the border between two colours, which came out soft and toothed. It is also far more than a plain side needs. Making all of them half as wide takes four times as many, which a phone can neither hold nor draw smoothly.

**What is normally done.** Splats that are optimised split where the picture is still wrong, over thousands of rounds. We do not optimise ([1](#1-a-splat-can-be-built-without-optimising-it)), so there are no rounds.

**What we do instead** (`refine` in [`refine.ts`](../src/shape/paint/refine.ts)). The object is painted once with equal splats. That already shows where print and edges are. Parts where the colours differ or the surface bends get splats half as wide, the most detailed first, until a limit is reached. Plain, flat parts get wider ones. The small ones are painted from sharper pictures, 720 pixels wide instead of 480, which are made one at a time and thrown away again. The layer underneath stays coarse, because nobody sees it. How the small ones are shared out was changed later ([69](#69-the-small-splats-ran-out-before-the-small-print)).

**The traps.** A wide splat beside an edge sticks out over it, so parts next to a bend stay as they were. A border that runs exactly between two cubes of the grid showed in neither, so every cube also looks one step into its neighbours. A test found that one, not our eyes.

**Evidence.** On ten real and computer-made scans the number of splats went up or down by at most a third. On eight computer-made objects, five of them never used while this was built, the scores hardly move: seven stay within 0.2 dB, and a can gained 1.3, which is probably luck in how its sides were joined. The scoring pictures are too coarse to show fine print. Close up the difference is plain: the small text and the barcode on the can became readable. Building took up to 2 seconds longer on a Mac, on scans that take 20 to 55.

**Limits.** Print stays blurred where the pictures of it disagree. The time on an iPhone is not measured yet.

**How new.** *Known idea, new setting.*

---

## 41. A file format that tilts half of the splats

**The problem.** When light first moved over a scanned mug ([42](#42-light-that-stays-in-the-room)), the edge of the reflection looked like flaking paint. We first blamed our own surface, and smoothing that did help a little.

**How it was found.** We drew a perfect cylinder, made by a formula. One half was smooth. The other half had hard bands, each several degrees wide.

**The cause.** A turn is written as four numbers. The `.spz` format, version 2, stores three of them in 8 bits each, and the fourth follows from them. When the fourth is close to 0, a rounding error of half a step in the others changes it a lot. That is the case for every flat splat that faces away from the z axis. In our test directions the worst was 9.7 degrees off. A reflection moves twice as far as the surface turns, so it shows this clearly.

**What we do instead** (`FACE_DOWN` in [`tiles.ts`](../src/shape/paint/tiles.ts)). A flat round splat looks the same from both sides. So those that face away are stored lying face down, and then the fourth number is never small. The worst error fell to under 1 degree, without a byte more. The viewer lights whichever side it sees. The export to USDZ needs the true side, so face-down splats have an opacity of 251 instead of 252 out of 255, which nobody can see.

**Limits.** It only works for splats that are round and flat. Spark, the renderer, rounds once more when it loads the file.

**How new.** The weakness follows from the format's own description. We have not searched for whether somebody described this cure before.

---

## 42. Light that stays in the room

**The problem.** A scan has no light of its own. Whatever the lamp did to the object while it was filmed is painted on and turns with it, like a photograph wrapped around a block. Hand-made objects on our loading page looked more real than true scans, with far fewer splats, because their light stays where it is while they turn.

**What is normally done.** Splats carry extra numbers that change their colour with the direction they are seen from (spherical harmonics). These repeat the light of the room that was filmed, need pictures from many sides, and make the file several times larger. Methods that split a scan into material and light exist, but take long optimisation.

**What we do instead** ([`light.ts`](../src/viewer/light.ts), [`facings.ts`](../src/shape/paint/facings.ts), `gloss` in [`paint.ts`](../src/shape/paint/paint.ts)). Every splat lies flat on a measured surface, so the way it faces is known. The viewer lights each one by that, with a few fixed lamps, when it is drawn. How shiny the object is comes from the film: on something shiny, the same spot is much brighter in a few pictures than in the rest. This is one number for the whole object, kept in a spare byte of the file.

**Attempts that failed.** We first measured the shine for every spot. That gave patches, because a spot only glints when a lamp happens to be in the right place, so the map showed the lamps and not the material. We also tried to take slow waves out of the surface by laying gentle curves through it. It looked better on one earbud case. On three computer-made scans it gained nothing, and it cost up to 0.4 seconds, so it is not in the page.

**Evidence.** On a quiet Mac a frame takes no longer than before: 4.9 ms for a cube, against 5.4 to 5.5, and 6.2 for a mug, against 6.6.

**Limits.** One number cannot describe a shoe with a rubber sole and a metal buckle. How well the number matches the true material has not been checked. Shine that was filmed is only partly taken out, so some of it is still painted on. Files from elsewhere are shown unlit. The USDZ does not carry the shine yet. The time on an iPhone is not measured yet.

**How new.** *Known idea, new combination.*

---

## 43. The table colours the object, and every picture shows the table

**The problem.** White things came out beige or yellow. Nothing was wrong with the camera: on a wooden desk, the white side of a cube is filmed nearly white when it faces up, and clearly yellow when it stands upright. An upright side is lit mostly by what the desk sends back.

**What is normally done.** White balance: one correction for the whole picture. The phone does this already. It can't help here, because the light differs from side to side of one object. We tried four usual ways to guess the light from whole pictures. On the same scan their answers for red lay between 0.99 and 1.56 times green.

**What we do instead** (`withoutGround` in [`ground.ts`](../src/shape/paint/ground.ts)). The pictures are cut out with a margin, so each shows the table right beside the object. The motion sensor says which way is up. So for every side it is known how much of the table it faces, and what colour that light has. This is taken out of each picture before the pictures are mixed. Only the tint changes, not the brightness. A side that faces up stays as it was, and a white, grey or black table changes nothing.

**Evidence.** White surfaces, as red/green/blue with green as 1, in linear light:

| | facing up | upright | the desk |
|---|---|---|---|
| A cube | 0.96 / 1 / 0.93 | 1.31 / 1 / 0.57 | 1.37 / 1 / 0.67 |
| An earbud case | 1.19 / 1 / 0.76 | 1.37 / 1 / 0.66 | 1.86 / 1 / 0.41 |

For the test objects we drew the truth once more under plain white light. The distance in tint (a and b of the Lab colour space) fell on all five:

| | before | after |
|---|---|---|
| Mug, turned | 21.2 | 7.9 |
| Mug, laid on its side | 22.2 | 8.8 |
| Teapot | 18.5 | 7.9 |
| Shoe | 23.8 | 16.1 |
| Cat figure | 15.4 | 5.6 |

White surfaces on them went from about 1.38 / 1 / 0.68 to 1.00 / 1 / 0.89. Building takes no longer.

**Limits.** All of these stood on wood; the numbers in the formula were chosen on them, and other tables are only tested with made-up pictures. A lamp that is yellow itself is only partly taken out. Something that is truly cream may come out a little too white. What the film has lost can't come back: one cube's white side had almost no blue left, and stays slightly yellow. Without a motion sensor the usual way of holding a phone is assumed.

**How new.** That neighbouring surfaces colour each other is well known, and methods that calculate all the light of a scene handle it. We have not searched for whether a scanner has read it off the table like this.

---

## 44. Where depth fails, ask what the outlines and the print leave possible

**The problem.** White, shiny things came out lumpy, with peaks and craters. On a side without print the measured depth is wrong, and it is wrong alike in every picture. On a glossy white case 74% of the depths were too deep and 4% too near. Among the depths that looked clear, 57% were still too deep. So neither more pictures nor smoothing helps.

**What is normally done.** Methods that optimise add a rule that neighbouring points should lie smoothly, or use a trained network that guesses depth from a single picture. The first keeps an error that all pictures share. The second is a large download, and it guesses.

**What we do instead** ([`smoothShape.ts`](../src/shape/surface/smoothShape.ts), [`refused.ts`](../src/shape/surface/refused.ts)).

1. *Collect what is certain.* That is print which shows in nearly every picture facing it (a highlight wanders, and is gone in most), and the lines along which the outlines touch the object.
2. *Lay the smoothest shape through that.* It is a distance from the surface that bends as little as possible, found on 64 × 64 × 64 cubes.
3. *Let it vote where there is no print.* The depths hardly count there. Near print nothing changes.
4. *Ask the pictures.* By itself this fills a plain cup, because a cup and a solid block have nearly the same outlines. So the pictures are compared on every place that would be filled. They differed by 1.0 to 2.5% in brightness over false holes (three scans of two white cases), and by 5.0 to 5.5% over the insides of cups (three scans of two), where the shade moves from picture to picture. Above 3.5% the surface stays as it was measured.

**Attempts that failed.** Comparing larger patches of the pictures (more holes on most objects). A preference for depths near the outlines (the real case grew horns, since outlines leave roofs above an object). Smoothing over wide areas (crumbs, and ruffled print on a mug). Letting the smooth shape only add, never remove (a wedge on a case that had been turned).

**Evidence.** Share of the true surface with a hole deeper than 4% of the object's size, and the typical distance from the true surface in small cubes, of which 128 go across the grid:

| | holes before | after | distance before | after |
|---|---|---|---|---|
| Glossy case | 36.9% | 0% | 5.9 | 0.9 |
| Glossy case, turned over | 27.7% | 0.3% | 4.6 | 3.9 |
| Bulb | 0.1% | 0% | 0.36 | 0.28 |
| White cup | 0.3% | 0.3% | | |
| White carton | 0% | 0% | 1.4 | 1.8 |

A teapot, a mug, a shoe and a cat figure stay as good as they were. A real earbud case lost its lumps and peaks.

**Limits.** Flat plain sides bulge a little: the top of the carton by about one cube more than before. The turned case still has a hump. Chrome is mostly left as it was, because its pictures never agree. It takes about 0.5 seconds more on a Mac; the iPhone is not measured. The numbers were set on these same objects, and the 3.5% on only seven.

**How new.** *Known idea, new combination.* The smooth shape follows Calakli and Taubin (Smooth Signed Distance Surface Reconstruction, 2011). We have not searched for the test with the pictures.

---

## 45. Dots that light up on the object itself while it is filmed

**The problem.** People have to see what is still missing while they film. A ring around the screen showed directions, and nobody could tell which side of the object a gap in it meant.

**What is normally done.** Scanning apps on phones with a depth sensor, or with the system's own tracking of the room, lay a mesh or points over what was seen. A web page on an iPhone has neither.

**What we do instead** ([`surface.ts`](../src/capture/surface.ts), [`lights.ts`](../src/capture/lights.ts), [`dots.ts`](../src/capture/dots.ts)).

1. *A rough shape from outlines.* A ball is cut down by the outline of the object in every picture. The motion sensor says how the phone was turned, the outline where the object was. Where no picture shows the profile yet, a depth of 0.6 times half the width is assumed.
2. *A dot is lit when the build can use that spot:* three useful pictures, from places at least 18 degrees apart, none more slanted than 60 degrees. So the dots do not mean "seen", they mean "done".
3. *Every way the object lies has a shape of its own.* After a turn by hand it starts dark, until the phone went about 35 degrees around it.
4. *A dot stays where it came on* ([`pins.ts`](../src/capture/pins.ts)). The rough shape and the place that an outline gives are both off by some percent, and by something else every time. A dot that is placed anew with every outline therefore jumps. So each goes along with the 9 by 9 pixels around it, from one look at the camera to the next (15 a second), and with the other dots where there is nothing to see. The motion sensor says beforehand how far everything goes across the picture. Outlines are about half a second old when they arrive. They change only where the shape is thought to be. Between two looks a dot goes on by itself, but only as fast as it went at both of the last two: going on after a sudden move put up to 6% of the dots beside the cube. A dot comes back to that within seconds where there is nothing to hold on to. A dot that cannot be trusted goes out: one that an outline has beside the object, until the next outline has it on the object again, and all of them for a moment when they were lost and have to be placed anew.
5. *In doubt nothing is shown:* not while something moves at the object, and not when the outline does not fit the shape.

**Attempts that failed.** Telling by outline and colours that an object only looks turned (a shoe, seen past its end) undid most of those false alarms, from 9 to 2 over three runs of the same film. But it missed one real turn of a garden gnome, and filed pictures of a mug under the wrong way of lying. It was taken out.

**Evidence.** Computer-made films with known outlines. Share of dots further beside the object than 3% and 8% of its size:

| | over 3%, before step 4 allowed for turning | after | over 8%, before | after |
|---|---|---|---|---|
| Shoe | 5.9% | 4.3% | 2.3% | 1.5% |
| Cube | 5.3% | 2.6% | 2.3% | 1.4% |
| Mug | 4.0% | 3.8% | 1.5% | 2.0% |

Drawing takes about 0.1 ms per picture on a Mac slowed down four times, 20 ms at worst.

Whether dots stay on their spot was measured on real recordings, against the cameras and the surface of the finished build. A distance is from the spot of the surface on which a dot last came on, in shares of the object's size: the median, and what one in ten is beyond. The tissue box was filmed at 15 pictures a second. The cube and the white earbud case, which has no print, were only recorded at each kept picture, with a fifth of the object's size between two, so they are a harder test than filming.

| | dots placed anew with every outline | dots that stay (step 4) |
|---|---|---|
| Tissue box, distance | 12.6 and 24.1% | 2.3 and 13.5% |
| Tissue box, sliding in a second | 33 and 83% | 11 and 30% |
| Tissue box, jumps of more than 2% from one picture on the screen to the next | 21% | 6% |
| Tissue box, dots beside the object | 4.4% | 0.5% |
| Tissue box, share of the time with dots | 53% | 67% |
| Cube, distance | 8.3 and 18.2% | 2.6 and 6.7% |
| White case, distance | 10.5 and 29.2% | 6.1 and 16.0% |
| White case, dots beside the object | 1.8% | 0.2% |
| Jar with a lid, distance (3.7 seconds, and its cameras are only roughly known) | 13.5 and 34.9% | 10.9 and 36.7% |

Measured from where a dot came on for the very first time, also after it was out for a while, the worst tenth got worse on the cube (17.2 to 24.5%) and on the case (28.3 to 34.3%): a dot that was lost comes on again where the shape has it by then.

Each look costs 1.4 ms more on the Mac, on top of about 2 ms for judging the picture and finding the colours. When following took more than 12 ms three times in a row, the phone is slow. Then it is left out, and the dots are placed by outline and colours as before.

**Limits.** With only 7 looks a second and later outlines, one dot in ten still slides by more than 47% in a second (87% before). On things without print a dot is only as good as the outline. One film each, so small differences mean little, and the mug got no better. Not tried on an iPhone when this was written. Dots slide a little early on, while the depth is only assumed. Eyeglasses got no dots, because the outline model loses the wire. A long object can go dark for a moment when somebody walks past its end.

**How new.** *Known idea, new combination.* Shapes cut from outlines are decades old, and showing coverage on the object is common where there is a depth sensor. We have not searched for whether it was done in a web page from outlines and the motion sensor alone.

## 46. A side that was shown from one spot only

**The problem.** People film their way round an object, then tip it over and hold the phone still to show its underside. The pictures of that side all come from about one spot. They tell how the side looks and nothing about its depth, so it cannot be measured by itself and joined to the rest like other sides. Such pictures were found, placed in the room, and then dropped. The underside came out grey.

**What is normally done.** We have not surveyed this. The common advice is to go all the way round again after turning the object.

**What we do instead** ([`makeObject.ts`](../src/shape/makeObject.ts), [`moment.ts`](../src/shape/joining/moment.ts)).

1. *The sides that can be measured are joined first,* as before.
2. *What had no shape to be joined by is laid over the finished object.* For that it needs no depth of its own: the outline and the sides next to the new one tell how the object lay. This was already done for single pictures between two positions. Now it is done for whole positions, with up to four pictures of each.
3. *The pictures of a position are only used together,* with cameras that go together as the room says.
4. *A few that contradict the rest are left out,* mostly because a hand was still on the object. At least half have to stay.
5. *Nothing is used when the pictures disagree about how the object lay.* It was turned between them then.

**Attempts that failed.** Laid one by one, such pictures went anywhere on the blank back of a bottle. With step 4 missing, two pictures with a hand in them made all four go one by one, and a cube's green side came out with a hole and spilled onto the white one. With step 5 missing, two pictures of different sides of the bottle were forced together: it had been turned while only its blank back showed, and passed for lying still. Positions that were compared with the others and contradicted them got a second try at first, and one put a second label on the bottle. Now they stay out.

**Evidence.** Real scans only, each recorded once and built with and without this from the same pictures. One cube with a grey underside came out with all six sides. Another had all six already, and 15 more of its pictures were used. A bottle looks the same. An earbud case and two chrome glasses cases gave the same file. So it is one side gained in six scans, and none lost.

**Limits.** An object that is turned by hand from the start, in front of a phone that stands still, has no finished part to lay the rest over. That case is number 49. A chrome case shows the room and not itself, so nothing on it says for sure how it lay. The last step of the build takes longer when something is found, because the surface is measured again.

**How new.** *Known idea, new combination.* Finding how a known object lies in one picture is common. We have not searched for its use to finish a scan.

## 47. Glass made of splats, without the mosaic

**The problem.** The objects on our loading page are made of opaque flat splats that overlap, so that no gap shows. Glass cannot be made like that. Where see-through splats overlap, the glass is twice as strong, and every single splat shows as a tile.

**What is normally done.** We have not surveyed this. A splat file usually has one opacity per splat, and whatever shows through glass is either painted onto it or shines through a haze.

**What we do instead** ([`draw.ts`](../src/loading/draw.ts), [`cover.ts`](../src/loading/objects/cover.ts)).

1. *A glass splat does not carry a colour to mix in. It describes the glass:* how much light it adds, how much it takes away, and which way it bends what is behind it.
2. *Everything is drawn once, from back to front, into three pictures:* the opaque things, the shine of the glass, and the bending. Glass covers glass like any opaque splat does, so overlaps do not add up. An opaque splat in front wipes away the glass behind it.
3. *A last step puts them together.* It looks up what is behind the glass a little to the side, as the bending says, dims it, and adds the shine.
4. *A thin wall bends little, and a thick rim or base much.* That one number per splat, 0 to 1, is all that was added to the file.
5. *The drink reaches into the wall of the glass.* Real glass makes it look that way, and it leaves no dark gap between the two.

Two faults in how splats are laid came up as well, and were fixed for all objects. Long splats were only checked along their middle line and at their corners, so they covered small things beside them: 275 of 741 points measured on the feet of small figures were hidden. Now the whole edge is checked. And where two parts meet in a crease, slope and light were read across it from the other part, which drew streaks around the figures.

Foam needed a rule of its own. Splats are normally as large as the surface allows, and on a flat drink that made fine grain look like brush strokes. Where a texture is finer than a splat could follow, all splats there are now kept small, and each takes the colour of its middle.

**Evidence.** Looked at only, not measured against a real glass: a drinking glass with ten flat sides, from six directions and enlarged, in Chrome and in Safari's engine on a Mac. The cube and the glasses case, laid again with the new rules, look the same as before.

**Limits.** Only the nearest glass counts, so the back wall does not show through the front one. What is outside the picture, or hidden behind something opaque, cannot appear in the bending. It needs three pictures in place of one, and was not timed on an iPhone. This is for objects made by hand: a scan of a real glass still gets opaque splats.

**How new.** *Known idea, new combination.* Bending the finished picture behind glass is common in games. We have not searched for whether it was done with splats.

## 48. What a mirror shows is not its colour

**The problem.** A chrome glasses case was filmed all round, turned over by hand, and filmed again. The second position was laid onto the first instead of turned over, so the underside that had been filmed was thrown away and made up.

**What we found.** Sides are put together by their shape, their outlines and their colours. On chrome the colours are those of the room. In the right way the two positions show different parts of the room at the same spot, so the right way was punished for it: 19% of the places that were compared seemed to be surely of another colour. By the outlines alone it was clearly the best of all ways: 1.3% of the object's reach apart, and the chosen one 1.9%.

**What we do instead** ([`fit.ts`](../src/shape/joining/fit.ts), [`makeObject.ts`](../src/shape/makeObject.ts)).

1. *Ask each position whether its colours are its own.* Print stays where it is when the phone goes round the object. A reflection slides. So the colours of up to 600 places are compared between pictures taken 30 to 60 degrees apart, and we look at which share of the differences between places is gone.
2. *Colours count as much as they are the object's own.* On chrome that is not at all.
3. *A mirror is only put together when its outlines prove the way.* They have to fit as well as within one position, and clearly better than in any other way. Otherwise the side is left out, and the person is asked to film more. A missing side is better than a wrong one. How much better is in [60](#60-how-sure-the-outlines-of-a-mirror-have-to-be).
4. *When a position has been left out, the outlines are asked again about the others.* This holds for all objects. Before, one bad position could take a good one with it.

| Share of the differences that is gone | |
|---|---|
| Two chrome cases, three scans | 0.62 to 0.68 |
| Two cubes, two white cases, a carton, a car key, six scans of bottles, a glass jar | 0.10 to 0.28 |

**Attempts that failed.** How much the brightness of a spot changes does not tell chrome from a bottle with a glossy label. Comparing small patterns spot by spot did, but a printed cube came out close to chrome: near its edges the surface is measured a little wrong, and small spots then miss each other. Larger places, all taken together, do not have that weakness.

A case that looks the same from both ends fits nearly as well laid onto itself as turned over. People turn a thing over to show another side, so for a while we took the way that shows more. In a second film the case had been set upright and then put back the same way up. The rule laid that on as an underside nobody had filmed, and the object looked fuller for it.

The depths measured on chrome are wrong too, because they are partly those of what is seen in it. They bore holes and leave ragged edges. The smooth shape that closes such holes on plain sides is held back on chrome, because the room looks like print and the pictures never agree about it. Letting it work on anything that mirrors gave clean surfaces in all three scans of chrome. It also filled every real hollow of a computer-made mirror to the rim, so a chrome bowl would have come out solid. How well the depths agree from different directions does not tell the two apart: 18 to 24% of the picture pairs agreed at the false holes in chrome, and 14 to 63% where the same step wanted to change other objects. We took it out again. Since then it is back, with a check that asks each hole by itself.

**The caves, and how they are told from hollows** ([`bored.ts`](../src/shape/surface/bored.ts)). In three scans of chrome the depths had dug one connected cave out of the object, of 17 to 45% of its volume. What looked like separate faults (a loose strip under a long side, pits, ridges) was what the outlines had kept standing around it. What is seen in a mirror lies behind it, for every picture somewhere else. So hardly any depth ends at the bottom of such a cave: the few that went deepest dug it. Into a real hollow the pictures look, and many depths end at its bottom. On an object that mirrors, everything now counts as plain, so the smooth shape closes the holes, and one of more than 2% of the object stays open if enough depths end at its bottom.

| Share of the depths near the bottom of the hole | |
|---|---|
| Caves in three scans of two chrome cases | 0.23 to 0.28 |
| The same, 24 builds with a third of the pictures left out | 0.12 to 0.34, and once 0.50 in a small one |
| Hollows of two drawn chrome cups, also with pictures left out | 0.44 to 0.50 |

The limit is 0.39. The hollows it is set by are computer-made. No chrome cup was filmed yet, and the walls of the drawn ones come out torn, before as now.

**Evidence.** Ten of our recordings, built in the browser with and without the change. Eight came out as the same file to the last bit: the second film of the chrome case, a third scan of chrome, a white case, two glossy cubes, a glass jar and two bottles.

| | Before | Now |
|---|---|---|
| Chrome case, turned over | laid onto itself, 37% of it not seen | turned over, 9% not seen |
| Bottle, one of three positions fits nowhere | 30% not seen | 25% not seen, but the label in front is more blurred |

With 30% of the pictures of the first chrome film taken away at random, eight times, the way was wrong eight times before. Now it is right once, and the side is left out seven times. The second film never came out wrong. A foreign position added to ten real pairs never changed how the pair was put together. Before, it cost the white case its second side.

**Limits.** Glass keeps its colours by this measure when something is in it, as in the jar that was tested. An empty glass was not tested. A position of few pictures, or filmed from one spot, cannot tell, and then its colours are believed as before. A mirror that fits its own outlines in several ways loses the sides that were shown by turning it. With three positions or more, the outlines are only asked once two are left. The proof is rarely clear: with the whole page filming the two chrome films, once each, neither was proven, and one position was left out both times. In the second film that was a position that would have been right, and 30 pictures were used instead of about 60. None of this was timed on an iPhone.

**How new.** *Known physics, our own use of it.* That reflections move over a surface while its paint does not is used to separate the two. We have not searched for its use in joining scans.

## 49. A phone that stands still while a hand turns the object

**The problem.** Some people do not walk round an object. They hold the phone still and turn the object with a hand, a bit at a time. The room then shows every picture from about the same spot, so no resting position has a shape of its own. Two pictures of a cube from one spot do not say how deep it is. A cube filmed like that came out torn, with sides missing: 49 of its 57 placed pictures were not used.

**What is normally done.** We have not surveyed this. Turntable scanners know the turn, or have a pattern under the object. The common advice is to walk round it.

**What we do instead** ([`byHand.ts`](../src/shape/joining/byHand.ts)). This runs only when every position was seen from one spot.

1. *All positions together say what none of them says.* Once it is known how the object was turned in between, the phone might as well have gone round.
2. *Turns are tried, not calculated.* The known outlines leave a space for the object. A further position is tried at 24 turns on the table. Its own outlines cut that space, and where nothing is left although a picture shows the object, the turn is wrong. Colours that both see have to match.
3. *Small pictures find, finer ones finish.* The search runs on pictures some 20 to 60 pixels wide. How far a side was tipped over is then settled by finer colours, and the place by the outlines of all.
4. *Only outlines and colours of these pictures count, not their depth.* They lie some degrees off, and depth measured between them tore the surface.
5. *Nothing is believed before all are together.* The outlines of a position have to agree with the others, and it has to fit better than turned otherwise. What does not is left out. If too little remains, the scan is built as before.
6. *Every position that has a shape is tried as the start.* The start is judged as strictly as the rest, over a shape made from the outlines of the others alone.

**Attempts that failed.** The first version compared everything at one size and took 62.6 s for the last step instead of 8.1. Checking with small pictures only let a position through that lay half a turn wrong: a white side in warm light looked just like the yellow one. Finer colours told them apart, with the wrong way behind by 0.27 and more, and right ones ahead by 0.10 and more. Then two halves of the cube, each right in itself, were put together half a turn apart, and each vouched for its own. How well they fitted did not show it. What did was that nearly all of them were only a little ahead of their rivals: the one in the middle by 0.13 at most, against 0.21 to 0.35 when all was right.

The third mistake only showed in whole builds. The step was tried 19 times on one recorded set of measurements, with other pictures each time, and always found the right way. Eight whole builds, each with other random numbers, used it three times. In four of them the usual joining had already put two positions together wrongly, with the red side twice, and everything else was laid over that. Starting with the position that was seen from the widest angle was worse: refused six times of six, because that start itself ended up half a turn wrong. All others were right among themselves and vouched for each other, and once it was believed. The start had only been checked roughly, as its depths are its own. Without them it can be looked at like the others: in eight series a wrong start was behind by 0.16 to 0.25, and a right one ahead by 0.15 to 0.23.

**What live scans showed later.** The first evidence for this came from one recorded set of measurements, and it said more than was true: 8 of 8 builds used the step. That recording did not hold which pictures have a hand in them. When the same film was scanned live, a hand was seen in 37 to 46% of the pictures (33 runs). Above 40% the build believed in none of them, so by chance it took all hands seriously or none. With none, pictures of a moving object got into the positions. With all, half of the positions shrank to three or four pictures, fewer than the five a position needs, and never reached this step. Four changes followed:

1. *Hands are believed in up to half of the pictures.*
2. *Three pictures are enough for a position here,* once all others were seen from one spot too.
3. *What contradicts the rest is laid again over the rest,* instead of being given up, the start included. Only where most of what it shows was filmed: anything fits where nothing is known. In made-up boxes, sides went 90 degrees wrong that way, and then vouched for others.
4. *More than two thirds of the positions have to go together.* The one in the middle has to be ahead by 0.15 instead of 0.18, because right results were refused at 0.17.

**Evidence.** The same film of a cube, against where every picture really belongs. "Before" is the version without the four changes.

| | Before | With |
|---|---|---|
| Live scans: pictures used, of 64 to 66 | 32, 35, 7 | 33, 36, 35 |
| Four recordings, built once each: pictures used, of 60 to 67 | 22 (4 of them wrong), 32, 6, and one not built | 35, 35, 35, 35 (none wrong) |
| The same with other random numbers | 8, two not built, 7 | 6, 35, 35, 7 (none wrong) |
| Live scans: time to build | 21 to 23 s | 23 to 31 s |

**Limits.** This is one film of one cube, so it is no proof for other objects. Two of the eight builds with the changes still refused to lay the positions and used 6 or 7 pictures. On 50 made-up boxes filmed from one spot, tried while the limit was still 0.18, the step was sure and wrong for a side in four, all of which the version before got wrong too. Something round tells nothing by its outline: a bottle comes out exactly as before. So does anything that is turned while held in the hand. Not timed on an iPhone.

**How new.** *Known idea, new combination.* Finding shapes and turns from outlines is decades old. We have not searched for its use on a scan where a hand did the turning.

## 50. A few matches hold a scan together where nothing better does

**The problem.** The cameras come from what pictures of the room have in common. On a bare table that is little. A glass jar was filmed on one, and in builds of the same film between 15 and 26 of 37 pictures were used. Once in about five live runs so few got a place that nothing was built.

**The cause.** Two pictures only counted as belonging together with at least 25 matches that one motion of the camera explains. Where the phone moved fast, every pair across the gap was just below: 22 of 41 matches, 24 of 37, 24 of 29, 19 of 25. So the scan fell in two, though most of those matches were right. Pictures 26 to 36 are another matter. They are dark and blurred and have nothing in common with the others: 0 of 12 and 0 of 10. Nothing in the room can place them.

**What is normally done.** A fixed least number of matches per pair, as in Splat.js.

**What we do instead** ([`links.ts`](../src/shape/cameras/links.ts)).

1. *Pairs with many matches are checked first,* as before. Those with 40 or more that agree show which pictures surely hang together.
2. *Only between parts that nothing holds together do few matches count:* 12 or more that agree, and at least half of all. In five scans, pairs with 12 to 24 matches mostly had either fewer than 12 that agree, or more than six in ten.
3. *Sides of an object that was turned are not joined like this.* They may only look alike.
4. *A part that hangs on few matches only shows what the others do not.* It keeps its shape, but all of it may be a little off. Parts count as one when some pair between them has 40 or more matches that agree, or all pairs between them have 250. Otherwise the part with the most pictures in the scan decides, and the other is "loose" ([`looselyHeld`](../src/shape/cameras/links.ts)). Wherever the first one shows a spot at all well, it gives the colour. Depths measured from loose pictures count a tenth. Loose outlines may cut something away, but not put anything back. Loose pictures are matched to the light of the rest, and hardly count in it. A single picture is never loose, because it gets its place from all the others at once.

**Attempts that failed.** On a table seen from above, wrong cameras fit nearly as well as right ones: the start was off by 40 to 50 degrees in the direction of movement for half of the pairs. A lens without bend, a narrower range of lenses, adjusting more often and starting from more pairs did not cure that. Nor did choosing among several starts by the number of matches that agree in place of pictures placed: 265 right and 39 wrong, against 267 and 39.

**Evidence.** Twenty choices of pictures from one film of the jar, compared with cameras from a far denser set of its pictures. Of the pictures that were used, 221 had a right place and 56 a wrong one before, and 267 and 39 after. It was better in 11 of the 20, worse in 5. For another film, where little was missing, it was 200 and 3 before, 202 and 4 after. In the browser the jar went from 15 to 26 pictures used to 23 to 25, in six runs with other random numbers. Scans that hang together anyway keep the same cameras.

**Limits.** This makes the outcome steadier, not good. About one used picture in eight still has a wrong place on such a table. The last three or four pictures of the jar are 5 to 11 degrees off, as they often were before. A build from 14 to 16 pictures left a side of the jar grey but showed the print on its label clearly. With 23 that side was there and the print was smeared, because the two parts meet only within 2.4% of the width of the lid. Point 4 is for that. How well the print matches the pictures (1 would be the same) was 0.80 to 0.82 with that side grey, 0.67 to 0.73 with both parts counting alike, and 0.81 with point 4, in three builds with other random numbers. In three other choices of pictures it rose from 0.69, 0.73 and 0.76 to 0.78, 0.81 and 0.85. Horns on the lid went away in two of the three builds. They came from outlines that put back what only seemed to be missing. In the third two small spikes are left, from two pictures at the end that are placed wrongly but have many matches. Where the parts meet, a narrow strip of the label is ragged. The two limits rest on few films: across the gap of the jar the best pair had 24 to 27 and all of them 46 to 141, and in three films whose parts fitted all of them had 412 or more. On one of those, a tissue box, point 4 without the second limit made the object a little worse. That the largest part has to be counted over the whole scan showed in one choice, where counting only placed pictures gave 0.55 in place of 0.85. The dense set is itself worked out from pictures, and not a measured truth.

**How new.** *Known idea, new setting.* That a scan falls apart at its weakest link is well known. We have not searched for this way of choosing which weak pairs to believe.

## 51. A gap between cameras that looks like a turned object

**The problem.** A chrome glasses case was filmed without touching it. In many builds the page took it for turned in the middle of the film. It then measured two halves apart, could not join them, and left one out. A side came out grey and bent.

**What we found.** It was not the reflections. Where the phone moved fast, only a few pictures share anything of the room across the gap, and the cameras on both sides are right only among themselves. There are two cases:

- *A little off.* All 159 matches across the gap agreed with the cameras, and still the object was 6% of its size aside. So few matches leave the size of one side open. Turning it by 0.7 degrees and making it 1.8% larger put the object right, and 158 of the matches still agreed.
- *Far off.* The solver had crossed at another place. One side was 40 degrees off, and 5 of 127 matches agreed.

**What does not tell.** A small difference does not mean that nobody touched it. Two positions of a white bottle that was turned by hand fit by their outlines after 1.4 degrees and a slide of 10% of its size.

**What we do instead** ([`hinge.ts`](../src/shape/positions/hinge.ts)).

1. *Every picture belongs to one of the two sides,* also when it is in neither position. It goes to the side whose matches agree more with its camera. Where the film comes back round at the end, one such picture may be all that shows both sides. In one scan the two sides shared 14 matches directly, and 183 more by a single picture at the end.
2. *One side is moved as a whole,* to where the outlines fit together and the matches of the room agree at the same time. The search begins from three places: where the side is, where the outlines alone would have it, and where the room alone would. The last one is needed when the solver was far off. Once it had made one side eight times too small.
3. *Few places count.* At least 24 matches have to agree, and at least 99% as many as before or in any other place that was found. The side may grow or shrink by more than half only if the object then has the same size from both sides.
4. *The positions are looked for again* with those cameras, by the same limits as always. Only when the two are one, and the largest position has grown, do the cameras stay moved.

When an object really was turned, thousands of matches hold the cameras, and no such place exists.

**Evidence.** Pictures were chosen from the films of the chrome case and of a glass jar, neither of which was touched, in different ways. Of 13 choices that were split, 9 became one position or a larger one, and nothing changed in the other 4. Six were built whole, with 34, 28, 28, 44, 33 and 34 pictures instead of 18, 14, 17, 37, 17 and 18. In all but the fourth, a side that had been grey, white or black got the colour that it has in better builds. In nine real scans with turns none of 61 pairs of positions became one, also when firmly held ones were tried too.

**Limits.** In the fourth build nothing had been missing, and a red stripe on the case became paler with the seven added pictures. A scan in four pieces is only changed when its largest position grows: without that rule one came out worse. An object that is turned exactly where the phone moves fast may be taken for lying still. With 99% of the room's matches taken away on purpose, that happened in 16 of 684 trials, with a bottle, a cube and a chrome case. Sides that were far off were seen in one film only. Pictures that have no camera at all are not helped by this, but by [56](#56-half-a-film-lost-where-the-phone-moved-fast).

**How new.** *Known idea, new combination.* Adjusting cameras by outlines is known. We have not searched for its use to tell a gap from a turn.

## 52. The nearest picture is not the sharpest

**The problem.** The logo on a cube came out smeared, although many pictures showed it clearly. The tiles around it were washed out and streaky.

**What is normally done.** A place on the surface takes its colour from the pictures that see it from nearby and squarely. That is right for a camera on a stand. A person films with a moving hand, and often moves fastest close to the object. Then the nearest picture is a blurred one.

**What we do instead** ([`crispness` in `paint.ts`](../src/shape/paint/paint.ts)).

1. In one of seven places that a picture sees squarely, we measure how much the colour changes across two pixels.
2. For each place we take the middle value of all pictures that show it, if there are at least four. Where even that is small there is no print, and the place says nothing.
3. A picture is as crisp as its own values are large, compared with those middle ones. So it is only compared with pictures of the same print, and a plain side does not make a picture count as blurred.
4. What a picture counts for is multiplied by the square of that number, held between 0.2 and 1.5. A picture that shows too little print counts like the others.

**Attempts that failed.** We also took the coarse colours from all pictures and the fine detail from the best one alone. Our measure of sharpness rose, but to the eye the logos were more smeared than before. The measure compared the result with the pictures it had been made from, so it rewarded the mistake. We trust it no longer without looking.

**Evidence.** Ten recordings of real objects, with and without the change, in the viewer's light. A judge who knew neither the change nor the versions preferred the new one in eight: 96% sure for the scrambled cube, 88% for a white case, 60 to 72% for the other six. An open white case and a glass jar looked about the same. The brand on a tissue box can be read now.

**Limits.** On the long side of the chrome case the reflections broke into patches with harder edges, although the judge preferred the whole. Where two sides meet, the colours looked soft for another reason ([54](#54-the-colours-know-where-an-edge-is-better-than-the-shape-does)). If all pictures of a place are blurred, nothing helps. The time was not measured on an iPhone.

**How new.** *Known idea, new combination.* Leaving out blurred pictures is common. Here each picture is compared only at the places it shares with others, and none is left out. We have not searched for the same.

## 53. Turning an object over shows which part of its colour is shadow

**The problem.** A cube was filmed vividly and came out dull. The same yellow was bright on top and olive on the sides. A lamp hangs above, so what faces up is filmed up to twice as bright as an upright side.

**Why this is hard.** In one position nobody can tell a side in shadow from a side of a darker colour. Methods and models that separate the two exist, but we found none that fits both a phone page and our licence rule.

**What we do instead** ([`fromAbove.ts`](../src/shape/paint/fromAbove.ts)). People turn the object over to show its underside. Then the same spot was filmed facing up and facing sideways. Its own colour cannot have changed, so what did change is the light.

1. For one in three places we keep how bright each picture shows it, and how far it faced up in the room at that moment.
2. We work out three things in turn, 25 times: the colour of each place, the brightness of each picture, and one curve that says how much light a surface gets by how far it faces up. What differs by more than is likely for light, such as shine, counts less.
3. The curve is only believed fully when at least 8% of the places were turned towards the light or away from it.
4. 65% of the shadow is taken out, and never more than a factor of two.

**Attempts that failed.** Taking out all of the shadow made sides look like stickers, and red and yellow like neon. A judge said so without knowing what had been done. Bright colours also lost their fine lines at first, because they ran into the upper limit, and their hue shifted. Both had to be held back there.

**Evidence.** On two cubes a judge who did not know the versions put the new colours first, and those from before last. Part of that is the viewer, which had been adding a shadow and a milky shine of its own, and lights objects more gently now. Our own earlier comparisons had been drawn without the viewer's light, so nobody noticed until a person looked at their own cube.

**Limits.** An object that was never turned over keeps its shadow, and so does one filmed without the motion sensor, since nobody knows then which way was up. A white case and a chrome case did not change. One curve stands for the whole room, so a window on one side is not covered.

**How new.** *Known idea, new setting.* Telling colour from light by moving the object is old. We have not searched for its use with the turn that people make anyway.

## 54. The colours know where an edge is better than the shape does

**The problem.** Where two sides of a cube meet, the colours seemed to run into each other. A cream tile got a dirty band along its edge.

**What it was not.** We measured 24 edges of a scrambled cube. In the paint the change from one colour to the next was 2.7 steps wide, where a step is the distance between two splats. In the pictures it was 2.9, and 2.5 in the sharpest fifth of them. So the paint was about as sharp as the film. Smaller splats would have changed nothing.

**What it was.** Before pictures are mixed, the light is taken out of them ([42](#42-light-that-stays-in-the-room), [53](#53-turning-an-object-over-shows-which-part-of-its-colour-is-shadow)). How much depends on which way the surface faces. The measured surface is a little rounder than the object, so it turns from one side to the other over about ten steps, and the colour edge may lie 4.5 steps away from the middle of that. Everything in between got light taken out as if it faced half the other way. A side in shadow kept a dark band, and a lit side got a bright one. In the film the cream tile was equally bright right up to its edge. In the paint it lost a fifth.

**What we do instead** ([`rims.ts`](../src/shape/paint/rims.ts)).

1. Near a bend we look for the flat parts on both sides of it, or on all three in the corner of a box.
2. Every picture that shows two of them says for each place in between which of the two colours it has.
3. For a short stretch of the edge, all pictures together say where the one colour ends and the other begins.
4. Up to there a side counts as flat, but only for the light. The shape stays as it is.

Where the colours change nowhere clearly, as on a box of one colour, nothing is changed. The same goes for round things, and for corners that go inwards, where sides shade each other.

**Attempts that failed.** Making the measured directions flatter by themselves hardly helped and left thin frayed lines, because the edge in the colours is not where the shape has it. Letting every place decide by itself left blotches, so a stretch of the edge decides together.

**Evidence.** Ten recordings of real objects were painted again with and without the change, on the same shape. The dark bands on two cubes are gone to the eye. We also drew both cubes from the film's own cameras and measured the colour change across their edges. On the plain cube it went from 6.3 to 4.6 pixels, with 5.1 in the film. On the scrambled one it stayed about the same, 4.1 and 4.3, with 3.5 in the film: there the band went, and the edge itself did not get sharper. The colours of two white cases, three chrome ones, a tissue box and a chain changed by 0.12% or less on average, and those of a glass jar by 0.41%. A judge who did not know the versions preferred the new colours on both cubes, but only 60 and 62% sure, and saw no difference on a tissue box, a white case, a chrome case and a chain.

**Limits.** An edge between two sides of the same colour keeps its band. Edges with white still look slightly frayed when seen from very close, as before. The time was not measured on an iPhone.

**How new.** *Known idea, new setting.* Letting the edges in pictures sharpen a rough shape is common. Here they only decide which light a place had. We have not searched for the same.

## 55. Two ways of writing a number that slow Safari down many times over

**The problem.** The last stretch of a build took far longer on an iPhone than the same work took in Chrome on a Mac. Part of that was not the phone but the way the code was written. Neither cause shows in Chrome.

**What we found.** Both were found by running the real work, on a real cube scan, in the JavaScript engine of Safari without the browser around it.

1. **Constants that come from a list.** `const [BAND, NEAR] = [3, 1.5];` at the top of a file looks the same as two lines. But the tool that packs the page does not put these numbers into the code that uses them, and Safari looks them up again each time. One loop took 280 ms with the list, and 20 with a line for each.
2. **Objects that were made elsewhere.** Safari makes a function fast for the kind of object it has seen. Objects that arrive from another worker have the same names in them, but count as another kind. The function then fell back to its slow form, again and again, before it was made fast anew. Comparing two positions of an object took 2190 ms instead of 378 for the same work.

**What we do instead.** Every constant has a line of its own, and a test makes sure of that ([`constants.test.ts`](../src/constants.test.ts)). The functions that run millions of times take only numbers and lists of numbers. A short one around them takes the objects apart first (`inLook` in [`fit.ts`](../src/shape/joining/fit.ts)).

**Evidence.** With the same cube in Safari's engine on a Mac, joining its two positions took 1.4 seconds of work instead of 3.5, and the final surface with its colours 3.4 instead of 4.7. That includes some smaller savings. The results are the same to the last bit. In the whole page's code, run in the same engine with its graphics, the time from the solved cameras to the finished cube went from 13.1 to 7.8 seconds. That was one build of each, and part of it comes from other changes: three pictures share the graphics chip, and a known object is measured once.

**What did not help.** A long loop was split into a function for each point, and small functions were replaced by lists. Neither made a difference.

**Limits.** The gain on an iPhone is not measured yet. Chrome gains next to nothing.

**How new.** *Plain engineering.* That such objects slow an engine down is known. We write it down because nothing in the code looks slow, and measuring in Chrome hides it.

## 56. Half a film lost where the phone moved fast

**The problem.** Of a chrome glasses case and a glass jar, filmed in one quick round, up to half of the pictures were not used. The step of [51](#51-a-gap-between-cameras-that-looks-like-a-turned-object) should have helped and often did nothing.

**What we found.** There are two causes, and neither has to do with the object.

- *The cameras are bent, not broken.* Where the phone moves fast, each camera fits its neighbours, but small mistakes add up to a few degrees over the stretch. No side can then be moved as a whole to where everything fits. In one scan the right place had been found, and was given up because only 12 of 16 pictures lay together there and not 80%. The last pictures of the round lay a little beside the first ones.
- *The solver gives up at a thin place.* It adds a picture by places that two earlier ones show. Between pictures 11 and 12 of the chrome case only that one pair had enough in common. In about a quarter of the recordings the twelve pictures before it got no camera at all, though they fit each other well. The end of the round showed the same part of the room as its beginning, which was never used.

**What we do instead.**

1. *Every camera moves a little by itself* ([`bend.ts`](../src/shape/positions/bend.ts)), to where the matches of the room and the outlines of the object are least off together. This is only tried when moving a side as a whole did not help. At least 200 matches have to hold the two sides together, and 98% of those that agreed have to agree still.
2. *Single pictures beside the largest position* are taken in the same way, when each keeps 80% of its matches.
3. *Pictures without a camera are solved by themselves* ([`leftOut.ts`](../src/shape/positions/leftOut.ts)), and then moved as a whole as in 51. At least three pairs of pictures have to hold them to the others, and 95% of the matches have to agree.

**Why three pairs.** One pair of pictures does not tell how large the other side is, and then almost any outlines fit. Without this rule, sides that had really been turned were joined in 69 of 1080 trials with most of the room's matches taken away. In 56 of the 69 it was one or two pairs that held them.

**Evidence.** 40 recordings of three films were built whole with and without the change. In 16 of them more pictures were used, such as 35 instead of 23, 35 instead of 20 and 32 instead of 18. In one there was one picture less, and in the others as many as before. In one recording the old way had placed all pictures by a longer search. There the twelve that were solved by themselves came to lie within 1.2 degrees and 0.6% in size of that. Ten control scans, seven of them with objects turned by hand, gave the same file to the last bit. Two judges who did not know which was which compared 18 pairs of objects. Both preferred the new one in 11 and saw no difference in 5. Of the other two, one judge preferred the old one in each. The largest gains were crumpled cases that became whole.

**Limits.** With most matches taken away on purpose, turned objects were joined by the first two steps in 66 of 1440 trials, where 51 alone did so in 59. With new random choices the third step did so in 5 of 2160. None of our scans with real turns lost a camera, so the third step was never tried on one of those as it was filmed. Solving the left out pictures takes about 0.6 seconds on a Mac. Where it helps, it saves a longer search. In five recordings it did not help, and cost 0.5 to 0.8 seconds, in one of them 1.4. More pictures did not always make a better object: the jar has less grey, but in some builds a new dent or a tear in its label. Its blurred and dark pictures at the end still have no camera. Three recordings of the chrome case still have a stretch that is left out, and three more still use only 16 to 21 pictures.

**Attempts that failed.** The page takes no pictures while it says that the phone is too fast, and that stays on the screen for 0.8 seconds. Taking pictures again as soon as the phone was slow enough did not lead to more used ones in eight recordings, so it was taken out.

**How new.** *Known ideas, new combination.* Adjusting all cameras together, and solving a film in parts that are joined later, are both common. Here the outlines of the object take part in both, and decide whether it was turned. We have not searched for the same.

## 57. Two sides became one, depending on when a pair was checked

**The problem.** After filming, an iPhone took 22 seconds until it began with the shape. For part of that time nobody worked on the last pictures. While looking for the reason we found that work done early did not always give what the build finds later, which [6](#6-work-moves-into-the-filming-and-the-result-stays-the-same) promises.

**What we found.**

- *The last pictures waited for all outlines.* When filming ends, the outline model is still busy with up to 16 pictures. Those were only read once the last outline was there. Most of the reading is to find what stands out in the whole picture, and that needs no outline.
- *The same pair could get two answers.* For every two pictures, the page checks which matches one motion of the camera explains. While filming it used the places of the features as they were read. The solver moves them by parts of a pixel first, and pairs that were checked after that used those. In one scan that changed the number of matches that agree by about 150 of 600,000, and it was enough: a cube was tipped so that orange came to lie on top instead of blue, and the pictures before and after were taken for one position. With 16 pictures left at the end this happened, with 30 left or none read ahead it did not.

**What we do instead.** A picture is looked at as a whole while it waits for its outline, and read and compared as soon as it has one. A pair is always checked with the places as they were read, whoever asks first ([`pictureWork.ts`](../src/shape/work/pictureWork.ts)).

**Evidence.** 21 recordings were given to the page's own worker on a Mac, with the last 16 outlines arriving one by one within 2.4 seconds after filming. With the second change in both versions, the first one gave the same cameras and positions to the last bit in all 21, and the shape could begin 1.3 to 2.6 seconds sooner (1.6 in the middle), after 4.8 to 9.8 seconds instead of 7.1 to 12.2. In Safari's engine two of them gave the same, 1.6 and 1.7 seconds sooner. The result also stayed the same to the last bit whether 7 or 16 pictures were read after filming (four recordings) or all of them (three), which was not so before.

**Limits.** All of this was measured on a Mac. On an iPhone the outline model and two readers share fewer cores, and how much is won there is not known. That the two sides of the cube are apart now does not make the test that joined them any safer: it was a close call, and a scan like it can still go wrong. Built three times with other random numbers, that cube came out broken twice before and once after, because of the joining that follows. Three builds do not show that it got better.

**Attempts that failed.** The cameras of the first three quarters of the pictures can be found while the last outlines are made, and the others added to those. That saved about another second, and in seven of ten recordings the object lay the same way in the same pictures as before. In a scan of a chrome glasses case that was turned over, though, both sides were taken for one, and half of the pictures seemed enough. Another scan lost a side of seven pictures. It was taken out.

**How new.** Plain engineering.

## 58. Two pictures of a table say little about how the camera moved

**The problem.** After filming, the page first works out where the phone was for every picture. Splat.js begins with two pictures, and adds the others one after the other. When fewer than 60% find a place, our page starts again from other pairs, up to five times ([19](#19-a-broken-camera-solve-needs-another-start-not-another-lens)). In the logs of 315 such searches, 75 had to start again, and 43 of those went through all five. One film of an open earbud case, turned over halfway, took 12 seconds instead of 3 that way, or lost two thirds of its pictures, depending on which pictures were kept.

**What is normally done.** To learn how the camera moved between two pictures, a program takes eight matches at random, works out the motion they imply, and counts how many other matches agree. It does that many times, and the motion with the most votes wins. Splat.js does this as well.

**What we found.** Eight matches determine the motion only when they are not all on something flat. From above, a table is nearly all that two pictures share. Many motions then explain most matches about equally well, and the one with the most votes is often wrong. We compared this with the known cameras of that film: of the 160 pairs that share the most, the motion was right within 5 degrees for 18. Only three of them passed as a start, one of those was wrong, and the five tries had little else to choose from. We had first suspected starts between which the camera moved too little. That was only how it looked: wrong motions often claim a small angle.

A second thing kept films searching for nothing. In another film, of a closed earbud case on a bare table, some pictures share so little with the rest that no start can ever place 60%.

**What we do instead.**

- *A guess at the flat thing.* If the two pictures show something flat, it is stretched from one to the other in a way that leaves only two motions. That is a known method (Ma, Soatto, Košecká and Sastry). Both are tried, beside 15 guesses from eight matches. Each guess is moved to where it fits best before it is judged, and a place that would lie behind the phone counts against it ([`startMotion.ts`](../src/shape/cameras/startMotion.ts)).
- *The largest part first.* Where a scan hangs together by few places, the search begins in the largest part, and the next try is in another one.
- *Enough is what can be reached.* The page counts how many pictures could be added at all, and stops once 90% of those have a place ([`starts.ts`](../src/shape/cameras/starts.ts)).

**Evidence.** In the film of the open case the motion is now right for 155 of the 160 pairs, and 138 instead of three can serve as a start, none of them wrong. It takes about 3.5 thousandths of a second per pair.

The search alone was run on 21 recordings of 15 films, each with all of its pictures and with seven choices of about 88% of them, on a Mac:

| | Searches | Started again, before | After | Pictures placed, before | After | Seconds, before | After |
|---|---|---|---|---|---|---|---|
| Open earbud case, turned over | 8 | 4 | 0 | 403 of 444 | 444 | 6.4 (at most 12.0) | 3.4 (4.3) |
| Closed earbud case on a bare table | 24 | 13 | 0 | 463 of 742 | 461 | 1.5 (4.1) | 0.5 (0.7) |
| Glass jar on a bare table | 24 | 17 | 13 | 512 of 868 | 538 | 1.4 (2.5) | 0.8 (1.6) |
| Chrome glasses case | 16 | 6 | 5 | 398 of 502 | 366 | 1.0 (2.0) | 0.9 (1.5) |
| Two more that sometimes start again | 16 | 7 | 1 | 586 of 591 | 587 | 2.5 (6.4) | 1.4 (3.1) |
| Nine films that never did | 80 | 0 | 0 | 3404 of 3404 | 3404 | 1.6 (3.1) | 1.5 (3.0) |

With other random numbers instead of other pictures (four recordings, eight searches each), 5 of 32 had to start again instead of 12, and just as many pictures were placed.

In a browser on the same Mac, with all steps from the end of filming to the start of the shape, the open earbud case took 7.8 seconds instead of 8.8 (16 runs each, at most 8.4 instead of 12.7). Two recordings of the closed one took 4.7 instead of 6.6 and 5.2 instead of 12.0. Films that never had to start again took as long as before.

**Limits.**

- All of this was measured on a Mac. In the log of the iPhone, all 13 builds got by with the first start, so nobody has seen these seconds there yet.
- Whether the search of the chrome case ends in one part of the film or goes on into the other is still luck. In the search alone, that film lost pictures: 366 instead of 398. The steps after it bring such a part back. With all of them, over twelve choices of its pictures, 329 pictures ended up in the object where 320 did before, but in single cases it went either way (16 instead of 31 in one, 28 instead of 16 in another).
- For the films that share little nobody measured where the phone really was. More pictures with a place does not prove that the places are right.

**Attempts that failed.** Moving the usual guesses to where they fit best, without the guess at the flat thing, was right for 86 of the 160 pairs with 15 guesses and for 129 with 60, and in made-up tables it still missed every second one. Using the new motion only after a first search had failed kept every other scan the same to the last bit, but took 37 seconds instead of 26 for the same eight choices of the open case's pictures. Taking the starts simply by their score, without looking at parts, placed 1977 pictures instead of 2089 in 96 searches of the glass jar and the chrome case.

**How new.** *Known ideas, new combination.* That eight matches fail on something flat, and what to do about it, is in the textbooks. Large programs for this check for it. We found it missing in the one that runs in a browser.

## 59. The guide fell silent right after the flip

**The problem.** People are meant to put an object on a table, go around it, turn it over, and go around it once more. In six real scans the object was picked up after a full or nearly full round. This is how far the phone went around it afterwards:

| Scan | Degrees after it was put down | What came of that side |
|---|---|---|
| Open earbud case | 378 | used |
| Chrome glasses case, put back the same way up | 354 | mostly left out, but it showed nothing new |
| Scrambled cube | 86 | used |
| Chrome glasses case, turned over | 83 | mostly left out |
| Cube, turned over twice | 7 and 1 | not left out |
| Solved cube | 1 | its last position left out, and the underside taken from pictures with a hand in them |

**What we found.** The guide asks for one thing at a time: go around it, then turn it over. After the first round there was enough to finish, and from then on that answer came before every other. So after the flip the screen said nothing at all, and people pressed Done. A test even required it.

A second thing was lost in a redesign. The page knew when a side was missing, and no longer told anybody.

**What we do instead.**

1. *Ask again.* After the object was put down in a new way, the guide asks to go around it until 225 degrees of it were shown, or until nothing new has come for five seconds. Done can be pressed all the while ([`coverage.ts`](../src/capture/coverage.ts)).
2. *Measure each time it lay still.* When the object is finished, the page knows for every such time how far the phone went around it, and whether those pictures are in the object ([`makeObject.ts`](../src/shape/makeObject.ts), `Stay`).
3. *Give one reason, or none* ([`advice.ts`](../src/build/advice.ts)). It was moved again and again. It was turned over, and the phone did not go around far enough. The underside was never shown. Or a side did not fit and nobody knows why, and then nobody is blamed.

**Evidence.** Two cube films were played through the page again. The guide now asked to go on for nearly all the time after the flip, where it had been silent. Of ten films, played once each, the three in which nothing went wrong got no reason. The cube and the bottle that were turned by hand got "it was moved", and the solved cube and the chrome case that was turned over got "not far enough".

**Attempts that failed.**

- *Saying it while filming.* We also counted how often the object seemed to be moved before a round was complete. It seemed so for a tissue box that nobody touched, and for both chrome cases, where the reflections change with every step. A wrong warning is worse than none, so we took it out. Asking to go on does no harm when it is wrong.
- *How far is far enough.* We cut the second round of two scans shorter and shorter. The earbud case was joined from 45 degrees on. For the chrome case we first believed that it took 180. But in that scan the case had been put back the same way up, so it says nothing about turning over. The 225 degrees are a choice, not a finding.

**Limits.** A film cannot show whether people follow the guide. That needs new scans. Nobody has filmed chrome all the way around after turning it over. In the film of a glass jar the reason was "not far enough", where blurred pictures were part of the cause.

**How new.** Not new. It is a mistake of ours, and a reminder to look at what people were told before blaming what they did.

## 60. How sure the outlines of a mirror have to be

**The problem.** A chrome glasses case was filmed all round, turned over, and filmed again from 83 degrees around. The page had pictures of the underside and left them out nearly every time, so the underside was grey.

**What we found.** On a mirror the colours are those of the room, so only the outlines can tell how it was turned ([48](#48-what-a-mirror-shows-is-not-its-colour)). We asked that no other way fits within 1.4 times as far apart. That number came from other objects, for which the colours decide first. For chrome we printed how far apart the outlines are in every way that was tried, and compared it with what the films show:

| | Closest way | Is it the right one? | How far apart the next one is, against the closest |
|---|---|---|---|
| Chrome case, turned over: all pictures, and four times 70% of them | 0.012 to 0.014 | 5 of 5 | 1.24 to 1.48 times |
| Chrome case, put back the same way up: all pictures, and seven times 70% | 0.009 to 0.018 | 8 of 8 | 1.31 and 1.43 times, in the other six 1.8 to 3.1 |
| Open white earbud case, turned over: all pictures, and four times 70% | 0.006 to 0.007 | 5 of 5 | 1.7 to 2.2 times |
| Scrambled cube, laid on another side: four times 70% | 0.006 to 0.008 | 0 of 4 | at most 1.11 times |

A cube shows what happens when outlines cannot tell. It fits its own on any side, so the closest way is luck, but then the lead is small.

**What we do instead** ([`clearest` in `join.ts`](../src/shape/joining/join.ts)). For objects that mirror the room, and only for those, a lead of 1.2 is enough, and the outlines may be a tenth further apart than within one position.

**Evidence.** The two chrome films with all pictures, both shortened versions of the second, and 16 random choices of 70% of the pictures were built with both rules. Seven builds had lost a side that they now keep, among them both complete films. In all seven it is the way that the film shows. Three still leave a side out. All other objects take the old path.

**Attempts that failed.** Comparing all pictures instead of 14 from each position, or taking the middle or the mean of the distances instead of the upper quarter, did not make the right way any clearer.

**Limits.** All of this is one chrome case in two films. The limit of 1.2 lies between 1.11 and 1.24, which is not much room. With three positions the outlines are still only asked once two are left, and in one of the builds that cost the largest one.

**How new.** *Our own use of known physics, measured anew.* The lesson is an old one: a limit that was measured on some objects says nothing about others.

## 61. The torn line around an object that was turned over

**The problem.** Someone goes around an object, turns it over, and goes around it again. Where the two halves met, a ragged line ran around the object, with pale or dark crumbs beside it.

**What we found.** Two things, both on the rounded rim that lay on the table in one half of the film.

1. *A narrow band there is in no picture.* It is about 1% of the surface (0.9 to 1.8% in four scans). The phone looks down, so the rim faces away from it, and we do not use the last three pixels before the outline. The band took the nearest filmed colour, so the line between two colours followed the ragged ends of what was filmed.
2. *What was filmed right beside it is mixed with the table.* Outlines are a pixel or two off, and pictures are soft. On a scrambled cube the colours were off by 0.11 (of 1) at 5 pixels from the outline, 0.05 at 7, and 0.015 at 9, in pictures of 480 pixels. The band then spread exactly those colours.

**What we do instead.**

1. *A picture counts for less near its outline,* from nine pixels on ([`paint.ts`](../src/shape/paint/paint.ts)). It also notes for every place how far inside it was ever seen.
2. *Beside a gap between filmed parts, colours seen only near an outline are filled in like the gap itself* ([`gaps.ts`](../src/shape/paint/gaps.ts)). If nothing surer is close, as on a thin strap, they stay.
3. *The line between two colours is drawn short,* and so straight. A place takes the other colour when more of what is around it has that. At last the two run into each other over two splats, or the steps of the grid would show.

**Evidence.** The same recordings were painted with and without this, from the same shape. The number is how much the colour changes from one splat to the next around the band. A torn line is longer, so it is higher:

| | Before | After |
|---|---|---|
| Scrambled cube | 39.3 | 33.1 |
| Solved cube | 37.4 | 28.7 |
| Another cube, turned over twice | 30.0 | 26.6 |
| Cube turned by hand five times | 26.5 | 22.7 |
| Open white earbud case | 18.1 | 9.0 |
| Chrome glasses case | 38.2 | 36.2 |

Everywhere else on these the colours moved by 0.001 to 0.004 on average.

**Attempts that failed.**

- *Doing it beside every gap.* An earbud case that was never turned over got a hard, ragged line all around, and its charging port was drawn out down to the table. Nothing surer comes from a side that nobody filmed. So it is only done between filmed parts.
- *Using the pixels closer to the outline.* That made the band narrower, and filled it with table and shadow.
- *Leaving the rim out when judging how crisp a picture is.* It changed nothing at the line, and colours elsewhere.

**Limits.** Chrome hardly gains. Its line is mostly another one: each half mirrors another room, and where both show a place, their colours are 0.23 apart (0.03 to 0.12 on the others). A dark charging port that lies right in the band had been a ragged black slit, and is now a faint grey smudge. Half of it is in no picture, and the rest cannot be told from the shadow under the case. A faint trace of the old line is still there on the scrambled cube.

**How new.** *Known ideas, new setting.* Counting pictures for less near their edge, and shortening lines by asking the neighbours, are both old. We use them for the rim of something that was turned over.

## 62. A toy that lost its hood when it was turned over

**The problem.** A furry toy in a cloth hood was filmed all around, turned over, and filmed all around again. The object that came out was a scrap that nobody recognised. Everything filmed after the turn was unusable.

**What we found.** The outline model follows an object by what it has seen of it before. While a hand turned the toy over, the model held on to the fur and dropped the hood, which is half of the toy. It stayed that sure of itself for the rest of the film. The two rounds then showed two different things, and could not be joined.

**What is normally done.** A person looks at the video and corrects the outline with a click. While filming, nobody should have to.

**What we do instead** ([`secondLook.ts`](../src/cutout/secondLook.ts)).

1. *Notice the turn.* The object suddenly looks unlike itself in the picture before.
2. *Wait until it lies still,* and only go on if it is now less than 0.7 times its size before the turn. Something that kept its size has lost nothing.
3. *Ask the model afresh,* without its memory, with boxes that are larger than what is being followed.
4. *Believe the answer only when all of this holds:* it contains what was followed, it is not much larger than the object was before the turn, and two pictures in a row give the same size and the same look.
5. *Follow that from then on.*

**Evidence.** Of the toy, the model followed 6 to 7% of the picture after the turn, and 13% before it. With the second look it is 12 to 13% again from the third still picture on, to the end of the film. All 98 pictures of the two rounds are used, and the object has its face, hood and print. On four other recordings, a pouch, a cube, a chrome case and an earbud case, nothing is changed.

**Attempts that failed.**

- *Asking after every turn, whatever the size.* A piece of the table was added to a pouch in one picture, and the laptop behind it in another. The laptop gave the same answer twice, and looked the same twice. Only the size told that nothing was missing.
- *Asking for one very sure answer.* On the whole toy the model was 0.82 to 0.91 sure, below what a tap has to reach. Two answers that agree say more than one that is sure.

**Limits.** A part that is less than 30% of the picture of an object goes missing as before. A phone that moves far back during the turn makes the object smaller too, and leads to needless questions. What those cost on an iPhone is not measured. The size was chosen on these few films. It has not run on an iPhone yet.

**How new.** *Known idea, new setting.* That such models drift when something changes its look is well known, and others prompt them again by themselves, for example [ReCue](https://arxiv.org/pdf/2612.06839), which also checks the answer before it believes it, and [an entry to the MOSE contest with SAM 3](https://arxiv.org/pdf/2603.23788). We read only what a search showed of them (2026-12-30). Ours is triggered by the size before and after a turn by hand, and runs in the phone's browser while filming.

---

## 63. A mirror that was turned over looks like paint

**The problem.** A chrome glasses case was filmed all around, turned over, and filmed all around again. It came out milky, with a grey underside. The first round alone had given clear metal.

**What we found.** Entry 60 and those before it tell a mirror from paint by whether what shows on it slides as the phone moves. That comparison took pictures from both rounds. After the turn the room lies another way for the object, so what a place mirrored before says nothing about what it mirrors now.

| Chrome case, how much places change like a mirror | Reading | Taken for |
|---|---|---|
| First round alone | 0.85 | a mirror |
| Second round alone | 0.63 | a mirror |
| Both together | 0.33, below the limit of 0.35 | paint |

Taken for paint, the reflections of two different rooms were mixed, and "light" was taken out of what was all light.

**What we do instead** ([`own.ts`](../src/shape/surface/own.ts), [`paint.ts`](../src/shape/paint/paint.ts)).

1. *Compare only pictures of the same round* when asking whether something is a mirror.
2. *Take no light out of a mirror.* What it shows of the table and the ceiling is all there is to see on it.
3. *Let the first round decide its look.* A picture of that round counts 20 times as much as one of another. The others only colour what the first round hardly saw, so no place shows two rooms at once.

**Evidence.** The case is recognised as a mirror, its underside shows metal, and none of its pictures is left out. A stranger who compared it with the film gave 5 of 10, and 8 of 10 for being complete. Two cubes, a pouch, a toy, a tissue box and two earbud cases are still taken for paint. The first measure that is asked, how much of what shows is gone from another direction, was 0.10 to 0.26 for them. Up to 0.35 that is paint, and chrome in three earlier scans had 0.62 to 0.68.

**Attempts that failed.**

- *Letting each place show the round in which it faced up.* With the ceiling in both halves the case looked striped, and got 4 of 10.
- *Letting the longest round decide.* It may be the second, and then the table shows on top.

**Limits.** The reflections stay where they are when the object is turned. The build before this one also got 5 of 10, because its look from above was as good, and the corners are too round in both.

**How new.** *Our own use of known physics.* We have not searched for others who tell mirrors apart in a film in which the object was turned over.

---

## 64. Turning an object over also shows the colour of the lamp

**The problem.** The white tiles of a cube were white on top, cream on two sides and bluish on two others.

**What we found.** Entry 53 finds how much darker a side is for facing away from the lamp, because the turn shows the same side in two places. It took that light to be white. A desk lamp is warm and the light from a window is cool, so a side changes in colour too.

**What we do instead** ([`fromAbove.ts`](../src/shape/paint/fromAbove.ts)).

1. *Measure the same for red, green and blue,* from places that both rounds show.
2. *Believe only what a lamp can do.* Lamps and daylight differ from warm to cool, and hardly from red to green. Only that part of the difference is taken out, and none of it when most of what was measured points elsewhere.
3. *Keep the colour of the object as a whole.* Only differences between its sides go.

**Evidence.** Six white tiles on five sides of one real cube, by the spread of blue against red (as a logarithm):

| | Spread |
|---|---|
| Before | 0.345 |
| With the lamp's colour taken out | 0.18 |

On a solved cube the measured difference was 0.54 in red and 0.47 in green, against each other. That is no lamp. It came from pictures that had been laid wrongly (entry 65), and the rule kept it out of the paint.

**Attempts that failed.**

- *Making the pictures of both rounds equally bright and equally tinted.* It bleached a brown toy and turned its hood blue, and hardly helped the cube (0.37). Half of the toy faces another way after the turn, so the two rounds should not look alike.
- *Taking the top for right.* All white tiles then turned out bluish, since the top was lit by the lamp.

**Limits.** It needs the motion sensor and a turn. Two sides of that cube are still slightly bluish. Tried on one cube with white tiles all around.

**How new.** *Known idea.* That lights differ mostly from warm to cool is widely used for white balance. We have not searched for its use on an object that was turned over.

---

## 65. What was sure before a turn is not sure after it

**The problem.** A solved cube came out with a brown side that was orange, and a murky underside that was green.

**What we found.** A hand had turned it twice in a row, and each time it lay still for only three pictures. Such moments are laid over the known object (entries 11 and 32). For the second one, two ways fitted almost equally well, so it had to stay open:

| Second moment | Misfit |
|---|---|
| Wrong, by a quarter turn | 0.566 |
| Right | 0.602 |

But a picture that is not sure may follow the one next to it, because the object mostly lies still from one picture to the next. Here it did not. The wrong way was taken, with the certainty of the picture before the turn. It painted green over orange, and that spoiled the measured light of the whole cube.

**What we do instead** ([`strays.ts`](../src/shape/joining/strays.ts), [`inTurn.ts`](../src/shape/joining/inTurn.ts)).

1. *A picture only follows those between which the object was not turned.*
2. *What stays open is asked again.* Before, the rest of a moment was dropped once a part of it had been laid. Now it gets another chance, when the first part has shown a side that nobody knew.

**Evidence.** On that cube the second moment stays open at first. With the green side known, the right way wins by 0.09, and all six sides have their colours. Another cube that was turned over twice comes out as before.

**How we fooled ourselves on the way.** The test for the second step passed, and the first real recording then stopped with an error: the test had used words for moments, where the build uses lists. The brown side had been there for days, and we had taken it for a matter of light.

**How new.** *A mistake of ours,* and a general one: certainty was passed on along with a position, across the one event that ends it.

---

## 66. A soft thing has another shape once it is turned over

**The problem.** A leather pouch was filmed all around, rolled over, and filmed all around again. It came out without its underside, although that had been filmed for a whole round.

**What we found.** Leather gives way. Lying on its zip, the pouch is wider and flatter than on its base, and its strap points elsewhere. So the two rounds contradict each other, however they are joined, and the second was left out. A higher limit is no cure: right ways of something soft are as far apart as wrong ones of something hard.

| How the pouch may have lain in the second round | Outlines apart | Colours off by |
|---|---|---|
| Rolled over, which is what the film shows | 0.026 | 9.5 to 9.9 |
| End over end | 0.022 | 23.6 |
| Never turned over, two ways | 0.030 to 0.046 | 2.9 to 10.9 |
| Limit for joining | 0.020 | 10 |

Neither column alone names the right one.

**What we do instead** (`almostProven` in [`join.ts`](../src/shape/joining/join.ts), `putTogether` in [`makeObject.ts`](../src/shape/makeObject.ts)). The second round is still left out of the shape. But if it is clear how the object lay, its pictures may colour what the first round does not show.

1. *Drop the ways that the colours refuse,* or in which the surfaces lie apart.
2. *Of the rest, take the one whose outlines are closest,* if it is close at all and clearly ahead of every other way that shows another side.
3. *Let its pictures count for a hundredth.* Wherever the first round shows anything, that decides.

The harm that a mistake could do is small for that reason. It could only colour a side that would be grey without it.

**Evidence.** The pouch has its underside in leather, its largest unseen area went from 25% of the surface to none, and nothing else on it changed. A bottle and a jar, whose rounds are not of that kind, are built as before.

**How we fooled ourselves on the way.** The first rule only asked the outlines, and its test used the angles by which each way tips the object. Two ways that tip it alike, but swap its ends, looked like one there. The real pouch showed that they are two, and that the closer one was wrong.

**Limits.** One real object so far. Where both rounds meet, a difference in light stays visible as a line. It is only done for two rounds. The strap is missing.

**How new.** *Our own arrangement.* There is much work on objects that change their shape while they are filmed. Using a round that does not fit only for its colours is a simpler step, and we have not searched for an earlier example.

---

## 67. Beside a lamp, the right way of joining two rounds has the wrong colours

**The problem.** A mug was filmed all around, turned upside down, and filmed all around again, just as we ask for. It came out without its base. The second round was left out because it "fits nowhere".

**What we found.** The right way had been found, and it fitted almost perfectly. Only the colours refused it. The lamp stood at one side, so turning the mug over swapped its bright half with its dark one.

| Way of joining | Outlines apart | Surfaces apart | Colours off by |
|---|---|---|---|
| The right one | 0.009 | 0.0003 | 16.5 |
| The next closest | 0.017 | 0.0226 | 63 |
| Limit | 0.020 | 0.027 | 10 |

**What we do instead** (`coloursAllow` in [`join.ts`](../src/shape/joining/join.ts)). Where the measured surfaces are one and the same, colours only refuse what no right pair ever had. Of 588 right pairs, none was off by more than 22, and the limit is 30.

This must not hold for something round. A can fits its outlines however far it is turned, so only its colours can tell. We first asked how much the outlines resist a tiny turn, and by that a mug is round as well. So it is really turned, by 20 and by 60 degrees, and the outlines may pull it back. A handle does.

**Evidence.** The mug has its base, with the print on it, and all 47 pictures of the second round are used. Somebody who only saw the film and the result gave it 5 of 10 before this and entry 68, and 7 after.

**Limits.** One real object so far. The mug had been set aside as a test that nothing is adjusted to, and it no longer is one.

**How new.** *Our own arrangement.* That light confuses the comparison of colours is well known.

---

## 68. Rounds are compared with rounds, not with the paint

**The problem.** Once its two rounds were joined, the mug had mustard patches with hard edges. Every place is painted from the few pictures that show it best, and at those edges they changed from the bright round to the dark one.

**What is normally done.** Panoramas take the broad colours from all photographs and the fine detail from one (Burt and Adelson, 1983).

**What we do instead** ([`bands.ts`](../src/shape/paint/bands.ts)).

1. *Average what each round shows of every point,* and what all rounds show together.
2. *Compare the two over small cells,* separately for every way that the surface faces, so that nothing runs over an edge.
3. *Add the difference to all pictures of that round.* Then the best pictures are chosen as before.

**Evidence.** The patches are gone. A cube that was turned over is as crisp as before and takes as long to build.

**Attempts that failed.** We first compared the finished paint with the average. The average is blurred and the paint is not, so the cube got pale lines around its tiles. Two averages are blurred alike, and that cancels out. Then a cube that was turned by hand several times got smudges around its black gaps. Its rounds lie a little beside each other, so the gap of one was compared with the plain tile of another. Now a difference that is too large for light hardly counts.

**Limits.** A tint that both rounds share stays. On the mug the yellow is still stronger on one side.

**How new.** *Known from panoramas, arranged for this.*

---

## 69. The small splats ran out before the small print

**The problem.** A tissue box came out looking right, but a little out of focus. The film was not to blame: in its pictures one could read the smallest label on the box. On the finished object that label was a smear.

**What we found.** There were two causes, and neither was the one we suspected first.

1. *The small splats had run out.* An object got 1.6 times as many splats as its surface had points, and the parts with the strongest differences in colour came first. On this box the bold pattern took them all. The label is faint brown print on a dim side, so it came last and got none.
2. *Splats are soft discs.* Discs that overlap blur whatever is painted with them, every time and by about the same amount.

**What we do instead.**

- *A difference in colour counts for more where it is dark* ([`refine.ts`](../src/shape/paint/refine.ts)), by up to six times, as it does for the eye.
- *The layer under the surface gets large splats wherever it is flat,* even under print. Nobody sees it. What that saves goes to the surface.
- *There is one limit for all objects,* about 400,000 splats (500,000 since [70](#70-a-bold-border-took-the-splats-that-small-print-needed)), and not one that depends on the object. It is what a phone has to hold and draw.
- *The pictures are made too sharp before the small splats are painted from them* ([`sharpen.ts`](../src/shape/paint/sharpen.ts)), by about as much as the discs blur them again. Printers do the same, because ink spreads on paper.

**Evidence.** Seen on eight real objects, each painted in several ways from the same cameras and the same surface.

| Object | Splats before | Splats after | What changed |
|---|---|---|---|
| Tissue box | 353,000 | 401,000 | The small label can be made out |
| Furry toy in a cloth bag | 278,000 | 356,000 | Single hairs and the weave of the cloth |
| Mug with a relief | 570,000 | 400,000 | A little crisper, with fewer splats |
| Twig | 166,000 | 308,000 | Cleaner outline |
| Chrome case | 301,000 | 401,000 | No change |

Painting took up to a second longer on a Mac.

Two judges then compared six of these objects with pictures from the films, without knowing which version was new. Both preferred the new one for the box, the toy, the cube and a cloth pouch, and saw no difference in the mug. On the chrome case one saw none, and the other a slight gain. Neither preferred the old version of any object.

**Attempts that failed.**

- *Choosing the sharpest picture for every place.* It made the logo on the box clearer. On a chrome case it broke the reflections into patches, because every picture shows another reflection, and the sharpest one changes from place to place.
- *Lining the pictures up again on the small splats.* It took 4 to 7 seconds and we could not see a difference.
- *Filming in 4K.* The box and the twig, each built from the same film at 1080p and at 4K and painted from pictures of 1200 pixels, looked alike.
- *Large splats everywhere under the surface.* They stuck out around the thin branches of a twig and gave it a glow. Where the surface bends they stay as they were.

**Limits.** Whatever is wrong in the paint gets sharper as well: reflections that were painted onto chrome look harder, and the weave of the pouch now shows in patches, where it was lost altogether before. Seen by eye on real objects, since the scoring pictures in `bench/` are too coarse for it. Letters are still a little doubled where pictures disagree. An object that fills the whole picture is filmed finer than the 720 pixels that it is painted from. The time on an iPhone is not measured yet.

**How new.** *Known idea, new setting.* Sharpening against a blur that is known beforehand is usual in printing.

## 70. A bold border took the splats that small print needed

**The problem.** On a scanned drink can the logos were crisp, but the small print was not. Single letters were sharp, and the ones right beside them a smear, in square blocks.

**What we found.** We first suspected that the pictures do not line up well enough for print this small. But painted from one picture alone, the same blocks were sharp and the same ones smeared. Without a limit on the number of splats, all of the print could be read. So the film and the cameras were good enough, and the small splats had gone elsewhere.

1. *They went to where colours differ most.* A bold red and yellow border differs more than thin dark letters do, and so it came first. But large splats show a border almost as well. Letters they wipe out.
2. *Hardly anything counted as plain.* A side that gets slowly darker as it curves has different colours in it, so 18,700 of the can's 20,700 blocks wanted small splats, and only a quarter of those could have them.

**What we do instead** ([`refine.ts`](../src/shape/paint/refine.ts)). Every point's colour is compared with the mean of those right around it. That is about what a large splat would show there, so the difference is what would be lost. The blocks that would lose most get small splats first, and where nothing would be lost, large ones do. A gentle change of colour is then as plain as no change. The limit for an object went from 400,000 splats to 500,000.

**Evidence.** Eight real objects were painted both ways from the same cameras and the same surface. Somebody who did not know which was which compared them with pictures from the films.

| Object | Preferred | Why |
|---|---|---|
| Drink can | New, very clearly | Ingredients and a phone number can be read |
| Cloth pouch | New, very clearly | The weave is even, where it was in patches |
| Mug with a relief | New, clearly | Scales and petals are crisper |
| Puzzle cube | New, slightly | Thin lines of the logo |
| Tissue box | New, slightly | The smallest label is whole |
| Twig, metal case | Neither | |
| Furry toy in a cloth bag | Old, slightly | Small smooth spots in white cloth |

The spots on the toy came from a limit for "plain" that was too high. It was lowered from 0.005 to 0.003 after that, and the cloth then looks as before. The judge has not seen that last step.

**Attempts that failed.**

- *Fewer pictures for each point, or only the best one.* The same blocks stayed blurred, and plain parts got seams.
- *Lining the pictures up again on the small splats.* It doubled the time for painting, and changed nothing here.
- *Letting neighbouring blocks share their claim,* so that words are sharp or blurred as a whole. With the same number of splats, fewer letters were sharp.

**Limits.** Most objects with a fine texture now use all of the 500,000, which makes painting up to a second and a half longer on a Mac. On an iPhone neither the time nor the drawing is measured with that many. Print smaller than the pictures show stays unreadable.

**How new.** *Known idea, new setting.* Putting detail where a coarser version would be most wrong is how pictures and shapes are usually simplified. We have not searched for it with splats that are laid and not optimised.
