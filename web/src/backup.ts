/**
 * Sauvegarde des données de l'app (tout est stocké dans le navigateur) :
 * export en fichier JSON, import depuis ce fichier. Les caches du moteur
 * (évaluations) sont laissés de côté : ils se recalculent et pèsent lourd.
 */
const PREFIX = 'echecs-analyse:';
const SKIP = new Set(['evals', 'revEvals2']);

export interface BackupFile {
  app: 'chessknova';
  version: 1;
  date: string;
  data: Record<string, string>;
}

export function exportData(storage: Storage = localStorage, now = new Date()): BackupFile {
  const data: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (!k || !k.startsWith(PREFIX)) continue;
    const short = k.slice(PREFIX.length);
    if (SKIP.has(short)) continue;
    const v = storage.getItem(k);
    if (v !== null) data[short] = v;
  }
  return { app: 'chessknova', version: 1, date: now.toISOString(), data };
}

/** Vérifie et applique une sauvegarde. Renvoie le nombre d'éléments restaurés. */
export function importData(text: string, storage: Storage = localStorage): number {
  let f: Partial<BackupFile>;
  try {
    f = JSON.parse(text) as Partial<BackupFile>;
  } catch {
    throw new Error('Ce fichier n’est pas une sauvegarde Chessknova (JSON illisible).');
  }
  if (f.app !== 'chessknova' || f.version !== 1 || !f.data || typeof f.data !== 'object')
    throw new Error('Ce fichier n’est pas une sauvegarde Chessknova.');
  let n = 0;
  for (const [k, v] of Object.entries(f.data)) {
    if (typeof v !== 'string' || SKIP.has(k) || !/^[\w-]+$/.test(k)) continue;
    try {
      JSON.parse(v);
    } catch {
      continue;
    }
    storage.setItem(PREFIX + k, v);
    n++;
  }
  if (!n) throw new Error('La sauvegarde est vide.');
  return n;
}

export const backupName = (now = new Date()) => `chessknova-sauvegarde-${now.toISOString().slice(0, 10)}.json`;

/** Demande au navigateur de ne pas effacer les données (Safari peut le faire sans visite). */
export async function askPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
