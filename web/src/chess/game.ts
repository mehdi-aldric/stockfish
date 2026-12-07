import { Chess, type Move } from 'chess.js';
import { parseUci, type UciMove } from './notation';
import { START_FEN } from './setup';

export interface PlayedMove {
  san: string;
  uci: string;
  from: string;
  to: string;
  /** FEN après le coup. */
  fen: string;
}

/**
 * Partie linéaire avec curseur : on peut revenir en arrière, avancer, ou
 * cliquer sur un coup de l'historique. Jouer un nouveau coup au milieu de
 * l'historique remplace la suite (sauf si c'est le même coup : on avance).
 */
export class Game {
  startFen: string;
  moves: PlayedMove[] = [];
  ply = 0;

  constructor(startFen: string = START_FEN) {
    new Chess(startFen); // valide (lève une erreur si la FEN est invalide)
    this.startFen = startFen;
  }

  get fen(): string {
    return this.ply === 0 ? this.startFen : this.moves[this.ply - 1].fen;
  }

  get lastMove(): PlayedMove | undefined {
    return this.ply > 0 ? this.moves[this.ply - 1] : undefined;
  }

  chess(): Chess {
    return new Chess(this.fen);
  }

  /** Joue un coup (UCI, SAN ou objet). Renvoie le coup joué ou null s'il est illégal. */
  play(move: string | UciMove): PlayedMove | null {
    const chess = this.chess();
    let m: Move;
    try {
      const parsed = typeof move === 'string' ? (parseUci(move) ?? move) : move;
      m = chess.move(parsed);
    } catch {
      return null;
    }
    const played: PlayedMove = {
      san: m.san,
      uci: m.from + m.to + (m.promotion ?? ''),
      from: m.from,
      to: m.to,
      fen: chess.fen(),
    };
    const next = this.moves[this.ply];
    if (next && next.uci === played.uci) {
      this.ply++;
      return next;
    }
    this.moves = this.moves.slice(0, this.ply);
    this.moves.push(played);
    this.ply++;
    return played;
  }

  canBack(): boolean {
    return this.ply > 0;
  }
  canForward(): boolean {
    return this.ply < this.moves.length;
  }
  back(): boolean {
    if (!this.canBack()) return false;
    this.ply--;
    return true;
  }
  forward(): boolean {
    if (!this.canForward()) return false;
    this.ply++;
    return true;
  }
  goto(ply: number): void {
    this.ply = Math.max(0, Math.min(this.moves.length, ply));
  }

  /** Coups UCI depuis le départ jusqu'au curseur. */
  uciMoves(): string[] {
    return this.moves.slice(0, this.ply).map(m => m.uci);
  }

  pgn(): string {
    const chess = new Chess(this.startFen);
    if (this.startFen !== START_FEN) {
      chess.setHeader('SetUp', '1');
      chess.setHeader('FEN', this.startFen);
    }
    for (const m of this.moves) chess.move(parseUci(m.uci)!);
    return chess.pgn();
  }

  static fromPgn(pgn: string): Game {
    const chess = new Chess();
    chess.loadPgn(pgn); // lève une erreur si le PGN est invalide
    const headers = chess.getHeaders();
    const game = new Game(headers.FEN || START_FEN);
    for (const m of chess.history({ verbose: true })) {
      if (!game.play({ from: m.from, to: m.to, promotion: m.promotion as UciMove['promotion'] }))
        throw new Error(`Coup illégal dans le PGN : ${m.san}`);
    }
    return game;
  }

  toJSON() {
    return { startFen: this.startFen, moves: this.moves.map(m => m.uci), ply: this.ply };
  }

  static fromJSON(data: { startFen: string; moves: string[]; ply: number }): Game {
    const g = new Game(data.startFen);
    for (const uci of data.moves) if (!g.play(uci)) break;
    g.goto(data.ply);
    return g;
  }
}
