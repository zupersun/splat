// From cut-out pictures with known cameras to the finished object.

import { ScanProblem } from '../problems';
import { endBehind } from './paint/back';
import { betOnNone } from './work/betting';
import { lineUpPaint, raggedness } from './joining/byPaint';
import { isUpright, smallShot, withWay, withoutDepth } from './joining/byHand';
import { oddOneOut, outlinesAgree, outlinesAllAgree, outlinesApart, outlinesRoughlyAgree } from './joining/check';
import type { Crew } from './work/crew';
import { lineUpDetails } from './joining/details';
import { measureDepths, type DepthMap, type Measured } from './surface/depth';
import { evenLight } from './paint/evenLight';
import { judge, mirrors, sideOf, spread, type Middle, type Side } from './joining/fit';
import { fillGaps } from './paint/gaps';
import { carve } from './grid';
import type { Guess } from './surface/guessed';
import { layInTurn, skinOf, type Seen } from './joining/inTurn';
import { almostProven, clearest, coloursAllow, fallBack, joinParts, layTheSame, toldByPrint, SHARED, UNFIT, weightOf, type Part, type Joined } from './joining/join';
import { paint, type Paint } from './paint/paint';
import { MIRROR, ownShare } from './surface/own';
import { goneAround, placeOf, type Place } from './place';
import { refine } from './paint/refine';
import { viewOf, type Shot, type View } from './shot';
import { about, halfTurns, roundAxis, tryTurns, trySides } from './joining/rivals';
import { openAxis, spinByPrint } from './joining/spin';
import { reflectionsOf, type Reflections } from './paint/reflections';
import { finishIf, grow, inSteps, joinInSteps, pointsOn, prepareToJoin, type Points, type Solid } from './surface/surface';
import { lineUpOutlines } from './joining/touching';
import { layMostTogether, layTogether, type LaidShot } from './joining/moment';
import { roughOf, type RoughShape } from './paint/rough';
import { gist, moments, mostlyFilmed, newlyShown, partsOf, type Known } from './joining/strays';
import { layTiles, type Placed } from './paint/tiles';
import type { Turned } from './positions/turned';
import { largestUnseen } from './surface/unseen';
import { chain, degreesApart, dot, normalize, percentile, positionOf, STILL, subtract, turnAround, undo, type Motion, type Vec3 } from './vec';

export interface MakeOptions {
  /** Cubes a side of the space the final surface is worked out in. */
  detail: number;
  /** Largest pictures the colours are taken from. */
  colourPixels: number;
  /** Largest ones for what is as fine as print. */
  sharpPixels: number;
  /** Shares out what can be done side by side. */
  crew: Crew;
  /** For each position, how the object was turned, if its print told. */
  turned?: Turned[];
  /** Pictures that belong to no position, because the object lay like that for too short a time. A promise means that some may well be of use, and the rough shape is begun without them. */
  strays?: StrayShot[] | Promise<StrayShot[]>;
  /** Pictures whose cameras may be a little off. They show the sides that the others do not. See looselyHeld. */
  loose?: Set<number>;
  /** What a small model guessed about a picture, if it did. */
  guessed?(picture: number, view: View): Guess | null;
  /** Whether to keep pictures for the viewer: of an object that mirrors the room, or of any. `hand` says which show one. */
  reflections?: { of: 'mirrors' | 'all'; hand(picture: number): boolean };
  log?(line: string): void;
  /** Called once, with the object as it is known before the final surface is painted. */
  onShape?(shape: RoughShape): void;
  /** `share` runs from 0 to 1. Awaited, so the caller can stop the work here. */
  onProgress(step: MakeStep, share: number): void | Promise<void>;
}
/** `room` is where the camera was in the room, if that is known. */
export interface StrayShot {
  shot: Shot;
  /** Where the room says the camera was, if it does. */
  room?: Motion;
  /** Pictures with another number show the object turned. Undefined when nobody knows. */
  lay?: number;
}
export type MakeStep = 'shaping' | 'joining' | 'finishing';

/** What was filmed between putting the object down and touching it again. */
export interface Stay {
  /** Degrees that the phone went around it meanwhile, from 0 to 360. */
  around: number;
  /** Whether these pictures are in the object. */
  isUsed: boolean;
}

export interface Made extends Placed {
  /** Pictures left out, because their position did not fit onto the others. Those from in between do not count, as they are mostly of a hand that turns the object. */
  leftOut: number;
  /** Every time the object lay still, in filming order. */
  stays: Stay[];
  /** None of these pictures shows a large part of the surface, besides what the object stands on. */
  open: boolean;
  /** How shiny it is, from 0 to 1. */
  gloss: number;
  /** The largest area that no picture shows, as a share of the surface. */
  unseen: number;
  /** Ways the object lay. */
  positions: number;
  /** The camera of every picture used, in filming order, as if the object had never moved. */
  cameras: (Motion & { picture: number })[];
  /** The pictures it is best shown from, if that was asked for and it is such an object. */
  reflections?: Reflections;
  /** Share of the outlines that the surface fills. Low for wire baskets and the like, which have no solid surface. */
  filled: number;
}

/** Pictures this large are enough to measure depth from. */
const DEPTH_PIXELS = 192;
/** For the rough shape of one position. */
const PART_DETAIL = 80;
const PART_NEIGHBOURS = 4;
const NEIGHBOURS = 5;
/** Ways closer together than this many degrees end up the same once lined up. */
const SAME_WAY = 9;
/** Likewise for the best way, once lined up. With more, the others are lined up as well. The right one for a real carton had 10.8, and the wrong ones 21 and more. */
const FALLEN_BACK = 15;
/** Filmed points on a surface, of the thousands that are usual. With fewer there is nothing to join or to show. */
const NOTHING_THERE = 200;
/** Degrees that the object was at least turned when its print says so. */
const TURNED = 5;
/** A better way has to be lined up first, and may have rivals of its own. What keeps changing so often is in doubt. */
const MOST_CHANGES = 3;
/** Joining takes far longer with every position more. */
const MOST_POSITIONS = 6;
/** Share of the surface that is made up when a whole side is. */
const OPEN = 0.15;
/** Splats along each side of a cube of the final grid. */
const FINER = 3;
/** The space is made as large as this share of the pictures need. See placeOf. */
const OFTEN = 0.8;

