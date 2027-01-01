import { PRIVACY } from './words';
import './about.css';

export function PrivacyPage() {
  return (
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
  );
}
