import { type Engine } from './engine';
import { type DeviceInfo, type LoadedEngine, startEngine } from './loader';
import { type Score } from './uci';

/** Résultat d'une recherche de revue (score du point de vue du camp au trait). */
export interface PoolResult {
  score: Score;
  depth: number;
  pv: string[];
  /** Score du 2e meilleur coup (même point de vue), si le moteur en a trouvé un. */
  second?: Score;
}

/**
 * Nombre de moteurs pour l'analyse de partie. Comme Chess.com et ChessSigma :
 * plusieurs moteurs « lite » mono-cœur qui analysent chacun une position, ce
 * qui va plus vite qu'un seul moteur multi-cœur sur des recherches courtes.
 */
export function poolSize(d: DeviceInfo): number {
  if (d.memoryGb !== undefined && d.memoryGb < 2) return 1;
  if (d.mobile) return d.cores >= 4 ? 2 : 1;
  return Math.max(2, Math.min(4, Math.floor(d.cores / 2)));
}

interface Slot {
  engine: Engine;
  busy: boolean;
  own: LoadedEngine | null;
}

/**
 * Groupe de moteurs dédiés à l'analyse de partie, séparés du moteur principal :
 * même version et même budget pour toutes les positions, donc des évaluations
 * comparables entre elles.
 */
export class ReviewPool {
  private slots: Slot[] = [];
  private waiting: Array<() => void> = [];
  private disposed = false;

  private constructor() {}

  /** Démarre jusqu'à `size` moteurs lite mono-cœur ; à défaut, se rabat sur `fallback`. */
  static async create(size: number, fallback: Engine | null): Promise<ReviewPool> {
    const pool = new ReviewPool();
    // Le premier télécharge (ou lit du cache) le moteur ; les suivants le lisent du cache.
    const first = await Promise.allSettled([startEngine('lite-single', 1, 16)]);
    const rest = await Promise.allSettled(
      Array.from({ length: Math.max(0, size - 1) }, () => startEngine('lite-single', 1, 16)),
    );
    const started = first[0].status === 'fulfilled' ? [...first, ...rest] : rest;
    for (const r of started) {
      if (r.status !== 'fulfilled') continue;
      // Deux lignes : le 2e choix sert à repérer le « seul bon coup ».
      r.value.engine.setOption('MultiPV', 2);
      r.value.engine.newGame();
      pool.slots.push({ engine: r.value.engine, busy: false, own: r.value });
    }
    if (!pool.slots.length) {
      if (!fallback) throw new Error('aucun moteur disponible pour l\'analyse');
      pool.slots.push({ engine: fallback, busy: false, own: null });
    }
    return pool;
  }

  get size(): number {
    return this.slots.length;
  }

  /** Vrai si le groupe n'utilise que le moteur principal (repli). */
  get borrowed(): boolean {
    return this.slots.every(s => !s.own);
  }

  get free(): number {
    return this.slots.filter(s => !s.busy).length;
  }

  /** Analyse une position sur le premier moteur libre (attend s'il n'y en a pas). */
  async analyse(fen: string, go: string): Promise<PoolResult | null> {
    let slot = this.slots.find(s => !s.busy);
    while (!slot) {
      await new Promise<void>(r => this.waiting.push(r));
      if (this.disposed) return null;
      slot = this.slots.find(s => !s.busy);
    }
    slot.busy = true;
    const s = slot;
    let last: PoolResult | null = null;
    // Table de hachage vidée à chaque position (comme Lichess) : même position,
    // même budget → même résultat, quel que soit l'ordre d'analyse.
    if (s.own) s.engine.newGame();
    let abort = () => {};
    const res = await new Promise<PoolResult | null>(resolve => {
      const done = () => resolve(last);
      abort = () => resolve(null);
      this.onStop.add(abort);
      s.engine.analyse({
        fen,
        go,
        onInfo: info => {
          if (info.bound) return;
          if (info.multipv === 1) last = { score: info.score, depth: info.depth, pv: info.pv, second: last?.second };
          else if (info.multipv === 2 && last) last.second = info.score;
        },
        onBestMove: done,
      });
    });
    this.onStop.delete(abort);
    s.busy = false;
    this.waiting.shift()?.();
    return res;
  }

  /** Recherches en cours : un stop ne rappelle pas onBestMove, on les termine à la main. */
  private onStop = new Set<() => void>();

  /** Arrête les recherches en cours et libère les moteurs du groupe. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const s of this.slots) {
      if (s.own) s.own.dispose();
      else s.engine.stop();
    }
    for (const f of [...this.onStop]) f();
    this.onStop.clear();
    for (const w of this.waiting.splice(0)) w();
  }
}
