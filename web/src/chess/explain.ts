import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { type Score } from '../engine/uci';
import { type Lang, localizeSan, parseUci } from './notation';
import { type Quality } from './quality';

/**
 * Explication d'un coup en français, à partir des lignes du moteur.
 * Tout est calculé sur l'appareil, sans IA extérieure : on rejoue les lignes
 * du moteur et on y repère des motifs (pièce en prise, fourchette, clouage,
 * mat, gain de matériel…). Le texte peut contenir des coups entre ** **.
 */
export interface Explanation {
  /** Phrase d'accroche, ex. « **Cf3** est le meilleur coup ». */
  title: string;
  /** Une à trois phrases d'explication. */
  lines: string[];
  /** Motifs repérés, affichés en étiquettes. */
  tags: string[];
  /** Meilleure suite depuis la position d'avant le coup (si le coup joué n'est pas le meilleur). */
  bestLine?: string[];
  /** Suite après le coup joué (réfutation pour une faute, idée pour un bon coup). */
  afterLine?: string[];
}

export interface ExplainInput {
  fenBefore: string;
  uci: string;
  quality: Quality;
  /** Scores du point de vue des Blancs. */
  before: Score;
  after: Score;
  /** Ligne du moteur depuis la position d'avant (premier coup = meilleur coup). */
  bestPv: string[];
  /** Ligne du moteur après le coup joué (premier coup = meilleure réponse adverse). */
  afterPv: string[];
  lang?: Lang;
  /** Nom de l'ouverture, pour les coups théoriques. */
  opening?: string;
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME: Record<PieceSymbol, string> = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const FEM = (t: PieceSymbol) => t === 'r' || t === 'q';
/** « le cavalier », « la tour ». */
const the = (t: PieceSymbol) => (FEM(t) ? 'la ' : 'le ') + NAME[t];

/** Gain de matériel en mots : « un pion », « une pièce », « la qualité », « la dame »… */
function materialWords(n: number, pieces: PieceSymbol[]): string {
  const has = (t: PieceSymbol) => pieces.includes(t);
  if (has('q') && n >= 8) return 'la dame';
  if (has('q') && n >= 4) return 'la dame contre une pièce';
  if (has('r') && n === 2) return 'la qualité';
  if (has('r') && n === 5) return 'une tour';
  return (
    { 1: 'un pion', 2: 'deux pions', 3: 'une pièce', 4: 'une pièce et un pion', 5: 'une pièce et deux pions', 6: 'deux pièces' }[n] ??
    'beaucoup de matériel'
  );
}

function safeMove(c: Chess, uci: string): Move | null {
  const m = parseUci(uci);
  if (!m) return null;
  try {
    return c.move(m);
  } catch {
    return null;
  }
}

function material(c: Chess, color: 'w' | 'b'): number {
  let s = 0;
  for (const row of c.board()) for (const p of row) if (p && p.color === color) s += VALUE[p.type];
  return s;
}

interface LineRun {
  sans: string[];
  moves: Move[];
  /** Matériel gagné (positif) ou perdu, du point de vue de `pov`, en fin de ligne. */
  swing: number;
  gained: PieceSymbol[];
  lost: PieceSymbol[];
  mate: boolean;
  endFen: string;
}

/**
 * Rejoue une ligne et mesure le matériel gagné. On s'arrête après `max` demi-
 * coups, mais on prolonge tant que des prises s'enchaînent (fin d'échange).
 */
function runLine(fen: string, pv: string[], pov: 'w' | 'b', max = 4): LineRun {
  const c = new Chess(fen);
  const opp = pov === 'w' ? 'b' : 'w';
  const start = material(c, pov) - material(c, opp);
  const out: LineRun = { sans: [], moves: [], swing: 0, gained: [], lost: [], mate: false, endFen: fen };
  let best = { swing: 0, n: 0 };
  for (let i = 0; i < pv.length && i < Math.max(max + 4, 12); i++) {
    const m = safeMove(c, pv[i]);
    if (!m) break;
    out.sans.push(m.san);
    out.moves.push(m);
    if (m.captured) (m.color === pov ? out.gained : out.lost).push(m.captured);
    if (c.isCheckmate()) {
      out.mate = true;
      best = { swing: material(c, pov) - material(c, opp) - start, n: i + 1 };
      break;
    }
    // Position calme (pas de prise au coup suivant) : on peut s'arrêter.
    const next = pv[i + 1] ? parseUci(pv[i + 1]) : null;
    const nextCaptures = !!next && !!c.get(next.to as Square);
    if (i + 1 >= max && !nextCaptures && !m.captured && !c.isCheck()) {
      best = { swing: material(c, pov) - material(c, opp) - start, n: i + 1 };
      break;
    }
    best = { swing: material(c, pov) - material(c, opp) - start, n: i + 1 };
  }
  out.swing = best.swing;
  out.sans = out.sans.slice(0, best.n);
  out.moves = out.moves.slice(0, best.n);
  out.endFen = c.fen();
  return out;
}

/** Cases attaquées par la pièce posée sur `sq` (sans tenir compte des clouages). */
function attacksFrom(c: Chess, sq: Square): Square[] {
  const p = c.get(sq);
  if (!p) return [];
  const out: Square[] = [];
  for (const f of 'abcdefgh')
    for (let r = 1; r <= 8; r++) {
      const t = `${f}${r}` as Square;
      if (t !== sq && c.attackers(t, p.color).includes(sq)) out.push(t);
    }
  return out;
}

/** La pièce en `sq` est-elle en prise (pas défendue, ou attaquée par moins cher) ? */
function isHanging(c: Chess, sq: Square): boolean {
  const p = c.get(sq);
  if (!p || p.type === 'k') return false;
  const them = p.color === 'w' ? 'b' : 'w';
  const att = c.attackers(sq, them);
  if (!att.length) return false;
  if (!c.attackers(sq, p.color).length) return true;
  const cheapest = Math.min(...att.map(s => VALUE[c.get(s)!.type] || 100));
  return cheapest < VALUE[p.type];
}

/** Pièces adverses visées par une fourchette de la pièce en `sq` (≥ 2 cibles intéressantes). */
function forkTargets(c: Chess, sq: Square): PieceSymbol[] {
  const p = c.get(sq);
  if (!p) return [];
  // Une pièce qui peut être prise gratuitement ne fait pas vraiment fourchette.
  if (isHanging(c, sq)) return [];
  const targets: PieceSymbol[] = [];
  for (const t of attacksFrom(c, sq)) {
    const q = c.get(t);
    if (!q || q.color === p.color) continue;
    if (q.type === 'p') continue;
    if (q.type === 'k' || VALUE[q.type] > VALUE[p.type] || !c.attackers(t, q.color).length) targets.push(q.type);
  }
  return targets.length >= 2 ? targets : [];
}

const DIRS: Record<'r' | 'b', Array<[number, number]>> = {
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
};

/** Clouage par la pièce à longue portée en `sq` : [pièce clouée, pièce derrière]. */
function pinBy(c: Chess, sq: Square): [PieceSymbol, PieceSymbol] | null {
  const p = c.get(sq);
  if (!p || !'rbq'.includes(p.type)) return null;
  const dirs = p.type === 'q' ? [...DIRS.r, ...DIRS.b] : DIRS[p.type as 'r' | 'b'];
  const f0 = sq.charCodeAt(0) - 97;
  const r0 = Number(sq[1]) - 1;
  for (const [df, dr] of dirs) {
    const hit: Array<{ type: PieceSymbol; color: string }> = [];
    for (let f = f0 + df, r = r0 + dr; f >= 0 && f < 8 && r >= 0 && r < 8 && hit.length < 2; f += df, r += dr) {
      const q = c.get(`${String.fromCharCode(97 + f)}${r + 1}` as Square);
      if (q) hit.push(q);
    }
    if (hit.length === 2 && hit[0].color !== p.color && hit[1].color !== p.color) {
      const [pinned, behind] = hit;
      const worth = (t: PieceSymbol) => (t === 'k' ? 100 : VALUE[t]);
      if (pinned.type !== 'k' && pinned.type !== 'p' && worth(behind.type) > worth(pinned.type) && worth(pinned.type) < 100)
        return [pinned.type, behind.type];
    }
  }
  return null;
}

interface Threat {
  san: string;
  from: Square;
  to: Square;
  captured: PieceSymbol;
  gain: number;
}

/** Prises gagnantes que `color` pourrait jouer s'il avait le trait (de la plus forte à la plus faible). */
function threatsOf(fen: string, color: 'w' | 'b'): Threat[] {
  const parts = fen.split(' ');
  parts[1] = color;
  parts[3] = '-';
  let c: Chess;
  try {
    c = new Chess(parts.join(' '));
  } catch {
    return [];
  }
  if (c.isCheck()) return [];
  const out: Threat[] = [];
  for (const m of c.moves({ verbose: true })) {
    if (!m.captured || m.captured === 'k') continue;
    const defended = c.attackers(m.to as Square, color === 'w' ? 'b' : 'w').length > 0;
    const gain = defended ? VALUE[m.captured] - VALUE[m.piece] : VALUE[m.captured];
    if (gain >= 2) out.push({ san: m.san, from: m.from as Square, to: m.to as Square, captured: m.captured, gain });
  }
  return out.sort((x, y) => y.gain - x.gain);
}

/** Menace apparue avec le coup (qui n'existait pas avant). */
function newThreat(fenBefore: string, fenAfter: string, color: 'w' | 'b'): Threat | null {
  const old = new Set(threatsOf(fenBefore, color).map(t => t.to));
  return threatsOf(fenAfter, color).find(t => !old.has(t.to)) ?? null;
}

/** Une ligne en SAN gras, coupée à `n` demi-coups. */
function sanLine(fen: string, pv: string[], n: number, lang: Lang): string {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of pv.slice(0, n)) {
    const m = safeMove(c, u);
    if (!m) break;
    out.push(B(m.san, lang));
  }
  return out.join(' ');
}

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

