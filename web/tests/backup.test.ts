import { describe, expect, it } from 'vitest';
import { exportData, importData } from '../src/backup';

class Mem implements Storage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

describe('backup', () => {
  it('exporte les données de l’app sans les caches du moteur', () => {
    const st = new Mem();
    st.setItem('echecs-analyse:settings', '{"a":1}');
    st.setItem('echecs-analyse:recent', '[]');
    st.setItem('echecs-analyse:evals', '{}');
    st.setItem('autre-app', '1');
    const f = exportData(st, new Date('2026-01-02T00:00:00Z'));
    expect(f.app).toBe('chessknova');
    expect(Object.keys(f.data).sort()).toEqual(['recent', 'settings']);
  });

  it('réimporte une sauvegarde et refuse un mauvais fichier', () => {
    const src = new Mem();
    src.setItem('echecs-analyse:recent', '[1,2]');
    const text = JSON.stringify(exportData(src));
    const dst = new Mem();
    expect(importData(text, dst)).toBe(1);
    expect(dst.getItem('echecs-analyse:recent')).toBe('[1,2]');
    expect(() => importData('pas du json', dst)).toThrow();
    expect(() => importData('{"app":"autre"}', dst)).toThrow();
    expect(() => importData(JSON.stringify({ app: 'chessknova', version: 1, data: { 'x y': '1' } }), dst)).toThrow();
  });
});
