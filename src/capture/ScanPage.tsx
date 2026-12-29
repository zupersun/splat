import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { FilmMore } from '../build/BuildScreen';
import { handedOver } from '../build/handover';
import { clearRestarts, lastBuilding, leftOnPurpose, noteBuilding, restartPending, takeRestart } from '../build/restart';
import { Gathering } from '../build/Gathering';
import { WorkingPage, type Working } from '../build/WorkingPage';
import { checkSupport } from '../build/support';
import type { Tap } from '../cutout/cutOutObject';
import type { LiveOutlines } from '../cutout/liveOutlines';
import { Outliner, type Outline, type Pick } from '../cutout/outliner';
import { OTHER_TAB, takeTurn } from '../oneTab';
import { wayOut } from '../outside';
import { phoneLog } from '../phoneLog';
import { DownloadProblem } from '../problems';
import { tidyScans } from '../store/lastScans';
import { ScanStore } from '../store/scanStore';
import { loadBuildScreen, tools } from '../scanTools';
import type { Arrival } from '../tools';
import { diedWhileFilming } from './filmingDied';
import type { Doubt } from './doubt';
import { cameraProblem, guide, GUIDE_TEXT, isBlurred, isTrouble, shareFilmed, type Guidance, type Hint, type PickHint, type Problem } from './guidance';
import { Dots } from './dots';
import { Highlight } from './highlight';
import type { Say } from './coverage';
import { Close, Line, Lower, Pill, Sign, Waiting } from './Lower';
import { WayOut } from './WayOut';
import { MIN_FRAMES } from './limits';
import { askForMotion } from './motion';
import { offersFor, type Offer } from './offers';
import type { Sight } from './sight';
import { useSteady } from './steady';
import './scan.css';
import { tapPlace } from './tapPlace';
import { ScanSession, type EndReason } from './scanSession';

const BuildScreen = lazy(loadBuildScreen);

type Phase =
  /** `busy` when another tab is at work. */
  | { name: 'intro'; problem?: string; offers?: Offer[]; busy?: boolean }
  /** Loaded again in the middle of a build, or on the way from or to the home page. Nothing shows. */
  | { name: 'resuming' }
  /** With `waitsFor`, parts of the page were still on their way, and the dots show until there is a camera. */
  | { name: 'starting'; waitsFor?: 'parts' | 'camera' }
  | { name: 'no-camera'; problem: Problem }
  | { name: 'aiming'; isNothingThere?: boolean }
  /** A still of what was tapped, with the picked object lit up. */
  | { name: 'picking'; hint: PickHint; tap: Tap; now?: Pick; isSlow?: boolean }
  /** `isLeaving` while the person is asked whether they want to. */
  | { name: 'scanning'; hint: Hint; doubt: Doubt | null; sight: Sight; say: Say; isLeaving?: boolean }
  | { name: 'paused'; problem?: Problem; isLeaving?: boolean }
  | { name: 'saving'; isDropped: boolean }
  | { name: 'build'; store: ScanStore; scanId: number } & BuildExtras;

/** `problem` says why nothing more could be filmed. `failure` is how the build failed before that. */
type BuildExtras = { problem?: string; failure?: FilmMore['failure']; live?: LiveOutlines };

/** A scan that is on the phone already, to go on filming. */
interface Earlier {
  id: number;
  pictures: number;
  /** With this, the person comes from its build, and goes back there when nothing comes of filming. */
  build?: FilmMore;
}

const TOO_FEW: Partial<Record<EndReason, string>> = {
  done: 'That scan was too short. Keep going around the object until Done lights up.',
  interrupted: 'The camera stopped, because this page was out of view. Start again.',
  changed: 'The camera changed the size of its pictures. Start again.',
  storage: 'The pictures could not be kept. Leave private browsing, then try again.',
  gone: 'This scan was deleted in another tab, so it cannot go on. Scan in one tab at a time.',
};

/** A tap waits this long for an answer. */
const ANSWER_WAIT_MS = 15_000;

