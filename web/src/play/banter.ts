import type { CoachId } from '../ui/coaches';

/**
 * Répliques des coachs pendant un match.
 * - Charlotte (400) : toujours positive, petites blagues.
 * - Yassir (800) : fan de foot, gentil mais taquin.
 * - William (1200) : chambreur, un peu d'ego, provocateur mais respectueux.
 * - Henri (1600) : relax, nonchalant, serein, un peu d'ego (vouvoie).
 */
export type BanterKey =
  | 'start'
  | 'neutral'
  | 'userGood'
  | 'userCapture'
  | 'userCheck'
  | 'userMistake'
  | 'userBlunder'
  | 'botCapture'
  | 'botCheck'
  | 'botCastle'
  | 'botBlunder'
  | 'botWinning'
  | 'botLosing'
  | 'takeback'
  | 'botWin'
  | 'userWin'
  | 'draw'
  | 'resign'
  | 'drawAccept'
  | 'drawDecline'
  | 'drawEarly'
  | 'drawTooSoon';

export interface BanterCtx {
  /** Coup du coach (SAN). */
  san?: string;
  /** Coup du joueur (SAN). */
  mine?: string;
}

type Line = string | ((c: BanterCtx) => string);

const LINES: Record<CoachId, Record<BanterKey, Line[]>> = {
  charlotte: {
    start: [
      'Coucou ! On joue pour s’amuser, d’accord ? Que le meilleur gagne… enfin, que les deux s’amusent !',
      'Je suis trop contente de jouer avec toi ! Promis, je ne mords pas, sauf les pions.',
      'Installe-toi bien. Moi, j’ai mon thé, je suis prête !',
    ],
    neutral: [
      'Joli coup, ça ! Je réfléchis… je réfléchis… voilà !',
      'Tu joues avec le sourire, ça se voit sur l’échiquier.',
      'J’adore cette partie, elle a une bonne énergie.',
      'Mes pièces disent bonjour aux tiennes.',
      'On est bien là, non ? Juste nous et 64 cases.',
      'Petit coup tranquille. Le calme, c’est une force !',
      'Tu sais quoi ? Tu progresses à chaque coup.',
      'Hop, à toi ! Prends ton temps, il fait beau sur l’échiquier.',
    ],
    userGood: [
      'Bravo ! Ça, c’est un coup de pro !',
      'Ooh, très bien vu. Je prends des notes !',
      'Superbe ! Ma tour en tremble encore.',
      'Tu m’impressionnes, vraiment. Continue comme ça !',
      'Excellent ! Si j’avais des confettis, je les lancerais.',
    ],
    userCapture: [
      'Oh, tu m’as pris une pièce ! Elle était jolie pourtant… mais bien joué !',
      'Miam, tu l’as mangée ! Bon appétit !',
      'Bien pris ! Je ne l’avais pas protégée, c’est un beau cadeau pour toi.',
      'Et hop, une pièce de plus pour ta collection !',
    ],
    userCheck: [
      'Échec ! Oh là là, mon roi a eu une petite frayeur.',
      'Mon roi dit : « Hé, doucement ! » Bien joué !',
      'Échec ! Tu as l’œil, toi.',
    ],
    userMistake: [
      'Hmm, il y avait peut-être plus fort… mais c’est comme ça qu’on apprend !',
      'Pas grave du tout ! Même les grands maîtres font ça le dimanche.',
      'Petit faux pas, mais l’important c’est de se relever. Allez !',
    ],
    userBlunder: [
      'Oups ! Je crois que je vais en profiter… désolée, je suis gentille mais pas tant que ça !',
      'Aïe, ta pièce était toute seule. On fera mieux au prochain coup, j’en suis sûre !',
      'Petite étourderie ! Ça arrive à tout le monde, même à moi. Surtout à moi !',
    ],
    botCapture: [
      (c: BanterCtx) => `${c.san} ! Je te l’emprunte… je ne la rendrai pas, mais je te l’emprunte.`,
      'Je prends ! Pardon, pardon, c’est le jeu !',
      'Hop ! Je la garde précieusement dans ma boîte à souvenirs.',
    ],
    botCheck: [
      'Échec ! Coucou petit roi, ne t’inquiète pas, ce n’est qu’un échec !',
      'Échec ! Je toque à la porte, gentiment.',
    ],
    botCastle: [
      'Je mets mon roi à l’abri. Il est frileux, le pauvre.',
      'Petit roque ! Mon roi part en vacances au chaud.',
    ],
    botBlunder: [
      'Oups ! Je crois que j’ai fait une bêtise… c’était un cadeau, tu peux le prendre !',
      'Oh non, j’étais dans la lune. Profite, c’est offert !',
      'Hihi, je t’ai laissé une petite surprise. À toi de la trouver !',
    ],
    botWinning: [
      'Je suis un peu devant, mais rien n’est fini ! Tu as plein de ressources.',
      'Ça tourne pour moi, mais je sens que tu vas te battre. J’adore ça !',
    ],
    botLosing: [
      'Tu joues vraiment bien ! Je suis en difficulté et je suis super fière de toi.',
      'Tu me mènes la vie dure ! Continue, tu es sur la bonne voie.',
      'Waouh, tu es en train de gagner. Je suis ta première fan !',
    ],
    takeback: [
      'Bien sûr, on reprend ! Ici, on a le droit de changer d’avis.',
      'Pas de souci, retour arrière ! Comme une gomme magique.',
    ],
    botWin: [
      'J’ai gagné, mais tu as super bien joué ! On en refait une ?',
      'Échec et mat… avec tout mon amour ! Tu vas me battre très vite, j’en suis sûre.',
    ],
    userWin: [
      'Bravo, bravo, bravo ! Tu m’as battue, je suis trop contente pour toi !',
      'Victoire ! Tu as mérité un gros câlin d’échecs. Prochaine étape : Yassir !',
    ],
    draw: [
      'Match nul ! Tout le monde a gagné un peu, c’est parfait.',
      'Égalité ! Comme deux bonnes copines.',
    ],
    resign: [
      'Tu abandonnes ? D’accord, mais tu reviens vite, hein ! Tu jouais bien.',
      'Pas grave ! Une partie de perdue, dix de retrouvées.',
    ],
    drawAccept: [
      'Nulle ? Avec plaisir ! On a toutes les deux bien joué, c’est parfait.',
      'D’accord pour la nulle ! Un partage tout doux, comme un goûter.',
    ],
    drawDecline: [
      'Oh, c’est gentil, mais j’ai envie de continuer encore un peu ! On s’amuse trop.',
      'Pas tout de suite ! Je crois que j’ai encore une petite chance… mais merci d’avoir proposé !',
    ],
    drawEarly: [
      'Déjà ? On vient à peine de commencer ! Jouons encore un peu, d’accord ?',
      'Hihi, il est trop tôt pour se serrer la main. Allez, encore quelques coups !',
    ],
    drawTooSoon: [
      'Tu viens déjà de me le proposer ! Laisse-moi réfléchir un peu, promis je ne fuis pas.',
      'Encore ? Tu as hâte, hein ! Jouons quelques coups, et on en reparle.',
    ],
  },

  yassir: {
    start: [
      'Coup d’envoi ! Je joue à domicile, attention.',
      'Allez, on lance le match. Moi je suis en 4-3-3, et toi ?',
      'Le stade est plein, l’arbitre est prêt. Montre-moi ce que tu vaux !',
    ],
    neutral: [
      'Je fais tourner le ballon au milieu de terrain…',
      'Tranquille, je construis depuis la défense.',
      'Pas mal ce coup. Mais pas assez pour me faire peur, hein.',
      'Je presse haut, prépare-toi.',
      'On est encore à 0-0 à la mi-temps, mais je sens le but venir.',
      'Petit une-deux avec mon cavalier, propre.',
      'T’as pensé à ce que je prépare ? Non ? Normal.',
      'Ça joue simple, ça joue bien. Comme moi.',
    ],
    userGood: [
      'Oh, joli geste technique ! Je l’avoue.',
      'Belle passe ! Bon, je fais semblant de ne pas être impressionné.',
      'Pas mal du tout, tu t’entraînes en cachette ?',
      'Bien joué. Mais t’emballe pas, le match dure 90 minutes.',
      'Propre. Presque digne d’un de mes coups.',
    ],
    userCapture: [
      'Hé ! Tu m’as volé le ballon. C’était faute, ça !',
      'Ok, tu récupères une pièce. Contre-attaque en approche…',
      'Tacle réussi, je reconnais. VAR ? Non ? Bon…',
      'Tu m’as pris une pièce, mais j’ai encore tout le banc.',
    ],
    userCheck: [
      'Échec ? Tu tires au but ! Mon gardien est là, t’inquiète.',
      'Oh, frappe cadrée ! Mais arrêtée.',
      'Échec… tu crois que c’est un penalty ça ?',
    ],
    userMistake: [
      'Hmm, ça c’est une passe en retrait risquée, mon ami.',
      'Tu viens de perdre le ballon au milieu de terrain, je dis ça je dis rien.',
      'Petite faute technique. Je note, je note.',
    ],
    userBlunder: [
      'Oh le CSC ! Merci pour le cadeau.',
      'Tu viens de laisser le but ouvert là… je fonce !',
      'Ça, c’est une boulette de gardien. Je vais pas me gêner !',
    ],
    botCapture: [
      'Interception ! Le ballon est pour moi.',
      (c: BanterCtx) => `${c.san}, et bim ! Récupération haute.`,
      'Je te la prends. Pressing à la Klopp, gratuit.',
    ],
    botCheck: [
      'Échec ! Frappe en lucarne, ton gardien a eu chaud !',
      'Échec ! Je suis dans ta surface, attention.',
    ],
    botCastle: [
      'Je verrouille la défense. Le bus est garé.',
      'Roque ! Mon roi passe en tribune, il regarde le spectacle.',
    ],
    botBlunder: [
      'Bon… ça, c’était une erreur d’arbitrage. Ça compte pas.',
      'Oups, j’ai glissé sur la pelouse. Ça arrive aux meilleurs !',
      'Ok, j’ai raté une passe facile. Fais pas comme si t’avais rien vu.',
    ],
    botWinning: [
      'Je mène au score, tranquille. Faut pas lâcher, hein, sinon c’est pas drôle.',
      'Ça sent la victoire à domicile ! Tu veux un temps mort ?',
    ],
    botLosing: [
      'Hmm, tu mènes. Mais j’ai déjà vu des remontadas, crois-moi.',
      'Ok ok, t’es en forme aujourd’hui. Je change de tactique.',
      'Tu mènes au score… profite, ça va pas durer !',
    ],
    takeback: [
      'Tu demandes la VAR ? Allez, accordé. Mais c’est la dernière !',
      'On rejoue l’action ? Ok, je suis fair-play.',
    ],
    botWin: [
      'Coup de sifflet final ! Victoire à domicile. Bien joué quand même, t’as mouillé le maillot.',
      'Mat ! Et le public se lève ! Revanche quand tu veux.',
    ],
    userWin: [
      'Bon… t’as gagné. Je reconnais. Mais je demande le match retour !',
      'Respect, t’as gagné à l’extérieur. Je retourne à l’entraînement.',
    ],
    draw: [
      'Match nul ! On se quitte bons amis, et on se revoit au match retour.',
      'Partage des points. Pas mal, pas mal.',
    ],
    resign: [
      'Tu quittes le terrain avant la fin ? Allez, reviens vite, on rejoue !',
      'Abandon ? T’as eu peur de ma remontée, avoue.',
    ],
    drawAccept: [
      'Ok, match nul ! On se serre la main comme à la fin d’un derby.',
      'Nulle acceptée. Partage des points, chacun rentre au vestiaire.',
    ],
    drawDecline: [
      'Nulle ? Non non, je joue pour la gagne, moi !',
      'Tu veux arrêter le match à la 70e ? Pas question, je sens le but venir.',
    ],
    drawEarly: [
      'On n’a même pas fini l’échauffement, et tu veux déjà le nul ?',
      'Le match vient de commencer ! Personne ne signe le nul au coup d’envoi.',
    ],
    drawTooSoon: [
      'Tu redemandes déjà ? L’arbitre a dit non, on joue !',
      'Ça fait deux fois en deux minutes. Allez, on joue au ballon.',
    ],
  },

  william: {
    start: [
      'Bon, je vais essayer de ne pas gagner trop vite. Promis.',
      'Tu sais que j’ai 1200 Elo, hein ? Bonne chance quand même.',
      'Prêt à prendre une leçon ? Gratuite, en plus.',
    ],
    neutral: [
      'Intéressant… enfin, pour quelqu’un de ton niveau.',
      'Je joue ça sans même réfléchir. Tu devrais essayer.',
      'Ton coup est correct. Le mien est meilleur, mais le tien est correct.',
      'Je vois déjà dix coups plus loin. Toi, tu vois le prochain ?',
      'Calme-toi, respire. Moi, je n’en ai pas besoin.',
      'C’est mignon ce que tu essaies de faire.',
      'Tu joues bien. Moi je joue mieux, mais tu joues bien.',
      'Classique. Prévisible, mais classique.',
    ],
    userGood: [
      'Pas mal. J’aurais joué pareil, évidemment.',
      'Ok, ça c’était bien. Je te l’accorde, juste celui-là.',
      'Tiens, tu as lu un livre récemment ?',
      'Joli. Tu as eu de la chance ou tu l’as vraiment vu ?',
      'Bon coup. Profite, ça ne va pas arriver souvent.',
    ],
    userCapture: [
      'Tu as pris ma pièce ? Je te l’ai laissée, c’est de la stratégie.',
      'Tiens, cadeau. Je suis généreux aujourd’hui.',
      'Une pièce de moins… je joue mieux avec moins, de toute façon.',
      'Bien pris. Je vérifie quand même si c’était voulu de ma part.',
    ],
    userCheck: [
      'Échec ? Mon roi n’a même pas sursauté.',
      'Joli échec. Ça ne mène nulle part, mais joli.',
      'Échec… tu veux une médaille ?',
    ],
    userMistake: [
      'Hmm. Tu es sûr de toi, là ? Moi, je suis sûr de moi.',
      'Ce coup-là, je l’aurais caché à mes amis.',
      'Imprécision. Je dis ça avec tout le respect que je te dois.',
    ],
    userBlunder: [
      'Merci ! C’est Noël avant l’heure ?',
      'Tu m’as offert ça ? Je ne vais pas refuser, ce serait impoli.',
      'Ouch. Je vais faire comme si je ne l’avais pas vu… non, je plaisante.',
    ],
    botCapture: [
      (c: BanterCtx) => `${c.san}. Je collectionne tes pièces, ça te dérange ?`,
      'Je prends. Évidemment.',
      'Une de moins pour toi. Tu les comptes, ou je le fais ?',
    ],
    botCheck: [
      'Échec. Tu sens la pression, là ?',
      'Échec. Je te laisse réfléchir… prends ton temps, tu en as besoin.',
    ],
    botCastle: [
      'Je roque. La sécurité d’abord, la démolition ensuite.',
      'Mon roi se met à l’aise. Il n’a rien à craindre de toi.',
    ],
    botBlunder: [
      'Je te laisse une chance. Par respect.',
      'C’était voulu. Si si. Un test, pour voir si tu suis.',
      'Erreur ? Non, sacrifice. Les génies sont incompris.',
    ],
    botWinning: [
      'Je mène. Surprise ? Pas pour moi.',
      'Ça se passe exactement comme prévu. Mon plan, je veux dire.',
    ],
    botLosing: [
      'Tu mènes… pour l’instant. J’aime bien quand c’est serré, ça fait de meilleures histoires.',
      'Ok, tu joues bien. Je commence à me concentrer.',
      'Tu me mets en difficulté. C’est rare, profites-en.',
    ],
    takeback: [
      'Tu reprends ? Bien sûr, je ne vais pas gagner sur une erreur. Je préfère gagner sur dix.',
      'Allez, reprends. Je suis grand seigneur.',
    ],
    botWin: [
      'Mat. Comme prévu. Mais tu as résisté, je le reconnais. Un peu.',
      'Victoire. Tu veux une revanche ? Moi je ne m’en lasse pas.',
    ],
    userWin: [
      'Bon. Tu as gagné. Je… respecte. Revanche, tout de suite.',
      'Bravo, sincèrement. Ça ne se reproduira pas, mais bravo.',
    ],
    draw: [
      'Nulle. Disons que je t’ai laissé partager les points.',
      'Match nul. Tu peux le raconter à tes amis, c’est déjà pas mal.',
    ],
    resign: [
      'Tu abandonnes ? Sage décision. Respect quand même.',
      'Abandon accepté. Tu as eu raison, je t’assure.',
    ],
    drawAccept: [
      'Bon… nulle. Considère ça comme un cadeau de ma part.',
      'J’accepte. Tu peux dire à tout le monde que tu as fait nulle contre moi, ça va te faire de la pub.',
    ],
    drawDecline: [
      'Nulle ? Avec moi ? Non merci, je joue pour gagner.',
      'Refusé. Je ne fais pas nulle quand je suis mieux. Et je suis toujours mieux.',
    ],
    drawEarly: [
      'Déjà ? Tu as peur ou quoi ? On vient de commencer.',
      'Une nulle à ce stade, c’est avouer que tu as peur. Joue, on verra.',
    ],
    drawTooSoon: [
      'Tu insistes ? La réponse ne va pas changer en deux coups.',
      'Encore ? J’admire la persévérance. Toujours non.',
    ],
  },

  henri: {
    start: [
      'Bonjour. Installez-vous, rien ne presse.',
      'Une partie ? Avec plaisir. Je ne vais pas forcer, ne vous inquiétez pas.',
      'Prenez les choses calmement. Moi, c’est ce que je fais toujours.',
    ],
    neutral: [
      'Hmm. Oui. Pourquoi pas.',
      'Je joue ceci. Simplement.',
      'Les échecs, c’est comme le café : ça ne se presse pas.',
      'Tout va bien. Pour moi, en tout cas.',
      'Je regarde, je joue. Rien de compliqué.',
      'Vous avez un plan ? J’en ai un. Mais rien ne presse.',
      'Tranquille. La position parle d’elle-même.',
      'Je vous laisse venir.',
    ],
    userGood: [
      'Tiens. C’est un bon coup, ça.',
      'Bien joué. J’apprécie, sincèrement.',
      'Voilà qui est élégant. Vous m’intéressez.',
      'Joli. Je l’avais vu, mais joli.',
      'Hmm, pas mal. Pas mal du tout.',
    ],
    userCapture: [
      'Prenez, prenez. J’en ai d’autres.',
      'Bien. Une pièce, ça ne fait pas une partie.',
      'Vous l’avez prise. C’est de bonne guerre.',
      'Ah. Je vous l’ai laissée, d’une certaine façon.',
    ],
    userCheck: [
      'Échec. Bien. Mon roi a l’habitude.',
      'Un échec. Je prends note, sans m’affoler.',
      'Échec… ça ne m’empêchera pas de finir mon café.',
    ],
    userMistake: [
      'Hmm. J’aurais peut-être réfléchi un peu plus, à votre place.',
      'Ce n’est pas le meilleur, mais ce n’est pas un drame.',
      'Vous allez trop vite. Les échecs se jouent lentement.',
    ],
    userBlunder: [
      'Ah. Merci, j’imagine.',
      'Oh. Je vais prendre ça, si vous le permettez.',
      'Une petite inattention. Ça arrive. Surtout contre moi.',
    ],
    botCapture: [
      (c: BanterCtx) => `${c.san}. Sans forcer.`,
      'Je prends. Calmement.',
      'Une pièce de plus. C’était dans l’ordre des choses.',
    ],
    botCheck: [
      'Échec. Rien de méchant. Enfin, pour l’instant.',
      'Échec. Prenez votre temps pour répondre.',
    ],
    botCastle: [
      'Je roque. Le roi aime son confort, comme moi.',
      'Petit roque. Mon roi s’installe dans son fauteuil.',
    ],
    botBlunder: [
      'Hmm. Celui-là, je l’ai joué un peu vite. Ça arrive.',
      'Ah. J’étais ailleurs. Profitez-en, ce n’est pas fréquent.',
      'Bon. Même les sages se trompent. Rarement.',
    ],
    botWinning: [
      'La position est confortable. Pour moi, j’entends.',
      'Tout se déroule tranquillement. Comme d’habitude.',
    ],
    botLosing: [
      'Vous jouez bien. Ça ne m’inquiète pas. Enfin… un peu.',
      'Intéressant. Vous êtes devant. Je vais devoir me réveiller.',
      'Hmm. Il va falloir que je me redresse dans ma chaise.',
    ],
    takeback: [
      'Reprenez, je vous en prie. On n’est pas pressés.',
      'Bien sûr. Les meilleurs coups méritent une seconde chance.',
    ],
    botWin: [
      'Mat. C’était une partie agréable. Revenez quand vous voulez.',
      'Voilà. Sans forcer, comme d’habitude. Mais vous avez bien joué.',
    ],
    userWin: [
      'Bravo. Vraiment. Je ne m’y attendais pas… ou si, un peu.',
      'Vous m’avez battu. Chapeau bas. Je retourne à mon café.',
    ],
    draw: [
      'Partie nulle. Équitable. J’aime bien ce genre de fin.',
      'Nulle. On a tous les deux bien joué. Moi un peu plus, mais bon.',
    ],
    resign: [
      'Vous abandonnez ? C’était sage. On en refait une, tranquillement ?',
      'Très bien. La prochaine sera la bonne, peut-être.',
    ],
    drawAccept: [
      'Nulle. Volontiers. Une partie équilibrée, c’est agréable aussi.',
      'J’accepte. Sans regret. On a bien joué, tous les deux.',
    ],
    drawDecline: [
      'Merci, mais non. Je préfère continuer, tranquillement.',
      'Non, pas encore. Il reste des choses à jouer, à mon avis.',
    ],
    drawEarly: [
      'Si tôt ? Prenons notre temps. Rien ne presse.',
      'Il est un peu tôt pour en parler. Jouons d’abord.',
    ],
    drawTooSoon: [
      'Vous venez de me le demander. Laissez passer quelques coups.',
      'Toujours la même réponse. Ce n’est pas grave, on continue.',
    ],
  },
};