/** `positions` holds the pictures of each resting position. `points` are places in the room that the cameras were found from. */
export async function makeObject(device: GPUDevice, positions: Shot[][], points: Vec3[], options: MakeOptions): Promise<Made> {
  let isShown = false;
  const onShape = (shape: RoughShape) => {
    if (!isShown) options.onShape?.(shape);
    isShown = true;
  };
  let { turned } = options;
  const all = positions;
  for (let empty = 0; positions.length; ) {
    const made = await makeOf(device, positions, points, { ...options, turned, onShape });
    if ('splats' in made) return { ...made, leftOut: made.leftOut + empty, stays: staysOf(all, made.cameras, points) };
    // Those that were set aside may still show the object, like all but one that were filmed from one spot.
    const isLeft = positions.map((shots) => notUsed([shots], made.nothingIn).flat().length === shots.length);
    const left = positions.filter((_, i) => isLeft[i]);
    empty += positions.flat().length - left.flat().length;
    [positions, turned] = [left, turned?.filter((_, i) => isLeft[i])];
    options.log?.(`nothing solid came out of ${made.nothingIn.map(named).join(', ')}, ${left.length} others left`);
  }
  throw new ScanProblem('No solid shape came out of these pictures. Scan again, closer to the object and all around it.');
}

function staysOf(positions: Shot[][], used: { picture: number }[], points: Vec3[]): Stay[] {
  const isUsed = new Set(used.map(({ picture }) => picture));
  return [...positions].sort(([a], [b]) => a.picture - b.picture).map((shots) => ({ around: goneAround(shots, points), isUsed: shots.some(({ picture }) => isUsed.has(picture)) }));
}

/** Gives the positions that were used instead, when nothing solid came out of them. */
async function makeOf(device: GPUDevice, positions: Shot[][], points: Vec3[], options: MakeOptions): Promise<Omit<Made, 'stays'> | { nothingIn: Shot[][] }> {
  const { detail, colourPixels, sharpPixels, crew, guessed, loose = new Set(), onProgress } = options;
  let table: Table;
  let turned = options.turned && believable(positions, options.turned);
  const atFirst = positions;
  const without = shapeless(positions, turned);
  // The phone never went round the object, so any shape of a single position is a poor one.
  const inOneSpot = narrow(positions, turned).every(Boolean);
  // Who turns it a bit at a time soon turns it again, and some ways it lay are only seen in a few pictures.
  const rests = inOneSpot ? shortRests(await (options.strays ?? [])) : [];
  const wasTurned = inOneSpot && positions.length + rests.length > 2;
  [positions, turned] = [positions.filter((_, i) => !without[i]), turned?.filter((_, i) => !without[i])];
  let compared = positions;
  let byHand: Shot[][] = [];
  let onlyColours: Shot[] = [];
  if (positions.length > 1 || wasTurned) {
    const parts = await shapeParts(device, positions, turned, points, crew, (share) => onProgress('shaping', share));
    compared = parts.map(({ shots }) => shots);
    await options.strays; // The crew may still be cutting them out.
    const start = wasTurned ? await layByHand(parts, [...atFirst, ...rests], crew, options.log) : null;
    byHand = start?.laid ?? [];
    ({ positions, table, onlyColours = [] } = await putTogether(start ? [start.known] : parts, crew, onProgress, options.log));
  } else table = placeOf(positions[0], points);
  // What was compared with the others and contradicts them stays out: on a bottle it put a second label beside the first.
  const leftOver = notUsed(atFirst, compared);
  const measured: Measured = new Map();
  const report = (share: number) => onProgress('finishing', share);
  /** The pictures of all positions and of `found`, with their depths. Null once `isWanted` says no. */
  const measureWith = async (found: Shot[][], outlined: Set<number>, isWanted: () => boolean) => {
    // Loose ones are a group of their own, whose depths go together.
    const groups = [...positions, ...found].flatMap((shots, group) => shots.map(({ picture }) => (loose.has(picture) ? -1 - group : group)));
    const shots = [...positions, ...found].flat();
    const place = { ...placeOf(shots, []), up: table.up, floor: table.floor };
    const grid = carve(shots, place, detail);
    if (!found.length) await report(0.2);
    const views = shots.map((shot) => viewOf(shot, DEPTH_PIXELS));
    const tells = shots.map(({ picture }) => !outlined.has(picture));
    const those = <T>(all: T[]) => all.filter((_, i) => tells[i]);
    const preparing = inSteps(prepareToJoin(views, place, grid));
    // The surface lies right at the edge of what the outlines allow. Without a cube more, depth can only be wrong to the inside.
    const deep = await measureDepths(device, those(views), those(groups), place, { ...grid, allowed: grow(grid.allowed, detail, 1) }, NEIGHBOURS, isWanted, { pictures: those(shots).map(({ picture }) => picture), measured, log: options.log, meanwhile: preparing.step });
    if (!isWanted()) return null;
    const maps = views.map((view, i) => ({ ...(tells[i] ? deep.shift()! : withoutDepth(view)), loose: loose.has(shots[i].picture), round: groups[i] }));
    if (!found.length) await report(0.25);
    return { shots, groups, views, place, grid, maps, preparing };
  };
  // Others are laid over the object by the depths of KNOWN_BY pictures. With no more than that, all of those are kept for the final shape.
  // With more, most would be measured again, now that there are better ones to compare them with. So all are measured first.
  const known = positions.flat().length > KNOWN_BY ? await measureWith([], new Set(), () => true) : null;
  const strayed = options.strays || leftOver.length || byHand.length ? await layStrays(device, known ?? { shots: positions.flat() }, table, options.strays ?? [], leftOver, byHand, measured, options) : { laid: [], found: undefined, outlined: new Set<number>() };
  // Mostly none of them is used. So the surface is measured as if that were sure, while they are laid over the object.
  const { extra, made: { shots, groups, views, place, grid, solid, own } } = await betOnNone(strayed.laid, async (found, isWanted) => {
    const all = (!found.length && known) || (await measureWith(found, strayed.outlined, isWanted));
    if (!all || !isWanted()) return null;
    const { shots, groups, views, place, grid, maps, preparing } = all;
    const joining = joinInSteps(maps, place, grid, preparing.finish(), guessed && { guesses: views.map((view, i) => guessed(shots[i].picture, view)), log: options.log });
    // While it is not sure yet, laying the others goes first, as that may make this useless.
    const solid = found.length || Array.isArray(strayed.laid) ? inSteps(joining).finish() : await finishIf(isWanted, joining);
    return solid && { shots, groups, views, place, grid, solid, own: options.reflections && ownShare(pointsOn(solid, 1), maps, place.reach) };
  }, strayed.found);
  // One that was used in part is not missing.
  const leftOut = notUsed(atFirst, [...positions, onlyColours]).filter((shots) => notUsed([shots], extra).flat().length === shots.length).flat().length;
  await onProgress('finishing', 0.7);
  // A straw makes the cubes larger, so there are more splats in each, and the print stays as fine as without it.
  const stretch = percentile(shots.map((shot) => shot.stretch), OFTEN);
  const finer = Math.round(FINER * stretch);
  const step = grid.cell / finer;
  const upTo = (pixels: number) => (shot: Shot) => viewOf(shot, Math.min(Math.round(pixels * stretch), shot.size));
  const first = pointsOn(solid, finer);
  const colouring = [...shots, ...onlyColours];
  const painted = paint(first, colouring.map(upTo(colourPixels)), step, true, {
    ups: colouring.map(({ up }) => up),
    acrosses: colouring.map(({ across }) => across),
    loose: new Set(colouring.flatMap(({ picture }, i) => (loose.has(picture) || i >= shots.length ? [i] : []))),
    rounds: colouring.map((_, i) => groups[i] ?? groups.length),
    isMirror: solid.isMirror,
  });
  if (filmedOf(painted) < NOTHING_THERE) return { nothingIn: positions };
  options.onShape?.(roughOf({ points: first, paint: painted }, place.up));
  let [surface, colours]: [Points, Paint] = [first, painted];
  ({ points: surface, paint: colours } = endBehind(solid, surface, colours, shots.map(({ camera }) => camera), place, finer));
  await onProgress('finishing', 0.85);
  const unseen = largestUnseen(surface, colours.filmed, step);
  const even = evenLight(surface, colours, step);
  const open = fillGaps(surface, colours, place, step) > OPEN;
  let facings: Promise<Float32Array[]> | undefined;
  const { top, under } = refine(solid, surface, colours, finer, (points, all) => {
    // Takes about as long as painting these.
    const { side, cell, origin } = grid;
    facings = crew.all([{ kind: 'facings', grid: { side, cell, origin }, points: all }]);
    const more = painted.more(points, (picture) => upTo(sharpPixels)(colouring[picture]));
    even(points, more);
    return more;
  });
  [top.points.facing] = await facings!;
  const placed = layTiles(top, under, solid, step, place.up, place.reach);
  const gloss = painted.gloss();
  let reflections: Reflections | undefined;
  if (options.reflections) {
    options.log?.(`its colours are its own by ${own?.toFixed(2) ?? 'nobody knows how much'}, and it shines by ${gloss.toFixed(2)}`);
    const started = performance.now();
    const lying = positions.concat(extra).map((_, group) => shots.filter((_, i) => groups[i] === group));
    if (options.reflections.of === 'all' || (own ?? 1) < MIRROR) reflections = reflectionsOf(lying, options.reflections.hand, [top.points, under.points], step, placed, place.centre) ?? undefined;
    if (reflections) options.log?.(`kept ${reflections.pictures} pictures of what it mirrors, in ${((performance.now() - started) / 1000).toFixed(2)}`);
  }
  return { ...placed, leftOut, open, unseen, gloss, reflections, positions: positions.length + moments(extra.flat()).length + (onlyColours.length ? 1 : 0), cameras: colouring.map(({ picture, camera: { R, t } }) => ({ picture, R, t })), filled: shareFilled(solid, views) };
}

