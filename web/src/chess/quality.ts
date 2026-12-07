import { Chess, type Square } from 'chess.js';
import { type Score, winningChances } from '../engine/uci';

export type Quality = 'brilliant' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export const QUALITY_INFO: Record<Quality, { label: string; symbol: string; color: string }> = {
  brilliant: { label: 'Brillant', symbol: '!!', color: '#1baca6' },
  best: { label: 'Meilleur', symbol: '★', color: '#5c8bb0' },
  good: { label: 'Bon', symbol: '✓', color: '#81b64c' },
  inaccuracy: { label: 'Imprécision', symbol: '?!', color: '#e6b400' },
  mistake: { label: 'Erreur', symbol: '?', color: '#e58f2a' },
  blunder: { label: 'Gaffe', symbol: '??', color: '#ca3431' },
};

/** Évaluation d'une position, toujours du point de vue des Blancs. */
export interface PositionEval {
  score: Score;
  depth: number;
  /** Meilleur coup (UCI) trouvé par le moteur dans cette position. */
  best?: string;
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/**
 * Le coup sacrifie-t-il du matériel ? La pièce jouée (hors pion) peut être
 * prise par une pièce de moindre valeur, ou n'est pas défendue, sans que ce
 * soit un simple échange.
 */
export function isSacrifice(fenBefore: string, uci: string): boolean {
  const chess = new Chess(fenBefore);
  let m;
  try {
    m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as 'q' | undefined });
  } catch {
    return false;
  }
  const moved = VALUE[m.promotion ?? m.piece];
  if (m.piece === 'p' && !m.promotion) return false;
  const captured = m.captured ? VALUE[m.captured] : 0;
  const to = m.to as Square;
  const me = m.color;
  const them = me === 'w' ? 'b' : 'w';
  const attackers = chess.attackers(to, them);
  if (!attackers.length) return false;
  const cheapest = Math.min(...attackers.map(sq => VALUE[chess.get(sq)!.type]));
  const defended = chess.attackers(to, me).length > 0;
  const loss = defended ? moved - cheapest : moved;
  return loss - captured >= 2;
}

/**
 * Qualité d'un coup d'après la perte de chances de gain (échelle -1…1, comme
 * Lichess) du camp qui a joué : ≥ 0,3 gaffe, ≥ 0,2 erreur, ≥ 0,1 imprécision.
 */
export function classifyMove(
  before: PositionEval,
  after: PositionEval,
  uci: string,
  mover: 'white' | 'black',
  fenBefore?: string,
): Quality {
  const sign = mover === 'white' ? 1 : -1;
  const wcBefore = sign * winningChances(before.score);
  const wcAfter = sign * winningChances(after.score);
  const loss = Math.max(0, wcBefore - wcAfter);
  if (loss >= 0.3) return 'blunder';
  if (loss >= 0.2) return 'mistake';
  if (loss >= 0.1) return 'inaccuracy';
  const isBest = before.best === uci || loss < 0.005;
  if (isBest && fenBefore && wcAfter > -0.1 && wcBefore < 0.9 && isSacrifice(fenBefore, uci)) return 'brilliant';
  return before.best === uci ? 'best' : 'good';
}
