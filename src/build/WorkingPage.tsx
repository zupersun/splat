import { Line, Lower } from '../capture/Lower';
import { Gathering, type RoughShape } from './Gathering';

/** How far a build is, for the screen. */
export interface Working {
  fraction: number;
  /** As soon as there is one. */
  shape?: RoughShape;
}

/** Some steps say nothing for seconds. The line glides on by this much meanwhile, see scan.css, so that nobody thinks it is stuck. */
const AHEAD = 0.04;

/** From the moment that the scan is done until the object is there. Once it `isOver` it fades, and what is behind it shows. */
export function WorkingPage({ fraction, shape, isOver }: Working & { isOver: boolean }) {
  return (
    <section className="building" data-over={isOver || undefined} inert={isOver}>
      <Gathering progress={fraction} shape={shape} />
      <Lower title="Building your Splat" more="Keep this page open">
        <Line share={Math.min(1, fraction + AHEAD)} label="Building" />
      </Lower>
    </section>
  );
}