/** For the log: its first and last picture. */
const named = (shots: Shot[]) => `${shots[0].picture}-${shots.at(-1)!.picture}`;

const filmedOf = ({ filmed }: Paint) => filmed.reduce((sum, v) => sum + v, 0);

/** What the object stands on, as in Place. */
type Table = Pick<Place, 'up' | 'floor'>;

/** Pictures of the known object that are enough to lay others over it, the most that are laid over it, and their size. */
const KNOWN_BY = 40;
const MOST_STRAYS = 24;
const STRAY_PIXELS = 128;
/** The most pictures of a left-over position that are laid over the object. More of them show the same. */
const LOOKS = 4;
/** Pictures that show less than this share of the surface for the first time are not worth the risk. The smallest side is about as large. */
const NEW = 0.05;
/** Pixels from the edge of the picture. */
const CUT_OFF = 2;

/** What each position still has when the pictures of `used` are taken out. */
function notUsed(positions: Shot[][], used: Shot[][]): Shot[][] {
  const isUsed = new Set(used.flat().map(({ picture }) => picture));
  return positions.map((shots) => shots.filter(({ picture }) => !isUsed.has(picture))).filter(({ length }) => length);
}

/** Those that the picture does not cut off at its edge. */
const wholeOf = (strays: StrayShot[]) => strays.filter(({ shot: { box, edge } }) => box.left > edge.left + CUT_OFF && box.top > edge.top + CUT_OFF && box.right < edge.right - CUT_OFF && box.bottom < edge.bottom - CUT_OFF);

/**
 * Pictures of moments between the positions, each as a position of its own, if they show something new.
 * `leftOver` are positions that could not be compared, because they were filmed from one spot and so have
 * no shape of their own. Laid over the object they need none, and it is how most people show an underside.
 * `byHand` are those that layByHand has put with them already. `outlined` gets their pictures. They were taken from
 * one spot and lie a few degrees off, so only their outlines and colours count, and not what they say about depth.
 * `laid` is still to come when this is done, and by then only needs the helpers. `found` comes with the first of them, if there is one.
 */
