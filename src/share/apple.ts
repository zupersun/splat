/** Only Apple devices open the file that a finished object is saved as, so only they get it (Jasper, 2026-12-26). */
export const isApple = (agent = navigator.userAgent): boolean => /iPhone|iPad|iPod|Macintosh/.test(agent);
