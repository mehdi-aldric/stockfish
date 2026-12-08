import { describe, expect, it } from 'vitest';
import {
  type Exercise,
  addExercises,
  dayKey,
  dueExercises,
  lastWeek,
  markActive,
  parseLichessDaily,
  progress,
  recordExercise,
  streak,
  themeLabels,
} from '../src/train/store';

const T0 = new Date(2026, 11, 8, 15).getTime();
const DAY = 86_400_000;
const ex = (id: string, quality: Exercise['quality'] = 'mistake', box = 0, due = 0): Exercise => ({
  id,
  fen: '8/8/8/8/8/8/8/8 w - - 0 1',
  moves: ['e2e4'],
  played: 'Fxe5',
  quality,
  opp: 'X',
  moveNo: 10,
  gameId: 'g',
  added: 0,
  box,
  due,
  tries: 0,
  solved: 0,
});

describe('exercices', () => {
  it('ajoute sans doublon, les nouveaux en premier', () => {
    const l = addExercises([ex('a')], [ex('b'), ex('a'), ex('b')]);
    expect(l.map(e => e.id)).toEqual(['b', 'a']);
  });

  it('trie les exercices dus : boîte, gravité, retard', () => {
    const l = [ex('m', 'mistake'), ex('b', 'blunder'), ex('later', 'blunder', 0, T0 + 1), ex('known', 'blunder', 2)];
    expect(dueExercises(l, T0).map(e => e.id)).toEqual(['b', 'm', 'known']);
  });

  it('réussi : boîte suivante et révision espacée ; raté : retour à zéro, revu bientôt', () => {
    let l = [ex('a')];
    l = recordExercise(l, 'a', true, T0);
    expect(l[0]).toMatchObject({ box: 1, due: T0 + DAY, tries: 1, solved: 1 });
    l = recordExercise(l, 'a', true, T0);
    expect(l[0].due).toBe(T0 + 3 * DAY);
    l = recordExercise(l, 'a', false, T0);
    expect(l[0]).toMatchObject({ box: 0, tries: 3, solved: 2 });
    expect(l[0].due).toBeGreaterThan(T0);
    expect(l[0].due).toBeLessThan(T0 + DAY);
  });

  it('compte les exercices acquis', () => {
    expect(progress([ex('a', 'mistake', 3), ex('b'), ex('c', 'mistake', 5)])).toEqual({ total: 3, mastered: 2 });
  });
});

describe('série de jours', () => {
  it('compte les jours consécutifs, même si aujourd’hui n’est pas encore joué', () => {
    const days = [T0 - 3 * DAY, T0 - 2 * DAY, T0 - DAY].map(dayKey);
    expect(streak(days, T0)).toEqual({ count: 3, today: false });
    expect(streak(markActive(days, T0), T0)).toEqual({ count: 4, today: true });
  });

  it('un trou casse la série', () => {
    const days = [T0 - 4 * DAY, T0 - 2 * DAY].map(dayKey);
    expect(streak(days, T0).count).toBe(0);
  });

  it('marque un jour une seule fois', () => {
    const d = markActive(markActive([], T0), T0 + 1000);
    expect(d).toEqual([dayKey(T0)]);
  });

  it('semaine : 7 jours, aujourd’hui en dernier', () => {
    const w = lastWeek([dayKey(T0), dayKey(T0 - 2 * DAY)], T0);
    expect(w).toHaveLength(7);
    expect(w.map(d => d.on)).toEqual([false, false, false, false, true, false, true]);
    expect(w[6].label).toBe('M'); // 8 décembre 2026 : un mardi
  });
});

describe('défi du jour', () => {
  it('lit la réponse de Lichess', () => {
    const json = {
      puzzle: {
        id: 'RraDC',
        rating: 1791,
        solution: ['f6d4', 'c2c1', 'f2d2'],
        themes: ['endgame', 'short', 'advantage', 'quietMove'],
        fen: '5r1k/p5p1/2p2b1p/8/2Q5/1P4PP/P1RB1qPK/8 b - - 0 1',
        lastMove: 'c1c2',
      },
    };
    const p = parseLichessDaily(json, '2026-12-08')!;
    expect(p).toMatchObject({ id: 'RraDC', rating: 1791, moves: ['f6d4', 'c2c1', 'f2d2'], lastMove: 'c1c2' });
    expect(themeLabels(p.themes)).toEqual(['Finale', 'Coup calme']);
    expect(parseLichessDaily({}, 'x')).toBeNull();
  });
});
