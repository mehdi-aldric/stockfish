import { Chessground } from 'chessground';
import type { Api as CgApi } from 'chessground/api';
import type { Config as CgConfig } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key as CgKey, Dests } from 'chessground/types';
import { Chess, type Square } from 'chess.js';

import { Game, type MoveNode } from './chess/game';
import { type OpeningBook, findOpening, loadOpenings, positionKey } from './chess/openings';
import { type PositionEval, type Quality, QUALITY_ICONS, QUALITY_INFO, classifyMove, expectedPoints, qualityGlyph } from './chess/quality';
import { COACHES, type CoachId, coachAvatar, coachFace, coachLabel } from './ui/coaches';
import { type Key as SayKey, type Ctx as SayCtx, say, speak, stopSpeaking } from './ui/coachVoice';
import { Drill, type DrillState } from './train/drill';
import { CAP_ROLE, capturedPieces } from './chess/material';
import { drawShareCard, shareCanvas } from './ui/shareCard';
import { BOTS, BOT_ORDER, type Candidate, type MatchRecords, pickBotMove, scoreToCp } from './play/bots';
import { type BanterKey, banter, turnKey } from './play/banter';
import {
  type DailyPuzzle,
  type Exercise,
  type FaultQuality,
  addExercises,
  dayKey,
  dueExercises,
  exerciseId,
  lastWeek,
  markActive,
  parseLichessDaily,
  progress,
  recordExercise,
  streak,
  themeLabels,
  TRAIN_THEMES,
  type ThemeLevel,
  type ThemeStats,
  recordTheme,
  themePuzzleUrl,
} from './train/store';
import { formatLine, localizeSan, parseUci, uciLineToSan } from './chess/notation';
import {
  type SetupState,
  START_FEN,
  emptySetup,
  epCandidates,
  fenToSetup,
  possibleCastling,
  setupToFen,
  validateSetup,
} from './chess/setup';
import type { Color, Key, Piece, Role } from './chess/types';
import type { Engine } from './engine/engine';
import {
  type DeviceInfo,
  FLAVOR_LABEL,
  type Flavor,
  type LoadedEngine,
  type Preference,
  defaultPreference,
  detectDevice,
  fallbacks,
  isCached,
  pickFlavor,
  startEngine,
  wasmSizeMb,
} from './engine/loader';
import { type InfoLine, type Score, evalPercent, formatNps, formatScore, toWhitePov, winningChances } from './engine/uci';
import { type Settings, loadJSON, loadSettings, saveJSON, saveSettings } from './settings';
import { type GraphPoint, graphSvg, pointAt } from './ui/graph';
import { type Cursor, type OnlineGame, type Source, SOURCE_LABEL, SourceError, fetchGames, fetchMore } from './online/sources';
import { ELO_SLOPE, type ReviewMove, type SideSummary, summarize } from './chess/review';
import { type RecentGame, freshGames, gameStat, progressStats, upsertRecent } from './progress';
import { progressHtml } from './ui/progressView';
import { askPersistence, backupName, exportData, importData } from './backup';
import { ReviewPool, poolSize } from './engine/pool';
import { type RemoteEval, cloudEval, serverAnalyse, serverHealth } from './engine/remote';
import { type Explanation, explainMove, fmtScore } from './chess/explain';
import { icons } from './ui/icons';
import { playSound, soundForSan, unlockAudioOnGesture } from './ui/sound';
import { BOARD_THEMES, type BoardTheme, PIECE_SETS, type PieceSet, applyBoardStyle, pieceUrl } from './ui/themes';

type Mode = 'analysis' | 'setup' | 'play';
/** Onglets de l'app : une question par écran (voir docs/DESIGN.md). */
type View = 'home' | 'review' | 'analysis' | 'train' | 'progress';
/** Éval maximale (cp, point de vue du coach) sous laquelle il accepte la nulle. */
const DRAW_ACCEPT: Record<CoachId, number> = { charlotte: 150, yassir: 0, william: -200, henri: -60 };
const MATCH_PERSONA: Record<CoachId, string> = {
  charlotte: 'Débutante, toujours de bonne humeur',
  yassir: 'Fan de foot, gentil mais taquin',
  william: 'Chambreur, un peu d’ego',
  henri: 'Serein, nonchalant, redoutable',
};
const VIEW_TITLE: Record<View, string> = { home: 'Chessknova', review: 'Bilan', analysis: 'Analyse', train: 'Entraînement', progress: 'Ma progression' };
const gameId = (g: Game) => {
  const h = g.headers;
  const line = g.line();
  return [h.White, h.Black, h.Date, h.Result, line.length, line.at(-1)?.san].join('|');
};
/** Entrée d'historique pour une partie (null si elle n'a pas de coups). */
function recentOf(g: Game, side: Color | null, old?: RecentGame): RecentGame | null {
  if (g.line().length < 2) return null;
  const h = g.headers;
  const named = (n: string | undefined, d: string) => (n && n !== '?' ? n : d);
  const elo = (v?: string) => (v && /^\d{3,4}$/.test(v) ? Number(v) : undefined);
  return {
    ...old,
    id: gameId(g),
    white: named(h.White, 'Blancs'),
    black: named(h.Black, 'Noirs'),
    result: h.Result ?? '*',
    date: h.Date && /^\d{4}\.\d\d\.\d\d$/.test(h.Date) ? shortDate(new Date(h.Date.replace(/\./g, '-')).getTime()) : '',
    side: side ?? old?.side ?? null,
    pgn: g.pgn(),
    acc: old?.acc ?? null,
    at: Date.now(),
    welo: elo(h.WhiteElo),
    belo: elo(h.BlackElo),
  };
}
type Tool = 'hand' | 'eraser' | Piece;

