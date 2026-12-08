import type { Color } from './types';

export const CAP_ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' } as const;
const CAP_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 } as const;
const CAP_START = { p: 8, n: 2, b: 2, r: 2, q: 1 } as const;
type CapRole = keyof typeof CAP_ROLE;

/** Pièces manquantes de chaque camp (par rapport au départ) et écart de matériel (Blancs − Noirs). */
export function capturedPieces(fen: string): { taken: Record<Color, Record<CapRole, number>>; diff: number } {
  const count = { white: { p: 0, n: 0, b: 0, r: 0, q: 0 }, black: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of fen.split(' ')[0]) {
    const r = ch.toLowerCase() as CapRole;
    if (!(r in CAP_ROLE)) continue;
    count[ch === r ? 'black' : 'white'][r]++;
  }
  const mat = (c: Color) => (Object.keys(CAP_VALUE) as CapRole[]).reduce((t, r) => t + count[c][r] * CAP_VALUE[r], 0);
  const taken = { white: { p: 0, n: 0, b: 0, r: 0, q: 0 }, black: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const c of ['white', 'black'] as const) {
    // Une promotion fait « réapparaître » une pièce : on la compte comme un pion perdu.
    let extra = 0;
    for (const r of ['n', 'b', 'r', 'q'] as const) extra += Math.max(0, count[c][r] - CAP_START[r]);
    for (const r of Object.keys(CAP_START) as CapRole[]) taken[c][r] = Math.max(0, CAP_START[r] - count[c][r]);
    taken[c].p = Math.max(0, taken[c].p - extra);
  }
  return { taken, diff: mat('white') - mat('black') };
}

