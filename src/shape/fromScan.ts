// From the pictures of a scan and the object's outline in each to the finished
// object. Split in two, so that what took longest can be saved in between.

import { PHONE_LENS, solveCameras, type SolvedPicture, type SolvedScan } from './cameras';
import type { Quaternion } from '../capture/motion';
import { prepareDepths } from './depth';
import { ScanStore } from '../store/scanStore';
import type { ObjectFeatures, Sightings } from './features';
import { findFlat, type Flat } from './flat';
import { Helpers } from './helpers';
import { makeObject, type Made, type MakeStep } from './makeObject';
import { mendCameras } from './mend';
import { PictureWork, type WorkInput } from './pictureWork';
import { findPositions, handsOn, straightRays, type Sight } from './positions';
import { turnedAsFelt } from './sensor';
import { paintSheet, viewSheet, type SheetView } from './sheet';
import type { CutOut, Outline, Shot } from './shot';
import type { Placed } from './tiles';
import { sortByPrint, type Turned } from './turned';
import { STILL, type Motion } from './vec';

/** Everything known about a scan before any shape is made. Plain data, so it can be stored. */
export interface SolvedObject extends SolvedScan {
  /** Per picture; null without an object in it. */
  outlines: (Outline | null)[];
  features: (ObjectFeatures | null)[];
  /** Numbers of the pictures that show the object lying in the same way. */
  positions: number[][];
  /** For each position, how the object was turned, as far as its print tells. */
  turned?: Turned[];
  /** Pictures of the object that are in no position, because it lay like that for too short a time. */
  strays?: { picture: number; room?: Motion }[];
  /** Set when the object is one flat sheet. Then there are no cameras, because they are not needed. */
  flat?: Flat;
}

export interface SolveInput extends WorkInput {
  /** The scan to save the others for, so that nobody has to look for them again. */
  scanId?: number;
  /** Pictures in which a hand seems to hold the object. */
  hands: boolean[];
  /** How the phone was turned, from its motion sensor. */
  turns: (Quaternion | undefined)[];
  /** Numbers of the pictures that came first after a pause. */
  pauses?: number[];
}

/** When the room alone places this share of the pictures, it is right. */
const NEARLY_ALL = 0.9;
/** With less than this share of them there is reason to try everything. */
const TOO_FEW = 0.5;

export type SolveStep = 'reading' | 'placing';

/** Null when the pictures do not fit together. `work` may have begun with the pictures already. */
export async function solveObject(
  input: SolveInput,
  signal: AbortSignal,
  log: (line: string) => void,
  onProgress: (step: SolveStep, share: number) => void,
  work = new PictureWork(log),
): Promise<SolvedObject | null> {
  try {
    const solved = await solveWith(work, input, signal, log, onProgress);
    if (solved) await work.cutFor(solved); // Ending the work would stop it.
    return solved;
  } finally {
    work.end();
  }
}

/** The same, but `work` can go on with more pictures afterwards. */
export async function solveWith(
  work: PictureWork,
  input: SolveInput,
  signal: AbortSignal,
  log: (line: string) => void,
  onProgress: (step: SolveStep, share: number) => void,
): Promise<SolvedObject | null> {
  const room = new Map<number, Motion>();
  const solved = await sortPictures(work, input, signal, log, onProgress, room);
  if (!solved || solved.flat) return solved;
  const used = new Set(solved.positions.flat());
  // A hand hides part of the object, and makes its outline wrong.
  const hand = handsOn(input.hands);
  const strays = solved.outlines.flatMap((outline, picture) => (outline && solved.features[picture] && !used.has(picture) && !hand[picture] ? [{ picture, room: room.get(picture) }] : []));
  return { ...solved, strays };
}

