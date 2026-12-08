/** Feuille des réglages (HTML). Les actions sont gérées par App. */
import { COACHES, type CoachId, coachAvatar } from './coaches';
import { BOARD_THEMES, type BoardTheme, PIECE_SETS, type PieceSet, pieceUrl } from './themes';
import { type DeviceInfo, FLAVOR_LABEL, type LoadedEngine } from '../engine/loader';
import { poolSize } from '../engine/pool';
import type { Settings } from '../settings';
import { esc } from './dom';
import { icons } from './icons';

export interface SettingsCtx {
  s: Settings;
  loaded: LoadedEngine | null;
  engineStatus: string;
  device: DeviceInfo;
  /** Bloc « Avancé » déplié. */
  advOpen: boolean;
}

export function settingsHtml({ s, loaded, engineStatus, device, advOpen }: SettingsCtx): string {
  const l = loaded;
  const iso = device.isolated;
  const hashOpts = [16, 32, 64, 128, 256, 512, 1024].filter(
    h => device.memoryGb === undefined || h <= device.memoryGb * 256,
  );
  const seg = (action: string, cur: string, opts: Array<[string, string]>) =>
    `<div class="seg" role="group">${opts
    .map(([v, t]) => `<button data-action="${action}" data-v="${v}" aria-pressed="${cur === v}">${t}</button>`)
    .join('')}</div>`;
  return `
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
          <p class="muted">En cours : <strong>${l ? esc(FLAVOR_LABEL[l.flavor]) : esc(engineStatus)}</strong>${
            l ? ` · ${l.threads} thread${l.threads > 1 ? 's' : ''}` : ''
          }<br>${esc(l?.name ?? '')}<br>Isolation cross-origin : ${iso ? 'oui ✓' : 'non (1 thread)'} · ${
            device.cores
          } cœurs${device.memoryGb ? ` · ${device.memoryGb} Go` : ''}</p>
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
          <p class="muted small">Même budget pour chaque position, réparti sur ${poolSize(device)} moteur${poolSize(device) > 1 ? 's' : ''} en parallèle : Rapide 250 000 positions examinées, Précise 700 000 (proche de Lichess), Max 2,5 millions. Les coups de théorie sont évalués très vite.</p>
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
}
