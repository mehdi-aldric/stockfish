import { QUALITY_INFO, type Quality } from '../chess/quality';
import { COACHES, type CoachId, coachFace } from './coaches';

export interface ShareData {
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  opening?: string;
  date?: string;
  acc: [number | null, number | null];
  elo: [number | null, number | null];
  /** Camp du joueur (mis en avant), ou null. */
  me: 'white' | 'black' | null;
  counts: Record<'white' | 'black', Record<Quality, number>>;
  coach: CoachId;
  quote: string;
}

const W = 1080;
const H = 1350;
const NAVY = '#0e2a47';
const SKY = '#45b1f5';
const SUN = '#ffb547';
const DISPLAY = 'Satoshi, "Plus Jakarta Sans", system-ui, sans-serif';
const BODY = '"Plus Jakarta Sans", system-ui, sans-serif';

const SHOWN: Quality[] = ['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'blunder'];

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, inner: number, points = 4): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 ? inner : r;
    const a = (Math.PI * i) / points - Math.PI / 2;
    ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  ctx.closePath();
}

/** Logo : carré bleu nuit arrondi, étoile ciel, point soleil. */
function logo(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  roundRect(ctx, x, y, s, s, s * 0.26);
  ctx.fillStyle = '#0a2039';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(134,191,234,0.45)';
  ctx.stroke();
  ctx.fillStyle = SKY;
  star(ctx, x + s / 2, y + s / 2, s * 0.32, s * 0.07);
  ctx.fill();
  ctx.fillStyle = '#eef6fd';
  star(ctx, x + s / 2, y + s / 2, s * 0.17, s * 0.04);
  ctx.fill();
  ctx.fillStyle = SUN;
  ctx.beginPath();
  ctx.arc(x + s * 0.73, y + s * 0.27, s * 0.05, 0, Math.PI * 2);
  ctx.fill();
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const keep = lines.slice(0, maxLines);
    keep[maxLines - 1] = fit(ctx, `${keep[maxLines - 1]} …`, max);
    return keep;
  }
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(r => {
    const im = new Image();
    im.onload = () => r(im);
    im.onerror = () => r(null);
    im.src = src;
  });
}

const accTxt = (a: number | null) => (a === null ? '–' : a.toFixed(1).replace('.', ','));

