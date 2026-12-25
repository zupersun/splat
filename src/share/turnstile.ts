// Cloudflare's check that a person is sharing and not a program. Off unless the site
// key is set, and then nothing is loaded from Cloudflare.

const KEY = import.meta.env.VITE_TURNSTILE_KEY as string | undefined;
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface Turnstile {
  render(container: HTMLElement, options: { sitekey: string; callback(token: string): void; 'error-callback'(): void }): string;
  remove(widget: string): void;
}

/** A token for one upload, or undefined when the check is off. `container` is where it may ask the person something. */
export async function personToken(container: HTMLElement, signal: AbortSignal): Promise<string | undefined> {
  if (!KEY) return undefined;
  const turnstile = await load();
  let widget: string | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      widget = turnstile.render(container, { sitekey: KEY, callback: resolve, 'error-callback': () => reject(new Error('Turnstile failed')) });
    });
  } finally {
    if (widget) turnstile.remove(widget);
  }
}

async function load(): Promise<Turnstile> {
  const page = window as { turnstile?: Turnstile };
  if (!page.turnstile) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Turnstile did not load'));
      document.head.append(script);
    });
  }
  if (!page.turnstile) throw new Error('Turnstile did not start');
  return page.turnstile;
}
