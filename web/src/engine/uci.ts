import type { Color } from '../chess/types';

export interface Score {
  type: 'cp' | 'mate';
  /** centipions, ou nombre de coups avant le mat (signé). */
  value: number;
}

export interface InfoLine {
  depth: number;
  seldepth?: number;
  multipv: number;
  score: Score;
  bound?: 'lower' | 'upper';
  nodes?: number;
  nps?: number;
  time?: number;
  hashfull?: number;
  wdl?: [number, number, number];
  pv: string[];
}

const NUM_FIELDS = ['depth', 'seldepth', 'multipv', 'nodes', 'nps', 'time', 'hashfull'] as const;

/**
 * Analyse une ligne `info` de Stockfish. Ne renvoie que les lignes porteuses
 * d'une évaluation (avec `score`) ; ignore `info string`, `currmove`, etc.
 */
export function parseInfo(line: string): InfoLine | null {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'info' || t[1] === 'string') return null;
  const out: Partial<InfoLine> & { pv: string[] } = { pv: [], multipv: 1 };
  for (let i = 1; i < t.length; i++) {
    const tok = t[i];
    if ((NUM_FIELDS as readonly string[]).includes(tok)) {
      const n = Number(t[++i]);
      if (!Number.isFinite(n)) return null;
      (out as unknown as Record<string, number>)[tok] = n;
    } else if (tok === 'score') {
      const type = t[++i];
      const value = Number(t[++i]);
      if ((type !== 'cp' && type !== 'mate') || !Number.isFinite(value)) return null;
      out.score = { type, value };
      if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') {
        out.bound = t[++i] === 'lowerbound' ? 'lower' : 'upper';
      }
    } else if (tok === 'wdl') {
      out.wdl = [Number(t[i + 1]), Number(t[i + 2]), Number(t[i + 3])];
      i += 3;
    } else if (tok === 'pv') {
      out.pv = t.slice(i + 1);
      break;
    } else if (tok === 'string') {
      break;
    }
  }
  if (!out.score || out.depth === undefined) return null;
  return out as InfoLine;
}

export interface BestMove {
  best: string | null;
  ponder?: string;
}

export function parseBestMove(line: string): BestMove | null {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'bestmove') return null;
  const best = t[1] && t[1] !== '(none)' && t[1] !== '0000' ? t[1] : null;
  const res: BestMove = { best };
  if (t[2] === 'ponder' && t[3]) res.ponder = t[3];
  return res;
}

/** Stockfish note du point de vue du camp au trait ; on ramène au point de vue des Blancs. */
export function toWhitePov(score: Score, turn: Color): Score {
  return turn === 'white' ? score : { type: score.type, value: -score.value };
}

/** Chances de gain dans [-1, 1] (formule de Lichess). */
export function winningChances(score: Score): number {
  if (score.type === 'mate') {
    if (score.value === 0) return 0; // géré à part (mat déjà sur l'échiquier)
    return score.value > 0 ? 1 : -1;
  }
  const cp = Math.max(-1000, Math.min(1000, score.value));
  return 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;
}

/** Hauteur de la barre blanche (0–100 %). */
export function evalPercent(whiteScore: Score): number {
  return 50 + 50 * winningChances(whiteScore);
}

/** « +1.25 », « -0.40 », « 0.00 », « #3 », « #-3 ». Score attendu côté Blancs. */
export function formatScore(s: Score): string {
  if (s.type === 'mate') return s.value === 0 ? '#' : `#${s.value}`;
  const v = s.value / 100;
  if (Math.abs(v) < 0.005) return '0.00';
  return (v > 0 ? '+' : '') + v.toFixed(2);
}

export function formatNps(nps?: number): string {
  if (!nps) return '';
  if (nps >= 1e6) return `${(nps / 1e6).toFixed(1)} Mn/s`;
  if (nps >= 1e3) return `${Math.round(nps / 1e3)} kn/s`;
  return `${nps} n/s`;
}
