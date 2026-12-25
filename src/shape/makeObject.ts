// From cut-out pictures with known cameras to the finished object.

import { ScanProblem } from '../problems';
import { endBehind } from './back';
import { oddOneOut, outlinesAgree, outlinesAllAgree, outlinesRoughlyAgree } from './check';
import type { Crew } from './crew';
import { lineUpDetails } from './details';
import { measureDepths, type DepthMap } from './depth';
import { sideOf, spread, type Middle, type Side } from './fit';
import { fillGaps } from './gaps';
import { carve } from './grid';
import { fallBack, joinParts, layTheSame, misfitOf, toldByPrint, type Part } from './join';
import { paint, type Paint } from './paint';
import { placeOf, type Place } from './place';
import { viewOf, type Shot } from './shot';
import { roundAxis, tryTurns, trySides } from './rivals';
import { openAxis, spinByPrint } from './spin';
import { grow, joinDepths, pointsOn, type Solid } from './surface';
import { lineUpOutlines } from './touching';
import { gist, moments, newlyShown } from './strays';
import { layTiles, type Placed } from './tiles';
import type { Turned } from './turned';
import { largestUnseen } from './unseen';
import { chain, degreesApart, percentile, STILL, undo, type Motion, type Vec3 } from './vec';

export interface MakeOptions {
  /** Cubes a side of the space the final surface is worked out in. */
  detail: number;
  /** Largest pictures the colours are taken from. */
  colourPixels: number;
  /** Shares out what can be done side by side. */
  crew: Crew;
  /** For each position, how the object was turned, if its print told. */
  turned?: Turned[];
  /** Pictures that belong to no position, because the object lay like that for too short a time. */
  strays?: StrayShot[];
  log?(line: string): void;
  /** `share` runs from 0 to 1. Awaited, so the caller can stop the work here. */
  onProgress(step: MakeStep, share: number): void | Promise<void>;
}
/** `room` is where the camera was in the room, if that is known. */
export interface StrayShot { shot: Shot; room?: Motion }
export type MakeStep = 'shaping' | 'joining' | 'finishing';

export interface Made extends Placed {
  /** Pictures left out, because their position did not fit onto the others. */
  leftOut: number;
  /** None of these pictures shows a large part of the surface, besides what the object stands on. */
  open: boolean;
  /** The largest area that no picture shows, as a share of the surface. */
  unseen: number;
  /** Ways the object lay. */
  positions: number;
  /** The camera of every picture used, in filming order, as if the object had never moved. */
  cameras: (Motion & { picture: number })[];
  /** Share of the outlines that the surface fills. Low for wire baskets and the like, which have no solid surface. */
  filled: number;
}

/** Pictures this large are enough to measure depth from. */
const DEPTH_PIXELS = 192;
/** For the rough shape of one position. */
const PART_DETAIL = 80;
const [PART_NEIGHBOURS, NEIGHBOURS] = [4, 5];
/**
 * A position that does not fit is left out: a side missing looks better than
 * two sides smeared over each other. See Joined for what is usual.
 */
