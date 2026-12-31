# Roadmap

What is left to do, and what counts as done. How things work today is in [design.md](design.md).

## Where it stands

The whole path works: guided filming, outlines, building, viewing, and saving a file for Apple devices. It has been tried with real scans on one iPhone, and otherwise in Chrome and in Safari's engine on a computer. The screens, the home page, About and Privacy are built.

## Before the first release

- [ ] Scans on a real iPhone with the current version, looking for crashes, speed and quality.
- [ ] Save an object on an iPhone and check its colours in Quick Look and AR.
- [ ] Put the site online and scan once from there ([publishing.md](publishing.md)).
- [ ] Try a real Android phone. This comes last, once the rest is finished.

## Quality

Ordered by how much people notice them. The causes, as far as they are known, are in [design.md, section 10](design.md#10-known-limits).

- **Shiny, dark and see-through things.** They take on the colour of the table, or show smudged reflections. Clear glass mostly fails.
- **Undersides and sides filmed from one spot.** They have little shape of their own and are joined less reliably.
- **Edges.** Clear-cut edges look slightly soft or wavy close up.
- **Sides nobody filmed** are closed with a calm, plain colour. Something better would be welcome, but nothing may be invented.
- **Thin things:** wires, chains, the arms of glasses.
- **Objects turned by hand** in front of a phone that stays put. This is not the normal way to scan, so it comes after the rest.

A change to any of these has to help objects in general. It is judged on real films, by somebody who does not know which result is the new one.

## Speed

The goal is 10 seconds from the end of filming to the finished object. The last long scan measured on an iPhone took 65, and much work has moved into the filming since. New measurements on a phone come first. Next are finding the cameras earlier, and running the last steps on the graphics chip or on several workers.

## Ideas for later

- Moving reflections on shiny objects. A trial is in the code (`?shine=1`, not in the published build).
- Depth guessed by a small model where measuring fails (`?depth=1`, the same). It takes about 130 MB more, and one scan with it ended in a crash.
- A gallery with accounts. It must never be able to send anybody a bill.
- A file that Android phones can open with a tap.
