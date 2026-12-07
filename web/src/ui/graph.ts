import { QUALITY_INFO, type Quality } from '../chess/quality';

export interface GraphPoint {
  id: number;
  /** Chances de gain des Blancs dans [-1, 1], ou null si pas encore évalué. */
  wc: number | null;
  quality?: Quality;
}

const W = 1000;
const H = 100;

/**
 * Courbe d'évaluation de la partie (SVG). Le blanc au-dessus de la ligne
 * médiane = avantage aux Blancs. Les erreurs et gaffes sont marquées.
 */
export function graphSvg(points: GraphPoint[], currentId: number): string {
  const n = points.length;
  if (n < 2) return '';
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (wc: number) => H / 2 - (wc * H) / 2;
  // Les positions non évaluées reprennent la valeur précédente.
  let last = 0;
  const vals = points.map(p => (p.wc === null ? last : (last = p.wc)));
  const line = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const area = `M0,${H / 2}L${line.slice(1)}L${W},${H / 2}Z`;
  const cur = points.findIndex(p => p.id === currentId);
  const marks = points
    .map((p, i) =>
      p.quality === 'blunder' || p.quality === 'mistake' || p.quality === 'brilliant'
        ? `<span class="g-mark" style="left:${(x(i) / W) * 100}%;top:${y(vals[i])}%;background:${QUALITY_INFO[p.quality].color}"></span>`
        : '',
    )
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="graph-svg" aria-hidden="true">
    <defs>
      <clipPath id="g-top"><rect width="${W}" height="${H / 2}"/></clipPath>
      <clipPath id="g-bot"><rect y="${H / 2}" width="${W}" height="${H / 2}"/></clipPath>
    </defs>
    <path d="${area}" class="g-white" clip-path="url(#g-top)"/>
    <path d="${area}" class="g-black" clip-path="url(#g-bot)"/>
    <path d="${line}" class="g-line" vector-effect="non-scaling-stroke"/>
    <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="g-mid" vector-effect="non-scaling-stroke"/>
    ${cur >= 0 ? `<line x1="${x(cur)}" x2="${x(cur)}" y1="0" y2="${H}" class="g-cur" vector-effect="non-scaling-stroke"/>` : ''}
  </svg>${marks}`;
}

/** Index du point le plus proche d'une position horizontale (0–1). */
export function pointAt(fraction: number, n: number): number {
  return Math.max(0, Math.min(n - 1, Math.round(fraction * (n - 1))));
}
