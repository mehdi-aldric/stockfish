/**
 * Page « Ma progression » : chiffres clés, courbe de précision, fautes,
 * phases de jeu, ouvertures et historique complet des parties.
 */
import { QUALITY_INFO, qualityGlyph } from '../chess/quality';
import { type Progress, type RecentGame, outcomeOf } from '../progress';
import { icons } from './icons';

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = (x: number | null, d = 1) => (x == null ? '–' : x.toFixed(d).replace('.', ','));
const day = (ms: number) => new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/** Courbe de précision (une série : pas de légende ; points cliquables). */
export function accuracyChart(series: Progress['series']): string {
  const pts = series.filter(p => p.acc != null).slice(-30);
  if (pts.length < 2)
    return `<p class="muted small">La courbe apparaît après deux parties analysées où ton camp est connu.</p>`;
  const W = 320;
  const H = 150;
  const L = 30;
  const R = 10;
  const T = 12;
  const B = 22;
  const accs = pts.map(p => p.acc!);
  const lo = Math.max(0, Math.floor((Math.min(...accs) - 5) / 10) * 10);
  const hi = Math.min(100, Math.ceil((Math.max(...accs) + 5) / 10) * 10);
  const x = (i: number) => L + ((W - L - R) * i) / (pts.length - 1);
  const y = (v: number) => T + ((H - T - B) * (hi - v)) / (hi - lo || 1);
  const ticks: number[] = [];
  const step = hi - lo > 40 ? 20 : 10;
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const grid = ticks
    .map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="pg-grid"/><text x="${L - 6}" y="${y(v) + 3.5}" class="pg-tick" text-anchor="end">${v}</text>`)
    .join('');
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.acc!).toFixed(1)}`).join('');
  const dots = pts
    .map((p, i) => {
      const o = p.o === 'w' ? 'Victoire' : p.o === 'l' ? 'Défaite' : p.o === 'd' ? 'Nulle' : '';
      const tip = `${day(p.t)} · ${num(p.acc)} %${o ? ` · ${o}` : ''}${p.elo ? ` · Elo ≈ ${p.elo}` : ''}`;
      return `<g class="pg-pt" data-tip="${esc(tip)}" tabindex="0"><circle cx="${x(i)}" cy="${y(p.acc!)}" r="12" class="pg-hit"/><circle cx="${x(i)}" cy="${y(p.acc!)}" r="4" class="pg-dot"/></g>`;
    })
    .join('');
  const last = pts.length - 1;
  return `<svg class="pg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Précision des ${pts.length} dernières parties analysées">
      ${grid}
      <path d="${path}" class="pg-line"/>
      ${dots}
      <text x="${x(0)}" y="${H - 6}" class="pg-tick">${day(pts[0].t)}</text>
      <text x="${x(last)}" y="${H - 6}" class="pg-tick" text-anchor="end">${day(pts[last].t)}</text>
    </svg>
    <p class="pg-tip muted small" id="pg-tip">Touche un point pour le détail.</p>`;
}

