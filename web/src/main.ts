import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import './styles/app.css';
import { App } from './app';

new App().start();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then(reg => {
      // Première installation sans en-têtes COOP/COEP côté hébergeur : le service
      // worker les ajoute ; on recharge une fois pour activer le multi-thread.
      if (!crossOriginIsolated && !sessionStorage.getItem('coi-reload')) {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          sessionStorage.setItem('coi-reload', '1');
          location.reload();
        });
      }
      return reg;
    });
  });
}