const B = (san: string, lang: Lang) => `**${localizeSan(san, lang)}**`;

/** Score du point de vue du joueur `pov`. */
function povScore(s: Score, pov: 'w' | 'b'): Score {
  return pov === 'w' ? s : { type: s.type, value: -s.value };
}

/** Description de la position pour le joueur : « la partie est équilibrée »… */
function standing(s: Score): string {
  if (s.type === 'mate') return s.value > 0 ? `un mat en ${s.value} est forcé` : `l'adversaire a un mat en ${-s.value}`;
  const v = s.value;
  if (v >= 300) return 'la position est gagnante';
  if (v >= 150) return 'vous gardez un net avantage';
  if (v >= 50) return 'vous gardez un léger avantage';
  if (v > -50) return 'la partie reste équilibrée';
  if (v > -150) return "l'adversaire prend un léger avantage";
  if (v > -300) return "l'adversaire prend un net avantage";
  return "l'adversaire est gagnant";
}

/** Score lisible : « +1,4 », « M3 ». */
export function fmtScore(s: Score): string {
  if (s.type === 'mate') return `M${Math.abs(s.value)}`;
  const v = s.value / 100;
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1).replace('.', ',');
}


/**
 * Ce que fait un coup, en quelques mots (pour le coup joué ou le meilleur
 * coup). `result` : évaluation après ce coup, du point de vue du joueur, pour
 * ne pas annoncer un gain de matériel que la suite rend aussitôt.
 */
