// The rules in public/_headers let pages load things from their own address only. Links
// are uploaded to another one, which is not known before the page is built.

const TURNSTILE = 'https://challenges.cloudflare.com';

/** The headers with whatever sharing needs added, which is nothing when it is not set up. */
export function headersFor(headers: string, shareUrl?: string, turnstileKey?: string): string {
  const allow = (text: string, rule: string, address: string) => {
    if (text.includes(`${rule} `)) return text.replace(`${rule} `, `${rule} ${address} `);
    return text.replace("default-src 'none';", `default-src 'none'; ${rule} ${address};`);
  };
  if (!shareUrl) return headers;
  const text = allow(headers, 'connect-src', new URL(shareUrl).origin);
  return turnstileKey ? allow(allow(text, 'script-src', TURNSTILE), 'frame-src', TURNSTILE) : text;
}
