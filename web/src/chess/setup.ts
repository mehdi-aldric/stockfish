import { Chess } from 'chess.js';
import {
  ALL_KEYS,
  type Board,
  type Color,
  type Key,
  type Piece,
  type Role,
  keyToXY,
  opposite,
  xyToKey,
} from './types';

export interface Castling {
  K: boolean; // blancs, petit roque
  Q: boolean; // blancs, grand roque
  k: boolean; // noirs, petit roque
  q: boolean; // noirs, grand roque
}

export interface SetupState {
  board: Board;
  turn: Color;
  castling: Castling;
  ep: Key | null;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const ROLE_TO_CHAR: Record<Role, string> = {
  king: 'k',
  queen: 'q',
  rook: 'r',
  bishop: 'b',
  knight: 'n',
  pawn: 'p',
};
const CHAR_TO_ROLE: Record<string, Role> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
};

/** Lit la partie « placement » d'une FEN. */
export function readBoard(fen: string): Board {
  const board: Board = new Map();
  const rows = fen.trim().split(/\s+/)[0].split('/');
  rows.forEach((row, i) => {
    const y = 7 - i;
    let x = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) x += Number(ch);
      else {
        const role = CHAR_TO_ROLE[ch.toLowerCase()];
        const key = xyToKey(x, y);
        if (role && key) board.set(key, { role, color: ch === ch.toLowerCase() ? 'black' : 'white' });
        x++;
      }
    }
  });
  return board;
}

