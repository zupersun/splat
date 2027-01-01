import { useRef } from 'react';
import { AboutPage } from '../about/AboutPage';
import { PrivacyPage } from '../about/PrivacyPage';
import { HomePage } from './HomePage';
import { SiteFrame } from './SiteFrame';

const PLACES = ['', '/about', '/privacy'];
export const isInSite = (place: string): boolean => PLACES.includes(place);

/** The home page, About and Privacy, which change without the page being loaded. */
export function Site({ place, canScan, onOpen, onScan }: { place: string; canScan: boolean; onOpen(place: string): void; onScan(): void }) {
  const first = useRef(place);
  const hasMoved = useRef(false);
  const wasHome = useRef(false);
  hasMoved.current ||= place !== first.current;
  wasHome.current ||= place === '';
  return (
    <SiteFrame place={place} canScan={canScan} onOpen={onOpen}>
      {/* Once it was there it stays, out of sight, so that its objects need not be fetched and unpacked again. */}
      {wasHome.current && (
        <div hidden={place !== ''} data-arriving={!hasMoved.current || undefined}>
          <HomePage canScan={canScan} onScan={onScan} onOpen={onOpen} />
        </div>
      )}
      {place === '/about' && <AboutPage />}
      {place === '/privacy' && <PrivacyPage />}
    </SiteFrame>
  );
}