function motifsOf(
  fenBefore: string,
  pv: string[],
  result: Score,
  lang: Lang,
): { text: string; tags: string[] } | null {
  const c = new Chess(fenBefore);
  const m = safeMove(c, pv[0]);
  if (!m) return null;
  const me = m.color;
  const tags: string[] = [];
  if (c.isCheckmate()) return { text: 'Échec et mat !', tags: ['Mat'] };
  if (result.type === 'mate' && result.value > 0) {
    const n = result.value;
    return { text: `Force le mat en ${n} : ${sanLine(fenBefore, pv, 2 * n - 1, lang)}.`, tags: [`Mat en ${n}`] };
  }
  const line = runLine(fenBefore, pv, me, 4);
  const bits: string[] = [];
  if (m.isKingsideCastle() || m.isQueensideCastle()) bits.push("met le roi à l'abri et relie les tours");
  if (m.promotion) bits.push(`promeut le pion en ${NAME[m.promotion]}`);
  const fork = forkTargets(c, m.to as Square);
  if (fork.length) {
    tags.push('Fourchette');
    const names = fork.map(t => the(t));
    bits.push(`fourchette : ${the(m.promotion ?? m.piece)} attaque à la fois ${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`);
  }
  const pin = fork.length ? null : pinBy(c, m.to as Square);
  if (pin) {
    tags.push('Clouage');
    bits.push(`cloue ${the(pin[0])} devant ${the(pin[1])}`);
  }
  if (!bits.length) {
    if (m.captured) bits.push(c.isCheck() ? `prend ${the(m.captured)} avec échec` : `prend ${the(m.captured)}`);
    else if (c.isCheck()) bits.push('donne échec');
  }
  // Matériel gagné au bout de la suite, si l'évaluation le confirme.
  const cp = result.type === 'cp' ? result.value : 0;
  const net = line.swing - (m.captured ? VALUE[m.captured] : 0);
  if (line.swing >= 1 && net >= 1 && (line.swing >= 2 || cp >= 80)) {
    tags.push('Gain de matériel');
    bits.push(`gagne ${materialWords(line.swing, [...line.gained])} : ${line.sans.slice(0, 5).map(s => B(s, lang)).join(' ')}`);
  }
  if (!bits.length) {
    const th = newThreat(fenBefore, c.fen(), me);
    if (th) {
      tags.push('Menace');
      bits.push(`menace ${B(th.san, lang)}, qui gagnerait ${the(th.captured)}`);
    }
  }
  if (!bits.length) {
    const before = new Chess(fenBefore);
    if (isHanging(before, m.from as Square) && !isHanging(c, m.to as Square)) bits.push(`met ${the(m.piece)} à l'abri`);
    else {
      // Défend une pièce qui était menacée.
      const them = me === 'w' ? 'b' : 'w';
      const was = threatsOf(fenBefore, them);
      const now = new Set(threatsOf(c.fen(), them).map(t => t.to));
      const saved = was.find(t => !now.has(t.to) && t.to !== m.from);
      if (saved) bits.push(`protège ${the(saved.captured)} en ${saved.to}`);
    }
  }
  if (!bits.length) {
    const fullmove = Number(fenBefore.split(' ')[5]) || 1;
    const backRank = me === 'w' ? '1' : '8';
    if (fullmove <= 12 && (m.piece === 'n' || m.piece === 'b') && m.from[1] === backRank) bits.push(`développe ${the(m.piece)}`);
    else if (fullmove <= 10 && m.piece === 'p' && 'de'.includes(m.to[0]) && '45'.includes(m.to[1])) bits.push('occupe le centre');
    else if (m.piece === 'p' && (m.to[1] === (me === 'w' ? '7' : '2'))) bits.push('pousse le pion tout près de la promotion');
  }
  if (!bits.length) return null;
  return { text: cap(bits.join(' ; ')) + '.', tags };
}

