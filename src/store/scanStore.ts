// Keeps scans in the browser's own database, so a tab that iOS kills mid-way
// does not lose the pictures. Which scans stay is decided in lastScans.ts.

import type { GuideSoFar } from '../capture/lookAhead';
import type { Quaternion } from '../capture/motion';
import type { Outline, Tap } from '../cutout/cutOutObject';
import type { Turned } from '../device/quarters';
import type { Sightings } from '../shape/cameras/features';
import type { KeptPicture, KeptPairs } from '../shape/work/kept';

export interface CameraInfo {
  width: number;
  height: number;
  label: string;
}

export interface Scan {
  id: number;
  createdAt: number;
  camera: CameraInfo;
}

export interface CapturedFrame {
  image: Blob;
  /** Milliseconds of filming before it, without pauses. */
  time: number;
  focus: number;
  /** How the phone was turned, if it could say. */
  turn?: Quaternion;
  /** The first one after a pause. The phone or the object may have moved meanwhile. */
  afterPause?: boolean;
  /** How far anticlockwise the picture was turned on the screen, when the page had turned with the phone. */
  turned?: Turned;
}

/** Numbers of the pictures that came first after a pause. */
export const pausesIn = (frames: Pick<CapturedFrame, 'afterPause'>[]): number[] => frames.flatMap(({ afterPause }, i) => (afterPause ? [i] : []));

/** Bytes rather than a Blob: Safari has a history of failing to store Blobs. */
interface StoredFrame {
  bytes: ArrayBuffer;
  type: string;
  time: number;
  focus: number;
  turn?: Quaternion;
  afterPause?: boolean;
  turned?: Turned;
}

interface StoredGuide {
  of: string;
  soFar: GuideSoFar;
}

interface StoredOutline {
  of: string;
  outline: Outline;
}

const BY_PICTURE = ['frames', 'sightings', 'outlines', 'readings'];
/** What builds leave to save time later. It is much, and can be found again. */
const LEFT = ['readings', 'pairs'];
const BY_SCAN = ['scans', 'progress', 'pairs', 'guides'];
const EVERYTHING = [...BY_SCAN, ...BY_PICTURE];

/** The scan was deleted meanwhile, by another tab most likely. */
export class ScanGone extends Error {
  constructor() {
    super('This scan is gone');
  }
}

/** How far turning a scan into an object has got. The build step decides what goes in it. */
export interface BuildProgress {
  /** Builds started but never finished. More than zero means the page died part-way. */
  attempts: number;
  /** Which version of the build steps the rest came from. */
  version?: number;
  /** From the first picture until the build begins. Still there when the page opens: the phone threw it away while filming. */
  isFilming?: boolean;
  /** Where the person tapped the object, and what that picked. */
  tap?: Tap;
  /** How long earlier pages worked on it, in seconds. */
  seconds?: number;
  solved?: unknown;
  result?: unknown;
  /** The last finished object and what it was made from, until a new one takes its place. */
  before?: Pick<BuildProgress, 'tap' | 'version' | 'solved' | 'result'>;
  /** The person went back to this result when there were so many pictures. Until there are more, it is shown even if an older version made it, or fewer pictures. */
  asIs?: number;
}

export class ScanStore {
  /** Pictures without room in storage, by scan and number. */
  private readonly held = new Map<number, Map<number, CapturedFrame>>();

  private constructor(private db: IDBDatabase) {}

  static async open(): Promise<ScanStore> {
    return new ScanStore(await ScanStore.connect());
  }

  /** Safari may close the connection behind the page's back, for example while the page is hidden. */
  private async transaction(stores: string[], mode: IDBTransactionMode = 'readonly'): Promise<IDBTransaction> {
    try {
      return this.db.transaction(stores, mode);
    } catch {
      this.db = await ScanStore.connect();
      return this.db.transaction(stores, mode);
    }
  }

