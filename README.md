<div align="center">

<a href="https://jaspersun.ca/splat"><img src="docs/figures/matcha.webp" width="720" alt="A sheep matcha in a glass comes together from small dots of colour"></a>

# Splat

**Scan an object with your phone and get it back in 3D**

[**Try Splat**](https://jaspersun.ca/splat)

iPhone with iOS 26 or later · Android with a recent Chrome (not tried on a real phone yet)

</div>

---

Everyone has a few things they live with every day: a favourite mug, a set of keys, an old camera. Splat turns them into 3D objects that you can turn around, look at up close and keep.

Put your object on a table, walk around it while you film, then flip it over to show the bottom. Your phone does the rest. There is no app to install and no account, and what you film isn't sent to a server.

## How it works

The result is a **Gaussian splat**: a 3D object made of many small, soft discs of colour. All of it is built in the browser, on the phone's own graphics chip.

| Step | What happens | How |
|---|---|---|
| **Cut out** | Tap the object, and it is followed from picture to picture | [EdgeTAM](https://huggingface.co/litert-community/MediaPipe-MaskTracker-EdgeTAM) in [MediaPipe](https://github.com/google-ai-edge/mediapipe) |
| **Locate** | Find where the phone was for each picture | Structure from motion with [Splat.js](https://github.com/arrival-space/splat.js) |
| **Measure** | Compare neighbouring pictures to get the shape | Plane sweeps in WebGPU, then a vote on a 128³ grid |
| **Paint** | Lay flat splats on the surface and colour them | Our own, in [`src/shape`](src/shape) |
| **View** | Turn it around under one soft light | [Spark](https://github.com/sparkjsdev/spark) and [three.js](https://threejs.org) |

On an iPhone or iPad you can save the object as a USDZ file. It opens with a tap, and in AR you can stand it on your own table. A Mac opens the file too.

### What is unusual about it

- **The splats aren't optimised.** Gaussian splatting usually starts with a loose cloud and adjusts it thousands of times until it matches the pictures. The first version did that, and a cube came out as fog and spikes. Now the surface is measured first and the splats are laid straight onto it.
- **You can flip the object while filming.** The cameras are found from the room, with the object left out, so the room has to stay still but the object doesn't.
- **It checks its own answer.** Two halves of an object can fit together in several ways. Splat tries the rivals, and leaves a side out when it can't tell which is right.

[What was found along the way](docs/discoveries.md) has the evidence and the limits of each of these, and many more.

### What is still hard

Glass, mirrors and things as thin as a wire. So is a plain object on a plain table, because there is so little to compare between two pictures.

## Privacy

- Your pictures stay on your phone. Nothing you film is uploaded.
- There are no accounts, no ads and no cookies.
- Visits are counted, and how many scans were filmed and objects built. Who filmed them, or what, is not.
- The pictures of your last scan and your last object stay in your browser until a new object replaces them.

## Run it yourself

You need [Node.js](https://nodejs.org) 22.12 or later.

```bash
git clone https://github.com/zupersun/splat.git
cd splat
npm install
```

The two models that cut the object out aren't in the repository. Download [`edgetam_S512_m2_fp16.task`](https://huggingface.co/litert-community/MediaPipe-MaskTracker-EdgeTAM) and [`interactive_segmentation.task`](https://huggingface.co/litert-community/MediaPipe-InteractiveSegmenter-MagicTouch) into one folder, then:

```bash
node src/cutout/browser/files.mjs <that folder>
npm run dev
```

Then open `/scan` at the address it prints, in a current Chrome. A computer with a camera is enough to try things out, but "Scan now" on the home page only shows a QR code there. A scan needs at least 20 pictures. Phones only allow the camera over HTTPS, so to scan with one, serve the page with a certificate that the phone trusts, for example with `npm run dev:phone`.

| Command | Does |
|---|---|
| `npm run dev` | Local server |
| `npm test` | Unit tests |
| `npm run build` | Type check, then the pages in `dist/`, without the outline models |
| `npm run dev:phone` | Serves the site to your own phone, through [Tailscale](https://tailscale.com) |
| `npm run deploy` | [Puts the site online](docs/publishing.md) |

Without a camera, [`bench/`](bench) makes computer-made scans with known answers, builds them with the code as it is, and scores the result.

## Working on it

New to the code? Read in this order:

1. [How it works](docs/design.md): the idea, the words used here, and one scan followed through the code. The first three sections are enough to begin.
2. [CLAUDE.md](CLAUDE.md): the rules every change has to keep, and what is easy to get wrong. It is written for people as much as for coding assistants.
3. [Roadmap](docs/roadmap.md): what is left to do.

[Discoveries](docs/discoveries.md) and [research](docs/research.md) hold the evidence, for when you want to know why something is the way it is, or are about to propose another library or format.

## Where things are

| Folder | Holds |
|---|---|
| [`src/capture`](src/capture) | Filming, and the guidance while you film |
| [`src/cutout`](src/cutout) | Cutting the object out of each picture |
| [`src/shape`](src/shape) | Cameras, surface, joining the sides, paint |
| [`src/build`](src/build) | The order of the steps, and what the screen shows meanwhile |
| [`src/viewer`](src/viewer) | Turning the finished object, and its light |
| [`src/usdz`](src/usdz), [`src/share`](src/share) | The file you save |
| [`src/loading`](src/loading) | The objects on the homepage, and the small renderer that draws them |
| [`src/store`](src/store) | Keeping scans in the browser |
| [`bench`](bench) | Computer-made test scans, and the scoring |
| [`docs`](docs) | How it works, what was found, and how to publish it |

<div align="center">
  <br>
  <sub>2026 @ zupersun</sub>
</div>
