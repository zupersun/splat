// While testing on a phone with `npm run dev:phone`, sends a text log of the
// build to the Mac that serves the page, which writes it to phone.log. It holds
// steps, timings and errors. Pictures go only when the person taps the button
// that says so. Any other build sends nothing.

export const testingOnPhone = import.meta.env.MODE === 'phone';
const started = performance.now();

/** Lines on their way to the Mac. Those that do not arrive are kept and sent with the next, because a lost connection is just when they matter. */
export class Mailbox {
  private lines: string[] = [];
  private sending: Promise<void> = Promise.resolve();

  constructor(private readonly deliver: (body: string) => Promise<unknown>, private readonly most = 2000) {}

  /** True for the first line since the last delivery. */
  add(line: string): boolean {
    this.lines.push(line);
    if (this.lines.length > this.most) this.lines.shift();
    return this.lines.length === 1;
  }

  send(): Promise<void> {
    return (this.sending = this.sending.then(() => this.sendNow()));
  }

  /** Does not wait for lines that are on their way, for when the page closes. */
  async sendNow(): Promise<void> {
    const taken = this.lines;
    if (!taken.length) return;
    this.lines = [];
    await this.deliver(taken.join('\n')).catch(() => { this.lines = [...taken, ...this.lines].slice(-this.most); });
  }
}

/** Only while testing, so that the published page holds nothing of it. */
const mailbox = testingOnPhone ? new Mailbox(async (body) => {
  const { ok } = await fetch('/__log', { method: 'POST', body, keepalive: body.length < 50_000 });
  if (!ok) throw new Error('The Mac did not take it');
}) : null;

export function phoneLog(...parts: unknown[]): void {
  if (!mailbox) return;
  const text = parts.map((part) => (typeof part === 'string' ? part : JSON.stringify(part))).join(' ');
  if (mailbox.add(`${((performance.now() - started) / 1000).toFixed(1)}s ${text}`.slice(0, 1500))) setTimeout(() => void mailbox.send(), 300);
}

/** Logs what happens to the page, and errors that nothing else reports. */
export function watchPhone(): void {
  if (!mailbox) return;
  phoneLog('--- page opened', navigator.userAgent, `${screen.width}x${screen.height}`);
  addEventListener('error', (event) => phoneLog('page error:', event.message));
  addEventListener('unhandledrejection', (event) => phoneLog('unhandled:', String(event.reason)));
  addEventListener('pagehide', () => {
    phoneLog('page closing');
    void mailbox.sendNow(); // There is no later.
  });
  document.addEventListener('visibilitychange', () => phoneLog('page is', document.visibilityState));
  setInterval(() => {
    phoneLog('still running,', document.visibilityState);
    void mailbox.send();
  }, 10_000);
}

/** Copies a test scan to the Mac that serves the page, into test-scans/. */
export async function sendPictures(zip: Blob): Promise<void> {
  const response = await fetch('/__scan', { method: 'POST', body: zip });
  if (!response.ok) throw new Error(`The Mac answered ${response.status}`);
}
