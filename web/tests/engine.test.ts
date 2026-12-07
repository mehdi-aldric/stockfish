import { describe, expect, it } from 'vitest';
import { Engine, type Transport } from '../src/engine/engine';
import type { InfoLine } from '../src/engine/uci';

/** Faux moteur : enregistre les commandes, on injecte les réponses à la main. */
function fake() {
  const sent: string[] = [];
  let cb: (l: string) => void = () => {};
  const t: Transport = {
    send: c => {
      sent.push(c);
      if (c === 'uci') queueMicrotask(() => { cb('id name Stockfish 19'); cb('uciok'); });
      if (c === 'isready') queueMicrotask(() => cb('readyok'));
    },
    onLine: f => (cb = f),
    terminate: () => {},
  };
  return { t, sent, emit: (l: string) => cb(l) };
}

const FEN_A = '4k3/8/8/8/8/8/8/4K2R w K - 0 1';
const FEN_B = '4k3/8/8/8/8/8/8/4K1R1 b - - 1 1';

describe('Engine (anti-analyse périmée)', () => {
  it('handshake UCI et options', async () => {
    const f = fake();
    const e = new Engine(f.t);
    await e.init({ Threads: 3, Hash: 64 });
    expect(f.sent).toEqual(['uci', 'setoption name Threads value 3', 'setoption name Hash value 64', 'isready']);
    expect(e.id.get('name')).toBe('Stockfish 19');
  });

  it("n'envoie jamais d'info d'une ancienne position", async () => {
    const f = fake();
    const e = new Engine(f.t);
    await e.init();
    const got: Array<[string, InfoLine]> = [];
    e.analyse({ fen: FEN_A, go: 'infinite', onInfo: i => got.push(['A', i]) });
    f.emit('info depth 5 multipv 1 score cp 500 pv h1h8');
    e.analyse({ fen: FEN_B, go: 'infinite', onInfo: i => got.push(['B', i]) });
    expect(f.sent.slice(-1)).toEqual(['stop']);
    // Lignes tardives de la position A, avant le bestmove : ignorées.
    f.emit('info depth 6 multipv 1 score cp 510 pv h1h8');
    expect(f.sent.filter(c => c.startsWith('position'))).toHaveLength(1);
    f.emit('bestmove h1h8');
    expect(f.sent.slice(-2)).toEqual([`position fen ${FEN_B}`, 'go infinite']);
    f.emit('info depth 1 multipv 1 score cp -20 pv e8d7');
    expect(got.map(g => [g[0], g[1].depth])).toEqual([['A', 5], ['B', 1]]);
  });

  it('ne garde que la dernière demande si plusieurs arrivent pendant un stop', async () => {
    const f = fake();
    const e = new Engine(f.t);
    await e.init();
    e.analyse({ fen: FEN_A, go: 'infinite' });
    e.analyse({ fen: FEN_B, go: 'infinite' });
    e.analyse({ fen: FEN_A, go: 'depth 10' });
    expect(f.sent.filter(c => c === 'stop')).toHaveLength(1);
    f.emit('bestmove h1h8');
    expect(f.sent.slice(-2)).toEqual([`position fen ${FEN_A}`, 'go depth 10']);
  });

  it('bestmove transmis seulement en fin naturelle', async () => {
    const f = fake();
    const e = new Engine(f.t);
    await e.init();
    const best: string[] = [];
    e.analyse({ fen: FEN_A, go: 'depth 5', onBestMove: b => best.push(b.best!) });
    f.emit('bestmove h1h8');
    e.analyse({ fen: FEN_B, go: 'infinite', onBestMove: b => best.push(b.best!) });
    e.stop();
    f.emit('bestmove g1g8');
    expect(best).toEqual(['h1h8']);
  });

  it('applique les options entre deux recherches seulement', async () => {
    const f = fake();
    const e = new Engine(f.t);
    await e.init();
    e.analyse({ fen: FEN_A, go: 'infinite' });
    e.setOption('MultiPV', 3);
    expect(f.sent).not.toContain('setoption name MultiPV value 3');
    e.analyse({ fen: FEN_A, go: 'infinite' });
    f.emit('bestmove h1h8');
    const i = f.sent.indexOf('setoption name MultiPV value 3');
    expect(i).toBeGreaterThan(f.sent.indexOf('stop'));
    expect(f.sent[i + 1]).toBe(`position fen ${FEN_A}`);
  });

  it('met en file une demande faite avant la fin du handshake', async () => {
    const f = fake();
    const e = new Engine(f.t);
    e.analyse({ fen: FEN_A, go: 'infinite' });
    expect(f.sent).toEqual([]);
    await e.init();
    expect(f.sent.slice(-2)).toEqual([`position fen ${FEN_A}`, 'go infinite']);
  });
});
