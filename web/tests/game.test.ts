import { describe, expect, it } from 'vitest';
import { Game } from '../src/chess/game';

describe('Game', () => {
  it('annuler / rétablir / aller à un coup', () => {
    const g = new Game();
    g.play('e2e4'); g.play('e7e5'); g.play('Nf3');
    expect(g.ply).toBe(3);
    g.back(); g.back();
    expect(g.lastMove?.san).toBe('e4');
    g.forward();
    expect(g.lastMove?.san).toBe('e5');
    g.goto(0);
    expect(g.fen).toBe(g.startFen);
  });
  it('rejouer le même coup garde la suite, un autre la remplace', () => {
    const g = new Game();
    g.play('e2e4'); g.play('e7e5');
    g.goto(1);
    g.play('e7e5');
    expect(g.moves).toHaveLength(2);
    g.goto(1);
    g.play('c7c5');
    expect(g.moves.map(m => m.san)).toEqual(['e4', 'c5']);
  });
  it('coup illégal refusé', () => {
    expect(new Game().play('e2e5')).toBeNull();
  });
  it('PGN aller-retour, y compris depuis une position posée', () => {
    const g = new Game('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    g.play('a7a8q');
    const pgn = g.pgn();
    expect(pgn).toContain('[FEN "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"]');
    const g2 = Game.fromPgn(pgn);
    expect(g2.moves.map(m => m.san)).toEqual(['a8=Q+']);
    expect(g2.startFen).toBe(g.startFen);
  });
  it('JSON', () => {
    const g = new Game();
    g.play('d2d4'); g.play('d7d5'); g.back();
    const g2 = Game.fromJSON(g.toJSON());
    expect(g2.ply).toBe(1);
    expect(g2.moves).toHaveLength(2);
  });
});