/** Finds the cameras, and which pictures show the object lying in the same way. `room` gets the cameras as the room alone tells them. */
async function sortPictures(
  work: PictureWork,
  input: SolveInput,
  signal: AbortSignal,
  log: (line: string) => void,
  onProgress: (step: SolveStep, share: number) => void,
  room: Map<number, Motion>,
): Promise<SolvedObject | null> {
  const { pictures, scanId, outlines, hands, turns, pauses = [] } = input;
  const store = scanId === undefined ? undefined : await ScanStore.open().catch(() => undefined);
  const onSightings = (picture: number, found: Sightings) => void store?.saveSightings(scanId!, picture, found).catch(() => {}); // Then they are found again.
  const { features, compared, pairs } = await work.finish(input, signal, (share) => onProgress('reading', share), onSightings);
  const onObject = features.map((f) => f && f.object);
  const [first] = features.filter((f) => f != null);
  const flat = first && findFlat(onObject, outlines, first.width, first.height);
  if (flat) {
    log(`flat, as ${flat.views.length} of ${pictures.length} pictures show`);
    const { width, height } = flat;
    return { cameras: [], focal: 0, width, height, lens: { k1: 0, k2: 0 }, points: [], outlines, features: onObject, positions: [flat.views.map((view) => view.picture)], flat };
  }
  const solve = async (withObject: boolean, from: number, to: number): Promise<SolvedObject | null> => {
    const found = await solveCameras(features, withObject ? 'both' : 'room', signal, log, (share) => onProgress('placing', from + share * (to - from)), pairs);
    if (!found) return null;
    const solved = { ...await mendCameras(found, features, pairs, log) };
    const placed = solved.cameras.length;
    const stretches = solved.cameras.map(({ picture }) => pauses.filter((from) => from <= picture).length);
    const trusted = turnedAsFelt(solved.cameras, solved.cameras.map(({ picture }) => turns[picture]), stretches);
    if (trusted) solved.cameras = solved.cameras.filter((_, i) => trusted[i]);
    const sights = solved.cameras.flatMap((camera): Sight[] => {
      const picture = features[camera.picture];
      const outline = outlines[camera.picture];
      return picture && outline ? [{ ...camera, object: picture.object, room: picture.room, outline, hand: hands[camera.picture] }] : [];
    });
    const positions = findPositions(sights, solved, await compared).map((group) => group.map((i) => sights[i].picture));
    log(`placed ${placed} of ${pictures.length}${withObject ? ' with the object' : ''}, ${trusted ? solved.cameras.length : 'an unknown number'} as the motion sensor felt; the object lay still in ${positions.map((p) => `${p[0]}-${p.at(-1)} (${p.length})`).join(', ') || 'none'}`);
    return { ...solved, outlines, features: onObject, positions };
  };
  const byRoom = await solve(false, 0, 0.5);
  if (byRoom) work.cutOut(input, byRoom);
  byRoom?.cameras.forEach(({ picture, R, t }) => room.set(picture, { R, t }));
  const longest = Math.max(first?.width ?? 0, first?.height ?? 0);
  // Without a room, as when the phone stood still, the lens has to be guessed.
  const scan = byRoom ?? { cameras: [], focal: PHONE_LENS * longest, width: first?.width ?? 0, height: first?.height ?? 0, lens: { k1: 0, k2: 0 }, points: [] };
  const byPrint = async (around?: SolvedPicture[]): Promise<SolvedObject> => {
    const started = performance.now();
    const { inRoom, ...sorted } = await sortByPrint(scan, features, outlines, hands, log, around, await compared);
    signal.throwIfAborted();
    const lay = sorted.positions.map((p, i) => `${p[0]}-${p.at(-1)} (${p.length}, ${sorted.turned[i].bunch})`);
    log(`by its print${around ? ' alone' : ''}, in ${((performance.now() - started) / 1000).toFixed(1)}: ${lay.join(', ') || 'nothing'}`);
    return { ...scan, ...sorted, points: inRoom ? scan.points : [], outlines, features: onObject };
  };
  let best = byRoom;
  const orBetter = (other: SolvedObject | null) => { if (worth(other) > worth(best)) best = other; };
  if (byRoom) orBetter(await byPrint());
  if (best && Math.max(scan.cameras.length, best.positions.flat().length) >= pictures.length * NEARLY_ALL && worth(best)) return best;
  // A bare table says little about where the phone was. The object says more, unless it was turned.
  orBetter(await solve(true, 0.5, 0.9));
  if (best && best.positions.flat().length >= pictures.length * TOO_FEW) return best;
  // The object was hardly ever still for long, as when it is turned round in front of a phone that stands still.
  const around = await solveCameras(features, { focal: scan.focal }, signal, log, (share) => onProgress('placing', 0.9 + share * 0.1), pairs);
  const alone = around && (await byPrint(around.cameras));
  // Half an object from so little is more likely wrong than right.
  if (alone && alone.positions.flat().length >= pictures.length * TOO_FEW) orBetter(alone);
  return best;
}

