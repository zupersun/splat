// From the pictures of a scan and the object's outline in each to the finished
// object. Split in two, so that what took longest can be saved in between.

import { PHONE_LENS, solveCameras, withRefined, type SolvedPicture, type SolvedScan } from './cameras';
import { upFrom, type Quaternion } from '../capture/motion';
import { prepareDepths } from './depth';
import { ScanStore } from '../store/scanStore';
import type { ObjectFeatures, PictureFeatures, Sightings } from './features';
import { findFlat, type Flat } from './flat';
import { guessFor, type WindowGuess } from './guessed';
import { inHalf, isEnough, whichToAdd } from './half';
import { Helpers } from './helpers';
import { withoutHinges, WORTH_IT } from './hinge';
import { makeObject, type Made, type MakeOptions, type MakeStep } from './makeObject';
import { withLeftOut } from './leftOut';
import { mendCameras, surelyShared } from './mend';
import { looselyHeld } from './links';
import { newFit, withNew } from './more';
import { PictureWork, type Work, type WorkInput } from './pictureWork';
import { sortWithout } from './looseParts';
import { handsOn, largeOnes, SMALLEST, stillGroups, straightRays, type Sight } from './positions';
import { turnedAsFelt } from './sensor';
import { paintSheet, viewSheet, type SheetView } from './sheet';
import { touchesEdge, type CutOut, type CutShot, type Outline, type Shot } from './shot';
import type { Placed } from './tiles';
import { sortByPrint, type Turned } from './turned';
import { moments, partsOf } from './strays';
import { add, levelAxes, normalize, STILL, transpose, turn, type Motion, type Vec3 } from './vec';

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
  strays?: { picture: number; room?: Motion; lay?: number }[];
  /** All groups of pictures between which the object did not move, however few they are. */
  still?: number[][];
  /** For each picture, up in the room as its camera saw it, by the motion sensor. */
  ups?: (Vec3 | undefined)[];
  /** For each picture, whether a hand seems to hold the object in it. */
  hands?: boolean[];
  /** Pictures that were not looked at, because the others were enough. */
  spared?: number;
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
/** How much of placing is done after a trial with half of the pictures. Often it is not enough, and all are placed. */
export const TRIAL = 0.25;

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

/** The same, but `work` can go on with more pictures afterwards. It fails when it would have to find the cameras of more than `most` pictures at once. Adding some to those that are known takes little. */
export async function solveWith(
  work: PictureWork,
  input: SolveInput,
  signal: AbortSignal,
  log: (line: string) => void,
  onProgress: (step: SolveStep, share: number) => void,
  most = Infinity,
): Promise<SolvedObject | null> {
  const room = new Map<number, Motion>();
  const solved = await sortPictures(work, input, signal, log, onProgress, room, most);
  if (!solved || solved.flat) return solved;
  const used = new Set(solved.positions.flat());
  // A hand hides part of the object, and makes its outline wrong.
  const hand = handsOn(input.hands);
  const lay = new Map(solved.still?.flatMap((group, i) => group.map((picture) => [picture, i] as const)));
  const strays = solved.outlines.flatMap((outline, picture) => (outline && solved.features[picture] && !used.has(picture) && !hand[picture] ? [{ picture, room: room.get(picture), lay: lay.get(picture) }] : []));
  log(`pictures in between: ${moments(strays).flatMap(partsOf).map((some) => `${some[0].picture}-${some.at(-1)!.picture}`).join(', ') || 'none'}`);
  return { ...solved, refined: undefined, still: undefined, strays, ups: upsOf(input.turns), hands: hand };
}

/** Some level direction in the room. Undefined when no phone felt which way is up. */
export function acrossOf(cameras: Map<number, Motion>, ups: (Vec3 | undefined)[]): Vec3 | undefined {
  const felt = [...cameras].flatMap(([picture, { R }]) => (ups[picture] ? [turn(transpose(R), ups[picture])] : []));
  return felt.length ? levelAxes(normalize(felt.reduce(add)))[0] : undefined;
}