async function layStrays(device: GPUDevice, object: { shots: Shot[]; views?: View[]; maps?: DepthMap[] }, table: Table, strays: StrayShot[] | Promise<StrayShot[]>, leftOver: Shot[][], byHand: Shot[][], measured: Measured, { crew, log, onShape }: Pick<MakeOptions, 'crew' | 'log' | 'onShape'>): Promise<{ laid: Shot[][] | Promise<Shot[][]>; found?: Promise<void>; outlined: Set<number> }> {
  const outlined = new Set(byHand.flat().map(({ picture }) => picture));
  const looks = inRoom(notUsed(leftOver, byHand));
  if (Array.isArray(strays) && !wholeOf(strays).length && !looks.length && !byHand.length) return { laid: [], outlined };
  const pick = <T>(all: T[]) => spread(all.length, KNOWN_BY).map((i) => all[i]);
  const some = pick(object.shots);
  const middle = { ...placeOf(some, []), ...table };
  const grid = carve(some, middle, PART_DETAIL);
  /** Everything that is known of the object by now. */
  const seen = { shots: [...some], views: object.views ? pick(object.views) : some.map((shot) => viewOf(shot, DEPTH_PIXELS)) };
  const maps = object.maps
    ? pick(object.maps).map((map) => ({ ...map, loose: false })) // Loose ones count in full here, as nothing else may show their side.
    : // These are good enough for the final shape too, and are left in `measured`.
      await measureDepths(device, seen.views, some.map(() => 0), middle, { ...grid, allowed: grow(grid.allowed, grid.side, 1) }, NEIGHBOURS, undefined, { pictures: some.map(({ picture }) => picture), measured });
  const whole = wholeOf(await strays).filter(({ shot }) => !outlined.has(shot.picture));
  if (!whole.length && !looks.length && !byHand.length) return { laid: [], outlined };
  const ready = (stray: StrayShot) => ({ ...stray, picture: stray.shot.picture, view: viewOf(stray.shot, STRAY_PIXELS) });
  const asPositions = looks.map((look) => spread(look.length, LOOKS).map((i) => ready(look[i])));
  /** One by itself, if it goes with what is known. */
  const alone = ({ shot }: LaidShot): Shot[][] => {
    const { motions } = lineUpOutlines([some, [shot]], middle);
    const lined = { ...shot, camera: { ...shot.camera, ...chain(shot.camera, motions[1]) } };
    return outlinesAgree(some, [lined], middle) ? [[lined]] : [];
  };
  let isFound = () => {};
  const found = new Promise<void>((resolve) => { isFound = resolve; });
  if (byHand.length) isFound();
  const learn = (used: Shot[][]): Known => {
    seen.shots.push(...used.flat());
    seen.views.push(...used.flat().map((shot) => viewOf(shot, DEPTH_PIXELS)));
    return { ...skinOf(seen.shots, seen.views, maps, middle, PART_DETAIL), middle };
  };
  const laid = async () => {
    // A helper does it, so that the final surface can be begun.
    const [{ points, paint: colours }] = await crew.all([{ kind: 'skin', grid, place: middle, views: seen.views, maps } as const]);
    onShape?.(roughOf({ points, paint: colours }, table.up));
    const atFirst = { points, paint: colours, middle };
    const tellsParts = mostlyFilmed(colours);
    const strayed = [...moments(spread(whole.length, MOST_STRAYS).map((i) => ready({ ...whole[i], lay: tellsParts ? whole[i].lay : undefined }))), ...asPositions];
    const used = await layInTurn<Known, (typeof strayed)[number], Shot[]>(byHand.length ? learn(byHand) : atFirst, strayed, {
      async lay(known, left) {
        const less = gist(known);
        const laid = await crew.all(left.map((some) => ({ kind: 'lay', known: less, strays: some.map(({ picture, view, room, lay }) => ({ picture, view, room, lay })) }) as const));
        left.forEach((some, i) => some.forEach(({ picture }, j) => { if (!laid[i][j]) log?.(`picture ${picture} fits nowhere for sure`); }));
        return laid;
      },
      async check(known, moment, laid) {
        const [now] = await crew.all([{ kind: 'lay', known: gist(known), strays: moment.map(({ picture, view }, i) => ({ picture, view, laid: laid[i] })) } as const]);
        const still = now.every((way, i) => way || !laid[i]);
        if (!still) log?.(`pictures ${moment.map(({ picture }) => picture).join(', ')} no longer fit, by what the others showed`);
        return still ? now : null;
      },
      use(moment, laid) {
        const there = moment.flatMap(({ shot, room, lay }, i) => {
          const way = laid[i];
          if (!way) return [];
          // Two moments may show the same new side, and both are of use: the second may see it, or a side beside it, from a better angle.
          const fresh = newlyShown(atFirst, way.pose);
          log?.(`picture ${shot.picture} fits the object, off by ${way.misfit.toFixed(2)} and ahead by ${way.lead.toFixed(2)}, with ${(fresh * 100).toFixed(1)}% new`);
          return [{ shot: { ...shot, camera: { ...shot.camera, ...way.pose } }, room, lay, fresh }];
        });
        if (!there.some(({ fresh }) => fresh > NEW)) return [];
        const parts = partsOf(there);
        const together = layTogether(some, there, middle) ?? (parts.length === 1 ? layMostTogether(some, there, middle) : null);
        // Those of a position are only sure together. One by one they went anywhere on the blank back of a bottle.
        const used = together ? [together] : asPositions.includes(moment) ? [] : parts.flatMap((part) => {
          const asOne = parts.length > 1 && part.some(({ fresh }) => fresh > NEW) && layTogether(some, part, middle);
          return asOne ? [asOne] : part.filter(({ fresh }) => fresh > NEW).flatMap(alone);
        });
        log?.(`used ${used.flat().map(({ picture }) => picture).join(', ') || 'none'} of them, ${together ? 'as one' : `in ${used.length} parts`}`);
        if (used.length) isFound();
        return used;
      },
      rest(moment, laid) {
        const left = partsOf(moment).filter((part) => part.every((stray) => !laid[moment.indexOf(stray)])).flat();
        return left.length ? left : null;
      },
      learn: (_, used) => learn(used),
    });
    return [...byHand, ...used].sort((a, b) => a[0].picture - b[0].picture);
  };
  return { found, laid: laid(), outlined };
}

