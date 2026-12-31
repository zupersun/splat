import { SiteFrame } from '../site/SiteFrame';
import { Around } from './Around';
import cut from './cut.jpg';
import measured from './measured.jpg';
import painted from './painted.jpg';
import { ABOUT } from './words';
import { address } from '../address';
import './about.css';

const { steps } = ABOUT;
const picture = (address: string) => <img src={address} alt="" width="720" height="720" />;
const STEPS = [
  { ...steps.cut, shown: picture(cut) },
  { ...steps.locate, shown: <Around /> },
  { ...steps.measure, shown: picture(measured) },
  { ...steps.paint, shown: picture(painted) },
];

export default function AboutPage({ canScan }: { canScan: boolean }) {
  return (
    <SiteFrame canScan={canScan}>
      <article className="about">
        <header className="about-start">
          <h1>{ABOUT.title}</h1>
          <div>
            {ABOUT.intro.map((text) => <p key={text}>{text}</p>)}
          </div>
        </header>
        <section className="about-how">
          <h2>{ABOUT.how}</h2>
          {STEPS.map(({ name, text, detail, shown }) => (
            <div key={name} className="about-step">
              {shown}
              <div>
                <h3>{name}</h3>
                <p>{text}</p>
                <p className="about-detail">{detail}</p>
              </div>
            </div>
          ))}
        </section>
        <div className="about-more">
          {ABOUT.more.map(([name, text]) => (
            <section key={name}>
              <h2>{name}</h2>
              <p>{text}</p>
            </section>
          ))}
          <section className="about-built">
            <h2>{ABOUT.built}</h2>
            <dl>
              {ABOUT.software.map(([name, does]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{does}</dd>
                </div>
              ))}
            </dl>
            <p>
              <a href={address('/licenses.md')}>{ABOUT.licences}</a>
            </p>
            <p>
              {ABOUT.madeBy} <a href={ABOUT.makerPage}>{ABOUT.maker}</a>
            </p>
          </section>
        </div>
      </article>
    </SiteFrame>
  );
}
