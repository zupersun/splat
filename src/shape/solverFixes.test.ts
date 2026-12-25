import solver from '../../node_modules/splat.js/src/sfm/sfm.js?raw';
import { describe, expect, it } from 'vitest';
import { fixSolver } from './solverFixes';

describe('fixSolver', () => {
  it('changes nine lines of the installed Splat.js', () => {
    const before = solver.split('\n');
    const after = fixSolver(solver).split('\n');
    expect(after).toHaveLength(before.length);
    const changed = after.filter((line, i) => line !== before[i]);
    expect(changed).toHaveLength(9);
    expect(changed[0]).toContain('/shape/match.ts');
    expect(changed[1]).toContain('/shape/adjust.ts');
    expect(changed.slice(2, 4).join(' ')).toMatch(/return \(g\[o\].*\) \/ 65535;/);
    expect(changed[4]).toContain('opts.pairLens');
    expect(changed[5]).toContain('opts.matchPairs');
    expect(changed[6]).toContain('opts.checkPairs');
    expect(changed[7]).toContain('opts.leastAgreeing');
    expect(changed[8]).toContain('opts.leastAgreeing');
  });

  it('stops the build when Splat.js has changed', () => {
    expect(() => fixSolver('const K0 = 1;')).toThrow(/has changed/);
  });
});
