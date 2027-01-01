// Which finished object was last opened from the menu. Until then the menu shows a dot.

const KEY = 'splat-opened-object';

export function noteOpened(id: number): void {
  try {
    localStorage.setItem(KEY, String(id));
  } catch {
    // Then the dot is there again next time.
  }
}

export function wasOpened(id: number): boolean {
  try {
    return localStorage.getItem(KEY) === String(id);
  } catch {
    return false;
  }
}
