import { Chess, type Move } from 'chess.js';
import { parseUci, type UciMove } from './notation';
import { START_FEN } from './setup';

export interface MoveNode {
  id: number;
  /** Demi-coups depuis la position de départ (0 = racine). */
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  /** FEN après le coup (pour la racine : FEN de départ). */
  fen: string;
  parent: MoveNode | null;
  /** children[0] est la ligne principale, les suivants sont des variantes. */
  children: MoveNode[];
  /** Dernier enfant visité : « avancer » y retourne. */
  lastChild?: MoveNode;
}

/** Arbre sérialisé : [uci, enfants]. */
type SerialNode = [string, SerialNode[]];
export interface GameJSON {
  startFen: string;
  tree?: SerialNode[];
  path?: string[];
  // Ancien format (partie linéaire)
  moves?: string[];
  ply?: number;
}

/**
 * Partie avec variantes. Jouer un coup différent au milieu de la partie crée
 * une variante au lieu d'effacer la suite.
 */
export class Game {
  readonly startFen: string;
  readonly root: MoveNode;
  cur: MoveNode;
  /** En-têtes du PGN importé (joueurs, Elo, résultat…). */
  headers: Record<string, string> = {};
  private nextId = 1;
  private byId = new Map<number, MoveNode>();

  constructor(startFen: string = START_FEN) {
    new Chess(startFen); // lève une erreur si la FEN est invalide
    this.startFen = startFen;
    this.root = { id: 0, ply: 0, san: '', uci: '', from: '', to: '', fen: startFen, parent: null, children: [] };
    this.byId.set(0, this.root);
    this.cur = this.root;
  }

  get fen(): string {
    return this.cur.fen;
  }
  get ply(): number {
    return this.cur.ply;
  }
  get lastMove(): MoveNode | undefined {
    return this.cur === this.root ? undefined : this.cur;
  }
  /** Position courante, avec l'historique utile pour la répétition (voir chessAt). */
  chess(): Chess {
    return this.chessAt(this.cur);
  }

  /**
   * Position d'un nœud dans chess.js, en rejouant les coups depuis le dernier coup
   * irréversible (pion ou prise, d'après le compteur des 50 coups) : une position ne
   * peut pas se répéter au-delà. chess.js détecte alors la triple répétition
   * (isThreefoldRepetition / isDraw / isGameOver), ce qu'il ne peut pas faire avec la seule FEN.
   */
  chessAt(n: MoveNode): Chess {
    const nodes = [this.root, ...this.path(n)];
    const hm = Number(n.fen.split(' ')[4]) || 0;
    const from = Math.max(0, nodes.length - 1 - hm);
    const c = new Chess(nodes[from].fen);
    for (let k = from + 1; k < nodes.length; k++) {
      try {
        c.move(nodes[k].uci.length > 4 ? { from: nodes[k].from, to: nodes[k].to, promotion: nodes[k].uci[4] } : { from: nodes[k].from, to: nodes[k].to });
      } catch {
        return new Chess(n.fen);
      }
    }
    return c;
  }
  node(id: number): MoveNode | undefined {
    return this.byId.get(id);
  }

  /** Joue un coup (UCI, SAN ou objet) depuis la position courante. */
  play(move: string | UciMove): MoveNode | null {
    const chess = this.chess();
    let m: Move;
    try {
      m = chess.move(typeof move === 'string' ? (parseUci(move) ?? move) : move);
    } catch {
      return null;
    }
    const uci = m.from + m.to + (m.promotion ?? '');
    const parent = this.cur;
    let child = parent.children.find(c => c.uci === uci);
    if (!child) {
      child = {
        id: this.nextId++,
        ply: parent.ply + 1,
        san: m.san,
        uci,
        from: m.from,
        to: m.to,
        fen: chess.fen(),
        parent,
        children: [],
      };
      parent.children.push(child);
      this.byId.set(child.id, child);
    }
    parent.lastChild = child;
    this.cur = child;
    return child;
  }

  /** Coup suivant naturel : la dernière variante visitée, sinon la ligne principale. */
  next(n: MoveNode = this.cur): MoveNode | undefined {
    return n.lastChild && n.children.includes(n.lastChild) ? n.lastChild : n.children[0];
  }

  canBack(): boolean {
    return !!this.cur.parent;
  }
  canForward(): boolean {
    return this.cur.children.length > 0;
  }
  back(): boolean {
    const p = this.cur.parent;
    if (!p) return false;
    p.lastChild = this.cur;
    this.cur = p;
    return true;
  }
  forward(): boolean {
    const n = this.next();
    if (!n) return false;
    this.cur = n;
    return true;
  }
  toStart(): void {
    while (this.back());
  }
  toEnd(): void {
    while (this.forward());
  }

  goto(id: number): boolean {
    const n = this.byId.get(id);
    if (!n) return false;
    // Mémorise le chemin pour que « avancer » suive cette variante.
    for (let c = n; c.parent; c = c.parent) c.parent.lastChild = c;
    this.cur = n;
    return true;
  }

