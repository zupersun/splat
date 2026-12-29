import { useEffect, useRef, useState } from 'react';
import { Pill, Waiting } from '../capture/Lower';
import { phoneLog } from '../phoneLog';
import { makeUsdz } from '../usdz/makeUsdz';
import type { SplatFile } from '../viewer/createViewer';
import { isApple } from './apple';
import { giveFile } from './giveFile';

type Made = { name: 'making' | 'problem' | 'not ours' } | { name: 'ready'; file: File };

/**
 * Saves the 3D object as a file for Apple devices, and is not there on others: nothing on them
 * opens it. The file is made as soon as the object is on the screen, because a phone opens its
 * share sheet only straight from a tap. For another object, give it another `key`.
 */
export function Save({ file, onProblem }: { file: SplatFile; onProblem?(isProblem: boolean): void }) {
  const [made, setMade] = useState<Made>({ name: 'making' });
  /** Counted up for another try. */
  const [run, setRun] = useState(0);
  /** Tapped before the file was there. */
  const [isWaiting, setIsWaiting] = useState(false);
  const wanted = useRef(false);
  const want = (is: boolean) => setIsWaiting((wanted.current = is));

  useEffect(() => {
    if (!isApple()) return;
    const left = new AbortController();
    const { signal } = left;
    const started = performance.now();
    setMade({ name: 'making' });
    makeUsdz(file.bytes, signal).then(
      (usdz) => {
        if (signal.aborted) return;
        if (!usdz) return setMade({ name: 'not ours' });
        phoneLog(`file for Apple devices: ${usdz.size} bytes after ${Math.round(performance.now() - started)} ms`);
        const ready = new File([usdz], `${file.name.replace(/\.[^.]*$/, '') || 'object'}.usdz`, { type: usdz.type });
        setMade({ name: 'ready', file: ready });
        // The tap still counts for a few seconds. After that the button is there for another one.
        if (wanted.current && navigator.userActivation?.isActive) void giveFile(ready);
        want(false);
      },
      (error) => {
        if (signal.aborted) return;
        phoneLog('no file for Apple devices:', String(error));
        setMade({ name: 'problem' });
        if (wanted.current) onProblem?.(true);
        want(false);
      },
    );
    return () => left.abort();
  }, [file.bytes, file.name, run]);

  if (!isApple() || made.name === 'not ours') return null;

  const save = () => {
    if (made.name === 'ready') return void giveFile(made.file);
    want(true);
    if (made.name !== 'problem') return;
    onProblem?.(false);
    setRun(run + 1);
  };
  return (
    <Pill isMain onClick={save} disabled={isWaiting} aria-label={isWaiting ? 'Getting ready to save' : undefined} data-waiting={isWaiting || undefined}>
      {/* It keeps its width while the dots are in front of it. */}
      <span>Save</span>
      {isWaiting && <Waiting />}
    </Pill>
  );
}
