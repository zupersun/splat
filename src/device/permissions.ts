// What a phone asks the person before a scan. An iPhone forgets that the camera
// was allowed one minute after it was last on, or after ten minutes when it is
// asked for straight from a tap (WebKit, UserMediaPermissionRequestManagerProxy
// and WebPreferencesDefaultValues). A scan has other things to do between the tap
// and the camera. So a tap that leads to another scan asks for it right away.

import { askForMotion } from '../capture/motion';

let wasAllowed = false;

/** Call when the camera has started. */
export const noteCamera = (): void => void (wasAllowed = true);

/**
 * Call straight from a tap that leads to a scan. The first time only the motion sensor is asked
 * for, because the camera's question would come before there is anything to film with. `isRetry`
 * after a refusal: Safari then only asks again straight from a tap.
 */
export async function askForScan({ isRetry = false } = {}): Promise<void> {
  // Both are asked before anything is waited for, or the second would not come from the tap.
  await Promise.all([askForMotion(), wasAllowed || isRetry ? renewCamera() : undefined]);
}

/** It says nothing when it is refused. Whoever opens the camera next finds out. */
async function renewCamera(): Promise<void> {
  const stream = await navigator.mediaDevices?.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } }).catch(() => undefined);
  stream?.getTracks().forEach((track) => track.stop());
}
