export type Color = 'white' | 'black';
export type Role = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';
export interface Piece {
  role: Role;
  color: Color;
}
export type File = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type Rank = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Key = `${File}${Rank}`;
/** Position des pièces, compatible avec chessground (Map<Key, Piece>). */
export type Board = Map<Key, Piece>;

export const FILES: readonly File[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS: readonly Rank[] = ['1', '2', '3', '4', '5', '6', '7', '8'];
export const ALL_KEYS: readonly Key[] = RANKS.flatMap(r => FILES.map(f => `${f}${r}` as Key));

export const opposite = (c: Color): Color => (c === 'white' ? 'black' : 'white');

export function keyToXY(k: Key): [number, number] {
  return [k.charCodeAt(0) - 97, k.charCodeAt(1) - 49];
}
export function xyToKey(x: number, y: number): Key | undefined {
  if (x < 0 || x > 7 || y < 0 || y > 7) return undefined;
  return `${FILES[x]}${RANKS[y]}` as Key;
}