export function progressHtml(p: Progress, recent: RecentGame[]): string {
  const delta = p.acc != null && p.accPrev != null ? p.acc - p.accPrev : null;
  const tile = (v: string, l: string, sub = '') => `<div class="pg-tile"><b>${v}</b><small>${l}</small>${sub}</div>`;
  const tiles = `<div class="pg-tiles">
      ${tile(String(p.games), `partie${p.games > 1 ? 's' : ''}`, `<em>${p.w} V · ${p.d} N · ${p.l} D</em>`)}
      ${tile(p.acc == null ? '–' : `${num(p.acc)} %`, 'précision moyenne', delta == null ? '' : `<em class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${num(Math.abs(delta))} pt</em>`)}
      ${tile(p.elo == null ? '–' : `≈ ${Math.round(p.elo)}`, 'Elo estimé', '<em>10 dernières</em>')}
    </div>`;
  const faultKeys = ['inaccuracy', 'mistake', 'miss', 'blunder'] as const;
  const maxF = Math.max(0.5, ...faultKeys.map(k => p.perGame[k]));
  const faults = faultKeys
    .map(
      k => `<div class="pg-bar"><span class="pg-bl"><span class="qbadge" style="--qc:${QUALITY_INFO[k].color}">${qualityGlyph(k)}</span>${QUALITY_INFO[k].label}</span>
        <span class="pg-track"><i style="width:${(100 * p.perGame[k]) / maxF}%;--qc:${QUALITY_INFO[k].color}"></i></span>
        <b>${num(p.perGame[k])}</b></div>`,
    )
    .join('');
  const phaseNames = ['Ouverture', 'Milieu de partie', 'Finale'];
  const worst = p.phases.indexOf(Math.max(...p.phases));
  const phases = p.phases.some(x => x > 0)
    ? `${phaseNames
        .map(
          (n, i) => `<div class="pg-bar"><span class="pg-bl">${n}</span>
          <span class="pg-track"><i style="width:${Math.round(100 * p.phases[i])}%"></i></span><b>${Math.round(100 * p.phases[i])} %</b></div>`,
        )
        .join('')}<p class="muted small">C’est en <b>${phaseNames[worst].toLowerCase()}</b> que tu fais le plus d’erreurs graves (erreurs, coups manqués, gaffes).</p>`
    : `<p class="muted small">Pas encore d’erreur grave relevée.</p>`;
  const openings = p.openings.length
    ? `<table class="pg-table"><thead><tr><th>Ouverture</th><th>Parties</th><th>V-N-D</th><th>Précision</th></tr></thead><tbody>${p.openings
        .slice(0, 8)
        .map(o => `<tr><td>${esc(o.name)}</td><td>${o.n}</td><td>${o.w}-${o.d}-${o.l}</td><td>${num(o.acc)}</td></tr>`)
        .join('')}</tbody></table>`
    : `<p class="muted small">Les ouvertures apparaissent une fois tes parties analysées.</p>`;
  const history = recent.length
    ? `<div class="card list">${recent
        .map((r, i) => {
          const o = outcomeOf(r);
          const res = o ? { w: ['w', 'V'], d: ['d', 'N'], l: ['l', 'D'] }[o] : ['n', '•'];
          const opp = r.side === 'white' ? r.black : r.side === 'black' ? r.white : `${r.white} – ${r.black}`;
          const myAcc = r.st?.acc ?? (r.acc && r.side ? r.acc[r.side === 'black' ? 1 : 0] : null);
          return `<button class="li" data-action="recent-open" data-i="${i}">
            <span class="res ${res[0]}">${res[1]}</span>
            <span class="li-main"><b>${esc(opp)}</b><small>${esc(r.date || day(r.at))}${r.st?.opening ? ` · ${esc(r.st.opening.split(':')[0])}` : ''}${r.fresh ? ' · <i class="new">nouvelle</i>' : ''}</small></span>
            <span class="li-acc">${myAcc == null ? '' : num(myAcc)}</span>${icons.chevron}</button>`;
        })
        .join('')}</div>`
    : `<div class="card"><p class="muted">Aucune partie pour l’instant. Importe tes parties depuis Chess.com ou Lichess.</p>
        <button class="btn primary wide" data-action="games">${icons.download}<span>Importer une partie</span></button></div>`;
  const note =
    p.games > p.analysed
      ? `<p class="muted small">${p.analysed} partie${p.analysed > 1 ? 's' : ''} analysée${p.analysed > 1 ? 's' : ''} sur ${p.games}. Ouvre une partie pour l’analyser et l’ajouter aux statistiques.</p>`
      : '';
  return `
    ${tiles}
    ${note}
    <div class="sect">Précision partie par partie</div>
    <div class="card pg-card">${accuracyChart(p.series)}</div>
    <div class="sect">Fautes par partie</div>
    <div class="card pg-card">${p.analysed ? faults : '<p class="muted small">Analyse une partie pour voir tes fautes.</p>'}</div>
    <div class="sect">Où tu perds des points</div>
    <div class="card pg-card">${phases}</div>
    <div class="sect">Tes ouvertures</div>
    <div class="card pg-card">${openings}</div>
    <div class="sect">Toutes tes parties</div>
    ${history}`;
}
