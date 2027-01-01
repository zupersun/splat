<div align="center">

<a href="https://jaspersun.ca/splat"><img src="docs/figures/matcha.webp" width="720" alt="A sheep matcha in a glass comes together from small dots of colour"></a>

# Splat

**Scan an object with your phone and get it back in 3D**

[**Try Splat**](https://jaspersun.ca/splat)

iPhone with iOS 26 or later · Android with a recent Chrome (not tried on a real phone yet)

</div>

---

What is something you can't live without? Everyone has a few things they cherish deeply: an old camera, a keychain, something that's uniquely you. Splat turns these items into 3D for you to share with the world.

Put your object on a table, walk around it while you film, then flip it over to show the bottom. Your phone builds a 3D copy that you can turn around, look at up close and keep. It all happens in a web page, so there is nothing to install and no account to make.

On an iPhone or iPad you can save your object as a USDZ file, to keep or to send to somebody. It opens with a tap on any iPhone or iPad, where AR stands it on your own table. A Mac opens the file too. An Android phone shows the object, but can't save it.

## How it works

The 3D copy is a **Gaussian splat**, made of many small, flat dots of colour. Splat works like a tiler: it measures the shape of your object first, then lays the dots on it like roof tiles.

| Step | What happens | Made with |
|---|---|---|
| **Cut out** | Tap your object, and Splat follows it from picture to picture. The table and the room are left behind. | [EdgeTAM](https://huggingface.co/litert-community/MediaPipe-MaskTracker-EdgeTAM) in [MediaPipe](https://github.com/google-ai-edge/mediapipe) |
| **Locate** | The room shows where your phone was for each picture. | Structure from motion with [Splat.js](https://github.com/arrival-space/splat.js) |
| **Measure** | When you move, things close to you shift more than things far away. That gives the shape. | Plane sweeps in WebGPU, then a vote on a 128³ grid |
| **Paint** | The shape is covered in splats, smaller where there is print or an edge, with colours from your pictures. | Our own code, in [`src/shape`](src/shape) |
| **View** | You turn the object around under one soft light. | [Spark](https://github.com/sparkjsdev/spark) and [three.js](https://threejs.org) |

### What is unusual about it

- **The splats aren't optimised.** Gaussian splatting usually starts with loose dots and adjusts them thousands of times until they look like the pictures. The first version did that, and a cube came out as fog and spikes. Measuring the surface first fixed it.
- **You can flip the object while you film.** Splat finds your phone's position from the room alone, so the room has to stay still but the object doesn't.
- **It checks its own answer.** Two sides of an object can fit together in several ways. Splat tries the other ways too, and leaves a side out when it can't tell which is right.

[Discoveries](docs/discoveries.md) has the evidence for each of these, and where they stop working.

### What is still hard

Glass, mirrors and things as thin as a wire are still difficult. So is a plain object on a plain table, because there is so little to compare between two pictures.

## Privacy

What you scan stays on your phone. Nothing you film is uploaded.

- **On your phone:** your last object and the pictures from your last scan stay in the browser until your next object replaces them. Those pictures show the room too.
- **Counted:** how many scans were filmed and how many objects were built, but not by whom or of what. Cloudflare, which hosts the site, also counts visits.
- **Not there at all:** accounts, ads and cookies.

The [Privacy page](https://jaspersun.ca/splat/privacy) has the details.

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

Open `/scan` at the address it prints, in a current Chrome. A computer with a camera is enough to try things out. Go to `/scan` directly, because "Scan now" on the home page only shows a QR code on a computer. A scan needs at least 20 pictures.

To scan with a phone, run `npm run dev:phone`. Phones only allow the camera over HTTPS, and this serves the page with a certificate that the phone trusts.

| Command | Does |
|---|---|
| `npm run dev` | Local server |
| `npm test` | Unit tests |
| `npm run build` | Type check, then the pages in `dist/`, without the outline models |
| `npm run dev:phone` | Serves the site to your own phone, through [Tailscale](https://tailscale.com) |
| `npm run deploy` | [Puts the site online](docs/publishing.md) |
| `npm run count` | Shows the published site's totals, if you are signed in to its Cloudflare account |

Without a camera, [`bench/`](bench) makes computer-made scans with known answers, builds them with the code as it is, and scores the result.

## Working on it

If you are new to the code, read these in order:

1. [How it works](docs/design.md): the idea, the words used here, and one scan followed through the code. The first three sections are enough to begin.
2. [CLAUDE.md](CLAUDE.md): the rules every change has to keep, and what is easy to get wrong. It is written for people as much as for coding assistants.
3. [Roadmap](docs/roadmap.md): what is left to do.

[Discoveries](docs/discoveries.md) and [research](docs/research.md) say why things are the way they are, with the evidence. Look there before you propose another library or format.

## Where things are

| Folder | Holds |
|---|---|
| [`src/site`](src/site), [`src/about`](src/about) | The home page with its menu, About and Privacy |
| [`src/guide`](src/guide) | The three drawings that say how to scan |
| [`src/capture`](src/capture) | Filming, and the guidance while you film |
| [`src/cutout`](src/cutout) | Cutting the object out of each picture |
| [`src/shape`](src/shape) | Cameras, surface, joining the sides, paint |
| [`src/build`](src/build) | The order of the steps, and what the screen shows meanwhile |
| [`src/viewer`](src/viewer) | Turning the finished object, and its light |
| [`src/usdz`](src/usdz), [`src/share`](src/share) | The file you save |
| [`src/loading`](src/loading) | The objects on the home page, and the small renderer that draws them |
| [`src/store`](src/store) | Keeping scans in the browser |
| [`server`](server) | The small script that counts scans and objects |
| [`bench`](bench) | Computer-made test scans, and the scoring |
| [`docs`](docs) | How it works, what was found, and how to publish it |

## Licence

The code is under the [MIT licence](LICENSE). The outline models and the libraries that Splat uses keep their own, all listed [on the site](https://jaspersun.ca/splat/licenses.md).

<div align="center">
  <br>
  <sub>2026 @ zupersun</sub>
</div>
