import type { CoachId } from './coaches';

/**
 * Ton des coachs : l'analyse est la même pour tous, seule la façon de le dire change.
 * - Yassir : tactique, direct, énergique.
 * - Henri : classique, posé, parle de principes.
 * - William : factuel, donne les chiffres.
 * - Charlotte : pédagogue, bienveillante.
 */
export interface Ctx {
  n?: number;
  move?: number;
  w?: number;
  b?: number;
  acc?: string;
  brill?: number;
  rating?: number;
  days?: number;
  theme?: string;
}

type Line = (c: Ctx) => string;
type Phrases = Record<Key, Line>;
export type Key =
  | 'homeNew'
  | 'homeBack'
  | 'reviewEmpty'
  | 'reviewing'
  | 'sumNoSide'
  | 'sumClean'
  | 'sumOne'
  | 'sumMany'
  | 'drillFault'
  | 'drillDaily'
  | 'drillTheme'
  | 'drillGood'
  | 'drillSolved'
  | 'drillWrong'
  | 'drillHint'
  | 'drillShown'
  | 'trainEmpty'
  | 'trainDone';

const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
const brillTail = (c: Ctx, txt: (n: number) => string) => (c.brill ? ` ${txt(c.brill)}` : '');
const fautes = (k: number) => (k ? plural(k, 'faute') : 'aucune faute');

const CHARLOTTE: Phrases = {
  homeNew: () => 'Importe ta dernière partie : je te montre ce qui a marché, ce qui a coincé, et comment faire mieux.',
  homeBack: () => 'Contente de te revoir ! On reprend ta dernière partie, ou on en importe une autre ?',
  reviewEmpty: () => 'Choisis une partie : je calcule ta précision, ton Elo estimé, et je te montre les moments clés.',
  reviewing: () => 'Je regarde ta partie coup par coup… Encore quelques secondes.',
  sumNoSide: c => `Côté Blancs, ${fautes(c.w!)} ; côté Noirs, ${fautes(c.b!)}. Tu jouais quel camp ? Je ferai un bilan rien que pour toi.`,
  sumClean: c => `Très propre : aucune vraie faute de ta part.${brillTail(c, n => `Et ${plural(n, 'coup')} remarquable${n > 1 ? 's' : ''} !`)}`,
  sumOne: c => `Belle partie dans l'ensemble. Une seule vraie faute, au <b>${c.move}<sup>e</sup> coup</b>. On la regarde ?${brillTail(c, n => `Et ${plural(n, 'coup')} remarquable${n > 1 ? 's' : ''} !`)}`,
  sumMany: c => `${c.n} fautes à revoir, la première au <b>${c.move}<sup>e</sup> coup</b>. On les reprend une par une ?${brillTail(c, n => `Et ${plural(n, 'coup')} remarquable${n > 1 ? 's' : ''} !`)}`,
  drillFault: () => "Tu t'es trompé ici pendant ta partie. Prends ton temps : quel était le meilleur coup ?",
  drillDaily: () => 'Le défi du jour. Regarde bien toutes les pièces avant de jouer.',
  drillTheme: c => `On travaille : <b>${c.theme}</b>. Cherche le motif, il est forcément là.`,
  drillGood: () => "Oui, c'est ça ! Continue.",
  drillSolved: () => 'Bravo, tu as trouvé ! Ce genre de coup, tu le verras plus vite la prochaine fois.',
  drillWrong: () => "Pas tout à fait. Ce n'est pas grave : regarde ce que ce coup laisse à l'adversaire, et réessaie.",
  drillHint: () => 'Indice : la pièce à jouer est entourée.',
  drillShown: () => 'Voici la solution. On la retiendra pour la prochaine fois.',
  trainEmpty: () => 'Analyse une partie avec ton camp choisi : tes fautes deviennent des exercices ici.',
  trainDone: () => 'Tout est à jour, bravo ! Reviens demain, ou analyse une nouvelle partie.',
};

