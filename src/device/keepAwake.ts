/** Stops the screen from dimming until the returned function is called. */
export function keepAwake(): () => void {
  let released = false;
  let lock: WakeLockSentinel | null = null;
  const request = () => {
    if (released || document.hidden) return;
    navigator.wakeLock?.request('screen').then(
      (granted) => {
        if (released) void granted.release();
        else lock = granted;
      },
      () => {}, // Everything still works if the screen is allowed to dim.
    );
  };
  // The browser drops the lock whenever the page is hidden.
  document.addEventListener('visibilitychange', request);
  request();
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', request);
    void lock?.release();
  };
}
