// Failures that say something the person can act on. Anything else is a fault
// of ours or of the phone, and is worth another try with less memory.

/** Something about the scan. The message is shown to the person. */
export class ScanProblem extends Error {
  /** `retap` when pointing at the object again may be enough. */
  constructor(message: string, readonly retap = false) {
    super(message);
  }
}

/** A file of ours did not arrive. */
export class DownloadProblem extends Error {
  /** `lasting` when another try cannot help, because the file is not there. */
  constructor(message: string, readonly lasting = false) {
    super(message);
  }
}
