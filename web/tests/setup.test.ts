import { describe, expect, it } from 'vitest';
import {
  START_FEN,
  emptySetup,
  epCandidates,
  fenToSetup,
  inCheck,
  isAttacked,
  possibleCastling,
  readBoard,
  setupToFen,
  validateSetup,
  writeBoard,
} from '../src/chess/setup';

const setup = (fen: string) => fenToSetup(fen);

describe('lecture / écriture FEN', () => {
  it('aller-retour sur la position de départ', () => {
    expect(writeBoard(readBoard(START_FEN))).toBe(START_FEN.split(' ')[0]);
  });
  it('position avec cases vides', () => {
    const b = '8/8/3k4/8/8/4K3/8/7R';
    expect(writeBoard(readBoard(b))).toBe(b);
    expect(readBoard(b).get('h1')).toEqual({ role: 'rook', color: 'white' });
  });
  it('setupToFen reconstruit la FEN de départ', () => {
    expect(setupToFen(setup(START_FEN))).toBe(START_FEN);
  });
});

describe('validation de position', () => {
  it('accepte la position de départ', () => {
    expect(validateSetup(setup(START_FEN))).toEqual([]);
  });
  it('échiquier vide : il manque les deux rois', () => {
    const errs = validateSetup(emptySetup());
    expect(errs).toHaveLength(2);
    expect(errs[0]).toMatch(/roi blanc/);
    expect(errs[1]).toMatch(/roi noir/);
  });
  it('refuse deux rois de la même couleur', () => {
    expect(validateSetup(setup('4k3/8/8/8/8/8/8/K3K3 w - - 0 1')).join()).toMatch(/2 rois blancs/);
  });
  it('refuse un pion sur la 1re ou la 8e rangée', () => {
    const errs = validateSetup(setup('P3k3/8/8/8/8/8/8/4K2p w - - 0 1'));
    expect(errs.join()).toMatch(/Pion interdit.*a8, h1/);
  });
  it("refuse que le camp qui n'a pas le trait soit en échec", () => {
    // Tour blanche donne échec au roi noir, mais c'est aux blancs de jouer.
    const s = setup('4k3/8/8/8/8/8/8/4R1K1 w - - 0 1');
    expect(validateSetup(s).join()).toMatch(/roi noir est en échec/);
    s.turn = 'black';
    expect(validateSetup(s)).toEqual([]);
  });
  it('refuse plus de 8 pions', () => {
    expect(validateSetup(setup('4k3/8/8/8/8/P7/PPPPPPPP/4K3 w - - 0 1')).join()).toMatch(/Trop de pions blancs/);
  });
  it('accepte une position de mat (analysable, pas illégale)', () => {
    expect(validateSetup(setup('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1'))).toEqual([]);
  });
});

describe('attaques et échecs', () => {
  it('détecte les attaques de chaque type de pièce', () => {
    const b = readBoard('8/8/8/3n4/8/8/8/8');
    expect(isAttacked(b, 'e3', 'black')).toBe(true); // cavalier
    expect(isAttacked(b, 'd4', 'black')).toBe(false);
    const p = readBoard('8/8/8/8/3P4/8/8/8');
    expect(isAttacked(p, 'e5', 'white')).toBe(true);
    expect(isAttacked(p, 'e3', 'white')).toBe(false);
    const bp = readBoard('8/8/8/3p4/8/8/8/8');
    expect(isAttacked(bp, 'c4', 'black')).toBe(true);
  });
  it('les pièces glissantes sont bloquées', () => {
    expect(inCheck(readBoard('4k3/8/8/8/8/8/8/4R1K1'), 'black')).toBe(true);
    expect(inCheck(readBoard('4k3/4p3/8/8/8/8/8/4R1K1'), 'black')).toBe(false);
    expect(inCheck(readBoard('4k3/8/8/8/B7/8/8/6K1'), 'black')).toBe(true);
  });
});

describe('roques et en passant', () => {
  it('détecte les roques possibles', () => {
    expect(possibleCastling(readBoard(START_FEN))).toEqual({ K: true, Q: true, k: true, q: true });
    expect(possibleCastling(readBoard('r3k3/8/8/8/8/8/8/4K2R'))).toEqual({ K: true, Q: false, k: false, q: true });
  });
  it('supprime les droits de roque incohérents dans la FEN', () => {
    const s = setup('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1');
    expect(setupToFen(s)).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
  });
  it('propose la case e.p. seulement si une prise est possible', () => {
    const b = readBoard('4k3/8/8/3pP3/8/8/8/4K3');
    expect(epCandidates(b, 'white')).toEqual(['d6']);
    expect(epCandidates(readBoard('4k3/8/8/3p4/8/8/8/4K3'), 'white')).toEqual([]);
    const s = { ...setup('4k3/8/8/3pP3/8/8/8/4K3 w - - 0 1'), ep: 'd6' as const };
    expect(setupToFen(s)).toBe('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    expect(setupToFen({ ...s, ep: 'a6' })).toContain(' - 0 1');
  });
  it('e.p. côté noir', () => {
    expect(epCandidates(readBoard('4k3/8/8/8/4Pp2/8/8/4K3'), 'black')).toEqual(['e3']);
  });
});
