import type { Lang } from './chess/notation';
import type { Preference } from './engine/loader';

export type LimitMode = 'infinite' | 'depth' | 'time';
export type Theme = 'auto' | 'light' | 'dark';

export interface Settings {
  enginePref: Preference | null; // null = choix automatique selon l'appareil
  hash: number; // Mo
  limitMode: LimitMode;
  depth: number;
  seconds: number;
  multipv: number;
  arrows: boolean;
  lang: Lang;
  theme: Theme;
  engineOn: boolean;
  playColor: 'white' | 'black';
  playStrength: 'skill' | 'elo';
  skill: number; // 0–20
  elo: number; // 1320–3190
  playSeconds: number;
}

export const DEFAULTS: Settings = {
  enginePref: null,
  hash: 64,
  limitMode: 'infinite',
  depth: 24,
  seconds: 5,
  multipv: 3,
  arrows: true,
  lang: 'fr',
  theme: 'auto',
  engineOn: true,
  playColor: 'white',
  playStrength: 'skill',
  skill: 8,
  elo: 1600,
  playSeconds: 1,
};

const KEY = 'echecs-analyse:settings';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* stockage indisponible */
  }
  return { ...DEFAULTS };
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignoré */
  }
}

export function loadJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`echecs-analyse:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(`echecs-analyse:${key}`, JSON.stringify(value));
  } catch {
    /* ignoré */
  }
}
