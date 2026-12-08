import { describe, expect, it } from 'vitest';
import { type RecentGame, freshGames, gameStat, outcomeOf, phaseOf, progressStats, upsertRecent } from '../src/progress';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const END = '8/5k2/8/8/8/8/2R2K2/8 w - - 0 50';

const game = (i: number, side: 'white' | 'black' | null, result: string, acc: number | null, opening?: string): RecentGame => ({
  id: `g${i}`,
  white: 'A',
  black: 'B',
  result,
  date: '',
  side,
  pgn: '',
  acc: null,
  at: i,
  st: acc == null && !opening ? undefined : { acc, elo: 1000 + i, counts: { mistake: 1, blunder: i % 2 }, phases: [0, 1, i % 2], opening },
});

describe('progress', () => {
  it('outcomeOf : du point de vue du joueur', () => {
    expect(outcomeOf({ side: 'white', result: '1-0' })).toBe('w');
    expect(outcomeOf({ side: 'black', result: '1-0' })).toBe('l');
    expect(outcomeOf({ side: 'black', result: '1/2-1/2' })).toBe('d');
    expect(outcomeOf({ side: null, result: '1-0' })).toBeNull();
    expect(outcomeOf({ side: 'white', result: '*' })).toBeNull();
  });

  it('phaseOf : ouverture, milieu, finale', () => {
    expect(phaseOf(5, START)).toBe(0);
    expect(phaseOf(40, START)).toBe(1);
    expect(phaseOf(10, END)).toBe(2);
  });

  it('gameStat : ne compte que le camp du joueur', () => {
    const st = gameStat(
      [
        { mover: 'white', quality: 'blunder', ply: 3, fenBefore: START },
        { mover: 'black', quality: 'blunder', ply: 4, fenBefore: START },
        { mover: 'white', quality: 'best', ply: 41, fenBefore: START },
        { mover: 'white', quality: 'mistake', ply: 61, fenBefore: END },
      ],
      'white',
      82.5,
      1400,
      'Partie italienne',
    );
    expect(st.counts).toEqual({ blunder: 1, best: 1, mistake: 1 });
    expect(st.phases).toEqual([1, 0, 1]);
    expect(st.opening).toBe('Partie italienne');
  });

  it('progressStats : bilan, moyennes et ouvertures', () => {
    const list = [
      game(1, 'white', '1-0', 70, 'Partie italienne: Giuoco Piano'),
      game(2, 'black', '1-0', 80, 'Défense sicilienne'),
      game(3, 'white', '1/2-1/2', 90, 'Partie italienne'),
      game(4, null, '1-0', 99),
      game(5, 'white', '0-1', null),
    ];
    const p = progressStats(list);
    expect([p.games, p.w, p.d, p.l]).toEqual([4, 1, 1, 2]);
    expect(p.analysed).toBe(3);
    expect(p.series.map(s => s.acc)).toEqual([70, 80, 90]);
    expect(p.acc).toBeCloseTo(80);
    expect(p.accPrev).toBeNull();
    expect(p.perGame.mistake).toBe(1);
    expect(p.openings[0]).toMatchObject({ name: 'Partie italienne', n: 2, w: 1, d: 1, l: 0, acc: 80 });
    expect(p.phases[0] + p.phases[1] + p.phases[2]).toBeCloseTo(1);
  });

  it('upsertRecent : remplace et plafonne', () => {
    let l: RecentGame[] = [];
    for (let i = 0; i < 5; i++) l = upsertRecent(l, game(i, 'white', '1-0', null), 3);
    expect(l.map(r => r.id)).toEqual(['g4', 'g3', 'g2']);
    l = upsertRecent(l, game(2, 'black', '0-1', null), 3);
    expect(l.map(r => r.id)).toEqual(['g2', 'g4', 'g3']);
  });

  it('freshGames : les plus récentes pas encore vues', () => {
    const gs = [
      { id: 'a', date: 1 },
      { id: 'b', date: 3 },
      { id: 'c', date: 2 },
    ];
    expect(freshGames(gs, new Set(['b']), 5).map(g => g.id)).toEqual(['c', 'a']);
    expect(freshGames(gs, new Set(), 1).map(g => g.id)).toEqual(['b']);
  });
});
