import { type Page, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const PUZZLE = readFileSync(new URL('./fixtures/puzzle.json', import.meta.url), 'utf8');

const PGN = (w: string, b: string, res: string, moves: string) =>
  `[Event "Rated blitz game"]\n[Site "https://lichess.org/x"]\n[Date "2026.12.01"]\n[White "${w}"]\n[Black "${b}"]\n[Result "${res}"]\n[WhiteElo "1500"]\n[BlackElo "1480"]\n\n${moves} ${res}`;

/** Deux parties de « moi » sur Lichess (format ndjson de l'API). */
export const LICHESS_GAMES = [
  {
    id: 'g1',
    variant: 'standard',
    speed: 'blitz',
    status: 'mate',
    createdAt: 2_000_000,
    lastMoveAt: 2_000_500,
    winner: 'white',
    pgn: PGN('moi', 'Bob', '1-0', '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#'),
    players: { white: { user: { name: 'moi' }, rating: 1500 }, black: { user: { name: 'Bob' }, rating: 1480 } },
  },
  {
    id: 'g2',
    variant: 'standard',
    speed: 'blitz',
    status: 'mate',
    createdAt: 1_000_000,
    lastMoveAt: 1_000_500,
    winner: 'black',
    pgn: PGN('Alice', 'moi', '0-1', '1. f3 e5 2. g4 Qh4#'),
    players: { white: { user: { name: 'Alice' }, rating: 1520 }, black: { user: { name: 'moi' }, rating: 1500 } },
  },
]
  .map(g => JSON.stringify(g))
  .join('\n');

/** Simule Lichess et Chess.com, et relève les erreurs de la page. */
export async function setup(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://lichess.org/api/puzzle/**', r =>
    r.fulfill({ contentType: 'application/json', body: PUZZLE, headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.route('https://lichess.org/api/games/user/**', r =>
    r.fulfill({ contentType: 'application/x-ndjson', body: LICHESS_GAMES, headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, body: '' }));
  await page.route('https://api.chess.com/**', r => r.fulfill({ status: 404, body: '' }));
  return errors;
}

/** Ouvre l'app avec des données déjà enregistrées. */
export async function open(page: Page, data: Record<string, unknown> = {}): Promise<void> {
  await page.addInitScript(d => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(d)) localStorage.setItem(`echecs-analyse:${k}`, JSON.stringify(v));
  }, data);
  await page.goto('/');
  await expect(page.locator('.greet h1')).toBeVisible();
}

/** Historique de parties déjà analysées (pour la page Progression). */
export function history(n: number) {
  const ops = ['Partie italienne: Giuoco Piano', 'Défense sicilienne'];
  return Array.from({ length: n }, (_, i) => ({
    id: `h${i}`,
    white: 'moi',
    black: `Adv${i}`,
    result: i % 3 ? '1-0' : '0-1',
    date: '',
    side: 'white',
    pgn: '1. e4 e5 *',
    acc: [70 + i, 60],
    at: Date.now() - (n - i) * 86_400_000,
    st: { acc: 70 + i, elo: 1200 + 10 * i, counts: { mistake: 1, blunder: i % 2 }, phases: [0, 1, i % 2], opening: ops[i % 2] },
  })).reverse();
}
