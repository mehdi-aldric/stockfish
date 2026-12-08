/**
 * Entraînement : exercices tirés des fautes du joueur, série de jours, défi du jour.
 * Fonctions pures (le stockage est fait par l'app), testées dans tests/train.test.ts.
 */

export type FaultQuality = 'inaccuracy' | 'mistake' | 'miss' | 'blunder';

/** Un exercice « Mes fautes » : retrouver le meilleur coup là où on s'est trompé. */
export interface Exercise {
  id: string;
  fen: string;
  /** Solution : coups UCI, en commençant par celui du joueur. */
  moves: string[];
  /** Dernier coup de l'adversaire (surligné sur l'échiquier). */
  lastMove?: string;
  /** Coup joué dans la partie (SAN). */
  played: string;
  quality: FaultQuality;
  opp: string;
  moveNo: number;
  gameId: string;
  added: number;
  /** Boîte de révision (0 = à apprendre ; ≥ MASTERED = acquis). */
  box: number;
  due: number;
  tries: number;
  solved: number;
}

const DAY = 86_400_000;
/** Délai avant la révision suivante selon la boîte atteinte. */
const INTERVALS = [0, 1, 3, 7, 21, 60].map(d => d * DAY);
export const MASTERED = 3;
const MAX_EXERCISES = 300;
const SEVERITY: Record<FaultQuality, number> = { blunder: 0, miss: 1, mistake: 2, inaccuracy: 3 };

export const exerciseId = (fen: string, best: string) => `${fen.split(' ').slice(0, 2).join(' ')}|${best}`;

/** Ajoute de nouveaux exercices (sans doublon) ; les plus anciens sortent au-delà de la limite. */
export function addExercises(list: Exercise[], fresh: Exercise[]): Exercise[] {
  const known = new Set(list.map(e => e.id));
  const add = fresh.filter(e => !known.has(e.id) && (known.add(e.id), true));
  if (!add.length) return list;
  return [...add, ...list].slice(0, MAX_EXERCISES);
}

/** Exercices à faire maintenant : les plus graves et les plus en retard d'abord. */
export function dueExercises(list: Exercise[], now: number): Exercise[] {
  return list
    .filter(e => e.due <= now)
    .sort((a, b) => a.box - b.box || SEVERITY[a.quality] - SEVERITY[b.quality] || a.due - b.due);
}

/** Enregistre un essai : réussi du premier coup → boîte suivante ; sinon retour à zéro. */
export function recordExercise(list: Exercise[], id: string, ok: boolean, now: number): Exercise[] {
  return list.map(e => {
    if (e.id !== id) return e;
    const box = ok ? Math.min(e.box + 1, INTERVALS.length - 1) : 0;
    // Raté : on le revoit dans 10 minutes (pas tout de suite, pour ne pas l'apprendre par cœur).
    const due = ok ? now + INTERVALS[box] : now + 10 * 60_000;
    return { ...e, box, due, tries: e.tries + 1, solved: e.solved + (ok ? 1 : 0) };
  });
}

export function progress(list: Exercise[]): { total: number; mastered: number } {
  return { total: list.length, mastered: list.filter(e => e.box >= MASTERED).length };
}

// ───────────────────────── Série de jours ─────────────────────────

/** Date locale « AAAA-MM-JJ ». */
export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function prevDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1, 12).getTime());
}

/** Ajoute aujourd'hui aux jours actifs (90 derniers jours gardés). */
export function markActive(days: string[], now: number): string[] {
  const k = dayKey(now);
  if (days.includes(k)) return days;
  return [...days, k].sort().slice(-90);
}

/** Jours consécutifs jusqu'à aujourd'hui (ou hier, si la journée n'est pas encore jouée). */
export function streak(days: string[], now: number): { count: number; today: boolean } {
  const set = new Set(days);
  const today = dayKey(now);
  let k = set.has(today) ? today : prevDay(today);
  let count = 0;
  while (set.has(k)) {
    count++;
    k = prevDay(k);
  }
  return { count, today: set.has(today) };
}