/** Pictures of a moment between two turns that show a side well enough to be laid with the others. */
const SHORT = 3;

/** The pictures of each way the object lay for too short a time to be a position. */
function shortRests(strays: StrayShot[]): Shot[][] {
  const rests = new Map<number, Shot[]>();
  for (const { shot, lay } of strays) if (lay !== undefined) rests.set(lay, [...(rests.get(lay) ?? []), shot]);
  return [...rests.values()].filter(({ length }) => length >= SHORT);
}

/** Pictures with where they were taken from in the room, of each position that has more than one the picture's edge does not cut. */
const inRoom = (positions: Shot[][]) => positions.map((shots) => wholeOf(shots.map((shot) => ({ shot, room: { R: shot.camera.R, t: shot.camera.t } })))).filter(({ length }) => length > 1);

/**
 * A position and all that go with it, with cameras as if the object had lain still, when it was only turned in front
 * of a phone that stayed in one spot. Null when that is not sure. Every position that has a shape is tried as the
 * start, side by side: of two of a cube, one gave the right way in eight builds of eight, and the other never did.
 */
async function layByHand(parts: Part[], positions: Shot[][], crew: Crew, log?: (line: string) => void): Promise<{ known: Part; laid: Shot[][] } | null> {
  const small = (shots: Shot[]) => shots.map((shot) => smallShot(shot, DEPTH_PIXELS));
  const starts = parts.map((known) => ({ known, others: inRoom(notUsed(positions, [known.shots])).map((look) => spread(look.length, LOOKS).map((i) => look[i].shot)) })).filter(({ others }) => others.length > 1);
  const all = await crew.all(starts.map(({ known: { shots, maps, place }, others }) => ({ kind: 'byHand', positions: { known: small(shots), maps, middle: place, others: others.map(small) } }) as const));
  // A wrong start mostly contradicts some of the others, and they are left out. So the one that brings the most together comes first.
  const together = ({ ways }: { ways: unknown[] | null }) => ways?.filter(Boolean).length ?? 0;
  const tried = starts.map((start, i) => ({ ...start, ...all[i] })).sort((a, b) => together(b) - together(a) || b.lead - a.lead);
  tried.forEach(({ known, ways, told }) => log?.(`turned by hand, from ${known.shots[0].picture} ${ways ? 'and sure of it' : 'but not surely'}: ${told}`));
  const [best] = tried;
  if (!best?.ways) return null;
  const { known, others, ways } = best;
  // Once more with the pictures as they are. The small ones are a little coarse.
  const sure = ways.flatMap((way, i) => (way ? [{ way, shots: withWay(others[i], way) }] : []));
  const placed = sure.map(({ shots }) => shots);
  const { motions } = lineUpOutlines([known.shots, ...placed], known.place, [true, ...sure.map(({ way }) => isUpright(way, known.place.up))]);
  return { known, laid: placed.map((shots, i) => withWay(shots, motions[i + 1])) };
}

/**
 * The pictures of all positions that go together, as if the object had never moved from where it lay in the first.
 * `onlyColours` are those of a position whose shape contradicts that, though it is clear how it lay: something soft that
 * was turned over. They may colour what the others do not show, and nothing else.
 */
