import { useEffect, useState } from 'react';

/** Why nobody can scan on this device. An iPhone or iPad is too old for the page, not its browser: they all share Safari's engine. */
export type Obstacle = 'iphone' | 'ipad' | 'browser' | 'phone' | 'computer';

interface Device {
  userAgent: string;
  /** Whether the page gets to the graphics chip, which a scan cannot be built without. */
  hasGraphics: boolean;
  /** A finger is the usual way to point at things. */
  isTouched: boolean;
}

/** Browsers made from Chrome that say so. They may leave out what a scan needs. */
const LIKE_CHROME = /; wv\)|SamsungBrowser|OPR\/|EdgA\/|YaBrowser|DuckDuckGo|UCBrowser|Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|Snapchat|Pinterest|LinkedInApp|Line\/|MicroMessenger/;

export function obstacleOf({ userAgent, hasGraphics, isTouched }: Device): Obstacle | undefined {
  if (/iPhone|iPod/.test(userAgent)) return hasGraphics ? undefined : 'iphone';
  // An iPad says that it is a Mac.
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && isTouched)) return hasGraphics ? undefined : 'ipad';
  if (!/Android|Mobi/.test(userAgent) && !isTouched) return 'computer';
  if (hasGraphics) return undefined;
  // In Chrome itself another browser does not help.
  const chrome = LIKE_CHROME.test(userAgent) ? undefined : /Chrome\/(\d+)/.exec(userAgent)?.[1];
  return chrome ? 'phone' : 'browser';
}

const thisDevice = (hasGraphics: boolean): Device => ({ userAgent: navigator.userAgent, hasGraphics, isTouched: matchMedia('(pointer: coarse)').matches });

/**
 * Known at once, except on Android, where some phones have the way to the graphics chip and then
 * no chip for it. On an iPhone that means that the chip crashed, see `checkSupport`.
 */
export function useObstacle(): Obstacle | undefined {
  // Without https every browser hides the graphics chip, and a new phone looks like an old one.
  const [obstacle, setObstacle] = useState(() => obstacleOf(thisDevice(!isSecureContext || 'gpu' in navigator)));
  useEffect(() => {
    if (obstacle || !navigator.gpu || /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)) return;
    void navigator.gpu.requestAdapter().catch(() => null).then((chip) => setObstacle(obstacleOf(thisDevice(!!chip))));
  }, []);
  return obstacle;
}

/** The address that opens `page` in Chrome on Android, from any other browser there. */
export const inChrome = (page: string): string | undefined => (page.startsWith('https://') ? `intent://${page.slice('https://'.length)}#Intent;scheme=https;package=com.android.chrome;end` : undefined);
