// Copie les moteurs Stockfish 19 du paquet npm `stockfish` vers public/engine/
// pour qu'ils soient servis depuis le même domaine que l'app (pas de CDN).
// Génère aussi public/engine/manifest.json (version + tailles exactes, pour la
// barre de progression même quand le serveur compresse la réponse).
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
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

const manifest = { version: pkg.version, build: v, flavors: {} };
for (const [flavor, base] of Object.entries(flavors)) {
  const entry = {};
  for (const ext of ['js', 'wasm']) {
    const src = join(pkgDir, 'bin', `${base}.${ext}`);
    const dst = join(out, `${base}.${ext}`);
    const size = statSync(src).size;
    if (!existsSync(dst) || statSync(dst).size !== size) copyFileSync(src, dst);
    entry[ext] = { file: `${base}.${ext}`, size };
  }
  manifest.flavors[flavor] = entry;
}
copyFileSync(join(pkgDir, 'Copying.txt'), join(out, 'COPYING.txt'));
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Stockfish ${pkg.version} copié dans public/engine/`);
