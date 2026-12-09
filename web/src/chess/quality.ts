import { Chess, type Square } from 'chess.js';
import { type Score, winningChances } from '../engine/uci';

export type Quality =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

/** Icônes (grille 24 px, trait arrondi) pour les catégories sans signe d'échecs. */
export const QUALITY_ICONS = {
  star: '<path d="M12 3.5l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.4l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" fill="currentColor"/>',
  check: '<path d="M5 12.5 10 17.5 19.5 7"/>',
  thumb:
    '<path d="M7.5 10.5v9.5h-3v-9.5z"/><path d="M7.5 10.5 11 4c1.6 0 2.6 1.2 2.2 2.9l-.7 3.1h5.6a2 2 0 0 1 2 2.4l-1.2 5.9a2 2 0 0 1-2 1.7H7.5"/>',
  book: '<path d="M12 6.5C10 5 7 4.6 3.5 5.2v13.3c3.5-.6 6.5-.2 8.5 1.3 2-1.5 5-1.9 8.5-1.3V5.2C17 4.6 14 5 12 6.5z"/><path d="M12 6.5v13.3"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
} as const;

export const QUALITY_INFO: Record<Quality, { label: string; symbol: string; color: string; icon?: keyof typeof QUALITY_ICONS }> = {
  brilliant: { label: 'Brillant', symbol: '!!', color: '#14c1b4' },
  great: { label: 'Excellent', symbol: '!', color: '#4f8df7' },
  best: { label: 'Meilleur', symbol: '★', color: '#5dbb4b', icon: 'star' },
  excellent: { label: 'Très bien', symbol: '✓', color: '#88c743', icon: 'check' },
  good: { label: 'Bon', symbol: '👍', color: '#9db4a0', icon: 'thumb' },
  book: { label: 'Théorique', symbol: '≡', color: '#b59472', icon: 'book' },
  inaccuracy: { label: 'Imprécision', symbol: '?!', color: '#f5b524' },
  mistake: { label: 'Erreur', symbol: '?', color: '#ff8a3d' },
  miss: { label: 'Coup manqué', symbol: '✕', color: '#ff6b5b', icon: 'target' },
  blunder: { label: 'Gaffe', symbol: '??', color: '#e5383b' },
};

/** Signe d'un coup en HTML : signe d'échecs (!!, ?!…) ou icône. */
export function qualityGlyph(q: Quality, stroke = 2.6): string {
  const i = QUALITY_INFO[q];
  return i.icon
    ? `<svg class="qi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${QUALITY_ICONS[i.icon]}</svg>`
    : i.symbol;
}

/** Barème de classement des coups. */
export type Scale = 'chesscom' | 'lichess';

/**
 * Pente de la courbe « points attendus » selon le niveau : chez un joueur à
 * 900 Elo, une position à −3 n'est pas encore perdue ; chez un maître, si.
 * (Lichess utilise une pente fixe de 0,00368 pour tous.)
 */
export function epSlope(rating = 1500): number {
  // Recalée sur des bilans Chess.com réels (déc. 2026) : vers 600 Elo,
  // Chess.com compte bien plus d'erreurs qu'une courbe plate ne le ferait.
  const r = Math.max(400, Math.min(3000, rating));
  return 0.0025 + 0.0000004 * r;
}

/** Points attendus (0–1) du point de vue des Blancs. Mat = 1 ou 0. */
export function expectedPoints(s: Score, rating = 1500): number {
  if (s.type === 'mate') return s.value > 0 ? 1 : 0;
  return 1 / (1 + Math.exp(-epSlope(rating) * s.value));
}

export interface ClassifyOptions {
  scale?: Scale;
  /** Classement du joueur qui a joué le coup (pour la courbe des points attendus). */
  rating?: number;
  /** Score du 2e meilleur coup dans la position de départ (point de vue des Blancs). */
  second?: Score;
  /** Points attendus perdus par l'adversaire au coup précédent (pour « coup manqué »). */
  prevOppLoss?: number;
  /** Nombre de coups légaux dans la position de départ. */
  legalMoves?: number;
}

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
 * Qualité d'un coup. Barème Chess.com (défaut de l'app) : perte de « points
 * attendus » selon une courbe adaptée au niveau, ≤ 0,02 très bien, ≤ 0,05 bon,
 * ≤ 0,10 imprécision, ≤ 0,20 erreur, au-delà gaffe ; « excellent » = seul bon
 * coup ou punition immédiate d'une gaffe, « coup manqué » = ne pas punir la
 * faute de l'adversaire.
 * Barème Lichess : perte de chances de gain ≥ 0,1 / 0,2 / 0,3 et règles de mat.
 */
export function classifyMove(
  before: PositionEval,
  after: PositionEval,
  uci: string,
  mover: 'white' | 'black',
  fenBefore?: string,
  opts: ClassifyOptions = {},
): Quality {
  const sign = mover === 'white' ? 1 : -1;
  const isEngineBest = before.best === uci;
  if (opts.scale !== 'chesscom') {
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
    const isBest = isEngineBest || loss < 0.005;
    if (isBest && fenBefore && wcAfter > -0.1 && wcBefore < 0.9 && isSacrifice(fenBefore, uci)) return 'brilliant';
    return isEngineBest ? 'best' : 'good';
  }

  const ep = (sc: Score) => (mover === 'white' ? expectedPoints(sc, opts.rating) : 1 - expectedPoints(sc, opts.rating));
  const epBefore = ep(before.score);
  const epAfter = ep(after.score);
  let loss = Math.max(0, epBefore - epAfter);
  // Le coup choisi par le moteur ne peut pas être une faute : un écart vient
  // seulement d'évaluations de profondeurs différentes.
  if (isEngineBest) loss = 0;
  // Mat plus long ou position toujours matée : pas une faute en soi.
  if (before.score.type === 'mate' && after.score.type === 'mate' && Math.sign(before.score.value) === Math.sign(after.score.value))
    loss = 0;
  // Ne pas punir une faute de l'adversaire (on rend l'avantage qu'il venait d'offrir).
  if (loss > 0.1 && (opts.prevOppLoss ?? 0) >= 0.1 && epBefore > 0.6) return 'miss';
  if (loss > 0.2) return 'blunder';
  if (loss > 0.1) return 'mistake';
  if (loss > 0.05) return 'inaccuracy';
  // « Meilleur » = exactement le coup du moteur (comme Chess.com).
  if (isEngineBest || loss === 0) {
    if (fenBefore && epAfter > 0.45 && epBefore < 0.95 && isSacrifice(fenBefore, uci)) return 'brilliant';
    // Seul bon coup : le 2e choix du moteur aurait coûté cher.
    if (opts.second && (opts.legalMoves ?? 2) > 1 && epAfter > 0.3) {
      const secondLoss = epBefore - ep(opts.second);
      if (secondLoss >= 0.15) return 'great';
    }
    // Punir tout de suite une gaffe de l'adversaire (comme Chess.com).
    if ((opts.prevOppLoss ?? 0) >= 0.2 && epAfter >= 0.7) return 'great';
    return 'best';
  }
  return loss <= 0.02 ? 'excellent' : 'good';
}
