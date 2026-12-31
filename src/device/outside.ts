// Apps such as Instagram show links in a browser of their own, and some of those keep the
// camera to themselves. This leads out of them on an iPhone, to a real browser.
//
// Apple documents none of these addresses. They come from reports of 2026 by people who tried
// them on iPhones, and an app may stop them with any update. Then simply nothing happens, so
// whoever uses this also needs another way, such as copying the link.

const APPS = /Instagram|Barcelona|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview|Snapchat|Pinterest|LinkedInApp|Twitter|WhatsApp|Line\/|MicroMessenger/;
const IPHONE = /iPhone|iPad|iPod/;

/** Every real browser on an iPhone names Safari as well, and a page inside another app does not. */
export const isInApp = (userAgent = navigator.userAgent): boolean => APPS.test(userAgent) || (IPHONE.test(userAgent) && !/Safari\//.test(userAgent));

/** The address that opens `page` in a real browser. Go there straight from a tap, or the app ignores it. Undefined where none is known, Android for now. */
export function wayOut(page: string, userAgent = navigator.userAgent): string | undefined {
  if (!IPHONE.test(userAgent) || !page.startsWith('https://')) return undefined;
  // Meta's apps block the way to Safari, and have one of their own. It asks first, and opens the default browser.
  const own = /Barcelona/.test(userAgent) ? 'barcelona' : /Instagram/.test(userAgent) ? 'instagram' : undefined;
  return own ? `${own}://extbrowser/?url=${encodeURIComponent(page)}` : `x-safari-${page}`;
}