/** Les 7 derniers jours (du plus ancien à aujourd'hui) : actif ou non. */
export function lastWeek(days: string[], now: number): Array<{ key: string; on: boolean; label: string }> {
  const set = new Set(days);
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const t = new Date(now);
    t.setHours(12, 0, 0, 0);
    t.setDate(t.getDate() - i);
    const key = dayKey(t.getTime());
    out.push({ key, on: set.has(key), label: 'DLMMJVS'[t.getDay()] });
  }
  return out;
}

// ───────────────────────── Défi du jour ─────────────────────────

export interface DailyPuzzle {
  date: string;
  id: string;
  fen: string;
  moves: string[];
  lastMove?: string;
  rating?: number;
  themes: string[];
  /** Résultat : réussi du premier coup, réussi avec aide, ou pas encore. */
  result?: 'clean' | 'helped';
}

/** Lit la réponse de l'API publique « puzzle du jour » de Lichess. */
export function parseLichessDaily(json: unknown, date: string): DailyPuzzle | null {
  const j = json as { puzzle?: { id?: string; fen?: string; solution?: string[]; rating?: number; themes?: string[]; lastMove?: string } };
  const p = j?.puzzle;
  if (!p?.id || !p.fen || !Array.isArray(p.solution) || !p.solution.length) return null;
  return { date, id: p.id, fen: p.fen, moves: p.solution, lastMove: p.lastMove, rating: p.rating, themes: p.themes ?? [] };
}

const THEME_FR: Record<string, string> = {
  mateIn1: 'Mat en 1',
  mateIn2: 'Mat en 2',
  mateIn3: 'Mat en 3',
  mate: 'Mat',
  fork: 'Fourchette',
  pin: 'Clouage',
  skewer: 'Enfilade',
  hangingPiece: 'Pièce en prise',
  sacrifice: 'Sacrifice',
  discoveredAttack: 'Attaque à la découverte',
  deflection: 'Déviation',
  attraction: 'Attraction',
  endgame: 'Finale',
  middlegame: 'Milieu de partie',
  opening: 'Ouverture',
  advantage: 'Avantage',
  crushing: 'Écrasant',
  quietMove: 'Coup calme',
  promotion: 'Promotion',
  backRankMate: 'Mat du couloir',
  trappedPiece: 'Pièce piégée',
  defensiveMove: 'Coup défensif',
  zugzwang: 'Zugzwang',
};

/** Thèmes lisibles (les plus parlants d'abord, 2 au plus). */
export function themeLabels(themes: string[]): string[] {
  return themes
    .map(t => THEME_FR[t])
    .filter((t): t is string => !!t && !['Avantage', 'Écrasant', 'Milieu de partie'].includes(t))
    .slice(0, 2);
}

/** Thèmes proposés à l'entraînement (identifiants de l'API Lichess « angle »). */
export const TRAIN_THEMES: Array<[string, string]> = [
  ['mateIn1', 'Mat en 1'],
  ['mateIn2', 'Mat en 2'],
  ['fork', 'Fourchette'],
  ['pin', 'Clouage'],
  ['skewer', 'Enfilade'],
  ['discoveredAttack', 'Découverte'],
  ['hangingPiece', 'Pièce en prise'],
  ['backRankMate', 'Mat du couloir'],
  ['sacrifice', 'Sacrifice'],
  ['endgame', 'Finales'],
];

export type ThemeLevel = 'easier' | 'normal' | 'harder';

export function themePuzzleUrl(theme: string, level: ThemeLevel): string {
  return `https://lichess.org/api/puzzle/next?angle=${encodeURIComponent(theme)}${level === 'normal' ? '' : `&difficulty=${level}`}`;
}

/** Réussites par thème : n essais, ok réussis sans aide. */
export type ThemeStats = Record<string, { n: number; ok: number }>;

export function recordTheme(stats: ThemeStats, theme: string, clean: boolean): ThemeStats {
  const cur = stats[theme] ?? { n: 0, ok: 0 };
  return { ...stats, [theme]: { n: cur.n + 1, ok: cur.ok + (clean ? 1 : 0) } };
}