const YASSIR: Phrases = {
  homeNew: () => 'Balance ta dernière partie. On cherche les coups qui tuent, et ceux qui t’ont coûté cher.',
  homeBack: () => 'Te revoilà ! On replonge dans ta partie, ou on en attaque une nouvelle ?',
  reviewEmpty: () => 'Donne-moi une partie, je te sors les tactiques que tu as ratées.',
  reviewing: () => 'Je décortique chaque coup… J’arrive.',
  sumNoSide: c => `Blancs : ${fautes(c.w!)}. Noirs : ${fautes(c.b!)}. C’était qui, toi ?`,
  sumClean: c => `Aucune vraie faute. Solide !${brillTail(c, n => `Et ${plural(n, 'coup')} de génie en prime.`)}`,
  sumOne: c => `Une seule grosse erreur, au <b>${c.move}<sup>e</sup> coup</b>. Il y avait mieux, on va la trouver.${brillTail(c, n => `Mais aussi ${plural(n, 'coup')} très fort${n > 1 ? 's' : ''} !`)}`,
  sumMany: c => `${c.n} fautes, la première au <b>${c.move}<sup>e</sup> coup</b>. On les attaque une par une ?${brillTail(c, n => `Et ${plural(n, 'coup')} très fort${n > 1 ? 's' : ''} quand même.`)}`,
  drillFault: () => 'Tu as raté quelque chose ici. Cherche le coup le plus fort : échecs, prises, menaces.',
  drillDaily: () => 'Défi du jour. Il y a un coup qui fait mal, trouve-le.',
  drillTheme: c => `${c.theme}, c'est le thème. Trouve le coup qui fait mal.`,
  drillGood: () => 'Exact ! Enchaîne.',
  drillSolved: () => 'Boum ! C’est exactement ça.',
  drillWrong: () => 'Non, ce n’est pas ça. Regarde les échecs et les prises d’abord.',
  drillHint: () => 'Je t’aide : c’est cette pièce-là qui frappe.',
  drillShown: () => 'La solution. Retiens le motif, il reviendra.',
  trainEmpty: () => 'Pas encore d’exercices. Analyse une partie, je te prépare des positions à toi.',
  trainDone: () => 'Tout est réglé. Reviens demain pour la suite !',
};

const HENRI: Phrases = {
  homeNew: () => 'Bonjour. Montrez-moi une partie récente : nous verrons ensemble ce qui tenait, et ce qui pouvait mieux tenir.',
  homeBack: () => 'Bon retour. Reprenons votre dernière partie, ou étudions-en une nouvelle.',
  reviewEmpty: () => 'Choisissez une partie. Nous regarderons la précision, puis les moments où tout s’est joué.',
  reviewing: () => 'Je relis la partie, patiemment…',
  sumNoSide: c => `Les Blancs ont commis ${fautes(c.w!)}, les Noirs ${fautes(c.b!)}. Quel camp teniez-vous ?`,
  sumClean: c => `Une partie sans faute sérieuse. Les principes ont été respectés.${brillTail(c, n => `Avec ${plural(n, 'coup')} remarquable${n > 1 ? 's' : ''}.`)}`,
  sumOne: c => `Partie solide. Un seul écart, au <b>${c.move}<sup>e</sup> coup</b>. Examinons-le calmement.${brillTail(c, n => `Notons aussi ${plural(n, 'coup')} remarquable${n > 1 ? 's' : ''}.`)}`,
  sumMany: c => `${c.n} fautes à étudier, la première au <b>${c.move}<sup>e</sup> coup</b>. Prenons-les dans l’ordre.${brillTail(c, n => `Il y eut aussi ${plural(n, 'coup')} remarquable${n > 1 ? 's' : ''}.`)}`,
  drillFault: () => 'Position tirée de votre partie. Avant de jouer : quelles pièces sont mal défendues ?',
  drillDaily: () => 'Le problème du jour. Observez la position dans son ensemble avant de choisir.',
  drillTheme: c => `Thème : ${c.theme}. Regardez d’abord quelles pièces peuvent être visées.`,
  drillGood: () => 'Juste. Poursuivez.',
  drillSolved: () => 'Très bien. Voilà un coup qui respecte la position.',
  drillWrong: () => 'Pas encore. Revenez aux bases : roi, pièces non défendues, cases faibles.',
  drillHint: () => 'Regardez cette pièce : c’est elle qui a le rôle principal.',
  drillShown: () => 'Voici l’idée. Rejouez-la mentalement une fois.',
  trainEmpty: () => 'Aucun exercice pour l’instant. Analysez une partie en indiquant votre camp.',
  trainDone: () => 'Tout est révisé. La régularité fait le progrès : à demain.',
};

