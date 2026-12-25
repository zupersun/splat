// Keeps a message on screen long enough to read it, however quickly what there
// is to say changes.

import { useEffect, useRef, useState } from 'react';

/** Milliseconds: to notice it, for every letter, and at most. */
const [NOTICE, LETTER, MOST] = [1000, 35, 3500];

export class Steady {
  private shown: string | undefined;
  private next: string | undefined;
  private until = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly show: (text: string | undefined) => void) {}

  /** Undefined takes the message away at once. */
  say(text: string | undefined): void {
    this.next = text;
    const left = this.until - Date.now();
    if (!text || left <= 0) this.put();
    else this.timer ??= setTimeout(() => this.put(), left);
  }

  private put(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const { next } = this;
    if (next === this.shown) return;
    this.shown = next;
    this.until = next ? Date.now() + Math.min(MOST, NOTICE + LETTER * next.length) : 0;
    this.show(next);
  }
}

/** The text to show, at a pace that people can read. */
export function useSteady(text: string | undefined): string | undefined {
  const [shown, setShown] = useState(text);
  const steady = useRef<Steady>(undefined);
  steady.current ??= new Steady(setShown);
  useEffect(() => steady.current!.say(text), [text]);
  useEffect(() => () => steady.current!.say(undefined), []);
  return shown;
}
