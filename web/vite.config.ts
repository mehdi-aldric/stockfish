import { defineConfig } from 'vitest/config';

// En-têtes nécessaires à SharedArrayBuffer (Stockfish multi-thread).
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

// Identifiant unique de chaque build : l'app compare le sien à /version.json
// pour savoir qu'une nouvelle version a été déployée.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const sha = env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7);
const date = new Date().toISOString().slice(0, 19).replace('T', ' ');
const BUILD = sha ? `${date} · ${sha}` : date;

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(BUILD) },
  plugins: [
    {
      name: 'version-json',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: BUILD }) });
      },
    },
  ],
  server: { headers: isolation },
  preview: { headers: isolation },
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
