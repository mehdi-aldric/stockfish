import { Chessground } from 'chessground';
import type { Api as CgApi } from 'chessground/api';
import type { Dests, Key as CgKey } from 'chessground/types';
import { Chess, type Square } from 'chess.js';
import { parseUci } from '../chess/notation';
import { playSound, soundForSan } from '../ui/sound';

/** Un exercice à résoudre : position, puis solution (coup du joueur, réponse, coup du joueur…). */
export interface DrillPuzzle {
  fen: string;
  moves: string[];
  lastMove?: string;
}

export type DrillState = 'play' | 'good' | 'wrong' | 'solved' | 'shown';

/**
 * Échiquier d'exercice, indépendant de la partie analysée : on joue la solution
 * coup après coup, l'adversaire répond tout seul. Pas de moteur : la solution est connue.
 * Sur le dernier coup, tout mat est accepté (règle des problèmes Lichess).
 */
export class Drill {
  state: DrillState = 'play';
  /** Erreurs, indice ou solution : l'exercice n'est plus « réussi du premier coup ». */
  helped = false;
  private chess: Chess;
  private idx = 0;
  private cg: CgApi;
  private timers: number[] = [];
  readonly color: 'white' | 'black';

  constructor(
    el: HTMLElement,
    private p: DrillPuzzle,
    private opts: { sounds: boolean; onChange: (s: DrillState) => void; onPosition?: (fen: string) => void },
  ) {
    this.chess = new Chess(p.fen);
    this.color = this.chess.turn() === 'w' ? 'white' : 'black';
    const lm = p.lastMove ? parseUci(p.lastMove) : null;
    this.cg = Chessground(el, {
      fen: p.fen,
      orientation: this.color,
      turnColor: this.color,
      coordinates: true,
      animation: { enabled: true, duration: 220 },
      highlight: { lastMove: true, check: true },
      lastMove: lm ? [lm.from as CgKey, lm.to as CgKey] : undefined,
      check: this.chess.inCheck() ? this.color : false,
      drawable: { enabled: true },
      movable: {
        free: false,
        color: this.color,
        dests: this.dests(),
        showDests: true,
        events: { after: (o, d) => this.onMove(o as Square, d as Square) },
      },
    });
  }

  /** Coup attendu du joueur (UCI). */
  get expected(): string | undefined {
    return this.p.moves[this.idx];
  }

  get done(): boolean {
    return this.state === 'solved' || this.state === 'shown';
  }

  private dests(): Dests {
    const d: Dests = new Map();
    for (const m of this.chess.moves({ verbose: true })) {
      const list = d.get(m.from as CgKey) ?? [];
      list.push(m.to as CgKey);
      d.set(m.from as CgKey, list);
    }
    return d;
  }

  private sync(canMove: boolean): void {
    this.opts.onPosition?.(this.chess.fen());
    const turn = this.chess.turn() === 'w' ? 'white' : 'black';
    const h = this.chess.history({ verbose: true }).at(-1);
    this.cg.set({
      fen: this.chess.fen(),
      turnColor: turn,
      check: this.chess.inCheck() ? turn : false,
      lastMove: h ? [h.from as CgKey, h.to as CgKey] : this.cg.state.lastMove,
      movable: { color: canMove ? this.color : undefined, dests: canMove ? this.dests() : new Map() },
    });
  }

  private play(uci: string): string | null {
    const m = parseUci(uci);
    if (!m) return null;
    try {
      const r = this.chess.move(m);
      if (this.opts.sounds) playSound(soundForSan(r.san, this.chess.isGameOver()));
      return r.san;
    } catch {
      return null;
    }
  }

  private set(s: DrillState): void {
    this.state = s;
    this.opts.onChange(s);
  }

  private later(fn: () => void, ms: number): void {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private onMove(from: Square, to: Square): void {
    if (this.state !== 'play' && this.state !== 'good') return;
    const want = this.expected;
    if (!want) return;
    const piece = this.chess.get(from);
    const promo = piece?.type === 'p' && (to[1] === '8' || to[1] === '1');
    // Promotion : la pièce de la solution si c'est le même coup, sinon une dame.
    const uci = from + to + (promo ? (want.startsWith(from + to) ? want.slice(4) || 'q' : 'q') : '');
    const before = this.chess.fen();
    if (!this.play(uci)) return this.sync(true);
    const last = this.idx === this.p.moves.length - 1;
    const ok = uci === want || (last && this.chess.isCheckmate());
    this.cg.setAutoShapes([]);
    if (!ok) {
      this.helped = true;
      this.sync(false);
      this.set('wrong');
      // On montre le coup un instant, puis on revient à la position de l'exercice.
      this.later(() => {
        this.chess.load(before);
        this.sync(true);
        if (this.state === 'wrong') this.set('play');
      }, 900);
      return;
    }
    this.idx++;
    if (this.idx >= this.p.moves.length) {
      this.sync(false);
      return this.set('solved');
    }
    this.sync(false);
    this.set('good');
    this.later(() => {
      this.play(this.p.moves[this.idx]);
      this.idx++;
      if (this.idx >= this.p.moves.length) {
        this.sync(false);
        return this.set('solved');
      }
      this.sync(true);
    }, 450);
  }

  /** Entoure la pièce à jouer. */
  hint(): void {
    const want = this.expected;
    if (!want || this.done) return;
    this.helped = true;
    this.cg.setAutoShapes([{ orig: want.slice(0, 2) as CgKey, brush: 'green' }]);
  }

  /** Joue toute la fin de la solution, coup par coup. */
  showSolution(): void {
    if (this.done) return;
    this.helped = true;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.cg.setAutoShapes([]);
    // Si un coup faux est affiché, on revient d'abord à la position attendue.
    const fenAt = new Chess(this.p.fen);
    for (const u of this.p.moves.slice(0, this.idx)) fenAt.move(parseUci(u)!);
    this.chess.load(fenAt.fen());
    this.sync(false);
    this.set('shown');
    const rest = this.p.moves.slice(this.idx);
    rest.forEach((u, i) =>
      this.later(() => {
        const m = parseUci(u);
        this.play(u);
        this.sync(false);
        if (m && i === 0) this.cg.setAutoShapes([{ orig: m.from as CgKey, dest: m.to as CgKey, brush: 'green' }]);
        else this.cg.setAutoShapes([]);
      }, 350 + i * 700),
    );
    this.idx = this.p.moves.length;
  }

  redraw(): void {
    this.cg.redrawAll();
  }

  destroy(): void {
    this.timers.forEach(clearTimeout);
    this.cg.destroy();
  }
}
