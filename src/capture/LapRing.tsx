import { SECTORS, type Progress } from './coverage';

const [MIDDLE, RADIUS, GAP] = [50, 44, 0.12];

/** The sides of the object as a ring that fills up. The side that was filmed first is at the bottom, nearest to the person. */
export function LapRing({ filled, here }: Pick<Progress, 'filled' | 'here'>) {
  return (
    <svg className="ring" viewBox="0 0 100 100" aria-hidden="true">
      {filled.map((done, i) => (
        <path key={i} d={arc(i)} className={`${done ? 'done' : ''} ${i === here ? 'here' : ''}`} />
      ))}
    </svg>
  );
}

function arc(sector: number): string {
  const point = (at: number) => {
    const angle = Math.PI / 2 + (at * 2 * Math.PI) / SECTORS;
    return `${(MIDDLE + RADIUS * Math.cos(angle)).toFixed(2)} ${(MIDDLE + RADIUS * Math.sin(angle)).toFixed(2)}`;
  };
  return `M ${point(sector - 0.5 + GAP)} A ${RADIUS} ${RADIUS} 0 0 1 ${point(sector + 0.5 - GAP)}`;
}
