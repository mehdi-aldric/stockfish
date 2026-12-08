# Chessknova · analyse d'échecs (PWA mobile, Stockfish 19)

Application web d'analyse d'échecs pensée pour le téléphone : échiquier
chessground, règles chess.js, moteur **Stockfish 19** (paquet npm `stockfish`)
servi depuis vos propres fichiers, dans un Web Worker.

## Structure

```
web/
├── index.html                 Squelette (barre d'onglets, échiquier, panneau)
├── vite.config.ts             Vite + Vitest, en-têtes COOP/COEP en dev/preview
├── vercel.json / netlify.toml En-têtes COOP/COEP + cache pour la prod
├── scripts/copy-engine.mjs    Copie les moteurs de node_modules/stockfish → public/engine (au build)
├── public/
│   ├── sw.js                  Service worker (hors ligne + ajoute COOP/COEP si l'hébergeur les oublie)
│   ├── manifest.webmanifest   PWA installable
│   └── icons/
├── src/
│   ├── main.ts                Démarrage + enregistrement du service worker
│   ├── app.ts                 Contrôleur : modes Analyse / Placer / Jouer, panneaux, dialogues
│   ├── settings.ts            Réglages persistés (localStorage)
│   ├── chess/
│   │   ├── setup.ts           Placement : FEN, roques, en passant, échecs, validation
│   │   ├── notation.ts        UCI → SAN, notation française, formatage des lignes
│   │   └── game.ts            Partie (annuler/rétablir, historique, PGN)
│   ├── engine/
│   │   ├── uci.ts             Parsing des lignes info/bestmove, évaluation
│   │   ├── engine.ts          Pilote UCI : stop/bestmove, jamais d'analyse périmée
│   │   └── loader.ts          Choix de la version, repli, cache du .wasm + progression
│   ├── ui/icons.ts
│   └── styles/app.css         Thèmes clair/sombre, échiquier bois, mobile d'abord
└── tests/                     Vitest (51 tests)
```

## Fonctions

* **Affronter les coachs** (onglet Entraînement) : Charlotte ~400, Yassir ~800, William ~1200, Henri ~1600 Elo. Stockfish ne descend pas sous 1320 : chaque coach fait une recherche courte à plusieurs lignes puis tire son coup (les coups faibles ont plus de chances de passer aux bas niveaux, plus quelques coups au hasard). Niveaux estimés, pas mesurés. Une réplique par coup selon sa personnalité (`src/play/banter.ts`), voix en option, bilan V/N/D par coach.

* **4 onglets** : Accueil (importer, à reprendre, accès rapides),
  Bilan (résumé puis coup par coup), Analyse (moteur ; Placer, Jouer contre
  Stockfish, Partager dans le menu Outils), Entraînement (série, défi du jour,
  Mes fautes, matchs contre les coachs, exercices par thème).
* **Ma progression** (`src/progress.ts`, `src/ui/progressView.ts`) : précision
  et Elo estimé partie par partie, fautes par partie, phase où tu perds des
  points, bilan par ouverture, historique des 200 dernières parties.
* **Import automatique** : avec un pseudo Chess.com et/ou Lichess (réglages),
  tes nouvelles parties sont récupérées à l'ouverture (au plus toutes les
  20 min) ; elles sont analysées quand tu les ouvres.
* **Exercices par thème** : fourchette, clouage, mat en 1/2… tirés au hasard
  dans la base Lichess (`lichess.org/api/puzzle/next?angle=…`), 3 niveaux.
* **Mes données** (`src/backup.ts`) : export / import d'un fichier JSON de
  sauvegarde (tout reste sur l'appareil ; caches du moteur exclus).
* **Coachs** : Coach Yassir, Henri, William ou Charlotte (réglages). Même
  analyse pour tous, ton différent ; bouton pour écouter (synthèse vocale).
* **Mes fautes** : chaque erreur, coup manqué ou gaffe du joueur devient un
  exercice ; révision espacée (1, 3, 7, 21 jours), acquis à la 3e réussite.
* **Défi du jour** : problème du jour de Lichess (API publique
  `lichess.org/api/puzzle/daily`, base de problèmes sous licence CC0).
* **Série** : jours d'affilée avec une revue ou un exercice réussi.
* **Carte à partager** : image 1080 × 1350 du bilan, partagée par le menu du
  téléphone (ou téléchargée).
* **Analyse** : MultiPV, flèches, barre d'évaluation, profondeur en direct.
  Toucher la pastille d'évaluation joue le coup ; toucher le texte d'une ligne
  ouvre un **aperçu** (◀ ▶ pour parcourir, « Jouer jusqu'ici »).
* **Variantes** : jouer un autre coup au milieu de la partie crée une variante
  (en italique bleu). Choix de la suite, promotion en ligne principale,
  suppression. Le PGN exporté contient les variantes.
* **Liens de partage** : `?fen=…` (position) ou `?moves=e2e4,e7e5&ply=2`
  (partie, avec `fen=` si départ personnalisé), `&flip=1` pour les Noirs en bas.
* **Placer** les pièces (« Analyser → » toujours visible, coller une FEN),
  **Jouer** contre Stockfish (Indice, Reprendre, écran de fin « Analyser la partie »).
* **Qualité des coups** (!!, ★, ✓, ?!, ?, ??) calculée sur la perte de chances
  de gain, **graphique d'évaluation** (toucher = aller au coup, « Analyser toute
  la partie »), **nom de l'ouverture** (base Lichess chess-openings, CC0,
  `data/openings/` → `public/openings.json` au build).