/** Dessine la carte du bilan (1080 × 1350, format portrait des réseaux sociaux). */
export async function drawShareCard(d: ShareData): Promise<HTMLCanvasElement> {
  await Promise.all([
    document.fonts.load(`900 40px Satoshi`),
    document.fonts.load(`700 40px Satoshi`),
    document.fonts.load(`600 40px "Plus Jakarta Sans"`),
  ]).catch(() => {});
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // Fond : bleu nuit, halo ciel en haut à droite
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#12355a');
  bg.addColorStop(1, '#081d33');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W - 120, 60, 0, W - 120, 60, 620);
  glow.addColorStop(0, 'rgba(69,177,245,0.45)');
  glow.addColorStop(1, 'rgba(69,177,245,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  // Damier discret en bas
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = '#ffffff';
  for (let r = 0; r < 3; r++) for (let f = 0; f < 14; f++) if ((r + f) % 2 === 0) ctx.fillRect(f * 80, H - 240 + r * 80, 80, 80);
  ctx.globalAlpha = 1;

  const P = 80;
  // En-tête
  logo(ctx, P, 72, 76);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 50px ${DISPLAY}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('Chessknova', P + 100, 112);
  ctx.font = `600 26px ${BODY}`;
  ctx.fillStyle = '#9fc0de';
  ctx.textAlign = 'right';
  ctx.fillText(d.date ?? '', W - P, 112);
  ctx.textAlign = 'left';

  // Ouverture
  let y = 230;
  ctx.font = `700 26px ${BODY}`;
  ctx.fillStyle = SKY;
  ctx.fillText(fit(ctx, (d.opening || 'Bilan de partie').toUpperCase(), W - 2 * P), P, y);

  // Joueurs + résultat
  y = 300;
  ctx.font = `900 44px ${DISPLAY}`;
  ctx.fillStyle = '#ffffff';
  const res = d.result.replace('1/2-1/2', '½-½');
  const resW = ctx.measureText(res).width;
  const colW = (W - 2 * P - resW - 60) / 2;
  const name = (n: string, elo?: string) => (elo && elo !== '?' ? `${n} (${elo})` : n);
  ctx.font = `800 34px ${BODY}`;
  ctx.fillText(fit(ctx, name(d.white, d.whiteElo), colW), P, y);
  ctx.textAlign = 'right';
  ctx.fillText(fit(ctx, name(d.black, d.blackElo), colW), W - P, y);
  ctx.textAlign = 'center';
  ctx.font = `900 44px ${DISPLAY}`;
  ctx.fillText(res, W / 2, y);
  ctx.textAlign = 'left';

  // Deux cartes de précision
  y = 370;
  const cw = (W - 2 * P - 30) / 2;
  const ch = 330;
  (['white', 'black'] as const).forEach((side, i) => {
    const x = P + i * (cw + 30);
    const me = d.me === side;
    roundRect(ctx, x, y, cw, ch, 40);
    ctx.fillStyle = me ? '#ffffff' : 'rgba(255,255,255,0.08)';
    ctx.fill();
    if (me) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = SKY;
      ctx.stroke();
    }
    const fg = me ? NAVY : '#ffffff';
    const sub = me ? '#4b6077' : '#9fc0de';
    // pastille du camp
    ctx.beginPath();
    ctx.arc(x + 52, y + 62, 14, 0, Math.PI * 2);
    ctx.fillStyle = side === 'white' ? '#ffffff' : '#0b1b2d';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = me ? '#c7d6e5' : '#6f8fae';
    ctx.stroke();
    ctx.font = `700 28px ${BODY}`;
    ctx.fillStyle = sub;
    ctx.fillText(fit(ctx, me ? 'Toi' : side === 'white' ? d.white : d.black, cw - 110), x + 80, y + 62);
    ctx.font = `900 150px ${DISPLAY}`;
    ctx.fillStyle = fg;
    ctx.fillText(accTxt(d.acc[i]), x + 36, y + 180);
    ctx.font = `600 28px ${BODY}`;
    ctx.fillStyle = sub;
    ctx.fillText('précision', x + 40, y + 262);
    const elo = d.elo[i];
    if (elo) {
      ctx.font = `700 24px ${BODY}`;
      ctx.fillStyle = me ? '#2c9de8' : SKY;
      ctx.textAlign = 'right';
      ctx.fillText(`Elo estimé ${elo}`, x + cw - 36, y + 262);
      ctx.textAlign = 'left';
    }
  });

  // Coups notables du joueur (ou des Blancs)
  y = 760;
  const side = d.me ?? 'white';
  const counts = d.counts[side];
  const n = SHOWN.length;
  const gw = (W - 2 * P) / n;
  SHOWN.forEach((q, i) => {
    const cx = P + gw * i + gw / 2;
    const info = QUALITY_INFO[q];
    ctx.beginPath();
    ctx.arc(cx, y, 40, 0, Math.PI * 2);
    ctx.fillStyle = info.color;
    ctx.globalAlpha = counts[q] ? 1 : 0.35;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    if (q === 'best') {
      star(ctx, cx, y, 22, 9, 5);
      ctx.fill();
    } else {
      ctx.font = `900 34px ${DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.fillText(info.symbol, cx, y + 2);
    }
    ctx.textAlign = 'center';
    ctx.font = `900 46px ${DISPLAY}`;
    ctx.fillText(String(counts[q]), cx, y + 84);
    ctx.font = `600 21px ${BODY}`;
    ctx.fillStyle = '#9fc0de';
    ctx.fillText(info.label, cx, y + 126);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  });

  // Bulle du coach
  y = 960;
  const coach = COACHES[d.coach];
  const quote = d.quote.replace(/<sup>e<\/sup>/g, 'e').replace(/<[^>]+>/g, '');
  ctx.font = `600 32px ${BODY}`;
  const lines = wrap(ctx, quote, W - 2 * P - 160, 3);
  const bh = 90 + lines.length * 44;
  roundRect(ctx, P + 120, y, W - 2 * P - 120, bh, 36);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fill();
  const face = await loadImage(coachFace(d.coach));
  if (face) ctx.drawImage(face, P - 10, y - 10, 120, 120);
  else {
    ctx.fillStyle = coach.color;
    ctx.font = `900 50px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText(coach.name[0], P + 48, y + 50);
    ctx.textAlign = 'left';
  }
  ctx.font = `700 24px ${BODY}`;
  ctx.fillStyle = '#9fc0de';
  ctx.fillText(`Coach ${coach.name}`, P + 156, y + 44);
  ctx.font = `600 32px ${BODY}`;
  ctx.fillStyle = '#ffffff';
  lines.forEach((l, i) => ctx.fillText(l, P + 156, y + 92 + i * 44));

  // Pied
  ctx.font = `700 26px ${BODY}`;
  ctx.fillStyle = '#9fc0de';
  ctx.textAlign = 'center';
  ctx.fillText('Revois tes parties avec un coach · Chessknova', W / 2, H - 70);
  return c;
}

/** Partage l'image (menu du téléphone) ou la télécharge. */
export async function shareCanvas(c: HTMLCanvasElement, filename: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('image');
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Mon bilan Chessknova' });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'downloaded';
}
