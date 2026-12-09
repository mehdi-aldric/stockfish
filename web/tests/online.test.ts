import { describe, expect, it } from 'vitest';
import { parseChesscom, parseLichess } from '../src/online/sources';
import { moveAccuracy, summarize } from '../src/chess/review';
import { Game } from '../src/chess/game';

const CC_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.01"]
[White "Alice"]
[Black "Bob"]
[Result "0-1"]
[WhiteElo "1500"]
[BlackElo "1480"]
[TimeControl "180"]
[Termination "Bob won by checkmate"]

1. f3 {[%clk 0:02:59.9]} 1... e5 {[%clk 0:02:59.1]} 2. g4 {[%clk 0:02:58]} 2... Qh4# {[%clk 0:02:57]} 0-1`;

describe('Chess.com', () => {
  const data = {
    games: [
      {
        url: 'https://www.chess.com/game/live/1',
        pgn: CC_PGN,
        end_time: 1764600000,
        time_class: 'blitz',
        rules: 'chess',
        white: { username: 'Alice', rating: 1500, result: 'checkmated' },
        black: { username: 'Bob', rating: 1480, result: 'win' },
      },
      {
        url: 'https://www.chess.com/game/live/2',
        pgn: '1. e4 *',
        end_time: 1764700000,
        time_class: 'rapid',
        rules: 'chess960',
        white: { username: 'Bob', result: 'win' },
        black: { username: 'Carl', result: 'resigned' },
      },
      {
        url: 'https://www.chess.com/game/live/3',
        pgn: '1. e4 e5 1/2-1/2',
        end_time: 1764800000,
        time_class: 'rapid',
        rules: 'chess',
        white: { username: 'bob', result: 'agreed' },
        black: { username: 'Dan', result: 'agreed' },
      },
    ],
  };
  it('normalise, filtre les variantes et trie', () => {
    const g = parseChesscom(data, 'BOB');
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ result: '1/2-1/2', userColor: 'white', outcome: 'draw', speed: 'Rapide' });
    expect(g[1]).toMatchObject({ result: '0-1', userColor: 'black', outcome: 'win', speed: 'Blitz', whiteElo: 1500 });
  });
  it('le PGN Chess.com (horloges, en-têtes) se charge', () => {
    const game = Game.fromPgn(CC_PGN);
    expect(game.line()).toHaveLength(4);
    expect(game.headers.White).toBe('Alice');
    expect(game.headers.BlackElo).toBe('1480');
    expect(game.chess().isCheckmate()).toBe(true);
  });
});

describe('Lichess', () => {
  const nd = [
    {
      id: 'abcd1234',
      variant: 'standard',
      speed: 'blitz',
      status: 'mate',
      createdAt: 2000,
      lastMoveAt: 2500,
      winner: 'black',
      pgn: CC_PGN,
      players: { white: { user: { name: 'Alice' }, rating: 1600 }, black: { user: { name: 'Bob' }, rating: 1700 } },
    },
    { id: 'x', variant: 'atomic', speed: 'blitz', status: 'mate', createdAt: 1500, pgn: '1. e4 *', players: { white: {}, black: {} } },
    {
      id: 'y',
      variant: 'standard',
      speed: 'rapid',
      status: 'resign',
      createdAt: 1000,
      winner: 'white',
      pgn: '1. e4 1-0',
      players: { white: { aiLevel: 3 }, black: { user: { name: 'alice' } } },
    },
  ]
    .map(x => JSON.stringify(x))
    .join('\n');
  it('normalise, filtre et donne le curseur', () => {
    const { games, oldest } = parseLichess(nd, 'alice');
    expect(oldest).toBe(1000);
    expect(games).toHaveLength(2);
    expect(games[0]).toMatchObject({ userColor: 'white', outcome: 'loss', result: '0-1', date: 2500, url: 'https://lichess.org/abcd1234' });
    expect(games[1]).toMatchObject({ white: 'Stockfish niv. 3', userColor: 'black', outcome: 'loss' });
  });
});

describe('Bilan', () => {
  it('précision par coup', () => {
    expect(moveAccuracy(50, 50)).toBeCloseTo(100, 0);
    expect(moveAccuracy(50, 60)).toBeCloseTo(100, 0);
    expect(moveAccuracy(80, 20)).toBeLessThan(10);
  });
  it('compte par camp et précision', () => {
    const s = summarize([
      { mover: 'white', wcBefore: 0, wcAfter: 0, quality: 'best' },
      { mover: 'black', wcBefore: 0, wcAfter: 0.8, quality: 'blunder' },
      { mover: 'white', wcBefore: 0.8, wcAfter: 0.8, quality: 'good' },
    ]);
    expect(s.white.counts.best).toBe(1);
    expect(s.black.counts.blunder).toBe(1);
    expect(s.white.accuracy).toBeGreaterThan(99);
    expect(s.black.accuracy!).toBeLessThan(30);
  });
});

