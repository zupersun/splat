// The page may be one of several under the same domain. Vite's `base` says where it begins, with a slash at both ends.

const BASE = import.meta.env.BASE_URL;

/** The whole address of one of our pages or files, which are named from where the site begins: /scan. */
export const address = (place: string, base = BASE): string => base + place.slice(1);

/** Which of our pages an address stands for, without a slash at the end: /scan, and nothing for the first page. */
export function placeIn(base: string, path: string): string {
  const place = `${path.replace(/\/+$/, '')}/`;
  return (place.startsWith(base) ? place.slice(base.length - 1) : place).replace(/\/+$/, '');
}

export const placeNow = (): string => placeIn(BASE, window.location.pathname);
