/**
 * Récupération des parties publiques d'un joueur sur Chess.com ou Lichess.
 * Aucune connexion au compte : seules les parties terminées (publiques) sont lues.
 *  - Chess.com : https://api.chess.com/pub/player/{pseudo}/games/archives puis un mois.
 *  - Lichess   : https://lichess.org/api/games/user/{pseudo} (NDJSON).
 */
export type Source = 'chesscom' | 'lichess';
export type Outcome = 'win' | 'loss' | 'draw';

export interface OnlineGame {
  id: string;
  source: Source;
  url: string;
  pgn: string;
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: '1-0' | '0-1' | '1/2-1/2';
  userColor: 'white' | 'black';
  outcome: Outcome;
  speed: string;
  /** Fin de partie (ms depuis 1970). */
  date: number;
}

export interface GamePage {
  games: OnlineGame[];
  /** Curseur pour les parties plus anciennes, ou null s'il n'y en a plus. */
  next: Cursor | null;
}

export type Cursor =
  | { source: 'chesscom'; user: string; archives: string[]; index: number }
  | { source: 'lichess'; user: string; until: number };

export class SourceError extends Error {}

export const SOURCE_LABEL: Record<Source, string> = { chesscom: 'Chess.com', lichess: 'Lichess' };

const SPEED: Record<string, string> = {
  ultraBullet: 'UltraBullet',
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapide',
  classical: 'Classique',
  daily: 'Par jour',
  correspondence: 'Par jour',
};

const PAGE = 25;

const outcomeFor = (result: OnlineGame['result'], color: 'white' | 'black'): Outcome =>
  result === '1/2-1/2' ? 'draw' : (result === '1-0') === (color === 'white') ? 'win' : 'loss';

const sameUser = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// ───────────── Chess.com ─────────────

interface ChesscomPlayer {
  username: string;
  rating?: number;
  result: string;
}
interface ChesscomGame {
  url: string;
  pgn?: string;
  end_time: number;
  time_class: string;
  rules: string;
  uuid?: string;
  white: ChesscomPlayer;
  black: ChesscomPlayer;
}

/** Parties d'un mois Chess.com → parties normalisées, les plus récentes d'abord. */
export function parseChesscom(data: { games?: ChesscomGame[] }, user: string): OnlineGame[] {
  const out: OnlineGame[] = [];
  for (const g of data.games ?? []) {
    if (g.rules !== 'chess' || !g.pgn) continue;
    const userColor = sameUser(g.black.username, user) ? 'black' : 'white';
    const result: OnlineGame['result'] =
      g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '1/2-1/2';
    out.push({
      id: g.uuid ?? g.url,
      source: 'chesscom',
      url: g.url,
      pgn: g.pgn,
      white: g.white.username,
      black: g.black.username,
      whiteElo: g.white.rating,
      blackElo: g.black.rating,
      result,
      userColor,
      outcome: outcomeFor(result, userColor),
      speed: SPEED[g.time_class] ?? g.time_class,
      date: g.end_time * 1000,
    });
  }
  return out.sort((a, b) => b.date - a.date);
}

// ───────────── Lichess ─────────────

interface LichessGame {
  id: string;
  variant: string;
  speed: string;
  status: string;
  createdAt: number;
  lastMoveAt?: number;
  winner?: 'white' | 'black';
  moves?: string;
  pgn?: string;
  players: Record<'white' | 'black', { user?: { name: string }; rating?: number; aiLevel?: number }>;
}

const lichessName = (p: LichessGame['players']['white']) =>
  p.user?.name ?? (p.aiLevel ? `Stockfish niv. ${p.aiLevel}` : 'Anonyme');

