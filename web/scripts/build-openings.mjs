// Construit public/openings.json à partir de la base chess-openings de Lichess
// (data/openings/*.tsv, domaine public CC0) : clé = position (placement, trait,
// roques), valeur = [code ECO, nom]. Lancé avant chaque build.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'data', 'openings');
const out = {};
let n = 0;
for (const f of readdirSync(dir).filter(f => f.endsWith('.tsv')).sort()) {
  const lines = readFileSync(join(dir, f), 'utf8').trim().split('\n').slice(1);
  for (const line of lines) {
    const [eco, name, pgn] = line.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    const key = chess.fen().split(' ').slice(0, 3).join(' ');
    // En cas de doublon, on garde le nom le plus court (le plus général).
    if (!out[key] || out[key][1].length > name.length) out[key] = [eco, name];
    n++;
  }
}
writeFileSync(join(root, 'public', 'openings.json'), JSON.stringify(out));
console.log(`${n} ouvertures → ${Object.keys(out).length} positions dans public/openings.json`);
