import { SiteFrame } from '../site/SiteFrame';
import { PRIVACY } from './words';
import './about.css';

export default function PrivacyPage({ canScan }: { canScan: boolean }) {
  return (
    <SiteFrame canScan={canScan}>
      <article className="about privacy">
        <h1>{PRIVACY.title}</h1>
        <p>{PRIVACY.intro}</p>
        <dl>
          {PRIVACY.points.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </article>
    </SiteFrame>
  );
}
