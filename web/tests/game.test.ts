import { describe, expect, it } from 'vitest';
import { Game } from '../src/chess/game';

const sans = (g: Game) => g.line().map(n => n.san);

describe('Game (arbre de variantes)', () => {
  it('annuler / rétablir / aller au début et à la fin', () => {
    const g = new Game();
    g.play('e2e4'); g.play('e7e5'); g.play('Nf3');
    expect(g.ply).toBe(3);
    g.back(); g.back();
    expect(g.lastMove?.san).toBe('e4');
    g.forward();
    expect(g.lastMove?.san).toBe('e5');
    g.toStart();
    expect(g.fen).toBe(g.startFen);
    g.toEnd();
    expect(g.lastMove?.san).toBe('Nf3');
  });

  it('un autre coup au milieu crée une variante sans effacer la suite', () => {
    const g = new Game();
    g.play('e2e4'); g.play('e7e5'); g.play('g1f3');
    g.toStart(); g.forward();
    const c5 = g.play('c7c5')!;
    expect(g.root.children[0].children.map(n => n.san)).toEqual(['e5', 'c5']);
    expect(g.isMainline(c5)).toBe(false);
    // La ligne principale est intacte
    g.goto(g.root.children[0].children[0].id);
    expect(sans(g)).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('rejouer un coup existant le suit au lieu de le dupliquer', () => {
    const g = new Game();
    g.play('e2e4'); g.play('e7e5');
    g.back();
    g.play('e7e5');
    expect(g.root.children[0].children).toHaveLength(1);
  });

  it('« avancer » retourne dans la dernière variante visitée', () => {
    const g = new Game();
    g.play('e2e4'); g.play('e7e5');
    g.back(); g.play('c7c5'); g.play('g1f3');
    g.back(); g.back();
    g.forward();
    expect(g.lastMove?.san).toBe('c5');
    expect(sans(g)).toEqual(['e4', 'c5', 'Nf3']);
  });

  it('promouvoir et supprimer une variante', () => {
    const g = new Game();
    g.play('e2e4'); g.play('e7e5');
    g.back();
    const c5 = g.play('c7c5')!;
    g.promote(c5);
    expect(g.root.children[0].children[0].san).toBe('c5');
    expect(g.isMainline(c5)).toBe(true);
    g.remove(c5);
    expect(g.lastMove?.san).toBe('e4');
    expect(g.root.children[0].children.map(n => n.san)).toEqual(['e5']);
  });

  it('coup illégal refusé', () => {
    expect(new Game().play('e2e5')).toBeNull();
  });

  it('PGN avec variantes', () => {
    const g = new Game();
    g.play('e2e4'); g.play('e7e5'); g.play('g1f3');
    g.back(); g.back();
    g.play('c7c5'); g.play('g1f3');
    expect(g.pgn()).toBe('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *');
    g.toStart();
    g.play('d2d4');
    expect(g.pgn()).toBe('1. e4 (1. d4) 1... e5 (1... c5 2. Nf3) 2. Nf3 *');
  });

  it('PGN aller-retour depuis une position posée', () => {
    const g = new Game('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    g.play('a7a8q');
    const pgn = g.pgn();
    expect(pgn).toContain('[FEN "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"]');
    const g2 = Game.fromPgn(pgn);
    expect(g2.line().map(m => m.san)).toEqual(['a8=Q+']);
    expect(g2.startFen).toBe(g.startFen);
  });

  it('JSON garde l’arbre, la position et la ligne principale', () => {
    const g = new Game();
    g.play('e2e4'); g.play('e7e5');
    g.back(); g.play('c7c5'); g.play('g1f3');
    g.back();
    const g2 = Game.fromJSON(JSON.parse(JSON.stringify(g.toJSON())));
    expect(g2.uciMoves()).toEqual(['e2e4', 'c7c5']);
    expect(g2.root.children[0].children.map(n => n.san)).toEqual(['e5', 'c5']);
    // « avancer » reste dans la variante où l'on était
    g2.toStart(); g2.forward(); g2.forward();
    expect(g2.lastMove?.san).toBe('c5');
  });

  it('lit l’ancien format linéaire', () => {
    const g = Game.fromJSON({ startFen: new Game().startFen, moves: ['d2d4', 'd7d5'], ply: 1 });
    expect(g.ply).toBe(1);
    expect(sans(g)).toEqual(['d4', 'd5']);
  });

  it('fromUci (lien partagé)', () => {
    const g = Game.fromUci(new Game().startFen, ['e2e4', 'e7e5', 'g1f3'], 2);
    expect(g.lastMove?.san).toBe('e5');
    expect(sans(g)).toEqual(['e4', 'e5', 'Nf3']);
  });
});

describe('triple répétition', () => {
  it('nulle quand la même position revient trois fois', () => {
    const g = new Game();
    for (const m of ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1']) g.play(m);
    expect(g.chess().isThreefoldRepetition()).toBe(false);
    g.play('f6g8');
    expect(g.chess().isThreefoldRepetition()).toBe(true);
    expect(g.chess().isGameOver()).toBe(true);
  });
  it('pas de répétition si un coup irréversible a eu lieu entre-temps', () => {
    const g = new Game();
    for (const m of ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'e2e4', 'e7e5', 'g1f3', 'g8f6', 'f3g1', 'f6g8']) g.play(m);
    expect(g.chess().isThreefoldRepetition()).toBe(false);
  });
});

describe('pgn : en-têtes conservés', () => {
  it('garde joueurs, Elo et résultat à l’aller-retour', () => {
    const g = Game.fromPgn('[White "Alice A"]\n[Black "Bob"]\n[WhiteElo "1500"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
    const h = Game.fromPgn(g.pgn()).headers;
    expect(h.White).toBe('Alice A');
    expect(h.WhiteElo).toBe('1500');
    expect(h.Result).toBe('1-0');
    expect(g.pgn().endsWith('1-0')).toBe(true);
  });
});
