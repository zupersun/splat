import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Lower, Pill, Waiting } from '../capture/Lower';
import { upFrom } from '../capture/motion';
import type { Outline, Tap } from '../cutout/cutOutObject';
import type { LiveOutlines } from '../cutout/liveOutlines';
import type { Outliner, Pick } from '../cutout/outliner';
import { keepAwake } from '../device/keepAwake';
import { HomeMark } from '../site/Mark';
import { OTHER_TAB, takeTurn } from '../device/oneTab';
import { phoneLog, testingOnPhone } from '../phoneLog';
import { DownloadProblem, ScanProblem } from '../problems';
import type { SolvedObject } from '../shape/fromScan';
import type { BuildProgress, CapturedFrame, ScanStore } from '../store/scanStore';
import { tally } from '../tally';
import { isApple } from '../share/apple';
import { Save } from '../share/Save';
import { SplatViewer } from '../viewer/SplatViewer';
import { buildScan, NOTHING_THERE, type BuiltSplat } from './buildScan';
import { ChooseObject, type ShownPicture } from './ChooseObject';
import { clearHandover, handedOver, handOver } from './handover';
import type { BuildStep } from './overallProgress';
import { PicturesButton } from './PicturesButton';
import { clearRestarts, freshPage, noteLeaving, restartCount, restartPage, restartPending } from './restart';
import { BUILD_VERSION, isCurrent, outlinesOf } from './version';
import { Gathering, type RoughShape } from './Gathering';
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

interface Props {
  store: ScanStore;
  scanId: number;
  outliner: Outliner;
  /** Outlines that were being made while filming. */
  live?: LiveOutlines;
  /** How the last build failed, when the next one should not start by itself. */
  failure?: State;
  /** Call from a tap. */
  onScanAgain(): void;
  onHome(): void;
  /** How far the build is, for the screen in front of this one. Null when there is something else to see. */
  onWorking(working: Working | null): void;
}

const GONE = 'The pictures of this scan are gone. They were deleted in another tab.';
const NO_TOOLS = 'Some of the tools for building did not download. Check your connection, then try again. Your pictures are safe.';

export default function BuildScreen({ store, scanId, outliner, live, failure, onScanAgain, onHome, onWorking }: Props) {
  const [state, setState] = useState<State>({ name: 'opening' });
  /** What to build, if anything. A new plan ends the last run. */
  const [plan, setPlan] = useState<{ newTap?: NewTap; back?: boolean; failure?: State }>({ failure });
  const [choosing, setChoosing] = useState<Choosing | null>(null);
  const [pictures, setPictures] = useState<ShownPicture[]>([]);
  /** The finished object is on the screen. */
  const [isOpen, setIsOpen] = useState(false);
  /** Somebody is touching it. */
  const [isHeld, setIsHeld] = useState(false);
  const [notSaved, setNotSaved] = useState(false);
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

  // There is an older object that did come out, so that one is shown. Once: if it cannot be, this says what is wrong.
  const wentBack = useRef(false);
  const goesBack = state.name === 'failed' && state.canGoBack && !wentBack.current;
  useEffect(() => {
    if (!goesBack) return;
    wentBack.current = true;
    toLast();
  }, [goesBack]);

  // Before the browser draws, or whatever comes next would show for a moment.
  const isDone = state.name === 'done';
  useLayoutEffect(() => {
    if (!isDone) setIsOpen(false);
  }, [isDone]);
  useLayoutEffect(() => {
    // The dots stay until the object is there to take their place.
    if (isDone && !isOpen && !choosing) return;
    if (state.name === 'working' && !choosing) onWorking({ fraction: state.fraction, shape: state.shape });
    else if (state.name !== 'opening' || choosing) onWorking(null);
  }, [state, choosing, isOpen]);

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
        onScanAgain={scanAgain}
      />
    );
  }

  if (state.name === 'working' || goesBack) return null;
  if (state.name === 'opening' || state.name === 'choosing') return <Lower><Waiting /></Lower>;

  const newScan = (isMain: boolean) => <Pill isMain={isMain} onClick={scanAgain}>New scan</Pill>;
  const forTesting = testingOnPhone && <PicturesButton className="for-testing" store={store} scanId={scanId} />;
  if (state.name === 'failed') {
    return (
      <>
        <div className="gathering">
          <Gathering progress={0} apart="lost" />
        </div>
        <Lower {...inShort(state)}>
          {newScan(!state.canRetry)}
          {state.canRetry && <Pill isMain onClick={() => setPlan({})}>Try again</Pill>}
        </Lower>
        <HomeMark onHome={onHome} />
        {forTesting}
      </>
    );
  }

  const { bytes, view, reflections } = state.splat;
  const words = notSaved ? { title: 'That didn’t work', more: 'Try saving it again' } : {};
  return (
    <>
      <SplatViewer name="object.spz" bytes={bytes} view={view} reflections={reflections} onBlack onOpened={() => setIsOpen(true)} onHold={setIsHeld} />
      <div className="around" data-held={isHeld || undefined}>
        {isOpen ? (
          <Lower {...words}>
            {newScan(!isApple())}
            <Save key={scanId} file={{ name: 'object.spz', bytes, view }} onProblem={setNotSaved} />
          </Lower>
        ) : (
          <Lower><Waiting /></Lower>
        )}
        {isOpen && <HomeMark onHome={onHome} />}
        {isOpen && forTesting}
      </div>
    </>
  );
}