/** Écrit la partie « placement » d'une FEN. */
export function writeBoard(board: Board): string {
  const rows: string[] = [];
  for (let y = 7; y >= 0; y--) {
    let row = '';
    let empty = 0;
    for (let x = 0; x < 8; x++) {
      const p = board.get(xyToKey(x, y)!);
      if (!p) empty++;
      else {
        if (empty) row += empty;
        empty = 0;
        const c = ROLE_TO_CHAR[p.role];
        row += p.color === 'white' ? c.toUpperCase() : c;
      }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return rows.join('/');
}

const is = (p: Piece | undefined, role: Role, color: Color) => !!p && p.role === role && p.color === color;

/** Droits de roque compatibles avec le placement (roi et tour sur leurs cases d'origine). */
export function possibleCastling(board: Board): Castling {
  const wk = is(board.get('e1'), 'king', 'white');
  const bk = is(board.get('e8'), 'king', 'black');
  return {
    K: wk && is(board.get('h1'), 'rook', 'white'),
    Q: wk && is(board.get('a1'), 'rook', 'white'),
    k: bk && is(board.get('h8'), 'rook', 'black'),
    q: bk && is(board.get('a8'), 'rook', 'black'),
  };
}

export function castlingString(c: Castling): string {
  const s = (c.K ? 'K' : '') + (c.Q ? 'Q' : '') + (c.k ? 'k' : '') + (c.q ? 'q' : '');
  return s || '-';
}

export function parseCastling(s: string): Castling {
  return { K: s.includes('K'), Q: s.includes('Q'), k: s.includes('k'), q: s.includes('q') };
}

/**
 * Cases « en passant » plausibles : le camp adverse vient de pousser un pion de
 * deux cases (case de passage et case de départ vides) et un pion du camp au
 * trait peut le prendre.
 */
export function epCandidates(board: Board, turn: Color): Key[] {
  const res: Key[] = [];
  // Rangées (index 0..7) : pion adverse arrivé, case de passage, case de départ.
  const [pawnY, passY, origY] = turn === 'white' ? [4, 5, 6] : [3, 2, 1];
  for (let x = 0; x < 8; x++) {
    const pawn = board.get(xyToKey(x, pawnY)!);
    if (!is(pawn, 'pawn', opposite(turn))) continue;
    if (board.get(xyToKey(x, passY)!) || board.get(xyToKey(x, origY)!)) continue;
    const left = xyToKey(x - 1, pawnY);
    const right = xyToKey(x + 1, pawnY);
    const capturer = [left, right].some(k => k && is(board.get(k), 'pawn', turn));
    if (capturer) res.push(xyToKey(x, passY)!);
  }
  return res;
}

const KNIGHT = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const KING = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];
const ROOK_DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
];
const BISHOP_DIRS = [
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** La case `sq` est-elle attaquée par une pièce de couleur `by` ? */
export function isAttacked(board: Board, sq: Key, by: Color): boolean {
  const [x, y] = keyToXY(sq);
  // Pions : un pion blanc attaque vers le haut, donc il se trouve en dessous.
  const dy = by === 'white' ? -1 : 1;
  for (const dx of [-1, 1]) {
    const k = xyToKey(x + dx, y + dy);
    if (k && is(board.get(k), 'pawn', by)) return true;
  }
  for (const [dx, dy2] of KNIGHT) {
    const k = xyToKey(x + dx, y + dy2);
    if (k && is(board.get(k), 'knight', by)) return true;
  }
  for (const [dx, dy2] of KING) {
    const k = xyToKey(x + dx, y + dy2);
    if (k && is(board.get(k), 'king', by)) return true;
  }
  const slide = (dirs: number[][], roles: Role[]) => {
    for (const [dx, dy2] of dirs) {
      let cx = x + dx;
      let cy = y + dy2;
      for (;;) {
        const k = xyToKey(cx, cy);
        if (!k) break;
        const p = board.get(k);
        if (p) {
          if (p.color === by && roles.includes(p.role)) return true;
          break;
        }
        cx += dx;
        cy += dy2;
      }
    }
    return false;
  };
  return slide(ROOK_DIRS, ['rook', 'queen']) || slide(BISHOP_DIRS, ['bishop', 'queen']);
}

export function findKings(board: Board, color: Color): Key[] {
  return ALL_KEYS.filter(k => is(board.get(k), 'king', color));
}

export function inCheck(board: Board, color: Color): boolean {
  const kings = findKings(board, color);
  return kings.length === 1 && isAttacked(board, kings[0], opposite(color));
}

/** Construit la FEN complète en ne gardant que les droits de roque / la case e.p. cohérents. */
export function setupToFen(s: SetupState): string {
  const possible = possibleCastling(s.board);
  const castling: Castling = {
    K: s.castling.K && possible.K,
    Q: s.castling.Q && possible.Q,
    k: s.castling.k && possible.k,
    q: s.castling.q && possible.q,
  };
  const ep = s.ep && epCandidates(s.board, s.turn).includes(s.ep) ? s.ep : '-';
  return `${writeBoard(s.board)} ${s.turn === 'white' ? 'w' : 'b'} ${castlingString(castling)} ${ep} 0 1`;
}

export function fenToSetup(fen: string): SetupState {
  const parts = fen.trim().split(/\s+/);
  const board = readBoard(fen);
  const turn: Color = parts[1] === 'b' ? 'black' : 'white';
  const castling = parseCastling(parts[2] ?? '-');
  const ep = parts[3] && parts[3] !== '-' ? (parts[3] as Key) : null;
  return { board, turn, castling, ep };
}

const NAMES: Record<Color, string> = { white: 'blanc', black: 'noir' };

/**
 * Vérifie qu'une position posée à la main est analysable.
 * Renvoie la liste des problèmes (vide si tout va bien).
 */
export function validateSetup(s: SetupState): string[] {
  const errors: string[] = [];
  for (const color of ['white', 'black'] as Color[]) {
    const n = findKings(s.board, color).length;
    if (n === 0) errors.push(`Il manque le roi ${NAMES[color]}.`);
    else if (n > 1) errors.push(`Il y a ${n} rois ${NAMES[color]}s : un seul est permis.`);
  }
  const backRank = [...s.board.entries()]
    .filter(([k, p]) => p.role === 'pawn' && (k[1] === '1' || k[1] === '8'))
    .map(([k]) => k);
  if (backRank.length)
    errors.push(`Pion interdit sur la 1re ou la 8e rangée (${backRank.sort().join(', ')}).`);

  for (const color of ['white', 'black'] as Color[]) {
    const mine = [...s.board.values()].filter(p => p.color === color);
    const pawns = mine.filter(p => p.role === 'pawn').length;
    if (pawns > 8) errors.push(`Trop de pions ${NAMES[color]}s (${pawns} > 8).`);
    if (mine.length > 16) errors.push(`Trop de pièces ${NAMES[color]}es (${mine.length} > 16).`);
  }

  const waiting = opposite(s.turn);
  if (findKings(s.board, waiting).length === 1 && inCheck(s.board, waiting))
    errors.push(
      `Le roi ${NAMES[waiting]} est en échec alors que c'est aux ${s.turn === 'white' ? 'Blancs' : 'Noirs'} de jouer : changez le trait ou la position.`,
    );

  if (!errors.length) {
    // Dernier filet de sécurité : chess.js doit accepter la FEN.
    try {
      new Chess(setupToFen(s));
    } catch (e) {
      errors.push(`Position refusée : ${(e as Error).message}`);
    }
  }
  return errors;
}

export function emptySetup(): SetupState {
  return { board: new Map(), turn: 'white', castling: { K: false, Q: false, k: false, q: false }, ep: null };
}
