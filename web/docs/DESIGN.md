# Design System — Chessknova

## Product Context
- **Quoi** : app d'analyse de parties d'échecs en français. Import Chess.com / Lichess, bilan (précision, Elo estimé), coachs qui expliquent chaque coup, exercices tirés de ses propres fautes.
- **Pour qui** : joueurs amateurs, de débutant à environ 1500 Elo, surtout sur téléphone.
- **Espace** : Chess.com Game Review, analyse Lichess, ChessSigma, Aimchess, Noctie.
- **Type** : web app mobile (PWA), puis site public avec page d'accueil.
- **Memorable thing** : un coach chaleureux qui te fait progresser, pas un juge ; une app moderne et franche en bleu ciel.

## Aesthetic Direction
- **Direction** : moderne et affirmée, arrondie, en bleu ciel, blanc et bleu nuit.
- **Décoration** : intentionnelle. Halo bleu ciel en haut des écrans, ombres douces sous les cartes, rien d'autre. L'échiquier et le texte du coach restent les héros.
- **Mood** : clair, confiant, encourageant. Les concurrents font sombre et néon ; ici on respire.
- **Références** : refonte Game Review de Chess.com (coach toujours visible, résumé d'abord), Retry Mistakes d'Aimchess et ChessSigma, progression de Noctie, plan sans culpabilité d'Aimchess.

## Typography
- **Display/Hero** : Satoshi 900 (titres, logo, grands chiffres de précision). Moderne, percutante, ronde sans être enfantine.
- **Body** : Plus Jakarta Sans 400–800. Très lisible en petit, formes amicales.
- **Data/Tables** : Geist, `font-variant-numeric: tabular-nums` (évaluations, Elo, notation des coups).
- **Code** : Geist Mono (PGN, FEN).
- **Loading** : Satoshi via Fontshare (`https://api.fontshare.com/v2/css?f[]=satoshi@500,700,900&display=swap`) ; Plus Jakarta Sans, Geist, Geist Mono via Google Fonts. À auto-héberger dans l'app (hors ligne, PWA).
- **Scale** : 11 / 12 / 13 / 14 / 15 / 16 / 19 / 24 / 30 / 38 / 46 / 72+ px.
- **Règle** : Satoshi uniquement pour titres et grands chiffres, jamais pour un paragraphe.

## Color
- **Approche** : équilibrée. Un bleu principal, un bleu nuit pour le texte et la navigation, un accent rare, et les couleurs fonctionnelles des catégories de coups.
- **Primary — Ciel** : `#45B1F5` — boutons principaux (texte bleu nuit dessus, pas blanc : contraste), onglet actif, logo.
- **Ciel profond** : `#2C9DE8` — liens, survol.
- **Secondary — Bleu nuit** : `#0E2A47` — texte, barre d'onglets, boutons sombres.
- **Accent — Soleil** : `#FFB547` — rare : défi du jour, série, bouton « Moment clé ».
- **Neutrals** : `#FFFFFF` (cartes) → `#F2F8FD` (fond) → `#E4F1FC` (ciel pâle) → `#DCE8F3` (traits) → `#8496A9` → `#4B6077` (texte secondaire) → `#0E2A47`.
- **Semantic** : success `#22B07D`, warning `#F5B524`, error `#F0524A`, info `#2C9DE8`.
- **Échiquier par défaut** : cases `#EEF6FD` / `#86BFEA`, dernier coup `#FFE29A` / `#F2C25C`, flèche du meilleur coup `#1E7FD0`. Les thèmes bois, vert, marbre restent en option.
- **Catégories de coups** (codes connus des joueurs, inchangés) : brillant `#14C1B4`, excellent `#4F8DF7`, meilleur `#5DBB4B`, très bien `#88C743`, bon `#9DB4A0`, théorique `#B59472`, imprécision `#F5B524`, erreur `#FF8A3D`, coup manqué `#FF6B5B`, gaffe `#E5383B`.
- **Dark mode** : bleu nuit profond, pas de noir. Fond `#08182B`, cartes `#10243D`, traits `#1F3A5C`, texte `#EAF4FF`, ciel éclairci `#5CC0FF`.

## Signes et icônes
- **Signes d'échecs universels conservés** : `!!` brillant, `!` excellent, `?!` imprécision, `?` erreur, `??` gaffe.
- **Remplacés par des icônes** : étoile pleine (meilleur), coche (très bien), pouce (bon), livre ouvert (théorique), cible (coup manqué).
- **Jeu d'icônes** : trait 2 px, bouts et angles arrondis, grille 24 px. Plus d'émojis ni de caractères de fortune (♟ ⌂ ⟲ ⚙).

## Coachs
- Toujours nommés avec « Coach » : **Coach Yassir** (orange `#FF7A45`, tactique, direct), **Coach Henri** (turquoise `#12B5A0`, classique, posé), **Coach William** (indigo `#5468FF`, les chiffres), **Coach Charlotte** (rose `#F2669B`, pédagogue, bienveillante).
- Avatar : portrait détouré (tête et buste), sans fond, fichiers `public/coaches/*.webp` (256 px, ~12 Ko).
- L'analyse est la même pour tous ; seul le ton des phrases change. Phrases présentées en bulle.

## Structure (4 onglets, une question chacun)
1. **Accueil** — « Qu'est-ce que je fais ? » : carte « Ta dernière partie » + Analyser, parties récentes avec précision, raccourcis (coller un PGN, jouer contre l'ordi, placer les pièces, défi du jour).
2. **Revue** — « Comment j'ai joué ? » : résumé d'abord (bulle du coach, précisions, Elo, graphique, compteurs, Revoir les moments clés, Partager), puis écran coup par coup : joueur, échiquier + barre d'évaluation, joueur, carte du coach, barre de navigation (début, précédent, suivant, fin, Moment clé). Lignes du moteur masquées derrière un bouton « Moteur ». Pas de barre d'onglets dans le mode coup par coup.
3. **Analyse** — « Et si… ? » : échiquier libre, évaluation, lignes du moteur, outils (retourner, flèches, placer, partager).
4. **Entraînement** — « Comment progresser ? » : série de jours, défi du jour, Mes fautes (exercices tirés de ses parties, progression).
- Profil, réglages et choix du coach : icône en haut à droite.

