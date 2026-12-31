import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const stop = vi.fn();
const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }));
const requestPermission = vi.fn(async () => 'granted');

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal('DeviceOrientationEvent', { requestPermission });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('leaves the camera alone before the first scan', async () => {
  const { askForScan } = await import('./permissions');
  await askForScan();
  expect(requestPermission).toHaveBeenCalledOnce();
  expect(getUserMedia).not.toHaveBeenCalled();
});

it('asks for both within the tap once there was a camera, and turns it off again', async () => {
  const { askForScan, noteCamera } = await import('./permissions');
  noteCamera();
  const asked = askForScan();
  // Nothing was waited for yet, so this is still the tap.
  expect(requestPermission).toHaveBeenCalledOnce();
  expect(getUserMedia).toHaveBeenCalledOnce();
  await asked;
  expect(stop).toHaveBeenCalledOnce();
});

it('asks for the camera again after a refusal, and survives another one', async () => {
  const { askForScan } = await import('./permissions');
  getUserMedia.mockRejectedValueOnce(new Error('refused'));
  await expect(askForScan({ isRetry: true })).resolves.toBeUndefined();
  expect(getUserMedia).toHaveBeenCalledOnce();
});
