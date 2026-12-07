import { Chessground } from 'chessground';
import type { Api as CgApi } from 'chessground/api';
import type { Config as CgConfig } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key as CgKey, Dests } from 'chessground/types';
import { Chess, type Square } from 'chess.js';

import { Game, type MoveNode } from './chess/game';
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
import { type InfoLine, type Score, evalPercent, formatNps, formatScore, toWhitePov } from './engine/uci';
import { type Settings, loadJSON, loadSettings, saveJSON, saveSettings } from './settings';
import { icons } from './ui/icons';

type Mode = 'analysis' | 'setup' | 'play';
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
const sameTool = (a: Tool, b: Tool) =>
  typeof a === 'string' || typeof b === 'string' ? a === b : a.role === b.role && a.color === b.color;

export class App {
  private s: Settings = loadSettings();
  private device: DeviceInfo = detectDevice();
  private mode: Mode = 'analysis';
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
  /** Aperçu d'une ligne du moteur (affichée sur l'échiquier sans être jouée). */
  private preview: { fen: string; uci: string[]; sans: string[]; fens: string[]; idx: number } | null = null;

  constructor() {
    const saved = loadJSON<{ game: ReturnType<Game['toJSON']>; orientation: Color }>('game');
    try {
      this.game = saved ? Game.fromJSON(saved.game) : new Game();
      this.orientation = saved?.orientation ?? 'white';
    } catch {
      this.game = new Game();
    }
    this.loadFromUrl();
    if (this.s.enginePref === null) this.s.enginePref = defaultPreference(this.device);
    if (this.device.mobile && !localStorage.getItem('echecs-analyse:settings')) this.s.hash = 32;
  }

