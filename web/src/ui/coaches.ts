/** Les quatre coachs. L'analyse est la même ; seuls le nom, la couleur et le ton changent. */
export type CoachId = 'yassir' | 'henri' | 'william' | 'charlotte';

export const COACHES: Record<CoachId, { name: string; color: string; style: string }> = {
  yassir: { name: 'Yassir', color: '#ff7a45', style: 'Tactique et attaque' },
  henri: { name: 'Henri', color: '#12b5a0', style: 'Classique et posé' },
  william: { name: 'William', color: '#5468ff', style: 'Les chiffres' },
  charlotte: { name: 'Charlotte', color: '#f2669b', style: 'Pédagogue et bienveillante' },
};

export const coachLabel = (id: CoachId) => `Coach ${COACHES[id].name}`;

/** Portrait détouré (tête et buste, fond transparent), 256 × 256. */
export const coachFace = (id: CoachId) => `/coaches/${id}.webp`;

/** Avatar : le portrait, sans fond. */
export const coachAvatar = (id: CoachId, size = 36) =>
  `<span class="avatar" style="--ac:${COACHES[id].color};--as:${size}px" aria-hidden="true"><img src="${coachFace(id)}" alt="" width="${size}" height="${size}" decoding="async"></span>`;
