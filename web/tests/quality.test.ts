import { describe, expect, it } from 'vitest';
import { classifyMove, isSacrifice } from '../src/chess/quality';
import { START_FEN } from '../src/chess/setup';
import { findOpening, positionKey } from '../src/chess/openings';
import { pointAt } from '../src/ui/graph';
import { soundForSan } from '../src/ui/sound';

const cp = (v: number) => ({ type: 'cp' as const, value: v });

describe('qualité des coups', () => {
  it('meilleur coup = coup du moteur', () => {
    expect(classifyMove({ score: cp(30), depth: 20, best: 'e2e4' }, { score: cp(28), depth: 20 }, 'e2e4', 'white')).toBe('best');
  });
  it('bon coup : perte faible', () => {
    expect(classifyMove({ score: cp(30), depth: 20, best: 'e2e4' }, { score: cp(10), depth: 20 }, 'd2d4', 'white')).toBe('good');
  });
  it('imprécision, erreur, gaffe selon la perte de chances de gain', () => {
    const before = { score: cp(0), depth: 20, best: 'e2e4' };
    expect(classifyMove(before, { score: cp(-60), depth: 20 }, 'a2a3', 'white')).toBe('inaccuracy');
    expect(classifyMove(before, { score: cp(-120), depth: 20 }, 'a2a3', 'white')).toBe('mistake');
    expect(classifyMove(before, { score: cp(-400), depth: 20 }, 'a2a3', 'white')).toBe('blunder');
  });
  it('tient compte du trait (les Noirs perdent quand le score monte)', () => {
    const before = { score: cp(0), depth: 20, best: 'e7e5' };
    expect(classifyMove(before, { score: cp(400), depth: 20 }, 'f7f6', 'black')).toBe('blunder');
    expect(classifyMove(before, { score: cp(-50), depth: 20 }, 'e7e5', 'black')).toBe('best');
  });
  it('rater un mat est une gaffe', () => {
    expect(
      classifyMove({ score: { type: 'mate', value: 2 }, depth: 20, best: 'd1h5' }, { score: cp(50), depth: 20 }, 'a2a3', 'white'),
    ).toBe('blunder');
  });
  it('détecte un sacrifice et le coup brillant', () => {
    // La dame blanche va en h7 (défendue par rien, prise par le roi) : sacrifice.
    const fen = 'r1b2rk1/pppp1ppp/2n5/4q3/8/3B1N2/PPP2PPP/R2Q1RK1 w - - 0 1';
    expect(isSacrifice(fen, 'd3h7')).toBe(true);
    expect(isSacrifice(START_FEN, 'e2e4')).toBe(false); // pion
    expect(isSacrifice(START_FEN, 'g1f3')).toBe(false); // non attaqué
    expect(
      classifyMove({ score: cp(150), depth: 20, best: 'd3h7' }, { score: cp(160), depth: 20 }, 'd3h7', 'white', fen),
    ).toBe('brilliant');
  });
});

describe('ouvertures', () => {
  const book = {
    [positionKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')]: ['B00', "King's Pawn Game"] as [string, string],
    [positionKey('rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2')]: ['B20', 'Sicilian Defense'] as [string, string],
  };
  it('trouve la position la plus avancée de la ligne', () => {
    const fens = [
      'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
      'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2',
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
    ];
    expect(findOpening(book, fens)).toEqual({ eco: 'B20', name: 'Sicilian Defense' });
    expect(findOpening(book, [START_FEN])).toBeNull();
  });
});

describe('graphique et sons', () => {
  it('pointAt', () => {
    expect(pointAt(0, 10)).toBe(0);
    expect(pointAt(1, 10)).toBe(9);
    expect(pointAt(0.5, 11)).toBe(5);
    expect(pointAt(2, 5)).toBe(4);
  });
  it('son selon le coup', () => {
    expect(soundForSan('Nf3', false)).toBe('move');
    expect(soundForSan('exd5', false)).toBe('capture');
    expect(soundForSan('O-O-O', false)).toBe('castle');
    expect(soundForSan('Qh5+', false)).toBe('check');
    expect(soundForSan('Qxf7#', true)).toBe('end');
  });
});
