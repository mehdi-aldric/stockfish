/** Les quatre coachs. L'analyse est la même ; seuls le nom, la couleur et le ton changent. */
export type CoachId = 'yassir' | 'henri' | 'william' | 'charlotte';

export const COACHES: Record<CoachId, { name: string; color: string; style: string; quote: string }> = {
  yassir: { name: 'Yassir', color: '#ff7a45', style: 'Tactique et attaque', quote: 'Là, il y avait une fourchette. On la cherche ensemble ?' },
  henri: { name: 'Henri', color: '#12b5a0', style: 'Classique et posé', quote: 'Développez vos pièces avant de lancer l’attaque.' },
  william: { name: 'William', color: '#5468ff', style: 'Les chiffres', quote: '−2,8 → −4,1 : ce coup t’a coûté 12 % de chances.' },
  charlotte: { name: 'Charlotte', color: '#f2669b', style: 'Pédagogue et bienveillante', quote: 'Belle partie dans l’ensemble. Regardons ce moment-là.' },
};
export const COACH_ORDER: CoachId[] = ['charlotte', 'yassir', 'henri', 'william'];

export const coachLabel = (id: CoachId) => `Coach ${COACHES[id].name}`;

/** Portrait détouré (tête et buste, fond transparent), 256 × 256. */
export const coachFace = (id: CoachId) => `/coaches/${id}.webp`;

/** Avatar : le portrait, sans fond. */
export const coachAvatar = (id: CoachId, size = 36) =>
  `<span class="avatar" style="--ac:${COACHES[id].color};--as:${size}px" aria-hidden="true"><img src="${coachFace(id)}" alt="" width="${size}" height="${size}" decoding="async"></span>`;
