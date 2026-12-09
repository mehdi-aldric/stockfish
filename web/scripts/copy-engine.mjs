// Copie les moteurs Stockfish 19 du paquet npm `stockfish` vers public/engine/
// pour qu'ils soient servis depuis le même domaine que l'app (pas de CDN).
// Génère aussi public/engine/manifest.json (version + tailles exactes, pour la
// barre de progression même quand le serveur compresse la réponse).
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = dirname(require.resolve('stockfish/package.json'));
const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const v = pkg.buildVersion; // "19"
const out = join(root, 'public', 'engine');
mkdirSync(out, { recursive: true });

const flavors = {
  full: `stockfish-${v}`,
  'full-single': `stockfish-${v}-single`,
  lite: `stockfish-${v}-lite`,
  'lite-single': `stockfish-${v}-lite-single`,
};

// Hébergeurs gratuits (Cloudflare Pages) : 25 Mio maximum par fichier. Les gros
// .wasm sont donc découpés en morceaux que l'app recolle au téléchargement.
const PART = 20 * 1024 * 1024;

const manifest = { version: pkg.version, build: v, flavors: {} };
for (const [flavor, base] of Object.entries(flavors)) {
  const entry = {};
  for (const ext of ['js', 'wasm']) {
    const src = join(pkgDir, 'bin', `${base}.${ext}`);
    const dst = join(out, `${base}.${ext}`);
    const size = statSync(src).size;
    entry[ext] = { file: `${base}.${ext}`, size };
    if (ext === 'wasm' && size > PART) {
      const bytes = readFileSync(src);
      const parts = [];
      for (let i = 0, o = 0; o < size; i++, o += PART) {
        const file = `${base}-part${i}.wasm`;
        const chunk = bytes.subarray(o, Math.min(size, o + PART));
        const p = join(out, file);
        if (!existsSync(p) || statSync(p).size !== chunk.length) writeFileSync(p, chunk);
        parts.push({ file, size: chunk.length });
      }
      entry[ext].parts = parts;
      rmSync(dst, { force: true });
      continue;
    }
    if (!existsSync(dst) || statSync(dst).size !== size) copyFileSync(src, dst);
  }
  manifest.flavors[flavor] = entry;
}
copyFileSync(join(pkgDir, 'Copying.txt'), join(out, 'COPYING.txt'));
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Stockfish ${pkg.version} copié dans public/engine/`);