const upsOf = (turns: SolveInput['turns']) => turns.map((turn) => turn && upFrom(turn));

/** Finds the cameras, and which pictures show the object lying in the same way. `room` gets the cameras as the room alone tells them. */
async function sortPictures(
  work: PictureWork,
  input: SolveInput,
  signal: AbortSignal,
  log: (line: string) => void,
  onProgress: (step: SolveStep, share: number) => void,
  room: Map<number, Motion>,
  most: number,
): Promise<SolvedObject | null> {
  const { pictures, scanId, outlines, hands } = input;
  const store = scanId === undefined ? undefined : await ScanStore.open().catch(() => undefined);
  const onSightings = (picture: number, found: Sightings) => void store?.saveSightings(scanId!, picture, found).catch(() => {}); // Then they are found again.
  const read = (wanted?: (picture: number) => boolean) => work.finish(input, signal, (share) => onProgress('reading', share), onSightings, wanted);
  const place = (found: Work, withObject: boolean, from: number, to: number, start?: SolvedScan, placedBefore?: number, onLens?: (scan: SolvedScan) => void) => placeCameras(found, input, withObject, signal, log, (share) => onProgress('placing', from + share * (to - from)), start, placedBefore, onLens);
  /** What to cut out: the object in some of the pictures. */
  const shownIn = (clean: (Outline | null)[], some?: Set<number>) => ({ ...input, outlines: clean.map((outline, i) => (!some || some.has(i) ? outline : null)) });
  /** For the search while filming, which may take only so many pictures, this waits until filming is over. */
  const cutEarly: typeof work.cutOut = (...order) => (most === Infinity ? work.cutOut(...order) : work.cutOutOnceOver(...order));
  /** Which pictures to look at, and the cameras of some of them. */
  let part: { wanted: Set<number>; start: SolvedScan } | undefined;
  const before = await work.before(input);
  if (before) part = { wanted: withNew(before, pictures.length), start: before.solved };
  else if (work.mayDoWithHalf(pictures.length, input.turns)) {
    const found = await read(inHalf);
    if (!work.half) work.readOn(input);
    // Something flat takes a path of its own.
    const half = work.half ?? (flatIn(found.features, input) ? null : await place(found, false, 0, TRIAL));
    const shown = outlines.flatMap((outline, i) => (outline && inHalf(i) ? [i] : []));
    if (half?.felt && isEnough(shown, half.positions)) {
      const spared = pictures.length - pictures.filter((_, i) => inHalf(i)).length;
      log(`half of the pictures were enough, ${half.positions[0].length} of ${shown.length} used`);
      half.cameras.forEach(({ picture, R, t }) => room.set(picture, { R, t }));
      work.keepCameras(half);
      work.cutOut(shownIn(half.outlines, new Set(shown)), half);
      return { ...half, spared };
    }
    const wanted = half?.felt ? whichToAdd(pictures.length, shown, half.positions) : undefined;
    log(`half of the pictures were not enough${wanted ? `, ${wanted.size} of ${pictures.length} may be` : ''}`);
    if (wanted) {
      work.half = half!;
      part = { wanted, start: half! };
      // Cameras that are added to others are adjusted together with them, and then the lens has no bend, see mend.ts.
      cutEarly(shownIn(half!.outlines, wanted), { ...half!, lens: { k1: 0, k2: 0 } });
    } else work.needsAll = true;
  }
  if (!part && pictures.length > most) throw new Error('That takes too many pictures for now');
  let all = await read(part && ((picture) => part!.wanted.has(picture)));
  let more: (SolvedObject & { felt: boolean }) | null = null;
  if (before && !flatIn(all.features, input)) {
    more = await place(all, false, TRIAL, 0.5, before.solved);
    const placed = more?.felt && newFit(before, all.features.flatMap((found, i) => (found ? [i] : [])), more.cameras);
    log(`${pictures.length - before.pictures} new pictures ${placed ? 'fit' : 'do not fit'} the cameras of the build before`);
    if (!placed) {
      [part, more] = [undefined, null];
      all = await read();
    }
  }
  const { features, compared, pairs } = all;
  const onObject = features.map((f) => f && f.object);
  const count = part?.wanted.size ?? pictures.length;
  const spared = pictures.length - count;
  const [first] = features.filter((f) => f != null);
  const flat = flatIn(features, input);
  if (flat) {
    log(`flat, as ${flat.views.length} of ${count} pictures show`);
    const { width, height } = flat;
    return { cameras: [], focal: 0, width, height, lens: { k1: 0, k2: 0 }, points: [], outlines, features: onObject, positions: [flat.views.map((view) => view.picture)], flat };
  }
  const byRoom = more ?? await place(all, false, TRIAL, 0.5, part?.start, undefined, (scan) => cutEarly(input, { ...scan, positions: [] }));
  if (byRoom?.felt && byRoom.cameras.length >= count * NEARLY_ALL) work.keepCameras(byRoom);
  if (byRoom) work.cutOut(shownIn(byRoom.outlines, part?.wanted), byRoom);
  byRoom?.cameras.forEach(({ picture, R, t }) => room.set(picture, { R, t }));
  const clean = byRoom?.outlines ?? outlines;
  const longest = Math.max(first?.width ?? 0, first?.height ?? 0);
  // Without a room, as when the phone stood still, the lens has to be guessed.
  const scan = byRoom ?? { cameras: [], focal: PHONE_LENS * longest, width: first?.width ?? 0, height: first?.height ?? 0, lens: { k1: 0, k2: 0 }, points: [] };
  const byPrint = async (around?: SolvedPicture[]): Promise<SolvedObject> => {
    const started = performance.now();
    const { inRoom, ...sorted } = await sortByPrint(scan, withRefined(features, byRoom ?? {}), clean, hands, log, around, await compared);
    signal.throwIfAborted();
    const lay = sorted.positions.map((p, i) => `${p[0]}-${p.at(-1)} (${p.length}, ${sorted.turned[i].bunch})`);
    log(`by its print${around ? ' alone' : ''}, in ${((performance.now() - started) / 1000).toFixed(1)}: ${lay.join(', ') || 'nothing'}`);
    return { ...scan, ...sorted, points: inRoom ? scan.points : [], outlines: clean, features: onObject };
  };
  let best: SolvedObject | null = byRoom;
  const orBetter = (other: SolvedObject | null) => { if (worth(other) > worth(best)) best = other; };
  if (byRoom) orBetter(await byPrint());
  if (best && Math.max(scan.cameras.length, best.positions.flat().length) >= count * NEARLY_ALL && worth(best)) return { ...best, spared };
  // A bare table says little about where the phone was. The object says more, unless it was turned.
  orBetter(await place(all, true, 0.5, 0.9, undefined, byRoom?.searched));
  if (best && best.positions.flat().length >= count * TOO_FEW) return { ...best, spared };
  // The object was hardly ever still for long, as when it is turned round in front of a phone that stands still.
  const around = await solveCameras(features, { focal: scan.focal }, signal, log, (share) => onProgress('placing', 0.9 + share * 0.1), pairs);
  const alone = around && (await byPrint(around.cameras));
  // Half an object from so little is more likely wrong than right.
  if (alone && alone.positions.flat().length >= count * TOO_FEW) orBetter(alone);
  return best && { ...best, spared };
}

