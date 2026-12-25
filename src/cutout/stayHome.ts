// Google's MediaPipe reports usage statistics to its maker, once a minute and
// when it closes, and has no switch for that. Nothing about a visitor may leave
// their device, so the worker loses the ability to reach other sites before the
// library is loaded. The library takes a failed report as final and stops trying.

type Scope = Pick<typeof globalThis, 'location' | 'fetch' | 'navigator'> & Record<string, unknown>;

/** Limits a worker to its own site. Returns the addresses it tried to reach, for tests. */
export function stayHome(scope: Scope): string[] {
  const blocked: string[] = [];
  const allowed = (target: unknown): boolean => {
    const address = String((target as { url?: string })?.url ?? target);
    // Pages may not read or write through these. They hold data the page made itself.
    if (/^(blob|data):/.test(address)) return true;
    if (new URL(address, scope.location.href).origin === scope.location.origin) return true;
    blocked.push(address);
    return false;
  };
  const refuse = () => new TypeError('Request to another site blocked');

  const realFetch = scope.fetch.bind(scope);
  scope.fetch = (target, options) => (allowed(target) ? realFetch(target, options) : Promise.reject(refuse()));

  const requests = (scope.XMLHttpRequest as typeof XMLHttpRequest | undefined)?.prototype;
  if (requests) {
    const realOpen = requests.open as (...args: unknown[]) => void;
    requests.open = function open(this: XMLHttpRequest, ...args: unknown[]) {
      if (!allowed(args[1])) throw refuse();
      realOpen.apply(this, args);
    };
  }
  // Nothing here needs these at all.
  for (const name of ['WebSocket', 'WebSocketStream', 'EventSource', 'WebTransport', 'RTCPeerConnection']) {
    if (!(name in scope)) continue;
    Object.defineProperty(scope, name, { configurable: true, writable: true, value: class {
      constructor(address: unknown) {
        blocked.push(String(address));
        throw refuse();
      }
    } });
  }
  // Only pages have this today.
  const { navigator } = scope;
  if (navigator && 'sendBeacon' in navigator) {
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: (address: unknown) => {
      blocked.push(String(address));
      return false;
    } });
  }
  return blocked;
}