* **Importer une partie** (bouton ⤓ en haut) : vos dernières parties
  **Chess.com** ou **Lichess** à partir du pseudo (API publiques, sans mot de
  passe), ou un PGN / une suite de coups / une FEN collée. La partie s'ouvre de
  votre côté et l'analyse complète démarre ; un **bilan** donne la précision de
  chaque camp (formule exacte de Lichess : moyenne pondérée par la volatilité
  et moyenne harmonique, +1 d'incertitude), un **Elo estimé** (perte moyenne
  de points attendus par coup hors théorie, courbe calée sur des classements
  de partie Chess.com, ramenée vers le classement du joueur ou 1500 sur peu de
  coups) et le nombre de coups par qualité (toucher un nombre = aller au
  coup). Deux barèmes au choix : **Chess.com** (10 catégories dont Théorique,
  Excellent, Très bien, Coup manqué ; seuils selon le niveau des joueurs) ou
  **Lichess** (seuils fixes, règles de mat de Lichess). L'analyse de partie
  passe dans l'ordre par : **la base cloud de Lichess** pour l'ouverture
  (positions déjà analysées très profondément), **un serveur d'analyse** si son
  adresse est renseignée (Stockfish natif multi-cœurs, voir `server/README.md`),
  puis **plusieurs moteurs lite en parallèle sur l'appareil** (2 sur
  téléphone, 2 à 4 sur ordinateur) avec le même budget par position
  (Rapide 250 k / Précise 700 k / Max 2,5 M ; sur serveur 1 M / 3 M / 10 M).
  Chaque position est analysée « à neuf » (`ucinewgame`) : relancer donne le
  même bilan. Si le navigateur refusait l'appel direct, l'app passe par le relais
  `api/proxy.js` (fonction Vercel, limité à api.chess.com et lichess.org).
* **Explication des coups (coach)** : pour chaque coup classé, une carte dit
  pourquoi en français (pièce en prise, fourchette, clouage, mat permis ou
  manqué, matériel gagné ou perdu, menace, développement…), avec l'évaluation
  avant → après et des étiquettes de motifs. Boutons : **Meilleur coup** (la
  ligne du moteur rejouée automatiquement sur l'échiquier), **Pourquoi ?** (la
  réponse de l'adversaire), **Réessayer** (on revient avant la faute, la
  réponse du moteur est masquée, on cherche un meilleur coup, avec Indice et
  Solution) et navigation entre **moments clés** (fautes et coups
  remarquables ; seulement les vôtres pour une partie importée avec votre
  pseudo). Tout est calculé sur l'appareil à partir des lignes du moteur
  (`src/chess/explain.ts`), sans IA extérieure. Désactivable dans les réglages.
* **Apparence** : échiquiers Bois/Vert/Bleu/Marbre, pièces Classique (cburnett),
  Merida, Chessnut, Fantasy (licences dans `public/pieces/LICENSES.md`), sons
  synthétisés (Web Audio, désactivables), thème sombre.

## Développement

```bash
cd web
npm install
npm run dev        # http://localhost:5173 (et l'URL réseau affichée, pour le téléphone)
npm test           # tests Vitest
npm run e2e        # tests de bout en bout Playwright (après npm run build ; Lichess simulé)
LIVE=1 npm run e2e # idem avec les vrais appels à Lichess
npm run build      # build de prod dans dist/
npm run preview    # sert dist/ avec les en-têtes COOP/COEP
```

Sur le téléphone en Wi-Fi via `http://192.168.x.x:5173`, le navigateur ne
considère pas la page comme sûre : pas d'isolation, donc moteur single-thread
et pas de cache. C'est normal : en HTTPS (déploiement) tout est actif.

## Moteur

| Version | Fichier | Quand |
|---|---|---|
| Complète NNUE, multi-thread | `stockfish-19.js` + `.wasm` (99 Mo) | « Complète (max) » + page isolée |
| Complète, 1 thread | `stockfish-19-single.*` | pas d'isolation cross-origin |
| Lite, multi-thread | `stockfish-19-lite.*` (1,7 Mo) | défaut sur mobile, ou repli |
| Lite, 1 thread | `stockfish-19-lite-single.*` | dernier repli |

* Threads = `navigator.hardwareConcurrency - 1` quand `crossOriginIsolated` est vrai.
* Mémoire faible (`deviceMemory` < 2 Go) → lite. Si une version échoue au chargement, la suivante est essayée automatiquement.
* Le `.wasm` est téléchargé une seule fois (Cache API, barre de progression en Mo), puis lu depuis le cache.
* Pendant le téléchargement de la complète, la lite continue d'analyser.

Stockfish et stockfish.js sont sous licence GPLv3 (voir `public/engine/COPYING.txt` après le build).
