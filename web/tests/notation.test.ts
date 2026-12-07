import { describe, expect, it } from 'vitest';
import { formatLine, parseUci, toFrench, uciLineToSan, uciToSan } from '../src/chess/notation';
import { START_FEN } from '../src/chess/setup';

describe('UCI → SAN', () => {
  it('convertit une ligne depuis la position de départ', () => {
    expect(uciLineToSan(START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'])).toEqual([
      'e4', 'e5', 'Nf3', 'Nc6', 'Bb5',
    ]);
  });
  it('gère le roque, la prise et l\'échec', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3';
    expect(uciLineToSan(fen, ['e1g1', 'g8f6', 'c4f7'])).toEqual(['O-O', 'Nf6', 'Bxf7+']);
  });
  it('gère la promotion', () => {
    expect(uciToSan('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7a8q')).toBe('a8=Q');
    expect(uciToSan('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7a8n')).toBe('a8=N');
  });
  it('s\'arrête au premier coup illégal', () => {
    expect(uciLineToSan(START_FEN, ['e2e4', 'e2e4', 'd2d4'])).toEqual(['e4']);
    expect(uciLineToSan(START_FEN, ['zzzz'])).toEqual([]);
  });
  it('limite le nombre de coups', () => {
    expect(uciLineToSan(START_FEN, ['e2e4', 'e7e5', 'g1f3'], 2)).toHaveLength(2);
  });
  it('parseUci', () => {
    expect(parseUci('e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
    expect(parseUci('e2e4')).toEqual({ from: 'e2', to: 'e4', promotion: undefined });
    expect(parseUci('e2')).toBeNull();
  });
});

describe('notation française', () => {
  it('traduit les pièces', () => {
    expect(toFrench('Nf3')).toBe('Cf3');
    expect(toFrench('Bxf7+')).toBe('Fxf7+');
    expect(toFrench('Qd8#')).toBe('Dd8#');
    expect(toFrench('Rae1')).toBe('Tae1');
    expect(toFrench('Kg1')).toBe('Rg1');
    expect(toFrench('exd8=Q+')).toBe('exd8=D+');
    expect(toFrench('O-O-O')).toBe('O-O-O');
  });
  it('formate avec les numéros de coups', () => {
    expect(formatLine(START_FEN, ['e4', 'e5', 'Nf3'], 'fr')).toBe('1. e4 e5 2. Cf3');
    const black = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 12';
    expect(formatLine(black, ['e5', 'Nf3', 'Nc6'], 'en')).toBe('12… e5 13. Nf3 Nc6');
  });
});
