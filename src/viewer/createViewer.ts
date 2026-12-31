import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';
import * as THREE from 'three';
import { objectBounds } from './bounds';
import { AIM_BELOW, DISTANCE, fitOf, FITS, halfHeight, halfHeightIn, startingPose } from './framing';
import { roomOf } from './room';
import { listenForGestures } from './gestures';
import { glossIn, Light } from './light';
import { ObjectMotion } from './objectMotion';
import { pageAngle } from '../capture/videoTurn';
import { turnedBack, within } from '../device/upright';
import { Parallax } from './parallax';
import { FrameTimes, Mirror } from './reflections';
import type { Reflections } from '../shape/paint/reflections';
import { shine } from '../shine';
import { shadowOf, spreadOf } from './shadow';
import { Studio } from './studio';

/** Phones report up to 3, which costs over twice the work of 2 for little visible gain. */
const MAX_PIXEL_RATIO = 2;
/** Splats fainter than this are haze, and say nothing about where the object ends. */
const FAINT = 0.1;
/** Longer gaps than this, after a stall or a hidden tab, are treated as a pause. */
const LONGEST_FRAME = 0.1;

const HOVER_HEIGHT = 0.018;
const HOVER_SECONDS = 6;
const UP = new THREE.Vector3(0, 1, 0);

export interface SplatFile {
  name: string;
  bytes: ArrayBuffer;
  /** Where the first picture was taken from, for scans made here. The object is upright at 0, 0, 0. */
  view?: { start?: ArrayLike<number> };
  /** What it mirrors, for shiny things scanned here. */
  reflections?: Reflections;
}

interface Options {
  /** Just the object on black, inside this element, without the studio around it. */
  room?: HTMLElement;
  /** Whenever fingers touch it, and when the last one is gone. */
  onHold?(isHeld: boolean): void;
}

export interface Viewer {
  /** Settles once the object is on screen, or rejects if the file cannot be read. */
  ready: Promise<void>;
  /** Takes the object over to draw it for a picture or a video. Only once it is ready. */
  pose(width: number, height: number): Posed;
  dispose(): void;
}

/** The object as it was first seen, without hovering, in a picture of a fixed size. */
export interface Posed {
  canvas: HTMLCanvasElement;
  /** Draws it turned about its upright axis by this many radians. */
  draw(turned: number): void;
  /** Whether the last drawing had its splats in the right order. They are sorted a moment later. */
  settled(): boolean;
  /** Gives the object back to the person, as they left it. */
  end(): void;
}

/**
 * Shows a splat floating in an empty studio, or on black, inside `container`, turning slowly until someone
 * touches it. `onRestored` runs when the browser took the graphics away and gave them back,
 * which phones do to pages in the background. Spark does not refill its memory by itself, so
 * the caller has to make a new viewer.
 */
