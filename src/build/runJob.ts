import { phoneLog } from '../phoneLog';
import { DownloadProblem, ScanProblem } from '../problems';
import type { RoughShape } from '../shape/paint/rough';
import { pixelsOf } from '../shape/shot';
import type { Job, Message, Step } from './object.worker';

/** The work reports at least every few seconds, so this much silence means it has died. */
export const QUIET_MS = 90_000;

type Answer<K extends Job['kind']> = Extract<Message, { type: K extends 'solve' ? 'solved' : 'built' }>;

export const newWorker = () => new Worker(new URL('./object.worker.ts', import.meta.url), { type: 'module' });

/**
 * Runs one job in a worker of its own, or in one that was told of the pictures
 * before, and ends that worker whatever happens. Rejects when it goes quiet: work waiting for a graphics chip that has gone
 * away waits forever.
 */
export async function runJob<J extends Job>(job: J, signal: AbortSignal, onProgress: (step: Step, share: number) => void, worker = newWorker(), onShape?: (shape: RoughShape) => void): Promise<Answer<J['kind']>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watch: (() => void) | undefined;
  let stop: (() => void) | undefined;
  try {
    signal.throwIfAborted();
    return await new Promise<Answer<J['kind']>>((resolve, reject) => {
      // Hidden pages are paused by the phone, so silence means nothing there.
      watch = () => {
        clearTimeout(timer);
        if (!document.hidden) timer = setTimeout(() => reject(new Error('The work stopped responding')), QUIET_MS);
      };
      stop = () => reject(signal.reason);
      document.addEventListener('visibilitychange', watch);
      signal.addEventListener('abort', stop);
      watch();
      // Without a message, it was the worker's own file that did not arrive.
      worker.onerror = ({ message }) => reject(message ? new Error(message) : new DownloadProblem('The worker could not start'));
      worker.onmessage = ({ data }: MessageEvent<Message>) => {
        watch!();
        if (data.type === 'progress') {
          // The later steps report seldom, so their times show which part is slow.
          if (data.step !== 'reading' && data.step !== 'placing') phoneLog(data.step, data.share.toFixed(2));
          onProgress(data.step, data.share);
        } else if (data.type === 'shape') onShape?.(data.shape);
        else if (data.type === 'log') phoneLog(data.line);
        else if (data.type === 'failed') reject(data.aboutScan ? new ScanProblem(data.message) : new Error(data.message));
        else resolve(data as Answer<J['kind']>);
      };
      worker.postMessage(job, job.kind === 'build' ? pixelsOf(job.cut) : []);
    });
  } finally {
    clearTimeout(timer);
    if (watch) document.removeEventListener('visibilitychange', watch);
    if (stop) signal.removeEventListener('abort', stop);
    worker.terminate();
  }
}
