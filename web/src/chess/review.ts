import { type Quality } from './quality';

export interface ReviewMove {
  mover: 'white' | 'black';
  /** Chances de gain des Blancs avant / après le coup, dans [-1, 1]. */
  wcBefore: number;
  wcAfter: number;
  /** Évaluations en centipions (point de vue des Blancs, mats = ±1000). */
  cpBefore?: number;
  cpAfter?: number;
  quality?: Quality;
  /** Coup de théorie (ouverture répertoriée) : exclu de l'estimation d'Elo. */
  book?: boolean;
}

export interface SideSummary {
  /** Précision 0–100 (formule de Lichess), ou null sans coup. */
  accuracy: number | null;
  counts: Record<Quality, number>;
  moves: number;
  /** Perte moyenne en centipions par coup (ACPL), ou null. */
  acpl: number | null;
  /** Elo estimé pour la partie, ou null (trop peu de coups). */
  elo: number | null;
}

/** Elo moyen vers lequel on ramène les estimations sur peu de coups. */
export const ELO_PRIOR = 1500;
/** Nombre de coups « fictifs » au niveau moyen (plus il est grand, plus l'estimation est prudente). */
export const ELO_PRIOR_MOVES = 10;

/**
 * Estimation stricte : la courbe ACPL → Elo est ramenée vers 1500 selon le
 * nombre de coups réellement joués hors théorie (une partie courte sans
 * erreur ne suffit pas à prouver un haut niveau).
 */
export function strictElo(acpl: number, moves: number): number | null {
  if (moves <= 0) return null;
  const raw = eloFromAcpl(acpl);
  const e = ELO_PRIOR + ((raw - ELO_PRIOR) * moves) / (moves + ELO_PRIOR_MOVES);
  return Math.round(e / 10) * 10;
}

/**
 * Elo estimé d'après la perte moyenne en centipions sur la partie :
 * Elo ≈ 5189 − 849·ln(ACPL), courbe calibrée sur 14 307 parties classées
 * (F. Bianco, 2024) ; bornée à 400–3200.
 */
export function eloFromAcpl(acpl: number): number {
  const e = 5189 - 849 * Math.log(Math.max(acpl, 1));
  return Math.round(Math.max(400, Math.min(3200, e)) / 10) * 10;
}

const emptyCounts = (): Record<Quality, number> => ({
  brilliant: 0,
  best: 0,
  good: 0,
  inaccuracy: 0,
  mistake: 0,
  blunder: 0,
});

/** Précision d'un coup d'après la perte de pourcentage de gain (Lichess). */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  const loss = Math.max(0, winBefore - winAfter);
  const a = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, a));
}

/** Bilan par camp : précision (moyenne arithmétique et harmonique) et nombre de coups par qualité. */
export function summarize(moves: ReviewMove[]): Record<'white' | 'black', SideSummary> {
  const out = {
    white: { accuracy: null, counts: emptyCounts(), moves: 0, acpl: null, elo: null } as SideSummary,
    black: { accuracy: null, counts: emptyCounts(), moves: 0, acpl: null, elo: null } as SideSummary,
  };
  const accs: Record<'white' | 'black', number[]> = { white: [], black: [] };
  const losses: Record<'white' | 'black', number[]> = { white: [], black: [] };
  for (const m of moves) {
    const sign = m.mover === 'white' ? 1 : -1;
    const before = 50 + 50 * sign * m.wcBefore;
    const after = 50 + 50 * sign * m.wcAfter;
    accs[m.mover].push(moveAccuracy(before, after));
    if (!m.book && m.cpBefore !== undefined && m.cpAfter !== undefined)
      losses[m.mover].push(Math.max(0, sign * (m.cpBefore - m.cpAfter)));
    out[m.mover].moves++;
    if (m.quality) out[m.mover].counts[m.quality]++;
  }
  for (const side of ['white', 'black'] as const) {
    const a = accs[side];
    if (!a.length) continue;
    const mean = a.reduce((s, x) => s + x, 0) / a.length;
    const harmonic = a.length / a.reduce((s, x) => s + 1 / Math.max(x, 1), 0);
    out[side].accuracy = Math.round(((mean + harmonic) / 2) * 10) / 10;
    const l = losses[side];
    if (l.length) {
      const acpl = l.reduce((s, x) => s + x, 0) / l.length;
      out[side].acpl = Math.round(acpl);
      out[side].elo = strictElo(acpl, l.length);
    }
  }
  return out;
}