function flatIn(features: (PictureFeatures | null)[], { outlines, turns }: SolveInput): Flat | null {
  const first = features.find((f) => f != null);
  return first ? findFlat(features.map((f) => f && f.object), outlines, first.width, first.height, upsOf(turns)) : null;
}

/** Finds the cameras from the room, with or without the object, and how the object lay. `felt` when the motion sensor could be asked. */
async function placeCameras(
  { features, compared, pairs }: Work,
  { outlines, hands, turns, pauses = [] }: SolveInput,
  withObject: boolean,
  signal: AbortSignal,
  log: (line: string) => void,
  onProgress: (share: number) => void,
  /** Cameras that are known already. The others are placed by those. */
  start?: SolvedScan,
  placedBefore?: number,
  /** Told as soon as the lens is known, when it had to be found. */
  onLens?: (scan: SolvedScan) => void,
): Promise<(SolvedObject & { felt: boolean }) | null> {
  const found = start ?? await solveCameras(features, withObject ? 'both' : 'room', signal, log, onProgress, pairs, placedBefore);
  if (!found) return null;
  if (!start) onLens?.(found);
  const seen = withRefined(features, found);
  let solved = { ...await mendCameras(found, seen, pairs, log, !!start) };
  let placed = solved.cameras.length;
  const asFelt = ({ cameras }: SolvedScan) => turnedAsFelt(cameras, cameras.map(({ picture }) => turns[picture]), cameras.map(({ picture }) => pauses.filter((from) => from <= picture).length));
  const trusted = asFelt(solved);
  if (trusted) solved.cameras = solved.cameras.filter((_, i) => trusted[i]);
  const sightsOf = ({ cameras }: SolvedScan) => cameras.flatMap((camera): Sight[] => {
    const picture = seen[camera.picture];
    const outline = outlines[camera.picture];
    return picture && outline ? [{ ...camera, object: picture.object, room: picture.room, outline, hand: hands[camera.picture] }] : [];
  });
  let sights = sightsOf(solved);
  const known = await compared;
  /** Also those that are too small for a position. */
  let groups: number[][] = [];
  const sort = () => sortWithout(sights, solved, (some) => largeOnes(groups = stillGroups(some, solved, known)), log);
  let sorted = sort();
  if (sorted.positions.length > 1 || sights.length - Math.max(0, ...groups.map((group) => group.length)) >= WORTH_IT) {
    const sure = await surelyShared(sights.map(({ picture }) => picture), seen, pairs);
    const lying = withoutHinges({ solved, sights, groups }, sure, seen, (some, scan) => stillGroups(some, scan, known), log);
    if (lying.solved !== solved) {
      ({ solved, sights } = lying);
      sorted = sort();
    }
  }
  const pictures = seen.flatMap((f, i) => (f ? [i] : []));
  if (!start && !withObject && pictures.length - solved.cameras.length >= SMALLEST) {
    const before = { solved, sights, groups };
    const lying = await withLeftOut(before, {
      features: seen,
      sure: await surelyShared(pictures, seen, pairs),
      solve: (some) => solveCameras(some, 'room', signal, log, () => {}, pairs, undefined, solved.focal),
      sightsOf,
    }, (some, scan) => stillGroups(some, scan, known), log);
    if (lying !== before && (!trusted || asFelt(lying.solved)?.every(Boolean))) {
      placed += lying.solved.cameras.length - solved.cameras.length;
      ({ solved, sights } = lying);
      sorted = sort();
    }
  }
  const still = groups.map((group) => group.map((i) => sights[i].picture));
  const positions = sorted.positions.map((group) => group.map((i) => sights[i].picture));
  const clean = outlines.map((outline, picture) => sorted.outlines.get(picture) ?? outline);
  log(`placed ${placed} of ${features.filter(Boolean).length}${withObject ? ' with the object' : ''}, ${trusted ? solved.cameras.length : 'an unknown number'} as the motion sensor felt; the object lay still in ${positions.map((p) => `${p[0]}-${p.at(-1)} (${p.length})`).join(', ') || 'none'}`);
  return { ...solved, outlines: clean, features: features.map((f) => f && f.object), positions, still, felt: !!trusted };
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

const motionOf = ({ R, t }: Motion): Motion => ({ R, t });

export interface BuildSettings {
  /** See MakeOptions. */
  detail: number;
  colourPixels: number;
  sharpPixels: number;
  reflections?: 'mirrors' | 'all';
}

/** The device must be new: iPhones do not free all of its memory while it lives. `ahead` may hold what was cut out of the pictures already. */
export async function buildObject(
  device: GPUDevice,
  pictures: Blob[],
  solved: SolvedObject,
  { reflections, ...settings }: BuildSettings,
  signal: AbortSignal,
  onProgress: (step: MakeStep, share: number) => void,
  ahead?: CutOut,
  log?: (line: string) => void,
  onShape?: MakeOptions['onShape'],
  guesses?: (WindowGuess | null | undefined)[],
): Promise<Made> {
  const cameras = new Map(solved.cameras.map((camera) => [camera.picture, camera]));
  const helpers = new Helpers();
  prepareDepths(device);
  try {
    const { focal, width, height, lens } = solved;
    const poseOf = (picture: number) => cameras.get(picture) ?? STILL;
    const order = (picture: number) => ({ kind: 'shot', order: { image: pictures[picture], outline: solved.outlines[picture]!, pose: poseOf(picture), focal, width, lens, pixels: settings.sharpPixels } }) as const;
    const strays = solved.strays ?? [];
    const loose = new Set(solved.positions.flatMap((position) => looselyHeld(solved.parts, position)));
    if (loose.size) log?.(`only held loosely: ${[...loose].join(', ')}`);
    const wanted = [...solved.positions.flat(), ...strays.map(({ picture }) => picture)];
    const cut = new Map<number, CutShot | null>();
    for (const picture of wanted) {
      const shot = ahead?.shots[picture];
      if (shot !== undefined) cut.set(picture, shot && { ...shot, camera: { ...shot.camera, ...motionOf(poseOf(picture)) } });
    }
    const cutOut = async (some: number[]) => {
      const missing = some.filter((picture) => !cut.has(picture));
      const fresh = missing.length ? await helpers.all(missing.map(order)) : [];
      missing.forEach((picture, i) => cut.set(picture, fresh[i]));
    };
    await cutOut(solved.positions.flat());
    signal.throwIfAborted();
    // They are needed only after the others were measured, which the helpers have no part in.
    const later = cutOut(strays.map(({ picture }) => picture));
    const across = acrossOf(cameras, solved.ups ?? []);
    const shotsOf = (group: number[]) => group.flatMap((picture): Shot[] => {
      const shot = cut.get(picture);
      const features = solved.features[picture]!;
      return shot ? [{ ...shot, picture, features, up: solved.ups?.[picture], across: across && turn(poseOf(picture).R, across), rays: straightRays(features, focal, width, height, lens) }] : [];
    });
    const strayShots = later.then(() => strays.flatMap(({ picture, room, lay }) => shotsOf([picture]).map((shot) => ({ shot, room, lay }))));
    strayShots.catch(() => {}); // Heard of where they are waited for.
    const sorted = solved.positions.map((group, i) => ({ turned: solved.turned?.[i], shots: shotsOf(group) })).filter(({ shots }) => shots.length);
    return await makeObject(device, sorted.map(({ shots }) => shots), solved.points, {
      ...settings,
      reflections: reflections && { of: reflections, hand: (picture) => solved.hands?.[picture] ?? false },
      turned: sorted.flatMap(({ turned }) => turned ?? []),
      loose,
      strays: strays.every(({ picture }) => touchesEdge(solved.outlines[picture]!)) ? await strayShots : strayShots,
      crew: helpers,
      guessed: guesses && ((picture, view) => { const guess = guesses[picture]; return guess ? guessFor(view, guess, focal, width, height, lens) : null; }),
      log,
      onShape,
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
