import { useSyncExternalStore } from 'react';
import { encode } from 'uqr';
import { inChrome, type Obstacle } from '../obstacle';
import { turnedBack, watchTurns } from '../upright';
import { Close, Lower, Sign } from './Lower';
import { WayOut } from './WayOut';
import './scan.css';

/** Instead of the scan, on a device that cannot do it. Nothing was asked before this, and nothing was fetched. */
export function CantScan({ why, onBack }: { why: Obstacle; onBack(): void }) {
  const back = useSyncExternalStore(watchTurns, turnedBack);
  return (
    <main className="stage">
      <div className="upright" data-back={back || undefined}>
        {why === 'computer' ? <OnPhone /> : <Words why={why} />}
        <Close label="Back" onClick={onBack} />
      </div>
    </main>
  );
}

function Words({ why }: { why: Exclude<Obstacle, 'computer'> }) {
  switch (why) {
    case 'iphone':
    case 'ipad':
      return (
        <>
          <Sign of="update" />
          {why === 'iphone' ? <Lower title="Update your iPhone" more="Scanning needs iOS 26, on iPhone 11 or newer" /> : <Lower title="Update your iPad" more="Scanning needs iPadOS 26" />}
        </>
      );
    case 'browser':
      return (
        <>
          <Sign of="chrome" />
          <Lower title="Open in Chrome" more="This browser can’t scan yet">
            <WayOut to={inChrome(location.href)} label="Open Chrome" />
          </Lower>
        </>
      );
    case 'phone':
      return (
        <>
          <Sign of="phone" />
          <Lower title="This phone can’t scan yet" more="Open this page on a newer phone">
            <WayOut />
          </Lower>
        </>
      );
  }
}

function OnPhone() {
  return (
    <div className="on-phone">
      <Code address={`${location.origin}/scan`} />
      <p className="lower-title">Scan with your phone</p>
    </div>
  );
}

/** A QR code, black on white whatever is around it, because many phones do not read it the other way round. */
function Code({ address }: { address: string }) {
  const { data, size } = encode(address, { ecc: 'M', border: 2 });
  const dark = data.flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return (
    <svg className="code" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label={`QR code for ${address}`}>
      <path d={dark} />
    </svg>
  );
}
