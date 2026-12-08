import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { __test, explainMove } from '../src/chess/explain';

const fenAfter = (moves: string[]) => {
  const c = new Chess();
  for (const m of moves) c.move(m);
  return c.fen();
};

describe('explication des coups', () => {
  it('repère le mat permis (Coup du berger)', () => {
    const fen = fenAfter(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5']);
    const e = explainMove({
      fenBefore: fen,
      uci: 'g8f6',
      quality: 'blunder',
      before: { type: 'cp', value: 0 },
      after: { type: 'mate', value: 1 },
      bestPv: ['g7g6', 'h5f3', 'g8f6'],
      afterPv: ['h5f7'],
    })!;
    expect(e.title).toContain('**Cf6**');
    expect(e.title).toContain('gaffe');
    expect(e.tags).toContain('Mat en 1');
    expect(e.lines[0]).toContain('mat en 1');
    expect(e.lines.join(' ')).toContain('**g6**');
  });

  it('repère la pièce laissée en prise', () => {
    const fen = fenAfter(['e4', 'e5']);
    const e = explainMove({
      fenBefore: fen,
      uci: 'f1a6',
      quality: 'blunder',
      before: { type: 'cp', value: 30 },
      after: { type: 'cp', value: -280 },
      bestPv: ['g1f3'],
      afterPv: ['b7a6', 'g1f3'],
    })!;
    expect(e.tags).toContain('Pièce en prise');
    expect(e.lines.join(' ')).toContain('une pièce');
    expect(e.lines.join(' ')).toContain('**bxa6**');
  });

  it('repère une fourchette jouée', () => {
    const e = explainMove({
      fenBefore: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
      uci: 'b5c7',
      quality: 'best',
      before: { type: 'cp', value: 0 },
      after: { type: 'cp', value: 400 },
      bestPv: ['b5c7', 'e8d7', 'c7a8'],
      afterPv: ['e8d7', 'c7a8'],
    })!;
    expect(e.tags).toContain('Fourchette');
    expect(e.lines[0]).toMatch(/Fourchette.*roi.*tour|Fourchette.*tour.*roi/);
    expect(e.title).toBe('**Cc7+** est le meilleur coup');
  });

  it('repère un clouage', () => {
    const c = new Chess(fenAfter(['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4']));
    expect(__test.pinBy(c, 'b4')).toEqual(['n', 'k']);
  });

  it('explique le roque et les coups théoriques', () => {
    const fen = fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']);
    const e = explainMove({
      fenBefore: fen,
      uci: 'e1g1',
      quality: 'book',
      before: { type: 'cp', value: 20 },
      after: { type: 'cp', value: 20 },
      bestPv: ['e1g1'],
      afterPv: ['g8f6'],
      opening: 'Partie italienne',
    })!;
    expect(e.title).toContain('théorique');
    expect(e.lines[0]).toContain('Partie italienne');
    expect(e.lines.join(' ')).toContain('roi à l\'abri');
  });

  it('propose le meilleur coup et son idée après une imprécision', () => {
    // Les Noirs ont laissé le cavalier e5 sans défense ; les Blancs jouent ailleurs.
    const fen = 'r1bqkb1r/pppp1ppp/5n2/4n3/4P3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 4';
    const e = explainMove({
      fenBefore: fen,
      uci: 'g1f3',
      quality: 'mistake',
      before: { type: 'cp', value: 300 },
      after: { type: 'cp', value: 40 },
      bestPv: ['d2d4', 'e5c6', 'd4d5'],
      afterPv: ['e5f3', 'd1f3'],
    })!;
    expect(e.title).toContain('une erreur');
    expect(e.bestLine?.[0]).toBe('d2d4');
    expect(e.lines.join(' ')).toContain('Mieux : **d4**');
  });

  it('décrit le matériel en mots', () => {
    expect(__test.materialWords(2, ['r'])).toBe('la qualité');
    expect(__test.materialWords(3, ['n'])).toBe('une pièce');
    expect(__test.materialWords(9, ['q'])).toBe('la dame');
    expect(__test.materialWords(1, ['p'])).toBe('un pion');
  });
});