const recent = new Map<string, number[]>();

/** Réplique au hasard, en évitant les dernières déjà dites dans la même catégorie. */
export function banter(id: CoachId, key: BanterKey, ctx: BanterCtx = {}, rnd: () => number = Math.random): string {
  const list = LINES[id][key];
  const k = `${id}:${key}`;
  const used = recent.get(k) ?? [];
  const free = list.map((_, i) => i).filter(i => !used.includes(i));
  const i = free[Math.floor(rnd() * free.length)];
  used.push(i);
  while (used.length > Math.min(3, list.length - 1)) used.shift();
  recent.set(k, used);
  const l = list[i];
  return typeof l === 'function' ? l(ctx) : l;
}

export interface TurnFacts {
  /** Perte du joueur sur son dernier coup (cp, connue ou non). */
  userLoss: number | null;
  /** Perte du coach sur son coup par rapport à son meilleur coup. */
  botLoss: number;
  /** Évaluation après le coup du coach, de son point de vue. */
  botEval: number;
  userCapture: boolean;
  userCheck: boolean;
  botCapture: boolean;
  botCheck: boolean;
  botCastle: boolean;
}

/** Quelle réplique pour ce tour ? (une par coup du coach) */
export function turnKey(f: TurnFacts, rnd: () => number = Math.random): BanterKey {
  if (f.userLoss !== null && f.userLoss >= 300) return 'userBlunder';
  if (f.botLoss >= 250) return 'botBlunder';
  if (f.botCheck) return 'botCheck';
  if (f.userLoss !== null && f.userLoss >= 120) return 'userMistake';
  if (f.userCheck) return 'userCheck';
  if (f.userCapture) return 'userCapture';
  if (f.botCapture) return 'botCapture';
  if (f.botCastle) return 'botCastle';
  const r = rnd();
  if (f.botEval >= 300 && r < 0.4) return 'botWinning';
  if (f.botEval <= -300 && r < 0.5) return 'botLosing';
  if (f.userLoss !== null && f.userLoss <= 20 && r < 0.55) return 'userGood';
  return 'neutral';
}