describe('précision étalonnée sur Chess.com', () => {
  it('sans perte = 100, une gaffe fait chuter, courbe précision → Elo croissante', async () => {
    const { calibratedAccuracy, eloFromAccuracy } = await import('../src/chess/review');
    const flat = calibratedAccuracy([0, 0, 0, 0, 0], ['white', 'black', 'white', 'black']);
    expect(flat.white).toBe(100);
    const g = calibratedAccuracy([0, 0, 0, -300, -300, -300], ['white', 'black', 'white', 'black', 'white']);
    expect(g.black).toBe(100);
    expect(g.white!).toBeLessThan(70);
    // Points de repère Chess.com : 66,7 % ≈ 250, 79,9 % ≈ 1150.
    expect(eloFromAccuracy(66.7)).toBeGreaterThan(150);
    expect(eloFromAccuracy(66.7)).toBeLessThan(400);
    expect(eloFromAccuracy(79.9)).toBeGreaterThan(950);
    expect(eloFromAccuracy(79.9)).toBeLessThan(1250);
    expect(eloFromAccuracy(20)).toBe(100);
    expect(eloFromAccuracy(100)).toBe(3000);
  });
});

describe('Elo estimé', () => {
  it('suit la perte moyenne et reste borné', async () => {
    const { eloFromAcpl } = await import('../src/chess/review');
    expect(eloFromAcpl(20)).toBeGreaterThan(eloFromAcpl(60));
    expect(eloFromAcpl(50)).toBe(1870);
    expect(eloFromAcpl(0)).toBe(3200);
    expect(eloFromAcpl(5000)).toBe(400);
  });
  it('ACPL et Elo par camp, stricts sur peu de coups', () => {
    // Les Blancs perdent 30 cp, les Noirs 50 cp par coup (évaluations enchaînées).
    const moves = Array.from({ length: 16 }, (_, i) => {
      const x = 20 * Math.floor(i / 2);
      return {
        mover: (i % 2 ? 'black' : 'white') as 'white' | 'black',
        wcBefore: 0,
        wcAfter: 0,
        cpBefore: i % 2 ? x - 30 : x,
        cpAfter: i % 2 ? x + 20 : x - 30,
      };
    });
    const s = summarize(moves);
    expect(s.white.acpl).toBe(30);
    expect(s.black.acpl).toBe(50);
    expect(s.white.elo).toBeGreaterThan(s.black.elo!);
    // Peu de coups : estimation ramenée vers 1500.
    const short = summarize(moves.slice(0, 4)).white.elo!;
    expect(Math.abs(short - 1500)).toBeLessThan(Math.abs(s.white.elo! - 1500));
    // Les coups de théorie ne comptent pas.
    const allBook = summarize(moves.map(m => ({ ...m, book: true })));
    expect(allBook.white.elo).toBeNull();
  });
});

describe('précision et mats façon Lichess', () => {
  it('précision de partie : parfaite sans perte, basse avec une gaffe', async () => {
    const { gameAccuracy } = await import('../src/chess/review');
    const flat = gameAccuracy([20, 25, 20, 22, 18, 20, 21]);
    expect(flat.white).toBeGreaterThan(98);
    expect(flat.black).toBeGreaterThan(98);
    // Les Noirs donnent une pièce au 2e coup.
    const g = gameAccuracy([20, 25, 330, 320, 330, 325, 330]);
    expect(g.white!).toBeGreaterThan(95);
    expect(g.black!).toBeLessThan(80);
  });
  it('bonus d\'incertitude de +1', async () => {
    const { moveAccuracy } = await import('../src/chess/review');
    expect(moveAccuracy(60, 50)).toBeCloseTo(103.1668100711649 * Math.exp(-0.04354415386753951 * 10) - 3.166924740191411 + 1, 6);
  });
  it('règles de mat : se faire mater en étant bien est une gaffe, sinon moins grave', async () => {
    const { classifyMove } = await import('../src/chess/quality');
    const cpv = (v: number) => ({ type: 'cp' as const, value: v });
    const mated = { score: { type: 'mate' as const, value: -3 }, depth: 20 };
    expect(classifyMove({ score: cpv(0), depth: 20 }, mated, 'a2a3', 'white')).toBe('blunder');
    expect(classifyMove({ score: cpv(-800), depth: 20 }, mated, 'a2a3', 'white')).toBe('mistake');
    expect(classifyMove({ score: cpv(-1200), depth: 20 }, mated, 'a2a3', 'white')).toBe('inaccuracy');
    // Mat forcé perdu mais position encore gagnante : imprécision.
    expect(classifyMove({ score: { type: 'mate', value: 4 }, depth: 20 }, { score: cpv(1500), depth: 20 }, 'a2a3', 'white')).toBe('inaccuracy');
    // Mat plus long : pas une faute.
    expect(classifyMove({ score: { type: 'mate', value: 2 }, depth: 20, best: 'd1h5' }, { score: { type: 'mate', value: 5 }, depth: 20 }, 'a2a3', 'white')).toBe('good');
  });
});
