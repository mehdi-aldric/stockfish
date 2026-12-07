import { Chess } from 'chess.js';

export type Lang = 'fr' | 'en';

export interface UciMove {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

export function parseUci(uci: string): UciMove | null {
  const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
  if (!m) return null;
  return { from: m[1], to: m[2], promotion: m[3] as UciMove['promotion'] };
}

/**
 * Convertit une suite de coups UCI (une ligne `pv`) en SAN, depuis `fen`.
 * S'arrête au premier coup illégal (ne lève jamais d'exception).
 */
export function uciLineToSan(fen: string, uciMoves: readonly string[], max = Infinity): string[] {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const uci of uciMoves) {
    if (out.length >= max) break;
    const m = parseUci(uci);
    if (!m) break;
    try {
      out.push(chess.move(m).san);
    } catch {
      break;
    }
  }
  return out;
}

export function uciToSan(fen: string, uci: string): string | null {
  return uciLineToSan(fen, [uci], 1)[0] ?? null;
}

const FR: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };

/** Notation française : R(oi), D(ame), T(our), F(ou), C(avalier). Le roque reste O-O. */
export function toFrench(san: string): string {
  return san.replace(/[KQRBN]/g, c => FR[c]);
}

export function localizeSan(san: string, lang: Lang): string {
  return lang === 'fr' ? toFrench(san) : san;
}

/**
 * Formate une ligne avec numéros de coups, ex. depuis une position noire au
 * coup 12 : « 12… Cc6 13. Fb5 a6 ».
 */
export function formatLine(fen: string, sans: readonly string[], lang: Lang): string {
  const parts = fen.trim().split(/\s+/);
  let white = parts[1] !== 'b';
  let num = Number(parts[5]) || 1;
  const out: string[] = [];
  sans.forEach((san, i) => {
    if (white) out.push(`${num}.`);
    else if (i === 0) out.push(`${num}…`);
    out.push(localizeSan(san, lang));
    if (!white) num++;
    white = !white;
  });
  return out.join(' ');
}
