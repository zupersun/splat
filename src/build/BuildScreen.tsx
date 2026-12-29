import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Lack } from '../capture/guidance';
import { hasRoom, MAX_FRAMES } from '../capture/limits';
import { upFrom } from '../capture/motion';
import type { Outline, Tap } from '../cutout/cutOutObject';
import type { LiveOutlines } from '../cutout/liveOutlines';
import type { Outliner, Pick } from '../cutout/outliner';
import { keepAwake } from '../keepAwake';
import { OTHER_TAB, takeTurn } from '../oneTab';
import { phoneLog, testingOnPhone } from '../phoneLog';
import { DownloadProblem, ScanProblem } from '../problems';
import type { SolvedObject } from '../shape/fromScan';
import type { BuildProgress, CapturedFrame, ScanStore } from '../store/scanStore';
import { SaveAndShare } from '../share/SaveAndShare';
import { SplatViewer } from '../viewer/SplatViewer';
import { buildScan, NOTHING_THERE, type BuiltSplat } from './buildScan';
import { ChooseObject, type ShownPicture } from './ChooseObject';
import { clearHandover, handedOver, handOver } from './handover';
import type { BuildStep } from './overallProgress';
import { PicturesButton } from './PicturesButton';
import { clearRestarts, freshPage, noteLeaving, restartCount, restartPage, restartPending } from './restart';
import { BUILD_VERSION, isCurrent, outlinesOf } from './version';
import type { RoughShape } from './Gathering';
import type { Working } from './WorkingPage';

interface Chosen {
  tap: Tap;
  picture: ShownPicture;
  outline?: Outline;
}

/** `canGoBack` when there is an earlier object that is still there. */
export type State =
  | { name: 'opening' }
  | { name: 'choosing'; problem?: string; canGoBack: boolean }
  | { name: 'working'; fraction: number; step: BuildStep; light: boolean; chosen?: Chosen; shape?: RoughShape; canGoBack: boolean }
  | { name: 'done'; splat: BuiltSplat; kept: boolean; canGoBack: boolean }
  | { name: 'failed'; message: string; canRetry: boolean; canGoBack: boolean };

/** Picking another object, while whatever was going on goes on. */
interface Choosing {
  picture: number;
  /** What is picked now. */
  now?: Chosen;
  problem?: string;
  looking?: boolean;
}
/** A new tap, and what it picked. */
interface NewTap extends Pick {
  tap: Tap;
}

export interface FilmMore {
  /** How many there are now. */
  pictures: number;
  /** What the object lacks, as far as that is known. */
  lack?: Lack;
  /** Settles when the build has stopped, after this screen is gone. */
  stopped: Promise<void>;
  /** How the build failed. */
  failure?: State;
}

interface Props {
  store: ScanStore;
  scanId: number;
  outliner: Outliner;
  /** Outlines that were being made while filming. */
  live?: LiveOutlines;
  /** Why nothing more could be filmed. */
  problem?: string;
  /** How the last build failed, when there are no other pictures since. The next one would fail in the same way. */
  failure?: State;
  /** Call from a tap. */
  onFilmMore(more: FilmMore): void;
  onScanAgain(): void;
  /** How far the build is, for the screen in front of this one. Null when there is something else to see. */
  onWorking(working: Working | null): void;
  /** To the first screen, which offers whatever else is on the phone. */
  onLeave(): void;
}

const GONE = 'The pictures of this scan are gone. They were deleted in another tab.';
const FULL = `No more can be filmed for this object. It has nearly as many pictures as a phone can work with, which is ${MAX_FRAMES}.`;
const NO_TOOLS = 'Some of the tools for building did not download. Check your connection, then try again. Your pictures are safe.';

