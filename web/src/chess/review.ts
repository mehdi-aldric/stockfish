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

/** Elo moyen vers lequel on ramène les estimations sur peu de coups. */
export const ELO_PRIOR = 1500;
/** Nombre de coups « fictifs » au niveau moyen (plus il est grand, plus l'estimation est prudente). */
export const ELO_PRIOR_MOVES = 10;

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
/**
 * Précision « façon Chess.com », étalonnée sur 35 parties réelles dont
 * Chess.com publie la précision (écart moyen ≈ 5 points contre 8 avec la
 * formule Lichess) : chaque coup vaut 100·e^(−0,15 × points attendus perdus
 * en %), la courbe des points attendus dépendant du classement (voir
 * accSlope), et la partie est la moyenne géométrique des coups.
 */
export const ACC_DECAY = 0.15;
/** Classement supposé quand l'en-tête PGN n'en donne pas. */
export const DEFAULT_RATING = 1000;
export function accSlope(rating = DEFAULT_RATING): number {
  const r = Math.max(400, Math.min(3000, rating));
  return 0.001 + 0.0000009 * r;
}
export function calibratedAccuracy(
  cps: number[],
  movers: Array<'white' | 'black'>,
  ratings: Partial<Record<'white' | 'black', number>> = {},
): Record<'white' | 'black', number | null> {
  const logs: Record<'white' | 'black', number[]> = { white: [], black: [] };
  for (let i = 0; i < movers.length && i + 1 < cps.length; i++) {
    const side = movers[i];
    const k = accSlope(ratings[side]);
    const ep = (cp: number) => {
      const w = 1 / (1 + Math.exp(-k * Math.max(-1000, Math.min(1000, cp))));
      return side === 'white' ? w : 1 - w;
    };
    const loss = Math.max(0, ep(cps[i]) - ep(cps[i + 1]));
    const a = 100 * Math.exp(-ACC_DECAY * loss * 100);
    logs[side].push(Math.log(Math.max(1, a)));
  }
  const out: Record<'white' | 'black', number | null> = { white: null, black: null };
  for (const side of ['white', 'black'] as const) {
    const l = logs[side];
    if (l.length) out[side] = Math.round(Math.exp(l.reduce((s, x) => s + x, 0) / l.length) * 10) / 10;
  }
  return out;
}

/**
 * Elo de la partie d'après la précision : courbe par paliers étalonnée sur
 * 118 parties Chess.com (moyenne ≈ classement réel des joueurs) et sur leurs
 * « classements de partie » (66,7 % → ≈ 250, 79,9 % → ≈ 1150).
 */
const ACC_ELO: Array<[number, number]> = [
  [63.8, 100],
  [70.5, 500],
  [85, 1370],
  [90, 1950],
  [95, 2600],
  [98, 3000],
];
export function eloFromAccuracy(acc: number): number {
  if (acc <= ACC_ELO[0][0]) return ACC_ELO[0][1];
  for (let i = 1; i < ACC_ELO.length; i++) {
    const [a0, e0] = ACC_ELO[i - 1];
    const [a1, e1] = ACC_ELO[i];
    if (acc <= a1) return e0 + ((e1 - e0) * (acc - a0)) / (a1 - a0);
  }
  return ACC_ELO[ACC_ELO.length - 1][1];
}

/**
 * Bilan par camp : précision, perte moyenne, Elo estimé et coups par qualité.
 * `priors` : classements connus des joueurs (en-têtes PGN) ; ils règlent la
 * courbe de précision et servent de point de départ à l'Elo (sinon 1500).
 * `scale` : 'lichess' garde la précision de Lichess.
 */
export function summarize(
  moves: ReviewMove[],
  priors: Partial<Record<'white' | 'black', number>> = {},
  scale: 'chesscom' | 'lichess' = 'chesscom',
): Record<'white' | 'black', SideSummary> {
  const out = {
    white: { accuracy: null, counts: emptyCounts(), moves: 0, acpl: null, elo: null } as SideSummary,
    black: { accuracy: null, counts: emptyCounts(), moves: 0, acpl: null, elo: null } as SideSummary,
  };
  const valid = (r?: number) => (r && r >= 100 && r <= 3500 ? r : undefined);
  const rated = { white: valid(priors.white), black: valid(priors.black) };
  const losses: Record<'white' | 'black', number[]> = { white: [], black: [] };
  const played = { white: 0, black: 0 };
  const cpOk = moves.length > 0 && moves.every(m => m.cpBefore !== undefined && m.cpAfter !== undefined);
  for (const m of moves) {
    const sign = m.mover === 'white' ? 1 : -1;
    if (!m.book && m.cpBefore !== undefined && m.cpAfter !== undefined && Math.abs(m.cpBefore) < DECIDED_CP)
      losses[m.mover].push(Math.max(0, sign * (m.cpBefore - m.cpAfter)));
    if (!m.book) played[m.mover]++;
    out[m.mover].moves++;
    if (m.quality) out[m.mover].counts[m.quality]++;
  }
  // Précision : à partir des centipions si on les a, sinon des chances de gain.
  const cps = cpOk
    ? [moves[0].cpBefore!, ...moves.map(m => m.cpAfter!)]
    : moves.length
      ? [m2cp(moves[0].wcBefore), ...moves.map(m => m2cp(m.wcAfter))]
      : [];
  const acc =
    scale === 'lichess'
      ? gameAccuracy(cps, moves[0]?.mover !== 'black')
      : calibratedAccuracy(
          cps,
          moves.map(m => m.mover),
          rated,
        );
  for (const side of ['white', 'black'] as const) {
    out[side].accuracy = out[side].moves ? acc[side] : null;
    const l = losses[side];
    if (l.length) out[side].acpl = Math.round(l.reduce((s, x) => s + x, 0) / l.length);
    // Elo : courbe précision → Elo, ramenée vers le classement connu (ou 1500)
    // quand peu de coups hors théorie ont été joués.
    const a = out[side].accuracy;
    const n = played[side];
    if (a !== null && n > 0) {
      const p0 = rated[side] ?? ELO_PRIOR;
      const raw = eloFromAccuracy(a);
      out[side].elo = Math.round((p0 + ((raw - p0) * n) / (n + ELO_PRIOR_MOVES)) / 10) * 10;
    }
  }
  return out;
}

/** Inverse des chances de gain (-1…1) vers des centipions. */
function m2cp(wc: number): number {
  const w = Math.max(-0.9999, Math.min(0.9999, wc));
  return -Math.log(2 / (w + 1) - 1) / 0.00368208;
}
