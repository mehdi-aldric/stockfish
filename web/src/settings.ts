import type { CoachId } from './ui/coaches';
import type { Lang } from './chess/notation';
import type { Preference } from './engine/loader';
import type { BoardTheme, PieceSet } from './ui/themes';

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
  boardTheme: BoardTheme;
  pieceSet: PieceSet;
  sounds: boolean;
  arrowLabels: boolean;
  /** Analyse de toute la partie : rapide (≈1 s/position) ou précise (≈3 s). */
  reviewSpeed: 'fast' | 'precise' | 'max';
  /** Barème de classement des coups. */
  scale: 'chesscom' | 'lichess';
  /** Adresse du serveur d'analyse (vide = analyse sur l'appareil). */
  serverUrl: string;
  /** Utiliser la base d'évaluations cloud de Lichess pour l'ouverture. */
  cloudEval: boolean;
  /** Explication des coups (coach). */
  coach: boolean;
  /** Coach choisi. */
  coachId: CoachId;
  chesscomUser: string;
  lichessUser: string;
  gamesSource: 'chesscom' | 'lichess' | 'text';
  /** Récupérer tes dernières parties en ligne à l'ouverture de l'app. */
  autoImport: boolean;
  /** Version du schéma des réglages (migrations). */
  v: number;
}

export const DEFAULTS: Settings = {
  enginePref: null,
  hash: 128,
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
  boardTheme: 'creme',
  pieceSet: 'cburnett',
  sounds: true,
  arrowLabels: true,
  reviewSpeed: 'precise',
  scale: 'chesscom',
  serverUrl: import.meta.env?.VITE_ANALYSIS_SERVER ?? '',
  cloudEval: true,
  coach: true,
  coachId: 'charlotte',
  chesscomUser: '',
  lichessUser: '',
  gamesSource: 'chesscom',
  autoImport: true,
  v: 5,
};

/** Hash par défaut : 128 Mo, ou 64 Mo sur un appareil à moins de 4 Go de mémoire. */
export function defaultHash(): number {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return mem !== undefined && mem < 4 ? 64 : 128;
}

const KEY = 'echecs-analyse:settings';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Settings>;
      const s = { ...DEFAULTS, ...saved };
      // v1 → v2 : l'ancien défaut mobile (32 Mo) passe au nouveau défaut.
      if (!saved.v) {
        if (saved.hash === 32 || saved.hash === 64) s.hash = defaultHash();
        s.v = 2;
      }
      // v2 → v3 : l'analyse de partie passe en « Précise » par défaut.
      if ((s.v ?? 0) < 3) {
        if (s.reviewSpeed === 'fast') s.reviewSpeed = 'precise';
        s.v = 3;
      }
      // v3 → v4 : nouvelle charte Chessknova, échiquier « Ciel » par défaut.
      if ((s.v ?? 0) < 4) {
        if (s.boardTheme === 'wood') s.boardTheme = 'sky';
        s.v = 4;
      }
      // v4 → v5 : la version complète du moteur devient le défaut sur téléphone.
      if ((s.v ?? 0) < 5) {
        if (s.enginePref === 'lite') s.enginePref = null;
        s.v = 5;
      }
      return s;
    }
  } catch {
    /* stockage indisponible */
  }
  return { ...DEFAULTS, hash: defaultHash() };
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
