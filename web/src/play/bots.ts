import type { CoachId } from '../ui/coaches';
import type { Score } from '../engine/uci';

/**
 * Les coachs adversaires. Stockfish ne descend pas sous 1320 Elo avec UCI_Elo :
 * on l'affaiblit nous-mêmes. Recherche courte en MultiPV, puis tirage parmi les
 * coups candidats (plus le coup est mauvais, moins il a de chances d'être joué),
 * avec de temps en temps un coup au hasard, comme un vrai joueur de ce niveau.
 * Les niveaux sont des estimations, pas des Elo mesurés.
 */
export interface BotProfile {
  elo: number;
  /** Profondeur de recherche. */
  depth: number;
  multipv: number;
  /** Probabilité de jouer un coup légal au hasard. */
  random: number;
  /** « Température » en centipions : plus elle est haute, plus les coups faibles passent. */
  temp: number;
  /** Temps de réflexion minimum affiché, en ms. */
  minDelay: number;
}

export const BOTS: Record<CoachId, BotProfile> = {
  charlotte: { elo: 400, depth: 4, multipv: 6, random: 0.22, temp: 220, minDelay: 900 },
  yassir: { elo: 800, depth: 6, multipv: 5, random: 0.11, temp: 130, minDelay: 900 },
  william: { elo: 1200, depth: 8, multipv: 5, random: 0.045, temp: 70, minDelay: 800 },
  henri: { elo: 1600, depth: 11, multipv: 4, random: 0.012, temp: 32, minDelay: 1100 },
};

/** Ordre de difficulté croissante. */
export const BOT_ORDER: CoachId[] = ['charlotte', 'yassir', 'william', 'henri'];

export interface Candidate {
  uci: string;
  /** Évaluation du point de vue du camp qui joue, en centipions (mat ≈ ±10 000). */
  cp: number;
}

export function scoreToCp(s: Score): number {
  if (s.type === 'mate') return s.value > 0 ? 10000 - s.value * 10 : -10000 - s.value * 10;
  return s.value;
}

/** Choisit le coup du coach. `cands` triés du meilleur au moins bon. */
export function pickBotMove(cands: Candidate[], legal: string[], p: BotProfile, rnd: () => number = Math.random): string | null {
  if (!legal.length) return null;
  if (!cands.length || rnd() < p.random) return legal[Math.floor(rnd() * legal.length)];
  const best = cands[0].cp;
  const w = cands.map(c => Math.exp(-Math.min(3000, best - c.cp) / p.temp));
  const total = w.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let i = 0; i < cands.length; i++) {
    r -= w[i];
    if (r <= 0) return cands[i].uci;
  }
  return cands[cands.length - 1].uci;
}

/** Bilan des matchs contre chaque coach. */
export type Record3 = { w: number; d: number; l: number };
export type MatchRecords = Partial<Record<CoachId, Record3>>;
