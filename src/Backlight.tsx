import { useEffect, useRef } from 'react';

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;

// The numbers were measured on the light behind Vercel's triangle, and are shares of the size of the shape.
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;    // of the picture
uniform vec2 shape;   // half the width and height of the button
uniform float lamp;   // where the lamp stands behind it, clockwise from the right
uniform float press;
out vec4 colour;

float random(vec2 at) {
  vec3 p = fract(at.xyx * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec2 at = gl_FragCoord.xy - size * 0.5;
  float away = max(0.0, length(vec2(max(abs(at.x) - shape.x + shape.y, 0.0), at.y)) - shape.y);
  // Half as bright at this distance, a third at twice of it, and so on: light that grazes a wall.
  float half_ = 0.12 * sqrt(4.0 * shape.x * shape.y) * (1.0 + 0.5 * press);
  float light = 0.86 / (1.0 + away / half_);
  // The side that the lamp is on is bright, and the opposite one gets a tenth.
  float turned = dot(normalize(at / shape + 1e-4), vec2(cos(lamp), -sin(lamp)));
  light *= mix(0.09, 1.0, pow(0.5 + 0.5 * turned, 0.8));
  light *= 1.0 + 0.16 * (random(gl_FragCoord.xy) + random(gl_FragCoord.yx + 71.0) - 1.0);
  // Nothing is left where the picture ends, and no corner of it shows.
  colour = vec4(light * (1.0 - smoothstep(0.35, 1.0, length(at / size) * 2.0)));
}`;

/** Seconds for the lamp to go round once. */
const ROUND = 12;
/** Where it stands for people who ask for less motion: below, a little to the right. */
const STILL = 1.2;

/**
 * Light on a wall behind a button that is as round as it is high, from a lamp that circles behind it.
 * It lies around its parent, as far out as home.css says, and grows while that is hovered over or pressed.
 */
export function Backlight() {
  const place = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const parent = place.current!;
    const button = parent.parentElement!;
    const link = button.closest('a')!;
    // A new one every time: one that was let go of cannot be drawn on again.
    const canvas = parent.appendChild(document.createElement('canvas'));
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) return () => canvas.remove();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stop = new AbortController();
    let at: Record<'size' | 'shape' | 'lamp' | 'press', WebGLUniformLocation | null>;
    let onScreen = false;
    let goal = 0;
    let press = 0;
    let next = 0;
    let last = 0;

    const start = () => {
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) console.warn(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      at = { size: gl.getUniformLocation(program, 'size'), shape: gl.getUniformLocation(program, 'shape'), lamp: gl.getUniformLocation(program, 'lamp'), press: gl.getUniformLocation(program, 'press') };
    };
    const fit = () => {
      const sharpness = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(parent.offsetWidth * sharpness);
      canvas.height = Math.round(parent.offsetHeight * sharpness);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at.size, canvas.width, canvas.height);
      gl.uniform2f(at.shape, (button.offsetWidth / 2) * sharpness, (button.offsetHeight / 2) * sharpness);
    };
    const step = (now: number) => {
      next = onScreen ? requestAnimationFrame(step) : 0;
      press += (goal - press) * (1 - Math.exp(-Math.min(0.05, (now - last) / 1000) / 0.12));
      last = now;
      gl.uniform1f(at.lamp, calm ? STILL : ((now / 1000) * 2 * Math.PI) / ROUND);
      gl.uniform1f(at.press, press);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    start();
    const resized = new ResizeObserver(fit);
    resized.observe(parent);
    const seen = new IntersectionObserver((entries) => {
      onScreen = entries.at(-1)!.isIntersecting;
      if (onScreen && !next) next = requestAnimationFrame(step);
    });
    seen.observe(parent);
    const { signal } = stop;
    for (const [type, much] of [['pointerdown', 1], ['pointerup', 0], ['pointercancel', 0], ['pointerleave', 0]] as const) link.addEventListener(type, () => (goal = much), { signal });
    link.addEventListener('pointerenter', ({ pointerType }) => (goal = pointerType === 'mouse' ? 0.5 : goal), { signal });
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault(), { signal });
    canvas.addEventListener('webglcontextrestored', () => {
      start();
      fit();
    }, { signal });
    return () => {
      stop.abort();
      cancelAnimationFrame(next);
      resized.disconnect();
      seen.disconnect();
      // Safari allows only a few of these at once, and the scan needs the graphics chip next.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    };
  }, []);
  return <span ref={place} className="home-backlight" aria-hidden="true" />;
}
