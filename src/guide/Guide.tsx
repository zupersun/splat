import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Close } from '../capture/Lower';
import { turnedBack, watchTurns } from '../device/upright';
import { Motion, STEPS } from './motion';
import { startScene, TALL, WIDE } from './scene';
import '../capture/scan.css';
import './guide.css';

const WORDS = ['Place your object on a flat surface', 'Slowly scan your object on all sides', 'Flip your object to scan the underside'];
const LAST = STEPS - 1;
/** The drawing never gets larger than this, also on a tablet. */
const LARGEST = 1.7;

/** How to scan, before the camera opens. A tap anywhere goes on, as fast as somebody likes. `onBegin` is called straight from the last one. */
export function Guide({ onBegin, onBack }: { onBegin(): void; onBack(): void }) {
  const back = useSyncExternalStore(watchTurns, turnedBack);
  const canvas = useRef<HTMLCanvasElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const [motion] = useState(() => new Motion(matchMedia('(prefers-reduced-motion: reduce)').matches));
  const [step, setStep] = useState(0);

  useEffect(() => {
    const { current: page } = canvas;
    const { current: free } = room;
    if (!page || !free) return;
    const scene = startScene(page);
    let before = performance.now();
    let frame = 0;
    const paint = (now: number) => {
      frame = requestAnimationFrame(paint);
      motion.pass(Math.min(0.06, (now - before) / 1000));
      before = now;
      const sharpness = Math.min(devicePixelRatio, 3);
      const width = Math.round(page.clientWidth * sharpness);
      const height = Math.round(page.clientHeight * sharpness);
      if (page.width !== width || page.height !== height) {
        page.width = width;
        page.height = height;
      }
      const { offsetTop, offsetHeight } = free;
      const scale = Math.min(page.clientWidth / WIDE, offsetHeight / TALL, LARGEST);
      scene.draw(motion.pose, scale * sharpness, (offsetTop + offsetHeight / 2) * sharpness);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, []);

  const goOn = () => {
    if (step === LAST) return onBegin();
    motion.next();
    setStep(step + 1);
  };

  return (
    <main className="stage">
      <div className="upright guide" data-back={back || undefined}>
        <canvas ref={canvas} aria-hidden="true" />
        <div ref={room} className="guide-room" />
        <div className="guide-bars" aria-hidden="true">
          {WORDS.map((words, i) => <span key={words} data-on={i <= step || undefined} />)}
        </div>
        <div className="guide-words" role="status">
          {WORDS.map((words, i) => <p key={words} data-on={i === step || undefined} aria-hidden={i !== step}>{words}</p>)}
        </div>
        <button type="button" className="guide-next" onClick={goOn}>
          {/* A new one for every step, so that it comes in again. */}
          <span key={step} data-last={step === LAST || undefined}>{step === LAST ? 'Begin' : 'Tap to continue'}</span>
        </button>
        <Close label="Back" onClick={onBack} />
      </div>
    </main>
  );
}
