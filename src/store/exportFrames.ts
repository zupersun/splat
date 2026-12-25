import { zipSync } from 'fflate';
import type { CapturedFrame } from './scanStore';

/**
 * One file holding every frame, to move a test scan to a computer, with
 * what the build found out about it, if anything. A development aid, not for launch.
 */
export async function framesToZip(frames: CapturedFrame[], found?: unknown): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  for (const [i, frame] of frames.entries()) {
    files[`frame_${String(i).padStart(4, '0')}.jpg`] = new Uint8Array(await frame.image.arrayBuffer());
  }
  files['frames.json'] = new TextEncoder().encode(JSON.stringify(frames.map(({ image: _, ...rest }) => rest)));
  if (found) files['found.json'] = new TextEncoder().encode(JSON.stringify(found));
  // JPEGs are already compressed, so level 0 saves time and loses nothing.
  return new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}