export async function putTogether(parts: Part[], crew: Crew, onProgress: MakeOptions['onProgress'], log: (line: string) => void = () => {}): Promise<{ positions: Shot[][]; table: Table; onlyColours?: Shot[] }> {
  let soft: { positions: Shot[][]; motion: Motion } | undefined;
  const alone = (kept: Shot[], table: Table) => {
    const other = soft?.positions.find((shots) => shots[0].picture !== kept[0].picture);
    if (!soft || !other) return { positions: [kept], table };
    log(`${named(other)} only colours what ${named(kept)} does not show`);
    return { positions: [kept], table, onlyColours: withObjectMoved(other, other === soft.positions[1] ? undo(soft.motion) : soft.motion) };
  };
  const join = async (beat: (share: number) => void | Promise<void>): Promise<Joined> => {
    const joined = await joinParts(parts, beat, crew);
    if (parts.length > 1) log(`joined ${parts.map(({ shots }) => named(shots)).join(', ')}: off by ${joined.misfit.toFixed(1)}${joined.rival ? ', with a rival' : ''}, ${joined.others.length} others`);
    const proven = provenByOutlines(parts, joined);
    if (proven?.almost) soft = { positions: parts.map(({ shots }) => shots), motion: proven.almost };
    if (!proven?.log) return joined;
    log(proven.log);
    return proven.motions ? { ...joined, motions: proven.motions, rival: undefined, others: [], misfit: 0 } : { ...joined, misfit: Infinity };
  };
  let joined = await join((share) => onProgress('joining', share));
  // The print is a better proof than the shape.
  while (parts.length > 1 && !(joined.misfit <= UNFIT) && !parts.every((part) => toldByPrint(parts[0], part))) {
    log(`left out ${named(parts[joined.worst].shots)}: it fits nowhere`);
    parts = parts.filter((_, i) => i !== joined.worst);
    joined = await join(() => onProgress('joining', 1));
  }
  const sure = joined.rival ? withoutLoosePieces(parts) : parts;
  if (sure.length < parts.length) {
    log(`left out ${parts.length - sure.length}: they fit in two ways`);
    parts = sure;
    joined = await join(() => onProgress('joining', 1));
  }
  let positions = parts.map(({ shots }) => shots);
  let tables: Table[] = parts.map(({ place: { up, floor } }) => ({ up, floor }));
  if (parts.length < 2) return alone(positions[0], tables[0]);
  let sides = parts.map((p) => sideOf(p.points, p.paint, p.maps, p.place, 900, 15));
  let rough = parts.map((p) => sideOf(p.points, p.paint, p.maps, p.place, 220, 8));
  let bunches = parts.map(({ turned }) => parts.findIndex((other) => turned && other.turned?.bunch === turned.bunch)).map((first, i) => (first < 0 ? i : first));
  let borrowed = parts.map((part) => part.borrowed ?? false);
  let skins = parts.map(({ points, paint }) => ({ points, paint }));
  parts = []; // Their depths take much memory.
  const ways: LinedUp[] = [];
  for (const way of [joined.motions, joined.rival]) {
    if (way) ways.push(lineUp(positions, sides, way, tables[0], borrowed.some(Boolean)));
    await onProgress('finishing', 0.02 * (ways.length || 1));
  }
  // A carton with the same print on two sides looks best with one folded onto the other, until both are lined up exactly.
  let best = fallBack(
    ways.length > 1 && weightOf(sides, ways[1].motions).price < weightOf(sides, ways[0].motions).price ? ways[1] : ways[0],
    joined.others.map((motions) => () => lineUp(positions, sides, motions, tables[0], borrowed.some(Boolean))),
    ({ motions, middle }) => weightOf(sides, motions).misfit <= FALLEN_BACK && oddOneOut(inPlace(positions, motions), sides, motions, middle, bunches, borrowed) < 0,
    ({ motions }) => weightOf(sides, motions).price,
  );
  /** Without these positions. What is left is lined up again, because they pulled it along. */
  const leaveOut = (out: number[], motions: Motion[]) => {
    const rest = <T>(list: T[]) => list.filter((_, i) => !out.includes(i));
    [positions, sides, rough, skins, tables, bunches, borrowed] = [rest(positions), rest(sides), rest(rough), rest(skins), rest(tables), rest(bunches), rest(borrowed)];
    const others = rest(motions);
    best = lineUp(positions, sides, others.map((motion) => chain(undo(others[0]), motion)), tables[0], borrowed.some(Boolean));
  };
  for (let changes = 0; positions.length > 1; ) {
    const odd = oddOneOut(inPlace(positions, best.motions), sides, best.motions, best.middle, bunches, borrowed);
    if (odd >= 0) {
      log(`left out ${named(positions[odd])}: once lined up, it contradicts the others`);
      leaveOut([odd], best.motions);
      continue;
    }
    const given = { motions: best.motions, bunches, middle: best.middle };
    const possible = (motions: Motion[]) => outlinesAllAgree(inPlace(positions, motions), best.middle);
    const open = openAxis(best.sure, positions.length, best.middle);
    const axis = open && roundAxis(given, open, possible, (motions) => pulledIntoPlace(positions, motions, best.middle).motions);
    const turned = axis && !mirrors(sides) ? tryTurns(given, skins, axis, best.middle.reach, (motions) => weightOf(sides, motions).misfit) : null;
    const { better, unsure } = turned ?? trySides(given, rough, possible);
    if (better || unsure.length) log(`${turned ? 'round an axis' : 'on another side'} it fits ${better ? 'better' : `as well: ${unsure.join(', ')}`}`);
    if (better && changes++ < MOST_CHANGES) best = lineUp(positions, sides, better, tables[0], borrowed.some(Boolean));
    else if (better || unsure.length) leaveOut(fewest(positions, bunches, better ? bunches : unsure), best.motions);
    else break;
  }
  for (;;) {
    const settled = withDetails(positions, best);
    const near = inPlace(positions, settled);
    // Borrowed paint was laid where the print said, so it would only agree with that. What a mirror shows is not on it.
    const painted = borrowed.some(Boolean) || mirrors(sides) ? null : lineUpPaint(near, skins, settled, best.middle, best.sure, raggedness(near, best.middle));
    const motions = painted ? settled.map((motion, j) => chain(undo(painted[j]), motion)) : settled;
    const together = inPlace(positions, motions);
    await onProgress('finishing', 0.05);
    const odd = oddOneOut(together, sides, motions, best.middle, bunches, borrowed);
    if (odd < 0) return together.length > 1 ? { positions: together, table: tables[0] } : alone(together[0], tables[0]);
    log(`left out ${named(positions[odd])}: with the details lined up, it contradicts the others`);
    leaveOut([odd], motions);
  }
}

/**
 * The way that two positions surely go together by their outlines, when what
 * shows in both is too little or fits too badly to tell. Every way that was
 * found is lined up for that, because before it the right one may look bad.
 * What shows in both never tells when it mirrors the room. Without `motions`, nothing does. `almost` is how the second
 * lay to the first when only that is clear, and not that they are of one shape.
 */
function provenByOutlines(parts: Part[], { motions: likely, misfit, others, spare }: Joined): { motions?: Motion[]; almost?: Motion; log?: string } | undefined {
  if (parts.length < 2 || parts.some(({ borrowed }) => borrowed)) return undefined;
  const positions = parts.map(({ shots }) => shots);
  const { up, floor } = parts[0].place;
  const sides = parts.map((p) => sideOf(p.points, p.paint, p.maps, p.place, 900, 15));
  const untold = mirrors(sides) ? { log: 'it mirrors the room, and its outlines do not tell how it was turned' } : undefined;
  // Outlines are only compared between two. Of a mirror, those that go with nothing for sure are left out until it is two.
  if (!spare) return parts.length > 2 ? untold : undefined;
  /** It has an axis around which it fits its outlines however far it is turned. A mug seems to have one too, until its handle stands beside itself. */
  const isRound = ({ motions, middle, sure }: LinedUp) => {
    const open = openAxis(sure, positions.length, middle);
    return open !== null && roundAxis({ motions, bunches: [0, 1] }, open, (turned) => outlinesAllAgree(inPlace(positions, turned), middle), (turned) => pulledIntoPlace(positions, turned, middle).motions) !== null;
  };
  const line = (motions: Motion[]) => {
    const lined = lineUp(positions, sides, motions, { up, floor }, false);
    const placed = inPlace(positions, lined.motions);
    const { apart, within } = outlinesApart(placed[0], placed[1], lined.middle);
    const { misfit } = weightOf(sides, lined.motions);
    const { shown, shape } = judge(sides[0], sides[1], lined.motions[1]);
    const good = coloursAllow({ misfit, shape, isRound: () => isRound(lined) }) && oddOneOut(placed, sides, lined.motions, lined.middle) < 0;
    return { motions: lined.motions, apart: apart ?? Infinity, within, good, shown, shape, misfit };
  };
  const first = line(likely);
  if (!mirrors(sides) && misfit <= UNFIT && first.good && first.shown >= SHARED) return undefined;
  const ways = [likely];
  for (const way of [...others, ...spare]) if (!ways.some((known) => degreesApart(known[1].R, way[1].R) < SAME_WAY)) ways.push(way);
  const lined = [first, ...ways.slice(1).map(line)];
  // The closest may be the right one back to front, when that was not among those found.
  const closest = lined.reduce((least, way) => (way.apart < least.apart ? way : least));
  const { centre } = placeOf(inPlace(positions, closest.motions).flat(), []);
  // Half an object need not show how its box lies, but what lay on the table was often turned round on it.
  const turned = [turnAround(up, Math.PI), ...halfTurns(sides[1], closest.motions[1].R)].map((R) => line([STILL, chain(about(centre, R), closest.motions[1])]));
  const all = [...lined, ...turned];
  const proven = clearest(all, untold !== undefined, up);
  if (proven) return { motions: proven.motions, log: `its outlines prove ${proven === first ? 'it' : 'another way, once lined up'}` };
  return untold ?? { almost: almostProven(all, up, misfit <= UNFIT ? first : undefined)?.motions[1] };
}

