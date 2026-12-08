/** Petits outils d'animation (désactivés si l'appareil demande moins d'animations). */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const running = new WeakMap<Element, number>();

/** Fait défiler un nombre affiché de `from` à `to`. */
export function tween(el: HTMLElement, from: number, to: number, fmt: (v: number) => string, ms = 700): void {
  const prev = running.get(el);
  if (prev) cancelAnimationFrame(prev);
  if (reducedMotion() || from === to) {
    el.textContent = fmt(to);
    return;
  }
  const t0 = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / ms);
    el.textContent = fmt(from + (to - from) * easeOut(t));
    if (t < 1) running.set(el, requestAnimationFrame(step));
    else running.delete(el);
  };
  running.set(el, requestAnimationFrame(step));
}

/** Compte de 0 jusqu'au nombre déjà écrit dans l'élément (« 87,4 », « 1250 »…). */
export function countUp(el: HTMLElement, ms = 900): void {
  const txt = (el.textContent ?? '').trim();
  const m = /^(-?\d+)(?:,(\d+))?(.*)$/.exec(txt);
  if (!m) return;
  const dec = m[2]?.length ?? 0;
  const to = Number(`${m[1]}.${m[2] ?? 0}`);
  const tail = m[3];
  tween(el, 0, to, v => v.toFixed(dec).replace('.', ',') + tail, ms);
}

/** Numérote les éléments (variable CSS --i) pour une apparition en cascade. */
export function stagger(els: Iterable<Element>, max = 10): void {
  let i = 0;
  for (const e of els) (e as HTMLElement).style.setProperty('--i', String(Math.min(i++, max)));
}

/** Relance une animation CSS portée par une classe. */
export function replayClass(el: Element | null, cls: string): void {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}
