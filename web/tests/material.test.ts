import { describe, expect, it } from 'vitest';
import { capturedPieces } from '../src/chess/material';

describe('pièces prises', () => {
  it('rien au départ', () => {
    const r = capturedPieces('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(r.diff).toBe(0);
    expect(r.taken.white.p + r.taken.black.p).toBe(0);
  });
  it('compte les prises et l’avantage', () => {
    // Les Noirs ont perdu un cavalier et un pion, les Blancs un pion.
    const r = capturedPieces('r1bqkbnr/ppp1pppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1');
    expect(r.taken.black).toEqual({ p: 1, n: 1, b: 0, r: 0, q: 0 });
    expect(r.taken.white.p).toBe(1);
    expect(r.diff).toBe(3);
  });
  it('une promotion n’est pas un pion pris', () => {
    // Blancs : 7 pions + 2 dames (un pion promu).
    const r = capturedPieces('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPP1/RNBQKBNQ w - - 0 1');
    expect(r.taken.white.p).toBe(0);
    expect(r.taken.white.r).toBe(1);
    expect(r.diff).toBe(3);
  });
});