/** The words for a search stay at least this long, or they would only flash. */
const SEARCH_MS = 500;
/** Whoever waits longer than this for the outline model is told how far it is. */
const SLOW_MS = 3000;
/** The line for the page's own parts never looks full. The last thing to wait for is not among them. */
const MOST_READY = 0.92;
/** How large the still is, as in scan.css, and how far above the words it ends. */
const [STILL_SIZE, STILL_MARGIN] = [0.96, 24];
const ON_ITS_SIDE = '(orientation: landscape) and (max-height: 500px)';
/** Pixels across the picture that is shown blurred during a pause. */
const LAST_SEEN = 48;
/** A search in the live picture is mostly over before this. Then nothing is said about it. */
const GLANCE_MS = 500;
/** The screen for whoever waits for the page's own parts comes after this, and then stays for so long, or it would only flash. */
const [PATIENT_MS, READY_MS] = [300, 1200];
/** As long as scan.css takes to fade the build's screen, and the dots in front of the camera. */
const FADE_MS = 600;

/** Done may come where "Scan this" was, and a double tap there must not end the scan. */
const DOUBLE_TAP_MS = 600;

const NO_STORAGE =
  'This browser would not let the page keep pictures. Close other tabs that have this page open, or leave private browsing, then try again.';

interface Props {
  /** For somebody who tapped "Scan now" on the home page. That tap has asked for the motion sensor, and this settles with the answer. */
  asked?: Promise<void>;
  /** Back to the home page, when the person came from there. */
  onHome?(): void;
}