const UNFIT = 10;
/** Likewise for a way that is tried because the best one contradicts the outlines, once lined up. The right one for a real carton had 10.8, and the wrong ones 21 and more. */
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
  const { detail, colourPixels, crew, onProgress } = options;
  const all = positions.flat().length;
  let table: Table;
  if (positions.length > 1) {
    const parts = await shapeParts(device, positions, options.turned && believable(positions, options.turned), points, (share) => onProgress('shaping', share));
    ({ positions, table } = await putTogether(parts, crew, onProgress));
  } else table = placeOf(positions[0], points);
  let leftOut = all - positions.flat().length;
  let lay = positions.length;
  if (options.strays?.length) {
    const { found, lost } = await placeStrays(device, positions.flat(), table, options.strays, options);
    positions = [...positions, ...found];
    leftOut += lost;
    lay += moments(found.map(([shot]) => shot)).length;
  }
  const groups = positions.flatMap((shots, group) => shots.map(() => group));
  const shots = positions.flat();
  const place = { ...placeOf(shots, []), up: table.up, floor: table.floor };
  const grid = carve(shots, place, detail);
  await onProgress('finishing', 0.25);
  const views = shots.map((shot) => viewOf(shot, DEPTH_PIXELS));
  // The surface lies right at the edge of what the outlines allow. Without a cube more, depth can only be wrong to the inside.
  let maps: DepthMap[] = await measureDepths(device, views, groups, place, { ...grid, allowed: grow(grid.allowed, detail, 1) }, NEIGHBOURS);
  await onProgress('finishing', 0.4);
  const solid: Solid = joinDepths(maps, place, grid);
  maps = [];
  await onProgress('finishing', 0.6);
  // A straw makes the cubes larger, so there are more splats in each, and the print stays as fine as without it.
  const stretch = percentile(shots.map((shot) => shot.stretch), OFTEN);
  const finer = Math.round(FINER * stretch);
  let surface = pointsOn(solid, finer);
  const step = grid.cell / finer;
  let colours = paint(surface, shots.map((shot) => viewOf(shot, Math.min(Math.round(colourPixels * stretch), shot.size))), step);
  if (filmedOf(colours) < NOTHING_THERE) throw nothingSolid();
  ({ points: surface, paint: colours } = endBehind(solid, surface, colours, shots.map(({ camera }) => camera), place, finer));
  await onProgress('finishing', 0.9);
  const unseen = largestUnseen(surface, colours.filmed, step);
  const open = fillGaps(surface, colours, place, step) > OPEN;
  const placed = layTiles(surface, colours, solid, step, place.up, place.reach);
  return { ...placed, leftOut, open, unseen, positions: lay, cameras: shots.map(({ picture, camera: { R, t } }) => ({ picture, R, t })), filled: shareFilled(solid, views) };
}

const filmedOf = ({ filmed }: Paint) => filmed.reduce((sum, v) => sum + v, 0);

/** What the object stands on, as in Place. */
type Table = Pick<Place, 'up' | 'floor'>;

/** Pictures of the known object that are enough to lay others over it, the most that are laid over it, and their size. */
const [KNOWN_BY, MOST_STRAYS, STRAY_PIXELS] = [40, 24, 128];
/** Pictures that show less than this share of the surface for the first time are not worth the risk. */
const NEW = 0.03;
/** Pixels from the edge of the picture. */
const CUT_OFF = 2;

/** Pictures of moments between the positions, each as a position of its own, if they show something new. `lost` counts those that do not fit. */
async function placeStrays(device: GPUDevice, shots: Shot[], table: Table, strays: StrayShot[], { crew, log }: Pick<MakeOptions, 'crew' | 'log'>): Promise<{ found: Shot[][]; lost: number }> {
  const some = spread(shots.length, KNOWN_BY).map((i) => shots[i]);
  const middle = { ...placeOf(some, []), ...table };
  const { points, paint: colours } = await shapeOf(device, some, middle);
  const known = { points, paint: colours, middle };
  const whole = strays.filter(({ shot: { box, edge } }) => box.left > edge.left + CUT_OFF && box.top > edge.top + CUT_OFF && box.right < edge.right - CUT_OFF && box.bottom < edge.bottom - CUT_OFF);
  const chosen = spread(whole.length, MOST_STRAYS).map((i) => whole[i]);
  const strayed = chosen.map(({ shot, room }) => ({ picture: shot.picture, view: viewOf(shot, STRAY_PIXELS), room }));
  const laid = (await crew.all(moments(strayed).map((some) => ({ kind: 'lay', known: gist(known), strays: some }) as const))).flat();
  const found = chosen.flatMap(({ shot }, i): Shot[][] => {
    const way = laid[i];
    const fresh = way ? newlyShown(known, way.pose) : 0;
    let lined: Shot | undefined;
    if (way && fresh > NEW) {
      const there = { ...shot, camera: { ...shot.camera, ...way.pose } };
      const { motions } = lineUpOutlines([some, [there]], middle);
      lined = { ...there, camera: { ...there.camera, ...chain(there.camera, motions[1]) } };
    }
    const used = lined && outlinesAgree(some, [lined], middle);
    log?.(`picture ${shot.picture} ${way ? `fits the object, off by ${way.misfit.toFixed(2)} and ahead by ${way.lead.toFixed(2)}, with ${(fresh * 100).toFixed(1)}% new` : 'fits nowhere for sure'}${used ? ': used' : ''}`);
    return lined && used ? [[lined]] : [];
  });
  return { found, lost: laid.filter((way) => !way).length };
}

