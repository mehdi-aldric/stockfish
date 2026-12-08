/**
 * Historique des parties et statistiques de progression (fonctions pures).
 */
import type { Game } from './chess/game';
import type { Quality } from './chess/quality';
import { shortDate } from './ui/dom';

/** Ce qu'on retient de ta partie une fois analysée (ton camp uniquement). */
export interface GameStat {
  acc: number | null;
  elo: number | null;
  /** Coups par catégorie (seulement les catégories non nulles). */
  counts: Partial<Record<Quality, number>>;
  /** Erreurs + gaffes + coups manqués par phase : ouverture, milieu, finale. */
  phases: [number, number, number];
  opening?: string;
}

/** Partie de l'historique : de quoi la rouvrir et afficher son résultat. */
export interface RecentGame {
  id: string;
  white: string;
  black: string;
  result: string;
  date: string;
  side: 'white' | 'black' | null;
  pgn: string;
  acc: [number | null, number | null] | null;
  at: number;
  /** Elo inscrits dans la partie. */
  welo?: number;
  belo?: number;
  /** Fin de partie (ms) si connue (parties importées), sinon moment de l'ouverture. */
  played?: number;
  /** Venue de l'import automatique et pas encore ouverte. */
  fresh?: boolean;
  st?: GameStat;
}

export const RECENT_CAP = 200;

/** Ajoute (ou remplace) une partie en tête de l'historique. */
export function upsertRecent(list: RecentGame[], e: RecentGame, cap = RECENT_CAP): RecentGame[] {
  return [e, ...list.filter(r => r.id !== e.id)].slice(0, cap);
}

export type Outcome = 'w' | 'd' | 'l';

/** Résultat du point de vue du joueur, ou null (camp inconnu, partie en cours). */
export function outcomeOf(r: Pick<RecentGame, 'side' | 'result'>): Outcome | null {
  if (!r.side) return null;
  if (r.result.startsWith('1/2')) return 'd';
  if (r.result !== '1-0' && r.result !== '0-1') return null;
  return (r.result === '1-0') === (r.side === 'white') ? 'w' : 'l';
}

const VAL: Record<string, number> = { q: 9, r: 5, b: 3, n: 3 };

/** Phase d'une position : 0 ouverture (10 premiers coups), 2 finale (peu de pièces), 1 sinon. */
export function phaseOf(ply: number, fen: string): 0 | 1 | 2 {
  let m = 0;
  for (const ch of fen.split(' ')[0]) m += VAL[ch.toLowerCase()] ?? 0;
  if (m <= 26) return 2;
  return ply <= 20 ? 0 : 1;
}

const BAD: Quality[] = ['mistake', 'miss', 'blunder'];

/** Résume les coups analysés d'un camp. */
export function gameStat(
  moves: Array<{ mover: 'white' | 'black'; quality?: Quality; ply: number; fenBefore: string }>,
  side: 'white' | 'black',
  acc: number | null,
  elo: number | null,
  opening?: string,
): GameStat {
  const counts: Partial<Record<Quality, number>> = {};
  const phases: [number, number, number] = [0, 0, 0];
  for (const m of moves) {
    if (m.mover !== side || !m.quality) continue;
    counts[m.quality] = (counts[m.quality] ?? 0) + 1;
    if (BAD.includes(m.quality)) phases[phaseOf(m.ply, m.fenBefore)]++;
  }
  return { acc, elo, counts, phases, ...(opening ? { opening } : {}) };
}

export interface OpeningRow {
  name: string;
  n: number;
  w: number;
  d: number;
  l: number;
  acc: number | null;
}