export function ScanPage({ asked, onHome }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const session = useRef<ScanSession | null>(null);
  const store = useRef<Promise<ScanStore> | null>(null);
  const [outliner] = useState(() => new Outliner());
  /** The outline model is left out after the phone ran out of memory with it. The build then does everything afterwards. */
  const withModel = useRef(true);
  /** Counts what the person has done, because an answer to an earlier tap may come after they moved on. */
  const turn = useRef(0);
  /** Counts the starts, because the person may leave while one is waiting. */
  const starts = useRef(0);
  const filmingSince = useRef(0);
  /** Kept here as well, because the session may tell it before the screen is there that shows it. */
  const sight = useRef<Sight>('looking');
  /** What is being filmed on. Undefined for a new scan. */
  const earlier = useRef<Earlier>(undefined);
  /** Set while this tab films, so that no other tab does. */
  const leaveTurn = useRef<(() => void) | null>(null);
  const over = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  /** The still is a smaller card than usual. */
  const [isSmall, setIsSmall] = useState(false);
  const still = useRef<HTMLCanvasElement>(null);
  const light = useRef<HTMLCanvasElement>(null);
  const lit = useRef<HTMLCanvasElement>(null);
  /** The camera's picture from a moment ago, tiny. There is none any more once the camera is off. */
  const lastSeen = useRef<HTMLCanvasElement>(null);
  /** Lights up what is done, while filming. */
  const dots = useRef<Dots>(undefined);
  /** How far the outline model has arrived, 0 to 1. */
  const [arrived, setArrived] = useState(0);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  /** The screen that the page before this one was showing, in the middle of a build. */
  const [before] = useState(() => (restartPending() ? handedOver() : undefined));
  const [arrival, setArrival] = useState<Arrival>('arriving');
  /** How much of the page's own parts has arrived, 0 to 1. */
  const [partsHere, setPartsHere] = useState(0);
  /** What stands in front of a build. It stays from the last picture until there is something else to see. */
  const [working, setWorking] = useState<Working | null>(() => (before ? { fraction: before.fraction } : null));
  /** How far the scan is. Neither goes back: the line only grows, and Done stays once it is there. */
  const [filmed, setFilmed] = useState({ share: 0, canFinish: false });
  /** Whether the connection is back is being found out. */
  const [isTrying, setIsTrying] = useState(false);
  const [phase, setPhase] = useState<Phase>(() => ({ name: restartPending() || asked ? 'resuming' : 'intro' }));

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
    setWorking(null);
    // Whoever came from the home page only gets to see this one when it has something to say.
    const goesHome = onHome !== undefined && !problem && !tools.isMissing;
    setPhase(goesHome ? { name: 'resuming' } : { name: 'intro', problem });
    const found = await findScans().then(introFor, () => ({}) as ReturnType<typeof introFor>);
    if (goesHome && !found.problem && !found.offers?.length) return onHome();
    setPhase((now) => (now.name === 'intro' || now.name === 'resuming' ? { name: 'intro', ...found, problem: problem ?? found.problem } : now));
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
    return tools.watch((state, share) => {
      setArrival(state);
      setPartsHere(share);
    });
  }, []);

  useEffect(() => {
    setHighlight(new Highlight(still.current!, light.current!));
    return () => outliner.close();
  }, []);

  useEffect(() => {
    let current = true;
    const update = (change: ReturnType<typeof introFor>) =>
      current && setPhase((now) => (now.name === 'intro' ? { ...now, ...change, problem: change.problem ?? now.problem } : now));

    const stopResuming = () =>
      setPhase((now) => {
        if (now.name !== 'resuming') return now;
        setWorking(null);
        return { name: 'intro' };
      });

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
      const intro = introFor(found);
      // Straight to the camera, unless there is something on the phone to go on with.
      if (asked && !intro.problem && !intro.offers?.length) return void start(undefined, asked);
      stopResuming();
      update(intro);
    })()
      .catch(() => {}) // Without storage there is simply no earlier scan to offer.
      .finally(() => current && stopResuming());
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
    if (reason === 'dropped') {
      live?.stop();
      endTurn();
      // What was there before this visit is never deleted by leaving.
      if (current) return void (current.build ? build(current.id, { failure: current.build.failure }) : toIntro());
      if (id !== undefined) await db.remove([id]).catch(() => {}); // Then it is offered again.
      return void toIntro();
    }
    // An earlier scan may have ended again before its pictures were counted. It must not be deleted for that.
    const pictures = id === undefined ? 0 : await db.countFrames(id).catch(() => Math.max(frames, current?.pictures ?? 0));
    if (id !== undefined && reason !== 'gone' && pictures >= MIN_FRAMES) {
      if (!current?.build || pictures > current.pictures) void build(id, { live });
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
    setWorking(null);
    const { current } = earlier;
    void (current?.build ? build(current.id, { problem, failure: current.build.failure }) : toIntro(problem));
  };

  /** Starts a new scan, or goes on filming an earlier one. Call it from a tap, or with what an earlier tap has asked. */
  const start = async (more?: Earlier, motion = askForMotion()) => {
    const mine = ++starts.current;
    earlier.current = more;
    sight.current = 'looking';
    setWorking(null);
    // Whoever comes back to an object may stop whenever they like.
    setFilmed({ share: 0, canFinish: more?.build !== undefined && more.pictures >= MIN_FRAMES });
    setPhase({ name: 'starting' });
    clearRestarts();
    await motion;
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
    // Whoever comes from an object has had everything.
    if (!more?.build && !(await partsAreHere(() => starts.current === mine && setPhase({ name: 'starting', waitsFor: 'parts' })))) {
      if (starts.current !== mine) return;
      endTurn();
      return void toIntro(); // It says what is wrong.
    }
    if (starts.current !== mine) return;
    setPhase((now) => (now.name === 'starting' && now.waitsFor ? { name: 'starting', waitsFor: 'camera' } : { name: 'starting' }));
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
        onProgress: (frames, progress) => {
          setPhase((now) => (now.name === 'scanning' ? { ...now, say: progress.say } : now));
          setFilmed((now) => ({ share: Math.max(now.share, shareFilmed(progress, frames)), canFinish: now.canFinish || progress.canFinish }));
          keepLastSeen(video.current!, lastSeen.current!);
        },
        onHint: (hint) => setPhase((now) => (now.name === 'scanning' ? { ...now, hint } : now)),
        onOutline: (_, outline) => highlight?.show(outline, false),
        onDoubt: (doubt) => setPhase((now) => (now.name === 'scanning' ? { ...now, doubt } : now)),
        onSight: (seen) => {
          sight.current = seen;
          setPhase((now) => (now.name === 'scanning' ? { ...now, sight: seen } : now));
        },
        onDrift: (moved) => highlight?.move(moved),
        onTurned: (turned) => {
          highlight?.turn(turned);
          dots.current?.turn(turned);
        },
        onPause: () => {
          highlight?.clear();
          setPhase({ name: 'paused' });
        },
        onEnd: (reason, id, frames, live) => {
          session.current = null;
          turn.current++;
          highlight?.clear();
          void settle(reason, id, frames, live);
        },
      }, camera);
      if (!more) return setPhase({ name: 'aiming' });
      showFilming();
      void session.current.goOn(more.id, withModel.current ? outliner : undefined);
    } catch (error) {
      const problem = cameraProblem(error);
      phoneLog('the camera did not start:', String(error));
      if (more?.build) return giveUp(`${problem.title}. ${problem.more}.`); // There is an object to go back to.
      endTurn();
      setPhase({ name: 'no-camera', problem });
    }
  };

  /** While the page's own parts are on their way. They go on arriving. */
  const stopWaiting = () => {
    starts.current++;
    endTurn();
    const { current } = earlier;
    void (current?.build ? build(current.id, { failure: current.build.failure }) : toIntro());
  };

  const resume = async () => {
    setPhase({ name: 'starting' });
    try {
      if (await session.current!.resume()) showFilming();
    } catch (error) {
      setPhase({ name: 'paused', problem: cameraProblem(error) });
    }
  };

  const showFilming = () => {
    filmingSince.current = performance.now();
    setPhase({ name: 'scanning', hint: 'good', doubt: null, sight: sight.current, say: earlier.current ? 'more' : 'start' });
  };

  const finish = () => {
    if (performance.now() - filmingSince.current < DOUBLE_TAP_MS) return;
    setWorking({ fraction: 0 });
    setPhase({ name: 'saving', isDropped: false });
    session.current?.finish();
  };

  const drop = () => {
    setPhase({ name: 'saving', isDropped: true });
    session.current?.finish('dropped');
  };

  /** The person is asked first, but only when something would be lost. */
  const leave = () => {
    if (earlier.current) return drop();
    setPhase((now) => (now.name === 'scanning' || now.name === 'paused' ? { ...now, isLeaving: true } : now));
  };

  /** Where the still was tapped, in shares of its width and height. From the keyboard there is no place, so the middle has to do. */
  /** `live` when the camera's own picture was tapped, which always fills the screen. */
  const placeOf = (event: MouseEvent, live = false) => {
    if (event.detail === 0) return { x: 0.5, y: 0.5 };
    const box = (live ? video : over).current!.getBoundingClientRect();
    return tapPlace(event.clientX, event.clientY, box, live ? { ...highlight!.shown, fills: true } : highlight!.shown);
  };
  /** Down to where the still shows. On a phone on its side the words are over it, for want of room. */
  const stillEnd = () => (matchMedia(ON_ITS_SIDE).matches ? Infinity : words.current!.getBoundingClientRect().top - STILL_MARGIN);
  const isOnStill = ({ clientX, clientY, detail }: MouseEvent) => {
    const { left, right, top, bottom } = over.current!.getBoundingClientRect();
    return detail === 0 || (clientX >= left && clientX <= right && clientY >= top && clientY <= Math.min(bottom, stillEnd()));
  };
  /** Shows what was picked. The still ends above the words, so with something low in the picture it gets smaller, until all of that shows. */
  const lightUp = ({ outline }: Pick) => {
    highlight?.show(outline, true);
    const { height, width, turned, fills } = highlight!.shown;
    const { clientWidth, clientHeight } = over.current!;
    const pixels = Math.max(clientWidth / width, clientHeight / height) * height;
    const lowest = clientHeight / 2 + (lowestOf(outline) - 0.5) * pixels;
    setIsSmall(turned !== 0 || !fills || lowest * STILL_SIZE > stillEnd());
  };

  const film = (tap: Tap) => {
    turn.current++;
    highlight?.clear();
    showFilming();
    void session.current?.begin(tap, withModel.current ? outliner : undefined);
  };

  /** Lights up what was tapped. When that cannot be done, the person may film all the same: the build finds the object later. */
  const pick = async (event: MouseEvent) => {
    const image = session.current?.still();
    if (!image) return;
    highlight?.freeze(image.canvas, image.turned);
    setIsSmall(false);
    const place = placeOf(event, true);
    sight.current = 'looking';
    const tap: Tap = { picture: 0, ...place, at: Date.now() };
    if (!withModel.current) return film(tap);
    const mine = ++turn.current;
    setPhase({ name: 'picking', hint: 'loading', tap });
    const tapped = performance.now();
    const slow = setTimeout(() => setPhase((now) => (turn.current === mine && now.name === 'picking' && now.hint === 'loading' ? { ...now, isSlow: true } : now)), SLOW_MS);
    try {
      const shot = await session.current!.stillShot();
      await outliner.open();
      if (turn.current !== mine) return;
      setPhase({ name: 'picking', hint: 'looking', tap });
      const found = await within(outliner.pick(shot, place), ANSWER_WAIT_MS);
      if (turn.current !== mine) return;
      await new Promise((resolve) => setTimeout(resolve, tapped + SEARCH_MS - performance.now()));
      if (turn.current !== mine) return;
      phoneLog(`tapped ${found ? 'an object' : 'nothing'}, after ${secondsSince(tapped)}`);
      if (!found) {
        highlight?.clear();
        setPhase({ name: 'aiming', isNothingThere: true });
        return;
      }
      lightUp(found);
      setPhase({ name: 'picking', hint: 'found', tap, now: found });
    } catch (error) {
      phoneLog('the object could not be lit up:', String(error));
      // The first screen says so. Nothing is filmed yet, so nothing is lost.
      if (error instanceof DownloadProblem && turn.current === mine) {
        tools.fail(error);
        return void session.current?.finish();
      }
      // It cannot be lit up on this phone right now. The build finds it later.
      if (turn.current === mine) film(tap);
    } finally {
      clearTimeout(slow);
    }
  };

  /** Another tap in the still: adds a part, takes one off, or picks something else. */
  const correct = async (event: MouseEvent, tap: Tap, now: Pick) => {
    if (!isOnStill(event)) return;
    const place = placeOf(event);
    const mine = ++turn.current;
    setPhase({ name: 'picking', hint: 'looking', tap, now });
    try {
      const shot = await session.current!.stillShot();
      const found = await within(outliner.pick(shot, place, now.object), ANSWER_WAIT_MS);
      if (turn.current !== mine) return;
      if (found) lightUp(found);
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

  /** One at a time, and each for long enough to be read. */
  const guidance = useSteady(phase.name === 'scanning' ? guide({ ...phase, canFinish: filmed.canFinish, lack: earlier.current?.build?.lack }) : undefined) as Guidance | undefined;
  const isLooking = useLate(phase.name === 'scanning' && phase.sight === 'looking', GLANCE_MS);
  // The camera is no use without the outline model, which may stop arriving. The first screen says what is wrong.
  const isStuck = phase.name === 'aiming' && arrival === 'missing';
  useEffect(() => {
    if (isStuck) session.current?.finish();
  }, [isStuck]);
  const isLeaving = (phase.name === 'scanning' || phase.name === 'paused') && !!phase.isLeaving;
  const isScanBlurred = phase.name === 'scanning' && (isLeaving || (guidance !== undefined && isBlurred(guidance)));

  /** The words and what is under them, for everything that has the camera's picture behind it. */
  const lower = (): { title?: string; more?: string; controls?: ReactNode } => {
    if (isLeaving) {
      const stay = () => setPhase((now) => (now.name === 'scanning' || now.name === 'paused' ? { ...now, isLeaving: false } : now));
      return {
        title: 'Stop scanning?',
        more: 'This scan will be deleted',
        controls: (
          <>
            <Pill onClick={drop}>Delete scan</Pill>
            <Pill isMain onClick={stay}>Keep scanning</Pill>
          </>
        ),
      };
    }
    switch (phase.name) {
      case 'starting':
        return phase.waitsFor ? { title: 'Getting ready', controls: <Line share={arrival === 'here' ? 1 : partsHere * MOST_READY} label="Getting ready" /> } : { controls: <Waiting /> };
      case 'no-camera':
        return {
          ...phase.problem,
          controls: phase.problem.isInApp ? <WayOut to={wayOut(location.href)} label="Open browser" /> : <Pill isMain onClick={() => void askAgain(() => start(earlier.current))}>Try again</Pill>,
        };
      case 'aiming':
        return phase.isNothingThere ? { title: 'No object found', more: 'Try tapping it again' } : { title: 'Tap an object to scan' };
      case 'picking':
        if (!phase.now) {
          const isWaiting = phase.hint === 'loading' && phase.isSlow;
          return { title: 'Finding your object', more: isWaiting ? `Getting ready, ${Math.round(arrived * 100)}%` : undefined, controls: <Waiting /> };
        }
        return {
          title: 'Is your object selected?',
          more: 'Tap to add or remove subject',
          controls: (
            <>
              <Pill
                onClick={() => {
                  turn.current++;
                  highlight?.clear();
                  setPhase({ name: 'aiming' });
                }}
              >
                Restart
              </Pill>
              {/* Not while a correcting tap is being looked at, or that correction would be lost. */}
              <Pill isMain disabled={phase.hint === 'looking'} onClick={() => film(tapOf(phase.now!))}>Scan this</Pill>
            </>
          ),
        };
      case 'scanning':
        if (phase.sight === 'looking') return { title: isLooking ? 'Point at your object' : undefined, controls: <Waiting /> };
        return {
          ...(guidance && GUIDE_TEXT[guidance]),
          controls: filmed.canFinish ? (
            <button type="button" className="pill main done" onClick={finish}>Done</button>
          ) : (
            <Line share={filmed.share} label="Scan" isDim={guidance !== undefined && isTrouble(guidance)} />
          ),
        };
      case 'paused':
        return { title: 'Scan paused', ...phase.problem, controls: phase.problem ? <Pill isMain onClick={() => void askAgain(resume)}>Try again</Pill> : <Pill isMain onClick={() => void resume()}>Continue</Pill> };
      default:
        return {};
    }
  };
  const { title, more, controls } = lower();
  const hasNoConnection = phase.name === 'intro' && arrival === 'missing';
  const hasLower = !['intro', 'resuming', 'saving', 'build'].includes(phase.name);
  const onClose = { 'no-camera': () => void toIntro(), aiming: () => session.current?.finish(), picking: () => session.current?.finish(), scanning: leave, paused: leave } as Partial<Record<Phase['name'], () => void>>;
  const waitsFor = phase.name === 'starting' ? phase.waitsFor : undefined;
  const close = isLeaving ? undefined : waitsFor === 'parts' ? stopWaiting : onClose[phase.name];

  const live = phase.name === 'aiming' || phase.name === 'picking' || phase.name === 'scanning';
  return (
    <main className="stage" data-blurred={isScanBlurred || undefined} data-still={phase.name === 'picking' ? (isSmall ? 'small' : 'large') : undefined}>
      {/* Faded rather than removed while idle: iOS may refuse to play a video that is not laid out. */}
      <video ref={video} className={live ? 'camera' : 'camera idle'} muted playsInline />
      <div ref={over} className="over">
        <canvas ref={still} className="camera" />
        <canvas ref={light} className="camera" />
        <canvas ref={lit} className="camera" aria-hidden="true" />
      </div>
      <canvas ref={lastSeen} className="camera last-seen" hidden={phase.name !== 'paused'} aria-hidden="true" />
      {(phase.name === 'paused' || isLeaving) && <div className="veil" />}

      <Cloud is={waitsFor || (hasNoConnection && isTrying) ? 'gathered' : hasNoConnection ? 'lost' : undefined} />
      {hasNoConnection && (
        <>
          <Lower title="No connection" more="Check your signal and try again">
            <LoadAgain onTrying={setIsTrying} />
          </Lower>
          {onHome && <Close label="Back" onClick={onHome} />}
        </>
      )}
      {phase.name === 'intro' && !hasNoConnection && (
        <section className="page">
          <h1>Scan something</h1>
          {phase.problem && <p role="alert">{phase.problem}</p>}
          <ul>
            <li>Point the camera at the object and tap it.</li>
            <li>Move around it slowly, all the way if you can. Keep all of it in view.</li>
            <li>To get the other sides, turn it or lay it on its side, take your hand away, and film around it again.</li>
            <li>Tap Done when it lights up.</li>
          </ul>
          <button className="button primary" onClick={() => void start()}>
            Start scanning
          </button>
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

      {phase.name === 'aiming' && <button className="aim" aria-label="Scan what is in the middle of the picture" onClick={(event) => void pick(event)} />}
      {phase.name === 'picking' && (
        <button className="aim" aria-label="Correct what is lit up" disabled={!phase.now || phase.hint === 'looking'} onClick={(event) => void correct(event, phase.tap, phase.now!)} />
      )}
      {phase.name === 'no-camera' && <Sign of={phase.problem.isInApp ? 'app' : 'camera'} />}
      {hasLower && (
        <Lower words={words} title={title} more={more}>
          {controls}
        </Lower>
      )}
      {close && <Close label={phase.name === 'scanning' || phase.name === 'paused' ? 'Stop the scan' : 'Back'} onClick={close} />}

      {phase.name === 'build' && (
        <Suspense>
          <BuildScreen store={phase.store} scanId={phase.scanId} outliner={outliner} live={phase.live} problem={phase.problem} failure={phase.failure} onFilmMore={(more) => void start({ id: phase.scanId, pictures: more.pictures, build: more })} onScanAgain={() => void start()} onWorking={setWorking} onLeave={() => void toIntro()} />
        </Suspense>
      )}
      <Fading working={working} />
    </main>
  );
}

/**
 * Asks for the camera, and then goes on. After a refusal Safari only asks again when that comes
 * straight from a tap (WebKit, UserMediaPermissionRequestManagerProxy::getRequestAction), and
 * `next` has other things to do before it gets to the camera. Once allowed, it is not asked there.
 */
async function askAgain(next: () => Promise<void>): Promise<void> {
  const stream = await navigator.mediaDevices?.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } }).catch(() => undefined);
  stream?.getTracks().forEach((track) => track.stop());
  await next(); // It says what is wrong, if something still is.
}

