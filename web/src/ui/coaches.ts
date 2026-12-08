/** Les quatre coachs. L'analyse est la même ; seuls le nom, la couleur et le ton changent. */
export type CoachId = 'yassir' | 'henri' | 'william' | 'charlotte';

export const COACHES: Record<CoachId, { name: string; color: string; style: string }> = {
  yassir: { name: 'Yassir', color: '#ff7a45', style: 'Tactique et attaque' },
  henri: { name: 'Henri', color: '#12b5a0', style: 'Classique et posé' },
  william: { name: 'William', color: '#5468ff', style: 'Les chiffres' },
  charlotte: { name: 'Charlotte', color: '#f2669b', style: 'Pédagogue et bienveillante' },
};

export const coachLabel = (id: CoachId) => `Coach ${COACHES[id].name}`;

/** Avatar provisoire (monogramme) en attendant les visages. */
export const coachAvatar = (id: CoachId, size = 36) =>
  `<span class="avatar" style="--ac:${COACHES[id].color};--as:${size}px" aria-hidden="true">${COACHES[id].name[0]}</span>`;
