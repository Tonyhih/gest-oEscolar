# Imagem da API para a VPS (docs/10-vps-hostinger.md). Construída pelo GitHub Actions e publicada no GHCR.
FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY migrations ./migrations
COPY scripts ./scripts
COPY assets ./assets
COPY docker-arranque.sh ./
# /dados guarda o segredo dos tokens gerado no primeiro arranque (volume do docker-compose)
RUN mkdir -p /dados && chown node:node /dados
USER node
EXPOSE 3000
CMD ["sh", "docker-arranque.sh"]