/** Waits until everything that a scan needs is here. False when it will not come. `onWait` when that takes a moment. */
async function partsAreHere(onWait: () => void): Promise<boolean> {
  const nap = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const settled = tools.settled();
  if ((await Promise.race([settled, nap(PATIENT_MS)])) === undefined) {
    onWait();
    await Promise.all([settled, nap(READY_MS)]);
  }
  return (await settled) === 'here';
}

/** Safari does not fetch a part of a page a second time, so all of it has to be loaded again. Without a connection that would only show Safari's own error page. */
function LoadAgain({ onTrying }: { onTrying(isTrying: boolean): void }) {
  const [isTrying, setIsTrying] = useState(false);
  const tell = (is: boolean) => {
    setIsTrying(is);
    onTrying(is);
  };
  const tryAgain = async () => {
    tell(true);
    const [answer] = await Promise.all([
      fetch(location.href, { cache: 'no-store', signal: AbortSignal.timeout(ANSWER_WAIT_MS) }).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, SEARCH_MS)),
    ]);
    if (answer?.ok) location.reload();
    else tell(false);
  };
  return isTrying ? <Waiting /> : <Pill isMain onClick={() => void tryAgain()}>Try again</Pill>;
}

/** True once `is` has been so for this long. */
function useLate(is: boolean, ms: number): boolean {
  const [isLate, setIsLate] = useState(false);
  useEffect(() => {
    if (!is) return;
    const timer = setTimeout(() => setIsLate(true), ms);
    return () => {
      clearTimeout(timer);
      setIsLate(false);
    };
  }, [is, ms]);
  return is && isLate;
}