const WILLIAM: Phrases = {
  homeNew: () => 'Importe une partie : précision, Elo estimé, perte moyenne. On mesure, puis on corrige.',
  homeBack: () => 'Ta dernière partie est prête. Les chiffres t’attendent.',
  reviewEmpty: () => 'Une partie, et je te donne précision, Elo estimé et chaque coup classé.',
  reviewing: () => 'Calcul en cours, position par position…',
  sumNoSide: c => `Fautes : Blancs ${c.w}, Noirs ${c.b}. Indique ton camp pour tes chiffres à toi.`,
  sumClean: c => `Précision ${c.acc}, 0 faute. Difficile de faire plus propre.${brillTail(c, n => `${n} coup${n > 1 ? 's' : ''} noté${n > 1 ? 's' : ''} !! ou !.`)}`,
  sumOne: c => `Précision ${c.acc}. 1 faute, coup <b>${c.move}</b>. C’est elle qui pèse le plus.${brillTail(c, n => `Et ${n} coup${n > 1 ? 's' : ''} au-dessus du lot.`)}`,
  sumMany: c => `Précision ${c.acc}. ${c.n} fautes, la première au coup <b>${c.move}</b>. On les classe par coût.${brillTail(c, n => `${n} coup${n > 1 ? 's' : ''} noté${n > 1 ? 's' : ''} !! ou ! aussi.`)}`,
  drillFault: () => 'Dans ta partie, ce coup t’a coûté de l’évaluation. Le meilleur coup la garde.',
  drillDaily: c => `Défi du jour${c.rating ? `, classé ${c.rating}` : ''}. À toi.`,
  drillTheme: c => `${c.theme}${c.rating ? `, classé ${c.rating}` : ''}. À toi.`,
  drillGood: () => 'Correct. Coup suivant.',
  drillSolved: () => 'Résolu. +1 à ta série d’exercices.',
  drillWrong: () => 'Incorrect. Ce coup perd de l’évaluation ; il existe mieux.',
  drillHint: () => 'Indice : la pièce de départ est marquée.',
  drillShown: () => 'Solution affichée. Cet exercice reviendra plus tard.',
  trainEmpty: () => '0 exercice. Analyse une partie avec ton camp : chaque faute devient une position.',
  trainDone: () => '100 % à jour. Prochaine révision demain.',
};

const ALL: Record<CoachId, Phrases> = { charlotte: CHARLOTTE, yassir: YASSIR, henri: HENRI, william: WILLIAM };

export function say(id: CoachId, key: Key, c: Ctx = {}): string {
  return (ALL[id] ?? CHARLOTTE)[key](c);
}

/** Réglages de la synthèse vocale par coach (voix du navigateur, en français). */
export const VOICE: Record<CoachId, { pitch: number; rate: number }> = {
  charlotte: { pitch: 1.15, rate: 1 },
  yassir: { pitch: 0.95, rate: 1.1 },
  henri: { pitch: 0.8, rate: 0.92 },
  william: { pitch: 1, rate: 1.02 },
};

/** Lit un texte (balises retirées) avec la voix du coach. */
export function speak(id: CoachId, html: string): void {
  if (!('speechSynthesis' in window)) return;
  const text = html
    .replace(/<sup>e<\/sup>/g, 'e')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\*/g, '')
    .replace(/&nbsp;/g, ' ');
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR';
  const fr = speechSynthesis.getVoices().filter(v => v.lang.startsWith('fr'));
  if (fr.length) u.voice = fr.find(v => /google|natural|premium|enhanced/i.test(v.name)) ?? fr[0];
  Object.assign(u, VOICE[id]);
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

export function stopSpeaking(): void {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
