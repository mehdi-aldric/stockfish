import { type Score } from './uci';

/** Évaluation venue d'ailleurs que de l'appareil. Scores du point de vue des Blancs. */
export interface RemoteEval {
  score: Score;
  depth: number;
  pv: string[];
  second?: Score;
}

const asScore = (x: { cp?: number; mate?: number } | undefined): Score | undefined =>
  !x ? undefined : x.mate !== undefined ? { type: 'mate', value: x.mate } : x.cp !== undefined ? { type: 'cp', value: x.cp } : undefined;

/**
 * Base d'évaluations en nuage de Lichess : analyses très profondes déjà
 * calculées pour des millions de positions (surtout les ouvertures).
 * Renvoie null si la position n'y est pas.
 */
export async function cloudEval(fen: string, signal?: AbortSignal): Promise<RemoteEval | null> {
  const r = await fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=2`, { signal });
  if (!r.ok) return null;
  const j = (await r.json()) as { depth: number; pvs: Array<{ moves: string; cp?: number; mate?: number }> };
  const first = asScore(j.pvs?.[0]);
  if (!first) return null;
  return { score: first, depth: j.depth, pv: j.pvs[0].moves.split(' '), second: asScore(j.pvs[1]) };
}

const base = (url: string) => url.trim().replace(/\/+$/, '');

/** Le serveur d'analyse répond-il ? Renvoie le nom du moteur et le nombre de moteurs. */
export async function serverHealth(url: string): Promise<{ engine: string; engines: number } | null> {
  try {
    const r = await fetch(`${base(url)}/health`, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.ok ? { engine: String(j.engine), engines: Number(j.engines) } : null;
  } catch {
    return null;
  }
}

/**
 * Envoie toutes les positions au serveur d'analyse (Stockfish natif) et reçoit
 * les résultats au fil de l'eau. Renvoie les positions restées sans réponse.
 */
export async function serverAnalyse(
  url: string,
  fens: string[],
  nodes: number,
  onResult: (fen: string, e: RemoteEval) => void,
  signal?: AbortSignal,
): Promise<string[]> {
  const pending = new Set(fens);
  const r = await fetch(`${base(url)}/analyse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fens, nodes, multipv: 2 }),
    signal,
  });
  if (!r.ok || !r.body) throw new Error(`serveur : HTTP ${r.status}`);
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += value;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const x = JSON.parse(line) as { fen: string; score: Score; depth: number; pv: string[]; second: Score | null };
      if (!pending.has(x.fen)) continue;
      pending.delete(x.fen);
      // Le serveur parle du point de vue du camp au trait : on ramène aux Blancs.
      const sign = x.fen.split(' ')[1] === 'w' ? 1 : -1;
      const pov = (s: Score): Score => ({ type: s.type, value: sign * s.value });
      onResult(x.fen, { score: pov(x.score), depth: x.depth, pv: x.pv, second: x.second ? pov(x.second) : undefined });
    }
  }
  return [...pending];
}
