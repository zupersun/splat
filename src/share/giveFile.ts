// Hands a finished file to the person: with the share sheet on a phone, and as a download elsewhere.

export type Given = 'shared' | 'downloaded' | 'cancelled';

/** Has to be called straight from a tap, with the file ready. Browsers refuse the share sheet otherwise. */
export async function giveFile(file: File): Promise<Given> {
  if (hasShareSheet() && navigator.canShare?.({ files: [file] })) {
    const outcome = await share({ files: [file] });
    if (outcome) return outcome;
  }
  const address = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = address;
  link.download = file.name;
  link.click();
  // Safari still reads it for a while after the click.
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
  return 'downloaded';
}

/** Null when the sheet did not open. */
export async function share(what: ShareData): Promise<'shared' | 'cancelled' | null> {
  try {
    await navigator.share(what);
    return 'shared';
  } catch (error) {
    // The person closed the sheet, which is an answer and not a failure.
    return error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : null;
  }
}

/** Computers have a share sheet too, but there people expect a download. */
export const hasShareSheet = () => 'share' in navigator && matchMedia('(pointer: coarse)').matches;
