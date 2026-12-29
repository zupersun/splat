/** Null when this device can turn a scan into a splat, otherwise what to tell the person. */
export async function checkSupport(): Promise<string | null> {
  // Without https a browser hides both the camera and the graphics chip, and a new iPhone looks like an old one.
  if (!isSecureContext) return 'This address is not secure, so the camera cannot be used. Open the page with https.';
  try {
    if (await navigator.gpu?.requestAdapter()) return null;
  } catch {
    // Treated the same as having no adapter.
  }
  // Safari has graphics but hands out none after the graphics chip crashed.
  if (navigator.gpu && /iPhone|iPad|iPod/.test(navigator.userAgent)) return 'The graphics chip of this phone is not answering. Reload this page. If that does not help, restart the phone.';
  return unsupportedMessage(navigator.userAgent);
}

export function unsupportedMessage(userAgent: string): string {
  // Every iPhone browser runs on Safari's engine, so switching browser does not help.
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'Scanning needs iOS 26 or later. Update your iPhone, then come back.';
  if (/Android/.test(userAgent)) {
    return /Firefox/.test(userAgent)
      ? 'Firefox on Android cannot build 3D objects yet. Open this page in Chrome.'
      : 'This phone or browser cannot build 3D objects. Update your browser, or try Chrome.';
  }
  return 'Open this page on a phone to scan.';
}