export function createViewer(container: HTMLElement, file: SplatFile, onRestored: () => void, { room, onHold }: Options = {}): Viewer {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  container.append(renderer.domElement);

  const pose = startingPose(file.view?.start);
  const towardsViewer = new THREE.Vector3(0, Math.sin(pose.elevation), Math.cos(pose.elevation));
  const motion = new ObjectMotion(pose.orientation, calm, towardsViewer);
  const parallax = new Parallax();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 100);
  const studio = new Studio();
  const spark = new SparkRenderer({ renderer, onDirty: () => requestFrame() });
  const light = new Light(spark.material, room !== undefined);
  const mirror = shine.shown && file.reflections ? new Mirror(spark.material, file.reflections, shine.lamps) : null;
  const times = new FrameTimes(mirror ? 'with reflections' : 'with paint alone');
  // Spark takes ownership of the bytes, so it gets its own copy.
  const mesh = new SplatMesh({ fileBytes: file.bytes.slice(0), fileName: file.name });
  scene.add(spark, mesh);
  if (!room) scene.add(studio);

  let spread = new THREE.Matrix3();
  let opened = false;
  let disposed = false;
  let frame = 0;
  let last = 0;
  let clock = 0;
  let posed = false;
  let fit = 0;
  const slope = new THREE.Vector2();

  /**
   * The object stays put and the viewer moves around it, which comes to the same picture.
   * Moving the splats would make Spark prepare all of them again on every frame.
   */
  const draw = () => {
    const hover = calm ? 0 : HOVER_HEIGHT * Math.sin((clock / HOVER_SECONDS) * 2 * Math.PI);
    drawFrom(motion.orientation, motion.zoom, parallax.pitch, parallax.yaw, hover);
  };

  const drawFrom = (orientation: THREE.Quaternion, zoom: number, pitch: number, yaw: number, hover: number) => {
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch - pose.elevation, yaw, 0, 'YXZ'));
    const eye = new THREE.Vector3(0, 0, DISTANCE * zoom).applyQuaternion(turn);
    if (!room) eye.y -= AIM_BELOW * zoom;
    studio.show(turn, eye, slope, shadowOf(spread, orientation), hover);
    light.lookFrom(turn);

    const undo = orientation.clone().invert();
    camera.position.copy(eye).setY(eye.y - hover).applyQuaternion(undo);
    camera.quaternion.copy(undo).multiply(turn);
    mirror?.lookFrom(camera, mesh);
    renderer.render(scene, camera);
  };

  const tick = (time: number) => {
    frame = 0;
    times.begin(time);
    const seconds = Math.min(LONGEST_FRAME, Math.max(0, time - last) / 1000);
    last = time;
    clock += seconds;
    motion.step(seconds);
    parallax.step(seconds, motion.held);
    draw();
    times.end();
    // Hovering never stops. Without it, the next touch or finished sort asks for a frame.
    if (!calm) requestFrame();
  };

  const requestFrame = () => {
    if (opened && !disposed && !posed && !document.hidden && frame === 0) frame = requestAnimationFrame(tick);
  };

  const setAspect = (aspect: number, wider = 1) => {
    const { middle, height } = room ? roomOf(room, container.clientHeight) : { middle: 0.5, height: 1 };
    const half = room ? halfHeightIn(height, aspect) : halfHeight(aspect);
    camera.aspect = aspect;
    slope.set(half * aspect, half).multiplyScalar(wider);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(slope.y));
    if (room) camera.setViewOffset(aspect, 1, 0, 0.5 - middle, aspect, 1);
    camera.updateProjectionMatrix();
  };

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0 || posed) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(width, height);
    setAspect(width / height);
    // Resizing wipes the canvas, so waiting for the next frame would flash.
    if (opened) draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  const objectSize = () => container.clientHeight / 2 / (slope.y * DISTANCE * motion.zoom);
  const stopGestures = listenForGestures(container, motion, objectSize, requestFrame, onHold);

  const stopEvents = new AbortController();
  const { signal } = stopEvents;
  renderer.domElement.addEventListener('webglcontextrestored', onRestored, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else requestFrame();
    },
    { signal },
  );
  if (!calm) {
    // Never asks for permission. On iPhones these events arrive only if scanning already did.
    window.addEventListener(
      'deviceorientation',
      ({ alpha, beta, gamma }) => {
        if (alpha === null || beta === null || gamma === null) return;
        const [a, b, c] = [alpha, beta, gamma].map(THREE.MathUtils.degToRad);
        parallax.read(new THREE.Quaternion().setFromEuler(new THREE.Euler(b, c, a, 'ZXY')), container.closest('.upright') ? within(pageAngle(), turnedBack()) : pageAngle());
      },
      { signal },
    );
  }

  const ready = Promise.all([mesh.initialized, glossIn(file.bytes)]).then(([, gloss]) => {
    if (disposed) return;
    if (gloss !== null) light.turnOn(gloss);
    const solid: number[] = [];
    const all: number[] = [];
    mesh.forEachSplat((_, center, _scales, _turn, opacity) => {
      all.push(center.x, center.y, center.z);
      if (opacity >= FAINT) solid.push(center.x, center.y, center.z);
    });
    if (all.length === 0) throw new Error('The file contains no splats');
    const centers = new Float32Array(solid.length > 0 ? solid : all);
    const bounds = objectBounds(centers);
    // A lone splat has no size to scale by.
    if (bounds.radius === 0) bounds.radius = 1;
    spread = spreadOf(centers, bounds);
    fit = fitOf(centers, bounds);
    mesh.scale.setScalar(1 / bounds.radius);
    mesh.position.set(...bounds.center).divideScalar(-bounds.radius);
    opened = true;
    last = performance.now();
    requestFrame();
  });

  return {
    ready,
    pose(width, height) {
      posed = true;
      cancelAnimationFrame(frame);
      frame = 0;
      container.inert = true;
      const canvas = renderer.domElement;
      // Shows all of the picture in the space there is, instead of stretching it.
      canvas.style.objectFit = 'contain';
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      setAspect(width / height, FITS[fit]);
      return {
        canvas,
        draw(turned) {
          const orientation = pose.orientation.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(UP, turned));
          drawFrom(orientation, 1, 0, 0, 0);
        },
        settled: () => !spark.sorting && !spark.sortDirty && spark.updateTimeoutId === undefined,
        end() {
          if (!posed) return;
          posed = false;
          container.inert = false;
          canvas.style.objectFit = '';
          if (disposed) return;
          resize();
          last = performance.now();
          requestFrame();
        },
      };
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      stopEvents.abort();
      stopGestures();
      observer.disconnect();
      mirror?.dispose();
      mesh.dispose();
      spark.dispose();
      studio.dispose();
      renderer.dispose();
      // Otherwise Safari keeps the graphics memory for a while, and the next scan needs it.
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
