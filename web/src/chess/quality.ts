import { Chess, type Square } from 'chess.js';
import { type Score, winningChances } from '../engine/uci';

export type Quality = 'brilliant' | 'best' | 'good' | 'book' | 'inaccuracy' | 'mistake' | 'blunder';

export const QUALITY_INFO: Record<Quality, { label: string; symbol: string; color: string }> = {
  brilliant: { label: 'Brillant', symbol: '!!', color: '#1baca6' },
  best: { label: 'Meilleur', symbol: '★', color: '#5c8bb0' },
  good: { label: 'Bon', symbol: '✓', color: '#81b64c' },
  book: { label: 'Théorique', symbol: '≡', color: '#a88865' },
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

type Judgement = 'inaccuracy' | 'mistake' | 'blunder';

/**
 * Règles de Lichess pour les coups qui touchent à un mat (MateAdvice), du point
 * de vue du joueur : se faire mater alors qu'on était bien, ou laisser filer un
 * mat forcé. Un mat simplement plus long n'est pas une faute.
 */
export function mateJudgement(before: Score, after: Score, mover: 'white' | 'black'): Judgement | null | undefined {
  const sign = mover === 'white' ? 1 : -1;
  const pov = (s: Score): Score => ({ type: s.type, value: sign * s.value });
  const b = pov(before);
  const a = pov(after);
  const bCp = b.type === 'cp' ? b.value : 0;
  const aCp = a.type === 'cp' ? a.value : 0;
  // Mat subi devenu inévitable.
  if (b.type === 'cp' && a.type === 'mate' && a.value <= 0) return bCp < -999 ? 'inaccuracy' : bCp < -700 ? 'mistake' : 'blunder';
  // Mat forcé perdu.
  if (b.type === 'mate' && b.value > 0 && (a.type === 'cp' || a.value <= 0))
    return aCp > 999 ? 'inaccuracy' : aCp > 700 ? 'mistake' : 'blunder';
  // Deux mats, ou mat qui reste mat : pas de faute (undefined = règle non applicable).
  if (b.type === 'mate' || a.type === 'mate') return null;
  return undefined;
}

/**
 * Qualité d'un coup d'après la perte de chances de gain (échelle -1…1, comme
 * Lichess) du camp qui a joué : ≥ 0,3 gaffe, ≥ 0,2 erreur, ≥ 0,1 imprécision.
 * Les coups qui touchent à un mat suivent les règles de mat de Lichess.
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
  const mate = mateJudgement(before.score, after.score, mover);
  if (mate) return mate;
  if (mate === undefined) {
    if (loss >= 0.3) return 'blunder';
    if (loss >= 0.2) return 'mistake';
    if (loss >= 0.1) return 'inaccuracy';
  }
  const isBest = before.best === uci || loss < 0.005;
  if (isBest && fenBefore && wcAfter > -0.1 && wcBefore < 0.9 && isSacrifice(fenBefore, uci)) return 'brilliant';
  return before.best === uci ? 'best' : 'good';
}
