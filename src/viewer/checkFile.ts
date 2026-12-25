// Looks at a file from someone else before the 3D library opens it. A few
// kilobytes can unpack to gigabytes, which would end the page.

/** Several times what a scan made here can have, and about what a phone can still draw. */
export const MOST_SPLATS = 2_000_000;
const LARGEST_FILE = 150_000_000;
/** What a splat takes at most in an .spz, with all its colours for other angles. */
const BYTES_PER_SPLAT = 80;

const TOO_LARGE = 'That object is too large to show here.';
const UNKNOWN = 'This page cannot open that kind of file. It opens .spz (up to version 3), .ply and .splat files.';

/** The file's bytes, or what to tell the person when it cannot be opened. */
export async function openFile(file: File): Promise<{ bytes: ArrayBuffer } | { problem: string }> {
  // Before reading it: a video picked by mistake may be larger than the phone's memory.
  if (file.size > LARGEST_FILE) return { problem: TOO_LARGE };
  const bytes = await file.arrayBuffer();
  const start = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
  if (start[0] === 0x1f && start[1] === 0x8b) {
    const problem = await checkPacked(bytes);
    return problem ? { problem } : { bytes };
  }
  // These are not packed, so they are no larger than they look.
  const isPly = String.fromCharCode(...start.subarray(0, 3)) === 'ply';
  const isSplat = /\.splat$/i.test(file.name) && bytes.byteLength % 32 === 0;
  return isPly || isSplat ? { bytes } : { problem: UNKNOWN };
}

/** An .spz starts with "NGSP", its version, and its number of splats, four bytes each. */
async function checkPacked(bytes: ArrayBuffer): Promise<string | null> {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const head = new Uint8Array(12);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return size < head.length ? UNKNOWN : null;
      if (size < head.length) {
        head.set(value.subarray(0, head.length - size), size);
        if (size + value.length >= head.length) {
          const numbers = new DataView(head.buffer);
          if (numbers.getUint32(0, true) !== 0x5053474e) return UNKNOWN;
          if (numbers.getUint32(8, true) > MOST_SPLATS) return TOO_LARGE;
        }
      }
      size += value.length;
      if (size > MOST_SPLATS * BYTES_PER_SPLAT) return TOO_LARGE;
    }
  } catch {
    return 'That file is damaged.';
  } finally {
    void reader.cancel().catch(() => {});
  }
}
