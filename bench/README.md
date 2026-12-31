# Test bench

Computer-made phone scans with known answers, and a scorer for the splats built from them. Everything generated goes to `bench/out` (not in git). It needs system Chrome and playwright-core: set `BENCH_PLAYWRIGHT` to a folder where playwright-core is installed, ending in a slash. The commands serve on port 5800, or any free one when it is busy.

## Make scans

    node bench/gen.mjs list                      # names of sets and groups
    node bench/gen.mjs cube-turned figure-sloppy # some sets
    node bench/gen.mjs cube                      # one object, all its motions, about a minute
    node bench/gen.mjs all                       # all 33 sets, about 6 minutes, 0.5 GB
    node bench/gen.mjs --preview box             # a few pictures per set, for a quick look
    node bench/sheet.mjs cube-turned --every 5   # one picture showing the whole set

A set is `<object>-<motion>`. The same name always gives the same scan. `--fov 67` changes the lens.

- Objects: `cube`, `figure`, `mug`, `teapot` (plain, slightly glossy), `sneaker`, `basket` (thin wires), `box` (glossy, with text), `can` (perfectly round, so only its label shows how it is turned). On request, and not in `all`: `glasses` (thin frames), `plaincase`, `plainbox` and `plaincup` (white, without print), and `bulb`.
- `around`: the object stays still, two full circles at different heights. 60 pictures.
- `turned`: a third of a circle, then the object is turned about 90 degrees, four times. 60 pictures. The underside is never seen.
- `flipped`: a full circle, then the object lies on its side, another circle. 80 pictures.
- `front`: only `poster-front`. A sheet of paper on a wall, filmed from side to side. 45 pictures.
- `sloppy`: like `turned`, plus a hand moving the object in 10 pictures, more blur, and gaps. 60 pictures.
- `steps`: turned a little by hand 12 times, with 3 pictures each time. 39 pictures. Not part of `all`.
- `spun`: the person stands still and turns the object by hand, 38 to 58 degrees at a time, all the way round. 51 pictures. Not part of `all`.
- `late`: two full circles, then the object lies on its side for the last 24 pictures, seen from half a circle. 90 pictures. Not part of `all`.
- `turning`: the phone stays in one place and the object is turned further before every picture. 48 pictures. Not part of `all`.

## What is in a set

- `frame_0000.jpg`, `mask_0000.png`: picture and object outline. The outline leaves out what a hand hides, and is smeared like the picture when that is blurred.
- `frames.json`: `time`, `focus` (always 0) and `turn`, the shape the app stores. No answers in it.
- `hold_00.png`: 24 clean views of the object alone, with transparency, for scoring. Every spot is lit as in the resting positions in which the scan saw it.
- `truth.json`: lens, object size, and for every picture:
  - `R` (row by row) and `t`: object to camera, in metres. Camera x right, y down, z forward. The object's own axes have y up and the middle of its bounding box at 0.
  - `f`: focal length in pixels. The centre of the picture is `cx`, `cy`, and there is no lens distortion.
  - `seg`: resting position, or -1 while a hand moves the object. `hand`: a hand is there.
  - `turn`: simulated motion sensor (x, y, z, w), phone to world with z up, drifting 4 degrees a minute.
  - `room`: camera position relative to the desk, for checking a solve made on the background.
  - `blur_px`: how far the object's middle moved while the shutter was open.
  - `holdouts[].nearest_scan_view_deg`: angle to the closest picture in the scan.

## Build and score

    node bench/build.mjs cube-turned             # about half a minute, then the scores
    node bench/build.mjs cube-turned --name mine # keeps the result apart from the last one
    node bench/build.mjs cube-turned --log       # also prints what the build says about each step

This runs `src/shape` as it is now, in Chrome, on a set that `gen.mjs` made. The result goes to `bench/out/built`, and its `.png` shows the truth above the result. Outlines and the pictures with a hand come from the truth, so this says nothing about `src/cutout`.

To judge a change, build the same sets with and without it. One set says little: other random numbers alone move it by up to 0.5 dB. And computer-made scans are easier than real ones, so a change that helps here still has to prove itself on real films.

## Score a result of your own

    node bench/score.mjs --set cube-turned --spz result.spz --cams solve.json [--out bench/out/scores/name]
    node bench/poses.mjs --set cube-turned --cams solve.json [--quiet] [--json]

`--cams` is `{ "cams": [{ "imgIdx": 0, "R": [9 numbers], "t": [3 numbers] }] }`. `imgIdx` is the number in the picture's file name. The cameras must be in the same space as the splat. The app moves its finished splat, so add what it used: `"transform": { "scale", "quaternion", "translate" }`, which is `toFile` in `src/shape/paint/tiles.ts`.

Both commands work out size, rotation and shift from the largest group of cameras that agree, and say how many that was. Cameras must be relative to the object. A solve made on the desk of a `turned` set only fits one resting position.

The scorer writes `.json` with every number and `.png` with the truth above the result. It reports:

- IoU: overlap of the outlines. `extra` and `missing` say which way it is wrong.
- PSNR inside the box around both outlines, also after evening out an overall colour cast.
- SSIM, only where there is object.
- Surface: the splat's outermost layer held against the true shape, at 40,000 places that can be seen from outside. Outlines cannot show a dent: a can with 13% of its side dented still had an IoU of 0.979. All in shares of the object's longest side:
  - `dented`: share of the filmed surface that lies more than 1% too deep or is missing. `holes`: the same for more than 4%. `deepest`: how deep the worst hundredth lies (25% is the most it can say).
  - `swollen`: share that lies more than 1% too far out.
  - `filled`: share that belongs to a real hollow, such as the inside of a mug, that was closed over.
  - `open`: share of the whole surface, filmed or not, where there is nothing.
  - A splat made from the model itself scores 0.0% in all of them. Camera errors shift them a little: half a degree is 0.4% at the rim.
- Edges, for the cube, the box and the can: a strip of 2.5 mm to either side of every edge, in all held-out views. `colour`: typical error in it, of 255. `off`: how far the strip has to slide to fit best, in millimetres, on average and for the worst tenth. The means over whole pictures hardly notice an edge.
- Averages over all views, views the scan saw from within 35 degrees, and views from below, plus the worst view.

## Check the bench itself

    node bench/selftest.mjs figure-flipped       # the set has to exist
    npx vitest run bench                         # the measures of dents, holes and edges

Builds a splat straight from the model, hides it in a made-up solver's space with some wrong cameras, and checks that it scores high, that turned copies score low, and that the poses match the scan's masks.

## Known limits

- Real desks and rooms have more small clutter, and real phone noise reduction smears detail differently. The wood grain is crisper than in real pictures from a phone, so solving cameras is probably easier here.
- No lens distortion, rolling shutter or focus hunting. The lens is 60 degrees tall; a real scan with an iPhone solved to about 67.
- Shine changes with the viewpoint, and a plain splat cannot follow that. So a perfect splat still scores only about 23 (glossy box) to 30 dB, and about 0.99 IoU (0.90 for the basket's thin wires). Camera errors of half a percent of the distance cost another 1.5 dB. The self test shows what is reachable for a set.
- Views the scan never saw are lit by a guess. Judge colour by the "seen" line.
