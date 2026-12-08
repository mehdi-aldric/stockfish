import { describe, expect, it } from 'vitest';
import { BOTS, pickBotMove, scoreToCp } from '../src/play/bots';
import { banter, turnKey } from '../src/play/banter';

const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe('coachs adversaires', () => {
  it('convertit les mats en grands scores', () => {
    expect(scoreToCp({ type: 'mate', value: 2 })).toBe(9980);
    expect(scoreToCp({ type: 'mate', value: -1 })).toBe(-9990);
    expect(scoreToCp({ type: 'cp', value: 35 })).toBe(35);
  });

  it('joue un coup au hasard selon la probabilité du niveau', () => {
    const cands = [{ uci: 'e2e4', cp: 50 }];
    expect(pickBotMove(cands, ['a2a3', 'e2e4'], BOTS.charlotte, seq([0.01, 0.1]))).toBe('a2a3');
  });

  it('Henri choisit presque toujours le meilleur coup', () => {
    const cands = [
      { uci: 'e2e4', cp: 60 },
      { uci: 'a2a3', cp: -200 },
    ];
    let best = 0;
    for (let i = 0; i < 200; i++) if (pickBotMove(cands, ['e2e4', 'a2a3'], BOTS.henri) === 'e2e4') best++;
    expect(best).toBeGreaterThan(185);
  });

  it('Charlotte joue plus souvent des coups faibles que Henri', () => {
    const cands = [
      { uci: 'e2e4', cp: 60 },
      { uci: 'd2d4', cp: -60 },
    ];
    const count = (id: 'charlotte' | 'henri') => {
      let n = 0;
      for (let i = 0; i < 400; i++) if (pickBotMove(cands, ['e2e4', 'd2d4'], { ...BOTS[id], random: 0 }) === 'd2d4') n++;
      return n;
    };
    expect(count('charlotte')).toBeGreaterThan(count('henri') + 50);
  });

  it('a une réplique pour chaque situation, sans répéter la précédente', () => {
    const a = banter('william', 'neutral', {}, () => 0);
    const b = banter('william', 'neutral', {}, () => 0);
    expect(a).not.toBe(b);
    expect(banter('charlotte', 'botCapture', { san: 'Cxe5' }, () => 0)).toContain('Cxe5');
  });

  it('réagit d’abord aux gaffes du joueur', () => {
    const base = { userLoss: 0, botLoss: 0, botEval: 0, userCapture: false, userCheck: false, botCapture: false, botCheck: false, botCastle: false };
    expect(turnKey({ ...base, userLoss: 400, botCapture: true })).toBe('userBlunder');
    expect(turnKey({ ...base, botCastle: true })).toBe('botCastle');
    expect(turnKey({ ...base, userLoss: null }, () => 0.9)).toBe('neutral');
  });
});