/** Many pictures count, and more so when they are together: a broken solve makes one position look like several. */
function worth(solved: SolvedObject | null): number {
  const together = new Map<number, number>();
  solved?.positions.forEach(({ length }, i) => {
    const bunch = solved.turned?.[i].bunch ?? i;
    together.set(bunch, (together.get(bunch) ?? 0) + length);
  });
  return solved ? [...together.values()].reduce((sum, length) => sum + length ** 2, 0) : -1;
}

export interface BuildSettings {
  /** See MakeOptions. */
  detail: number;
  colourPixels: number;
}

/** The device must be new: iPhones do not free all of its memory while it lives. `ahead` may hold what was cut out of the pictures already. */
export async function buildObject(
  device: GPUDevice,
  pictures: Blob[],
  solved: SolvedObject,
  settings: BuildSettings,
  signal: AbortSignal,
  onProgress: (step: MakeStep, share: number) => void,
  ahead?: CutOut,
  log?: (line: string) => void,
): Promise<Made> {
  const cameras = new Map(solved.cameras.map((camera) => [camera.picture, camera]));
  const helpers = new Helpers();
  prepareDepths(device);
  try {
    const { focal, width, height, lens } = solved;
    const poseOf = (picture: number) => cameras.get(picture) ?? STILL;
    const order = (picture: number) => ({ kind: 'shot', order: { image: pictures[picture], outline: solved.outlines[picture]!, pose: poseOf(picture), focal, width, lens } }) as const;
    const strays = solved.strays ?? [];
    const wanted = [...solved.positions.flat(), ...strays.map(({ picture }) => picture)];
    const cut = ahead
      ? wanted.map((picture) => {
        const shot = ahead.shots[picture];
        const { R, t } = poseOf(picture);
        return shot && { ...shot, camera: { ...shot.camera, R, t } };
      })
      : await helpers.all(wanted.map(order));
    signal.throwIfAborted();
    const shotsOf = (group: number[]) => group.flatMap((picture): Shot[] => {
      const shot = cut.shift();
      const features = solved.features[picture]!;
      return shot ? [{ ...shot, picture, features, rays: straightRays(features, focal, width, height, lens) }] : [];
    });
    const sorted = solved.positions.map((group, i) => ({ turned: solved.turned?.[i], shots: shotsOf(group) })).filter(({ shots }) => shots.length);
    return await makeObject(device, sorted.map(({ shots }) => shots), solved.points, {
      ...settings,
      turned: sorted.flatMap(({ turned }) => turned ?? []),
      strays: strays.flatMap(({ picture, room }) => shotsOf([picture]).map((shot) => ({ shot, room }))),
      crew: helpers,
      log,
      onProgress(step, share) {
        signal.throwIfAborted();
        onProgress(step, share);
        // Lets the page draw, and notice a tap on Cancel.
        return new Promise((resolve) => setTimeout(resolve));
      },
    });
  } finally {
    helpers.end();
  }
}

/** The largest squares that a sheet is painted from, compared to those for other objects: there is only one side to remember. */
const LARGER = 2;
/** Splats on the front of a sheet, for every square of `detail`. */
const SPLATS = 9;

/** Pictures a sheet is painted from, at up to 4 MB each. More would not make it sharper. */
const SHEET_PICTURES = 40;

/** The same for an object that is one flat sheet. Needs no graphics chip. */
export async function buildSheet(
  pictures: Blob[],
  { outlines }: SolvedObject,
  { views, width }: Flat,
  { detail, colourPixels }: BuildSettings,
  onProgress: (step: MakeStep, share: number) => void,
): Promise<Placed> {
  const squares: SheetView[] = [];
  const some = views.filter((_, i) => (i * SHEET_PICTURES) % views.length < SHEET_PICTURES);
  for (const { picture, H } of some) {
    const image = await createImageBitmap(pictures[picture]);
    try {
      squares.push(viewSheet(image, outlines[picture]!, H, width, colourPixels * LARGER));
    } finally {
      image.close();
    }
    onProgress('finishing', (squares.length / some.length) * 0.6);
  }
  return paintSheet(squares, detail ** 2 * SPLATS);
}