  /** Racine → coup courant (sans la racine). */
  path(n: MoveNode = this.cur): MoveNode[] {
    const out: MoveNode[] = [];
    for (let c: MoveNode | null = n; c && c.parent; c = c.parent) out.unshift(c);
    return out;
  }

  /** Ligne affichée : chemin jusqu'au coup courant + suite naturelle. */
  line(): MoveNode[] {
    const out = this.path();
    for (let n = this.next(); n; n = this.next(n)) out.push(n);
    return out;
  }

  isMainline(n: MoveNode): boolean {
    for (let c = n; c.parent; c = c.parent) if (c.parent.children[0] !== c) return false;
    return true;
  }

  /** Fait de la variante contenant `n` la ligne principale. */
  promote(n: MoveNode): void {
    for (let c = n; c.parent; c = c.parent) {
      const sib = c.parent.children;
      const i = sib.indexOf(c);
      if (i > 0) {
        sib.splice(i, 1);
        sib.unshift(c);
      }
    }
  }

  /** Supprime le coup `n` et toute sa suite. */
  remove(n: MoveNode): void {
    const p = n.parent;
    if (!p) return;
    p.children = p.children.filter(c => c !== n);
    if (p.lastChild === n) p.lastChild = undefined;
    const drop = (c: MoveNode) => {
      this.byId.delete(c.id);
      c.children.forEach(drop);
    };
    drop(n);
    if (!this.byId.has(this.cur.id)) this.cur = p;
  }

  /** Coups UCI depuis le départ jusqu'au coup courant. */
  uciMoves(): string[] {
    return this.path().map(m => m.uci);
  }

  /** PGN avec variantes entre parenthèses. */
  pgn(): string {
    const head: string[] = [];
    const q = (v: string) => v.replace(/[\\"\]\n]/g, "'");
    for (const [k, v] of Object.entries(this.headers))
      if (k !== 'SetUp' && k !== 'FEN' && /^\w+$/.test(k)) head.push(`[${k} "${q(v)}"]`);
    if (this.startFen !== START_FEN) head.push('[SetUp "1"]', `[FEN "${this.startFen}"]`);
    const tokens: string[] = [];
    const label = (n: MoveNode, force: boolean) => {
      const [, turn, , , , full] = n.parent!.fen.split(' ');
      if (turn === 'w') return `${full}. ${n.san}`;
      return force ? `${full}... ${n.san}` : n.san;
    };
    const walk = (from: MoveNode, out: string[], force: boolean) => {
      let n = from;
      while (n.children.length) {
        const [main, ...alts] = n.children;
        out.push(label(main, force));
        force = false;
        for (const alt of alts) {
          const sub = [label(alt, true)];
          walk(alt, sub, false);
          out.push(`(${sub.join(' ')})`);
          force = true;
        }
        n = main;
      }
    };
    walk(this.root, tokens, true);
    tokens.push(/^(1-0|0-1|1\/2-1\/2)$/.test(this.headers.Result ?? '') ? this.headers.Result : '*');
    return (head.length ? head.join('\n') + '\n\n' : '') + tokens.join(' ');
  }

  /** Importe un PGN (ligne principale ; les variantes du fichier sont ignorées). */
  static fromPgn(pgn: string): Game {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const game = new Game(chess.getHeaders().FEN || START_FEN);
    for (const m of chess.history({ verbose: true })) {
      if (!game.play({ from: m.from, to: m.to, promotion: m.promotion as UciMove['promotion'] }))
        throw new Error(`Coup illégal dans le PGN : ${m.san}`);
    }
    const h: Record<string, string> = {};
    for (const [k, v] of Object.entries(chess.getHeaders())) if (v) h[k] = String(v);
    game.headers = h;
    return game;
  }

  /** Construit une partie depuis une liste de coups UCI (lien partagé). */
  static fromUci(startFen: string, moves: string[], ply = moves.length): Game {
    const g = new Game(startFen);
    for (const u of moves) if (!g.play(u)) break;
    g.toStart();
    for (let i = 0; i < ply && g.forward(); i++);
    return g;
  }

  toJSON(): GameJSON {
    const ser = (n: MoveNode): SerialNode => [n.uci, n.children.map(ser)];
    return { startFen: this.startFen, tree: this.root.children.map(ser), path: this.uciMoves() };
  }

  static fromJSON(data: GameJSON): Game {
    if (!data.tree) return Game.fromUci(data.startFen, data.moves ?? [], data.ply);
    const g = new Game(data.startFen);
    const build = (nodes: SerialNode[]) => {
      for (const [uci, kids] of nodes) {
        if (!g.play(uci)) continue;
        build(kids);
        g.back();
      }
    };
    build(data.tree);
    const clear = (n: MoveNode) => {
      n.lastChild = undefined;
      n.children.forEach(clear);
    };
    clear(g.root);
    g.cur = g.root;
    for (const u of data.path ?? []) if (!g.play(u)) break;
    return g;
  }
}
