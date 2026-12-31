// A page cannot keep an iPhone from turning it when the phone is held sideways:
// Safari has no lock for that. So the scan is turned back by as much, and stays
// where it was on the phone. Only the camera's picture stays as Safari shows it,
// because that is upright already.

import { pageAngle } from '../capture/videoTurn';
import { back as undo, turnBox, turnPoint, type Turned } from './quarters';

/** A phone on its side. Larger screens have room for the page either way. */
const ON_ITS_SIDE = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)';

/** How far anticlockwise the page has to be turned to look as if the phone were upright. */
export function turnedBack(): Turned {
  const angle = pageAngle();
  return angle % 180 && matchMedia(ON_ITS_SIDE).matches ? angle : 0;
}

/** The size may change before the angle, or after it, or not at all from one side to the other. */
export function watchTurns(changed: () => void): () => void {
  const stop = new AbortController();
  for (const type of ['resize', 'orientationchange']) addEventListener(type, changed, { signal: stop.signal });
  return () => stop.abort();
}

/** How far a picture is turned within the turned page, when the screen shows it turned by `turned`. */
export const within = (turned: Turned, page: Turned): Turned => ((turned + undo(page)) % 360) as Turned;

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The turned page that something is in, and how far it is turned. */
function pageOf(element: Element): { turned: Turned; box: Rect } | undefined {
  const page = element.closest<HTMLElement>('[data-back]');
  return page ? { turned: Number(page.dataset.back) as Turned, box: page.getBoundingClientRect() } : undefined;
}

/** Where a tap is on the page that `element` belongs to, from its top left corner as the upright phone sees it. */
export function placeOn(element: Element, { clientX, clientY }: { clientX: number; clientY: number }): { x: number; y: number } {
  const page = pageOf(element);
  return page ? turnedPlace(clientX, clientY, page.box, page.turned) : { x: clientX, y: clientY };
}

/** Where `element` is on its page, in the same way. `partOf` says which page when it is not in one itself. */
export function boxOn(element: Element, partOf: Element = element): Rect {
  const box = element.getBoundingClientRect();
  const page = pageOf(partOf);
  return page ? turnedRect(box, page.box, page.turned) : box;
}

export function turnedPlace(x: number, y: number, page: Rect, turned: Turned): { x: number; y: number } {
  const at = turnPoint({ x: (x - page.left) / page.width, y: (y - page.top) / page.height }, turned);
  const [width, height] = turned % 180 ? [page.height, page.width] : [page.width, page.height];
  return { x: at.x * width, y: at.y * height };
}

export function turnedRect(box: Rect, page: Rect, turned: Turned): Rect {
  const [left, top] = [(box.left - page.left) / page.width, (box.top - page.top) / page.height];
  const at = turnBox({ left, top, right: left + box.width / page.width, bottom: top + box.height / page.height }, turned);
  const [width, height] = turned % 180 ? [page.height, page.width] : [page.width, page.height];
  return { left: at.left * width, top: at.top * height, width: (at.right - at.left) * width, height: (at.bottom - at.top) * height };
}
