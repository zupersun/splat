/**
 * Where the object goes on a black page: between the logo and the words, whatever the screen.
 * `.room` in style.css covers that place. Both numbers are shares of the page's height,
 * `middle` counted from the top. The dots of the build and the finished object both ask here,
 * so that one takes the place of the other.
 */
export function roomOf(room: HTMLElement, pageHeight: number): { middle: number; height: number } {
  const { offsetTop, offsetHeight } = room;
  if (!offsetHeight || !pageHeight) return { middle: 0.5, height: 1 };
  return { middle: (offsetTop + offsetHeight / 2) / pageHeight, height: offsetHeight / pageHeight };
}