export default function BuildScreen({ store, scanId, outliner, live, problem: notFilmed, failure, onFilmMore, onScanAgain, onWorking, onLeave }: Props) {
  const [state, setState] = useState<State>({ name: 'opening' });
  /** What to build, if anything. A new plan ends the last run. */
  const [plan, setPlan] = useState<{ newTap?: NewTap; back?: boolean; failure?: State }>({ failure });
  const [choosing, setChoosing] = useState<Choosing | null>(null);
  const [pictures, setPictures] = useState<ShownPicture[]>([]);
  /** How many pictures the scan has. Undefined while that is not known, or another tab may be changing it. */
  const [count, setCount] = useState<number>();
  /** Settles when the last run has stopped. Until then it may still save. */
  const lastRun = useRef<Promise<void>>(Promise.resolve());
  const unsaved = useRef<Unsaved>({ splat: null });
  /** Counts what the person has done, because an answer to an earlier tap may come after they moved on. */
  const turn = useRef(0);
  /** Something is open that a reload of the page would take away. */
  const isBusy = useRef(false);
  isBusy.current = choosing !== null;
  /** Read from storage once, however often the object is picked again. */
  const reading = useRef<Promise<CapturedFrame[]> | null>(null);
  const readFrames = useCallback(
    () =>
      (reading.current ??= store.frames(scanId).then((frames) => {
        setPictures(frames);
        return frames;
      }).catch((error) => {
        reading.current = null; // So the next try reads them again.
        throw error;
      })),
    [store, scanId],
  );

  useEffect(() => {
    const abort = new AbortController();
    const show = (next: State) => {
      if (!abort.signal.aborted) setState(next);
    };
    const run = async () => {
      if (abort.signal.aborted) return;
      const leaveTurn = await takeTurn();
      if (!leaveTurn) return show({ name: 'failed', message: OTHER_TAB, canRetry: true, canGoBack: false });
      try {
        setCount(await store.countFrames(scanId));
        if (plan.failure) {
          closeTools(outliner, live);
          return show(plan.failure);
        }
        if (plan.back) await goBack(store, scanId);
        const work: Work = { store, scanId, outliner, live, readFrames, unsaved: unsaved.current, signal: abort.signal, mayReload: () => !isBusy.current && navigator.onLine, show };
        await build(work, plan.newTap);
      } finally {
        leaveTurn();
      }
    };
    const release = keepAwake();
    show({ name: 'opening' });
    lastRun.current = lastRun.current.then(run).catch((error) => {
      phoneLog('the build screen failed:', String(error));
      show({ name: 'failed', message: 'Your scan could not be opened.', canRetry: true, canGoBack: false });
    });
    void lastRun.current.finally(release);
    return () => abort.abort();
  }, [store, scanId, plan]);

  /** Whatever was still being looked at no longer matters. */
  const moveOn = () => {
    turn.current++;
    setChoosing(null);
  };
  const scanAgain = () => {
    moveOn();
    live?.stop(); // Or its pictures get in between those of the new scan.
    onScanAgain();
  };
  /** Undefined when there is nothing to add to, or no room. */
  const filmMore = count && hasRoom(count) ? (lack?: Lack) => {
    moveOn();
    live?.stop();
    onFilmMore({ pictures: count, lack, stopped: lastRun.current, failure: state.name === 'failed' || state.name === 'choosing' ? state : undefined });
  } : undefined;
  const isFull = count !== undefined && count > 0 && !filmMore;
  useEffect(() => () => void turn.current++, []);

  const buildFrom = (tap: Tap, pick: Pick) => {
    live?.stop();
    setChoosing(null);
    setPlan({ newTap: { ...pick, tap: { ...tap, object: pick.object, at: Date.now() } } });
  };
  const toLast = () => {
    moveOn();
    setPlan({ back: true });
  };

  const openChoice = async (problem?: string) => {
    moveOn();
    const frames = await readFrames();
    if (!frames.length) return setState({ name: 'failed', message: GONE, canRetry: false, canGoBack: false });
    const { tap } = await store.progress(scanId);
    const outline = tap && (await store.outlines(scanId, outlinesOf(tap)))[tap.picture];
    // Near the middle of a scan the object is usually in view, and no hand is.
    setChoosing({ picture: tap?.object ? tap.picture : frames.length >> 1, problem, now: tap && { tap, outline, picture: frames[tap.picture] } });
  };
  const choose = async ({ picture, now }: Choosing, place: { x: number; y: number }) => {
    setChoosing({ picture, now, looking: true });
    const mine = ++turn.current;
    try {
      const tap = { picture, ...place };
      const answer = await pick(outliner, { index: picture, picture: pictures[picture] }, place, now?.tap);
      if (turn.current !== mine) return;
      if (answer) buildFrom(tap, answer);
      else setChoosing({ picture, now, problem: NOTHING_THERE });
    } catch (error) {
      phoneLog('choosing failed:', String(error));
      if (turn.current !== mine) return;
      setChoosing({ picture, now, problem: error instanceof DownloadProblem ? NO_TOOLS : 'That did not work. Try again.' });
    }
  };

  const problem = state.name === 'choosing' ? state.problem : undefined;
  const mustChoose = state.name === 'choosing';
  useEffect(() => {
    if (mustChoose) void openChoice(problem);
  }, [mustChoose, problem]);

  // Before the browser draws, or whatever comes next would show for a moment.
  useLayoutEffect(() => {
    if (state.name === 'working' && !choosing) onWorking({ fraction: state.fraction, shape: state.shape });
    else if (state.name !== 'opening' || choosing) onWorking(null);
  }, [state, choosing]);

  if (choosing) {
    return (
      <ChooseObject
        pictures={pictures}
        picture={choosing.picture}
        outline={choosing.now?.tap.picture === choosing.picture ? choosing.now.outline : undefined}
        problem={choosing.problem}
        looking={choosing.looking}
        onPicture={(picture) => setChoosing({ ...choosing, picture, problem: undefined })}
        onChoose={(place) => void choose(choosing, place)}
        onBack={state.name !== 'choosing' ? moveOn : state.canGoBack ? toLast : undefined}
        onFilmMore={mustChoose && choosing.now?.tap.object && filmMore ? () => filmMore('object') : undefined}
        onScanAgain={scanAgain}
      />
    );
  }

  if (state.name === 'working') return null;
  if (state.name === 'opening' || state.name === 'choosing') {
    return (
      <p className="page" role="status">
        Opening your scan…
      </p>
    );
  }

  if (state.name === 'failed') {
    return (
      <section className="page">
        <h1>That did not work</h1>
        <p role="alert">{state.message}</p>
        {notFilmed && <p role="alert">{notFilmed}</p>}
        {isFull && <p>{FULL}</p>}
        {state.canRetry && (
          <button className="button primary" onClick={() => setPlan({})}>
            Try again
          </button>
        )}
        {filmMore && (
          <button className={state.canRetry ? 'button' : 'button primary'} onClick={() => filmMore('object')}>
            Film more
          </button>
        )}
        {state.canGoBack && (
          <button className="button" onClick={toLast}>
            Back to the last object
          </button>
        )}
        <button className={state.canRetry || filmMore ? 'button' : 'button primary'} onClick={scanAgain}>
          Scan again
        </button>
        <button className="button" onClick={onLeave}>
          Back to the start
        </button>
        {testingOnPhone && <PicturesButton className="button" store={store} scanId={scanId} />}
      </section>
    );
  }

  const { bytes, view, stats } = state.splat;
  const canAdd = state.kept && filmMore !== undefined;
  return (
    <>
      <SplatViewer name="object.spz" bytes={bytes} view={view} />
      <footer className="bar bottom">
        {notFilmed && <p className="stats" role="alert">{notFilmed}</p>}
        {state.canGoBack && <p className="stats">This came out worse than your last object. You can go back to that.</p>}
        {stats.missing === 'side' && <p className="stats">A side is missing, because some of your pictures did not fit onto the rest.{canAdd && ' Film that side again, and slowly on the way to it.'}</p>}
        {stats.missing === 'unfilmed' && <p className="stats">One side was never filmed, so it is closed with a plain colour.{canAdd && ' Film more to add it.'}</p>}
        {stats.missing === 'back' && <p className="stats">This looks flat, so only the side you filmed most is shown.</p>}
        {!state.kept && <p className="stats">This phone has no space to keep it or to add pictures to it, so it is gone when you scan again or close this page.</p>}
        {state.kept && isFull && <p className="stats">{FULL}</p>}
        {stats.gaps && <p className="stats">Very thin or see-through parts are missing.</p>}
        <p className="stats">
          {stats.used} of {stats.pictures} pictures used · {stats.missing === 'side' ? 'a side left out' : stats.positions === 1 ? 'not turned' : `lay ${stats.positions} ways`} ·{' '}
          {stats.splats.toLocaleString()} splats · {Math.round(stats.seconds)} s{stats.light && ' · light'}
        </p>
        {canAdd && <button onClick={() => filmMore(stats.missing ?? undefined)}>Film more</button>}
        {state.canGoBack && <button onClick={toLast}>Back to the last object</button>}
        <SaveAndShare file={{ name: 'object.spz', bytes, view }} />
        <button onClick={() => void openChoice()}>Wrong object?</button>
        <button onClick={scanAgain}>Scan again</button>
        {testingOnPhone && <PicturesButton store={store} scanId={scanId} />}
      </footer>
    </>
  );
}

