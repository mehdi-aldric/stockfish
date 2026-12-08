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
  /** Points attendus perdus (0–1, courbe fixe ELO_SLOPE) : base de l'estimation d'Elo. */
  epLoss?: number;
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

/** Pente de la courbe des points attendus utilisée pour l'Elo (calibration). */
export const ELO_SLOPE = 0.0018;

/**
 * Elo d'après la perte moyenne de points attendus par coup :
 * Elo ≈ 1198 · (−ln perte) − 3019, calé sur des « classements de partie »
 * Chess.com réels ; borné à 400–3000.
 */
export function eloFromEpLoss(avg: number): number {
  const e = 1198 * -Math.log(Math.max(avg, 0.004)) - 3019;
  return Math.max(400, Math.min(3000, e));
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
export function strictElo(acpl: number, moves: number, prior = ELO_PRIOR): number | null {
  if (moves <= 0) return null;
  const raw = eloFromAcpl(acpl);
  const e = prior + ((raw - prior) * moves) / (moves + ELO_PRIOR_MOVES);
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
  great: 0,
  best: 0,
  excellent: 0,
  good: 0,
  book: 0,
  miss: 0,
  inaccuracy: 0,
  mistake: 0,
  blunder: 0,
});

/** Pourcentage de gain (0–100) d'après les centipions, bornés à ±1000 (Lichess). */
export function winPercent(cp: number): number {
  const c = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

/**
 * Précision d'un coup d'après la perte de pourcentage de gain (Lichess) :
 * 100 si rien n'est perdu, sinon courbe exponentielle + 1 point de « bonus
 * d'incertitude » (l'analyse n'est jamais parfaite), bornée à 0–100.
 */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const a = 103.1668100711649 * Math.exp(-0.04354415386753951 * (winBefore - winAfter)) - 3.166924740191411 + 1;
  return Math.max(0, Math.min(100, a));
}

const stdDev = (xs: number[]) => {
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
};

/**
 * Précision de partie, reproduction de `gameAccuracy` de Lichess : moyenne de
 * la moyenne pondérée par la volatilité (les moments tendus comptent plus) et
 * de la moyenne harmonique (une grosse faute pèse lourd).
 * `cps` : évaluations de toutes les positions, départ compris (point de vue des
 * Blancs, mats = ±1000). `whiteFirst` : les Blancs jouent le premier coup.
 */
export function gameAccuracy(cps: number[], whiteFirst = true): Record<'white' | 'black', number | null> {
  const wins = cps.map(winPercent);
  const out: Record<'white' | 'black', number | null> = { white: null, black: null };
  if (wins.length < 2) return out;
  const size = Math.max(2, Math.min(8, Math.floor((cps.length - 1) / 10)));
  const windows: number[][] = [];
  for (let i = 0; i < Math.min(size, wins.length) - 2; i++) windows.push(wins.slice(0, size));
  for (let i = 0; i + size <= wins.length; i++) windows.push(wins.slice(i, i + size));
  if (wins.length < size) windows.push(wins.slice());
  const weights = windows.map(w => Math.max(0.5, Math.min(12, stdDev(w))));
  const per: Record<'white' | 'black', Array<[number, number]>> = { white: [], black: [] };
  for (let i = 0; i + 1 < wins.length && i < weights.length; i++) {
    const white = (i % 2 === 0) === whiteFirst;
    const [prev, next] = [wins[i], wins[i + 1]];
    const acc = white ? moveAccuracy(prev, next) : moveAccuracy(100 - prev, 100 - next);
    per[white ? 'white' : 'black'].push([acc, weights[i]]);
  }
  for (const side of ['white', 'black'] as const) {
    const xs = per[side];
    if (!xs.length) continue;
    const weighted = xs.reduce((s, [a, w]) => s + a * w, 0) / xs.reduce((s, [, w]) => s + w, 0);
    const harmonic = xs.length / xs.reduce((s, [a]) => s + 1 / Math.max(1, a), 0);
    out[side] = Math.round(((weighted + harmonic) / 2) * 10) / 10;
  }
  return out;
}

/**
 * Au-delà de cet écart (centipions), la partie est jouée : les coups n'y disent
 * plus rien du niveau (tout coup « gagne », l'évaluation est plafonnée).
 */
export const DECIDED_CP = 600;

/**
 * Bilan par camp : précision (méthode Lichess), perte moyenne, Elo estimé et
 * coups par qualité. `priors` : classements connus des joueurs (en-têtes PGN),
 * point de départ de l'estimation d'Elo à la place de 1500.
 */
export function summarize(
  moves: ReviewMove[],
  priors: Partial<Record<'white' | 'black', number>> = {},
): Record<'white' | 'black', SideSummary> {
  const out = {
    white: { accuracy: null, counts: emptyCounts(), moves: 0, acpl: null, elo: null } as SideSummary,
    black: { accuracy: null, counts: emptyCounts(), moves: 0, acpl: null, elo: null } as SideSummary,
  };
  const losses: Record<'white' | 'black', number[]> = { white: [], black: [] };
  const epl: Record<'white' | 'black', number[]> = { white: [], black: [] };
  const cpOk = moves.length > 0 && moves.every(m => m.cpBefore !== undefined && m.cpAfter !== undefined);
  for (const m of moves) {
    const sign = m.mover === 'white' ? 1 : -1;
    // Elo : seulement les coups hors théorie joués quand la partie était encore disputée.
    if (!m.book && m.cpBefore !== undefined && m.cpAfter !== undefined && Math.abs(m.cpBefore) < DECIDED_CP)
      losses[m.mover].push(Math.max(0, sign * (m.cpBefore - m.cpAfter)));
    if (!m.book && m.epLoss !== undefined) epl[m.mover].push(m.epLoss);
    out[m.mover].moves++;
    if (m.quality) out[m.mover].counts[m.quality]++;
  }
  // Précision : à partir des centipions si on les a, sinon des chances de gain.
  const cps = cpOk
    ? [moves[0].cpBefore!, ...moves.map(m => m.cpAfter!)]
    : moves.length
      ? [m2cp(moves[0].wcBefore), ...moves.map(m => m2cp(m.wcAfter))]
      : [];
  const acc = gameAccuracy(cps, moves[0]?.mover !== 'black');
  for (const side of ['white', 'black'] as const) {
    out[side].accuracy = out[side].moves ? acc[side] : null;
    const l = losses[side];
    if (l.length) {
      const acpl = l.reduce((s, x) => s + x, 0) / l.length;
      out[side].acpl = Math.round(acpl);
      const prior = priors[side];
      out[side].elo = strictElo(acpl, l.length, prior && prior >= 100 && prior <= 3500 ? prior : ELO_PRIOR);
    }
    // Estimation par les points attendus (plus proche de Chess.com) quand on les a.
    const e = epl[side];
    if (e.length) {
      const avg = e.reduce((s, x) => s + x, 0) / e.length;
      const prior = priors[side];
      const p0 = prior && prior >= 100 && prior <= 3500 ? prior : ELO_PRIOR;
      const raw = eloFromEpLoss(avg);
      out[side].elo = Math.round((p0 + ((raw - p0) * e.length) / (e.length + ELO_PRIOR_MOVES)) / 10) * 10;
    }
  }
  return out;
}

/** Inverse des chances de gain (-1…1) vers des centipions. */
function m2cp(wc: number): number {
  const w = Math.max(-0.9999, Math.min(0.9999, wc));
  return -Math.log(2 / (w + 1) - 1) / 0.00368208;
}
