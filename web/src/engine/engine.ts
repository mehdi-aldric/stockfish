import { type BestMove, type InfoLine, parseBestMove, parseInfo } from './uci';

/** Canal vers le moteur (un Web Worker en vrai, un faux dans les tests). */
export interface Transport {
  send(cmd: string): void;
  onLine(cb: (line: string) => void): void;
  terminate(): void;
}

export function workerTransport(worker: Worker): Transport {
  return {
    send: cmd => worker.postMessage(cmd),
    onLine: cb => {
      worker.addEventListener('message', e => {
        if (typeof e.data === 'string') for (const l of e.data.split('\n')) if (l) cb(l);
      });
    },
    terminate: () => worker.terminate(),
  };
}

export interface SearchRequest {
  fen: string;
  /** Arguments de `go`, ex. « infinite », « depth 24 », « movetime 1500 ». */
  go: string;
  onInfo?: (info: InfoLine) => void;
  /** Appelé seulement si la recherche s'est terminée d'elle-même (pas après un `stop`). */
  onBestMove?: (best: BestMove) => void;
}

type OptionValue = string | number | boolean;

/**
 * Pilote UCI qui garantit qu'aucune ligne `info` d'une ancienne position n'est
 * jamais transmise : une nouvelle demande envoie `stop`, on ignore tout
 * jusqu'au `bestmove` correspondant, puis on lance la nouvelle recherche.
 */
export class Engine {
  readonly id: Map<string, string> = new Map();
  readonly options: Set<string> = new Set();
  private ready = false;
  private searching = false;
  private stopSent = false;
  private current: SearchRequest | null = null;
  private next: SearchRequest | null = null;
  private pendingOptions = new Map<string, OptionValue>();
  private needNewGame = false;
  private readyWaiters: Array<() => void> = [];
  private uciWaiter: (() => void) | null = null;
  private lineListeners: Array<(l: string) => void> = [];
  private dead = false;

  constructor(private t: Transport) {
    t.onLine(line => this.onLine(line));
  }

  /** Handshake UCI puis applique les options initiales. */
  async init(options: Record<string, OptionValue> = {}): Promise<void> {
    await new Promise<void>(resolve => {
      this.uciWaiter = resolve;
      this.t.send('uci');
    });
    for (const [k, v] of Object.entries(options)) this.t.send(`setoption name ${k} value ${v}`);
    await this.isReady();
    this.ready = true;
    this.kick();
  }

  isReady(): Promise<void> {
    return new Promise(resolve => {
      this.readyWaiters.push(resolve);
      this.t.send('isready');
    });
  }

  /** Option appliquée avant la prochaine recherche (jamais pendant). */
  setOption(name: string, value: OptionValue): void {
    this.pendingOptions.set(name, value);
  }

  newGame(): void {
    this.needNewGame = true;
  }

  analyse(req: SearchRequest): void {
    this.next = req;
    this.kick();
  }

  stop(): void {
    this.next = null;
    if (this.searching && !this.stopSent) {
      this.stopSent = true;
      this.t.send('stop');
    }
  }

  get isSearching(): boolean {
    return this.searching && !this.stopSent;
  }

  onRawLine(cb: (l: string) => void): void {
    this.lineListeners.push(cb);
  }

  terminate(): void {
    this.dead = true;
    this.next = null;
    this.current = null;
    try {
      this.t.send('quit');
    } catch {
      /* déjà mort */
    }
    this.t.terminate();
  }

  private kick(): void {
    if (!this.ready || this.dead) return;
    if (this.searching) {
      if (this.next && !this.stopSent) {
        this.stopSent = true;
        this.t.send('stop');
      }
      return;
    }
    const req = this.next;
    if (!req) return;
    this.next = null;
    for (const [k, v] of this.pendingOptions) this.t.send(`setoption name ${k} value ${v}`);
    this.pendingOptions.clear();
    if (this.needNewGame) {
      this.t.send('ucinewgame');
      this.needNewGame = false;
    }
    this.t.send(`position fen ${req.fen}`);
    this.t.send(`go ${req.go}`);
    this.current = req;
    this.searching = true;
    this.stopSent = false;
  }

  private onLine(line: string): void {
    if (this.dead) return;
    for (const l of this.lineListeners) l(line);
    if (line.startsWith('info')) {
      if (this.searching && !this.stopSent && this.current?.onInfo) {
        const info = parseInfo(line);
        if (info) this.current.onInfo(info);
      }
    } else if (line.startsWith('bestmove')) {
      const req = this.current;
      const stopped = this.stopSent;
      this.searching = false;
      this.stopSent = false;
      this.current = null;
      const best = parseBestMove(line);
      if (req && !stopped && !this.next && best) req.onBestMove?.(best);
      this.kick();
    } else if (line === 'uciok') {
      this.uciWaiter?.();
      this.uciWaiter = null;
    } else if (line === 'readyok') {
      const w = this.readyWaiters.shift();
      w?.();
    } else if (line.startsWith('id ')) {
      const m = /^id (\w+) (.*)$/.exec(line);
      if (m) this.id.set(m[1], m[2]);
    } else if (line.startsWith('option name ')) {
      const m = /^option name (.+?) type /.exec(line);
      if (m) this.options.add(m[1]);
    }
  }
}
