import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import './styles/app.css';
import { App } from './app';

new App().start();

// Animation d'ouverture : un tap la passe ; on la retire du DOM une fois finie.
const splash = document.getElementById('splash');
if (splash) {
  const done = () => splash.remove();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
  else {
    splash.addEventListener('animationend', e => {
      if (e.target === splash) done();
    });
    splash.addEventListener('pointerdown', () => splash.classList.add('skip'), { once: true });
  }
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      if (hadController) {
        // Nouveau service worker après une mise à jour : on recharge.
        reloading = true;
        location.reload();
      } else if (!crossOriginIsolated && !sessionStorage.getItem('coi-reload')) {
        // Première installation sans en-têtes COOP/COEP côté hébergeur : le
        // service worker les ajoute ; on recharge une fois pour le multi-thread.
        sessionStorage.setItem('coi-reload', '1');
        reloading = true;
        location.reload();
      }
    });
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  });

  // Sur téléphone, l'app installée est souvent « reprise » sans être rechargée :
  // à chaque retour au premier plan, on vérifie si une nouvelle version est en ligne.
  let lastCheck = 0;
  const checkUpdate = async () => {
    if (Date.now() - lastCheck < 30_000) return;
    lastCheck = Date.now();
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' });
      const { version } = await r.json();
      if (version && version !== __APP_VERSION__) {
        (await navigator.serviceWorker.getRegistration())?.update();
        location.reload();
      }
    } catch {
      /* hors ligne : on garde la version actuelle */
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void checkUpdate();
  });
  window.addEventListener('focus', () => void checkUpdate());
}