/** The positions of the bunch with the fewest pictures, of those that are unsure. When all others are, that says as much about the first. */
function fewest(positions: Shot[][], bunches: number[], unsure: number[]): number[] {
  const size = (bunch: number) => positions.reduce((sum, shots, i) => sum + (bunches[i] === bunch ? shots.length : 0), 0);
  const doubted = new Set(bunches).size === unsure.length + 1 ? [bunches[0], ...unsure] : unsure;
  const least = doubted.reduce((best, bunch) => (size(bunch) < size(best) ? bunch : best));
  return bunches.flatMap((bunch, i) => (bunch === least ? [i] : []));
}

/** Every camera where it would have been, had the object never moved. */
const inPlace = (positions: Shot[][], motions: Motion[]) => positions.map((shots, j) => (j ? withObjectMoved(shots, undo(motions[j])) : shots));

interface LinedUp {
  motions: Motion[];
  middle: Middle;
  sure: Float64Array;
}

/**
 * Makes the fit exact, first by the outlines and then, for what those leave
 * open, by the print. When shapes are `borrowed`, they agree with whatever the
 * print told, right or not: on a bottle, a side that was 6% out of place gave it
 * two necks and still had the best score. Then only pictures are compared.
 */
export function lineUp(positions: Shot[][], sides: Side[], motions: Motion[], table: Table, borrowed: boolean): LinedUp {
  const middle = { ...placeOf(inPlace(positions, motions).flat(), []), ...table };
  const lined = pulledIntoPlace(positions, motions, middle);
  if (borrowed) return { ...lined, motions: withDetails(positions, lined) };
  const spun = spinByPrint(sides, lined.motions, middle, lined.sure);
  return spun ? pulledIntoPlace(positions, spun, middle) : lined;
}

function withDetails(positions: Shot[][], { motions, middle, sure }: LinedUp): Motion[] {
  const details = lineUpDetails(inPlace(positions, motions), middle, sure);
  return motions.map((motion, j) => chain(undo(details[j]), motion));
}

/** Moved until the outlines of all positions fit. */
function pulledIntoPlace(positions: Shot[][], motions: Motion[], middle: Middle): LinedUp {
  const { motions: more, sure } = lineUpOutlines(inPlace(positions, motions), middle);
  return { motions: motions.map((motion, j) => chain(undo(more[j]), motion)), middle, sure };
}

/** The cameras as they are when the object is moved like this first. */
const withObjectMoved = (shots: Shot[], motion: Motion) => shots.map((shot) => ({ ...shot, camera: { ...shot.camera, ...chain(shot.camera, motion) } }));

/** Features that would count for as much as what the print told, when it is no longer sure. */
const DOUBTED = 40;

/** What the print told, without what the outlines contradict. Glare on something plain may pass for print. But it may also be right and only a little off, so it is still tried. */
export function believable(positions: Shot[][], turned: Turned[]): Turned[] {
  return turned.map((one, i) => {
    const largest = turned.reduce((best, { bunch }, j) => (bunch === one.bunch && positions[j].length > positions[best].length ? j : best), i);
    if (largest === i) return one;
    const moved = withObjectMoved(positions[i], undo(chain(undo(turned[largest].toFirst), one.toFirst)));
    return outlinesRoughlyAgree(positions[largest], moved, placeOf(positions[largest], [])) ? one : { ...one, bunch: -1 - i, likely: [...(one.likely ?? []), { bunch: one.bunch, motion: STILL, matching: DOUBTED }] };
  });
}

/**
 * A position that was filmed from within fewer degrees than this says too
 * little about its shape. Someone who turns a bottle by hand hardly moves the
 * phone: that was 1 to 27 degrees, and two of six positions had no shape at
 * all. In eleven scans that went well every position had 32 or more.
 */
const NARROW = 30;

/** Its own pictures come first. The others are those that its print ties it to, with their cameras as if the object had lain like this in them too. */
export function shapedFrom(shots: Shot[], turned: Turned | undefined, positions: Shot[][], allTurned: Turned[] | undefined): Shot[] {
  if (filmedAround(shots) >= NARROW) return shots;
  const own = new Set(shots.map(({ picture }) => picture));
  return [...shots, ...positions.flatMap((others, j) => {
    const motion = own.has(others[0].picture) ? null : toldByPrint({ turned }, { turned: allTurned?.[j] });
    return motion ? withObjectMoved(others, undo(motion)) : [];
  })];
}

/**
 * Which positions have no shape to be joined by: filmed from about one spot,
 * with nothing on them that ties them to another. On a bottle two such came out
 * 1.9 deep instead of 0.75, and pulled a side that was right 28 degrees along.
 * They are left out. Laid over the finished object one by one, they went
 * anywhere on its blank back. When all are like that, they are the best there is.
 */
export function shapeless(positions: Shot[][], turned: Turned[] | undefined): boolean[] {
  const out = narrow(positions, turned);
  return out.every(Boolean) ? out.map(() => false) : out;
}

