# Imagem do site para a VPS: compila o Vue e serve-o com o Caddy, que também faz o HTTPS
# (certificados Let's Encrypt automáticos) e encaminha /api/ para a API (docs/10-vps-hostinger.md).
FROM node:24-bookworm-slim AS compilar
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# A API está no mesmo endereço (/api/v1): sem CORS e sem um segundo domínio
ENV VITE_API_URL=/api/v1 VITE_BASE=/
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=compilar /web/dist /srv