  private static async connect(): Promise<IDBDatabase> {
    const request = indexedDB.open('splat-scanner', 7);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion < 1) {
        request.result.createObjectStore('scans', { keyPath: 'id', autoIncrement: true });
        request.result.createObjectStore('frames');
      }
      if (event.oldVersion < 2) request.result.createObjectStore('progress');
      if (event.oldVersion < 3) request.result.createObjectStore('sightings');
      if (event.oldVersion < 4) request.result.createObjectStore('outlines');
      if (event.oldVersion < 5) for (const name of ['readings', 'pairs', 'guides']) request.result.createObjectStore(name);
      if (request.result.objectStoreNames.contains('marks')) request.result.deleteObjectStore('marks'); // Only a trial of 2026-12-28 had them.
    };
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      // Another tab holds an older version open. Waiting for it could take forever.
      request.onblocked = () => reject(new Error('Storage is in use by another tab'));
    });
    db.onversionchange = () => db.close(); // Lets a newer version of the page in another tab upgrade.
    return db;
  }

  /** Starts a new scan. Earlier ones stay. */
  async createScan(camera: CameraInfo, createdAt = Date.now()): Promise<number> {
    const tx = await this.transaction(['scans'], 'readwrite');
    const id = result(tx.objectStore('scans').add({ createdAt, camera }));
    await finished(tx);
    return (await id) as number;
  }

  /** Removes these scans and what was built from them. */
  async remove(scanIds: number[]): Promise<void> {
    if (!scanIds.length) return;
    const tx = await this.transaction(EVERYTHING, 'readwrite');
    for (const id of scanIds) {
      for (const name of BY_SCAN) tx.objectStore(name).delete(id);
      for (const name of BY_PICTURE) tx.objectStore(name).delete(framesOf(id));
    }
    await finished(tx);
    for (const id of scanIds) this.held.delete(id);
  }

  /** Every scan but this one. */
  async others(scanId: number): Promise<number[]> {
    return (await this.scans()).map(({ id }) => id).filter((id) => id !== scanId);
  }

  /** Makes room for this one. False when there was nothing to remove. */
  async removeOthers(scanId: number): Promise<boolean> {
    const others = await this.others(scanId);
    await this.remove(others);
    return others.length > 0;
  }

  /**
   * What there is of a scan, to go on filming it. Whatever comes after a picture
   * that could not be saved is removed, because new pictures get those numbers.
   */
  async reopen(scanId: number): Promise<{ frames: CapturedFrame[]; tap?: Tap }> {
    const frames = await this.frames(scanId);
    const tx = await this.transaction([...BY_PICTURE, 'guides'], 'readwrite');
    const beyond = tx.objectStore('frames').count(framesOf(scanId, frames.length));
    beyond.onsuccess = () => { if (beyond.result) tx.objectStore('guides').delete(scanId); };
    for (const name of BY_PICTURE) tx.objectStore(name).delete(framesOf(scanId, frames.length));
    await finished(tx);
    // What was worked out from fewer pictures no longer counts.
    await this.saveProgress(scanId, { solved: undefined });
    return { frames, tap: (await this.progress(scanId)).tap };
  }

  async addFrame(scanId: number, index: number, frame: CapturedFrame): Promise<void> {
    const { image, ...rest } = frame;
    const stored: StoredFrame = { bytes: await image.arrayBuffer(), type: image.type, ...rest };
    await this.put('frames', scanId, index, stored);
  }

  /** Keeps a picture that found no room in storage for as long as this page is open. */
  holdFrame(scanId: number, index: number, frame: CapturedFrame): void {
    const held = this.held.get(scanId) ?? new Map<number, CapturedFrame>();
    this.held.set(scanId, held.set(index, frame));
  }

  /** Whether pictures would be lost if the page loaded again. */
  isHolding(scanId: number): boolean {
    return !!this.held.get(scanId)?.size;
  }

  /** What stands out in a picture. Found while filming, to save time later. */
  async saveSightings(scanId: number, index: number, sightings: Sightings): Promise<void> {
    await this.put('sightings', scanId, index, sightings);
  }

  /** By number of the picture. Those not found in time are missing. */
  sightings(scanId: number): Promise<(Sightings | undefined)[]> {
    return this.byPicture<Sightings>('sightings', scanId);
  }

  /** The object in one picture. `of` says which tap and which version of the page it came from. */
  async saveOutline(scanId: number, index: number, of: string, outline: Outline): Promise<void> {
    await this.put('outlines', scanId, index, { of, outline } satisfies StoredOutline);
  }

  /** By number of the picture. Those of another tap or version are missing. */
  async outlines(scanId: number, of: string): Promise<(Outline | undefined)[]> {
    return (await this.byPicture<StoredOutline>('outlines', scanId)).map((stored) => (stored?.of === of ? stored.outline : undefined));
  }

  /** All that a build found out about one picture, see kept.ts. */
  async saveReading(scanId: number, index: number, reading: KeptPicture): Promise<void> {
    await this.put('readings', scanId, index, reading);
  }

  /** One at a time, because each takes about 1 MB. */
  async reading(scanId: number, index: number): Promise<KeptPicture | undefined> {
    return result<KeptPicture | undefined>((await this.transaction(['readings'])).objectStore('readings').get([scanId, index]));
  }

  /** What a build found out about any two pictures, and the cameras. */
  async savePairs(scanId: number, pairs: KeptPairs): Promise<void> {
    await this.put('pairs', scanId, undefined, pairs);
  }

  async pairs(scanId: number): Promise<KeptPairs | undefined> {
    return result<KeptPairs | undefined>((await this.transaction(['pairs'])).objectStore('pairs').get(scanId));
  }

  /** What the guide worked out while filming. `of` as for outlines. */
  async saveGuide(scanId: number, of: string, soFar: GuideSoFar): Promise<void> {
    await this.put('guides', scanId, undefined, { of, soFar } satisfies StoredGuide);
  }

  async guide(scanId: number, of: string): Promise<GuideSoFar | undefined> {
    const stored = await result<StoredGuide | undefined>((await this.transaction(['guides'])).objectStore('guides').get(scanId));
    return stored?.of === of ? stored.soFar : undefined;
  }

  /** Only for a scan that is still there. Otherwise its pictures would stay behind without anything that leads to them. */
  private put(name: string, scanId: number, index: number | undefined, value: unknown): Promise<void> {
    return this.write(name, scanId, (store) => store.put(value, index === undefined ? scanId : [scanId, index]));
  }

  private async write(name: string, scanId: number, change: (store: IDBObjectStore) => void): Promise<void> {
    const attempt = async () => {
      const tx = await this.transaction(['scans', name], 'readwrite');
      const store = tx.objectStore(name);
      ifThere(tx, scanId, () => change(store));
      await finished(tx);
    };
    await attempt().catch(async (error) => {
      if (!isFull(error) || LEFT.includes(name)) throw error;
      const tx = await this.transaction(LEFT, 'readwrite');
      for (const left of LEFT) tx.objectStore(left).clear();
      await finished(tx);
      await attempt();
    });
  }

  private async byPicture<T>(name: string, scanId: number): Promise<(T | undefined)[]> {
    const store = (await this.transaction([name])).objectStore(name);
    const [keys, values] = await Promise.all([result(store.getAllKeys(framesOf(scanId))), result<T[]>(store.getAll(framesOf(scanId)))]);
    const found: (T | undefined)[] = [];
    keys.forEach((key, i) => { found[(key as number[])[1]] = values[i]; });
    return found;
  }

  /** The oldest first. */
  async scans(): Promise<Scan[]> {
    return result<Scan[]>((await this.transaction(['scans'])).objectStore('scans').getAll());
  }

  async has(scanId: number): Promise<boolean> {
    return (await this.scans()).some(({ id }) => id === scanId);
  }

  /** In filming order, up to the first that could not be saved: everything else goes by their numbers. */
  async frames(scanId: number): Promise<CapturedFrame[]> {
    const all = (await this.byPicture<StoredFrame>('frames', scanId)).map((stored): CapturedFrame | undefined => {
      if (!stored) return undefined;
      const { bytes, type, ...rest } = stored;
      return { image: new Blob([bytes], { type }), ...rest };
    });
    this.held.get(scanId)?.forEach((frame, index) => (all[index] ??= frame));
    return all.slice(0, untilGap((index) => !!all[index])) as CapturedFrame[];
  }

  async progress(scanId: number): Promise<BuildProgress> {
    const store = (await this.transaction(['progress'])).objectStore('progress');
    return (await result<BuildProgress | undefined>(store.get(scanId))) ?? { attempts: 0 };
  }

  /** Changes only the given parts. */
  async saveProgress(scanId: number, change: Partial<BuildProgress>): Promise<void> {
    await this.write('progress', scanId, (store) => {
      // Both must stay in this one transaction, or two changes at once could undo each other.
      const earlier = store.get(scanId);
      earlier.onsuccess = () => store.put({ ...(earlier.result ?? { attempts: 0 }), ...change }, scanId);
    });
  }

  /** As many as `frames` gives. */
  async countFrames(scanId: number): Promise<number> {
    const keys = await result((await this.transaction(['frames'])).objectStore('frames').getAllKeys(framesOf(scanId)));
    const stored = new Set(keys.map((key) => (key as number[])[1]));
    return untilGap((index) => stored.has(index) || !!this.held.get(scanId)?.has(index));
  }
}

export const isFull = (error: unknown): boolean => (error as Error | null)?.name === 'QuotaExceededError';

/** How many there are from the first one on, without any missing. */
function untilGap(isThere: (index: number) => boolean): number {
  let index = 0;
  while (isThere(index)) index++;
  return index;
}

const framesOf = (scanId: number, from = 0) => IDBKeyRange.bound([scanId, from], [scanId, Infinity]);

/** The transaction fails when the scan is gone. */
function ifThere(tx: IDBTransaction, scanId: number, write: () => void): void {
  const scan = tx.objectStore('scans').getKey(scanId);
  scan.onsuccess = () => (scan.result === undefined ? tx.abort() : write());
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new ScanGone());
    tx.onerror = () => reject(tx.error);
  });
}
