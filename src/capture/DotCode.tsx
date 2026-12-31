import { useEffect, useMemo, useRef } from 'react';
import { encode } from 'uqr';

/** Milliseconds until the code can be read, and until it is gone again. */
export const COMES = 460;
export const GOES = 300;
/** How much later than the first the last dot sets out, compared to how long each of them takes. */
const SPREAD = 0.45;
/** The dots come from around the code, so what they are drawn on is this many times as wide. */
const ROOM = 2.6;

interface Dot {
  x: number;
  y: number;
  /** Where it comes from, seen from its place, in squares of the code. */
  fromX: number;
  fromY: number;
  /** 0 to 1. */
  late: number;
}

/** How far a dot is that sets out so `late`, 0 to 1, when so much of the time is over. */
export function wayOf(time: number, late: number): number {
  const own = Math.min(1, Math.max(0, time * (1 + SPREAD) - late * SPREAD));
  return 1 - (1 - own) ** 3;
}

/** One for every light square, and for the light edge around them. */
export function dotsOf(data: boolean[][], random = Math.random): Dot[] {
  return data.flatMap((row, y) =>
    row.flatMap((isDark, x) => {
      if (isDark) return [];
      const angle = random() * 2 * Math.PI;
      const far = 3 + random() * 13;
      return [{ x, y, fromX: far * Math.cos(angle), fromY: far * Math.sin(angle), late: random() }];
    }),
  );
}

function draw(canvas: HTMLCanvasElement, dots: Dot[], size: number, time: number) {
  const sharp = Math.min(devicePixelRatio, 2);
  const wide = Math.round(canvas.clientWidth * sharp);
  if (canvas.width !== wide) canvas.width = canvas.height = wide;
  const g = canvas.getContext('2d');
  if (!g) return;
  const square = wide / ROOM / size;
  const edge = (wide - wide / ROOM) / 2;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, wide, wide);
  g.setTransform(square, 0, 0, square, edge, edge);
  g.fillStyle = '#fff';
  for (const { x, y, fromX, fromY, late } of dots) {
    const way = wayOf(time, late);
    if (!way) continue;
    // Round while it is on its way, and square once it is there.
    const half = 0.17 + 0.35 * way;
    const left = 1 - way;
    g.globalAlpha = Math.min(1, way * 2.5);
    g.beginPath();
    g.roundRect(x + 0.5 + fromX * left - half, y + 0.5 + fromY * left - half, 2 * half, 2 * half, half * Math.min(1, left * 4));
    g.fill();
  }
}

/** A QR code that dots come together to, and that comes apart once it `isLeaving`. Black on white, because many phones do not read it the other way round. */
export function DotCode({ address, isLeaving, onGone }: { address: string; isLeaving: boolean; onGone(): void }) {
  const { data, size } = useMemo(() => encode(address, { ecc: 'M', border: 2 }), [address]);
  const dots = useMemo(() => dotsOf(data), [data]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const code = useRef<SVGSVGElement>(null);
  /** 0 to 1. Whoever goes back early has it turn round where it is. */
  const time = useRef(0);
  const gone = useRef(onGone);
  gone.current = onGone;

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) time.current = isLeaving ? 0 : 1;
    let last = performance.now();
    let next = 0;
    const step = (now: number) => {
      const passed = Math.max(0, now - last);
      last = now;
      time.current = isLeaving ? Math.max(0, time.current - passed / GOES) : Math.min(1, time.current + passed / COMES);
      const isThere = time.current === 1;
      code.current!.style.opacity = isThere ? '1' : '0';
      canvas.current!.style.opacity = isThere ? '0' : '1';
      if (!isThere) draw(canvas.current!, dots, size, time.current);
      if (time.current !== (isLeaving ? 0 : 1)) next = requestAnimationFrame(step);
      else if (isLeaving) gone.current();
    };
    step(last);
    return () => cancelAnimationFrame(next);
  }, [dots, size, isLeaving]);

  const dark = data.flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return (
    <div className="code">
      <svg ref={code} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label={`QR code for ${address}`} style={{ opacity: 0 }}>
        <path d={dark} />
      </svg>
      <canvas ref={canvas} aria-hidden="true" style={{ width: `${ROOM * 100}%`, inset: `${(1 - ROOM) * 50}%` }} />
    </div>
  );
}
