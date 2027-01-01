import { useCallback, useEffect, useRef, useState } from 'react';
import { Backlight } from './Backlight';
import { Mark } from './Mark';
import { Construction } from '../loading/Construction';
import { LATER_ON_HOME_PAGE, ON_HOME_PAGE } from '../loading/objects/load';
import { builtByScroll } from '../loading/timeline';
import { useObjects } from '../loading/useObjects';
import { tools } from '../scanTools';
import { PageLink } from './PageLink';

const NOTHING_YET: string[] = [];

/** The first screen leaves room at the bottom, where the next part shows. Scrolling there builds an object. */
export function HomePage({ canScan, onScan, onOpen }: { canScan: boolean; onScan(): void; onOpen(place: string): void }) {
  const objects = useObjects(ON_HOME_PAGE);
  const [isReady, setReady] = useState(false);
  const later = useObjects(isReady ? LATER_ON_HOME_PAGE : NOTHING_YET);
  const atTheTop = [...objects.slice(0, 1), ...later];
  const below = useRef<HTMLElement>(null);
  const progress = useCallback(() => {
    if (!below.current) return 0;
    const { top, height } = below.current.getBoundingClientRect();
    return builtByScroll(top, height, innerHeight);
  }, []);
  // What a scan needs comes while people look around here, but not before the first object is there.
  const isShown = objects.length > 0;
  useEffect(() => {
    if (!isShown) return;
    if (!canScan) return setReady(true);
    tools.fetch();
    // On a weak signal another object would hold up what somebody waits for after "Scan now".
    void tools.settled().then(() => setReady(true));
  }, [isShown, canScan]);
  return (
    <>
      <div className="home-top">
        <div className="home-object">
          <Construction objects={atTheTop} share={0.72} />
        </div>
        <div className="home-words">
          <h1>
            Reconstruct <br />
            Reality
          </h1>
          <PageLink className="home-scan" to="/scan" onOpen={onScan}>
            <span className="home-glow" />
            Scan now
          </PageLink>
        </div>
      </div>
      <section ref={below} className="home-build">
        <div className="home-hold">
          <h2>
            Gaussian <br />
            splat anything
          </h2>
          <div className="home-object">
            <Construction objects={objects.slice(1)} share={0.86} progress={progress} />
          </div>
        </div>
      </section>
      <section className="home-more">
        <p>
          <b>Splat recreates your favourite objects.</b> Share what you love with others.
        </p>
        <PageLink to="/about" onOpen={onOpen}>Read more</PageLink>
      </section>
      <div className="home-end">
        <PageLink className="home-try" to="/scan" onOpen={onScan}>
          Try{' '}
          <span>
            <Backlight />
            <Mark />
            Splat
          </span>
        </PageLink>
      </div>
    </>
  );
}
