/** HTML des matchs contre les coachs : liste des adversaires et fin de partie. */
import { BOTS, BOT_ORDER, type MatchRecords } from '../play/bots';
import { COACHES, type CoachId, coachAvatar } from './coaches';
import { esc } from './dom';
import { icons } from './icons';

export const MATCH_PERSONA: Record<CoachId, string> = {
  charlotte: 'Débutante, toujours de bonne humeur',
  yassir: 'Fan de foot, gentil mais taquin',
  william: 'Chambreur, un peu d’ego',
  henri: 'Serein, nonchalant, redoutable',
};

/** Section « Affronter les coachs » de l'Entraînement (ou reprise de la partie en cours). */
export function matchSectionHtml(
  color: 'white' | 'black' | 'random',
  records: MatchRecords,
  current: { coach: CoachId; move: number } | null,
): string {
  if (current) {
    const c = COACHES[current.coach];
    return `<div class="sect">Affronter les coachs</div>
      <div class="card match-resume">${coachAvatar(current.coach, 52)}
        <div><b>Partie en cours contre ${c.name}</b><small>${BOTS[current.coach].elo} Elo · coup ${current.move}</small></div>
        <button class="btn primary" data-action="match-resume">${icons.play}<span>Reprendre</span></button></div>`;
  }
  const seg = (v: string, label: string) => `<button data-action="match-color" data-v="${v}" aria-pressed="${color === v}">${label}</button>`;
  const rows = BOT_ORDER.map(id => {
    const c = COACHES[id];
    const r = records[id];
    const rec = r && r.w + r.d + r.l ? `${r.w} V · ${r.d} N · ${r.l} D` : id === 'charlotte' ? 'Jamais affrontée' : 'Jamais affronté';
    return `<div class="mc" style="--ac:${c.color}">
      <button class="mc-who" data-action="mc-toggle" aria-expanded="false" aria-label="${c.name} : voir son caractère">
        ${coachAvatar(id, 40)}<b>${c.name}</b><span class="elo">${BOTS[id].elo}</span>${icons.chevron}</button>
      <button class="btn ${r?.w ? '' : 'primary'}" data-action="match-start" data-v="${id}">Jouer</button>
      <div class="mc-more"><p>${MATCH_PERSONA[id]}</p><small class="mc-rec">${rec}</small></div>
    </div>`;
  }).join('');
  return `<div class="sect">Affronter les coachs</div>
    <div class="card match-list">
      <div class="mc-color"><span>Tu joues</span><div class="seg" role="group">${seg('white', 'Blancs')}${seg('random', 'Au hasard')}${seg('black', 'Noirs')}</div></div>
      ${rows}
    </div>`;
}

/** Feuille de fin de match. */
export function matchEndHtml(
  coach: CoachId,
  over: 'win' | 'loss' | 'draw' | null,
  reason: string,
  quote: string,
  rec: { w: number; d: number; l: number } = { w: 0, d: 0, l: 0 },
): string {
  const c = COACHES[coach];
  const title = over === 'win' ? 'Victoire !' : over === 'draw' ? 'Partie nulle' : 'Défaite';
  const pl = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
  return `
    <form method="dialog" class="sheet end-sheet match-end" style="--ac:${c.color}">
      ${coachAvatar(coach, 88)}
      <h2>${title}</h2>
      ${reason ? `<p class="muted">${esc(reason)}</p>` : ''}
      <p class="match-quote">« ${esc(quote)} »</p>
      <p class="muted">Contre ${c.name} : ${pl(rec.w, 'victoire')} · ${pl(rec.d, 'nulle')} · ${pl(rec.l, 'défaite')}</p>
      <button class="btn primary big" type="button" data-action="match-again">${icons.restart}<span>Revanche</span></button>
      <div class="btn-row">
        <button class="btn" type="button" data-action="end-analyse">${icons.bolt}<span>Voir le bilan</span></button>
        <button class="btn" type="button" data-action="match-quit">Autre coach</button>
      </div>
    </form>`;
}