interface Line {
  info: InfoLine;
  sans: string[];
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
const ROLE_NAMES: Record<Role, string> = {
  king: 'roi',
  queen: 'dame',
  rook: 'tour',
  bishop: 'fou',
  knight: 'cavalier',
  pawn: 'pion',
};
const pieceHtml = (p: Piece) => `<span class="cg-wrap mini"><piece class="${p.color} ${p.role}"></piece></span>`;
/** Évaluation issue de l'analyse de partie : niveau de budget et ligne principale. */
type RevEval = PositionEval & { tier: number; pv?: string[]; second?: Score };
/** Clé d'évaluation : position + trait + roques + en passant (sans compteurs). */
const evKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
/** Profondeur minimale pour juger un coup. */
const MIN_Q_DEPTH = 10;
/** Coups à revoir : fautes et coups manqués. */
const FAULTS = new Set<Quality>(['inaccuracy', 'mistake', 'miss', 'blunder']);
/** Moments clés : fautes et coups remarquables. */
const KEY_MOMENTS = new Set<Quality>([...FAULTS, 'brilliant', 'great']);
/** Coups qui réussissent l'exercice « Réessayer ». */
const RETRY_OK = new Set<Quality>(['brilliant', 'great', 'best', 'excellent']);
/**
 * Budget de l'analyse de partie, identique pour chaque position (comme Lichess,
 * qui donne un nombre fixe de nœuds) : les évaluations restent comparables
 * entre elles. Un plafond de temps protège les appareils lents.
 */
const REVIEW_GO = {
  fast: 'nodes 250000 movetime 2500',
  precise: 'nodes 700000 movetime 5000',
  max: 'nodes 2500000 movetime 15000',
} as const;
/** Niveau de budget : une position analysée à un niveau suffit pour les niveaux inférieurs. */
const REVIEW_TIER = { fast: 1, precise: 2, max: 3 } as const;
/** Budget par position sur le serveur d'analyse (Stockfish natif, bien plus rapide). */
const SERVER_NODES = { fast: 1_000_000, precise: 3_000_000, max: 10_000_000 } as const;
/** Positions de théorie (base d'ouvertures) : évaluation rapide suffisante. */
const REVIEW_GO_BOOK = 'nodes 80000 movetime 1000';
/** Centipions bornés à ±1000 (mat = ±1000), point de vue des Blancs. */
const cpOf = (s: Score) => (s.type === 'mate' ? (s.value >= 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, s.value)));
const Q_ORDER: Quality[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const shortDate = (ms: number) => {
  const d = new Date(ms);
  const y = d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${y}`;
};
/** Score compact pour la barre et les flèches : « 0.3 », « 12 », « M3 ». */
function compactScore(s: Score, signed: boolean): string {
  if (s.type === 'mate') return `${signed && s.value < 0 ? '-' : ''}M${Math.abs(s.value)}`;
  const v = s.value / 100;
  const a = Math.abs(v);
  const txt = a >= 10 ? a.toFixed(0) : a.toFixed(1);
  return signed && v < 0 ? `-${txt}` : signed && v > 0.04 ? `+${txt}` : txt;
}

const sameTool = (a: Tool, b: Tool) =>
  typeof a === 'string' || typeof b === 'string' ? a === b : a.role === b.role && a.color === b.color;

export class App {
  private s: Settings = loadSettings();
  private device: DeviceInfo = detectDevice();
  private mode: Mode = 'analysis';
  private view: View = 'home';
  private revStep: 'summary' | 'moves' = 'summary';
  private showEngine = false;
  private recent: RecentGame[] = loadJSON<RecentGame[]>('recent') ?? [];
  // Entraînement
  private exercises: Exercise[] = loadJSON<Exercise[]>('exercises') ?? [];
  private days: string[] = loadJSON<string[]>('days') ?? [];
  private daily: DailyPuzzle | null = loadJSON<DailyPuzzle>('daily');
  private dailyState: 'idle' | 'loading' | 'error' = 'idle';
  private harvested = new Set<string>();
  /** Dernier bilan affiché (pour la carte à partager) et animation déjà jouée. */
  private lastSum: { sum: ReturnType<typeof summarize>; quote: string } | null = null;
  private animatedFor = '';
  /** Match contre un coach (mode Jouer avec un adversaire affaibli qui parle). */
  private match: {
    coach: CoachId;
    color: Color;
    /** Éval après le dernier coup du coach (son point de vue), pour juger le coup du joueur. */
    lastEval: number | null;
    text: string;
    over: 'win' | 'loss' | 'draw' | null;
    /** Raison de la fin quand les règles ne la donnent pas (abandon, nulle acceptée). */
    reason?: string;
    /** Demi-coup de la dernière proposition de nulle. */
    lastOffer?: number;
  } | null = null;
  private matchColor: 'white' | 'black' | 'random' = loadJSON<'white' | 'black' | 'random'>('matchColor') ?? 'random';
  private matchVoice = loadJSON<boolean>('matchVoice') ?? false;
  private records: MatchRecords = loadJSON<MatchRecords>('matches') ?? {};
  private drill: {
    kind: 'fault' | 'daily' | 'theme';
    id: string;
    d: Drill;
    rating?: number;
    title: string;
    sub: string;
    queue: string[];
    done: number;
    say: SayKey;
  } | null = null;
  private themeStats: ThemeStats = loadJSON<ThemeStats>('themes') ?? {};
  private themeLevel: ThemeLevel = loadJSON<ThemeLevel>('themeLevel') ?? 'normal';
  private themeLoading = '';
  private game: Game;
  private orientation: Color = 'white';
  private cg!: CgApi;

  // Placement
  private setup: SetupState = emptySetup();
  private tool: Tool = 'hand';
  private prevPossible = possibleCastling(new Map());

  // Moteur
  private loaded: LoadedEngine | null = null;
  private engineStatus = 'Démarrage du moteur…';
  private engineNotes: string[] = [];
  private loading = false;
  private download: { flavor: Flavor; loaded: number; total: number; phase: 'download' | 'init' } | null = null;
  private lines = new Map<number, Line>();
  private linesFen = '';
  private renderQueued = false;
  private sentOptions = new Map<string, string | number | boolean>();
  private thinking = false;
  /** Évaluations connues des positions (point de vue des Blancs). */
  private evals = new Map<string, PositionEval>();
  private evalsSaveTimer = 0;
  /** Analyse de toute la partie en cours. */
  private review: {
    done: number;
    total: number;
    pool: ReviewPool | null;
    inFlight: Set<string>;
    /** Où se fait le calcul en ce moment (affiché pendant l'analyse). */
    source: 'cloud' | 'server' | 'device';
    abort: AbortController;
  } | null = null;
  /** Évaluations de l'analyse de partie (budget uniforme), séparées de l'analyse en direct. */
  private revEvals = new Map<string, RevEval>();
  private revSaveTimer = 0;
  /** Case de la pièce conseillée par « Indice » (mode Jouer). */
  private hintSq: Key | null = null;
  /** Analyse de partie à lancer dès que le moteur est prêt. */
  private pendingReview = false;
  /** Écran « Importer » : parties en ligne chargées. */
  private online: { games: OnlineGame[]; next: Cursor | null; loading: boolean; error: string; user: string } = {
    games: [],
    next: null,
    loading: false,
    error: '',
    user: '',
  };
  /** Aperçu d'une ligne du moteur (affichée sur l'échiquier sans être jouée). */
  private preview: {
    fen: string;
    uci: string[];
    sans: string[];
    fens: string[];
    idx: number;
    title?: string;
    /** Lecture automatique en cours. */
    auto?: number;
  } | null = null;
  /** Camp du joueur pour une partie importée (moments clés à revoir en priorité). */
  private mySide: Color | null = null;
  /** Mode « Réessayer » : retrouver un meilleur coup après une faute. */
  private retry: {
    parentId: number;
    origId: number;
    known: Set<number>;
    tryId?: number;
    state: 'wait' | 'check' | 'ok' | 'ko';
    q?: Quality;
  } | null = null;
  private coachCache = new Map<string, Explanation | null>();
  private coachShownFor = -1;

  constructor() {
    const saved = loadJSON<{ game: ReturnType<Game['toJSON']>; orientation: Color; headers?: Record<string, string> }>('game');
    try {
      this.game = saved ? Game.fromJSON(saved.game) : new Game();
      this.game.headers = saved?.headers ?? {};
      this.orientation = saved?.orientation ?? 'white';
    } catch {
      this.game = new Game();
    }
    this.loadFromUrl();
    for (const [k, t, v, d, b] of loadJSON<Array<[string, 'cp' | 'mate', number, number, string]>>('evals') ?? [])
      this.evals.set(k, { score: { type: t, value: v }, depth: d, best: b || undefined });
    for (const [k, t, v, d, b, tier, pv, sec] of loadJSON<
      Array<[string, 'cp' | 'mate', number, number, string, number, string, string?]>
    >('revEvals2') ?? []) {
      const [st, sv] = (sec ?? '').split(':');
      this.revEvals.set(k, {
        score: { type: t, value: v },
        depth: d,
        best: b || undefined,
        tier,
        pv: pv ? pv.split(' ') : [],
        second: st === 'cp' || st === 'mate' ? { type: st, value: Number(sv) } : undefined,
      });
    }
    if (this.s.enginePref === null) this.s.enginePref = defaultPreference(this.device);
  }

  start(): void {
    $('#settings-btn').innerHTML = icons.settings;
    $('#back-btn').innerHTML = `${icons.back}<span>Bilan</span>`;
    for (const el of document.querySelectorAll<HTMLElement>('.tb-ic')) el.innerHTML = icons[el.dataset.icon as keyof typeof icons];
    $('#games-btn').innerHTML = icons.download;
    void loadOpenings().then(b => (this.book = b));
    applyBoardStyle(this.s.boardTheme, this.s.pieceSet);
    unlockAudioOnGesture();
    this.applyTheme();
    this.initBoard();
    $('#evalbar').classList.toggle('flipped', this.orientation === 'black');
    this.bindGlobal();
    this.setMode('analysis');
    this.setView('home');
    void this.loadEngine(this.s.enginePref!);
    void this.autoImport();
    void askPersistence();
  }

  // ───────────────────────── Onglets ─────────────────────────

  /** L'échiquier est-il à l'écran ? (sinon le moteur principal se repose) */
  private boardVisible(): boolean {
    return this.view === 'analysis' || (this.view === 'review' && this.revStep === 'moves');
  }

  private setView(view: View, step?: 'summary' | 'moves'): void {
    const wasBoard = this.boardVisible();
    if (this.drill && view !== 'train') {
      this.drill.d.destroy();
      this.drill = null;
      document.body.classList.remove('drilling');
    }
    stopSpeaking();
    if (this.retry && view !== 'review') this.coachAction('retry-cancel');
    this.view = view;
    if (step) this.revStep = step;
    const hasGame = this.game.line().length >= 2;
    if (view === 'review') {
      if (this.mode !== 'analysis') this.setMode('analysis');
      if (!hasGame) this.revStep = 'summary';
      else if (this.summaryFor !== this.game) this.openSummary();
    }
    if (view !== 'review' || this.revStep === 'summary') this.preview = null;
    const screen = view === 'home' || view === 'train' || view === 'progress' || (view === 'review' && !hasGame) ? 'page' : view === 'review' && this.revStep === 'summary' ? 'summary' : 'board';
    const b = document.body;
    b.dataset.view = view;
    b.dataset.screen = screen;
    b.classList.toggle('show-engine', this.showEngine);
    for (const t of document.querySelectorAll<HTMLElement>('#tabbar button'))
      t.toggleAttribute('aria-current', t.dataset.view === (this.match && view === 'analysis' ? 'train' : view === 'progress' ? 'home' : view));
    $('#screen-title').textContent = this.match && view === 'analysis' ? `Contre ${COACHES[this.match.coach].name}` : VIEW_TITLE[view];
    b.classList.toggle('matching', !!this.match && view === 'analysis');
    this.renderPage();
    this.renderControls();
    this.renderSummary();
    this.renderCoach();
    this.renderGraph();
    window.scrollTo({ top: 0 });
    if (this.boardVisible())
      requestAnimationFrame(() => {
        this.cg.redrawAll();
        this.updateArrows();
      });
    if (this.boardVisible() !== wasBoard) this.analyse();
  }

  private renderPage(): void {
    const chip = $('#streak-chip');
    if (chip) {
      const st = streak(this.days, Date.now());
      chip.innerHTML = `${icons.bolt}<b>${st.count}</b>`;
      chip.classList.toggle('today', st.today);
      chip.setAttribute('aria-label', `Série : ${st.count} jour${st.count > 1 ? 's' : ''}`);
    }
    const el = $('#page');
    if (document.body.dataset.screen !== 'page') {
      el.innerHTML = '';
      return;
    }
    if (this.view === 'train' && this.drill && $('#drill-board')) return;
    el.innerHTML =
      this.view === 'train'
        ? this.trainHtml()
        : this.view === 'review'
          ? this.reviewEmptyHtml()
          : this.view === 'progress'
            ? progressHtml(progressStats(this.recent), this.recent)
            : this.homeHtml();
  }

  private coachBubble(text: string, extraId = '', id: CoachId = this.s.coachId): string {
    const speaker = 'speechSynthesis' in window ? `<button class="speak" data-action="speak" aria-label="Écouter ${coachLabel(id)}">${icons.volume}</button>` : '';
    return `<div class="bubble" data-coach="${id}" ${extraId ? `id="${extraId}"` : ''}>${coachAvatar(id, 42)}<div class="bubble-body"><small>${coachLabel(id)}</small>${speaker}<p>${text}</p></div></div>`;
  }

  private say(k: SayKey, c?: SayCtx): string {
    return say(this.s.coachId, k, c);
  }

  private homeHtml(): string {
    const g = this.game;
    const h = g.headers;
    const has = g.line().length >= 2;
    const cur = has ? this.recent.find(r => r.id === gameId(g)) : undefined;
    const named = (n?: string) => (n && n !== '?' ? n : '');
    const accTxt = (a: number | null | undefined) => (a == null ? '–' : a.toFixed(1).replace('.', ','));
    const now = Date.now();
    const hour = new Date(now).getHours();
    const hello = hour < 5 || hour >= 18 ? 'Bonsoir' : 'Bonjour';
    // « À reprendre » : liste compacte.
    const row = (action: string, icon: string, c: string, title: string, sub: string, right = '', extra = '') =>
      `<button class="hr" data-action="${action}" ${extra} style="--tc:${c}"><span class="hr-ic">${icon}</span>
        <span class="hr-txt"><b>${title}</b><small>${sub}</small></span>${right}${icons.chevron}</button>`;
    const cards: string[] = [];
    if (has) {
      const w = named(h.White);
      const b = named(h.Black);
      const s2 = cur?.side ?? this.mySide;
      const opp = s2 ? (s2 === 'white' ? b : w) || 'l’adversaire' : '';
      const title = s2 ? `Toi contre ${esc(opp)}` : w || b ? `${esc(w || 'Blancs')} – ${esc(b || 'Noirs')}` : 'Partie sans nom';
      const res = h.Result && h.Result !== '*' ? `${h.Result.replace('1/2-1/2', '½-½')} · ` : '';
      const a = cur?.acc;
      const mine = s2 === 'black' ? 1 : 0;
      cards.push(
        row('view', icons.star, '#5468ff', title, `Ta dernière partie · ${res}${Math.ceil(g.line().length / 2)} coups`,
          a && a[mine] != null ? `<em class="hr-acc">${accTxt(a[mine])}</em>` : '', 'data-view="review"'),
      );
    }
    const daily = this.daily?.date === dayKey(now) ? this.daily : null;
    if (!daily && this.dailyState === 'idle') void this.loadDaily();
    if (daily) {
      const turn = daily.fen.split(' ')[1] === 'b' ? 'Noirs' : 'Blancs';
      const tl = themeLabels(daily.themes);
      cards.push(
        row('daily-start', icons.bolt, '#f59e0b', daily.result ? 'Défi du jour réussi ✓' : 'Défi du jour',
          `${daily.rating ? `Niveau ${daily.rating} · ` : ''}${esc(tl[0] ?? `Trait aux ${turn}`)}`),
      );
    }
    const fresh = this.recent.filter(r => r.fresh);
    if (fresh.length)
      cards.push(
        row('view', icons.download, '#12b5a0', `${fresh.length} nouvelle${fresh.length > 1 ? 's' : ''} partie${fresh.length > 1 ? 's' : ''}`,
          'Importées automatiquement · à analyser', '', 'data-view="progress"'),
      );
    const due = dueExercises(this.exercises, now);
    if (due.length)
      cards.push(row('faults-start', icons.target, '#ff7a45', 'Rejoue tes erreurs', `${due.length} faute${due.length > 1 ? 's' : ''} à revoir`));
    const st = streak(this.days, now);
    const pst = progressStats(this.recent);
    const prog = pst.acc != null ? `Précision ${accTxt(pst.acc)} % en moyenne` : pst.games ? `${pst.games} partie${pst.games > 1 ? 's' : ''}` : 'Tes stats, partie après partie';
    const tile = (action: string, icon: string, c: string, t: string, sub: string, extra = '') =>
      `<button class="ht" data-action="${action}" ${extra} style="--tc:${c}"><span class="ht-ic">${icon}</span><b>${t}</b><small>${sub}</small></button>`;
    const rings = BOT_ORDER.map(
      id => `<button class="ring" data-action="match-start" data-v="${id}" style="--ac:${COACHES[id].color}" aria-label="Affronter ${COACHES[id].name}">
        <span class="ring-face"><img src="${coachFace(id)}" alt="" width="72" height="72" decoding="async"></span>
        <b>${COACHES[id].name}</b><em>${BOTS[id].elo}</em></button>`,
    ).join('');
    return `
      <div class="greet"><small>${hello}</small><h1>Prêt pour ta prochaine partie&nbsp;?</h1></div>
      ${this.coachBubble(this.say(has ? 'homeBack' : 'homeNew'))}
      <div class="h-acts">
        <button class="h-act ink" data-action="games">${icons.download}<span>Importer une partie</span></button>
        <button class="h-act" data-action="games-paste">${icons.paste2}<span>Coller un PGN</span></button>
      </div>
      <div class="h-tiles">
        ${tile('view', icons.board, '#5468ff', 'Analyse libre', 'Le moteur sur n’importe quelle position', 'data-view="analysis"')}
        ${tile('view', icons.target, '#ff7a45', 'Entraînement', st.count ? `Série de ${st.count} jour${st.count > 1 ? 's' : ''}` : 'Défi du jour et tes fautes', 'data-view="train"')}
        ${tile('view', icons.trend, '#12b5a0', 'Ma progression', prog, 'data-view="progress"')}
        ${tile('themes', icons.puzzle, '#f2669b', 'Thèmes', 'Fourchettes, clouages, mats…')}
      </div>
      <div class="sect">Affronter les coachs</div>
      <div class="rings">${rings}</div>
      ${cards.length ? `<div class="sect">À reprendre</div>
      <div class="card h-list">${cards.join('')}</div>` : ''}`;
  }

  private trainHtml(): string {
    if (this.drill) return this.drillHtml();
    const now = Date.now();
    const st = streak(this.days, now);
    const week = lastWeek(this.days, now);
    const today = dayKey(now);
    const daily = this.daily?.date === today ? this.daily : null;
    if (!daily && this.dailyState === 'idle') void this.loadDaily();
    const due = dueExercises(this.exercises, now);
    const pr = progress(this.exercises);
    const reviewed = this.game.line().length >= 2 && !!this.reviewMoves();
    const n = reviewed ? this.keyMoments().length : 0;
    const qBadge = (q: Quality) => `<span class="qbadge" style="--qc:${QUALITY_INFO[q].color}">${qualityGlyph(q)}</span>`;
    const dailyCard = daily
      ? `<div class="tm-k">Défi du jour</div>
         <div class="tm-t">${daily.result ? 'Réussi ✓' : themeLabels(daily.themes).join(' · ') || 'Trouve le meilleur coup'}</div>
         <div class="tm-m">${daily.rating ? `Niveau ${daily.rating} · ` : ''}${daily.moves.length > 1 ? `${Math.ceil(daily.moves.length / 2)} coups à trouver` : 'Un coup à trouver'}</div>
         <button class="btn ${daily.result ? '' : 'primary'}" data-action="daily-start">${icons.play}<span>${daily.result ? 'Le refaire' : 'Commencer'}</span></button>`
      : `<div class="tm-k">Défi du jour</div>
         <div class="tm-t">${this.dailyState === 'error' ? 'Hors ligne' : 'Chargement…'}</div>
         <div class="tm-m">${this.dailyState === 'error' ? 'Le défi vient de Lichess : il faut une connexion.' : 'Un problème tiré de la base de Lichess.'}</div>
         ${this.dailyState === 'error' ? `<button class="btn" data-action="daily-retry">${icons.restart}<span>Réessayer</span></button>` : ''}`;
    const faults = this.exercises.length
      ? `<div class="card faults">
          <div class="f-head"><b>${pr.mastered} acquis sur ${pr.total}</b><span>${due.length ? `${due.length} à revoir` : 'À jour ✓'}</span></div>
          <div class="progress"><i style="width:${pr.total ? Math.round((100 * pr.mastered) / pr.total) : 0}%"></i></div>
          ${due.length ? `<button class="btn primary wide" data-action="faults-start">${icons.play}<span>Revoir ${Math.min(due.length, 10)} faute${due.length > 1 ? 's' : ''}</span></button>` : `<p class="muted">${this.say('trainDone')}</p>`}
          <div class="f-list">${(due.length ? due : this.exercises)
            .slice(0, 3)
            .map(
              e => `<div class="f-li">${qBadge(e.quality)}<span class="f-txt"><span><b class="san">${esc(e.played)}</b> au coup ${e.moveNo}</span><small>${e.opp ? `contre ${esc(e.opp)}` : 'ta partie'}${e.box >= 3 ? ' · acquis ✓' : ''}</small></span></div>`,
            )
            .join('')}</div>
        </div>`
      : `<div class="card faults"><p class="muted">${this.say('trainEmpty')}</p></div>`;
    return `
      <div class="streak card">
        <div class="st-n">${icons.bolt}<b>${st.count}</b></div>
        <div class="st-txt"><b>${st.count ? `${st.count} jour${st.count > 1 ? 's' : ''} de suite` : 'Lance ta série'}</b>
          <small>${st.today ? 'Fait pour aujourd’hui ✓' : st.count ? 'Un exercice aujourd’hui pour continuer' : 'Un exercice ou un bilan par jour'}</small></div>
        <div class="st-week">${week.map(d => `<span class="${d.on ? 'on' : ''} ${d.key === today ? 'today' : ''}">${d.label}</span>`).join('')}</div>
      </div>
      ${this.matchSectionHtml()}
      <div class="card train-main">${dailyCard}</div>
      <div class="sect">Mes fautes</div>
      ${faults}
      ${
        n
          ? `<div class="sect">Ta dernière partie</div>
        <button class="tile wide-tile" data-action="coach-first">${icons.target}<b>${n} moment${n > 1 ? 's' : ''} clé${n > 1 ? 's' : ''} à rejouer</b><small>Avec ${coachLabel(this.s.coachId)}, dans le bilan</small></button>`
          : ''
      }
      <div class="sect" id="themes">Exercices par thème</div>
      <div class="card themes">
        <div class="seg th-level" role="group" aria-label="Difficulté">${(
          [
            ['easier', 'Facile'],
            ['normal', 'Normal'],
            ['harder', 'Difficile'],
          ] as Array<[ThemeLevel, string]>
        )
          .map(([k, t]) => `<button data-action="theme-level" data-v="${k}" aria-pressed="${this.themeLevel === k}">${t}</button>`)
          .join('')}</div>
        <div class="th-grid">${TRAIN_THEMES.map(([k, t]) => {
          const st = this.themeStats[k];
          return `<button class="th" data-action="theme-start" data-v="${k}" ${this.themeLoading === k ? 'aria-busy="true"' : ''}>
            <b>${t}</b><small>${this.themeLoading === k ? 'Chargement…' : st ? `${st.ok}/${st.n} réussis` : 'Pas encore essayé'}</small></button>`;
        }).join('')}</div>
        <p class="muted small">Des problèmes tirés de la base de Lichess, différents à chaque fois.</p>
      </div></div>`;
  }

  // ───────────────────────── Exercices ─────────────────────────

  private async loadDaily(): Promise<void> {
    this.dailyState = 'loading';
    try {
      const r = await fetch('https://lichess.org/api/puzzle/daily', { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(String(r.status));
      const p = parseLichessDaily(await r.json(), dayKey(Date.now()));
      if (!p) throw new Error('format');
      if (this.daily?.id === p.id) p.result = this.daily.result;
      this.daily = p;
      saveJSON('daily', p);
      this.dailyState = 'idle';
    } catch {
      this.dailyState = 'error';
    }
    if (this.view === 'train' && !this.drill) this.renderPage();
    else if (this.view === 'home') this.renderPage();
  }

  private startDaily(): void {
    const p = this.daily;
    if (!p || p.date !== dayKey(Date.now())) {
      if (this.view !== 'train') this.setView('train');
      if (this.dailyState !== 'loading') void this.loadDaily().then(() => this.daily?.date === dayKey(Date.now()) && this.startDaily());
      return;
    }
    const tl = themeLabels(p.themes);
    this.openDrill('daily', p.id, p, 'Défi du jour', `${p.rating ? `Niveau ${p.rating}` : 'Lichess'}${tl.length ? ` · ${tl.join(' · ')}` : ''}`, [], 'drillDaily');
  }

  /** Exercice tiré au hasard dans la base Lichess sur un thème. */
  private async startTheme(theme: string): Promise<void> {
    if (this.themeLoading) return;
    const label = TRAIN_THEMES.find(t => t[0] === theme)?.[1] ?? theme;
    this.themeLoading = theme;
    if (!this.drill) this.renderPage();
    try {
      const r = await fetch(themePuzzleUrl(theme, this.themeLevel), { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(String(r.status));
      const p = parseLichessDaily(await r.json(), '');
      if (!p) throw new Error('format');
      this.themeLoading = '';
      const st = this.themeStats[theme];
      this.openDrill('theme', theme, p, `Thème · ${label}`, `${p.rating ? `Niveau ${p.rating}` : 'Lichess'}${st ? ` · ${st.ok}/${st.n} réussis` : ''}`, [], 'drillTheme', 0, p.rating);
    } catch {
      this.themeLoading = '';
      this.toast('Impossible de joindre Lichess. Vérifie ta connexion.');
      if (!this.drill) this.renderPage();
    }
  }

  private startFaults(): void {
    const q = dueExercises(this.exercises, Date.now())
      .slice(0, 10)
      .map(e => e.id);
    if (q.length) this.nextFault(q, 0);
  }

  private nextFault(queue: string[], done: number): void {
    const e = this.exercises.find(x => x.id === queue[0]);
    if (!e) return this.exitDrill();
    const glyph = `<span class="qbadge" style="--qc:${QUALITY_INFO[e.quality].color}">${qualityGlyph(e.quality)}</span>`;
    this.openDrill(
      'fault',
      e.id,
      e,
      `Mes fautes · ${done + 1}/${done + queue.length}`,
      `${e.opp ? `Contre ${esc(e.opp)}` : 'Ta partie'}, coup ${e.moveNo} : tu avais joué <b class="san">${esc(e.played)}</b> ${glyph}`,
      queue.slice(1),
      'drillFault',
      done,
    );
  }

  private openDrill(
    kind: 'fault' | 'daily' | 'theme',
    id: string,
    p: { fen: string; moves: string[]; lastMove?: string },
    title: string,
    sub: string,
    queue: string[],
    sayKey: SayKey,
    done = 0,
    rating?: number,
  ): void {
    this.drill?.d.destroy();
    this.drill = null;
    stopSpeaking();
    if (this.view !== 'train') this.setView('train');
    const page = $('#page');
    this.drill = { kind, id, d: null as unknown as Drill, title, sub, queue, done, say: sayKey, rating };
    page.innerHTML = this.drillHtml();
    this.drill.d = new Drill($('#drill-board'), p, { sounds: this.s.sounds, onChange: st => this.onDrill(st), onPosition: f => this.renderDrillCaptures(f) });
    this.renderDrillCaptures(p.fen);
    $('#drill-ui').innerHTML = this.drillUiHtml();
    document.body.classList.add('drilling');
    window.scrollTo({ top: 0 });
  }

  private drillHtml(): string {
    const dr = this.drill!;
    return `
      <div class="drill">
        <div class="drill-head">
          <button class="back-btn show" data-action="drill-exit">${icons.back}<span>Retour</span></button>
          <div class="drill-title"><b>${dr.title}</b><small>${dr.sub}</small></div>
        </div>
        <div class="cap-bar drill-cap" id="dcap-top"></div>
        <div class="drill-wrap"><div id="drill-board" class="drill-board"></div></div>
        <div class="cap-bar drill-cap" id="dcap-bot"></div>
        <div id="drill-ui">${this.drillUiHtml()}</div>
      </div>`;
  }

  private drillUiHtml(): string {
    const dr = this.drill!;
    const d = dr.d as Drill | null;
    const st: DrillState = d?.state ?? 'play';
    const turn = d ? (d.color === 'white' ? 'Blancs' : 'Noirs') : '';
    const key: SayKey = st === 'solved' ? 'drillSolved' : st === 'shown' ? 'drillShown' : dr.say;
    const ctx =
      dr.kind === 'daily'
        ? { rating: this.daily?.rating }
        : dr.kind === 'theme'
          ? { rating: dr.rating, theme: TRAIN_THEMES.find(t => t[0] === dr.id)?.[1] ?? dr.id }
          : {};
    const done = st === 'solved' || st === 'shown';
    const more = (dr.kind === 'fault' && dr.queue.length > 0) || dr.kind === 'theme';
    const actions = done
      ? more
        ? `<button class="btn primary wide" data-action="drill-next">${icons.chevron}<span>Exercice suivant</span></button>`
        : `<button class="btn primary wide" data-action="drill-exit"><span>Terminer</span></button>`
      : `<div class="btn-row"><button class="btn" data-action="drill-hint">${icons.bulb}<span>Indice</span></button>
         <button class="btn" data-action="drill-solution"><span>Solution</span></button></div>`;
    return `
      <div class="drill-status ${st}">${st === 'solved' ? (d?.helped ? 'Résolu avec aide' : 'Réussi du premier coup !') : st === 'shown' ? 'Solution' : st === 'wrong' ? 'Pas ce coup-là' : `Trait aux ${turn}`}</div>
      ${this.coachBubble(this.say(key, ctx))}
      ${actions}`;
  }

  private onDrill(st: DrillState): void {
    const dr = this.drill;
    if (!dr) return;
    if (st === 'wrong') dr.say = 'drillWrong';
    if (st === 'good') dr.say = 'drillGood';
    if (st === 'solved' || st === 'shown') {
      const clean = st === 'solved' && !dr.d.helped;
      if (dr.kind === 'fault') {
        this.exercises = recordExercise(this.exercises, dr.id, clean, Date.now());
        saveJSON('exercises', this.exercises);
      } else if (dr.kind === 'theme') {
        this.themeStats = recordTheme(this.themeStats, dr.id, clean);
        saveJSON('themes', this.themeStats);
      } else if (this.daily && st === 'solved') {
        this.daily.result = clean ? 'clean' : (this.daily.result ?? 'helped');
        saveJSON('daily', this.daily);
      }
      if (st === 'solved') this.markActive();
      if (st === 'solved') $('#drill-board')?.closest('.drill-wrap')?.classList.add('win');
    }
    const ui = $('#drill-ui');
    if (ui) ui.innerHTML = this.drillUiHtml();
  }

  private exitDrill(): void {
    this.drill?.d.destroy();
    this.drill = null;
    document.body.classList.remove('drilling');
    stopSpeaking();
    if (this.view === 'train') {
      this.renderPage();
      window.scrollTo({ top: 0 });
    }
  }

  private reviewEmptyHtml(): string {
    return `
      <div class="hero">
        ${this.coachBubble(this.say('reviewEmpty'))}
        <div class="hero-actions">
          <button class="btn primary" data-action="games">${icons.download}<span>Importer</span></button>
          <button class="btn" data-action="games-paste">${icons.paste2}<span>Coller un PGN</span></button>
        </div>
      </div>`;
  }

  /** Récupère tes dernières parties Chess.com / Lichess (au plus toutes les 20 min). */
  private async autoImport(force = false): Promise<void> {
    const s = this.s;
    const users: Array<[Source, string]> = [];
    if (s.chesscomUser) users.push(['chesscom', s.chesscomUser]);
    if (s.lichessUser) users.push(['lichess', s.lichessUser]);
    if ((!s.autoImport && !force) || !users.length || !navigator.onLine) return;
    const last = loadJSON<number>('autoImportAt') ?? 0;
    if (!force && Date.now() - last < 20 * 60_000) return;
    saveJSON('autoImportAt', Date.now());
    const seenList = loadJSON<string[]>('seenOnline');
    const seen = new Set(seenList ?? []);
    let added = 0;
    for (const [src, user] of users) {
      try {
        const page = await fetchGames(src, user);
        // Premier passage : on ne remonte que les 3 dernières parties.
        const news = freshGames(page.games, seen, seenList ? 10 : 3);
        for (const g of page.games) seen.add(g.id);
        for (const g of news.reverse()) {
          try {
            this.rememberGame(Game.fromPgn(g.pgn), g.userColor, g.date, true);
            added++;
          } catch {
            /* partie illisible : ignorée */
          }
        }
      } catch {
        /* hors ligne ou pseudo inconnu : on réessaiera plus tard */
      }
    }
    saveJSON('seenOnline', [...seen].slice(-600));
    if (force) this.toast(added ? `${added} nouvelle${added > 1 ? 's' : ''} partie${added > 1 ? 's' : ''} récupérée${added > 1 ? 's' : ''}.` : 'Pas de nouvelle partie.');
    else if (added) this.toast(`${added} nouvelle${added > 1 ? 's' : ''} partie${added > 1 ? 's' : ''} importée${added > 1 ? 's' : ''}.`);
    if (added && (this.view === 'home' || this.view === 'progress')) this.renderPage();
  }

  /** Mémorise la partie ouverte dans l'historique. */
  private rememberGame(g: Game, side: Color | null, played?: number, fresh = false): void {
    const e = recentOf(g, side, this.recent.find(r => r.id === gameId(g)));
    if (!e) return;
    if (played) e.played = played;
    if (fresh) e.fresh = true;
    this.recent = upsertRecent(this.recent, e);
    saveJSON('recent', this.recent);
  }

  /** Précisions des deux camps et bilan détaillé de ton camp (page Progression). */
  private rememberStats(sum: Record<Color, SideSummary>, moves: Array<ReviewMove & { node: MoveNode }>): void {
    const r = this.recent.find(x => x.id === gameId(this.game));
    if (!r) return;
    const w = sum.white.accuracy;
    const b = sum.black.accuracy;
    const side = r.side ?? this.mySide;
    if (r.acc && r.acc[0] === w && r.acc[1] === b && (!side || r.st)) return;
    r.acc = [w, b];
    if (side) {
      r.side = side;
      const fens = this.game.line().map(n => n.fen).reverse();
      const opening = this.book ? findOpening(this.book, fens)?.name : undefined;
      r.st = gameStat(
        moves.map(m => ({ mover: m.mover, quality: m.quality, ply: m.node.ply, fenBefore: m.node.parent!.fen })),
        side,
        sum[side].accuracy,
        sum[side].elo,
        opening,
      );
    }
    delete r.fresh;
    saveJSON('recent', this.recent);
  }

  // ───────────────────────── Échiquier ─────────────────────────

  private initBoard(): void {
    const el = $('#board');
    this.cg = Chessground(el, {
      orientation: this.orientation,
      coordinates: true,
      animation: { enabled: true, duration: 180 },
      highlight: { lastMove: true, check: true },
      draggable: { showGhost: true },
      drawable: { enabled: true },
      events: {
        change: () => {
          if (this.mode === 'setup') this.syncSetupFromBoard();
        },
      },
      movable: {
        events: { after: (orig, dest) => this.onUserMove(orig as Key, dest as Key) },
      },
    } satisfies CgConfig);
    // Flèches du moteur : verte épaisse pour le meilleur coup, plus fines ensuite.
    Object.assign(this.cg.state.drawable.brushes, {
      best: { key: 'sf1', color: '#15781B', opacity: 0.85, lineWidth: 13 },
      second: { key: 'sf2', color: '#1f6fb2', opacity: 0.55, lineWidth: 8 },
      third: { key: 'sf3', color: '#1f6fb2', opacity: 0.4, lineWidth: 6 },
      alt: { key: 'alt', color: '#7fa650', opacity: 0.6, lineWidth: 10 },
    });

    // Placement au toucher : on détecte un « tap » (sans glisser) sur une case.
    let down: { x: number; y: number; key?: CgKey } | null = null;
    el.addEventListener('pointerdown', e => {
      down = { x: e.clientX, y: e.clientY, key: this.cg.getKeyAtDomPos([e.clientX, e.clientY]) };
    });
    el.addEventListener('pointercancel', () => (down = null));
    el.addEventListener('pointerup', e => {
      const d = down;
      down = null;
      if (!d || this.mode !== 'setup' || this.tool === 'hand') return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;
      const key = this.cg.getKeyAtDomPos([e.clientX, e.clientY]);
      if (key && key === d.key) this.applyTool(key as Key);
    });
  }

  private boardFen(): string {
    return this.game.fen;
  }

  private dests(chess: Chess): Dests {
    const d: Dests = new Map();
    for (const m of chess.moves({ verbose: true })) {
      const list = d.get(m.from as CgKey) ?? [];
      list.push(m.to as CgKey);
      d.set(m.from as CgKey, list);
    }
    return d;
  }

  private syncBoard(): void {
    if (this.mode === 'setup') {
      this.cg.set({
        fen: setupToFen(this.setup).split(' ')[0],
        orientation: this.orientation,
        lastMove: undefined,
        check: false,
        turnColor: this.setup.turn,
        movable: { free: true, color: 'both', showDests: false },
        selectable: { enabled: this.tool === 'hand' },
        draggable: { enabled: true, deleteOnDropOff: true },
        drawable: { autoShapes: [] },
      });
      this.cg.state.movable.dests = undefined;
      return;
    }
    const pv = this.preview;
    $('.board-wrap').classList.toggle('previewing', !!pv);
    if (pv) {
      const fen = pv.fens[pv.idx];
      const c = new Chess(fen);
      const m = parseUci(pv.uci[pv.idx])!;
      const t: Color = c.turn() === 'w' ? 'white' : 'black';
      this.cg.set({
        fen,
        orientation: this.orientation,
        turnColor: t,
        check: c.inCheck() ? t : false,
        lastMove: [m.from as CgKey, m.to as CgKey],
        movable: { free: false, color: undefined, dests: new Map() },
      });
      this.cg.setAutoShapes([]);
      this.renderCaptures(fen);
      return;
    }
    this.renderCaptures(this.game.fen);
    const chess = this.game.chess();
    const turn: Color = chess.turn() === 'w' ? 'white' : 'black';
    const human = this.mode === 'play' ? this.s.playColor : turn;
    const canMove = !chess.isGameOver() && human === turn && !this.thinking;
    const last = this.game.lastMove;
    this.cg.set({
      fen: this.boardFen(),
      orientation: this.orientation,
      turnColor: turn,
      check: chess.inCheck() ? turn : false,
      lastMove: last ? [last.from as CgKey, last.to as CgKey] : undefined,
      movable: { free: false, color: canMove ? turn : undefined, dests: canMove ? this.dests(chess) : new Map(), showDests: true },
      selectable: { enabled: true },
      draggable: { enabled: true, deleteOnDropOff: false },
      highlight: { custom: this.hintSq ? new Map([[this.hintSq as CgKey, 'hint']]) : new Map() },
    });
    this.updateArrows();
  }

  private onUserMove(orig: Key, dest: Key): void {
    if (this.mode === 'setup') return;
    const chess = this.game.chess();
    const piece = chess.get(orig as Square);
    if (piece?.type === 'p' && (dest[1] === '8' || dest[1] === '1')) {
      this.askPromotion(piece.color === 'w' ? 'white' : 'black', dest, role => {
        if (!role) return this.syncBoard();
        this.playMove(orig + dest + role);
      });
      return;
    }
    this.playMove(orig + dest);
  }

  private askPromotion(color: Color, dest: Key, done: (role: 'q' | 'r' | 'b' | 'n' | null) => void): void {
    const box = $('#promo');
    const choices: Array<[Role, 'q' | 'r' | 'b' | 'n']> = [
      ['queen', 'q'],
      ['knight', 'n'],
      ['rook', 'r'],
      ['bishop', 'b'],
    ];
    box.innerHTML =
      `<div class="promo-box" role="dialog" aria-label="Promotion">` +
      choices
        .map(
          ([role, c]) =>
            `<button class="promo-btn" data-c="${c}" aria-label="${ROLE_NAMES[role]}">${pieceHtml({ role, color })}</button>`,
        )
        .join('') +
      `<button class="promo-cancel" data-c="x">Annuler</button></div>`;
    box.dataset.file = dest[0];
    box.hidden = false;
    const onClick = (e: Event) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b && e.target !== box) return;
      box.hidden = true;
      box.removeEventListener('click', onClick);
      const c = b?.dataset.c;
      done(c && c !== 'x' ? (c as 'q' | 'r' | 'b' | 'n') : null);
    };
    box.addEventListener('click', onClick);
  }

  private playMove(uci: string): void {
    const m = this.game.play(uci);
    if (!m) return this.syncBoard();
    this.sound(m.san);
    this.afterPositionChange();
    if (this.mode === 'play' && this.game.chess().isGameOver()) {
      if (this.match) this.matchOver();
      setTimeout(() => this.showEndDialog(), 500);
    }
  }

  private sound(san: string): void {
    if (this.s.sounds) playSound(soundForSan(san, this.game.chess().isGameOver()));
  }

  private afterPositionChange(): void {
    this.closePreview(false);
    this.hintSq = null;
    this.trackRetry();
    this.persist();
    this.syncBoard();
    this.renderMoves();
    this.renderControls();
    this.analyse();
  }

  private persist(): void {
    saveJSON('game', { game: this.game.toJSON(), orientation: this.orientation, headers: this.game.headers });
  }

  private flip(): void {
    this.orientation = this.orientation === 'white' ? 'black' : 'white';
    this.cg.set({ orientation: this.orientation });
    $('#evalbar').classList.toggle('flipped', this.orientation === 'black');
    this.renderEval();
    this.renderCaptures(this.preview ? this.preview.fens[this.preview.idx] : this.game.fen);
    this.persist();
  }

  /** Pièces prises et avantage matériel, au-dessus et au-dessous de l'échiquier (façon Chess.com). */
  private renderCaptures(fen: string): void {
    this.fillCaptures(fen, $('#cap-top'), $('#cap-bot'), this.orientation, this.game.headers);
  }

  /** Exercices : pièces prises autour de l'échiquier de l'exercice (sans noms). */
  private renderDrillCaptures(fen: string): void {
    const d = this.drill?.d;
    this.fillCaptures(fen, $('#dcap-top'), $('#dcap-bot'), d?.color ?? (fen.split(' ')[1] === 'b' ? 'black' : 'white'), {});
  }

  private fillCaptures(fen: string, top: HTMLElement | null, bot: HTMLElement | null, orientation: Color, h: Record<string, string>): void {
    if (!top || !bot) return;
    const { taken, diff } = capturedPieces(fen);
    const named = (n?: string) => (n && n !== '?' ? n : '');
    const bar = (side: Color) => {
      const name = named(side === 'white' ? h.White : h.Black);
      const elo = named(side === 'white' ? h.WhiteElo : h.BlackElo);
      const them: Color = side === 'white' ? 'black' : 'white';
      const groups = (['p', 'n', 'b', 'r', 'q'] as const)
        .filter(r => taken[them][r])
        .map(
          r =>
            `<span class="cap-g">${`<img src="${pieceUrl(this.s.pieceSet, them, CAP_ROLE[r])}" alt="">`.repeat(taken[them][r])}</span>`,
        )
        .join('');
      const adv = side === 'white' ? diff : -diff;
      const R = h.Result;
      const score = R === '1-0' ? (side === 'white' ? '1' : '0') : R === '0-1' ? (side === 'black' ? '1' : '0') : R === '1/2-1/2' ? '½' : '';
      const res = score ? `<span class="cap-res ${score === '1' ? 'win' : ''}" title="Résultat">${score}</span>` : '';
      return `${res}${name ? `<span class="cap-name">${esc(name)}${elo ? ` <small>${esc(elo)}</small>` : ''}</span>` : ''}<span class="cap-p">${groups}</span>${adv > 0 ? `<span class="cap-adv">+${adv}</span>` : ''}`;
    };
    const topSide: Color = orientation === 'white' ? 'black' : 'white';
    top.innerHTML = bar(topSide);
    bot.innerHTML = bar(orientation);
  }

  // ───────────────────────── Modes ─────────────────────────

  private setMode(mode: Mode): void {
    const prev = this.mode;
    this.mode = mode;
    document.body.dataset.mode = mode;
    const ml = document.getElementById('mode-label');
    if (ml) ml.textContent = mode === 'setup' ? 'Placer les pièces' : mode === 'play' ? 'Partie contre Stockfish' : '';
    if (mode === 'setup' && prev !== 'setup') {
      this.setup = fenToSetup(this.game.fen);
      this.setup.ep = null;
      this.prevPossible = possibleCastling(this.setup.board);
    }
    if (mode !== 'play' && this.match) this.endMatch();
    if (mode === 'play' && prev !== 'play') {
      if (this.orientation !== this.s.playColor) this.flip();
    }
    this.thinking = false;
    this.preview = null;
    this.hintSq = null;
    // L'analyse de partie ne tourne qu'en mode Analyse (sinon elle bloquerait Stockfish en mode Jouer).
    if (mode !== 'analysis') {
      this.endReview();
      this.pendingReview = false;
    }
    this.lines.clear();
    this.renderPanel();
    this.syncBoard();
    this.analyse();
  }

  private renderPanel(): void {
    const panel = $('#panel');
    if (this.mode === 'setup') panel.innerHTML = this.setupPanelHtml();
    else panel.innerHTML = this.analysisPanelHtml();
    if (this.mode === 'setup') this.renderSetupState();
    else {
      this.renderEngineHead();
      this.renderLines();
      this.renderMoves();
      this.renderControls();
      this.renderMatch();
    }
  }

  // ───────────────────────── Panneau Analyse / Jouer ─────────────────────────

  private analysisPanelHtml(): string {
    const play = this.mode === 'play';
    const s = this.s;
    const playOpts = play && this.match
      ? this.matchPanelHtml()
      : play
      ? `<div class="btn-row play-actions">
          <button class="btn" data-action="hint">${icons.bulb}<span>Indice</span></button>
          <button class="btn" data-action="takeback">${icons.undo}<span>Reprendre</span></button>
        </div>
        <div class="card play-opts">
          <div class="row"><span class="lbl">Vous jouez</span>
            <div class="seg" role="group">
              <button data-action="play-color" data-v="white" aria-pressed="${s.playColor === 'white'}">Blancs</button>
              <button data-action="play-color" data-v="black" aria-pressed="${s.playColor === 'black'}">Noirs</button>
            </div></div>
          <div class="row"><span class="lbl">Force</span>
            <div class="seg" role="group">
              <button data-action="play-strength" data-v="skill" aria-pressed="${s.playStrength === 'skill'}">Niveau</button>
              <button data-action="play-strength" data-v="elo" aria-pressed="${s.playStrength === 'elo'}">Elo</button>
            </div></div>
          <label class="row slider"><span class="lbl" id="strength-lbl"></span>
            <input type="range" id="strength" ${
              s.playStrength === 'skill' ? `min="0" max="20" step="1" value="${s.skill}"` : `min="1320" max="3190" step="10" value="${s.elo}"`
            }></label>
          <label class="row slider"><span class="lbl" id="ptime-lbl"></span>
            <input type="range" id="ptime" min="0.2" max="5" step="0.1" value="${s.playSeconds}"></label>
          <div class="row"><button class="btn" data-action="new-game">Nouvelle partie</button>
            <button class="btn" data-action="engine-move">Stockfish joue</button></div>
        </div>`
      : '';
    return `
      <div class="players" id="players" hidden></div>
      <div class="graph card" id="graph" hidden></div>
      <div class="opening" id="opening"></div>
      <div class="moves" id="moves"></div>
      <div id="varbar" class="varbar"></div>
      <div id="coach" class="coach card" hidden aria-live="polite"></div>
      <div id="preview" class="preview card" hidden></div>
      ${playOpts}
      <div class="card engine">
        <div class="engine-head">
          ${
            play
              ? ''
              : `<label class="switch" aria-label="Activer le moteur"><input type="checkbox" id="engine-on" ${s.engineOn ? 'checked' : ''}><span></span></label>`
          }
          <div class="eval-big" id="eval-big">…</div>
          <div class="engine-meta">
            <div id="engine-depth" class="depth"></div>
            <button id="engine-name" class="engine-name" data-action="settings"></button>
          </div>
        </div>
        <div id="engine-extra"></div>
        ${play ? '<div id="play-status" class="play-status"></div>' : '<ol class="lines" id="lines"></ol>'}
      </div>
      <div class="summary" id="summary" hidden></div>
`;
  }

  private renderEngineHead(): void {
    if (this.mode === 'setup') return;
    const name = $('#engine-name');
    const extra = $('#engine-extra');
    if (!name || !extra) return;
    const l = this.loaded;
    name.textContent = l
      ? `SF ${this.engineVersion()} · ${l.flavor.startsWith('full') ? 'Complète' : 'Lite'} · ${l.threads} thread${l.threads > 1 ? 's' : ''}`
      : this.engineStatus;
    let html = '';
    const d = this.download;
    if (d) {
      const pct = d.total ? (100 * d.loaded) / d.total : 0;
      const mb = (n: number) => (n / 1048576).toFixed(1);
      html += `<div class="progress" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100">
        <div class="progress-bar" style="width:${d.phase === 'init' ? 100 : pct}%"></div></div>
        <div class="progress-txt">${
          d.phase === 'init'
            ? `Initialisation : ${esc(FLAVOR_LABEL[d.flavor])}…`
            : `Téléchargement ${d.flavor.startsWith('full') ? 'version complète' : 'version lite'} : ${mb(d.loaded)} / ${mb(d.total)} Mo`
        }</div>`;
    } else if (l && !l.flavor.startsWith('full') && !this.loading) {
      html += `<button class="chip upgrade" data-action="engine-full">${icons.bolt}<span>Passer à la version complète <small id="full-size"></small></span></button>`;
      void this.fullSizeLabel();
    }
    if (this.engineNotes.length) html += `<div class="notes">${this.engineNotes.map(n => `<p>${esc(n)}</p>`).join('')}</div>`;
    extra.innerHTML = html;
  }

  private async fullSizeLabel(): Promise<void> {
    const flavor = pickFlavor('full', this.device).flavor;
    try {
      const [cached, mb] = await Promise.all([isCached(flavor), wasmSizeMb(flavor)]);
      const el = $('#full-size');
      if (el) el.textContent = cached ? '(déjà en cache)' : `(${Math.round(mb)} Mo, une seule fois)`;
    } catch {
      /* manifest indisponible */
    }
  }

  private engineVersion(): string {
    const name = this.loaded?.name ?? '';
    return /Stockfish\s+([\w.]+)/.exec(name)?.[1] ?? '19';
  }

  /** Barre d'outils fixée en bas : navigation (Analyse/Jouer) ou actions de placement. */
  private renderControls(): void {
    const c = $('#toolbar');
    if (!c) return;
    if (this.mode === 'setup') {
      const ok = validateSetup(this.setup).length === 0;
      c.innerHTML = `
        <button class="tb-btn" data-action="clear">${icons.trash}<span>Vider</span></button>
        <button class="tb-btn" data-action="startpos">${icons.start}<span>Départ</span></button>
        <button class="tb-btn" data-action="flip">${icons.flip}<span>Retourner</span></button>
        <button class="tb-go ${ok ? '' : 'invalid'}" data-action="analyse-setup">Analyser →</button>`;
      return;
    }
    const g = this.game;
    const pv = this.preview;
    const canBack = pv ? true : g.canBack();
    const canFwd = pv ? pv.idx < pv.uci.length - 1 : g.canForward();
    const revTools = `
        <button class="icon-btn" data-action="rev-summary" aria-label="Bilan">${icons.list}</button>
        <button class="icon-btn" data-action="flip" aria-label="Retourner l'échiquier">${icons.flip}</button>
        <button class="icon-btn" data-action="engine-toggle" aria-label="Lignes du moteur" aria-pressed="${this.showEngine}">${icons.engine}</button>`;
    const live = this.match && !this.match.over;
    const matchTools = `
        <button class="icon-btn" data-action="flip" aria-label="Retourner l'échiquier">${icons.flip}</button>
        ${
          live
            ? `<button class="icon-btn" data-action="takeback" aria-label="Reprendre le coup">${icons.undo}</button>
        <button class="icon-btn draw-btn" data-action="match-draw" aria-label="Proposer la nulle">½</button>
        <button class="icon-btn" data-action="match-resign" aria-label="Abandonner">${icons.flag}</button>`
            : `<button class="icon-btn" data-action="match-again" aria-label="Revanche">${icons.restart}</button>`
        }`;
    // Outils à gauche, navigation à droite (sous le pouce) : précédent / suivant en gros.
    c.innerHTML = `
      <div class="tb-tools">${this.view === 'review' ? revTools : this.match ? matchTools : `
        <button class="icon-btn" data-action="flip" aria-label="Retourner l'échiquier">${icons.flip}</button>
        ${
          this.mode === 'analysis'
            ? `<button class="icon-btn" data-action="arrows" aria-label="Flèches" aria-pressed="${this.s.arrows}">${this.s.arrows ? icons.arrows : icons.arrowsOff}</button>`
            : ''
        }
        <button class="icon-btn" data-action="new-game" aria-label="Nouvelle partie">${icons.restart}</button>
        <button class="icon-btn" data-action="more" aria-label="Plus d’outils">${icons.more}</button>`}
      </div>
      <div class="tb-nav">
        <button class="icon-btn tb-end" data-action="first" aria-label="Début" ${canBack ? '' : 'disabled'}>${icons.first}</button>
        <button class="icon-btn tb-step" data-action="back" aria-label="Coup précédent" ${canBack ? '' : 'disabled'}>${icons.back}</button>
        <button class="icon-btn tb-step" data-action="forward" aria-label="Coup suivant" ${canFwd ? '' : 'disabled'}>${icons.forward}</button>
        <button class="icon-btn tb-end" data-action="last" aria-label="Fin" ${canFwd ? '' : 'disabled'}>${icons.last}</button>
      </div>`;
  }

  private renderMoves(): void {
    const el = $('#moves');
    if (!el) return;
    const g = this.game;
    const line = g.line();
    let html = `<button class="mv start ${g.ply === 0 ? 'active' : ''}" data-action="goto" data-id="0">Départ</button>`;
    line.forEach((m, i) => {
      const [, turn, , , , full] = m.parent!.fen.split(' ');
      if (turn === 'w') html += `<span class="num">${full}.</span>`;
      else if (i === 0 || m.parent!.children.length > 1) html += `<span class="num">${full}…</span>`;
      const cls = [
        'mv',
        m === g.cur ? 'active' : '',
        m.ply > g.ply ? 'after' : '',
        g.isMainline(m) ? '' : 'var',
        m.parent!.children.length > 1 ? 'fork' : '',
      ].join(' ');
      const q = this.mode === 'play' && !this.game.chess().isGameOver() ? undefined : this.qualityOf(m);
      const glyph = q
        ? `<span class="q q-${q}" style="--qc:${QUALITY_INFO[q].color}" title="${QUALITY_INFO[q].label}">${qualityGlyph(q)}</span>`
        : '';
      html += `<button class="${cls}" data-action="goto" data-id="${m.id}">${esc(localizeSan(m.san, this.s.lang))}${glyph}</button>`;
    });
    const status = this.gameStatus();
    if (status) html += `<span class="result">${status}</span>`;
    el.innerHTML = html;
    // Défilement horizontal seulement (ne fait pas bouger le panneau).
    const active = el.querySelector<HTMLElement>('.active');
    if (active) el.scrollLeft = active.offsetLeft - el.clientWidth / 2 + active.offsetWidth / 2;
    this.renderVarbar();
    this.renderCoach();
    this.renderGraph();
    this.renderPlayers();
    this.renderSummary();
    void this.renderOpening();
  }

  // ───────────────────────── Évaluations, qualité, graphique ─────────────────────────

  /** Évaluation connue d'une position (les fins de partie sont évaluées directement). */
  private evalOf(fen: string): PositionEval | undefined {
    const c = new Chess(fen);
    if (c.isCheckmate()) return { score: { type: 'mate', value: c.turn() === 'w' ? -1 : 1 }, depth: 99 };
    if (c.isDraw()) return { score: { type: 'cp', value: 0 }, depth: 99 };
    // L'évaluation de la revue (budget uniforme) prime : le bilan compare des positions évaluées pareil.
    return this.revEvals.get(evKey(fen)) ?? this.evals.get(evKey(fen));
  }

  private qualityOf(n: MoveNode): Quality | undefined {
    if (!n.parent) return;
    // Coup de théorie : la position obtenue figure dans la base d'ouvertures (comme « Théorique » sur Chess.com).
    if (this.book[positionKey(n.fen)] && n.ply <= this.bookPly()) return 'book';
    const before = this.evalOf(n.parent.fen);
    const after = this.evalOf(n.fen);
    if (!before || !after || before.depth < MIN_Q_DEPTH || after.depth < MIN_Q_DEPTH) return;
    const mover = this.turnOf(n.parent.fen);
    return classifyMove(before, after, n.uci, mover, n.parent.fen, {
      scale: this.s.scale,
      rating: this.ratingOf(mover),
      second: (before as RevEval).second,
      prevOppLoss: this.epLoss(n.parent),
      legalMoves: new Chess(n.parent.fen).moves().length,
    });
  }

  /** Classement du joueur (en-têtes PGN), s'il est connu. */
  private ratingOf(c: Color): number | undefined {
    const v = c === 'white' ? this.game.headers.WhiteElo : this.game.headers.BlackElo;
    return v && /^\d{3,4}$/.test(v) ? Number(v) : undefined;
  }

  /** Points attendus perdus par le coup qui mène à ce nœud (0 si inconnu). */
  private epLoss(n: MoveNode): number {
    if (!n.parent) return 0;
    const before = this.evalOf(n.parent.fen);
    const after = this.evalOf(n.fen);
    if (!before || !after) return 0;
    const mover = this.turnOf(n.parent.fen);
    const r = this.ratingOf(mover);
    const ep = (sc: Score) => (mover === 'white' ? expectedPoints(sc, r) : 1 - expectedPoints(sc, r));
    return Math.max(0, ep(before.score) - ep(after.score));
  }

  /** Mémorise l'évaluation de la ligne principale du moteur pour une position. */
  private captureEval(fen: string, info: InfoLine): void {
    if (info.multipv !== 1 || info.bound) return;
    const k = evKey(fen);
    const old = this.evals.get(k);
    if (old && old.depth > info.depth) return;
    this.evals.delete(k);
    this.evals.set(k, { score: toWhitePov(info.score, this.turnOf(fen)), depth: info.depth, best: info.pv[0] });
    const deeper = !old || Math.floor(old.depth / 2) !== Math.floor(info.depth / 2);
    if (deeper) this.queueEvalUi();
    clearTimeout(this.evalsSaveTimer);
    this.evalsSaveTimer = window.setTimeout(() => {
      const all = [...this.evals.entries()].slice(-800);
      saveJSON(
        'evals',
        all.map(([key, e]) => [key, e.score.type, e.score.value, e.depth, e.best ?? '']),
      );
    }, 2000);
  }

  private evalUiQueued = false;
  /** Rafraîchit graphique et qualités au plus une fois par seconde. */
  private queueEvalUi(): void {
    if (this.evalUiQueued) return;
    this.evalUiQueued = true;
    setTimeout(() => {
      this.evalUiQueued = false;
      if (this.mode === 'setup') return;
      this.renderMoves();
      this.updateArrows();
    }, 1000);
  }

  private graphPoints(): Array<GraphPoint & { node: MoveNode }> {
    const nodes = [this.game.root, ...this.game.line()];
    return nodes.map(node => {
      const e = this.evalOf(node.fen);
      return {
        id: node.id,
        node,
        wc: e && e.depth >= MIN_Q_DEPTH ? winningChances(e.score) : null,
        quality: this.qualityOf(node),
      };
    });
  }

  private renderGraph(): void {
    const el = $('#graph');
    if (!el) return;
    const over = this.game.chess().isGameOver();
    const show = this.game.line().length >= 2 && (this.mode === 'analysis' || (this.mode === 'play' && over));
    el.hidden = !show;
    if (!show) return;
    const pts = this.graphPoints();
    const missing = pts.filter(p => p.wc === null).length;
    const known = pts.length - missing;
    // Sans évaluations, la courbe serait plate et vide : simple bouton compact.
    const showArea = known >= 2;
    el.classList.toggle('card', showArea);
    el.classList.toggle('graph-compact', !showArea);
    let foot = '';
    if (this.review) {
      const pct = this.review.total ? (100 * this.review.done) / this.review.total : 0;
      const where = { cloud: 'base Lichess', server: 'serveur', device: 'appareil' }[this.review.source];
      foot = `<div class="graph-foot"><span>Analyse (${where})… ${this.review.done}/${this.review.total}</span>
        <div class="progress"><div class="progress-bar" style="width:${pct}%"></div></div>
        <button class="chip" data-action="review-stop">Arrêter</button></div>`;
    } else if (this.reviewTodo().length) {
      foot = `<div class="graph-foot"><button class="chip" data-action="review">${icons.bolt}<span>${
        showArea ? 'Analyser la partie en profondeur' : 'Analyser la partie'
      }</span></button></div>`;
    }
    el.innerHTML = showArea
      ? `<div class="graph-area" data-action="graph" role="slider" aria-label="Évaluation de la partie : toucher pour aller à un coup">${graphSvg(
          pts,
          this.game.cur.id,
        )}</div>${foot}`
      : foot;
    if (!foot && !showArea) el.hidden = true;
  }

  private onGraphTap(e: MouseEvent, area: HTMLElement): void {
    const r = area.getBoundingClientRect();
    const pts = this.graphPoints();
    const i = pointAt((e.clientX - r.left) / r.width, pts.length);
    if (pts[i].node === this.game.cur) return;
    this.game.goto(pts[i].id);
    this.thinking = false;
    this.afterPositionChange();
  }

  /**
   * Analyse chaque position de la ligne affichée (graphique, qualité des coups,
   * bilan). Comme Chess.com et ChessSigma : plusieurs moteurs lite en parallèle,
   * chacun sur une position, avec le même budget pour toutes.
   */
  private async startReview(): Promise<void> {
    if (this.review) return;
    if (!this.engine) {
      this.pendingReview = true;
      return this.toast('Analyse lancée dès que le moteur est prêt…');
    }
    this.reviewed.clear();
    const todo = this.reviewTodo();
    if (!todo.length) {
      // Sur l'écran bilan, le résultat s'affiche directement : pas besoin de le dire.
      if (this.view === 'analysis') this.toast('Toute la partie est déjà analysée ✓');
      return;
    }
    const review = {
      done: 0,
      total: todo.length,
      pool: null as ReviewPool | null,
      inFlight: new Set<string>(),
      source: 'cloud' as 'cloud' | 'server' | 'device',
      abort: new AbortController(),
    };
    this.review = review;
    this.engine.stop();
    this.renderGraph();
    this.queueRender();

    // 1. Ouverture : base cloud de Lichess (analyses très profondes déjà calculées).
    if (this.s.cloudEval) await this.reviewCloud(review);
    if (this.review !== review) return;

    // 2. Serveur d'analyse (Stockfish natif) s'il est configuré et répond.
    if (this.s.serverUrl && this.reviewTodo().length) {
      review.source = 'server';
      this.renderGraph();
      const ok = await this.reviewServer(review);
      if (this.review !== review) return;
      if (!ok) this.toast('Serveur d\'analyse injoignable : analyse sur l\'appareil');
    }
    if (!this.reviewTodo().length) return this.finishReview();

    // 3. Sur l'appareil : plusieurs moteurs lite en parallèle.
    review.source = 'device';
    this.renderGraph();
    let pool: ReviewPool;
    try {
      pool = await ReviewPool.create(poolSize(this.device), this.engine);
    } catch {
      this.review = null;
      this.renderGraph();
      return this.toast('Analyse impossible : moteur indisponible');
    }
    if (this.review !== review) return pool.dispose();
    review.pool = pool;
    if (pool.borrowed) {
      this.setOpt('UCI_LimitStrength', false);
      this.setOpt('Skill Level', 20);
      this.setOpt('MultiPV', 2);
    }
    this.reviewPump();
  }

  /** Enregistre une évaluation venue de la base cloud ou du serveur. */
  private storeRemote(fen: string, e: RemoteEval, tier: number): void {
    const r = this.review;
    this.storeRevEval(fen, {
      score: e.score,
      depth: Math.max(e.depth, MIN_Q_DEPTH),
      best: e.pv[0],
      pv: e.pv,
      second: e.second,
      tier,
    });
    if (r) r.done = Math.min(r.total, r.total - this.reviewTodo().length);
    this.queueEvalUi();
    this.renderGraph();
  }

  /**
   * Positions d'ouverture déjà connues de la base cloud de Lichess (profondeur
   * 40 à 60). On s'arrête à la première position inconnue : les suivantes ne
   * le sont presque jamais.
   */
  private async reviewCloud(review: NonNullable<App['review']>): Promise<void> {
    const nodes = [this.game.root, ...this.game.line()].filter(n => n.ply <= 30);
    for (const n of nodes) {
      if (this.review !== review) return;
      const k = evKey(n.fen);
      const old = this.revEvals.get(k);
      if (old && old.tier >= REVIEW_TIER.max) continue;
      if (new Chess(n.fen).isGameOver()) continue;
      let e: RemoteEval | null = null;
      try {
        e = await cloudEval(n.fen, review.abort.signal);
      } catch {
        return;
      }
      if (!e || e.depth < 20) return;
      this.storeRemote(n.fen, e, REVIEW_TIER.max);
    }
  }

  /** Toute la partie d'un coup au serveur d'analyse. Faux s'il ne répond pas. */
  private async reviewServer(review: NonNullable<App['review']>): Promise<boolean> {
    const speed = this.s.reviewSpeed;
    const fens = this.reviewTodo();
    try {
      await serverAnalyse(
        this.s.serverUrl,
        fens,
        SERVER_NODES[speed],
        (fen, e) => {
          if (this.review === review) this.storeRemote(fen, e, REVIEW_TIER[speed]);
        },
        review.abort.signal,
      );
      return true;
    } catch {
      return false;
    }
  }

  /** Arrête l'analyse de partie et libère ses moteurs. */
  private endReview(): void {
    const r = this.review;
    if (!r) return;
    this.review = null;
    this.pendingReview = false;
    r.abort.abort();
    r.pool?.dispose();
  }

  /** Positions déjà traitées sans résultat exploitable (évite de boucler dessus). */
  private reviewed = new Set<string>();

  private book: OpeningBook = {};

  /** Dernier demi-coup de la ligne encore dans la théorie (0 si aucun). */
  private bookPly(): number {
    let last = 0;
    for (const n of this.game.line()) if (this.book[positionKey(n.fen)]) last = n.ply;
    return last;
  }

  private isBookFen(fen: string): boolean {
    const bookPly = this.bookPly();
    if (!bookPly) return false;
    const n = [this.game.root, ...this.game.line()].find(x => x.fen === fen);
    return !!n && n.ply < bookPly;
  }

  private reviewTodo(): string[] {
    const tier = REVIEW_TIER[this.s.reviewSpeed];
    const bookPly = this.bookPly();
    const nodes = [this.game.root, ...this.game.line()];
    const seen = new Set<string>();
    return nodes
      .filter(n => {
        const k = evKey(n.fen);
        if (seen.has(k)) return false;
        seen.add(k);
        const c = new Chess(n.fen);
        if (c.isGameOver()) return false;
        const e = this.revEvals.get(k);
        const need = n.ply < bookPly ? 0 : tier;
        return (!e || e.tier < need) && !this.reviewed.has(k);
      })
      .map(n => n.fen);
  }

  /** Donne une position à chaque moteur libre du groupe. */
  private reviewPump(): void {
    const r = this.review;
    if (this.mode !== 'analysis') return this.endReview();
    if (!r?.pool) return;
    const todo = this.reviewTodo().filter(f => !r.inFlight.has(evKey(f)));
    if (!todo.length && !r.inFlight.size) return this.finishReview();
    let free = r.pool.free;
    while (free > 0 && todo.length) {
      const [fen] = todo.splice(0, 1);
      free--;
      void this.reviewOne(fen);
    }
  }

  private async reviewOne(fen: string): Promise<void> {
    const r = this.review;
    if (!r?.pool) return;
    const k = evKey(fen);
    const speed = this.s.reviewSpeed;
    const book = this.isBookFen(fen);
    r.inFlight.add(k);
    const res = await r.pool.analyse(fen, book ? REVIEW_GO_BOOK : REVIEW_GO[speed]);
    r.inFlight.delete(k);
    if (this.review !== r) return;
    if (res) {
      this.storeRevEval(fen, {
        score: toWhitePov(res.score, this.turnOf(fen)),
        depth: Math.max(res.depth, MIN_Q_DEPTH),
        best: res.pv[0],
        pv: res.pv,
        second: res.second ? toWhitePov(res.second, this.turnOf(fen)) : undefined,
        tier: book ? 0 : REVIEW_TIER[speed],
      });
    } else this.reviewed.add(k);
    r.done = Math.min(r.total, r.total - this.reviewTodo().length - r.inFlight.size);
    this.queueEvalUi();
    this.renderGraph();
    this.reviewPump();
  }

  private storeRevEval(fen: string, e: RevEval): void {
    const k = evKey(fen);
    this.revEvals.delete(k);
    this.revEvals.set(k, e);
    clearTimeout(this.revSaveTimer);
    this.revSaveTimer = window.setTimeout(() => {
      const all = [...this.revEvals.entries()].slice(-1500);
      saveJSON(
        'revEvals2',
        all.map(([key, x]) => [
          key,
          x.score.type,
          x.score.value,
          x.depth,
          x.best ?? '',
          x.tier,
          (x.pv ?? []).slice(0, 12).join(' '),
          x.second ? `${x.second.type}:${x.second.value}` : '',
        ]),
      );
    }, 1500);
  }

  private finishReview(): void {
    this.endReview();
    this.toast('Analyse de la partie terminée ✓');
    this.renderMoves();
    if (this.summaryFor === this.game) $('#summary')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.analyse();
  }

  // ───────────────────────── Bilan de partie ─────────────────────────

  private renderPlayers(): void {
    const el = $('#players');
    if (!el) return;
    const h = this.game.headers;
    const named = (n?: string) => n && n !== '?' ? n : '';
    const w = named(h.White);
    const b = named(h.Black);
    el.hidden = this.mode !== 'analysis' || (!w && !b);
    if (el.hidden) return;
    const elo = (e?: string) => (e && e !== '?' ? ` <small>${esc(e)}</small>` : '');
    const res = h.Result && h.Result !== '*' ? h.Result.replace('1/2-1/2', '½-½') : '–';
    const site = h.Site?.includes('chess.com') ? 'Chess.com' : h.Site?.includes('lichess') ? 'Lichess' : '';
    el.innerHTML = `<span class="pl"><i class="dot w"></i>${esc(w || 'Blancs')}${elo(h.WhiteElo)}</span>
      <b class="pl-res">${res}</b>
      <span class="pl"><i class="dot b"></i>${esc(b || 'Noirs')}${elo(h.BlackElo)}</span>
      ${site ? `<span class="pl-site">${site}</span>` : ''}`;
  }

  /** Coups de la ligne affichée avec leurs évaluations (null si incomplet). */
  private reviewMoves(): Array<ReviewMove & { node: MoveNode }> | null {
    const out: Array<ReviewMove & { node: MoveNode }> = [];
    const bookPly = this.bookPly();
    for (const n of this.game.line()) {
      const before = this.evalOf(n.parent!.fen);
      const after = this.evalOf(n.fen);
      if (!before || !after || before.depth < MIN_Q_DEPTH || after.depth < MIN_Q_DEPTH) return null;
      out.push({
        node: n,
        mover: this.turnOf(n.parent!.fen),
        wcBefore: winningChances(before.score),
        wcAfter: winningChances(after.score),
        cpBefore: cpOf(before.score),
        cpAfter: cpOf(after.score),
        book: n.ply <= bookPly,
        quality: this.qualityOf(n),
        epLoss: (() => {
          const mv = this.turnOf(n.parent!.fen);
          const ep = (sc: Score) => {
            const w = sc.type === 'mate' ? (sc.value > 0 ? 1 : 0) : 1 / (1 + Math.exp(-ELO_SLOPE * sc.value));
            return mv === 'white' ? w : 1 - w;
          };
          return Math.max(0, ep(before.score) - ep(after.score));
        })(),
      });
    }
    return out;
  }

  /** Partie pour laquelle le bilan a été demandé (il ne s'affiche que sur demande). */
  private summaryFor: Game | null = null;

  private openSummary(): void {
    this.summaryFor = this.game;
    if (this.reviewTodo().length || !this.reviewMoves()) {
      this.reviewed.clear();
      if (this.reviewTodo().length && !this.review) void this.startReview();
    }
    this.renderSummary();
    $('#summary')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private renderSummary(): void {
    const el = $('#summary');
    if (!el) return;
    const show = this.mode === 'analysis' && this.game.line().length >= 2;
    el.hidden = !show;
    if (!show) return;
    const asked = this.summaryFor === this.game;
    const moves = asked && !this.review ? this.reviewMoves() : null;
    if (!moves) {
      el.classList.remove('card');
      if (asked && this.review) {
        const pct = this.review.total ? Math.round((100 * this.review.done) / this.review.total) : 0;
        el.innerHTML = `${this.coachBubble(this.say('reviewing'))}
          <div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
          <p class="muted small center">Analyse : ${this.review.done} / ${this.review.total} positions</p>`;
      } else el.innerHTML = `<button class="btn primary wide" data-action="summary-open">${icons.bolt}<span>Analyser la partie</span></button>`;
      return;
    }
    const rated = (v?: string) => (v && /^\d{3,4}$/.test(v) ? Number(v) : undefined);
    const sum = summarize(moves, { white: rated(this.game.headers.WhiteElo), black: rated(this.game.headers.BlackElo) });
    this.rememberStats(sum, moves);
    this.harvestFaults(moves);
    this.markActive();
    const h = this.game.headers;
    const name = (n: string | undefined, d: string) => esc(n && n !== '?' ? n : d);
    const acc = (a: number | null) => (a === null ? '–' : a.toFixed(1).replace('.', ','));
    const cell = (q: Quality, c: 'white' | 'black') => {
      const n = sum[c].counts[q];
      return `<button class="sum-n ${n ? 'has' : ''}" data-action="jump-q" data-q="${q}" data-c="${c}" ${n ? '' : 'disabled'}>${n}</button>`;
    };
    const n = this.s.coach ? this.keyMoments().length : 0;
    const quote = this.summaryText(moves, c => sum[c].accuracy);
    this.lastSum = { sum, quote };
    const nm = (c: Color) => name(c === 'white' ? h.White : h.Black, c === 'white' ? 'Blancs' : 'Noirs');
    const player = (c: Color) => {
      const me = this.mySide === c;
      return `<button class="rep-pl ${me ? 'me' : ''}" data-action="my-side" data-v="${c}" aria-pressed="${me}">
        <span class="rep-av ${c === 'white' ? 'w' : 'b'}">${nm(c).charAt(0).toUpperCase()}</span><span class="rep-nm">${me ? 'Toi' : nm(c)}</span></button>`;
    };
    const row = (q: Quality) => {
      const c = QUALITY_INFO[q].color;
      return `<div class="rep-row" style="--qc:${c}"><span class="rep-lbl">${QUALITY_INFO[q].label}</span>${cell(q, 'white')}<span class="qbadge">${qualityGlyph(q)}</span>${cell(q, 'black')}</div>`;
    };
    el.innerHTML = `
      ${this.coachBubble(quote)}
      <div class="card rep">
        <div class="rep-row rep-head"><span class="rep-lbl">Joueurs</span>${player('white')}<span></span>${player('black')}</div>
        <div class="rep-row rep-accrow"><span class="rep-lbl">Précision</span><b class="sum-acc box w ${this.mySide === 'white' ? 'me' : ''}">${acc(sum.white.accuracy)}</b><span></span><b class="sum-acc box b ${this.mySide === 'black' ? 'me' : ''}">${acc(sum.black.accuracy)}</b></div>
        <div class="rep-sep"></div>
        ${Q_ORDER.map(row).join('')}
        <div class="rep-sep"></div>
        <div class="rep-row rep-elo"><span class="rep-lbl">Elo de la partie</span><b>${sum.white.elo ?? '–'}</b><span></span><b>${sum.black.elo ?? '–'}</b></div>
      </div>
      ${this.mySide ? '' : '<p class="rep-hint">Touche ton nom pour un bilan rien qu’à toi.</p>'}
      <div class="rep-more">
        <button class="btn" data-action="share-card">${icons.share}<span>Partager</span></button>
        <button class="btn" data-action="summary-redo">${icons.restart}<span>Réanalyser</span></button>
      </div>
      <div class="rep-cta"><button class="btn primary big wide" data-action="review-start">${icons.play}<span>Démarrer le bilan</span>${n ? `<small>${n} moment${n > 1 ? 's' : ''} clé${n > 1 ? 's' : ''}</small>` : ''}</button></div>`;
    this.animateSummary(el);
  }

  /** Premier affichage d'un bilan : les précisions défilent, la courbe se dessine. */
  private animateSummary(el: HTMLElement): void {
    const id = gameId(this.game) + (this.mySide ?? '');
    if (this.animatedFor === id || document.body.dataset.screen !== 'summary') return;
    this.animatedFor = id;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.body.classList.add('reveal');
    setTimeout(() => document.body.classList.remove('reveal'), 1600);
    for (const b of el.querySelectorAll<HTMLElement>('.rep .sum-acc')) {
      const target = Number(b.textContent?.replace(',', '.'));
      if (!Number.isFinite(target)) continue;
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / 1100);
        const v = target * (1 - Math.pow(1 - k, 3));
        b.textContent = v.toFixed(1).replace('.', ',');
        if (k < 1 && b.isConnected) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }

  private async shareSummary(): Promise<void> {
    const ls = this.lastSum;
    if (!ls) return;
    const h = this.game.headers;
    const named = (n: string | undefined, d: string) => (n && n !== '?' ? n : d);
    const sum = ls.sum;
    this.toast('Préparation de l’image…');
    try {
      const canvas = await drawShareCard({
        white: named(h.White, 'Blancs'),
        black: named(h.Black, 'Noirs'),
        whiteElo: h.WhiteElo,
        blackElo: h.BlackElo,
        result: h.Result && h.Result !== '*' ? h.Result : '–',
        opening: (() => {
          const line = this.game.line();
          const o = this.book ? findOpening(this.book, [...line].reverse().map(n => n.fen).concat(this.game.root.fen)) : null;
          return o ? `${o.eco} · ${o.name}` : undefined;
        })(),
        date: h.Date && /^\d{4}\.\d\d\.\d\d$/.test(h.Date) ? shortDate(new Date(h.Date.replace(/\./g, '-')).getTime()) : shortDate(Date.now()),
        acc: [sum.white.accuracy, sum.black.accuracy],
        elo: [sum.white.elo ?? null, sum.black.elo ?? null],
        me: this.mySide,
        counts: { white: sum.white.counts, black: sum.black.counts },
        coach: this.s.coachId,
        quote: ls.quote,
      });
      const r = await shareCanvas(canvas, 'bilan-chessknova.png');
      if (r === 'downloaded') this.toast('Image enregistrée ✓');
    } catch {
      this.toast('Impossible de créer l’image');
    }
  }

  /** Phrase d'ouverture du coach sur le bilan (ton du coach choisi). */
  private summaryText(moves: Array<ReviewMove & { node: MoveNode }>, accuracy: (c: Color) => number | null): string {
    const serious = new Set<Quality>(['mistake', 'miss', 'blunder']);
    const side = this.mySide;
    const of = (c: Color) => moves.filter(m => m.mover === c);
    const faults = (c: Color) => of(c).filter(m => m.quality && serious.has(m.quality));
    const moveNo = (m: { node: MoveNode }) => Math.ceil(m.node.ply / 2);
    if (!side) return this.say('sumNoSide', { w: faults('white').length, b: faults('black').length });
    const mine = faults(side);
    const a = accuracy(side);
    const ctx: SayCtx = {
      n: mine.length,
      move: mine[0] ? moveNo(mine[0]) : 0,
      brill: of(side).filter(m => m.quality === 'brilliant' || m.quality === 'great').length,
      acc: a === null ? '–' : a.toFixed(1).replace('.', ','),
    };
    return this.say(mine.length === 0 ? 'sumClean' : mine.length === 1 ? 'sumOne' : 'sumMany', ctx);
  }

  /** Les fautes du joueur deviennent des exercices (une fois la partie analysée). */
  private harvestFaults(moves: Array<ReviewMove & { node: MoveNode }>): void {
    const side = this.mySide;
    const gid = gameId(this.game);
    if (!side || this.harvested.has(gid + side)) return;
    this.harvested.add(gid + side);
    const h = this.game.headers;
    const opp = (side === 'white' ? h.Black : h.White) || '';
    const fresh: Exercise[] = [];
    for (const m of moves) {
      if (m.mover !== side || !m.quality || !['mistake', 'miss', 'blunder'].includes(m.quality)) continue;
      const parent = m.node.parent!;
      const best = this.evalOf(parent.fen)?.best;
      if (!best || best === m.node.uci) continue;
      fresh.push({
        id: exerciseId(parent.fen, best),
        fen: parent.fen,
        moves: [best],
        lastMove: parent.uci || undefined,
        played: localizeSan(m.node.san, this.s.lang),
        quality: m.quality as FaultQuality,
        opp: opp && opp !== '?' ? opp : '',
        moveNo: Math.ceil(m.node.ply / 2),
        gameId: gid,
        added: Date.now(),
        box: 0,
        due: 0,
        tries: 0,
        solved: 0,
      });
    }
    const before = this.exercises.length;
    this.exercises = addExercises(this.exercises, fresh);
    if (this.exercises.length !== before) saveJSON('exercises', this.exercises);
  }

  private markActive(): void {
    const d = markActive(this.days, Date.now());
    if (d !== this.days) {
      this.days = d;
      saveJSON('days', d);
    }
  }

  /** Va au prochain coup d'une qualité donnée pour un camp (en boucle). */
  private jumpToQuality(q: Quality, c: 'white' | 'black'): void {
    const hits = (this.reviewMoves() ?? []).filter(m => m.mover === c && m.quality === q).map(m => m.node);
    if (!hits.length) return;
    const next = hits.find(n => n.ply > this.game.cur.ply) ?? hits[0];
    this.game.goto(next.id);
    this.thinking = false;
    this.afterPositionChange();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ───────────────────────── Importer une partie ─────────────────────────

  private openGames(): void {
    const d = $<HTMLDialogElement>('#games-dialog');
    this.renderGamesDialog();
    if (!d.open) d.showModal();
  }

  private renderGamesDialog(): void {
    const d = $<HTMLDialogElement>('#games-dialog');
    const s = this.s;
    const src = s.gamesSource;
    const tabs = (['chesscom', 'lichess', 'text'] as const)
      .map(
        t =>
          `<button data-action="games-src" data-v="${t}" aria-pressed="${src === t}">${t === 'text' ? 'PGN / FEN' : SOURCE_LABEL[t]}</button>`,
      )
      .join('');
    let body: string;
    if (src === 'text') {
      body = `
        <p class="muted small">Collez une partie (PGN, suite de coups comme « 1. e4 e5 2. Cf3 ») ou une position (FEN).</p>
        <textarea id="games-text" rows="7" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6…"></textarea>
        <div class="btn-row">
          <button class="btn" type="button" data-action="paste" data-src="games-text">${icons.paste}<span>Coller</span></button>
          <button class="btn primary" type="button" data-action="games-load-text">${icons.bolt}<span>Analyser</span></button>
        </div>`;
    } else {
      const user = src === 'chesscom' ? s.chesscomUser : s.lichessUser;
      const o = this.online;
      const list = o.games
        .map((g, i) => {
          const opp = g.userColor === 'white' ? g.black : g.white;
          const oppElo = g.userColor === 'white' ? g.blackElo : g.whiteElo;
          const badge = { win: ['+', 'Gagnée'], loss: ['−', 'Perdue'], draw: ['=', 'Nulle'] }[g.outcome];
          return `<li><button type="button" class="grow" data-action="games-open" data-i="${i}">
            <span class="gres g-${g.outcome}" title="${badge[1]}">${badge[0]}</span>
            <span class="gmain"><b>${esc(opp)}${oppElo ? ` <small>${oppElo}</small>` : ''}</b>
              <small>${esc(g.speed)} · ${shortDate(g.date)} · ${g.result.replace('1/2-1/2', '½-½')}</small></span>
            <i class="dot ${g.userColor === 'white' ? 'w' : 'b'}" title="Vous aviez les ${g.userColor === 'white' ? 'Blancs' : 'Noirs'}"></i>
          </button></li>`;
        })
        .join('');
      const status = o.loading
        ? '<p class="muted small">Chargement…</p>'
        : o.error
          ? `<p class="err small">${esc(o.error)}</p>`
          : o.user && !o.games.length
            ? '<p class="muted small">Aucune partie trouvée.</p>'
            : !o.user
              ? `<p class="muted small">Entrez votre pseudo ${SOURCE_LABEL[src]} : vos dernières parties terminées s'affichent. Aucun mot de passe n'est demandé.</p>`
              : '';
      body = `
        <div class="games-search">
          <input id="games-user" type="text" inputmode="text" autocapitalize="off" autocomplete="username" spellcheck="false"
            placeholder="Pseudo ${SOURCE_LABEL[src]}" value="${esc(user)}" enterkeyhint="search">
          <button class="btn primary" type="button" data-action="games-search">Rechercher</button>
        </div>
        ${status}
        ${o.games.length ? `<ul class="glist">${list}</ul>` : ''}
        ${o.next && !o.loading && o.games.length ? '<button class="btn wide" type="button" data-action="games-more">Parties plus anciennes</button>' : ''}`;
    }
    d.innerHTML = `
      <div class="sheet games-sheet">
        <header><h2>Importer une partie</h2><button class="icon-btn" type="button" data-action="close-dialog" aria-label="Fermer">${icons.close}</button></header>
        <div class="seg wide" role="group">${tabs}</div>
        <section>${body}</section>
      </div>`;
    const input = $<HTMLInputElement>('#games-user', d);
    input?.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void this.searchGames();
      }
    });
  }

  private async searchGames(more = false): Promise<void> {
    const src = this.s.gamesSource;
    if (src === 'text') return;
    const o = this.online;
    if (o.loading) return;
    let user = o.user;
    if (!more) {
      user = ($<HTMLInputElement>('#games-user')?.value ?? '').trim();
      if (!user) return this.toast('Entrez un pseudo.');
      if (src === 'chesscom') this.s.chesscomUser = user;
      else this.s.lichessUser = user;
      this.save();
      Object.assign(o, { games: [], next: null, user });
    }
    o.loading = true;
    o.error = '';
    this.renderGamesDialog();
    try {
      const page = more && o.next ? await fetchMore(o.next) : await fetchGames(src, user);
      if (this.s.gamesSource !== src || o.user !== user) return;
      o.games = more ? [...o.games, ...page.games] : page.games;
      o.next = page.next;
    } catch (e) {
      o.error =
        e instanceof SourceError ? e.message : `Impossible de joindre ${SOURCE_LABEL[src]} (${(e as Error).message}).`;
    } finally {
      o.loading = false;
      if ($<HTMLDialogElement>('#games-dialog').open) this.renderGamesDialog();
    }
  }

  /** Charge une partie importée, met le joueur en bas et lance l'analyse complète. */
  private openImported(game: Game, color: Color | null): void {
    this.endReview();
    this.preview = null;
    this.game = game;
    this.game.toStart();
    this.mySide = color;
    this.retry = null;
    this.engine?.newGame();
    if (color && this.orientation !== color) this.flip();
    $<HTMLDialogElement>('#games-dialog').close();
    if (this.mode !== 'analysis') this.setMode('analysis');
    this.thinking = false;
    this.afterPositionChange();
    this.rememberGame(game, color);
    if (game.line().length >= 2) {
      this.summaryFor = game;
      void this.startReview();
      this.setView('review', 'summary');
    } else this.setView('analysis');
  }

  private loadImportedText(): void {
    const text = ($<HTMLTextAreaElement>('#games-text')?.value ?? '').trim();
    if (!text) return this.toast('Collez d’abord une partie ou une FEN.');
    const looksFen = /^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}(\s|$)/.test(text);
    if (looksFen) {
      if (this.loadFen(text)) $<HTMLDialogElement>('#games-dialog').close();
      return;
    }
    let g: Game;
    try {
      g = Game.fromPgn(text);
    } catch (e) {
      return this.toast(`Partie illisible : ${(e as Error).message}`);
    }
    if (!g.line().length && !g.root.children.length) return this.toast('Aucun coup trouvé dans le texte.');
    this.openImported(g, null);
  }

  private async renderOpening(): Promise<void> {
    const el = $('#opening');
    if (!el) return;
    const fens: string[] = [];
    for (let n: MoveNode | null = this.game.cur; n; n = n.parent) fens.push(n.fen);
    const book = await loadOpenings();
    this.book = book;
    const o = findOpening(book, fens);
    if (!$('#opening')) return;
    el.innerHTML = o ? `<span class="eco">${esc(o.eco)}</span> ${esc(o.name)}` : '';
    el.hidden = !o;
  }

  private showEndDialog(): void {
    if (this.match) return this.showMatchEnd();
    const d = $<HTMLDialogElement>('#end-dialog');
    const status = this.gameStatus();
    if (!status || d.open) return;
    const chess = this.game.chess();
    const humanWon =
      chess.isCheckmate() && (chess.turn() === 'w' ? 'black' : 'white') === this.s.playColor;
    const title = chess.isCheckmate() ? (humanWon ? 'Victoire !' : 'Défaite') : 'Partie nulle';
    d.innerHTML = `
      <form method="dialog" class="sheet end-sheet">
        <div class="end-icon">${chess.isCheckmate() ? (humanWon ? '🏆' : '♚') : '½'}</div>
        <h2>${title}</h2>
        <p class="muted">${esc(status)}</p>
        <button class="btn primary big" type="button" data-action="end-analyse">${icons.bolt}<span>Analyser la partie</span></button>
        <div class="btn-row">
          <button class="btn" type="button" data-action="end-replay">Rejouer</button>
          <button class="btn" value="close">Fermer</button>
        </div>
      </form>`;
    d.showModal();
  }

  // ───────────────────────── Matchs contre les coachs ─────────────────────────

  private matchSectionHtml(): string {
    const m = this.match;
    if (m) {
      const c = COACHES[m.coach];
      return `<div class="sect">Affronter les coachs</div>
        <div class="card match-resume">${coachAvatar(m.coach, 52)}
          <div><b>Partie en cours contre ${c.name}</b><small>${BOTS[m.coach].elo} Elo · coup ${Math.ceil(this.game.line().length / 2) || 1}</small></div>
          <button class="btn primary" data-action="match-resume">${icons.play}<span>Reprendre</span></button></div>`;
    }
    const seg = (v: string, label: string) =>
      `<button data-action="match-color" data-v="${v}" aria-pressed="${this.matchColor === v}">${label}</button>`;
    const rows = BOT_ORDER.map(id => {
      const c = COACHES[id];
      const r = this.records[id];
      const rec = r && r.w + r.d + r.l ? `${r.w} V · ${r.d} N · ${r.l} D` : 'Jamais affronté·e'.replace('·e', id === 'charlotte' ? 'e' : '');
      return `<div class="mc" style="--ac:${c.color}">
        ${coachAvatar(id, 56)}
        <div class="mc-txt"><b>${c.name} <span class="elo">${BOTS[id].elo}</span></b><small>${MATCH_PERSONA[id]}</small><small class="mc-rec">${rec}</small></div>
        <button class="btn ${r?.w ? '' : 'primary'}" data-action="match-start" data-v="${id}">Jouer</button>
      </div>`;
    }).join('');
    return `<div class="sect">Affronter les coachs</div>
      <div class="card match-list">
        <div class="mc-color"><span>Tu joues</span><div class="seg" role="group">${seg('white', 'Blancs')}${seg('random', 'Au hasard')}${seg('black', 'Noirs')}</div></div>
        ${rows}
      </div>`;
  }

  private matchPanelHtml(): string {
    const m = this.match!;
    return `<div id="match-box" class="match-box"></div>${
      m.over
        ? `<div class="btn-row play-actions match-actions">
            <button class="btn primary" data-action="match-again">${icons.restart}<span>Revanche</span></button>
            <button class="btn" data-action="end-analyse">${icons.bolt}<span>Voir le bilan</span></button></div>`
        : ''
    }`;
  }

  /** Bulle du coach adverse (avec « … » pendant qu'il réfléchit). */
  private renderMatch(): void {
    const box = $('#match-box');
    const m = this.match;
    if (!box || !m) return;
    const c = COACHES[m.coach];
    const voice =
      'speechSynthesis' in window
        ? `<button class="speak ${this.matchVoice ? 'on' : ''}" data-action="match-voice" aria-pressed="${this.matchVoice}" aria-label="Voix de ${c.name}">${icons.volume}</button>`
        : '';
    const typing = this.thinking && !m.over;
    box.innerHTML = `<div class="bubble match-bubble" data-coach="${m.coach}" style="--ac:${c.color}">${coachAvatar(m.coach, 46)}
      <div class="bubble-body"><small>${c.name} · ${BOTS[m.coach].elo} Elo</small>${voice}
      <p>${typing ? '<span class="typing"><i></i><i></i><i></i></span>' : esc(m.text)}</p></div></div>`;
  }

  private matchSay(key: BanterKey, ctx: { san?: string; mine?: string } = {}): void {
    const m = this.match;
    if (!m) return;
    m.text = banter(m.coach, key, ctx);
    this.renderMatch();
    if (this.matchVoice) speak(m.coach, m.text);
  }

  private startMatch(coach: CoachId): void {
    const color: Color = this.matchColor === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : this.matchColor;
    this.endReview();
    this.preview = null;
    this.retry = null;
    const g = new Game();
    const name = COACHES[coach].name;
    const elo = String(BOTS[coach].elo);
    g.headers =
      color === 'white'
        ? { White: 'Toi', Black: name, BlackElo: elo, Event: `Match contre ${name}` }
        : { White: name, WhiteElo: elo, Black: 'Toi', Event: `Match contre ${name}` };
    this.game = g;
    this.mySide = color;
    this.engine?.newGame();
    this.thinking = false;
    this.s.playColor = color;
    this.save();
    this.match = { coach, color, lastEval: null, text: banter(coach, 'start'), over: null };
    if (this.orientation !== color) this.flip();
    if (this.mode !== 'play') this.setMode('play');
    else {
      this.renderPanel();
      this.afterPositionChange();
    }
    this.showMatch();
    if (this.matchVoice) speak(coach, this.match.text);
  }

  private showMatch(): void {
    this.setView('analysis');
    this.renderPanel();
    this.renderMatch();
  }

  private endMatch(): void {
    this.match = null;
    document.body.classList.remove('matching');
    stopSpeaking();
  }

  /** Le coach réfléchit : recherche courte multi-lignes, puis tirage du coup selon son niveau. */
  private matchThink(engine: Engine, fen: string): void {
    const m = this.match!;
    const p = BOTS[m.coach];
    this.setOpt('UCI_LimitStrength', false);
    this.setOpt('Skill Level', 20);
    this.setOpt('MultiPV', p.multipv);
    this.thinking = true;
    this.syncBoard();
    this.renderMatch();
    const lines = new Map<number, InfoLine>();
    const t0 = performance.now();
    engine.analyse({
      fen,
      go: `depth ${p.depth}`,
      onInfo: info => {
        if (info.pv.length && !info.bound) lines.set(info.multipv, info);
      },
      onBestMove: best => {
        if (this.match !== m || this.game.fen !== fen) return;
        const cands: Candidate[] = [...lines.values()].map(l => ({ uci: l.pv[0], cp: scoreToCp(l.score) })).sort((a, b) => b.cp - a.cp);
        const legal = new Chess(fen).moves({ verbose: true }).map(x => x.lan);
        const uci = pickBotMove(cands, legal, p) ?? best.best;
        const wait = Math.max(0, p.minDelay - (performance.now() - t0));
        setTimeout(() => {
          if (this.match !== m || this.game.fen !== fen || !uci) return;
          this.matchPlay(uci, cands);
        }, wait);
      },
    });
  }

  private matchPlay(uci: string, cands: Candidate[]): void {
    const m = this.match!;
    const before = this.game.cur;
    const userSan = before.san;
    const best = cands[0]?.cp ?? 0;
    const chosen = cands.find(c => c.uci === uci);
    const userLoss = m.lastEval === null || !cands.length || !userSan ? null : best - m.lastEval;
    this.thinking = false;
    this.playMove(uci);
    if (this.game.cur === before) return;
    const san = this.game.cur.san ?? '';
    // Coup au hasard hors des candidats : on ne connaît pas son éval précise, on la suppose mauvaise.
    const botEval = chosen ? chosen.cp : best - 300;
    m.lastEval = chosen ? chosen.cp : null;
    if (m.over) return;
    const key = turnKey({
      userLoss,
      botLoss: best - botEval,
      botEval,
      userCapture: !!userSan?.includes('x'),
      userCheck: !!userSan && /[+#]/.test(userSan),
      botCapture: san.includes('x'),
      botCheck: /[+#]/.test(san),
      botCastle: san.startsWith('O-O'),
    });
    this.matchSay(key, { san: localizeSan(san, this.s.lang), mine: userSan ? localizeSan(userSan, this.s.lang) : undefined });
  }

  /** Fin de partie : score, réplique finale. */
  private matchOver(how?: 'resign' | 'agreed'): void {
    const resign = how === 'resign';
    const m = this.match;
    if (!m || m.over) return;
    const chess = this.game.chess();
    let res: 'win' | 'loss' | 'draw';
    if (resign) res = 'loss';
    else if (how === 'agreed') res = 'draw';
    else if (chess.isCheckmate()) res = (chess.turn() === 'w' ? 'black' : 'white') === m.color ? 'win' : 'loss';
    else res = 'draw';
    m.over = res;
    const r = (this.records[m.coach] ??= { w: 0, d: 0, l: 0 });
    r[res === 'win' ? 'w' : res === 'loss' ? 'l' : 'd']++;
    saveJSON('matches', this.records);
    this.game.headers.Result = res === 'draw' ? '1/2-1/2' : (res === 'win') === (m.color === 'white') ? '1-0' : '0-1';
    this.markActive();
    this.thinking = false;
    this.renderPanel();
    this.renderControls();
    if (resign) m.reason = 'Abandon';
    if (how === 'agreed') m.reason = 'Nulle par accord mutuel';
    this.matchSay(resign ? 'resign' : how === 'agreed' ? 'drawAccept' : res === 'win' ? 'userWin' : res === 'loss' ? 'botWin' : 'draw');
    this.syncBoard();
  }

  private showMatchEnd(): void {
    const m = this.match;
    if (!m) return;
    const d = $<HTMLDialogElement>('#end-dialog');
    if (d.open) return;
    const c = COACHES[m.coach];
    const r = this.records[m.coach] ?? { w: 0, d: 0, l: 0 };
    const title = m.over === 'win' ? 'Victoire !' : m.over === 'draw' ? 'Partie nulle' : 'Défaite';
    d.innerHTML = `
      <form method="dialog" class="sheet end-sheet match-end" style="--ac:${c.color}">
        ${coachAvatar(m.coach, 88)}
        <h2>${title}</h2>
        ${m.reason || this.gameStatus() ? `<p class="muted">${esc(m.reason || this.gameStatus())}</p>` : ''}
        <p class="match-quote">« ${esc(m.text)} »</p>
        <p class="muted">Contre ${c.name} : ${r.w} victoire${r.w > 1 ? 's' : ''} · ${r.d} nulle${r.d > 1 ? 's' : ''} · ${r.l} défaite${r.l > 1 ? 's' : ''}</p>
        <button class="btn primary big" type="button" data-action="match-again">${icons.restart}<span>Revanche</span></button>
        <div class="btn-row">
          <button class="btn" type="button" data-action="end-analyse">${icons.bolt}<span>Voir le bilan</span></button>
          <button class="btn" type="button" data-action="match-quit">Autre coach</button>
        </div>
      </form>`;
    d.showModal();
  }

  private hint(): void {
    const engine = this.engine;
    const chess = this.game.chess();
    const turn: Color = chess.turn() === 'w' ? 'white' : 'black';
    if (!engine || this.thinking || turn !== this.s.playColor || chess.isGameOver()) return;
    const fen = this.game.fen;
    this.toast('Recherche d’un indice…');
    this.setOpt('UCI_LimitStrength', false);
    this.setOpt('Skill Level', 20);
    this.setOpt('MultiPV', 1);
    engine.analyse({
      fen,
      go: 'movetime 1200',
      onBestMove: b => {
        if (this.game.fen !== fen || !b.best || this.mode !== 'play') return;
        this.hintSq = b.best.slice(0, 2) as Key;
        this.syncBoard();
        const piece = chess.get(this.hintSq as Square);
        const names: Record<string, string> = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
        this.toast(`Indice : jouez ${piece?.type === 'q' || piece?.type === 'r' ? 'la' : 'le'} ${names[piece?.type ?? 'p']} entouré${piece?.type === 'q' || piece?.type === 'r' ? 'e' : ''}`);
      },
    });
  }

  // ───────────────────────── Coach : explication des coups ─────────────────────────

  /** Ligne du moteur connue pour une position (revue, sinon analyse en direct). */
  private pvOf(fen: string): string[] {
    const r = this.revEvals.get(evKey(fen));
    if (r?.pv?.length) return r.pv;
    if (this.linesFen === fen) {
      const l = this.lines.get(1);
      if (l?.info.pv.length) return l.info.pv;
    }
    const b = this.evalOf(fen)?.best;
    return b ? [b] : [];
  }

  private explanationOf(n: MoveNode, q: Quality): Explanation | null {
    const p = n.parent!;
    const before = this.evalOf(p.fen);
    const after = this.evalOf(n.fen);
    if (!before || !after) return null;
    const bestPv = this.pvOf(p.fen);
    if (!bestPv.length && before.best) bestPv.push(before.best);
    const afterPv = this.pvOf(n.fen);
    const key = [n.id, q, before.score.value, after.score.value, bestPv.slice(0, 4).join(), afterPv.slice(0, 4).join(), this.s.lang].join('|');
    if (this.coachCache.has(key)) return this.coachCache.get(key)!;
    let opening: string | undefined;
    if (q === 'book') {
      const fens: string[] = [];
      for (let c: MoveNode | null = n; c; c = c.parent) fens.push(c.fen);
      opening = findOpening(this.book, fens)?.name;
    }
    let e: Explanation | null = null;
    try {
      e = explainMove({ fenBefore: p.fen, uci: n.uci, quality: q, before: before.score, after: after.score, bestPv, afterPv, lang: this.s.lang, opening });
    } catch {
      e = null;
    }
    if (this.coachCache.size > 300) this.coachCache.clear();
    this.coachCache.set(key, e);
    return e;
  }

  /** Texte avec coups en gras (**Cf3**) → HTML sûr. */
  private rich(t: string): string {
    return esc(t).replace(/\*\*(.+?)\*\*/g, '<b class="san">$1</b>');
  }

  /** Coups de la ligne principale qui méritent d'être revus. */
  private keyMoments(): MoveNode[] {
    const out: MoveNode[] = [];
    for (let n = this.game.root.children[0]; n; n = n.children[0]) {
      const q = this.qualityOf(n);
      if (!q || !KEY_MOMENTS.has(q)) continue;
      if (this.mySide && this.turnOf(n.parent!.fen) !== this.mySide && q !== 'blunder') continue;
      out.push(n);
    }
    return out;
  }

  private renderCoach(): void {
    const el = $('#coach');
    if (!el) return;
    const hide = () => {
      el.hidden = true;
      el.innerHTML = '';
      this.coachShownFor = -1;
    };
    document.body.classList.toggle('retrying', !!this.retry && this.retry.state !== 'ok' && this.retry.state !== 'ko');
    if (this.mode !== 'analysis' || !this.s.coach) return hide();
    if (this.retry) {
      const was = this.retry.state;
      this.judgeRetry();
      if (was !== this.retry.state) {
        document.body.classList.toggle('retrying', false);
        this.updateArrows();
      }
      return this.renderRetry(el);
    }
    const n = this.game.cur;
    if (!n.parent) return hide();
    const q = this.qualityOf(n);
    if (!q) return hide();
    const e = this.explanationOf(n, q);
    if (!e) return hide();
    const info = QUALITY_INFO[q];
    const before = this.evalOf(n.parent.fen)!;
    const after = this.evalOf(n.fen)!;
    const fault = FAULTS.has(q);
    const moments = this.keyMoments();
    const prev = [...moments].reverse().find(m => m.ply < n.ply);
    const next = moments.find(m => m.ply > n.ply);
    const reviewing = !!this.review;
    el.style.setProperty('--qc', info.color);
    el.classList.toggle('in', this.coachShownFor !== n.id);
    this.coachShownFor = n.id;
    el.innerHTML = `
      <div class="coach-head">
        ${coachAvatar(this.s.coachId, 40)}
        <div class="coach-main">
          <div class="coach-who">${coachLabel(this.s.coachId)}</div>
          <div class="coach-title"><span class="qbadge" aria-hidden="true">${qualityGlyph(q)}</span> ${this.rich(e.title)}</div>
        </div>
        ${'speechSynthesis' in window ? `<button class="speak" data-action="speak" aria-label="Écouter">${icons.volume}</button>` : ''}
        <span class="coach-eval" title="Évaluation avant → après">${fmtScore(before.score)} → ${fmtScore(after.score)}</span>
      </div>
      ${e.lines.map(l => `<p>${this.rich(l)}</p>`).join('')}
      ${e.tags.length ? `<div class="coach-tags">${e.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="coach-actions">
        ${e.bestLine ? `<button class="btn ${fault ? 'primary' : ''}" data-action="coach-best">${icons.play}<span>Meilleur coup</span></button>` : ''}
        ${e.afterLine?.length ? `<button class="btn" data-action="coach-after"><span>${fault ? 'Pourquoi ?' : 'La suite'}</span></button>` : ''}
        ${fault && !reviewing ? `<button class="btn" data-action="coach-retry">${icons.undo}<span>Réessayer</span></button>` : ''}
      </div>
      ${
        moments.length
          ? `<div class="coach-nav">
        <button class="chip" data-action="coach-prev" ${prev ? '' : 'disabled'}>‹ Moment clé</button>
        <span class="muted small">${moments.length} moment${moments.length > 1 ? 's' : ''} clé${moments.length > 1 ? 's' : ''}${this.mySide ? ' (vous)' : ''}</span>
        <button class="chip" data-action="coach-next" ${next ? '' : 'disabled'}>Moment clé ›</button>
      </div>`
          : ''
      }`;
    el.hidden = false;
  }

  /** Carte du mode « Réessayer ». */
  private renderRetry(el: HTMLElement): void {
    const r = this.retry!;
    const orig = this.game.node(r.origId);
    const parent = this.game.node(r.parentId);
    if (!orig || !parent) {
      this.retry = null;
      el.hidden = true;
      return;
    }
    const side = this.turnOf(parent.fen) === 'white' ? 'les Blancs' : 'les Noirs';
    const playedSan = `<b class="san">${esc(localizeSan(orig.san, this.s.lang))}</b>`;
    let head = '';
    let body = '';
    let actions = '';
    let color = '#5c8bb0';
    let symbol = '?';
    if (r.state === 'wait') {
      head = `À vous : trouvez mieux que ${playedSan}`;
      body = `<p>Jouez un coup pour ${side} sur l'échiquier.</p>`;
      actions = `<button class="btn" data-action="retry-hint">${icons.bulb}<span>Indice</span></button>
        <button class="btn" data-action="retry-solution"><span>Solution</span></button>
        <button class="btn" data-action="retry-cancel"><span>Annuler</span></button>`;
    } else if (r.state === 'check') {
      head = 'Vérification de votre coup…';
      body = this.s.engineOn ? '<p class="muted">Le moteur évalue votre coup.</p>' : '<p>Activez le moteur pour vérifier votre coup.</p>';
      actions = `<button class="btn" data-action="retry-again">${icons.undo}<span>Autre coup</span></button>`;
    } else {
      const tried = r.tryId !== undefined ? this.game.node(r.tryId) : orig;
      const ok = r.state === 'ok';
      const info = QUALITY_INFO[r.q ?? 'good'];
      color = ok ? '#7fa650' : info.color;
      symbol = ok ? qualityGlyph('excellent') : qualityGlyph(r.q ?? 'good');
      const san = `<b class="san">${esc(localizeSan(tried?.san ?? '', this.s.lang))}</b>`;
      head = ok ? `Bravo ! ${san} : ${info.label.toLowerCase()}` : tried === orig ? `C'est le coup de la partie` : `${san} : ${info.label.toLowerCase()}`;
      body = ok
        ? `<p>${r.q === 'best' ? "C'est le meilleur coup." : 'Bien mieux que le coup de la partie.'}</p>`
        : `<p>Ce n'est pas encore ça. Cherchez un autre coup.</p>`;
      actions = ok
        ? `<button class="btn primary" data-action="retry-cancel"><span>Continuer</span></button>
           <button class="btn" data-action="coach-next"><span>Moment clé suivant ›</span></button>`
        : `<button class="btn primary" data-action="retry-again">${icons.undo}<span>Réessayer</span></button>
           <button class="btn" data-action="retry-solution"><span>Solution</span></button>
           <button class="btn" data-action="retry-cancel"><span>Abandonner</span></button>`;
    }
    el.style.setProperty('--qc', color);
    el.classList.toggle('in', this.coachShownFor !== -2 - r.state.length);
    this.coachShownFor = -2 - r.state.length;
    el.innerHTML = `
      <div class="coach-head">${coachAvatar(this.s.coachId, 40)}
        <div class="coach-main"><div class="coach-who">${coachLabel(this.s.coachId)}</div>
        <div class="coach-title"><span class="qbadge" aria-hidden="true">${symbol}</span> ${head}</div></div></div>
      ${body}
      <div class="coach-actions">${actions}</div>`;
    el.hidden = false;
  }

  /** Suit le coup joué pendant « Réessayer » et le juge dès que son évaluation est connue. */
  private trackRetry(): void {
    const r = this.retry;
    if (!r) return;
    const cur = this.game.cur;
    if (cur.id === r.parentId) {
      r.state = 'wait';
      return;
    }
    if (cur.parent?.id !== r.parentId) {
      // L'utilisateur est allé ailleurs : on quitte l'exercice.
      this.dropTry();
      this.retry = null;
      return;
    }
    if (r.tryId !== cur.id) {
      r.tryId = cur.id;
      r.state = 'check';
      r.q = undefined;
    }
    this.judgeRetry();
  }

  private judgeRetry(): void {
    const r = this.retry;
    if (!r || r.state !== 'check' || r.tryId === undefined) return;
    const n = this.game.node(r.tryId)!;
    const best = this.evalOf(this.game.node(r.parentId)!.fen)?.best;
    const q: Quality | undefined = n.uci === best ? 'best' : n.id === r.origId ? this.qualityOf(n) ?? 'mistake' : this.qualityOf(n);
    if (!q) return;
    r.q = q;
    r.state = RETRY_OK.has(q) ? 'ok' : 'ko';
    if (this.s.sounds) playSound(r.state === 'ok' ? 'end' : 'check');
  }

  /** Retire le coup d'essai s'il a été créé pour l'exercice. */
  private dropTry(): void {
    const r = this.retry;
    if (!r || r.tryId === undefined || r.known.has(r.tryId)) return;
    const n = this.game.node(r.tryId);
    if (n) this.game.remove(n);
    r.tryId = undefined;
  }

  private coachAction(a: string): void {
    const n = this.game.cur;
    switch (a) {
      case 'coach-best': {
        const p = n.parent;
        if (!p) return;
        const pv = this.pvOf(p.fen);
        this.openLine(p.fen, pv.slice(0, 10), 0, 'Meilleur coup', true);
        return;
      }
      case 'coach-after': {
        const q = this.qualityOf(n);
        const pv = this.pvOf(n.fen);
        this.openLine(n.fen, pv.slice(0, 10), 0, q && FAULTS.has(q) ? 'La réponse de l\'adversaire' : 'La suite', true);
        return;
      }
      case 'coach-retry': {
        const p = n.parent;
        if (!p) return;
        this.retry = { parentId: p.id, origId: n.id, known: new Set(p.children.map(c => c.id)), state: 'wait' };
        this.game.goto(p.id);
        this.afterPositionChange();
        return;
      }
      case 'coach-next':
      case 'coach-prev': {
        if (this.retry) {
          const orig = this.retry.origId;
          this.dropTry();
          this.retry = null;
          this.game.goto(orig);
        }
        const m = this.keyMoments();
        const cur = this.game.cur;
        const t = a === 'coach-next' ? m.find(x => x.ply > cur.ply) : [...m].reverse().find(x => x.ply < cur.ply);
        if (t) {
          this.game.goto(t.id);
          this.thinking = false;
        }
        this.afterPositionChange();
        return;
      }
      case 'retry-hint': {
        const r = this.retry;
        const best = r && this.evalOf(this.game.node(r.parentId)!.fen)?.best;
        if (!best) return this.toast('Indice indisponible');
        this.hintSq = best.slice(0, 2) as Key;
        this.syncBoard();
        return;
      }
      case 'retry-solution': {
        const r = this.retry;
        if (!r) return;
        const p = this.game.node(r.parentId)!;
        this.dropTry();
        this.game.goto(p.id);
        r.state = 'wait';
        r.tryId = undefined;
        this.afterPositionChange();
        this.openLine(p.fen, this.pvOf(p.fen).slice(0, 10), 0, 'Solution', true);
        return;
      }
      case 'retry-again': {
        const r = this.retry;
        if (!r) return;
        this.dropTry();
        this.game.goto(r.parentId);
        r.state = 'wait';
        this.afterPositionChange();
        return;
      }
      case 'retry-cancel': {
        const r = this.retry;
        if (!r) return;
        this.dropTry();
        this.retry = null;
        this.game.goto(r.origId);
        this.afterPositionChange();
        return;
      }
    }
  }

  /** Choix entre variantes au coup courant + promouvoir / supprimer. */
  private renderVarbar(): void {
    const el = $('#varbar');
    if (!el) return;
    const g = this.game;
    const cur = g.cur;
    const sanOf = (n: MoveNode) => esc(localizeSan(n.san, this.s.lang));
    let html = '';
    if (cur.children.length > 1) {
      const next = g.next();
      html += `<div class="var-choices"><span class="lbl">Suites</span>${cur.children
        .map(
          (c, i) =>
            `<button class="chip ${c === next ? 'on' : ''}" data-action="goto" data-id="${c.id}">${i === 0 ? '★ ' : ''}${sanOf(c)}</button>`,
        )
        .join('')}</div>`;
    }
    if (cur.parent && !g.isMainline(cur) && !this.retry) {
      html += `<div class="var-actions"><span class="lbl">Variante</span>
        <button class="chip" data-action="var-promote">★ Ligne principale</button>
        <button class="chip danger" data-action="var-delete">${icons.trash}<span>Supprimer</span></button></div>`;
    }
    el.innerHTML = html;
    el.hidden = !html;
  }

  // ───────────────────────── Aperçu d'une ligne ─────────────────────────

  private openPreview(multipv: number, idx = 0): void {
    const l = this.lines.get(multipv);
    if (!l || !l.sans.length) return;
    this.openLine(this.game.fen, l.info.pv.slice(0, l.sans.length), idx);
  }

  /** Aperçu d'une ligne depuis `fen` (sur l'échiquier, sans toucher à la partie). */
  private openLine(fen: string, uci: string[], idx = 0, title?: string, auto = false): void {
    const fens: string[] = [];
    const sans: string[] = [];
    const c = new Chess(fen);
    for (const u of uci) {
      const m = parseUci(u);
      if (!m) break;
      try {
        sans.push(c.move(m).san);
      } catch {
        break;
      }
      fens.push(c.fen());
    }
    if (!sans.length) return;
    this.stopAuto();
    this.preview = { fen, uci: uci.slice(0, sans.length), sans, fens, idx, title };
    if (auto && sans.length > 1) {
      const pv = this.preview;
      pv.auto = window.setInterval(() => {
        if (this.preview !== pv || pv.idx >= pv.uci.length - 1) return this.stopAuto();
        pv.idx++;
        if (this.s.sounds) playSound(soundForSan(pv.sans[pv.idx], false));
        this.renderPreview();
      }, 1100);
    }
    this.renderPreview();
  }

  private stopAuto(): void {
    if (this.preview?.auto) {
      clearInterval(this.preview.auto);
      this.preview.auto = undefined;
      if ($('#preview')) this.renderPreviewHead();
    }
  }

  private renderPreviewHead(): void {
    const btn = document.querySelector<HTMLElement>('#preview [data-action="pv-auto"]');
    if (btn) btn.innerHTML = this.preview?.auto ? `${icons.pause}` : `${icons.play}`;
  }

  private closePreview(render = true): void {
    this.stopAuto();
    const had = !!this.preview;
    this.preview = null;
    if (render && had) {
      this.renderPreview();
    } else {
      const el = $('#preview');
      if (el) el.hidden = true;
      $('.board-wrap').classList.remove('previewing');
    }
  }

  private renderPreview(): void {
    const el = $('#preview');
    const pv = this.preview;
    if (el) {
      el.hidden = !pv;
      if (pv) {
        const [, turn, , , , full] = pv.fen.split(' ');
        let white = turn === 'w';
        let num = Number(full) || 1;
        let moves = '';
        pv.sans.forEach((san, i) => {
          if (white) moves += `<span class="num">${num}.</span>`;
          else if (i === 0) moves += `<span class="num">${num}…</span>`;
          moves += `<button class="mv ${i === pv.idx ? 'active' : ''}" data-action="pv-goto" data-i="${i}">${esc(
            localizeSan(san, this.s.lang),
          )}</button>`;
          if (!white) num++;
          white = !white;
        });
        el.innerHTML = `
          <div class="preview-head"><strong>${esc(pv.title ?? 'Aperçu de la ligne')}</strong>
            <span class="grow"></span>
            ${pv.uci.length > 1 ? `<button class="icon-btn" data-action="pv-auto" aria-label="Lecture automatique">${pv.auto ? icons.pause : icons.play}</button>` : ''}
            <button class="icon-btn" data-action="pv-close" aria-label="Fermer l'aperçu">${icons.close}</button></div>
          <div class="moves pv-moves">${moves}</div>
          <div class="btn-row">
            <button class="btn primary" data-action="pv-play">${icons.play}<span>Jouer ${
              pv.idx === 0 ? 'ce coup' : `jusqu'ici (${pv.idx + 1} coups)`
            }</span></button>
          </div>`;
        const active = el.querySelector<HTMLElement>('.pv-moves .active');
        const strip = el.querySelector<HTMLElement>('.pv-moves')!;
        if (active) strip.scrollLeft = active.offsetLeft - strip.clientWidth / 2 + active.offsetWidth / 2;
      }
    }
    this.syncBoard();
    this.renderControls();
  }

  private previewStep(a: 'first' | 'back' | 'forward' | 'last'): void {
    this.stopAuto();
    const pv = this.preview!;
    if (a === 'back' && pv.idx === 0) return this.closePreview();
    if (a === 'first') pv.idx = 0;
    else if (a === 'last') pv.idx = pv.uci.length - 1;
    else if (a === 'back') pv.idx--;
    else pv.idx = Math.min(pv.uci.length - 1, pv.idx + 1);
    this.renderPreview();
  }

  private playPreview(): void {
    const pv = this.preview;
    if (!pv) return;
    // Ligne partant de la position d'avant le coup (meilleur coup) : on y revient d'abord.
    if (pv.fen !== this.game.fen && this.game.cur.parent?.fen === pv.fen) this.game.goto(this.game.cur.parent.id);
    if (pv.fen !== this.game.fen) return this.closePreview();
    this.stopAuto();
    this.preview = null;
    for (const u of pv.uci.slice(0, pv.idx + 1)) if (!this.game.play(u)) break;
    this.afterPositionChange();
  }

  private gameStatus(): string {
    const chess = this.game.chess();
    if (chess.isCheckmate()) return chess.turn() === 'w' ? 'Échec et mat — les Noirs gagnent' : 'Échec et mat — les Blancs gagnent';
    if (chess.isStalemate()) return 'Pat — partie nulle';
    if (chess.isInsufficientMaterial()) return 'Nulle — matériel insuffisant';
    if (chess.isThreefoldRepetition()) return 'Nulle — triple répétition';
    if (chess.isDrawByFiftyMoves()) return 'Nulle — règle des 50 coups';
    return '';
  }

  // ───────────────────────── Moteur ─────────────────────────

  private async loadEngine(pref: Preference): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    const choice = pickFlavor(pref, this.device);
    const notes = [...choice.notes];
    const tried = [choice.flavor, ...fallbacks(choice.flavor)];
    this.engineNotes = notes;
    for (const flavor of tried) {
      if (this.loaded?.flavor === flavor) break;
      try {
        this.download = { flavor, loaded: 0, total: 0, phase: 'download' };
        this.renderEngineHead();
        const le = await startEngine(
          flavor,
          choice.threads,
          this.s.hash,
          (loaded, total) => {
            if (!this.download) return;
            this.download.loaded = loaded;
            this.download.total = total;
            this.queueRender();
          },
          phase => {
            if (this.download) this.download.phase = phase;
            this.queueRender();
          },
        );
        this.loaded?.dispose();
        this.loaded = le;
        this.sentOptions.clear();
        this.sentOptions.set('MultiPV', 3);
        this.sentOptions.set('Hash', this.s.hash);
        le.engine.newGame();
        if (flavor !== choice.flavor) notes.push(`Repli automatique sur : ${FLAVOR_LABEL[flavor]}.`);
        break;
      } catch (e) {
        notes.push(`Échec du chargement « ${FLAVOR_LABEL[flavor]} » : ${(e as Error).message}`);
      }
    }
    if (!this.loaded) this.engineStatus = 'Moteur indisponible';
    this.download = null;
    this.loading = false;
    this.engineNotes = notes;
    this.renderEngineHead();
    this.lines.clear();
    if (this.pendingReview && this.loaded && this.mode === 'analysis') {
      this.pendingReview = false;
      void this.startReview();
    } else this.analyse();
  }

  private get engine(): Engine | null {
    return this.loaded?.engine ?? null;
  }

  private setOpt(name: string, value: string | number | boolean): void {
    if (this.sentOptions.get(name) === value) return;
    this.sentOptions.set(name, value);
    this.engine?.setOption(name, value);
  }

  private goArgs(): string {
    switch (this.s.limitMode) {
      case 'depth':
        return `depth ${this.s.depth}`;
      case 'time':
        return `movetime ${Math.round(this.s.seconds * 1000)}`;
      default:
        return 'infinite';
    }
  }

  /** (Re)lance l'analyse de la position affichée. */
  private analyse(): void {
    const engine = this.engine;
    this.lines.clear();
    this.linesFen = this.game.fen;
    this.queueRender();
    if (!engine) return;
    if (this.mode === 'setup' || document.hidden || !this.boardVisible()) return engine.stop();
    if (this.review) {
      // L'analyse de la partie occupe le processeur : le moteur principal se repose.
      if (!this.review.pool?.borrowed) engine.stop();
      return;
    }
    const chess = this.game.chess();
    if (chess.isGameOver()) {
      engine.stop();
      return;
    }
    const fen = this.game.fen;
    const turn: Color = chess.turn() === 'w' ? 'white' : 'black';

    if (this.mode === 'play') {
      if (turn === this.s.playColor) {
        this.thinking = false;
        engine.stop();
        return;
      }
      if (this.match) return this.matchThink(engine, fen);
      this.setOpt('MultiPV', 1);
      if (this.s.playStrength === 'elo') {
        this.setOpt('Skill Level', 20);
        this.setOpt('UCI_LimitStrength', true);
        this.setOpt('UCI_Elo', this.s.elo);
      } else {
        this.setOpt('UCI_LimitStrength', false);
        this.setOpt('Skill Level', this.s.skill);
      }
      this.thinking = true;
      this.syncBoard();
      this.renderPlayStatus();
      engine.analyse({
        fen,
        go: `movetime ${Math.round(this.s.playSeconds * 1000)}`,
        onBestMove: best => {
          this.thinking = false;
          if (this.mode !== 'play' || this.game.fen !== fen || !best.best) return this.syncBoard();
          this.playMove(best.best);
        },
      });
      return;
    }

    if (!this.s.engineOn) return engine.stop();
    this.setOpt('UCI_LimitStrength', false);
    this.setOpt('Skill Level', 20);
    this.setOpt('MultiPV', this.s.multipv);
    this.setOpt('Hash', this.s.hash);
    engine.analyse({ fen, go: this.goArgs(), onInfo: info => this.onInfo(fen, turn, info) });
  }

  private onInfo(fen: string, _turn: Color, info: InfoLine): void {
    // Double garde : on ignore tout ce qui ne concerne pas la position affichée.
    if (fen !== this.game.fen || this.mode !== 'analysis') return;
    if (info.bound && this.lines.has(info.multipv)) return;
    if (!info.pv.length) return;
    this.captureEval(fen, info);
    this.lines.set(info.multipv, { info, sans: uciLineToSan(fen, info.pv, 10) });
    this.queueRender();
  }

  private queueRender(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      if (this.download) this.renderEngineHead();
      this.renderLines();
      this.updateArrows();
      this.renderEval();
    });
  }

  private turnOf(fen: string): Color {
    return fen.split(' ')[1] === 'b' ? 'black' : 'white';
  }

  private bestScore(): Score | null {
    if (this.mode === 'setup') return null;
    const chess = this.game.chess();
    if (chess.isCheckmate()) return { type: 'mate', value: 0 };
    if (chess.isDraw()) return { type: 'cp', value: 0 };
    const l = this.lines.get(1);
    if (!l || this.linesFen !== this.game.fen) return null;
    return toWhitePov(l.info.score, this.turnOf(this.game.fen));
  }

  private renderEval(): void {
    const bar = $('#evalbar');
    const fill = $('.evalbar-white', bar);
    const txt = $('.evalbar-text', bar);
    const big = $('#eval-big');
    const depth = $('#engine-depth');
    const score = this.mode === 'play' ? null : this.bestScore();
    const chess = this.mode === 'setup' ? null : this.game.chess();
    if (score) {
      let pct = evalPercent(score);
      let label = formatScore(score);
      if (chess?.isCheckmate()) {
        pct = chess.turn() === 'w' ? 0 : 100;
        label = chess.turn() === 'w' ? '0-1' : '1-0';
      } else if (chess?.isDraw()) label = '½-½';
      fill.style.height = `${pct}%`;
      const whiteLeads = pct >= 50;
      txt.textContent = chess?.isGameOver() ? label : compactScore(score, false);
      txt.classList.toggle('on-white', whiteLeads);
      // Le score s'affiche du côté du camp qui mène.
      txt.classList.toggle('at-bottom', whiteLeads === (this.orientation === 'white'));
      if (big) big.textContent = label;
    } else {
      if (this.mode !== 'analysis' || !this.s.engineOn) fill.style.height = '50%';
      txt.textContent = '';
      if (big) big.textContent = this.mode === 'play' ? '' : this.s.engineOn ? '…' : '—';
    }
    if (depth) {
      const l = this.lines.get(1);
      depth.textContent =
        this.mode === 'analysis' && l
          ? `prof. ${l.info.depth} · ${formatNps(l.info.nps)}`
          : this.mode === 'analysis' && this.review
            ? 'en pause'
            : this.mode === 'analysis' && this.s.engineOn && this.loaded && !chess?.isGameOver()
              ? 'calcul…'
            : '';
    }
  }

  private renderLines(): void {
    const el = $('#lines');
    if (!el) return;
    const fen = this.game.fen;
    const status = this.gameStatus();
    if (status) {
      el.innerHTML = `<li class="line empty">${esc(status)}</li>`;
      return;
    }
    if (!this.s.engineOn) {
      el.innerHTML = `<li class="line empty">Moteur en pause</li>`;
      return;
    }
    if (this.review) {
      el.innerHTML = `<li class="line empty">Lignes en pause pendant l'analyse de la partie</li>`;
      return;
    }
    const turn = this.turnOf(fen);
    let html = '';
    for (let i = 1; i <= this.s.multipv; i++) {
      const l = this.linesFen === fen ? this.lines.get(i) : undefined;
      if (!l) {
        html += `<li class="line placeholder"><span class="score">…</span><span class="pv"></span></li>`;
        continue;
      }
      const sc = toWhitePov(l.info.score, turn);
      const cls = sc.type === 'mate' ? (sc.value > 0 ? 'w' : 'b') : sc.value >= 0 ? 'w' : 'b';
      html += `<li class="line">
        <button class="score ${cls}" data-action="line" data-uci="${esc(l.info.pv[0])}" aria-label="Jouer le premier coup">${formatScore(sc)}</button>
        <button class="pv" data-action="line-preview" data-i="${i}" aria-label="Voir la ligne">${esc(
          formatLine(fen, l.sans, this.s.lang),
        )}</button></li>`;
    }
    el.innerHTML = html;
  }

  private renderPlayStatus(): void {
    const el = $('#play-status');
    if (!el) return;
    const status = this.gameStatus();
    const chess = this.game.chess();
    const turn: Color = chess.turn() === 'w' ? 'white' : 'black';
    el.textContent = status
      ? status
      : !this.loaded
        ? 'Chargement du moteur…'
        : turn === this.s.playColor
          ? 'À vous de jouer'
          : 'Stockfish réfléchit…';
    const sl = $('#strength-lbl');
    if (sl)
      sl.textContent = this.s.playStrength === 'skill' ? `Niveau ${this.s.skill} / 20` : `Elo ${this.s.elo}`;
    const tl = $('#ptime-lbl');
    if (tl) tl.textContent = `Réflexion ${this.s.playSeconds.toFixed(1)} s`;
  }

  private updateArrows(): void {
    // Échiquier caché (accueil, bilan) : chessground n'a pas de taille, on ne dessine rien.
    if (!this.boardVisible()) return this.cg.setAutoShapes([]);
    if (!this.cg) return;
    const shapes: DrawShape[] = [];
    if (this.preview) return;
    const hideAnswer = !!this.retry && (this.retry.state === 'wait' || this.retry.state === 'check');
    if (this.mode === 'analysis' && this.s.arrows && this.s.engineOn && this.linesFen === this.game.fen && !hideAnswer) {
      const brushes = ['best', 'second', 'third'];
      const best = this.lines.get(1);
      for (let i = Math.min(3, this.s.multipv); i >= 1; i--) {
        const l = this.lines.get(i);
        const m = l && parseUci(l.info.pv[0]);
        if (!m || !best) continue;
        if (i > 1 && l.info.depth < best.info.depth - 3) continue;
        const sc = toWhitePov(l.info.score, this.turnOf(this.game.fen));
        shapes.push({
          orig: m.from as CgKey,
          dest: m.to as CgKey,
          brush: brushes[i - 1],
          label: this.s.arrowLabels ? { text: compactScore(sc, true) } : undefined,
        });
      }
    }
    const last = this.game.lastMove;
    const q = last && (this.mode === 'analysis' || this.game.chess().isGameOver()) ? this.qualityOf(last) : undefined;
    // Après une faute : le coup qu'il fallait jouer, en flèche verte pâle (comme le coach de Chess.com).
    if (last && q && FAULTS.has(q) && this.s.coach && !this.retry) {
      const best = this.evalOf(last.parent!.fen)?.best;
      const m = best && best !== last.uci ? parseUci(best) : null;
      if (m) shapes.push({ orig: m.from as CgKey, dest: m.to as CgKey, brush: 'alt' });
    }
    if (last && q) {
      const { color, symbol, icon } = QUALITY_INFO[q];
      const mark = icon
        ? `<g transform="translate(72 8) scale(0.84)" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" color="#fff">${QUALITY_ICONS[icon]}</g>`
        : `<text x="82" y="${symbol.length > 1 ? 24 : 25}" font-size="${symbol.length > 1 ? 17 : 20}" font-weight="800" text-anchor="middle" fill="#fff" font-family="Satoshi,system-ui,sans-serif">${symbol}</text>`;
      shapes.push({
        orig: last.to as CgKey,
        customSvg: {
          html: `<g class="q-mark"><circle cx="82" cy="18" r="16" fill="${color}" stroke="#fff" stroke-width="3"/>${mark}</g>`,
        },
      });
    }
    this.cg.setAutoShapes(shapes);
    if (this.mode === 'play') this.renderPlayStatus();
  }

  // ───────────────────────── Placement ─────────────────────────

  private setupPanelHtml(): string {
    const tool = (t: Tool, inner: string, label: string) =>
      `<button class="tool" data-action="tool" data-tool="${typeof t === 'string' ? t : t.color + '-' + t.role}" aria-label="${label}">${inner}</button>`;
    const row = (color: Color, first: string) =>
      first +
      ROLES.map(r => tool({ role: r, color }, pieceHtml({ role: r, color }), `${ROLE_NAMES[r]} ${color === 'white' ? 'blanc' : 'noir'}`)).join('');
    return `
      <div class="palette card" id="palette">
        ${row('white', tool('hand', icons.hand, 'Déplacer'))}
        ${row('black', tool('eraser', icons.eraser, 'Gomme'))}
      </div>
      <p class="hint" id="tool-hint"></p>
      <button class="btn" data-action="paste-fen-setup">${icons.paste}<span>Coller une FEN</span></button>
      <div class="card setup-opts">
        <div class="row"><span class="lbl">Trait</span>
          <div class="seg" role="group">
            <button data-action="turn" data-v="white">Blancs</button>
            <button data-action="turn" data-v="black">Noirs</button>
          </div></div>
        <div class="row wrap"><span class="lbl">Roques</span>
          <div class="chips">
            <button class="chip" data-action="castle" data-v="K">O-O blanc</button>
            <button class="chip" data-action="castle" data-v="Q">O-O-O blanc</button>
            <button class="chip" data-action="castle" data-v="k">O-O noir</button>
            <button class="chip" data-action="castle" data-v="q">O-O-O noir</button>
          </div></div>
        <label class="row"><span class="lbl">En passant</span><select id="ep-select"></select></label>
      </div>
      <div id="setup-errors" class="setup-errors" aria-live="polite"></div>`;
  }

  private renderSetupState(): void {
    const s = this.setup;
    for (const b of document.querySelectorAll<HTMLElement>('#palette .tool')) {
      const t = b.dataset.tool!;
      const cur = typeof this.tool === 'string' ? this.tool : `${this.tool.color}-${this.tool.role}`;
      b.setAttribute('aria-pressed', String(t === cur));
    }
    const hint = $('#tool-hint');
    if (hint)
      hint.textContent =
        this.tool === 'hand'
          ? 'Glissez une pièce pour la déplacer, hors de l’échiquier pour l’enlever.'
          : this.tool === 'eraser'
            ? 'Touchez les pièces à enlever.'
            : `Touchez les cases où poser : ${ROLE_NAMES[this.tool.role]} ${this.tool.color === 'white' ? 'blanc' : 'noir'}.`;
    for (const b of document.querySelectorAll<HTMLElement>('[data-action="turn"]'))
      b.setAttribute('aria-pressed', String(b.dataset.v === s.turn));
    const possible = possibleCastling(s.board);
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-action="castle"]')) {
      const k = b.dataset.v as keyof typeof possible;
      b.disabled = !possible[k];
      b.title = possible[k] ? '' : 'Roi ou tour pas sur sa case de départ';
      b.setAttribute('aria-pressed', String(possible[k] && s.castling[k]));
    }
    const ep = $<HTMLSelectElement>('#ep-select');
    if (ep) {
      const cands = epCandidates(s.board, s.turn);
      if (s.ep && !cands.includes(s.ep)) s.ep = null;
      ep.innerHTML =
        `<option value="">Aucune</option>` +
        cands.map(k => `<option value="${k}" ${s.ep === k ? 'selected' : ''}>${k}</option>`).join('');
      ep.disabled = !cands.length;
    }
    const errs = validateSetup(s);
    const box = $('#setup-errors');
    if (box)
      box.innerHTML = errs.length
        ? `<ul>${errs.map(e => `<li>${esc(e)}</li>`).join('')}</ul>`
        : `<p class="ok">✓ Position valide</p>`;
    this.renderControls();
  }

  private applyTool(key: Key): void {
    const t = this.tool;
    if (t === 'hand') return;
    this.cg.cancelMove();
    const cur = this.setup.board.get(key);
    if (t === 'eraser') {
      if (!cur) return;
      this.setup.board.delete(key);
    } else if (cur && cur.role === t.role && cur.color === t.color) {
      this.setup.board.delete(key);
    } else {
      this.setup.board.set(key, { role: t.role, color: t.color });
    }
    this.cg.setPieces(new Map([[key as CgKey, this.setup.board.get(key)]]));
    this.onSetupBoardChanged();
  }

  private syncSetupFromBoard(): void {
    const b = new Map<Key, Piece>();
    for (const [k, p] of this.cg.state.pieces) b.set(k as Key, { role: p.role, color: p.color });
    this.setup.board = b;
    this.onSetupBoardChanged();
  }

  /** Droits de roque : activés d'office quand ils deviennent possibles, sinon le choix de l'utilisateur est gardé. */
  private onSetupBoardChanged(): void {
    const now = possibleCastling(this.setup.board);
    for (const k of ['K', 'Q', 'k', 'q'] as const) {
      if (!now[k]) this.setup.castling[k] = false;
      else if (!this.prevPossible[k]) this.setup.castling[k] = true;
    }
    this.prevPossible = now;
    this.renderSetupState();
  }

  private setTool(t: Tool): void {
    this.tool = sameTool(this.tool, t) && t !== 'hand' ? 'hand' : t;
    this.cg.set({ selectable: { enabled: this.tool === 'hand' } });
    this.cg.selectSquare(null);
    this.renderSetupState();
  }

  private analyseSetup(): void {
    const errs = validateSetup(this.setup);
    if (errs.length) {
      const box = $('#setup-errors');
      box.classList.remove('shake');
      void box.offsetWidth;
      box.classList.add('shake');
      this.toast('Position illégale : corrigez les points indiqués.');
      return;
    }
    this.game = new Game(setupToFen(this.setup));
    this.engine?.newGame();
    this.persist();
    this.setMode('analysis');
  }

  // ───────────────────────── Dialogues ─────────────────────────

  private openSettings(): void {
    const d = $<HTMLDialogElement>('#settings-dialog');
    const advOpen = d.open && !!d.querySelector<HTMLDetailsElement>('details.adv')?.open;
    const s = this.s;
    const l = this.loaded;
    const iso = this.device.isolated;
    const hashOpts = [16, 32, 64, 128, 256, 512, 1024].filter(
      h => this.device.memoryGb === undefined || h <= this.device.memoryGb * 256,
    );
    const seg = (action: string, cur: string, opts: Array<[string, string]>) =>
      `<div class="seg" role="group">${opts
        .map(([v, t]) => `<button data-action="${action}" data-v="${v}" aria-pressed="${cur === v}">${t}</button>`)
        .join('')}</div>`;
    d.innerHTML = `
      <form method="dialog" class="sheet">
        <header><h2>Réglages</h2><button class="icon-btn" value="close" aria-label="Fermer">${icons.close}</button></header>
        <section>
          <h3>Affichage</h3>
          <div class="row"><span class="lbl">Flèches</span>${seg('set-arrows', String(s.arrows), [
            ['true', 'Oui'],
            ['false', 'Non'],
          ])}</div>
          <div class="row"><span class="lbl">Score sur les flèches</span>${seg('arrow-labels', String(s.arrowLabels), [
            ['true', 'Oui'],
            ['false', 'Non'],
          ])}</div>
          <div class="row"><span class="lbl">Notation</span>${seg('lang', s.lang, [
            ['fr', 'Cavalier = C'],
            ['en', 'Knight = N'],
          ])}</div>
          <div class="row"><span class="lbl">Explication des coups</span>${seg('coach', String(s.coach), [
            ['true', 'Oui'],
            ['false', 'Non'],
          ])}</div>
          <div class="lbl coach-pick-lbl">Ton coach</div>
          <div class="coach-pick" role="group" aria-label="Coach">${(['charlotte', 'yassir', 'henri', 'william'] as CoachId[])
            .map(
              id => `<button data-action="coach-id" data-v="${id}" aria-pressed="${s.coachId === id}" style="--ac:${COACHES[id].color}">
                ${coachAvatar(id, 64)}<b>${COACHES[id].name}</b><small>${COACHES[id].style}</small></button>`,
            )
            .join('')}</div>
          <div class="row"><span class="lbl">Sons</span>${seg('sounds', String(s.sounds), [
            ['true', 'Oui'],
            ['false', 'Non'],
          ])}</div>
          <h3>Échiquier</h3>
          <div class="swatches">${(Object.keys(BOARD_THEMES) as BoardTheme[])
            .map(
              t =>
                `<button type="button" class="swatch" data-action="board-theme" data-v="${t}" aria-pressed="${s.boardTheme === t}">
                  <span class="sw" style="--l:${BOARD_THEMES[t].light};--d:${BOARD_THEMES[t].dark}" data-board-preview="${t}"></span>
                  <span>${BOARD_THEMES[t].label}</span></button>`,
            )
            .join('')}</div>
          <h3>Pièces</h3>
          <div class="psets">${(Object.keys(PIECE_SETS) as PieceSet[])
            .map(
              p =>
                `<button type="button" class="pset" data-action="piece-set" data-v="${p}" aria-pressed="${s.pieceSet === p}">
                  <span class="pset-imgs"><img src="${pieceUrl(p, 'white', 'knight')}" alt=""><img src="${pieceUrl(p, 'black', 'queen')}" alt=""></span>
                  <span>${PIECE_SETS[p].label}</span><small>${PIECE_SETS[p].license}</small></button>`,
            )
            .join('')}</div>
          <div class="row"><span class="lbl">Thème</span>${seg('theme', s.theme, [
            ['auto', 'Auto'],
            ['light', 'Clair'],
            ['dark', 'Sombre'],
          ])}</div>
        </section>
        <section>
          <h3>Mes parties en ligne</h3>
          <label class="row"><span class="lbl">Pseudo Chess.com</span>
            <input id="set-cc-user" type="text" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="pseudo" value="${esc(s.chesscomUser)}"></label>
          <label class="row"><span class="lbl">Pseudo Lichess</span>
            <input id="set-li-user" type="text" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="pseudo" value="${esc(s.lichessUser)}"></label>
          <div class="row"><span class="lbl">Import automatique</span>${seg('auto-import', String(s.autoImport), [
            ['true', 'Oui'],
            ['false', 'Non'],
          ])}</div>
          <p class="muted small">À l’ouverture de l’app, tes nouvelles parties sont ajoutées à « Ma progression ». Elles sont analysées quand tu les ouvres.</p>
          <button class="btn wide" type="button" data-action="auto-import-now">${icons.download}<span>Récupérer maintenant</span></button>
        </section>
        <section>
          <h3>Mes données</h3>
          <p class="muted small">Tout (parties, progression, exercices, réglages) est enregistré sur cet appareil uniquement. Fais une sauvegarde pour ne rien perdre ou passer sur un autre téléphone.</p>
          <div class="btn-row">
            <button class="btn" type="button" data-action="backup-export">${icons.download}<span>Exporter</span></button>
            <button class="btn" type="button" data-action="backup-import">${icons.paste2}<span>Importer</span></button>
          </div>
          <input type="file" id="backup-file" accept="application/json,.json" hidden>
        </section>
        <details class="adv" ${advOpen ? 'open' : ''}>
          <summary>Avancé <small>moteur, analyse, serveur</small></summary>
        <section>
          <h3>Moteur</h3>
          ${seg('pref', s.enginePref!, [
            ['lite', 'Lite (rapide)'],
            ['full', 'Complète (max)'],
          ])}
          <p class="muted">En cours : <strong>${l ? esc(FLAVOR_LABEL[l.flavor]) : esc(this.engineStatus)}</strong>${
            l ? ` · ${l.threads} thread${l.threads > 1 ? 's' : ''}` : ''
          }<br>${esc(l?.name ?? '')}<br>Isolation cross-origin : ${iso ? 'oui ✓' : 'non (1 thread)'} · ${
            this.device.cores
          } cœurs${this.device.memoryGb ? ` · ${this.device.memoryGb} Go` : ''}</p>
          <label class="row"><span class="lbl">Mémoire (Hash)</span>
            <select id="set-hash">${hashOpts.map(h => `<option value="${h}" ${h === s.hash ? 'selected' : ''}>${h} Mo</option>`).join('')}</select></label>
          <div class="row wrap"><span class="lbl">Analyse</span>
            ${seg('limit', s.limitMode, [
              ['infinite', 'Infinie'],
              ['depth', 'Profondeur'],
              ['time', 'Temps'],
            ])}</div>
          <label class="row" ${s.limitMode === 'depth' ? '' : 'hidden'}><span class="lbl">Profondeur</span>
            <input type="number" id="set-depth" min="1" max="99" value="${s.depth}" inputmode="numeric"></label>
          <label class="row" ${s.limitMode === 'time' ? '' : 'hidden'}><span class="lbl">Secondes</span>
            <input type="number" id="set-seconds" min="0.1" max="600" step="0.5" value="${s.seconds}" inputmode="decimal"></label>
          <label class="row"><span class="lbl">Lignes (MultiPV)</span>
            <select id="set-multipv">${[1, 2, 3, 4, 5].map(n => `<option ${n === s.multipv ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <div class="row"><span class="lbl">Analyse de partie</span>${seg('review-speed', s.reviewSpeed, [
            ['fast', 'Rapide'],
            ['precise', 'Précise'],
            ['max', 'Max'],
          ])}</div>
          <p class="muted small">Même budget pour chaque position, réparti sur ${poolSize(this.device)} moteur${poolSize(this.device) > 1 ? 's' : ''} en parallèle : Rapide 250 000 positions examinées, Précise 700 000 (proche de Lichess), Max 2,5 millions. Les coups de théorie sont évalués très vite.</p>
          <div class="row"><span class="lbl">Barème des coups</span>${seg('scale', s.scale, [
            ['chesscom', 'Chess.com'],
            ['lichess', 'Lichess'],
          ])}</div>
          <div class="row"><span class="lbl">Ouvertures (base Lichess)</span>${seg('cloud-eval', String(s.cloudEval), [
            ['true', 'Oui'],
            ['false', 'Non'],
          ])}</div>
          <p class="muted small">Les positions d'ouverture déjà analysées très profondément par Lichess sont récupérées en ligne, sans calcul sur le téléphone.</p>
          <label class="lbl" for="server-url">Serveur d'analyse</label>
          <div class="games-search">
            <input id="server-url" type="url" inputmode="url" autocapitalize="off" spellcheck="false"
              placeholder="https://… (vide = sur l'appareil)" value="${esc(s.serverUrl)}">
            <button class="btn" type="button" data-action="server-test">Tester</button>
          </div>
          <p class="muted small" id="server-status">Avec un serveur (Stockfish natif sur plusieurs cœurs), la partie est analysée plus vite et plus profondément. Sans serveur ou s'il ne répond pas, le téléphone prend le relais.</p>
          <p class="muted small">Chess.com : 10 catégories (Excellent, Très bien, Coup manqué…), seuils adaptés au niveau des joueurs. Lichess : seuils fixes, plus sévères sur les gaffes.</p>
        </section>
        </details>
        <p class="muted small">Version de l’app : ${__APP_VERSION__}<br>Stockfish 19 (GPLv3) via stockfish.js · échiquier chessground · règles chess.js</p>
      </form>`;
    d.showModal();
  }

  /** Menu « Plus » de l'analyse : les outils moins fréquents. */
  private openMore(): void {
    const d = $<HTMLDialogElement>('#io-dialog');
    const item = (action: string, icon: string, t: string, sub: string, c = 'var(--text)') =>
      `<button class="hr" type="button" data-action="${action}" style="--tc:${c}"><span class="hr-ic">${icon}</span><span class="hr-txt"><b>${t}</b><small>${sub}</small></span>${icons.chevron}</button>`;
    d.innerHTML = `
      <form method="dialog" class="sheet">
        <header><h2>Outils</h2><button class="icon-btn" value="close" aria-label="Fermer">${icons.close}</button></header>
        <div class="card h-list menu-list">
          ${item('go-setup', icons.start, 'Placer les pièces', 'Analyser une position précise', '#f2669b')}
          ${item('go-play', icons.play, 'Jouer contre Stockfish', 'Au niveau que tu veux', '#12b5a0')}
          ${item('io', icons.share, 'Partager · FEN · PGN', 'Lien, copier, coller', '#5468ff')}
          ${item('games', icons.download, 'Importer une partie', 'Chess.com, Lichess ou PGN', '#ff7a45')}
        </div>
      </form>`;
    d.showModal();
  }

  private openIO(): void {
    const d = $<HTMLDialogElement>('#io-dialog');
    d.innerHTML = `
      <form method="dialog" class="sheet">
        <header><h2>Partager · FEN · PGN</h2><button class="icon-btn" value="close" aria-label="Fermer">${icons.close}</button></header>
        <section>
          <h3>Lien</h3>
          <div class="btn-row">
            <button class="btn primary" type="button" data-action="share" data-v="position">${icons.share}<span>La position</span></button>
            <button class="btn" type="button" data-action="share" data-v="game">${icons.share}<span>La partie</span></button>
          </div>
          <p class="muted small">Le lien ouvre l'app directement sur cette position.</p>
        </section>
        <section>
          <h3>FEN</h3>
          <textarea id="io-fen" rows="2" spellcheck="false" autocapitalize="off" autocomplete="off">${esc(this.game.fen)}</textarea>
          <div class="btn-row">
            <button class="btn" type="button" data-action="copy" data-src="io-fen">${icons.copy}<span>Copier</span></button>
            <button class="btn" type="button" data-action="paste" data-src="io-fen">${icons.paste}<span>Coller</span></button>
            <button class="btn primary" type="button" data-action="load-fen"><span>Charger</span></button>
          </div>
        </section>
        <section>
          <h3>PGN</h3>
          <textarea id="io-pgn" rows="6" spellcheck="false" autocapitalize="off" autocomplete="off">${esc(this.game.pgn())}</textarea>
          <div class="btn-row">
            <button class="btn" type="button" data-action="copy" data-src="io-pgn">${icons.copy}<span>Copier</span></button>
            <button class="btn" type="button" data-action="paste" data-src="io-pgn">${icons.paste}<span>Coller</span></button>
            <button class="btn primary" type="button" data-action="load-pgn"><span>Charger</span></button>
          </div>
        </section>
      </form>`;
    d.showModal();
  }

  private loadFen(fen: string): boolean {
    const clean = fen.trim();
    if (!clean) return false;
    const parts = clean.split(/\s+/);
    // Complète une FEN partielle (seulement le placement, ou sans compteurs).
    const full = [parts[0], parts[1] ?? 'w', parts[2] ?? '-', parts[3] ?? '-', parts[4] ?? '0', parts[5] ?? '1'].join(' ');
    const setup = fenToSetup(full);
    const errs = validateSetup(setup);
    if (errs.length) {
      this.toast(errs[0]);
      return false;
    }
    try {
      this.game = new Game(full);
    } catch (e) {
      this.toast(`FEN invalide : ${(e as Error).message}`);
      return false;
    }
    this.engine?.newGame();
    this.persist();
    this.setMode(this.mode === 'setup' ? 'analysis' : this.mode);
    return true;
  }

  private loadPgn(pgn: string): boolean {
    try {
      this.game = Game.fromPgn(pgn);
    } catch (e) {
      this.toast(`PGN invalide : ${(e as Error).message}`);
      return false;
    }
    this.engine?.newGame();
    this.persist();
    this.setMode(this.mode === 'setup' ? 'analysis' : this.mode);
    return true;
  }

  /** Mode Placer : remplace la position par une FEN collée (presse-papiers ou saisie). */
  private async pasteFenIntoSetup(): Promise<void> {
    let text = '';
    try {
      text = (await navigator.clipboard.readText()).trim();
    } catch {
      /* pas d'accès au presse-papiers */
    }
    if (!/^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}/.test(text)) text = (prompt('Collez une FEN :') ?? '').trim();
    if (!text) return;
    const parts = text.split(/\s+/);
    if (!/^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}$/.test(parts[0])) return this.toast('Ce texte n’est pas une FEN.');
    const full = [parts[0], parts[1] ?? 'w', parts[2] ?? '-', parts[3] ?? '-', '0', '1'].join(' ');
    this.setup = fenToSetup(full);
    this.prevPossible = possibleCastling(this.setup.board);
    this.syncBoard();
    this.renderSetupState();
    this.toast('FEN collée ✓');
  }

  /** Lien vers la position (ou la partie) courante. */
  private shareUrl(withGame: boolean): string {
    const url = new URL(import.meta.env.BASE_URL, location.origin);
    const g = this.game;
    if (withGame && g.path().length) {
      if (g.startFen !== START_FEN) url.searchParams.set('fen', g.startFen);
      url.searchParams.set('moves', g.line().map(m => m.uci).join(','));
      url.searchParams.set('ply', String(g.ply));
    } else url.searchParams.set('fen', g.fen);
    if (this.orientation === 'black') url.searchParams.set('flip', '1');
    return url.toString();
  }

  private async share(withGame: boolean): Promise<void> {
    const url = this.shareUrl(withGame);
    const title = withGame ? 'Partie d’échecs' : 'Position d’échecs';
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      this.toast('Lien copié ✓');
    } catch {
      prompt('Copiez ce lien :', url);
    }
  }

  /** Ouvre la position d'un lien partagé (?fen=…&moves=…&ply=…). */
  private loadFromUrl(): void {
    const q = new URLSearchParams(location.search);
    if (!q.has('fen') && !q.has('moves')) return;
    history.replaceState(null, '', location.pathname);
    const fen = q.get('fen') || START_FEN;
    const errs = validateSetup(fenToSetup(fen));
    if (errs.length) {
      setTimeout(() => this.toast(`Lien invalide : ${errs[0]}`), 300);
      return;
    }
    try {
      const moves = (q.get('moves') || '').split(',').filter(Boolean);
      const ply = q.has('ply') ? Number(q.get('ply')) : moves.length;
      this.game = Game.fromUci(fen, moves, ply);
      this.orientation = q.get('flip') === '1' ? 'black' : 'white';
      this.persist();
      setTimeout(() => this.toast('Position ouverte depuis le lien'), 300);
    } catch (e) {
      setTimeout(() => this.toast(`Lien invalide : ${(e as Error).message}`), 300);
    }
  }

  private toast(msg: string, action?: string, onAction?: () => void): void {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('has-action', !!action);
    if (action && onAction) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = action;
      b.onclick = () => {
        t.classList.remove('show');
        onAction();
      };
      t.append(' ', b);
    }
    t.classList.add('show');
    clearTimeout(Number(t.dataset.timer));
    t.dataset.timer = String(setTimeout(() => t.classList.remove('show'), action ? 5000 : 3200));
  }

  private applyTheme(): void {
    const t = this.s.theme;
    const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('meta[name="theme-color"]')?.setAttribute('content', dark ? '#12110f' : '#fcf5e4');
  }

  private save(): void {
    saveSettings(this.s);
  }

  // ───────────────────────── Évènements ─────────────────────────

  private bindGlobal(): void {
    document.addEventListener('click', e => this.onClick(e));
    document.addEventListener('change', e => this.onChange(e));
    document.addEventListener('input', e => this.onInput(e));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());
    // Économise la batterie : pas de calcul quand l'app est en arrière-plan.
    document.addEventListener('visibilitychange', () => {
      // (L'analyse de partie, elle, continue : chaque recherche est bornée.)
      if (document.hidden) {
        if (!this.review) this.engine?.stop();
      } else if (this.review) this.reviewPump();
      else this.analyse();
    });
    // Pas de zoom par pincement (iOS ignore user-scalable=no).
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('keydown', e => {
      if ((e.target as HTMLElement).closest('input, textarea, select') || this.mode === 'setup') return;
      if (e.key === 'ArrowLeft') this.nav('back');
      else if (e.key === 'ArrowRight') this.nav('forward');
      else if (e.key === 'f') this.flip();
    });
    // Ferme les dialogues en touchant le fond.
    for (const d of document.querySelectorAll('dialog'))
      d.addEventListener('click', e => {
        if (e.target === d) d.close();
      });
  }

  private nav(a: 'first' | 'back' | 'forward' | 'last'): void {
    if (this.preview) return this.previewStep(a);
    const g = this.game;
    const before = g.cur;
    if (a === 'first') g.toStart();
    else if (a === 'last') g.toEnd();
    else if (a === 'back') {
      g.back();
      // Contre Stockfish : on revient jusqu'à son propre coup.
      if (this.mode === 'play' && g.canBack() && this.turnOf(g.fen) !== this.s.playColor) g.back();
    } else g.forward();
    if (g.cur !== before) {
      this.thinking = false;
      this.afterPositionChange();
    }
  }

  private onClick(e: Event): void {
    const pt = (e.target as Element).closest?.('.pg-pt');
    if (pt) {
      for (const q of document.querySelectorAll('.pg-pt.on')) q.classList.remove('on');
      pt.classList.add('on');
      const tip = document.getElementById('pg-tip');
      if (tip) tip.textContent = pt.getAttribute('data-tip') ?? '';
      return;
    }
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el) return;
    const a = el.dataset.action!;
    const v = el.dataset.v;
    const s = this.s;
    switch (a) {
      case 'mode':
        if (el.dataset.mode !== this.mode) this.setMode(el.dataset.mode as Mode);
        break;
      case 'view': {
        const v = el.dataset.view as View;
        if (this.match && this.view === 'analysis' && v === 'analysis') {
          this.setMode('analysis');
          this.setView('analysis');
          break;
        }
        if (v === 'review' && this.view === 'review' && this.revStep === 'moves') this.setView('review', 'summary');
        else if (v !== this.view || v === 'review') this.setView(v, v === 'review' ? 'summary' : undefined);
        break;
      }
      case 'my-side': {
        this.mySide = v as Color;
        const r = this.recent.find(x => x.id === gameId(this.game));
        if (r) {
          r.side = this.mySide;
          saveJSON('recent', this.recent);
        }
        if (this.orientation !== this.mySide) this.flip();
        this.renderSummary();
        this.renderCoach();
        break;
      }
      case 'share-card':
        void this.shareSummary();
        break;
      case 'daily-start':
        this.startDaily();
        break;
      case 'daily-retry':
        void this.loadDaily();
        this.renderPage();
        break;
      case 'faults-start':
        this.startFaults();
        break;
      case 'drill-hint': {
        const dr = this.drill;
        if (!dr) break;
        dr.d.hint();
        dr.say = 'drillHint';
        $('#drill-ui').innerHTML = this.drillUiHtml();
        break;
      }
      case 'drill-solution':
        this.drill?.d.showSolution();
        break;
      case 'drill-next': {
        const dr = this.drill;
        if (dr?.kind === 'theme') void this.startTheme(dr.id);
        else if (dr) this.nextFault(dr.queue, dr.done + 1);
        break;
      }
      case 'themes':
        this.setView('train');
        document.getElementById('themes')?.scrollIntoView({ block: 'start' });
        break;
      case 'auto-import':
        s.autoImport = v === 'true';
        this.save();
        this.markSeg(el);
        break;
      case 'auto-import-now':
        void this.autoImport(true);
        break;
      case 'backup-export': {
        const blob = new Blob([JSON.stringify(exportData(), null, 1)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = backupName();
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        this.toast('Sauvegarde téléchargée.');
        break;
      }
      case 'backup-import':
        $<HTMLInputElement>('#backup-file').click();
        break;
      case 'theme-start':
        void this.startTheme(v!);
        break;
      case 'theme-level':
        this.themeLevel = v as ThemeLevel;
        saveJSON('themeLevel', this.themeLevel);
        this.renderPage();
        break;
      case 'drill-exit':
        this.exitDrill();
        break;
      case 'speak': {
        const box = el.closest('.bubble, .coach');
        if (!box) break;
        const parts = [...box.querySelectorAll<HTMLElement>('.bubble-body p, .coach-title, :scope > p')].map(x => x.innerHTML);
        speak(((box as HTMLElement).dataset.coach as CoachId | undefined) ?? this.s.coachId, parts.join('. '));
        break;
      }
      case 'rev-summary':
        this.setView('review', 'summary');
        break;
      case 'review-start': {
        const first = this.keyMoments()[0];
        if (first && this.s.coach) {
          this.setView('review', 'moves');
          this.game.goto(this.game.root.id);
          this.coachAction('coach-next');
        } else {
          this.setView('review', 'moves');
          const n1 = this.game.root.children[0];
          if (n1) this.game.goto(n1.id);
          this.afterPositionChange();
        }
        break;
      }
      case 'rev-moves':
        this.setView('review', 'moves');
        break;
      case 'engine-toggle':
        this.showEngine = !this.showEngine;
        document.body.classList.toggle('show-engine', this.showEngine);
        this.renderControls();
        break;
      case 'more':
        this.openMore();
        break;
      case 'go-play':
        $<HTMLDialogElement>('#io-dialog').close();
        if (this.match) this.setMode('analysis');
        this.setView('analysis');
        if (this.mode !== 'play') this.setMode('play');
        break;
      case 'match-start':
        this.startMatch(v as CoachId);
        break;
      case 'match-resume':
        if (this.match) this.showMatch();
        break;
      case 'match-color':
        this.matchColor = v as 'white' | 'black' | 'random';
        saveJSON('matchColor', this.matchColor);
        this.renderPage();
        break;
      case 'match-voice':
        this.matchVoice = !this.matchVoice;
        saveJSON('matchVoice', this.matchVoice);
        if (this.matchVoice && this.match) speak(this.match.coach, this.match.text);
        else stopSpeaking();
        this.renderMatch();
        break;
      case 'match-draw': {
        const m = this.match;
        if (!m || m.over) break;
        if (this.thinking) {
          this.toast(`${COACHES[m.coach].name} réfléchit…`);
          break;
        }
        const ply = this.game.ply;
        if (ply < 10) {
          this.matchSay('drawEarly');
          break;
        }
        if (m.lastOffer !== undefined && ply - m.lastOffer < 6) {
          this.matchSay('drawTooSoon');
          break;
        }
        m.lastOffer = ply;
        // Le coach accepte si sa position (son point de vue) n'est pas assez bonne à son goût.
        if ((m.lastEval ?? 0) <= DRAW_ACCEPT[m.coach]) {
          this.matchOver('agreed');
          this.showMatchEnd();
        } else this.matchSay('drawDecline');
        break;
      }
      case 'match-resign':
        if (!this.match || this.match.over) break;
        this.matchOver('resign');
        this.showMatchEnd();
        break;
      case 'match-again': {
        const c = this.match?.coach ?? (v as CoachId);
        $<HTMLDialogElement>('#end-dialog').close();
        this.startMatch(c);
        break;
      }
      case 'match-quit':
        $<HTMLDialogElement>('#end-dialog').close();
        this.setMode('analysis');
        this.setView('train');
        break;
      case 'go-setup':
        $<HTMLDialogElement>('#io-dialog').close();
        this.setView('analysis');
        if (this.mode !== 'setup') this.setMode('setup');
        break;
      case 'games-paste':
        if (this.s.gamesSource !== 'text') {
          this.s.gamesSource = 'text';
          this.save();
        }
        this.openGames();
        requestAnimationFrame(() => $<HTMLTextAreaElement>('#games-text')?.focus());
        break;
      case 'recent-open': {
        const r = this.recent[Number(el.dataset.i)];
        if (!r) break;
        try {
          this.openImported(Game.fromPgn(r.pgn), r.side);
        } catch (err) {
          this.toast(`Partie illisible : ${(err as Error).message}`);
        }
        break;
      }
      case 'settings':
        this.openSettings();
        break;
      case 'games':
        $<HTMLDialogElement>('#io-dialog').close();
        this.openGames();
        break;
      case 'close-dialog':
        el.closest('dialog')?.close();
        break;
      case 'games-src':
        if (v && v !== s.gamesSource) {
          s.gamesSource = v as Settings['gamesSource'];
          this.save();
          Object.assign(this.online, { games: [], next: null, error: '', user: '', loading: false });
          this.renderGamesDialog();
        }
        break;
      case 'games-search':
        void this.searchGames();
        break;
      case 'games-more':
        void this.searchGames(true);
        break;
      case 'games-open': {
        const g = this.online.games[Number(el.dataset.i)];
        if (!g) break;
        try {
          this.openImported(Game.fromPgn(g.pgn), g.userColor);
        } catch (err) {
          this.toast(`Partie illisible : ${(err as Error).message}`);
        }
        break;
      }
      case 'games-load-text':
        this.loadImportedText();
        break;
      case 'summary-open':
        this.openSummary();
        break;
      case 'summary-redo': {
        // Oublie les évaluations de la partie affichée et la réanalyse entièrement.
        this.endReview();
        for (const n of [this.game.root, ...this.game.line()]) this.revEvals.delete(evKey(n.fen));
        this.reviewed.clear();
        this.summaryFor = this.game;
        this.renderMoves();
        void this.startReview();
        break;
      }
      case 'summary-close':
        this.summaryFor = null;
        this.renderSummary();
        break;
      case 'jump-q':
        if (this.view === 'review') this.setView('review', 'moves');
        this.jumpToQuality(el.dataset.q as Quality, el.dataset.c as 'white' | 'black');
        break;
      case 'review-speed':
        e.preventDefault();
        s.reviewSpeed = v as Settings['reviewSpeed'];
        this.save();
        this.markSeg(el);
        break;
      case 'coach-id':
        e.preventDefault();
        s.coachId = v as CoachId;
        this.save();
        this.markSeg(el);
        this.renderCoach();
        this.renderSummary();
        if (!this.drill) this.renderPage();
        break;
      case 'coach':
        e.preventDefault();
        s.coach = v === 'true';
        this.save();
        this.markSeg(el);
        this.renderCoach();
        this.updateArrows();
        break;
      case 'cloud-eval':
        e.preventDefault();
        s.cloudEval = v === 'true';
        this.save();
        this.markSeg(el);
        break;
      case 'server-test': {
        e.preventDefault();
        const out = document.getElementById('server-status');
        const url = s.serverUrl;
        if (!out) break;
        if (!url) {
          out.textContent = 'Aucune adresse : l\'analyse se fait sur l\'appareil.';
          break;
        }
        out.textContent = 'Test en cours…';
        void serverHealth(url).then(h => {
          out.textContent = h
            ? `Serveur joignable : ${h.engine}, ${h.engines} moteur${h.engines > 1 ? 's' : ''} en parallèle.`
            : 'Serveur injoignable (adresse, CORS ou serveur arrêté).';
        });
        break;
      }
      case 'scale':
        e.preventDefault();
        s.scale = v as Settings['scale'];
        this.save();
        this.markSeg(el);
        this.renderMoves();
        this.updateArrows();
        break;
      case 'first':
      case 'back':
      case 'forward':
      case 'last':
        this.nav(a);
        break;
      case 'goto':
        this.game.goto(Number(el.dataset.id));
        this.thinking = false;
        this.afterPositionChange();
        break;
      case 'var-promote':
        this.game.promote(this.game.cur);
        this.persist();
        this.renderMoves();
        this.toast('Variante promue en ligne principale');
        break;
      case 'var-delete': {
        const p = this.game.cur.parent;
        if (!p) break;
        this.game.remove(this.game.cur);
        this.game.goto(p.id);
        this.thinking = false;
        this.afterPositionChange();
        this.toast('Variante supprimée');
        break;
      }
      case 'graph':
        this.onGraphTap(e as MouseEvent, el);
        if (this.view === 'review' && this.revStep === 'summary') this.setView('review', 'moves');
        break;
      case 'review':
        void this.startReview();
        break;
      case 'review-stop':
        this.endReview();
        this.renderGraph();
        this.analyse();
        break;
      case 'hint':
        this.hint();
        break;
      case 'takeback':
        this.nav('back');
        if (this.match && !this.match.over) {
          this.match.lastEval = null;
          this.matchSay('takeback');
        }
        break;
      case 'end-analyse':
        $<HTMLDialogElement>('#end-dialog').close();
        if (this.match) {
          const color = this.match.color;
          this.setMode('analysis');
          this.mySide = color;
          this.game.toStart();
          this.afterPositionChange();
          this.rememberGame(this.game, color);
          this.summaryFor = this.game;
          void this.startReview();
          this.setView('review', 'summary');
          break;
        }
        this.setMode('analysis');
        void this.startReview();
        break;
      case 'end-replay':
        $<HTMLDialogElement>('#end-dialog').close();
        this.preview = null;
        this.game = new Game();
        this.engine?.newGame();
        this.thinking = false;
        this.afterPositionChange();
        break;
      case 'board-theme':
        e.preventDefault();
        s.boardTheme = v as BoardTheme;
        this.save();
        this.markSeg(el);
        applyBoardStyle(s.boardTheme, s.pieceSet);
        break;
      case 'piece-set':
        e.preventDefault();
        s.pieceSet = v as PieceSet;
        this.save();
        this.markSeg(el);
        applyBoardStyle(s.boardTheme, s.pieceSet);
        break;
      case 'sounds':
        e.preventDefault();
        s.sounds = v === 'true';
        this.save();
        this.markSeg(el);
        if (s.sounds) playSound('move');
        break;
      case 'arrow-labels':
        e.preventDefault();
        s.arrowLabels = v === 'true';
        this.save();
        this.markSeg(el);
        this.updateArrows();
        break;
      case 'paste-fen-setup':
        void this.pasteFenIntoSetup();
        break;
      case 'line-preview':
        this.openPreview(Number(el.dataset.i));
        break;
      case 'pv-auto': {
        const pv = this.preview;
        if (!pv) break;
        if (pv.auto) this.stopAuto();
        else this.openLine(pv.fen, pv.uci, pv.idx >= pv.uci.length - 1 ? 0 : pv.idx, pv.title, true);
        break;
      }
      case 'coach-first':
        if (!(this.view === 'review' && this.revStep === 'moves')) this.setView('review', 'moves');
        this.game.goto(this.game.root.id);
        this.coachAction('coach-next');
        break;
      case 'coach-best':
      case 'coach-after':
      case 'coach-retry':
      case 'coach-next':
      case 'coach-prev':
      case 'retry-hint':
      case 'retry-solution':
      case 'retry-cancel':
      case 'retry-again':
        this.coachAction(a);
        break;
      case 'pv-goto':
        this.stopAuto();
        if (this.preview) {
          this.preview.idx = Number(el.dataset.i);
          this.renderPreview();
        }
        break;
      case 'pv-close':
        this.closePreview();
        break;
      case 'pv-play':
        this.playPreview();
        break;
      case 'share':
        void this.share(v === 'game');
        break;
      case 'flip':
        this.flip();
        break;
      case 'arrows':
        s.arrows = !s.arrows;
        this.save();
        this.updateArrows();
        this.renderControls();
        break;
      case 'line':
        this.playMove(el.dataset.uci!);
        break;
      case 'io':
        this.openIO();
        break;
      case 'engine-full':
        s.enginePref = 'full';
        this.save();
        void this.loadEngine('full');
        break;
      // Jouer
      case 'play-color':
        s.playColor = v as Color;
        this.save();
        if (this.orientation !== s.playColor) this.flip();
        this.setMode('play');
        break;
      case 'play-strength':
        s.playStrength = v as 'skill' | 'elo';
        this.save();
        this.setMode('play');
        break;
      case 'new-game': {
        if (!this.game.line().length && this.game.fen === new Game().fen) break;
        const prev = this.game;
        this.preview = null;
        this.endReview();
        this.game = new Game();
        this.toast('Nouvelle partie', 'Annuler', () => {
          this.game = prev;
          this.preview = null;
          this.engine?.newGame();
          this.thinking = false;
          this.afterPositionChange();
        });
        this.engine?.newGame();
        this.thinking = false;
        this.afterPositionChange();
        break;
      }
      case 'engine-move': {
        // Stockfish joue la couleur au trait : on échange les camps.
        s.playColor = this.turnOf(this.game.fen) === 'white' ? 'black' : 'white';
        this.save();
        if (this.orientation !== s.playColor) this.flip();
        this.setMode('play');
        break;
      }
      // Placement
      case 'tool': {
        const t = el.dataset.tool!;
        if (t === 'hand' || t === 'eraser') this.setTool(t);
        else {
          const [color, role] = t.split('-') as [Color, Role];
          this.setTool({ color, role });
        }
        break;
      }
      case 'clear':
        this.setup.board = new Map();
        this.setup.ep = null;
        this.syncBoard();
        this.onSetupBoardChanged();
        break;
      case 'startpos':
        this.setup = fenToSetup(START_FEN);
        this.prevPossible = possibleCastling(this.setup.board);
        this.syncBoard();
        this.renderSetupState();
        break;
      case 'turn':
        this.setup.turn = v as Color;
        this.setup.ep = null;
        this.renderSetupState();
        break;
      case 'castle': {
        const k = v as 'K' | 'Q' | 'k' | 'q';
        this.setup.castling[k] = !this.setup.castling[k];
        this.renderSetupState();
        break;
      }
      case 'analyse-setup':
        this.analyseSetup();
        break;
      // Réglages
      case 'pref':
        e.preventDefault();
        s.enginePref = v as Preference;
        this.save();
        this.markSeg(el);
        void this.loadEngine(s.enginePref).then(() => {
          if ($<HTMLDialogElement>('#settings-dialog').open) this.openSettings();
        });
        break;
      case 'limit':
        e.preventDefault();
        s.limitMode = v as Settings['limitMode'];
        this.save();
        this.openSettings();
        this.analyse();
        break;
      case 'set-arrows':
        e.preventDefault();
        s.arrows = v === 'true';
        this.save();
        this.markSeg(el);
        this.updateArrows();
        this.renderControls();
        break;
      case 'lang':
        e.preventDefault();
        s.lang = v as Settings['lang'];
        this.save();
        this.markSeg(el);
        this.renderLines();
        this.renderMoves();
        break;
      case 'theme':
        e.preventDefault();
        s.theme = v as Settings['theme'];
        this.save();
        this.markSeg(el);
        this.applyTheme();
        break;
      // FEN / PGN
      case 'copy': {
        const ta = $<HTMLTextAreaElement>(`#${el.dataset.src}`);
        navigator.clipboard?.writeText(ta.value).then(
          () => this.toast('Copié ✓'),
          () => {
            ta.select();
            document.execCommand('copy');
            this.toast('Copié ✓');
          },
        );
        break;
      }
      case 'paste': {
        const ta = $<HTMLTextAreaElement>(`#${el.dataset.src}`);
        if (!navigator.clipboard?.readText) {
          ta.value = '';
          ta.focus();
          this.toast('Collez avec un appui long dans le champ.');
          break;
        }
        navigator.clipboard.readText().then(
          t => (ta.value = t),
          () => {
            ta.value = '';
            ta.focus();
            this.toast('Collez avec un appui long dans le champ.');
          },
        );
        break;
      }
      case 'load-fen':
        if (this.loadFen($<HTMLTextAreaElement>('#io-fen').value)) $<HTMLDialogElement>('#io-dialog').close();
        break;
      case 'load-pgn':
        if (this.loadPgn($<HTMLTextAreaElement>('#io-pgn').value)) $<HTMLDialogElement>('#io-dialog').close();
        break;
    }
  }

  private markSeg(el: HTMLElement): void {
    for (const b of el.parentElement!.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === el));
  }

  private onChange(e: Event): void {
    const t = e.target as HTMLInputElement;
    const s = this.s;
    switch (t.id) {
      case 'engine-on':
        s.engineOn = t.checked;
        this.save();
        this.analyse();
        break;
      case 'ep-select':
        this.setup.ep = (t.value || null) as Key | null;
        this.renderSetupState();
        break;
      case 'set-hash':
        s.hash = Number(t.value);
        this.save();
        this.analyse();
        break;
      case 'set-multipv':
        s.multipv = Number(t.value);
        this.save();
        this.analyse();
        break;
      case 'set-cc-user':
      case 'set-li-user':
        if (t.id === 'set-cc-user') s.chesscomUser = t.value.trim();
        else s.lichessUser = t.value.trim();
        this.save();
        break;
      case 'backup-file': {
        const f = t.files?.[0];
        if (!f) break;
        void f.text().then(txt => {
          try {
            const n = importData(txt);
            this.toast(`${n} éléments restaurés. Redémarrage…`);
            setTimeout(() => location.reload(), 900);
          } catch (err) {
            this.toast((err as Error).message);
          }
        });
        break;
      }
      case 'server-url':
        s.serverUrl = t.value.trim().replace(/\/+$/, '');
        this.save();
        break;
      case 'set-depth':
        s.depth = Math.max(1, Math.min(99, Number(t.value) || 20));
        this.save();
        this.analyse();
        break;
      case 'set-seconds':
        s.seconds = Math.max(0.1, Math.min(600, Number(t.value) || 5));
        this.save();
        this.analyse();
        break;
      case 'strength':
      case 'ptime':
        this.save();
        this.analyse();
        break;
    }
  }

  private onInput(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.id === 'strength') {
      if (this.s.playStrength === 'skill') this.s.skill = Number(t.value);
      else this.s.elo = Number(t.value);
      this.renderPlayStatus();
    } else if (t.id === 'ptime') {
      this.s.playSeconds = Number(t.value);
      this.renderPlayStatus();
    }
  }
}
