import { useEffect, useRef } from 'react';
import { CENTER_X, CENTER_Y, drawPhone, FAR, HIGH, spot } from '../guide/scene';
import address from './cup.webp';

const TAU = Math.PI * 2;
/** Seconds for one way around, and until the next one begins. */
const ROUND = 9.5;
const AGAIN = 12;
const FROM = 0.42;
const PICTURES = 32;
/** What of the guide's drawing is shown, and how large the cup is in it. */
const SHOWN = 312;
const CUP = 136;

/** The phone of the guide goes around the cup, and leaves a dot wherever it takes a picture. */
export function Around() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const page = canvas.current!;
    const g = page.getContext('2d')!;
    const cup = new Image();
    let began: number | undefined;
    let frame = 0;
    const draw = (time: number) => {
      const size = Math.round(page.clientWidth * Math.min(devicePixelRatio, 3));
      if (page.width !== size) page.width = page.height = size;
      const scale = size / SHOWN;
      const turned = TAU * Math.min(1, time / ROUND);
      const at = FROM + turned;
      const isBehind = Math.cos(at) < -0.05;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, size, size);
      g.setTransform(scale, 0, 0, scale, size / 2 - CENTER_X * scale, size * 0.49 - CENTER_Y * scale);
      const dots = (behind: boolean) => {
        g.fillStyle = '#fff';
        for (let i = 0; i < PICTURES; i++) {
          const way = (i / PICTURES) * TAU;
          const near = Math.cos(FROM + way);
          if (way > turned || near < 0 !== behind) continue;
          const [x, y, larger] = spot([Math.sin(FROM + way) * FAR, HIGH, near * FAR]);
          g.globalAlpha = Math.min(1, (AGAIN - time) / 0.6) * Math.min(1, (turned - way) * 8) * (0.725 + 0.275 * near);
          g.beginPath();
          g.arc(x, y, 1.9 * larger, 0, TAU);
          g.fill();
        }
        g.globalAlpha = 1;
      };
      const phone = () => drawPhone(g, { from: FROM, turned, phone: 1, line: 0 });
      dots(true);
      if (isBehind) phone();
      g.drawImage(cup, CENTER_X - CUP / 2, CENTER_Y - 80, CUP, CUP);
      dots(false);
      if (!isBehind) phone();
    };
    const step = (now: number) => {
      began ??= now;
      draw(((now - began) / 1000) % AGAIN);
      frame = requestAnimationFrame(step);
    };
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Nothing is drawn while it is off the screen.
    const watcher = new IntersectionObserver(([{ isIntersecting }]) => {
      cancelAnimationFrame(frame);
      if (!isIntersecting) return;
      if (isStill) draw(ROUND - 0.3);
      else frame = requestAnimationFrame(step);
    });
    cup.onload = () => watcher.observe(page);
    cup.src = address;
    return () => {
      cup.onload = null;
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return <canvas ref={canvas} role="img" aria-label="A phone goes around a cup" />;
}