/** Explique un coup classé. */
export function explainMove(i: ExplainInput): Explanation | null {
  const lang = i.lang ?? 'fr';
  const me = new Chess(i.fenBefore).turn();
  const them = me === 'w' ? 'b' : 'w';
  const played = safeMove(new Chess(i.fenBefore), i.uci);
  if (!played) return null;
  const afterC = new Chess(i.fenBefore);
  afterC.move(played.san);
  const fenAfter = afterC.fen();
  const san = B(played.san, lang);
  const bestUci = i.bestPv[0];
  const isBest = bestUci === i.uci;
  const bestSan = bestUci && !isBest ? safeMove(new Chess(i.fenBefore), bestUci)?.san : undefined;
  const b = povScore(i.before, me);
  const aft = povScore(i.after, me);
  const tags: string[] = [];
  const lines: string[] = [];
  const out: Explanation = { title: '', lines, tags };
  if (i.afterPv.length) out.afterLine = i.afterPv.slice(0, 10);
  if (bestSan) out.bestLine = i.bestPv.slice(0, 10);

  const playedMotif = motifsOf(i.fenBefore, [i.uci, ...i.afterPv], aft, lang);
  // L'évaluation du meilleur coup est celle de la position de départ.
  const bestMotif = bestSan ? motifsOf(i.fenBefore, i.bestPv, b, lang) : null;
  const addTags = (t: string[]) => t.forEach(x => !tags.includes(x) && tags.push(x));

  switch (i.quality) {
    case 'book':
      out.title = `${san} est un coup théorique`;
      lines.push(i.opening ? `On reste dans la théorie : ${i.opening}.` : 'Un coup connu de la théorie des ouvertures.');
      if (playedMotif) lines.push(playedMotif.text);
      break;
    case 'brilliant': {
      out.title = `${san} est un coup brillant !`;
      tags.push('Sacrifice');
      const reply = i.afterPv[0] ? safeMove(new Chess(fenAfter), i.afterPv[0]) : null;
      lines.push(
        `Sacrifie ${the(played.promotion ?? played.piece)}${
          reply?.captured ? ` : si ${B(reply.san, lang)}, la suite le justifie` : ', et l\'adversaire ne peut pas le prendre sans dommage'
        }.`,
      );
      lines.push(`Suite : ${sanLine(i.fenBefore, [i.uci, ...i.afterPv], 7, lang)} ; ${standing(aft)}.`);
      break;
    }
    case 'great':
      out.title = `${san} est un excellent coup !`;
      lines.push(playedMotif?.text ?? 'Le coup juste dans une position délicate.');
      lines.push(`Le seul coup qui fonctionne : avec lui, ${standing(aft)}.`);
      break;
    case 'best':
    case 'excellent':
    case 'good':
      out.title =
        i.quality === 'best' ? `${san} est le meilleur coup` : i.quality === 'excellent' ? `${san} est très bien` : `${san} est un bon coup`;
      if (playedMotif) lines.push(playedMotif.text);
      if (i.quality !== 'best' && bestSan)
        lines.push(`${B(bestSan, lang)} était un peu plus précis${bestMotif ? ` : ${bestMotif.text[0].toLowerCase()}${bestMotif.text.slice(1)}` : '.'}`);
      else lines.push(`${cap(standing(aft))}.`);
      break;
    default: {
      const word = { inaccuracy: 'une imprécision', mistake: 'une erreur', blunder: 'une gaffe', miss: 'un coup manqué' }[i.quality];
      out.title = `${san} est ${word}`;
      const reply = i.afterPv[0] ? safeMove(new Chess(fenAfter), i.afterPv[0]) : null;
      // Matériel perdu sur toute la suite (coup joué compris : un échange n'est pas une perte).
      const run = runLine(i.fenBefore, [i.uci, ...i.afterPv], me, 5);
      const mateAgainst = aft.type === 'mate' && aft.value < 0;
      const mateMissed = b.type === 'mate' && b.value > 0 && !(aft.type === 'mate' && aft.value > 0);
      if (mateAgainst) {
        const n = -aft.value;
        tags.push(`Mat en ${n}`);
        lines.push(`Permet un mat en ${n} : ${sanLine(fenAfter, i.afterPv, 2 * n - 1, lang)}.`);
      } else if (mateMissed) {
        tags.push('Mat manqué');
        lines.push(`Laisse passer un mat en ${b.value} : ${sanLine(i.fenBefore, i.bestPv, 2 * b.value - 1, lang)}.`);
      } else if (i.quality === 'miss') {
        tags.push('Occasion manquée');
        lines.push("L'adversaire venait de faire une faute, mais ce coup ne la punit pas.");
      } else if (run.swing <= -1 && reply) {
        const lost = materialWords(-run.swing, [...run.lost]);
        const rc = new Chess(fenAfter);
        rc.move(reply.san);
        const fork = forkTargets(rc, reply.to as Square);
        const pin = fork.length ? null : pinBy(rc, reply.to as Square);
        if (reply.captured && reply.to === played.to && isHanging(afterC, played.to as Square)) {
          tags.push('Pièce en prise');
          lines.push(`${cap(the(played.promotion ?? played.piece))} n'est pas en sécurité en ${played.to} : ${B(reply.san, lang)}.`);
        } else if (fork.length) {
          tags.push('Fourchette');
          lines.push(`${B(reply.san, lang)} fait une fourchette sur ${fork.map(t => the(t)).join(' et ')}.`);
        } else if (pin) {
          tags.push('Clouage');
          lines.push(`${B(reply.san, lang)} cloue ${the(pin[0])} devant ${the(pin[1])}.`);
        } else if (reply.captured && isHanging(afterC, reply.to as Square)) {
          tags.push('Pièce en prise');
          lines.push(`Laisse ${the(reply.captured)} en ${reply.to} sans défense suffisante : ${B(reply.san, lang)}.`);
        } else {
          const th = threatsOf(rc.fen(), them)[0];
          lines.push(th ? `${B(reply.san, lang)} menace ${the(th.captured)} en ${th.to}.` : `L'adversaire répond ${B(reply.san, lang)}.`);
        }
        tags.push('Perte de matériel');
        lines.push(`Vous perdez ${lost} : ${sanLine(fenAfter, i.afterPv, 5, lang)}.`);
      } else if (reply) {
        // Pas de perte de matériel immédiate : menace, initiative ou position.
        const rc = new Chess(fenAfter);
        rc.move(reply.san);
        const th = newThreat(fenAfter, rc.fen(), them);
        const stillGood = (aft.type === 'mate' && aft.value > 0) || (aft.type === 'cp' && aft.value >= 150);
        const where = stillGood ? "vous gardez l'avantage, mais vous en laissez filer une partie" : standing(aft);
        lines.push(
          th
            ? `${B(reply.san, lang)} attaque ${the(th.captured)} en ${th.to} ; ${where}.`
            : `Après ${B(reply.san, lang)}, ${where}.`,
        );
      }
      if (bestSan) lines.push(`Mieux : ${B(bestSan, lang)}${bestMotif ? `. ${bestMotif.text}` : `, et ${standing(b)}.`}`);
      if (bestMotif && !mateMissed)
        addTags(bestMotif.tags.filter(t => t !== 'Mat').map(t => `${t} manqué${FEM_TAG.has(t) ? 'e' : ''}`));
      break;
    }
  }
  if (playedMotif && !['inaccuracy', 'mistake', 'blunder', 'miss'].includes(i.quality)) addTags(playedMotif.tags);
  return out;
}

const FEM_TAG = new Set(['Fourchette', 'Menace']);

export const __test = { runLine, forkTargets, pinBy, threatsOf, isHanging, materialWords };
