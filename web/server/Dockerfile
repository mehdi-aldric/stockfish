# Serveur d'analyse : Node + Stockfish officiel (binaire natif).
# Construire :  docker build -t analyse-echecs ./server
# Lancer     :  docker run -d --restart unless-stopped -p 8080:8080 \
#                 -e ALLOWED_ORIGINS=https://votre-app.vercel.app analyse-echecs
FROM node:22-bookworm-slim

# Version de Stockfish et variante du processeur (avx2 pour la plupart des
# serveurs récents ; « x86-64-sse41-popcnt » si la machine est ancienne).
ARG SF_VERSION=sf_18
ARG SF_ARCH=x86-64-avx2

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && curl -fsSL -o /tmp/sf.tar \
      "https://github.com/official-stockfish/Stockfish/releases/download/${SF_VERSION}/stockfish-ubuntu-${SF_ARCH}.tar" \
 && mkdir /tmp/sf && tar -xf /tmp/sf.tar -C /tmp/sf \
 && find /tmp/sf -type f -name "stockfish-ubuntu-*" -exec install -m 755 {} /usr/local/bin/stockfish \; \
 && rm -rf /tmp/sf /tmp/sf.tar \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server.mjs .
ENV PORT=8080 STOCKFISH=/usr/local/bin/stockfish HASH=64
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]
