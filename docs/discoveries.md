# What we found, and what we do differently

Splat Scanner is a web page. Someone films an object with their phone, and the phone builds a 3D object from the film. The film never leaves the phone, and nobody needs an account. Only a finished object that someone chooses to share is uploaded.

The result is a **Gaussian splat**: a 3D object made of hundreds of thousands of small, soft, coloured discs, called splats. The usual way to make one takes minutes on a strong graphics card. The page has to work inside Safari on an iPhone, where a tab is ended at about 2 GB of memory.

These are the five most unusual things in it:

1. **The splats are never adjusted to match the pictures.** The page measures the object's surface, lays flat splats on it like roof tiles, and paints them. ([1](#1-a-splat-can-be-built-without-optimising-it))
2. **The object may be turned over in the middle of the film.** The room tells where the phone was. The object itself tells when somebody moved it. ([2](#2-the-object-can-be-turned-while-filming-because-the-cameras-come-from-the-room))
3. **It looks for reasons why its own answer is wrong.** Two halves of an object can fit together in several ways. The page tries the rivals, and leaves a side out if it cannot tell which is right. ([3](#3-when-sides-are-put-together-the-second-best-answer-is-checked-too))
4. **A hole in the surface has to prove that it is real.** Highlights bore false holes into shiny things. The page lays a lid over each hole and asks the pictures whether the lid is the true surface. ([5](#5-on-plain-and-shiny-things-depth-is-wrong-in-one-direction))
5. **An iPhone may run a page 13 to 34 times slower than normal, and one reload cures it.** The page times itself when it opens. ([8](#8-an-iphone-may-run-a-page-far-too-slowly-until-it-is-reloaded))

It is not finished. On the iPhone the last measured scan took 65 seconds after filming, and the goal is 10. Glasses, wire baskets and chrome still come out badly.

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
| 12 | Share links that cannot cost anything | Known, used as published |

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

1. *Depth.* For every picture, the graphics chip tries up to 80 distances per pixel and compares the picture with up to 5 neighbours. Plain areas follow their surroundings ([semi-global matching](https://doi.org/10.1109/TPAMI.2007.1166)). See [`depth.ts`](../src/shape/depth.ts).
2. *Surface.* The depths vote on 128 × 128 × 128 small cubes, each inside or outside. The outlines limit what may be inside. See [`surface.ts`](../src/shape/surface.ts).
3. *Tiles.* The surface gets a point in every third of a cube's width. Each point gets one flat splat that faces the way the surface does, 0.5 steps wide and 0.2 thick, with 99% opacity. A second, thicker one lies just under it, so that the far side cannot shine through. See [`tiles.ts`](../src/shape/tiles.ts).
4. *Paint.* The pictures are first brought to one shared light. Then the best six of them decide the colour of each point, and colours that disagree with the others are left out. See [`paint.ts`](../src/shape/paint.ts).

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

1. *The room gives the cameras.* Distinctive points on the object are left out. One solve then covers the whole film, however often the object is turned. If the room says too little, the object is taken along after all ([`cameras.ts`](../src/shape/cameras.ts)).
2. *The object tells when it was turned.* The cameras of two pictures fix the line on which a point must reappear, if it did not move. For every picture and the six before it, we count the matches on the object that lie within 3 pixels of their line. On a still object about 95% do at 5 degrees between the cameras, and 63% at 35. On a turned one about 10% do, at any angle [C]. The counts become a likelihood, and pictures are grouped until only contradictions are left ([`positions.ts`](../src/shape/positions.ts)).
3. *The outlines have a say as well.* Blurred pictures share too few points, and then look like a turn. Whoever turns an object also shifts it a little, and that shows in the outlines (see entry 3).
4. *Print bridges small turns.* A group needs five pictures to be measured by itself. Smaller ones are added to a large one by what is printed on them ([`byPrint.ts`](../src/shape/byPrint.ts)).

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

1. *Try many ways.* Turns in steps of 15 degrees standing up, and laid on eight sides or upside down if that does not settle it. They are ranked by shape, colour and pattern together ([`join.ts`](../src/shape/join.ts)).
2. *Line up by outlines alone.* A plane through two cameras that just touches the object must touch its outline in both pictures. This is called epipolar tangency. It needs no surface and no print, so mistakes in the surface cannot spread ([`touching.ts`](../src/shape/touching.ts)).
3. *Settle close calls late.* If two clearly different ways score within 5 points, both are lined up exactly before one is chosen.
4. *Look for contradictions.* If a part's outlines disagree with most of the others, it is thrown out ([`check.ts`](../src/shape/check.ts)). If the best way contradicts itself, the other candidates are lined up too. One is taken only if it is the only one that fits.
5. *Look for rivals.* A box is laid on each of its other sides, and a round thing is tried at every turn ([`rivals.ts`](../src/shape/rivals.ts)). A clearly better way is taken. If two are about equal, the part is left out, unless the object is plain and looks the same either way.

The rule behind it: a side that is missing is better than a wrong object.

**Evidence.**

| What | Before | After | Kind | Source |
|---|---|---|---|---|
| Average error of a join | 1.61° | about 0.40° | 21 computer-made scans | R11 |
| The carton, filmed live and built | 0 whole | 4 of 4 whole | replays of a real scan as a live camera, on the Mac | S, D |
| The carton, one live scan with front and back confused | 15 of 32 pictures | 27 of 32 | 1 replay | R11 |

In that last scan the wrong way had a misfit of 21.2 and the right one 10.8. In 99 versions of the carton scan with one picture taken out, 89 were joined rightly, 10 stayed apart and none was joined wrongly [D].

**Limits.**

- The 99 versions are variations of one real scan.
- Outlines cannot tell a box back to front, or a can turned around its axis. Print has to decide.
- Something six-sided could be joined a sixth of a turn off without a warning. No test scan shows it [D].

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

Then the label is unrolled into 120 columns and 32 rows. Only what differs from its surroundings counts, because the light in the room would otherwise favour the wrong turn. See `roundAxis` and `tryTurns` in [`rivals.ts`](../src/shape/rivals.ts).

**Evidence.** All computer-made. In the scan that failed, the label had been 56 to 155 degrees off, and is now within 1 degree. 17 other test scans did not change [R11].

**Limits.** One scan was cured. No real can or bottle has been tried. Print that exists only in short pieces can still fit in two ways, and then part of the object is left out [D].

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
2. *A plain picture counts for less when it says "empty".* Its vote for "inside" keeps its full weight ([`surface.ts`](../src/shape/surface.ts)).
3. *Lids.* Every closed-off empty space well inside the outlines gets a lid, stretched over its rim. If the pictures agree about what is on the lid, the surface really is there, and the hole is closed. If they disagree, they are looking past the lid at the walls behind it, and the hollow stays ([`hollows.ts`](../src/shape/hollows.ts)).
4. *Ironing.* Each bit of surface moves to where its neighbours that face the same way say it should be, and towards the outlines that see it from the side ([`iron.ts`](../src/shape/iron.ts)). It goes only as far as the pictures still agree about the print on it ([`agree.ts`](../src/shape/agree.ts)). Edges and laces stay.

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
- *Random numbers come from the two pictures being compared.* Splat.js takes them from the pair's place in the full list, and that list is unknown while filming ([`pairCheck.ts`](../src/shape/pairCheck.ts)).
- *The number of helpers must not matter.* Each piece of work depends only on what it is given ([`crew.ts`](../src/shape/crew.ts)).
- *Rehearse the end.* Whoever is done holds still for some seconds. The page uses them to find the cameras. If another picture comes, that work is thrown away ([`rehearsal.ts`](../src/shape/rehearsal.ts)).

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
- The rehearsal only runs for scans of up to 40 pictures [R11].
- "The same" holds for an uninterrupted scan. After a pause, outlines go on from the last 16 pictures only and differ by 1 to 3% of their area [D].

**How new.** *Known idea, new setting.* Working during capture is common. We found no other project that asks for the same result as afterwards, but we only searched for on-the-fly structure from motion and on-the-fly splatting.

---

## 7. Half a decibel may be nothing but luck

**The problem.** To see whether a change helps, one compares scores before and after. That only works if the same code gives about the same score twice.

**What is normally done.** Many papers report one run per scene. Some measured the spread: [0.37 dB between five runs](https://arxiv.org/html/2609.38525) that differ only in their random numbers, or [± 0.36 dB over ten](https://arxiv.org/html/2605.03337).

**What we found.** Our mean over seven scans moved by up to 0.87 dB, although our splats involve no chance at all. The chance came in earlier, where the solver checks which matches between two pictures belong together. It guesses the camera's movement from eight random matches. Splat.js never improved that guess. Two draws agreed about only 41 to 49% of the matches they kept, and 26% of the right ones were thrown away.

**What we do instead.** Every promising guess is fine-tuned to all matches near it, beginning with a wide limit that narrows over 12 rounds ([`pairCheck.ts`](../src/shape/pairCheck.ts)). And we compare averages over many scans.

![Bars: the spread falls from 4.8 to 0.5 dB for one scan, and from 0.87 to 0.03 dB for the mean.](figures/luck.svg)

**Evidence.** All from R11, computer-made scans unless noted.

| What | Splat.js's check | Ours |
|---|---|---|
| Two draws agree about the matches (11 sets of saved matches) | 41 to 49% | about 95 to 98% |
| Right matches thrown away | 26% | 1.5 to 2% |
| Time for a pair | 23 ms | 2 to 3 ms |
| Mean PSNR, other random numbers | 18.24 to 19.11 dB (8 draws, 7 scans) | 19.59 and 19.62 dB (2 draws, 12 scans) |
| Single scan | the teapot went from 20.1 to 15.3 dB | moves by up to 0.5 dB |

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

**What we do instead.** The page times that calculation before it shows anything. Above 8 ms it reloads itself, once at most ([`pageSpeed.ts`](../src/pageSpeed.ts)). If it is still slow when the outlines are saved, it reloads there and carries on with the same screen.

**Evidence.** The cure has worked by itself in the one logged visit since it was built: 13 ms when opened, 1 ms after loading again [P].

**Limits.** One phone. We do not know the cause, nor whether other phones do it. The Mac and the simulator do not show it. The factor of 13 to 34 assumes 1 ms as normal, on a clock that counts in whole milliseconds.

**A lead that we have not tested.** On iOS 27, WebKit runs some pages without compiled code on purpose, as part of a protection called Enhanced Security. A [bug report](https://bugs.webkit.org/show_bug.cgi?id=324968) measures slowdowns of about 4 to 55 times for pages opened over plain `http://`. Ours is served over `https://`. Whether the way a page is first opened can still set that protection off is worth checking.

**How new.** *Problem partly known; for the cure we found nobody describing it.* A [WebKit report from 2022](https://bugs.webkit.org/show_bug.cgi?id=235114) describes pages that are stuck at one of two speeds until they are reloaded or brought back to the front. We found no page that times itself and reloads. We searched for slow JavaScript on iOS that a reload cures, and for detecting missing compiled code.

---

## 9. The outline model remembers what it saw, so it has to be reminded

**The problem.** The page follows the object through the film with an outline model. Sometimes the person taps on something meanwhile, and the same model has to answer a question about another picture. After that, its outlines of the film came out differently.

**What is normally done.** Models such as [SAM 2](https://arxiv.org/abs/2408.00714) and [EdgeTAM](https://arxiv.org/abs/2501.07256) keep a memory of recent pictures. A program that runs them directly can keep a separate memory for each object. Here EdgeTAM runs inside Google's MediaPipe, in a browser, and follows one object at a time. An open model takes about 300 MB, so a second one is out of the question.

**What we do instead.** After any interruption, the model is shown the tapped picture again, and then the last 16 views it had looked at, in order. Then it goes on (`Follower.interrupt` in [`followObject.ts`](../src/cutout/followObject.ts)). Things with thin parts get two looks per picture, so there it is 32.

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

- *Ask the phone.* Its motion sensor felt how it was turned. Each camera is compared with up to six before and six after it. If it disagrees with more than half of them by over 5 degrees, it is dropped ([`sensor.ts`](../src/shape/sensor.ts)). Only neighbours count, because the sensor drifts.
- *Start from a phone's lens.* Splat.js first assumes a focal length of 1.2 times the picture's longer side. Phones film at about 0.8.
- *Refuse weak placements.* A camera has to explain 60% of its points, where 25% was enough before ([`solverFixes.ts`](../src/shape/solverFixes.ts)).

**Evidence.** The last two fixed most failed scans [R11]. In the newest iPhone scan all 108 cameras were placed, and all 108 agreed with the motion sensor [P].

**Limits.** The sensor feels turns and not places, so a camera that looks the right way from the wrong spot passes. If the person refuses access to the sensor, the check is missing. A cube on a completely plain desk still comes out wrong, with a warning [R10]. All this concerns one version of Splat.js, `9f698ab`. Newer ones have a check for contradictions of their own.

**How new.** *Known, used as published.* Motion sensors have long been combined with cameras. The findings about the option and the settings of Splat.js are our own.

---

## 11. One picture of the underside is enough, once the rest is known

**The problem.** People film round an object, and at the end tip it up for a second to show the bottom. In a real scan of a cube, 4 clear pictures showed the underside, out of 108. The finished cube had a plain grey bottom, and no message said so.

**What is normally done.** An object that was turned over is filmed all round once more. The two sets of pictures are then joined ([PFGS](https://arxiv.org/abs/2510.15386)), or the object is followed without a break while it is turned, with a depth camera ([GTR](https://arxiv.org/abs/2505.11905)). Our own build needs at least 5 pictures of each way the object lies, because fewer give no shape that could be joined.

**What we do instead.** By then the object is known from its other sides. So a leftover picture needs no shape of its own. It only has to be laid over the object, in the right way ([`strays.ts`](../src/shape/strays.ts)).

![The known object is turned in 3,000 ways, the way that fits the picture best is found, and the picture then paints the side that was missing.](figures/single-picture.svg)

1. *Try all turns.* 3,000 evenly spread turns are drawn with 700 points, 32 pixels wide. Size and place follow from the outline. The best 30 are improved with 1,500 points, and the best 5 of those with 5,000.
2. *Score.* A pixel on one side of the outline only costs most. Next comes a wrong colour, after allowing for a different light in the whole picture. A side that nobody has filmed may have any colour, at a cost of 0.6 of a wrong one. Otherwise the unknown side would fit everywhere.
3. *Doubt.* The best way has to be clearly better than the best one that is over 25 degrees away. If it is not, a neighbouring picture may help: the object mostly lay still from one picture to the next, so a picture that is sure tells where to look for the one beside it.
4. *Use only what is new.* A picture that shows less than 3% of the surface for the first time is not used. What is left is lined up exactly by its outlines, checked against the others, and then paints.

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
- The limits for a good fit were set on these same scans.
- A picture that is cut off at the edge, or has a hand in it, is not tried.
- Joins between the new side and the rest can show a thin line in the colour of the neighbour.
- One picture takes about half a second on a Mac. It has not been timed on a phone.

**How new.** *Known idea, new combination.* Finding how a known object is turned by drawing it and comparing is standard, for example in [MegaPose](https://arxiv.org/abs/2212.06870). Joining an object that was turned over is known as well. We found nobody who uses the first to add single leftover pictures of the underside to a scan. We searched for scanning flipped objects, unseen undersides, and registering one picture to a partial reconstruction.

---

## 12. Share links that cannot cost anything

**The problem.** A finished object has to open from a texted link. It has 3 to 5 MB, and the person who runs the page wants no bill, ever, whatever strangers do with it.

**What is normally done.** Files go into object storage such as Cloudflare's R2 or Amazon's S3. Both have free allowances, but need a payment card, and charge for what goes over.

**What we do instead.** The object goes into Workers KV, a store meant for small settings, on a plan without a payment card. When an allowance is used up, Cloudflare answers with an error and not with a bill. Our own limits are lower and come first, so that people read a sentence and not an error ([`limits.ts`](../share/worker/limits.ts)):

| Cloudflare's free limit | Ours |
|---|---|
| 1 GB stored | 900 MB, and 8 MB for one object |
| 1,000 writes a day | 100 objects a day, of 2 writes each, and 20 from one address |

Links end after seven days, by the store's own expiry. That makes room without anybody cleaning up.

*No accounts, but only the sharer can delete.* The browser makes up a random secret and keeps it. The link contains only its hash. So nobody can guess a link or write over someone else's, and sending the same object again after a lost connection gives the same link ([`ids.ts`](../share/worker/ids.ts)).

**Evidence.** Tried from upload to deletion in Chrome and in Safari's engine, on one computer, with a stand-in for Cloudflare's store. The limits are covered by unit tests in `share/worker`.

**Limits.**

- Not tried on Cloudflare itself yet, nor from a phone.
- The free plan gives 10 ms of computing per request. Checking an upload took 4 to 6 ms on a Mac, with peaks above 10 [D].
- KV cannot count safely. Many uploads within one minute can go over our limits, and then Cloudflare's stop them.
- Some 200 to 280 objects fit at once. Someone with many addresses could fill that for a week.

**How new.** *Known, used as published*, in a use it was not made for. KV [allows values of up to 25 MB](https://developers.cloudflare.com/kv/platform/limits/).