/** Where the lowest part of it is, as a share of the picture's height. */
function lowestOf({ mask, width, height }: Outline): number {
  return mask ? (Math.floor(mask.findLastIndex((value) => value > 0) / width) + 1) / height : 0;
}

/**
 * The dots for whoever waits for the page's own parts. It is one cloud all the way: it opens up
 * over the camera's picture, or drifts apart when there is no connection.
 */
function Cloud({ is }: { is?: 'gathered' | 'lost' }) {
  const [isThere, setIsThere] = useState(is !== undefined);
  useEffect(() => {
    if (is) return setIsThere(true);
    const timer = setTimeout(() => setIsThere(false), FADE_MS);
    return () => clearTimeout(timer);
  }, [is]);
  return (
    (is || isThere) && (
      <div className="gathering" data-over={!is || undefined}>
        <Gathering progress={0} apart={is ?? 'open'} />
      </div>
    )
  );
}

/** The build's screen, which uncovers what is behind it once there is something to see. */
function Fading({ working }: { working: Working | null }) {
  const [last, setLast] = useState(working);
  useEffect(() => {
    if (working) return setLast(working);
    const timer = setTimeout(() => setLast(null), FADE_MS);
    return () => clearTimeout(timer);
  }, [working]);
  const shown = working ?? last;
  return shown && <WorkingPage {...shown} isOver={!working} />;
}

/** Copies the camera's picture. So small, it costs next to nothing. */
function keepLastSeen(video: HTMLVideoElement, canvas: HTMLCanvasElement): void {
  if (!video.videoWidth) return;
  canvas.width = LAST_SEEN;
  canvas.height = Math.round((LAST_SEEN * video.videoHeight) / video.videoWidth);
  canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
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