/** What went wrong, for the two short lines above the buttons. */
function inShort({ message, canRetry }: { message: string; canRetry: boolean }): { title: string; more: string } {
  switch (message) {
    case OTHER_TAB:
      return { title: 'Open in another tab', more: 'Go on there, or close that tab' };
    case GONE:
      return { title: 'This scan was deleted', more: 'It was deleted in another tab' };
    case NO_TOOLS:
      return { title: 'No connection', more: 'Check your signal and try again' };
    default:
      return { title: 'That didn’t work', more: canRetry ? 'Your scan is safe' : 'Move slowly, with some of the room in view' };
  }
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
  await save({ version: BUILD_VERSION, isFilming: undefined, attempts: attempts + 1, seconds: spent, tap, solved, result: undefined, before, asIs: undefined });
  if (saved.isFilming) tally('scans'); // Its first build, just as the line above ends the filming.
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
        if (!mayReload() || store.isHolding(scanId)) return;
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
    const last = { attempts: 0, isFilming: undefined, result: splat, before: isWorse ? before : undefined };
    let kept = await save(last);
    // This object takes the place of the last one, sooner when there is no room for both.
    if (!kept && (await store.removeOthers(scanId).catch(() => false))) kept = await save(last);
    // Without this, a browser may delete it when the phone runs short of space or nobody comes back for a while.
    if (kept) void navigator.storage?.persist?.().catch(() => {});
    // Listed before anybody can start another scan, which must stay.
    const earlier = await store.others(scanId).catch(() => []);
    unsaved.splat = kept ? null : splat;
    outliner.keepOpen = false; // The viewer needs the memory more. A tap that is still being looked at may finish.
    clearRestarts();
    if (!before) tally('objects'); // And not when it was only corrected, or made again.
    phoneLog('build finished', splat.stats);
    over.abort(); // Whoever leaves now loses nothing.
    show({ name: 'done', splat, kept, canGoBack: isWorse });
    // A scan is some hundred megabytes, and nobody has to wait until a phone has deleted them.
    await store.remove(earlier).catch(() => {}); // Then they go after the next object.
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
    if (!store.isHolding(scanId) && (await restartPage())) return;
    clearRestarts();
    show({ name: 'failed', message: 'Something went wrong while building. Your pictures are safe, and the next try uses less memory.', canRetry: true, canGoBack });
  } finally {
    over.abort();
  }
}