export interface Progress {
  /** Parties dont on connaît ton camp. */
  games: number;
  w: number;
  d: number;
  l: number;
  analysed: number;
  /** Précision et Elo estimé partie par partie, de la plus ancienne à la plus récente. */
  series: Array<{ t: number; acc: number | null; elo: number | null; o: Outcome | null }>;
  /** Moyenne des 10 dernières analyses et des 10 précédentes. */
  acc: number | null;
  accPrev: number | null;
  elo: number | null;
  /** Fautes par partie analysée. */
  perGame: Record<'inaccuracy' | 'mistake' | 'miss' | 'blunder', number>;
  /** Part des erreurs graves commises dans chaque phase (somme 1, ou zéros). */
  phases: [number, number, number];
  openings: OpeningRow[];
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function progressStats(list: RecentGame[]): Progress {
  const mine = list.filter(r => r.side).sort((a, b) => (a.played ?? a.at) - (b.played ?? b.at));
  const res = { w: 0, d: 0, l: 0 };
  for (const r of mine) {
    const o = outcomeOf(r);
    if (o) res[o]++;
  }
  const done = mine.filter(r => r.st);
  const series = done.map(r => ({ t: r.played ?? r.at, acc: r.st!.acc, elo: r.st!.elo, o: outcomeOf(r) }));
  const accs = series.map(s => s.acc).filter((a): a is number => a != null);
  const elos = series.map(s => s.elo).filter((a): a is number => a != null);
  const perGame = { inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 };
  const ph = [0, 0, 0];
  for (const r of done) {
    for (const k of Object.keys(perGame) as Array<keyof typeof perGame>) perGame[k] += r.st!.counts[k] ?? 0;
    r.st!.phases.forEach((n, i) => (ph[i] += n));
  }
  if (done.length) for (const k of Object.keys(perGame) as Array<keyof typeof perGame>) perGame[k] /= done.length;
  const phTot = ph[0] + ph[1] + ph[2];
  const byOpening = new Map<string, { row: OpeningRow; accs: number[] }>();
  for (const r of done) {
    const name = r.st!.opening;
    if (!name) continue;
    const short = name.split(':')[0].trim();
    let e = byOpening.get(short);
    if (!e) byOpening.set(short, (e = { row: { name: short, n: 0, w: 0, d: 0, l: 0, acc: null }, accs: [] }));
    e.row.n++;
    const o = outcomeOf(r);
    if (o) e.row[o]++;
    if (r.st!.acc != null) e.accs.push(r.st!.acc);
  }
  const openings = [...byOpening.values()]
    .map(e => ({ ...e.row, acc: mean(e.accs) }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  return {
    games: mine.length,
    ...res,
    analysed: done.length,
    series,
    acc: mean(accs.slice(-10)),
    accPrev: mean(accs.slice(-20, -10)),
    elo: mean(elos.slice(-10)),
    perGame,
    phases: phTot ? [ph[0] / phTot, ph[1] / phTot, ph[2] / phTot] : [0, 0, 0],
    openings,
  };
}

/** Les parties en ligne pas encore vues, les plus récentes d'abord (au plus `max`). */
export function freshGames<T extends { id: string; date: number }>(games: T[], seen: Set<string>, max = 5): T[] {
  return games
    .filter(g => !seen.has(g.id))
    .sort((a, b) => b.date - a.date)
    .slice(0, max);
}

/** Identifiant stable d'une partie (en-têtes + nombre de coups + dernier coup). */
export const gameId = (g: Game) => {
  const h = g.headers;
  const line = g.line();
  return [h.White, h.Black, h.Date, h.Result, line.length, line.at(-1)?.san].join('|');
};

/** Entrée d'historique pour une partie (null si elle n'a pas de coups). */
export function recentOf(g: Game, side: 'white' | 'black' | null, old?: RecentGame): RecentGame | null {
  if (g.line().length < 2) return null;
  const h = g.headers;
  const named = (n: string | undefined, d: string) => (n && n !== '?' ? n : d);
  const elo = (v?: string) => (v && /^\d{3,4}$/.test(v) ? Number(v) : undefined);
  return {
    ...old,
    id: gameId(g),
    white: named(h.White, 'Blancs'),
    black: named(h.Black, 'Noirs'),
    result: h.Result ?? '*',
    date: h.Date && /^\d{4}\.\d\d\.\d\d$/.test(h.Date) ? shortDate(new Date(h.Date.replace(/\./g, '-')).getTime()) : '',
    side: side ?? old?.side ?? null,
    pgn: g.pgn(),
    acc: old?.acc ?? null,
    at: Date.now(),
    welo: elo(h.WhiteElo),
    belo: elo(h.BlackElo),
  };
}
