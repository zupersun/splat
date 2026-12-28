import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import type { FilmMore } from '../build/BuildScreen';
import { handedOver } from '../build/handover';
import { clearRestarts, lastBuilding, leftOnPurpose, noteBuilding, restartPending, takeRestart } from '../build/restart';
import { WorkingPage } from '../build/WorkingPage';
import { checkSupport } from '../build/support';
import type { Tap } from '../cutout/cutOutObject';
import type { LiveOutlines } from '../cutout/liveOutlines';
import { fetchWhole } from '../cutout/files';
import { fetchModel, Outliner, type Pick } from '../cutout/outliner';
import { OTHER_TAB, takeTurn } from '../oneTab';
import { phoneLog } from '../phoneLog';
import { DownloadProblem } from '../problems';
import { tidyScans } from '../store/lastScans';
import { ScanStore } from '../store/scanStore';
import { fetchParts, Tools, type Arrival } from '../tools';
import { diedWhileFilming } from './filmingDied';
import type { Doubt } from './doubt';
import { cameraErrorMessage, guide, PICK_TEXT, saysItEnds, whatNow, type Hint, type PickHint } from './guidance';
import { Dots } from './dots';
import { Highlight } from './highlight';
import type { Progress, Say } from './coverage';
import { MIN_FRAMES } from './limits';
import { askForMotion } from './motion';
import { offersFor, type Offer } from './offers';
import { useSteady } from './steady';
import './scan.css';
import { tapPlace } from './tapPlace';
import { ScanSession, type EndReason, type PauseReason } from './scanSession';

// The solver and the 3D library are large, so they load only once there is something to build.
const loadBuildScreen = () => import('../build/BuildScreen');
const BuildScreen = lazy(loadBuildScreen);
const tools = new Tools({ parts: async () => { await fetchParts(fetchWhole); await loadBuildScreen(); }, model: fetchModel });

type Phase =
  /** `busy` when another tab is at work. */
  | { name: 'intro'; problem?: string; offers?: Offer[]; busy?: boolean }
  /** Loaded again in the middle of a build. */
  | { name: 'resuming' }
  | { name: 'starting' }
  | { name: 'aiming'; problem?: string }
  /** A still of what was tapped, with the picked object lit up. */
  | { name: 'picking'; hint: PickHint; tap: Tap; now?: Pick }
  | { name: 'scanning'; frames: number; hint: Hint; doubt?: Doubt | null; progress?: Progress; knowsDirection?: boolean }
  | { name: 'paused'; reason: PauseReason; frames: number; problem?: string }
  | { name: 'saving' }
  | { name: 'build'; store: ScanStore; scanId: number } & BuildExtras;

/** `problem` says why nothing more could be filmed. `failure` is how the build failed before that. */
type BuildExtras = { note?: string; problem?: string; failure?: FilmMore['failure']; live?: LiveOutlines };

/** A scan that is on the phone already, to go on filming. */
interface Earlier {
  id: number;
  pictures: number;
  /** With this, the person comes from its build, and goes back there when nothing comes of filming. */
  build?: FilmMore;
}

/** What the page says while it still expects more. */
const EARLY: Say[] = ['start', 'flat', 'missing', 'turning', 'hold', 'settle'];
const START = whatNow({ say: 'start', missing: [], isGuess: false }, 0);
const NO_DIRECTION = 'The motion sensor is off, so the guide is less exact';
const END_NOTES: Partial<Record<EndReason, string>> = {
  full: 'Nothing new came into view, so the scan stopped by itself.',
  cut: 'That is as many pictures as a phone can work with, so the scan stopped before every side was filmed.',
  storage: 'This phone ran out of space for pictures. These were saved.',
};

const TOO_FEW: Record<EndReason, string | undefined> = {
  dropped: undefined,
  done: 'That scan was too short. Keep going around the object, or turning it, until the bar is full.',
  full: undefined,
  cut: undefined,
  interrupted: 'The camera stopped, because this page was out of view. Start again.',
  changed: 'The camera changed the size of its pictures. Start again.',
  storage: 'The pictures could not be saved. Free some space on this phone, delete what is kept here, or leave private browsing.',
  gone: 'This scan was deleted in another tab, so it cannot go on. Scan in one tab at a time.',
};
const PAUSED: Record<PauseReason, string> = {
  interrupted: 'The camera stopped, because this page was out of view or something else used it.',
  changed: 'The camera changed the size of its pictures.',
};