/** What a tap picks: a part more or less of the object, or another one. */
async function pick(outliner: Outliner, { index, picture }: { index: number; picture: ShownPicture }, place: { x: number; y: number }, now: Tap | undefined): Promise<Pick | null> {
  const object = now?.picture === index ? now.object : undefined;
  const release = outliner.hold();
  try {
    await outliner.open();
    const answer = await outliner.pick({ index, picture: picture.image, up: picture.turn && upFrom(picture.turn) }, place, object);
    // The pictures are next.
    if (answer) outliner.keepOpen = true;
    return answer;
  } finally {
    release();
  }
}

/** They were made ready to film more, but nothing was filmed. */
function closeTools(outliner: Outliner, live?: LiveOutlines): void {
  live?.stop();
  outliner.keepOpen = false;
}

/** The finished object, when the phone had no room to keep it. */
export type Unsaved = { splat: BuiltSplat | null };

/** With more pictures of the same thing, this should not happen. Then the person decides. */
const cameOutWorse = ({ stats }: BuiltSplat, { stats: before }: BuiltSplat): boolean => useful(stats, before) < useful(before, stats) || (stats.missing !== null && !before.missing);
/** Objects from before version 31 do not say how many were spared. */
const useful = ({ used, spared }: BuiltSplat['stats'], other: BuiltSplat['stats']) => used + (other.spared === undefined ? 0 : (spared ?? 0));

