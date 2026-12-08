/** Thèmes d'échiquier (couleurs des cases) et jeux de pièces. */
export type BoardTheme = 'creme' | 'sky' | 'wood' | 'green' | 'blue' | 'marble';
export type PieceSet = 'cburnett' | 'merida' | 'chessnut' | 'fantasy';

export const BOARD_THEMES: Record<BoardTheme, { label: string; light: string; dark: string }> = {
  creme: { label: 'Crème', light: '#f3e8cf', dark: '#a98a66' },
  sky: { label: 'Ciel', light: '#eef6fd', dark: '#86bfea' },
  wood: { label: 'Bois', light: '#ecd7b3', dark: '#a87b55' },
  green: { label: 'Vert', light: '#eeeed2', dark: '#769656' },
  blue: { label: 'Bleu', light: '#dee3e6', dark: '#8ca2ad' },
  marble: { label: 'Marbre', light: '#e8e6e1', dark: '#9a9893' },
};

/** Licences vérifiées dans lichess-org/lila/COPYING.md (jeux libres uniquement). */
export const PIECE_SETS: Record<PieceSet, { label: string; license: string }> = {
  cburnett: { label: 'Classique', license: 'cburnett · GPLv2+' },
  merida: { label: 'Merida', license: 'merida · GPLv2+' },
  chessnut: { label: 'Chessnut', license: 'chessnut · Apache 2.0' },
  fantasy: { label: 'Fantasy', license: 'fantasy · MIT' },
};

const ROLES: Record<string, string> = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' };

export const pieceUrl = (set: PieceSet, color: 'white' | 'black', role: string) =>
  `${import.meta.env.BASE_URL}pieces/${set}/${color[0]}${ROLES[role]}.svg`;

/** Applique le thème et le jeu de pièces (feuille de style générée). */
export function applyBoardStyle(theme: BoardTheme, set: PieceSet): void {
  const root = document.documentElement;
  root.dataset.board = theme;
  let style = document.getElementById('piece-style') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'piece-style';
    document.head.appendChild(style);
  }
  const rules: string[] = [];
  for (const color of ['white', 'black'] as const)
    for (const role of Object.keys(ROLES))
      rules.push(`.cg-wrap piece.${role}.${color}{background-image:url('${pieceUrl(set, color, role)}')}`);
  style.textContent = rules.join('\n');
}
