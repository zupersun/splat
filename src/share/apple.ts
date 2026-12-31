/** Only Apple devices open the file that a finished object is saved as, so only they get it. */
export const isApple = (agent = navigator.userAgent): boolean => /iPhone|iPad|iPod|Macintosh/.test(agent);