  start(): void {
    $('#settings-btn').innerHTML = icons.settings;
    this.applyTheme();
    this.initBoard();
    $('#evalbar').classList.toggle('flipped', this.orientation === 'black');
    this.bindGlobal();
    this.setMode('analysis');
    void this.loadEngine(this.s.enginePref!);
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
      return;
    }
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
    this.afterPositionChange();
  }

  private afterPositionChange(): void {
    this.closePreview(false);
    this.persist();
    this.syncBoard();
    this.renderMoves();
    this.renderControls();
    this.analyse();
  }

  private persist(): void {
    saveJSON('game', { game: this.game.toJSON(), orientation: this.orientation });
  }

  private flip(): void {
    this.orientation = this.orientation === 'white' ? 'black' : 'white';
    this.cg.set({ orientation: this.orientation });
    $('#evalbar').classList.toggle('flipped', this.orientation === 'black');
    this.persist();
  }

  // ───────────────────────── Modes ─────────────────────────

  private setMode(mode: Mode): void {
    const prev = this.mode;
    this.mode = mode;
    document.body.dataset.mode = mode;
    for (const b of document.querySelectorAll<HTMLElement>('.tabs button'))
      b.setAttribute('aria-selected', String(b.dataset.mode === mode));
    if (mode === 'setup' && prev !== 'setup') {
      this.setup = fenToSetup(this.game.fen);
      this.setup.ep = null;
      this.prevPossible = possibleCastling(this.setup.board);
    }
    if (mode === 'play' && prev !== 'play') {
      if (this.orientation !== this.s.playColor) this.flip();
    }
    this.thinking = false;
    this.preview = null;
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
    }
  }

  // ───────────────────────── Panneau Analyse / Jouer ─────────────────────────

  private analysisPanelHtml(): string {
    const play = this.mode === 'play';
    const s = this.s;
    const playOpts = play
      ? `<div class="card play-opts">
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
      <div class="moves" id="moves"></div>
      <div id="varbar" class="varbar"></div>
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
    c.innerHTML = `
      <button class="icon-btn" data-action="first" aria-label="Début" ${canBack ? '' : 'disabled'}>${icons.first}</button>
      <button class="icon-btn" data-action="back" aria-label="Annuler" ${canBack ? '' : 'disabled'}>${icons.back}</button>
      <button class="icon-btn" data-action="forward" aria-label="Rétablir" ${canFwd ? '' : 'disabled'}>${icons.forward}</button>
      <button class="icon-btn" data-action="last" aria-label="Fin" ${canFwd ? '' : 'disabled'}>${icons.last}</button>
      <button class="icon-btn" data-action="flip" aria-label="Retourner l'échiquier">${icons.flip}</button>
      ${
        this.mode === 'analysis'
          ? `<button class="icon-btn" data-action="arrows" aria-label="Flèches" aria-pressed="${this.s.arrows}">${this.s.arrows ? icons.arrows : icons.arrowsOff}</button>`
          : ''
      }
      <button class="icon-btn" data-action="io" aria-label="FEN / PGN">${icons.share}</button>`;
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
      html += `<button class="${cls}" data-action="goto" data-id="${m.id}">${esc(localizeSan(m.san, this.s.lang))}</button>`;
    });
    const status = this.gameStatus();
    if (status) html += `<span class="result">${status}</span>`;
    el.innerHTML = html;
    // Défilement horizontal seulement (ne fait pas bouger le panneau).
    const active = el.querySelector<HTMLElement>('.active');
    if (active) el.scrollLeft = active.offsetLeft - el.clientWidth / 2 + active.offsetWidth / 2;
    this.renderVarbar();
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
    if (cur.parent && !g.isMainline(cur)) {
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
    const fen = this.game.fen;
    const uci = l.info.pv.slice(0, l.sans.length);
    const fens: string[] = [];
    const c = new Chess(fen);
    for (const u of uci) {
      c.move(parseUci(u)!);
      fens.push(c.fen());
    }
    this.preview = { fen, uci, sans: l.sans, fens, idx };
    this.renderPreview();
  }

  private closePreview(render = true): void {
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
          <div class="preview-head"><strong>Aperçu de la ligne</strong>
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
    if (!pv || pv.fen !== this.game.fen) return this.closePreview();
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
    this.analyse();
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
    if (this.mode === 'setup' || document.hidden) return engine.stop();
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
      txt.textContent = label.replace(/^\+/, '');
      txt.classList.toggle('on-white', pct >= 50);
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
    if (!this.cg) return;
    const shapes: DrawShape[] = [];
    if (this.preview) return;
    if (this.mode === 'analysis' && this.s.arrows && this.s.engineOn && this.linesFen === this.game.fen) {
      const brushes = ['best', 'second', 'third'];
      const best = this.lines.get(1);
      for (let i = Math.min(3, this.s.multipv); i >= 1; i--) {
        const l = this.lines.get(i);
        const m = l && parseUci(l.info.pv[0]);
        if (!m || !best) continue;
        if (i > 1 && l.info.depth < best.info.depth - 3) continue;
        shapes.push({ orig: m.from as CgKey, dest: m.to as CgKey, brush: brushes[i - 1] });
      }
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
        </section>
        <section>
          <h3>Affichage</h3>
          <div class="row"><span class="lbl">Flèches</span>${seg('set-arrows', String(s.arrows), [
            ['true', 'Oui'],
            ['false', 'Non'],
          ])}</div>
          <div class="row"><span class="lbl">Notation</span>${seg('lang', s.lang, [
            ['fr', 'Française (CFTDR)'],
            ['en', 'Anglaise (NBRQK)'],
          ])}</div>
          <div class="row"><span class="lbl">Thème</span>${seg('theme', s.theme, [
            ['auto', 'Auto'],
            ['light', 'Clair'],
            ['dark', 'Sombre'],
          ])}</div>
        </section>
        <p class="muted small">Version de l’app : ${__APP_VERSION__}<br>Stockfish 19 (GPLv3) via stockfish.js · échiquier chessground · règles chess.js</p>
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

  private toast(msg: string): void {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(Number(t.dataset.timer));
    t.dataset.timer = String(setTimeout(() => t.classList.remove('show'), 3200));
  }

  private applyTheme(): void {
    const t = this.s.theme;
    const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1b1a18' : '#f3efe8');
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
      if (document.hidden) this.engine?.stop();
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
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el) return;
    const a = el.dataset.action!;
    const v = el.dataset.v;
    const s = this.s;
    switch (a) {
      case 'mode':
        if (el.dataset.mode !== this.mode) this.setMode(el.dataset.mode as Mode);
        break;
      case 'settings':
        this.openSettings();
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
      case 'line-preview':
        this.openPreview(Number(el.dataset.i));
        break;
      case 'pv-goto':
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
      case 'new-game':
        this.preview = null;
        this.game = new Game();
        this.engine?.newGame();
        this.thinking = false;
        this.afterPositionChange();
        break;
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
