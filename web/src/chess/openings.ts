export type OpeningBook = Record<string, [string, string]>;

export interface Opening {
  eco: string;
  name: string;
}

/** Clé de position : placement, trait et roques (sans en passant ni compteurs). */
export function positionKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 3).join(' ');
}

/**
 * Nom de l'ouverture : la position la plus avancée de la ligne (du coup
 * courant vers le départ) qui figure dans la base.
 */
export function findOpening(book: OpeningBook, fensFromCurrentToStart: string[]): Opening | null {
  for (const fen of fensFromCurrentToStart) {
    const hit = book[positionKey(fen)];
    if (hit) return { eco: hit[0], name: hit[1] };
  }
  return null;
}

let bookPromise: Promise<OpeningBook> | null = null;
export function loadOpenings(): Promise<OpeningBook> {
  bookPromise ??= fetch(`${import.meta.env.BASE_URL}openings.json`)
    .then(r => (r.ok ? r.json() : {}))
    .catch(() => {
      bookPromise = null;
      return {};
    });
  return bookPromise;
}
