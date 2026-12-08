/**
 * Barre d'onglets « verre liquide » : une pastille translucide marque l'onglet
 * actif. On peut la faire glisser du doigt d'un onglet à l'autre : elle suit le
 * doigt, s'étire avec la vitesse, grossit légèrement comme une loupe, puis se
 * pose sur l'onglet le plus proche au relâchement (avec un rebond).
 */
export interface TabGlass {
  /** Place la pastille sur l'onglet `i` (-1 : la cacher). */
  sync(i: number, animate?: boolean): void;
}

export function initTabGlass(bar: HTMLElement): TabGlass {
  const pill = document.createElement('span');
  pill.className = 'tb-glass';
  pill.setAttribute('aria-hidden', 'true');
  bar.prepend(pill);
  const buttons = () => [...bar.querySelectorAll<HTMLButtonElement>('button')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let current = -1;

  /** Géométrie des cases : position et largeur de chaque onglet dans la barre. */
  const cells = () => {
    const r = bar.getBoundingClientRect();
    return buttons().map(b => {
      const c = b.getBoundingClientRect();
      return { left: c.left - r.left, width: c.width };
    });
  };
  const place = (x: number, w: number, sx = 1, sy = 1) => {
    pill.style.width = `${w}px`;
    pill.style.transform = `translateX(${x}px) scale(${sx}, ${sy})`;
  };
  const sync = (i: number, animate = true) => {
    current = i;
    const cs = cells();
    if (i < 0 || !cs[i] || !cs[i].width) {
      pill.style.opacity = '0';
      return;
    }
    pill.style.opacity = '1';
    pill.classList.toggle('still', !animate);
    place(cs[i].left, cs[i].width);
    if (!animate) requestAnimationFrame(() => pill.classList.remove('still'));
  };

  // ── Glisser ──
  let start: { x: number; id: number } | null = null;
  let dragging = false;
  let lastX = 0;
  let lastT = 0;
  let vx = 0;
  let hover = -1;
  let suppressUntil = 0;
  const indexAt = (x: number) => {
    const cs = cells();
    let best = 0;
    cs.forEach((c, i) => {
      if (Math.abs(x - (c.left + c.width / 2)) < Math.abs(x - (cs[best].left + cs[best].width / 2))) best = i;
    });
    return best;
  };
  const localX = (e: PointerEvent) => e.clientX - bar.getBoundingClientRect().left;

  bar.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    start = { x: localX(e), id: e.pointerId };
    dragging = false;
    lastX = start.x;
    lastT = e.timeStamp;
    vx = 0;
  });
  bar.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    const x = localX(e);
    if (!dragging) {
      if (Math.abs(x - start.x) < 8) return;
      dragging = true;
      bar.classList.add('dragging');
      try {
        bar.setPointerCapture(e.pointerId);
      } catch {
        /* pas grave */
      }
    }
    const dt = Math.max(1, e.timeStamp - lastT);
    vx = 0.7 * vx + 0.3 * ((x - lastX) / dt);
    lastX = x;
    lastT = e.timeStamp;
    const cs = cells();
    const w = cs[0]?.width ?? 80;
    const min = cs[0]?.left ?? 0;
    const max = (cs.at(-1)?.left ?? 0) + (cs.at(-1)?.width ?? w) - w;
    const left = Math.min(max, Math.max(min, x - w / 2));
    const stretch = reduce.matches ? 0 : Math.min(Math.abs(vx) * 0.09, 0.24);
    place(left, w, 1.06 + stretch, 1.06 - stretch * 0.45);
    const h = indexAt(x);
    if (h !== hover) {
      hover = h;
      buttons().forEach((b, i) => b.classList.toggle('glass-hover', i === h));
      navigator.vibrate?.(6);
    }
  });
  const end = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    const wasDragging = dragging;
    start = null;
    dragging = false;
    bar.classList.remove('dragging');
    buttons().forEach(b => b.classList.remove('glass-hover'));
    hover = -1;
    if (!wasDragging) return;
    // Le « clic » natif qui suit le glisser ne doit pas ouvrir l'onglet de départ.
    suppressUntil = performance.now() + 500;
    const before = current;
    const i = indexAt(localX(e));
    sync(i);
    if (e.type === 'pointerup' && i !== before) buttons()[i]?.click();
  };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', e => {
    const before = current;
    end(e);
    sync(before);
  });
  bar.addEventListener(
    'click',
    e => {
      if (e.isTrusted && performance.now() < suppressUntil) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );
  addEventListener('resize', () => sync(current, false));
  return { sync };
}
