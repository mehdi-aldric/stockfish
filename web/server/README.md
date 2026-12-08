# Serveur d'analyse (optionnel)

L'app fonctionne sans serveur : elle analyse la partie sur le téléphone.
Ce serveur sert seulement à aller **plus vite et plus profond** : Stockfish
natif (5 à 10 fois plus rapide que la version WebAssembly) sur plusieurs cœurs.

Ordre suivi par l'app pendant l'analyse d'une partie :

1. **Base cloud de Lichess** pour l'ouverture (positions déjà analysées à
   profondeur 40+, gratuites, instantanées). Désactivable dans les réglages.
2. **Ce serveur**, si son adresse est renseignée dans Réglages → Serveur d'analyse.
3. **Le téléphone** pour tout ce qui reste (ou si le serveur ne répond pas).

## API

- `GET /health` → `{"ok":true,"engine":"Stockfish 18","engines":8,"queue":0}`
- `POST /analyse` avec `{"fens":[…],"nodes":3000000,"multipv":2}` → une ligne
  JSON par position, au fil de l'eau :
  `{"i":0,"fen":"…","score":{"type":"cp","value":31},"depth":24,"pv":["e2e4",…],"second":{…}}`
  (score du point de vue du camp au trait).

## Réglages (variables d'environnement)

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | 8080 | Port d'écoute |
| `STOCKFISH` | `stockfish` | Chemin du binaire |
| `ENGINES` | nombre de cœurs | Moteurs en parallèle (1 thread chacun) |
| `HASH` | 64 | Mo de table de hachage par moteur |
| `ALLOWED_ORIGINS` | `*` | Sites autorisés à appeler le serveur, séparés par des virgules. **Mettez l'adresse de votre app.** |
| `MAX_NODES` | 20 000 000 | Plafond de calcul par position |
| `MAX_POSITIONS` | 400 | Positions max par requête |

Chaque adresse IP est limitée à 2 analyses simultanées.

## Déploiement sur un petit serveur (VPS)

Il faut une machine Linux avec Docker (par exemple un VPS de 4 à 8 cœurs).

```sh
git clone <ce dépôt> && cd stockfish/web
docker build -t analyse-echecs ./server
docker run -d --restart unless-stopped -p 8080:8080 \
  -e ALLOWED_ORIGINS=https://votre-app.vercel.app analyse-echecs
curl http://localhost:8080/health
```

L'app étant servie en HTTPS, le serveur doit l'être aussi : placez-le derrière
un proxy HTTPS (Caddy le fait automatiquement avec un nom de domaine :
`analyse.mondomaine.fr { reverse_proxy localhost:8080 }`).

Puis dans l'app : Réglages → Serveur d'analyse → `https://analyse.mondomaine.fr`
→ Tester. Pour l'imposer à tous les utilisateurs, définissez
`VITE_ANALYSIS_SERVER` dans les variables d'environnement Vercel.

## Vitesse à attendre

Stockfish natif examine 0,5 à 1,2 million de positions par seconde et par cœur
selon la machine (0,55 million mesuré sur un serveur partagé de test, 1,2 sur
un cœur libre). Pour une partie de 40 coups (≈ 70 positions à calculer, une
fois l'ouverture fournie par Lichess) :

| Réglage | Calcul par position | 4 cœurs | 8 cœurs |
|---|---|---|---|
| Rapide | 1 M | 15 à 30 s | 8 à 15 s |
| Précise | 3 M | 45 à 95 s | 25 à 50 s |
| Max | 10 M | 2 min 30 à 5 min | 1 min 15 à 2 min 40 |

Les résultats s'affichent au fil de l'eau : le graphique se remplit pendant le
calcul. Un téléphone récent met 1 à 2 minutes en « Précise » avec un calcul
4 fois plus faible (700 000 positions).

## Sans Docker

```sh
STOCKFISH=/usr/games/stockfish ALLOWED_ORIGINS=https://votre-app.vercel.app node server.mjs
```