/** Which positions were filmed from about one spot, and have no print that ties them to others. */
const narrow = (positions: Shot[][], turned: Turned[] | undefined) => positions.map((shots, i) => filmedAround(shapedFrom(shots, turned?.[i], positions, turned)) < NARROW);

/** Degrees between the two pictures that see the object from the most different directions. */
function filmedAround(shots: Shot[]): number {
  const { centre } = placeOf(shots, []);
  const ways = shots.map(({ camera }) => normalize(subtract(positionOf(camera), centre)));
  const least = Math.min(...ways.flatMap((a, i) => ways.slice(i).map((b) => dot(a, b))));
  return (Math.acos(Math.max(-1, Math.min(1, least))) * 180) / Math.PI;
}

/** The rough shape of the object as it lay in each position. Positions that turn out to be the same become one. Those without any shape are left out. */
async function shapeParts(device: GPUDevice, positions: Shot[][], turned: Turned[] | undefined, points: Vec3[], crew: Crew, onProgress: (share: number) => void | Promise<void>): Promise<Part[]> {
  let parts: Part[] = [];
  let chip: Promise<unknown> = Promise.resolve();
  // While a helper makes the surface of one position, the graphics chip already measures the next.
  const shaped = async (shots: Shot[], told: Turned | undefined): Promise<Part> => {
    const from = shapedFrom(shots, told, positions, turned);
    const measuring = chip.then(() => depthsOf(device, from, points));
    chip = measuring.catch(() => {});
    const seen = await measuring;
    const [skin] = await crew.all([{ kind: 'skin', ...seen } as const]);
    return { ...skin, place: seen.place, maps: seen.maps, shots, turned: told, borrowed: from.length > shots.length };
  };
  const begun = positions.map((shots, i) => shaped(shots, turned?.[i]));
  for (const part of begun) part.catch(() => {}); // Heard of where it is waited for.
  for (let i = 0; i < positions.length; i++) {
    let part = await begun[i];
    // A larger part may match one that its pieces were too small to match, so look again after every merge.
    for (let twin: Part | undefined; (twin = part.points.count ? parts.find((other) => other.points.count && mayLieTheSame(other, part) && outlinesAgree(other.shots, part.shots, part.place) && layTheSame(other, part)) : undefined); ) {
      parts = parts.filter((other) => other !== twin);
      const { turned: known } = part.shots.length > twin.shots.length ? part : twin;
      part = await shaped([...twin.shots, ...part.shots].sort((a, b) => a.picture - b.picture), known);
    }
    parts.push(part);
    await onProgress((i + 1) / positions.length);
  }
  parts.sort((a, b) => b.shots.length - a.shots.length);
  const solid = parts.filter(({ paint }) => filmedOf(paint) >= NOTHING_THERE);
  // Something as thin as wire can slip through this rough grid, and still show in the final one.
  const largest = (solid.length ? solid : parts.slice(0, 1)).slice(0, MOST_POSITIONS);
  return largest.sort((a, b) => a.shots[0].picture - b.shots[0].picture);
}

/**
 * What to keep when the parts fit together in two ways about equally well.
 * Pieces from an object that was turned all the time each show little of it.
 * In a test scan of a can three of them were joined up to 76 degrees off, and
 * half an object is better than a wrong one. So only those of the largest bunch stay.
 */
export function withoutLoosePieces<P extends Pick<Part, 'shots' | 'turned'>>(parts: P[]): P[] {
  const sizeOf = ({ turned }: P) => parts.reduce((sum, part) => sum + (part.turned?.bunch === turned?.bunch ? part.shots.length : 0), 0);
  const largest = parts.reduce((best, part) => (sizeOf(part) > sizeOf(best) ? part : best)).turned?.bunch;
  return parts.filter(({ turned }) => !turned?.pieced || turned.bunch === largest);
}

/** False when the print told that it was turned in between. */
function mayLieTheSame(a: Part, b: Part): boolean {
  const motion = toldByPrint(a, b);
  return !motion || degreesApart(motion.R, STILL.R) < TURNED;
}

/** What the rough surface of one position is made from. */
async function depthsOf(device: GPUDevice, shots: Shot[], points: Vec3[]): Promise<Seen> {
  const place = placeOf(shots, points);
  const grid = carve(shots, place, PART_DETAIL);
  const views = shots.map((shot) => viewOf(shot, DEPTH_PIXELS));
  return { grid, place, views, maps: await measureDepths(device, views, views.map(() => 0), place, grid, PART_NEIGHBOURS) };
}

/** Compares what the surface covers in the pictures with the outlines. */
export function shareFilled({ grid: { side, cell, origin }, distance }: Solid, views: ReturnType<typeof viewOf>[]): number {
  let [covered, all] = [0, 0];
  for (let j = 0; j < views.length; j += Math.max(1, Math.floor(views.length / 8))) {
    const { camera: k, size, outline } = views[j];
    const on = new Uint8Array(size * size);
    for (let i = 0; i < distance.length; i++) {
      if (distance[i] >= 0) continue;
      const x = origin[0] + ((i % side) + 0.5) * cell;
      const y = origin[1] + ((Math.floor(i / side) % side) + 0.5) * cell;
      const z = origin[2] + (Math.floor(i / side / side) + 0.5) * cell;
      const d = k.R[6] * x + k.R[7] * y + k.R[8] * z + k.t[2];
      if (d < cell) continue; // Level with the camera or behind it, as a table may be.
      const u = Math.floor((k.f * (k.R[0] * x + k.R[1] * y + k.R[2] * z + k.t[0])) / d + k.cx);
      const v = Math.floor((k.f * (k.R[3] * x + k.R[4] * y + k.R[5] * z + k.t[1])) / d + k.cy);
      const reach = Math.ceil((cell * k.f) / d / 2);
      for (let b = Math.max(0, v - reach); b <= Math.min(size - 1, v + reach); b++) for (let a = Math.max(0, u - reach); a <= Math.min(size - 1, u + reach); a++) on[b * size + a] = 1;
    }
    outline.forEach((value, q) => {
      if (value < 128) return;
      all++;
      covered += on[q];
    });
  }
  return all ? covered / all : 0;
}