/** A tap waits this long for an answer. */
const ANSWER_WAIT_MS = 15_000;

/** The stop button comes where "Scan this" was, and a double tap there must not end the scan. */
const DOUBLE_TAP_MS = 600;

const NO_TOOLS = 'A part of this page did not arrive, so nothing can be scanned yet. Check your connection, then load the page again.';
const NO_STORAGE =
  'This browser would not let the page keep pictures. Close other tabs that have this page open, or leave private browsing, then try again.';

export function ScanPage() {
  const video = useRef<HTMLVideoElement>(null);
  const session = useRef<ScanSession | null>(null);
  const store = useRef<Promise<ScanStore> | null>(null);
  const [outliner] = useState(() => new Outliner());
  /** The outline model is left out after the phone ran out of memory with it. The build then does everything afterwards. */
  const withModel = useRef(true);
  /** Counts what the person has done, because an answer to an earlier tap may come after they moved on. */
  const turn = useRef(0);
  const filmingSince = useRef(0);
  /** What is being filmed on. Undefined for a new scan. */
  const earlier = useRef<Earlier>(undefined);
  /** Set while this tab films, so that no other tab does. */
  const leaveTurn = useRef<(() => void) | null>(null);
  const still = useRef<HTMLCanvasElement>(null);
  const light = useRef<HTMLCanvasElement>(null);
  const lit = useRef<HTMLCanvasElement>(null);
  /** Lights up what is done, while filming. */
  const dots = useRef<Dots>(undefined);
  /** How far the outline model has arrived, 0 to 1. */
  const [arrived, setArrived] = useState(0);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  /** The screen that the page before this one was showing, in the middle of a build. */
  const [before] = useState(() => (restartPending() ? handedOver() : undefined));
  const [arrival, setArrival] = useState<Arrival>('arriving');
  const [phase, setPhase] = useState<Phase>(() => ({ name: restartPending() ? 'resuming' : 'intro' }));

  const openStore = () =>
    (store.current ??= ScanStore.open().catch((error) => {
      store.current = null; // So the next tap tries again.
      throw error;
    }));

  const endTurn = () => {
    leaveTurn.current?.();
    leaveTurn.current = null;
  };

  /** The scans on this phone. Null while another tab may be changing them. */
  const findScans = async () => {
    const leave = await takeTurn();
    if (!leave) return null;
    try {
      const db = await openStore();
      const kept = await tidyScans(db, MIN_FRAMES);
      // Whoever closed or reloaded the page did not run out of memory.
      const left = leftOnPurpose();
      let died = false;
      for (const { id, progress } of kept) {
        if (progress.attempts > 0 && left) await db.saveProgress(id, { attempts: --progress.attempts });
        died ||= progress.attempts > 0;
      }
      return { kept, died };
    } finally {
      leave();
    }
  };

  const introFor = (found: Awaited<ReturnType<typeof findScans>>): { problem?: string; offers?: Offer[]; busy?: boolean } => {
    if (!found) return { problem: OTHER_TAB, busy: true };
    const offers = offersFor(found.kept);
    if (found.died) return { offers, problem: 'Your last object was not finished. The pictures are safe, and the next try uses less memory.' };
    return { offers, problem: offers.some(({ does }) => does === 'film') ? 'Your last scan was not finished. The pictures are safe.' : undefined };
  };

  /** Back to the first screen, which offers what is on the phone. */
  const toIntro = async (problem?: string) => {
    outliner.close();
    setPhase({ name: 'intro', problem });
    const found = await findScans().then(introFor, () => ({}) as ReturnType<typeof introFor>);
    setPhase((now) => (now.name === 'intro' ? { name: 'intro', ...found, problem: problem ?? found.problem } : now));
  };

  // The other tab may be done by the time the person is back here.
  const busy = phase.name === 'intro' && phase.busy;
  useEffect(() => {
    if (!busy) return;
    const look = () => { if (!document.hidden) void toIntro(); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [busy]);

  useEffect(() => {
    tools.fetch();
    return tools.watch(setArrival);
  }, []);

  useEffect(() => {
    setHighlight(new Highlight(still.current!, light.current!));
    return () => outliner.close();
  }, []);

  useEffect(() => {
    let current = true;
    const update = (change: ReturnType<typeof introFor>) =>
      current && setPhase((now) => (now.name === 'intro' ? { ...now, ...change, problem: change.problem ?? now.problem } : now));

    void checkSupport().then((problem) => problem && update({ problem }));
    (async () => {
      const found = await findScans();
      if (!current) return;
      const scan = found?.kept.find(({ id }) => id === lastBuilding()) ?? found?.kept[0];
      if (scan && takeRestart()) {
        setPhase({ name: 'build', store: await openStore(), scanId: scan.id });
        return;
      }
      if (found) clearRestarts();
      setPhase((now) => (now.name === 'resuming' ? { name: 'intro' } : now));
      update(introFor(found));
    })()
      .catch(() => {}) // Without storage there is simply no earlier scan to offer.
      .finally(() => current && setPhase((now) => (now.name === 'resuming' ? { name: 'intro' } : now)));
    return () => {
      current = false;
      session.current?.finish();
    };
  }, []);

  const build = async (scanId: number, extras: BuildExtras = {}) => {
    noteBuilding(scanId);
    setPhase({ name: 'build', store: await openStore(), scanId, ...extras });
  };

  const remove = async (scanId: number) => {
    const leave = await takeTurn();
    if (!leave) return void toIntro(OTHER_TAB);
    const problem = await openStore()
      .then((db) => db.remove([scanId]))
      .then(() => undefined, () => 'It could not be deleted. Close other tabs that have this page open, then try again.');
    leave();
    void toIntro(problem);
  };

  const take = ({ id, does, pictures }: Offer) => void (does === 'open' ? build(id) : does === 'film' ? start({ id, pictures }) : remove(id));

  /** What becomes of a scan that has ended. */
  const settle = async (reason: EndReason, id: number | undefined, frames: number, live?: LiveOutlines) => {
    const db = await openStore();
    const { current } = earlier;
    // An earlier scan may have ended again before its pictures were counted. It must not be deleted for that.
    const pictures = id === undefined ? 0 : await db.countFrames(id).catch(() => Math.max(frames, current?.pictures ?? 0));
    if (id !== undefined && reason !== 'gone' && pictures >= MIN_FRAMES) {
      if (!current?.build || pictures > current.pictures) void build(id, { note: END_NOTES[reason], live });
      else void build(id, { problem: reason === 'done' ? undefined : TOO_FEW[reason], failure: current.build.failure, live });
      // There is one to build now, so older ones that never were can go.
      await tidyScans(db, MIN_FRAMES).catch(() => {});
      return endTurn();
    }
    live?.stop();
    if (id !== undefined) await db.remove([id]).catch(() => {}); // Then it is offered again.
    endTurn();
    void toIntro(id === undefined && reason === 'done' ? undefined : TOO_FEW[reason]);
  };

  /** Nothing can be filmed, so back to where the person came from. */
  const giveUp = (problem: string) => {
    endTurn();
    const { current } = earlier;
    void (current?.build ? build(current.id, { problem, failure: current.build.failure }) : toIntro(problem));
  };

  /** Starts a new scan, or goes on filming an earlier one. */
  const start = async (more?: Earlier) => {
    earlier.current = more;
    setPhase({ name: 'starting' });
    clearRestarts();
    await askForMotion();
    // Before the camera, so nobody scans for a minute only to find out it was for nothing.
    const unsupported = await checkSupport();
    if (unsupported) return giveUp(unsupported);
    // It may still save something, and uses the outline model and the graphics chip.
    await more?.build?.stopped;
    leaveTurn.current ??= await takeTurn();
    if (!leaveTurn.current) {
      if (more?.build) return void build(more.id); // That says so.
      setPhase({ name: 'intro', problem: OTHER_TAB, busy: true });
      return;
    }
    let db: ScanStore;
    try {
      db = await openStore();
    } catch {
      return giveUp(NO_STORAGE);
    }
    withModel.current = !diedWhileFilming();
    outliner.keepOpen = true;
    const asked = performance.now();
    setArrived(0);
    outliner.onLoading = setArrived;
    if (withModel.current) {
      outliner.open().then(
        () => phoneLog(`the outline model is open, after ${secondsSince(asked)}`),
        (error) => phoneLog('the outline model did not open:', String(error)),
      );
    } else phoneLog('filming without the outline model, because the page died with it');
    try {
      const camera = more && (await db.scans()).find(({ id }) => id === more.id)?.camera;
      if (more && !camera) {
        endTurn();
        return void toIntro(TOO_FEW.gone);
      }
      session.current = await ScanSession.start(video.current!, db, {
        onProgress: (frames, progress, knowsDirection) => setPhase((now) => (now.name === 'scanning' ? { ...now, frames, progress, knowsDirection } : now)),
        onHint: (hint) => setPhase((now) => (now.name === 'scanning' ? { ...now, hint } : now)),
        onOutline: (_, outline) => highlight?.show(outline, false),
        onDoubt: (doubt) => setPhase((now) => (now.name === 'scanning' ? { ...now, doubt } : now)),
        onDrift: (moved) => highlight?.move(moved),
        onTurned: (turned) => {
          highlight?.turn(turned);
          dots.current?.turn(turned);
        },
        onPause: (reason, frames) => {
          highlight?.clear();
          // It may pause before it has read the earlier pictures.
          setPhase({ name: 'paused', reason, frames: Math.max(frames, more?.pictures ?? 0) });
        },
        onEnd: (reason, id, frames, live) => {
          session.current = null;
          turn.current++;
          highlight?.clear();
          void settle(reason, id, frames, live);
        },
      }, camera);
      if (!more) return setPhase({ name: 'aiming' });
      showFilming(more.pictures);
      void session.current.goOn(more.id, withModel.current ? outliner : undefined);
    } catch (error) {
      giveUp(cameraErrorMessage(error));
    }
  };

  const resume = async (paused: Extract<Phase, { name: 'paused' }>) => {
    setPhase({ name: 'starting' });
    try {
      if (await session.current!.resume()) showFilming(paused.frames);
    } catch (error) {
      setPhase({ ...paused, problem: cameraErrorMessage(error) });
    }
  };

  const showFilming = (frames: number) => {
    filmingSince.current = performance.now();
    setPhase({ name: 'scanning', frames, hint: 'good' });
  };

  const finish = (reason?: 'dropped') => {
    if (performance.now() - filmingSince.current < DOUBLE_TAP_MS) return;
    setPhase({ name: 'saving' });
    session.current?.finish(reason);
  };

  /** Where the still was tapped, in shares of its width and height. From the keyboard there is no place, so the middle has to do. */
  /** `live` when the camera's own picture was tapped, which always fills the screen. */
  const placeOf = (event: MouseEvent, live = false) => {
    if (event.detail === 0) return { x: 0.5, y: 0.5 };
    return tapPlace(event.clientX, event.clientY, video.current!.getBoundingClientRect(), live ? { ...highlight!.shown, fills: true } : highlight!.shown);
  };

  const film = (tap: Tap) => {
    turn.current++;
    highlight?.clear();
    showFilming(0);
    void session.current?.begin(tap, withModel.current ? outliner : undefined);
  };

  /** Lights up what was tapped. When that cannot be done, the person may film all the same: the build finds the object later. */
  const pick = async (event: MouseEvent) => {
    const image = session.current?.still();
    if (!image) return;
    highlight?.freeze(image.canvas, image.turned);
    const place = placeOf(event, true);
    const tap: Tap = { picture: 0, ...place, at: Date.now() };
    if (!withModel.current) return film(tap);
    const mine = ++turn.current;
    setPhase({ name: 'picking', hint: 'loading', tap });
    const tapped = performance.now();
    try {
      const shot = await session.current!.stillShot();
      await outliner.open();
      if (turn.current !== mine) return;
      setPhase({ name: 'picking', hint: 'looking', tap });
      const found = await within(outliner.pick(shot, place), ANSWER_WAIT_MS);
      if (turn.current !== mine) return;
      phoneLog(`tapped ${found ? 'an object' : 'nothing'}, after ${secondsSince(tapped)}`);
      if (!found) {
        highlight?.clear();
        setPhase({ name: 'aiming', problem: 'Nothing stood out there. Tap the middle of the object.' });
        return;
      }
      highlight?.show(found.outline, true);
      setPhase({ name: 'picking', hint: 'found', tap, now: found });
    } catch (error) {
      phoneLog('the object could not be lit up:', String(error));
      // The first screen says so. Nothing is filmed yet, so nothing is lost.
      if (error instanceof DownloadProblem && turn.current === mine) {
        tools.fail(error);
        return void session.current?.finish();
      }
      if (turn.current === mine) setPhase({ name: 'picking', hint: 'unavailable', tap });
    }
  };

  /** Another tap in the still: adds a part, takes one off, or picks something else. */
  const correct = async (event: MouseEvent, tap: Tap, now: Pick) => {
    const place = placeOf(event);
    const mine = ++turn.current;
    setPhase({ name: 'picking', hint: 'looking', tap, now });
    try {
      const shot = await session.current!.stillShot();
      const found = await within(outliner.pick(shot, place, now.object), ANSWER_WAIT_MS);
      if (turn.current !== mine) return;
      if (found) highlight?.show(found.outline, true);
      setPhase({ name: 'picking', hint: found ? 'found' : 'refused', tap, now: found ?? now });
    } catch (error) {
      phoneLog('a correcting tap failed:', String(error));
      if (turn.current === mine) setPhase({ name: 'picking', hint: 'refused', tap, now });
    }
  };

  const isFilming = phase.name === 'scanning';
  useEffect(() => {
    const { current: filming } = session;
    if (!isFilming || !filming) return;
    const drawn = (dots.current = new Dots(lit.current!, filming.pictureSize, () => filming.lit, (isLit) => highlight?.fade(isLit)));
    drawn.turn(highlight!.shown.turned);
    return () => {
      drawn.stop();
      highlight?.fade(false);
      dots.current = undefined;
    };
  }, [isFilming]);

  const guidance = useSteady(phase.name === 'scanning' ? guideText(phase, earlier.current) : undefined);
  useEffect(() => session.current?.reads(saysItEnds(guidance) ? guidance : undefined), [guidance]);
  /** Somebody came from a build to film more, and has not yet. */
  const isNothingNew = (frames: number) => earlier.current?.build !== undefined && frames <= earlier.current.pictures;

  const live = phase.name === 'aiming' || phase.name === 'picking' || phase.name === 'scanning';
  return (
    <main className="stage">
      {/* Faded rather than removed while idle: iOS may refuse to play a video that is not laid out. */}
      <video ref={video} className={live ? 'camera' : 'camera idle'} muted playsInline />
      <div className="over">
        <canvas ref={still} className="camera" />
        <canvas ref={light} className="camera" />
        <canvas ref={lit} className="camera" aria-hidden="true" />
      </div>

      {phase.name === 'intro' && (
        <section className="page">
          <h1>Scan something</h1>
          {phase.problem && <p role="alert">{phase.problem}</p>}
          {arrival === 'missing' && <p role="alert">{NO_TOOLS}</p>}
          <ul>
            <li>Point the camera at the object and tap it.</li>
            <li>Move around it slowly, all the way if you can. Keep all of it in view.</li>
            <li>To get the other sides, turn it or lay it on its side, take your hand away, and film around it again.</li>
            <li>The scan stops by itself when it has seen every side it can.</li>
          </ul>
          {arrival === 'missing' ? (
            <button className="button primary" onClick={() => location.reload()}>
              Load the page again
            </button>
          ) : (
            <button className="button primary" disabled={arrival === 'arriving'} onClick={() => void start()}>
              {arrival === 'arriving' ? 'Getting ready…' : 'Start scanning'}
            </button>
          )}
          {phase.offers?.map((offer) =>
            offer.does === 'delete' ? (
              <DeleteButton key={offer.label} label={offer.label} onDelete={() => take(offer)} />
            ) : (
              <button key={offer.label} className="button" disabled={arrival !== 'here'} onClick={() => take(offer)}>
                {offer.label}
              </button>
            ),
          )}
        </section>
      )}

      {phase.name === 'resuming' && before && <WorkingPage {...before} />}
      {((phase.name === 'resuming' && !before) || phase.name === 'starting' || phase.name === 'saving') && (
        <p className="page" role="status">
          {{ resuming: 'Building your object…', starting: 'Starting the camera…', saving: 'Saving…' }[phase.name]}
        </p>
      )}

      {phase.name === 'aiming' && (
        <>
          <button className="aim" aria-label="Scan what is in the middle of the picture" onClick={(event) => void pick(event)} />
          <p className="hint" role="status">
            {phase.problem ?? 'Tap what you want to scan'}
          </p>
          <div className="scan-controls">
            <button className="button" onClick={() => session.current?.finish()}>
              Cancel
            </button>
          </div>
        </>
      )}

      {phase.name === 'picking' && (
        <>
          <button
            className="aim"
            aria-label="Correct what is lit up"
            disabled={!phase.now || phase.hint === 'looking'}
            onClick={(event) => void correct(event, phase.tap, phase.now!)}
          />
          <p className="hint" role="status">
            {PICK_TEXT[phase.hint]}
            {phase.hint === 'loading' && ` (${Math.round(arrived * 100)}%)`}
          </p>
          <div className="scan-controls">
            <div className="buttons">
              <button
                className="button"
                onClick={() => {
                  turn.current++;
                  highlight?.clear();
                  setPhase({ name: 'aiming' });
                }}
              >
                Something else
              </button>
              {phase.now ? (
                // Not while a correcting tap is being looked at, or that correction would be lost.
                <button className="button primary" disabled={phase.hint === 'looking'} onClick={() => film(tapOf(phase.now!))}>
                  Scan this
                </button>
              ) : (
                phase.hint !== 'looking' && (
                  <button className="button" onClick={() => film(phase.tap)}>
                    {phase.hint === 'loading' ? 'Film without waiting' : 'Film it anyway'}
                  </button>
                )
              )}
            </div>
          </div>
        </>
      )}

      {phase.name === 'scanning' && (
        <>
          <p className="hint" role="status">
            {guidance}
          </p>
          <div className="shutter-bar">
            {phase.frames < MIN_FRAMES ? (
              <DeleteButton label="Stop" className="shutter stop" onDelete={() => finish('dropped')} />
            ) : (
              <button className="shutter" onClick={() => finish()}>
                {isNothingNew(phase.frames) ? 'Back' : EARLY.includes(phase.progress?.say ?? 'start') ? 'Finish early' : 'Finish'}
              </button>
            )}
          </div>
        </>
      )}

      {phase.name === 'paused' && (
        <section className="page">
          <h1>The scan is paused</h1>
          <p>{PAUSED[phase.reason]} What you have filmed is kept.</p>
          {phase.problem ? <p role="alert">{phase.problem}</p> : <p>Point the phone at the object as before, and continue.</p>}
          <button className="button primary" onClick={() => void resume(phase)}>
            Continue
          </button>
          {phase.frames >= MIN_FRAMES ? (
            <button className="button" onClick={() => finish()}>
              {isNothingNew(phase.frames) ? 'Back' : 'Finish'}
            </button>
          ) : (
            <DeleteButton label="Stop and delete this scan" onDelete={() => finish('dropped')} />
          )}
        </section>
      )}

      {phase.name === 'build' && (
        <Suspense fallback={before ? <WorkingPage {...before} /> : <p className="page">Loading…</p>}>
          <BuildScreen store={phase.store} scanId={phase.scanId} outliner={outliner} live={phase.live} note={phase.note} problem={phase.problem} failure={phase.failure} onFilmMore={(more) => void start({ id: phase.scanId, pictures: more.pictures, build: more })} onScanAgain={() => void start()} onLeave={() => void toIntro()} />
        </Suspense>
      )}
    </main>
  );
}

function guideText({ hint, doubt, progress, frames, knowsDirection }: Extract<Phase, { name: 'scanning' }>, earlier?: Earlier): string {
  const text = guide(hint, doubt ?? null, progress ?? (earlier && { say: 'more', missing: [], isGuess: false }), frames, earlier?.build?.lack);
  return knowsDirection === false && text === START ? `${text} (${NO_DIRECTION})` : text;
}

const secondsSince = (time: number) => ((performance.now() - time) / 1000).toFixed(1);

const tapOf = ({ object }: Pick): Tap => ({ picture: 0, ...object.kept.added[0], at: Date.now(), object });

/** Fails when the work takes longer than this. */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Took longer than ${ms / 1000} seconds`)), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** It cannot be undone, so it takes two taps. */
function DeleteButton({ label, onDelete, className = 'button quiet' }: { label: string; onDelete(): void; className?: string }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(timer);
  }, [sure]);
  return (
    <button className={className} onClick={sure ? onDelete : () => setSure(true)}>
      {sure ? 'Tap again to delete it for good' : label}
    </button>
  );
}
