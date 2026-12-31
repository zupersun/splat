import { DoubleTap } from './doubleTap';
import { placeOn } from '../device/upright';
import type { ObjectMotion } from './objectMotion';

/** A tap may wander this far, in pixels, and last this long, in milliseconds. */
const TAP_WANDER = 10;
const TAP_TIME = 300;
const KEY_TURN = 0.26;
const KEY_ZOOM = 0.85;

interface Point {
  x: number;
  y: number;
}

/**
 * Turns fingers, mouse, wheel and keys on `element` into motion of the object.
 * `objectSize` gives the object's radius on screen in pixels, so its surface keeps up
 * with the finger at any zoom. `changed` runs after anything that needs a new picture.
 * `held` hears of the first finger that touches it, and of the last one that lets go.
 * Returns a function that stops listening.
 */
export function listenForGestures(
  element: HTMLElement,
  motion: ObjectMotion,
  objectSize: () => number,
  changed: () => void,
  held: (isHeld: boolean) => void = () => {},
): () => void {
  const pointers = new Map<number, Point>();
  const doubleTap = new DoubleTap();
  let tap: { x: number; y: number; time: number } | null = null;
  const stop = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void) =>
    element.addEventListener(type, handler, { signal: stop.signal, passive: false });

  on('pointerdown', (event) => {
    if (event.button !== 0 || pointers.size === 2) return;
    element.setPointerCapture(event.pointerId);
    tap = pointers.size === 0 ? { ...placeOn(element, event), time: event.timeStamp } : null;
    pointers.set(event.pointerId, placeOn(element, event));
    motion.grab();
    held(true);
    changed();
  });

  on('pointermove', (event) => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const now = placeOn(element, event);
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, now);
    if (tap && Math.hypot(now.x - tap.x, now.y - tap.y) > TAP_WANDER) tap = null;

    // Two fingers move the object by their middle, so each one counts for half.
    const reach = objectSize() * (other ? 2 : 1);
    const twist = other ? angleBetween(before, now, other) : 0;
    motion.turn((now.x - before.x) / reach, (now.y - before.y) / reach, twist);
    if (other) motion.zoomBy(gap(before, other) / gap(now, other));
    changed();
  });

  const lift = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId) || pointers.size > 0) return;
    motion.release();
    held(false);
    const tapped = event.type === 'pointerup' && tap !== null && event.timeStamp - tap.time < TAP_TIME;
    if (tapped && doubleTap.tap(event.clientX, event.clientY, event.timeStamp)) motion.goBack();
    changed();
  };
  on('pointerup', lift);
  on('pointercancel', lift);
  on('lostpointercapture', lift);

  on('wheel', (event) => {
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
    // Browsers report a trackpad pinch as a wheel with Ctrl, in much smaller steps.
    motion.zoomBy(Math.exp(pixels * (event.ctrlKey ? 0.01 : 0.0015)));
    changed();
  });

  on('keydown', (event) => {
    // Leaves browser shortcuts such as Cmd + and Alt Left alone.
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (!pressKey(event.key, motion)) return;
    event.preventDefault();
    changed();
  });

  return () => stop.abort();
}

function pressKey(key: string, motion: ObjectMotion): boolean {
  switch (key) {
    case 'ArrowLeft':
      motion.push(-KEY_TURN, 0);
      return true;
    case 'ArrowRight':
      motion.push(KEY_TURN, 0);
      return true;
    case 'ArrowUp':
      motion.push(0, -KEY_TURN);
      return true;
    case 'ArrowDown':
      motion.push(0, KEY_TURN);
      return true;
    case '+':
    case '=':
      motion.zoomBy(KEY_ZOOM);
      return true;
    case '-':
      motion.zoomBy(1 / KEY_ZOOM);
      return true;
    case 'Home':
    case '0':
      motion.goBack();
      return true;
    default:
      return false;
  }
}

const gap = (a: Point, b: Point) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));

/** How far `from` to `to` goes anticlockwise around `middle`, in radians. */
function angleBetween(from: Point, to: Point, middle: Point): number {
  const [ax, ay, bx, by] = [from.x - middle.x, from.y - middle.y, to.x - middle.x, to.y - middle.y];
  // Screen y points down, hence the minus.
  return -Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
}