/** The pictures of all positions that go together, as if the object had never moved from where it lay in the first. */
export async function putTogether(parts: Part[], crew: Crew, onProgress: MakeOptions['onProgress']): Promise<{ positions: Shot[][]; table: Table }> {
  let joined = await joinParts(parts, (share) => onProgress('joining', share), crew);
  // The print is a better proof than the shape.
  while (parts.length > 1 && !(joined.misfit <= UNFIT) && !parts.every((part) => toldByPrint(parts[0], part))) {
    parts = parts.filter((_, i) => i !== joined.worst);
    joined = await joinParts(parts, () => onProgress('joining', 1), crew);
  }
  const sure = joined.rival ? withoutLoosePieces(parts) : parts;
  if (sure.length < parts.length) {
    parts = sure;
    joined = await joinParts(parts, () => onProgress('joining', 1), crew);
  }
  let positions = parts.map(({ shots }) => shots);
  let tables: Table[] = parts.map(({ place: { up, floor } }) => ({ up, floor }));
  if (parts.length < 2) return { positions, table: tables[0] };
  let sides = parts.map((p) => sideOf(p.points, p.paint, p.maps, p.place, 900, 15));
  let rough = parts.map((p) => sideOf(p.points, p.paint, p.maps, p.place, 220, 8));
  let bunches = parts.map(({ turned }) => parts.findIndex((other) => turned && other.turned?.bunch === turned.bunch)).map((first, i) => (first < 0 ? i : first));
  let skins = parts.map(({ points, paint }) => ({ points, paint }));
  parts = []; // Their depths take much memory.
  const ways: LinedUp[] = [];
  for (const way of [joined.motions, joined.rival]) {
    if (way) ways.push(lineUp(positions, sides, way, tables[0]));
    await onProgress('finishing', 0.08 * (ways.length || 1));
  }
  // A carton with the same print on two sides looks best with one folded onto the other. The outlines then tell that it is wrong, but not what is right.
  let best = fallBack(
    ways.length > 1 && misfitOf(sides, ways[1].motions) < misfitOf(sides, ways[0].motions) ? ways[1] : ways[0],
    joined.others.map((motions) => () => lineUp(positions, sides, motions, tables[0])),
    ({ motions, middle }) => misfitOf(sides, motions) <= FALLEN_BACK && oddOneOut(inPlace(positions, motions), sides, motions, middle) < 0,
  );
  /** Without these positions. What is left is lined up again, because they pulled it along. */
  const leaveOut = (out: number[], motions: Motion[]) => {
    const rest = <T>(list: T[]) => list.filter((_, i) => !out.includes(i));
    [positions, sides, rough, skins, tables, bunches] = [rest(positions), rest(sides), rest(rough), rest(skins), rest(tables), rest(bunches)];
    const others = rest(motions);
    best = lineUp(positions, sides, others.map((motion) => chain(undo(others[0]), motion)), tables[0]);
  };
  for (let changes = 0; positions.length > 1; ) {
    const odd = oddOneOut(inPlace(positions, best.motions), sides, best.motions, best.middle);
    if (odd >= 0) {
      leaveOut([odd], best.motions);
      continue;
    }
    const given = { motions: best.motions, bunches, middle: best.middle };
    const possible = (motions: Motion[]) => outlinesAllAgree(inPlace(positions, motions), best.middle);
    const open = openAxis(best.sure, positions.length, best.middle);
    const axis = open && roundAxis(given, open, possible, (motions) => pulledIntoPlace(positions, motions, best.middle).motions);
    const { better, unsure } = axis ? tryTurns(given, skins, axis, best.middle.reach) : trySides(given, rough, possible);
    if (better && changes++ < MOST_CHANGES) best = lineUp(positions, sides, better, tables[0]);
    else if (better || unsure.length) leaveOut(fewest(positions, bunches, better ? bunches : unsure), best.motions);
    else break;
  }
  for (;;) {
    const details = lineUpDetails(inPlace(positions, best.motions), best.middle, best.sure);
    const motions = best.motions.map((motion, j) => chain(undo(details[j]), motion));
    const together = inPlace(positions, motions);
    await onProgress('finishing', 0.2);
    const odd = oddOneOut(together, sides, motions, best.middle);
    if (odd < 0) return { positions: together, table: tables[0] };
    leaveOut([odd], motions);
  }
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

/** Makes the fit exact, first by the outlines and then, for what those leave open, by the print. */
function lineUp(positions: Shot[][], sides: Side[], motions: Motion[], table: Table): LinedUp {
  const middle = { ...placeOf(inPlace(positions, motions).flat(), []), ...table };
  const lined = pulledIntoPlace(positions, motions, middle);
  const spun = spinByPrint(sides, lined.motions, middle, lined.sure);
  return spun ? pulledIntoPlace(positions, spun, middle) : lined;
}

/** Moved until the outlines of all positions fit. */
function pulledIntoPlace(positions: Shot[][], motions: Motion[], middle: Middle): LinedUp {
  const { motions: more, sure } = lineUpOutlines(inPlace(positions, motions), middle);
  return { motions: motions.map((motion, j) => chain(undo(more[j]), motion)), middle, sure };
}

/** The cameras as they are when the object is moved like this first. */
const withObjectMoved = (shots: Shot[], motion: Motion) => shots.map((shot) => ({ ...shot, camera: { ...shot.camera, ...chain(shot.camera, motion) } }));

const nothingSolid = () => new ScanProblem('No solid shape came out of these pictures. Scan again, closer to the object and all around it.');

/** What the print told, without what the outlines contradict. Glare on something plain may pass for print. */
export function believable(positions: Shot[][], turned: Turned[]): Turned[] {
  return turned.map((one, i) => {
    const largest = turned.reduce((best, { bunch }, j) => (bunch === one.bunch && positions[j].length > positions[best].length ? j : best), i);
    if (largest === i) return one;
    const moved = withObjectMoved(positions[i], undo(chain(undo(turned[largest].toFirst), one.toFirst)));
    return outlinesRoughlyAgree(positions[largest], moved, placeOf(positions[largest], [])) ? one : { ...one, bunch: -1 - i };
  });
}

/** The rough shape of the object as it lay in each position. Positions that turn out to be the same become one. Those without any shape are left out. */
async function shapeParts(device: GPUDevice, positions: Shot[][], turned: Turned[] | undefined, points: Vec3[], onProgress: (share: number) => void | Promise<void>): Promise<Part[]> {
  let parts: Part[] = [];
  for (let i = 0; i < positions.length; i++) {
    let part: Part = { ...(await shapePart(device, positions[i], points)), turned: turned?.[i] };
    // A larger part may match one that its pieces were too small to match, so look again after every merge.
    for (let twin: Part | undefined; (twin = part.points.count ? parts.find((other) => other.points.count && mayLieTheSame(other, part) && outlinesAgree(other.shots, part.shots, part.place) && layTheSame(other, part)) : undefined); ) {
      parts = parts.filter((other) => other !== twin);
      const { turned: known } = part.shots.length > twin.shots.length ? part : twin;
      part = { ...(await shapePart(device, [...twin.shots, ...part.shots].sort((a, b) => a.picture - b.picture), points)), turned: known };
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

const shapePart = (device: GPUDevice, shots: Shot[], points: Vec3[]): Promise<Part> => shapeOf(device, shots, placeOf(shots, points));

async function shapeOf(device: GPUDevice, shots: Shot[], place: Place): Promise<Part> {
  const grid = carve(shots, place, PART_DETAIL);
  const views = shots.map((shot) => viewOf(shot, DEPTH_PIXELS));
  const maps = await measureDepths(device, views, views.map(() => 0), place, grid, PART_NEIGHBOURS);
  const surface = pointsOn(joinDepths(maps, place, grid, false), 1);
  return { shots, place, points: surface, paint: paint(surface, views, grid.cell), maps };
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