/** Réponse NDJSON de Lichess → parties normalisées (standard, terminées). */
export function parseLichess(ndjson: string, user: string): { games: OnlineGame[]; oldest: number | null } {
  const games: OnlineGame[] = [];
  let oldest: number | null = null;
  for (const line of ndjson.split('\n')) {
    if (!line.trim()) continue;
    const g = JSON.parse(line) as LichessGame;
    oldest = oldest === null ? g.createdAt : Math.min(oldest, g.createdAt);
    if (!g.pgn || !['standard', 'fromPosition'].includes(g.variant)) continue;
    if (['created', 'started', 'aborted', 'noStart', 'unknownFinish'].includes(g.status)) continue;
    const white = lichessName(g.players.white);
    const black = lichessName(g.players.black);
    const userColor = sameUser(black, user) ? 'black' : 'white';
    const result: OnlineGame['result'] = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2';
    games.push({
      id: g.id,
      source: 'lichess',
      url: `https://lichess.org/${g.id}${userColor === 'black' ? '/black' : ''}`,
      pgn: g.pgn,
      white,
      black,
      whiteElo: g.players.white.rating,
      blackElo: g.players.black.rating,
      result,
      userColor,
      outcome: outcomeFor(result, userColor),
      speed: SPEED[g.speed] ?? g.speed,
      date: g.lastMoveAt ?? g.createdAt,
    });
  }
  return { games, oldest };
}

// ───────────── Réseau ─────────────

/**
 * Requête directe (les deux sites autorisent le CORS) ; si le navigateur la
 * refuse, repli sur le relais /api/proxy (Vercel).
 */
async function get(url: string, accept: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: accept } });
  } catch {
    try {
      res = await fetch(`/api/proxy?url=${encodeURIComponent(url)}`, { headers: { Accept: accept } });
    } catch {
      throw new SourceError('Pas de connexion réseau.');
    }
  }
  if (res.status === 404) throw new SourceError('Joueur introuvable.');
  if (res.status === 429) throw new SourceError('Trop de requêtes : réessayez dans une minute.');
  if (!res.ok) throw new SourceError(`Le serveur a répondu ${res.status}.`);
  return res;
}

const clean = (user: string) => user.trim().replace(/^@/, '');

async function chesscomPage(user: string, archives: string[], index: number): Promise<GamePage> {
  // Un mois peut être vide (variantes seulement) : on remonte jusqu'à trouver des parties.
  for (let i = index; i >= 0; i--) {
    const res = await get(archives[i], 'application/json');
    const games = parseChesscom(await res.json(), user);
    if (games.length) return { games, next: i > 0 ? { source: 'chesscom', user, archives, index: i - 1 } : null };
  }
  return { games: [], next: null };
}

/** Premières parties (les plus récentes) d'un joueur. */
export async function fetchGames(source: Source, rawUser: string): Promise<GamePage> {
  const user = clean(rawUser);
  if (!/^[\w-]{2,30}$/.test(user)) throw new SourceError('Pseudo invalide.');
  if (source === 'chesscom') {
    const res = await get(`https://api.chess.com/pub/player/${user.toLowerCase()}/games/archives`, 'application/json');
    const { archives = [] } = (await res.json()) as { archives?: string[] };
    if (!archives.length) return { games: [], next: null };
    return chesscomPage(user, archives, archives.length - 1);
  }
  return lichessPage(user, null);
}

async function lichessPage(user: string, until: number | null): Promise<GamePage> {
  const q = new URLSearchParams({ max: String(PAGE), pgnInJson: 'true', clocks: 'false', evals: 'false', opening: 'false' });
  if (until !== null) q.set('until', String(until));
  const res = await get(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${q}`, 'application/x-ndjson');
  const { games, oldest } = parseLichess(await res.text(), user);
  return { games, next: oldest !== null ? { source: 'lichess', user, until: oldest - 1 } : null };
}

/** Parties plus anciennes. */
export function fetchMore(c: Cursor): Promise<GamePage> {
  return c.source === 'chesscom' ? chesscomPage(c.user, c.archives, c.index) : lichessPage(c.user, c.until);
}
