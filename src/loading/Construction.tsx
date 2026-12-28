import { useEffect, useRef } from 'react';
import { startDrawing } from './draw';
import { partUnder } from './grab';
import { rotate, Spin } from './spin';
import { Sorter, type Vector } from './splats';
import { BUILT, builtAt, roundAt } from './timeline';

const BALL = Math.sqrt(3);

/**
 * Shows how a splat is made, over and over: points turn up, grow into blobs, and
 * these split until the object is sharp. It turns by itself and under a finger, and
 * fills its parent. The objects take turns. Their lists come from `construction` in splats.ts,
 * and more of them may be added to the end later on. The ball around the finished object
 * takes `share` of the parent's shorter side.
 */
export function Construction({ objects, share = 0.68 }: { objects: Float32Array[]; share?: number }) {
  const frame = useRef<HTMLDivElement>(null);
  const latest = useRef(objects);
  latest.current = objects;
  const first = objects[0];

  useEffect(() => {
    if (!first) return;
    const parent = frame.current!;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A new one every time: one that was let go of cannot be drawn on again.
    const canvas = parent.appendChild(document.createElement('canvas'));
    const stop = new AbortController();
    const spin = new Spin(calm);
    let splats = first;
    let sorter = new Sorter(splats);
    let round = 0;
    const finger = { id: -1, x: 0, y: 0, onObject: false };
    const held = { part: [0, 0, 0] as Vector, press: 0 };
    let drawing = startDrawing(canvas);
    /** How many pixels the object's unit takes. */
    let unit = 1;
    let time = 0;
    let last = performance.now();

    const fit = () => {
      const { clientWidth: width, clientHeight: height } = parent;
      if (!width || !height) return;
      const sharpness = Math.min(devicePixelRatio, 2.5);
      unit = (Math.min(width, height) * share) / 2 / BALL;
      drawing?.resize(Math.round(width * sharpness), Math.round(height * sharpness), unit * sharpness, sharpness);
    };
    const show = () => {
      drawing?.show(splats);
      fit();
    };
    show();
    const resized = new ResizeObserver(fit);
    resized.observe(parent);

    let next = requestAnimationFrame(function step(now) {
      next = requestAnimationFrame(step);
      const seconds = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const touched = finger.id !== -1;
      // It does not come apart by itself while somebody holds it.
      if (!touched || builtAt(time) < BUILT) time += seconds;
      spin.step(seconds);
      if (roundAt(time) !== round) {
        // Nothing of the last one is left on the screen by now.
        round = roundAt(time);
        splats = latest.current[round % latest.current.length] ?? splats;
        sorter = new Sorter(splats);
        drawing?.show(splats);
        held.press = 0;
        spin.startAgain();
      }
      const opens = touched && finger.onObject;
      held.press += ((opens ? 1 : 0) - held.press) * (1 - Math.exp(-seconds / (opens ? 0.18 : 0.5)));
      const built = calm ? BUILT : builtAt(time);
      const [x, y, z, w] = spin.rotation;
      drawing?.sort(sorter.sort(rotate([-x, -y, -z, w], [0, 0, 1])));
      drawing?.draw({ rotation: spin.rotation, built, held });
    });

    const on = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void) =>
      parent.addEventListener(type, handler, { signal: stop.signal });
    /** Where the finger is, in the object's units from its middle. */
    const follow = (event: PointerEvent) => {
      const { left, top, width, height } = parent.getBoundingClientRect();
      finger.x = (event.clientX - left - width / 2) / unit;
      finger.y = (top + height / 2 - event.clientY) / unit;
    };
    on('pointerdown', (event) => {
      if (finger.id !== -1 || event.button !== 0) return;
      parent.setPointerCapture(event.pointerId);
      finger.id = event.pointerId;
      follow(event);
      const part = partUnder(splats, spin.rotation, finger.x, finger.y);
      finger.onObject = part !== null;
      if (part) {
        // Elsewhere it opens anew. The same spot goes on from where it is.
        if (Math.hypot(...part.map((value, i) => value - held.part[i]!)) > 0.3) held.press = 0;
        held.part = part;
      }
      spin.grab();
    });
    on('pointermove', (event) => {
      if (finger.id !== event.pointerId) return;
      const { x, y } = finger;
      follow(event);
      // The near side keeps up with the finger.
      spin.drag((finger.x - x) / 1.2, (y - finger.y) / 1.2);
    });
    const lift = (event: PointerEvent) => {
      if (finger.id !== event.pointerId) return;
      finger.id = -1;
      spin.release();
    };
    on('pointerup', lift);
    on('pointercancel', lift);
    // The graphics chip may be taken away while the page is in the background.
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault(), { signal: stop.signal });
    canvas.addEventListener('webglcontextrestored', () => {
      drawing = startDrawing(canvas);
      show();
    }, { signal: stop.signal });

    return () => {
      stop.abort();
      cancelAnimationFrame(next);
      resized.disconnect();
      drawing?.stop();
      canvas.remove();
    };
  }, [first, share]);

  return <div ref={frame} className="construction" aria-hidden="true" />;
}
