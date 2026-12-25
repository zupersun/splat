// While testing on a phone with `npm run dev:phone`, sends a text log of the
// build to the Mac that serves the page, which writes it to phone.log. It holds
// steps, timings and errors. Pictures go only when the person taps the button
// that says so. Any other build sends nothing.

export const testingOnPhone = import.meta.env.MODE === 'phone';
const started = performance.now();
let lines: string[] = [];

export function phoneLog(...parts: unknown[]): void {
  if (!testingOnPhone) return;
  if (lines.length === 0) setTimeout(send, 300);
  const text = parts.map((part) => (typeof part === 'string' ? part : JSON.stringify(part))).join(' ');
  lines.push(`${((performance.now() - started) / 1000).toFixed(1)}s ${text}`.slice(0, 1500));
}

function send(): void {
  const body = lines.join('\n');
  lines = [];
  void fetch('/__log', { method: 'POST', body, keepalive: body.length < 50_000 }).catch(() => {});
}

/** Logs what happens to the page, and errors that nothing else reports. */
export function watchPhone(): void {
  if (!testingOnPhone) return;
  phoneLog('--- page opened', navigator.userAgent, `${screen.width}x${screen.height}`);
  addEventListener('error', (event) => phoneLog('page error:', event.message));
  addEventListener('unhandledrejection', (event) => phoneLog('unhandled:', String(event.reason)));
  addEventListener('pagehide', () => {
    phoneLog('page closing');
    send(); // There is no later.
  });
  document.addEventListener('visibilitychange', () => phoneLog('page is', document.visibilityState));
  setInterval(() => phoneLog('still running,', document.visibilityState), 10_000);
}

/** Copies a test scan to the Mac that serves the page, into test-scans/. */
export async function sendPictures(zip: Blob): Promise<void> {
  const response = await fetch('/__scan', { method: 'POST', body: zip });
  if (!response.ok) throw new Error(`The Mac answered ${response.status}`);
}