/** The last finished object takes its place again. */
export async function goBack(store: ScanStore, scanId: number): Promise<void> {
  const { before } = await store.progress(scanId);
  if (before) await store.saveProgress(scanId, { ...before, attempts: 0, solved: undefined, before: undefined, asIs: await store.countFrames(scanId) });
}

export interface Work {
  store: ScanStore;
  scanId: number;
  outliner: Outliner;
  live?: LiveOutlines;
  readFrames(): Promise<CapturedFrame[]>;
  unsaved: Unsaved;
  signal: AbortSignal;
  /** Whether loading the page again would not take anything away from the person. */
  mayReload(): boolean;
  show(state: State): void;
}

/**
 * Builds the scan, or carries on where the last try stopped. After a new tap it
 * starts from the pictures and what was found in them. The object that was there
 * before stays, for the person to go back to, until the new one is saved.
 */
export async function build({ store, scanId, outliner, live, readFrames, unsaved, signal, mayReload, show }: Work, newTap?: NewTap): Promise<void> {
  // React's development mode mounts twice. The first run is cancelled before it touches anything.
  await Promise.resolve();
  if (signal.aborted) return;
  // A phone that cannot store any more should still show the object it made.
  const save = (change: Partial<BuildProgress>) =>
    store.saveProgress(scanId, change).then(() => true, (error) => {
      phoneLog('could not save progress:', String(error));
      return false;
    });
  if (!unsaved.splat && !(await store.has(scanId))) return show({ name: 'failed', message: GONE, canRetry: false, canGoBack: false });
  const saved = await store.progress(scanId);
  const { result, version } = saved;
  if (!newTap && isCurrent(saved, await store.countFrames(scanId))) {
    closeTools(outliner, live);
    return show({ name: 'done', splat: result as BuiltSplat, kept: true, canGoBack: saved.before !== undefined });
  }
  const before = result ? { tap: saved.tap, version, result } : saved.before;
  const canGoBack = before !== undefined || (newTap !== undefined && unsaved.splat !== null);
  const tap = newTap?.tap ?? saved.tap;
  if (!tap) return show({ name: 'choosing', canGoBack: false });
  const earlier: BuildProgress = version === BUILD_VERSION && !newTap ? saved : { attempts: 0 };
  if (unsaved.splat && !newTap) return show({ name: 'done', splat: unsaved.splat, kept: false, canGoBack: before !== undefined });
  const { attempts } = earlier;
  /** What a finished object took says nothing about this one. */
  const spent = result ? 0 : (earlier.seconds ?? 0);
  const solved = earlier.solved as SolvedObject | undefined;
  const handed = handedOver();
  clearHandover();
  // Written down first: if the phone kills the page, the next try knows to use less memory.
  await save({ version: BUILD_VERSION, attempts: attempts + 1, seconds: spent, tap, solved, result: undefined, before, asIs: undefined });
  const over = new AbortController();
  noteLeaving(over.signal);

  try {
    const frames = await readFrames();
    if (!frames.length) return show({ name: 'failed', message: GONE, canRetry: false, canGoBack: false });
    // The tap of an older scan says no time.
    const mine = live && live.tap.at === tap.at && live.tap.picture === tap.picture ? live : undefined;
    const of = outlinesOf(tap);
    const outlines = solved ? [] : await store.outlines(scanId, of).catch(() => []);
    if (newTap) {
      outlines[tap.picture] = newTap.outline;
      await store.saveOutline(scanId, tap.picture, of, newTap.outline).catch(() => {}); // The next build needs it as well.
    }
    const sightings = solved ? [] : await store.sightings(scanId).catch(() => []);
    const count = (all: unknown[]) => all.filter((one) => one).length;
    phoneLog('build starts', { scanId, attempts, pictures: frames.length, outlines: Math.max(count(outlines), count(mine?.outlines ?? [])), sightings: count(sightings), solved: !!solved });

    const mask = solved?.outlines[tap.picture];
    const outline = mask ? { ...mask, confidence: 1, around: null } : (mine?.outlines[tap.picture] ?? outlines[tap.picture]);
    const chosen: Chosen = { tap, picture: frames[tap.picture], outline: outline?.mask ? outline : undefined };
    let lastStep: BuildStep | undefined;
    const working: Extract<State, { name: 'working' }> = { name: 'working', fraction: handed?.fraction ?? 0, step: handed?.step ?? 'loading', light: attempts > 0, chosen, canGoBack };
    const update = (change: Partial<typeof working>) => show({ ...Object.assign(working, change) });
    update({});
    const started = performance.now();
    const splat = await buildScan(frames, {
      tap,
      outliner,
      live: mine,
      level: Math.max(attempts, restartCount()),
      saved: { outlines, sightings, solved, seconds: spent },
      scanId,
      signal,
      onShape: (points, up) => update({ shape: { points, up } }),
      onProgress(fraction, step) {
        if (step !== lastStep) phoneLog('step:', step);
        lastStep = step;
        update({ fraction, step });
      },
      onPicked({ object, outline: found }) {
        tap.object = object;
        void save({ tap });
        update({ chosen: { ...working.chosen!, outline: found } });
      },
      onOutline(picture, found) {
        void store.saveOutline(scanId, picture, of, found).catch(() => {}); // Then it is made again if it has to be.
        if (picture === tap.picture && found.mask && !working.chosen!.outline) update({ chosen: { ...working.chosen!, outline: found } });
      },
      onSolved: async (done) => void (await save({ solved: done })),
      async onNeedsFreshPage() {
        if (!mayReload()) return;
        const ready = working.step !== 'following' || count(await store.outlines(scanId, of).catch(() => [])) === frames.length;
        // Nothing has gone wrong so far, so the next page may use as much memory as this one.
        if (!ready || !(await save({ attempts, seconds: spent + (performance.now() - started) / 1000 }))) return;
        phoneLog('loading the page afresh');
        handOver({ fraction: working.fraction, step: working.step, light: working.light });
        await freshPage(signal);
        if (!signal.aborted && restartPending()) await new Promise(() => {}); // The page is about to go.
      },
    });
    const isWorse = before !== undefined && before.tap?.at === tap.at && cameOutWorse(splat, before.result as BuiltSplat);
    const last = { attempts: 0, result: splat, before: isWorse ? before : undefined };
    // This object takes the place of the last one, sooner when there is no room for both.
    let kept = await save(last);
    if ((await store.removeOthers(scanId).catch(() => false)) && !kept) kept = await save(last);
    unsaved.splat = kept ? null : splat;
    outliner.keepOpen = false; // The viewer needs the memory more. A tap that is still being looked at may finish.
    clearRestarts();
    phoneLog('build finished', splat.stats);
    show({ name: 'done', splat, kept, canGoBack: isWorse });
  } catch (error) {
    // None of these says anything about memory.
    if (signal.aborted || error instanceof ScanProblem || error instanceof DownloadProblem) await save({ attempts });
    if (signal.aborted) return;
    phoneLog('build failed:', String(error));
    console.error(error);
    if (error instanceof ScanProblem) {
      clearRestarts();
      show(error.retap ? { name: 'choosing', problem: error.message, canGoBack } : { name: 'failed', message: error.message, canRetry: false, canGoBack });
      return;
    }
    if (error instanceof DownloadProblem) return show({ name: 'failed', message: NO_TOOLS, canRetry: true, canGoBack });
    if (await restartPage()) return;
    clearRestarts();
    show({ name: 'failed', message: 'Something went wrong while building. Your pictures are safe, and the next try uses less memory.', canRetry: true, canGoBack });
  } finally {
    over.abort();
  }
}