## Spacing
- **Base** : 4 px.
- **Densité** : confortable (cibles tactiles ≥ 44 px).
- **Scale** : 2xs(2) xs(4) sm(8) md(12) lg(16) xl(24) 2xl(32) 3xl(48).

## Layout
- **Approche** : hybride. Grille stricte pour l'app (une colonne sur téléphone), plus libre pour la future page d'accueil du site.
- **Grid** : 1 colonne < 700 px ; 2 colonnes (échiquier | panneau) ≥ 900 px.
- **Max content width** : 1120 px (site), panneau d'app 420 px sur ordinateur.
- **Border radius** : sm 10 px, md 16 px, lg 24 px, full 9999 px (boutons en pilule, puces). Échiquier 18 px, avatars 35 % de leur taille.
- **Ombre** : `0 1px 2px rgba(14,42,71,.06), 0 8px 24px -12px rgba(14,42,71,.18)`.

## Motion
- **Approche** : intentionnelle. Chaque animation explique un changement d'état.
- **Easing** : enter `cubic-bezier(.2,.8,.2,1)`, rebond `cubic-bezier(.3,1.5,.5,1)`, move ease-in-out.
- **Duration** : micro 80–120 ms (appui bouton), court 180–250 ms (coup joué, onglet), moyen 300–450 ms (carte du coach, pastille), long 1 000–1 400 ms (précisions qui défilent, graphique qui se dessine).
- **Moments** : carte du coach qui monte, pastille de coup qui saute sur la case, précisions qui comptent jusqu'à leur valeur, courbe qui se dessine, ligne du meilleur coup rejouée automatiquement.
- **Accessibilité** : tout est coupé avec `prefers-reduced-motion`.

## Decisions Log
| Date | Décision | Rationale |
|------|----------|-----------|
| 2026-12-08 | Création initiale | /design — app d'analyse d'échecs en français, mobile, pour amateurs ; recherche Chess.com, Lichess, ChessSigma, Aimchess, Noctie |
| 2026-12-08 | v1 « club d'échecs » (papier, bois, Fraunces) écartée | Demande d'une direction plus marquée, moderne, arrondie, en bleu ciel et blanc |
| 2026-12-08 | v2/v3 bleu ciel, blanc, bleu nuit ; Satoshi + Plus Jakarta Sans | Moderne et affirmé, se distingue du sombre néon des concurrents |
| 2026-12-08 | Pas de mascotte : 4 coachs nommés « Coach X » | Choix du produit ; visages à venir |
| 2026-12-08 | Nouvelle structure en 4 onglets | Interface actuelle trop empilée ; un écran = une question |
| 2026-12-08 | Signes ★ ✓ ≡ ✕ remplacés par des icônes | Ambiguïtés (✓ pour deux catégories), lisibilité |
| 2026-12-08 | Nom : Chessknova | Choix du produit |
| 2026-12-08 | Navigation précédent / suivant à droite, sous le pouce | Retour utilisateur : flèches trop à gauche |
| 2026-12-08 | Exercices sur un échiquier à part, sans moteur | Solution connue (meilleur coup de la revue, problème Lichess) ; n'abîme pas la partie en cours |
| 2026-12-08 | Défi du jour : problème du jour de Lichess | Base libre (CC0), API publique ouverte aux navigateurs ; pas de contenu à créer |
| 2026-12-08 | Visages des coachs détourés, sans fond | Choix du produit : portraits fournis, tête et buste gardés |
