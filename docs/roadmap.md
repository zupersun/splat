# Roadmap

Target: shipped end to end by 2026-12-29.

**Status:** agreed with Jasper 2026-12-22. This is an MVP, so every decision below can be revisited. As of 2026-12-24 scanning, outlining, building and viewing work on the Mac, and wait for a test on the iPhone. Save and share links are built and tested on the Mac (2026-12-25), not yet on a phone or on Cloudflare.

## Decisions

Jasper chose the recommended option for all five on 2026-12-22, then changed D3 on 2026-12-23 and D5 on 2026-12-25.

| # | Decision | Chosen |
|---|---|---|
| D1 | Rough version of the whole path first, or finish each chunk in turn | Rough path first, then optimize chunk by chunk |
| D2 | What Save gives people | A short video for texting, plus the 3D file |
| D3 | Where a scan becomes a splat (changed 2026-12-23) | On the user's phone, with no fallback. If it is too slow or crashes, lighten the work: fewer frames, smaller images, fewer splats, fewer iterations |
| D4 | How the object is selected | Centre and tap, with the cutout made after scanning |
| D5 | Where shared objects are kept (changed 2026-12-25) | Cloudflare Workers KV, which needs no payment card and so can never bill. It holds less than R2: about 200 to 280 objects at once |

## Chunks

Each chunk gets a rough pass by Dec 24, then an optimizing pass in this order.

| Chunk | Optimized for | Done when |
|---|---|---|
| 1. Splat engine | Speed, memory, quality, cutout | 10 runs on saved test scans, including back-to-back runs, with no crash; under 5 minutes from the end of the scan (revise after the iPhone test); Jasper would text the easy and detailed results to a friend. Shiny objects are reported, not gated. |
| 2. Capture | Guidance, frame picking, partial angles | Someone who has never seen it completes a usable scan of a freestanding object and a poster, with no help |
| 3. Viewer and save | Smooth rotation, small files | A friend who is texted the saved item can open it unaided |
| 4. Share links | Upload, expiry, previews, limits | A texted link shows the object's picture and opens in 3D; oversized and over-limit uploads are refused; an expired link shows a clear page |
| 5. UI design | Look and flow | Jasper approves, within one day |
| 6. Launch check | Failures and other devices | 5 of 6 fresh scans succeed; failure messages work; one Android phone checked, or the page says it was tested on iPhone |

**Passed between chunks:** one scan record, saved to IndexedDB at each stage. It holds frames, masks, focal length, solved cameras, the scanned angle range, the finished `.spz`, the poster image and the starting view.

## Schedule

| Date | Built | Needed from Jasper |
|---|---|---|
| Dec 22 | iPhone test | Film and import the test clips |
| Dec 23 | Test page live on HTTPS. Bare in-page capture. Viewer and share working with a sample splat | Cloudflare login |
| Dec 24 | Rough full path: scan → solve → build splat → view → save → link | Run it on the iPhone. Results set how much to lighten the work |
| Dec 25 | Light day: automated tests, error messages | Optional: let a relative try a scan |
| Dec 26 | Engine and cutout optimized. First-time-user test | iPhone runs. **Decide: keep or cut the cutout** |
| Dec 27 | Capture guidance optimized. No new features after tonight | iPhone runs |
| Dec 28 | UI design pass. Upload limits and abuse tests | Approve the look |
| Dec 29 | Launch check, fixes, launch | **Final go or no-go** |

**If time runs short, cut in this order:** example carousel, second higher ring, `.ply` download, object cutout, detailed ring visuals.

**Smallest version worth shipping:** scan in the page, build the splat on the phone, rotate the result, save it, text a one-week link. The background may still be visible.

**Speed goal, from Jasper (2026-12-24): 10 seconds after filming.** On the iPhone the cube (39 pictures) took 64: outlines 18, landmarks 10, matching and cameras 12, preparing pictures 3, shape 1, joining 8, finishing 12. Order of work: landmarks while filming (done), then outlines while filming (a fast page needs 0.11 s per picture), then cameras while filming, then the last steps on the graphics chip or on several workers.

**For later, from Jasper (2026-12-24):** objects with clear-cut edges, such as the cube, still look slightly fuzzy. Acceptable for now.

**For later, from Jasper (2026-12-25):** the side an object stands on is nearly always unseen, and is closed with a plain grey now. That is fine for the moment, but should get a better solution.

**Must exist at launch:** messages for unsupported device, denied permission, failed solve and reloaded tab; upload limits, admin delete and a report link (built; Turnstile is built in but needs keys); a privacy sentence (scans stay on the device; sharing uploads the finished model); readable contrast and labelled buttons.
