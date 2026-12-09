import { describe, expect, it } from 'vitest';
import { defaultPreference, fallbacks, pickFlavor } from '../src/engine/loader';

const desktop = { isolated: true, cores: 8, memoryGb: 8, mobile: false };

describe('choix de la version du moteur', () => {
  it('complète multi-thread avec hardwareConcurrency - 1 threads', () => {
    expect(pickFlavor('full', desktop)).toEqual({ flavor: 'full', threads: 7, notes: [] });
  });
  it('single-thread sans isolation cross-origin', () => {
    const c = pickFlavor('full', { ...desktop, isolated: false });
    expect(c.flavor).toBe('full-single');
    expect(c.threads).toBe(1);
  });
  it('lite si mémoire insuffisante', () => {
    expect(pickFlavor('full', { ...desktop, memoryGb: 1 }).flavor).toBe('lite');
  });
  it('au moins 1 thread', () => {
    expect(pickFlavor('lite', { ...desktop, cores: 1 }).threads).toBe(1);
  });
  it('complète par défaut, téléphones compris', () => {
    expect(defaultPreference({ ...desktop, mobile: true })).toBe('full');
    expect(defaultPreference({ ...desktop, cores: 2 })).toBe('lite');
    expect(defaultPreference(desktop)).toBe('full');
  });
  it('chaîne de repli', () => {
    expect(fallbacks('full')).toEqual(['lite', 'lite-single']);
    expect(fallbacks('lite-single')).toEqual([]);
  });
});
