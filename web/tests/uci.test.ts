import { describe, expect, it } from 'vitest';
import { evalPercent, formatScore, parseBestMove, parseInfo, toWhitePov } from '../src/engine/uci';

describe('parsing des lignes info', () => {
  it('ligne complète avec multipv', () => {
    const l =
      'info depth 22 seldepth 31 multipv 2 score cp -35 nodes 4523911 nps 1234567 hashfull 412 tbhits 0 time 3664 pv e7e5 g1f3 b8c6';
    expect(parseInfo(l)).toEqual({
      depth: 22, seldepth: 31, multipv: 2, score: { type: 'cp', value: -35 },
      nodes: 4523911, nps: 1234567, hashfull: 412, time: 3664, pv: ['e7e5', 'g1f3', 'b8c6'],
    });
  });
  it('score de mat et wdl', () => {
    const i = parseInfo('info depth 30 multipv 1 score mate -3 wdl 0 0 1000 nodes 10 pv a1a2');
    expect(i?.score).toEqual({ type: 'mate', value: -3 });
    expect(i?.wdl).toEqual([0, 0, 1000]);
  });
  it('bornes lowerbound / upperbound', () => {
    expect(parseInfo('info depth 12 score cp 50 lowerbound nodes 1 pv e2e4')?.bound).toBe('lower');
    expect(parseInfo('info depth 12 score cp 50 upperbound pv e2e4')?.bound).toBe('upper');
  });
  it('multipv vaut 1 par défaut', () => {
    expect(parseInfo('info depth 1 score cp 10 pv e2e4')?.multipv).toBe(1);
  });
  it('position sans coup légal (mat) : pv vide', () => {
    expect(parseInfo('info depth 0 score mate 0')).toEqual({ depth: 0, multipv: 1, score: { type: 'mate', value: 0 }, pv: [] });
  });
  it('ignore les lignes sans évaluation', () => {
    expect(parseInfo('info string NNUE evaluation using nn-xxx.nnue enabled')).toBeNull();
    expect(parseInfo('info depth 10 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfo('bestmove e2e4')).toBeNull();
    expect(parseInfo('info depth x score cp 1')).toBeNull();
  });
});

describe('bestmove', () => {
  it('avec et sans ponder', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toEqual({ best: 'e2e4', ponder: 'e7e5' });
    expect(parseBestMove('bestmove g1f3')).toEqual({ best: 'g1f3' });
    expect(parseBestMove('bestmove (none)')).toEqual({ best: null });
    expect(parseBestMove('info depth 1')).toBeNull();
  });
});

describe('évaluation', () => {
  it('point de vue des blancs', () => {
    expect(toWhitePov({ type: 'cp', value: 40 }, 'black')).toEqual({ type: 'cp', value: -40 });
    expect(toWhitePov({ type: 'mate', value: 2 }, 'white')).toEqual({ type: 'mate', value: 2 });
  });
  it('formatage', () => {
    expect(formatScore({ type: 'cp', value: 125 })).toBe('+1.25');
    expect(formatScore({ type: 'cp', value: -40 })).toBe('-0.40');
    expect(formatScore({ type: 'cp', value: 0 })).toBe('0.00');
    expect(formatScore({ type: 'mate', value: 3 })).toBe('#3');
    expect(formatScore({ type: 'mate', value: -3 })).toBe('#-3');
  });
  it('barre d\'évaluation', () => {
    expect(evalPercent({ type: 'cp', value: 0 })).toBe(50);
    expect(evalPercent({ type: 'mate', value: 1 })).toBe(100);
    expect(evalPercent({ type: 'mate', value: -1 })).toBe(0);
    const p = evalPercent({ type: 'cp', value: 300 });
    expect(p).toBeGreaterThan(70);
    expect(p).toBeLessThan(90);
  });
});
