# 10. Hospedagem na VPS da Hostinger

Este documento descreve como o PJschool passa do Render + GitHub Pages para a VPS da Hostinger, com o domínio `pjschool.net`. A base de dados continua no Neon.

## 1. Arquitectura

```mermaid
flowchart LR
    U[Utilizadores] -->|HTTPS 443| C
    subgraph VPS["VPS Hostinger KVM 1 · Ubuntu 24.04 · Manchester"]
        C["web: Caddy<br/>site Vue + HTTPS automático"] -->|/api/*| A["api: Node 24<br/>Express"]
    end
    A -->|TLS| N[(Neon PostgreSQL<br/>Frankfurt)]
    GH[GitHub Actions] -->|imagens| R[(ghcr.io)]
    GH -->|API Docker Manager| VPS
    VPS -->|docker pull| R
```

- **Um só endereço.** O Caddy serve o site e encaminha `/api/*` para a API. O site chama `/api/v1` na mesma origem, por isso não há CORS entre domínios e a CSP fica `connect-src 'self'`.
- **HTTPS automático.** O Caddy pede e renova os certificados Let's Encrypt de cada nome em `DOMINIOS`. Os certificados ficam no volume `caddy-dados`.
- **Imagens prontas.** O Docker Manager da Hostinger não constrói imagens. O GitHub Actions constrói-as e envia-as para o GitHub Container Registry:
  - `ghcr.io/tonyhih/pjschool-api`
  - `ghcr.io/tonyhih/pjschool-web`
- **JWT_SECRET gerado na própria VPS.** No primeiro arranque, `api/docker-arranque.sh` gera um segredo aleatório em `/dados/jwt_secret`, no volume `api-dados`. O segredo nunca passa pelo GitHub nem por esta conversa. Quem tinha sessão aberta no Render tem de entrar de novo.
- **Migrações no arranque.** O contentor da API aplica as migrações e cria o primeiro administrador se ainda não existir, tal como no Render.

| Ficheiro | Para que serve |
|---|---|
| `api/Dockerfile`, `api/docker-arranque.sh` | Imagem da API: dependências de produção, utilizador `node` sem privilégios, migrações e arranque |
| `web/Dockerfile`, `web/Caddyfile` | Compila o site com `VITE_API_URL=/api/v1` e serve-o com o Caddy. Também define os cabeçalhos de segurança e a cache |
| `deploy/docker-compose.yml` | Projecto `pjschool` com os serviços `api` e `web`, os volumes e os registos limitados a 3 × 10 MB |
| `deploy/publicar.mjs` | Envia o compose e o `.env` para a API da Hostinger e espera que os contentores fiquem a correr |
| `.github/workflows/vps.yml` | Constrói as imagens em cada PR. No `main`, envia-as para o ghcr.io e publica na VPS |

## 2. Configuração única

### 2.1 Domínio `pjschool.net`
No hPanel, abra **Domínios → Domínio gratuito** e registe `pjschool.net` com os seus dados de contacto (WHOIS). O registo exige dados pessoais verdadeiros, por isso este passo é seu.

Depois, na zona DNS do domínio:

| Tipo | Nome | Valor | TTL |
|---|---|---|---|
| A | `@` | `69.62.123.181` | 300 |
| A | `www` | `69.62.123.181` | 300 |
| AAAA | `@` | `2a02:4780:f:2207::1` | 300 |
| AAAA | `www` | `2a02:4780:f:2207::1` | 300 |

Antes de o domínio estar activo, o site funciona em `https://69-62-123-181.sslip.io`. O serviço sslip.io resolve esse nome para o IP da VPS, e o Caddy obtém um certificado para ele.

### 2.2 Firewall da VPS
No hPanel, abra **VPS → Firewall** e crie um grupo com estas regras. Tudo o resto fica bloqueado.

| Protocolo | Porta | Origem | Para quê |
|---|---|---|---|
| TCP | 22 | qualquer (ou só o seu IP) | SSH |
| TCP | 80 | qualquer | Validação do Let's Encrypt e redirecção para HTTPS |
| TCP | 443 | qualquer | HTTPS |
| UDP | 443 | qualquer | HTTP/3 |

### 2.3 Token da API da Hostinger
1. No hPanel, abra **Perfil → API** e crie um token.
2. No GitHub, abra **Settings → Secrets and variables → Actions → Secrets** e crie `HOSTINGER_API_TOKEN` com esse valor.

Não cole o token em conversas, ficheiros ou commits. Enquanto o segredo não existir, o workflow constrói as imagens e salta a publicação.

### 2.4 Segredos e variáveis no GitHub

| Tipo | Nome | Valor |
|---|---|---|
| Secret | `DATABASE_URL` | Ligação do papel `pjschool_app`, a mesma que o Render usa |
| Secret | `DATABASE_URL_MIGRACOES` | Ligação do dono da base, a mesma que o Render usa |
| Variable | `VPS_ID` | `2289872` |
| Variable | `DOMINIOS` | `pjschool.net, www.pjschool.net, 69-62-123-181.sslip.io` |
| Variable | `CORS_ORIGENS` | `https://pjschool.net,https://www.pjschool.net,https://69-62-123-181.sslip.io` |
| Variable | `JWT_EXPIRA` | `7d` (opcional) |
| Variable | `BD_POOL_MAX` | `10` (opcional) |

Os segredos podem ser copiados do Render para o GitHub sem aparecerem no ecrã: `curl` lê-os da API do Render, `jq` extrai o valor e `gh secret set` grava-o.

### 2.5 Pacotes públicos no ghcr.io
Na primeira execução, o workflow cria os pacotes `pjschool-api` e `pjschool-web`, que nascem **privados**. Em cada pacote, abra **Package settings → Change visibility → Public**. Sem isto, a VPS não consegue descarregar as imagens.

As imagens não contêm segredos: as ligações e o JWT entram só pelo `.env` do projecto na VPS. O código já é público no repositório.

## 3. Publicar

- **Automático:** cada envio para o `main` que mexa em `api/`, `web/` ou `deploy/` constrói as imagens com a etiqueta `sha-<commit>` e publica essa versão na VPS. Uma publicação nova substitui o projecto `pjschool` sem apagar os volumes.
- **Manual:** abra **Actions → VPS → Run workflow**.
- **Voltar a uma versão anterior:** no hPanel, abra **VPS → Docker Manager → pjschool**, edite o `.env` para `VERSAO='sha-<commit anterior>'` e reinicie o projecto.

### Verificação
```bash
curl -sI https://pjschool.net | head -5
```

```bash
curl -s https://pjschool.net/api/v1/saude
```

No hPanel, **Docker Manager → pjschool → Registos** mostra o arranque da API:
- «Base de dados actualizada»
- «Permissões do papel pjschool_app actualizadas»
- «API à escuta»

## 4. Passagem do Render para a VPS
1. Publicar na VPS e testar em `https://69-62-123-181.sslip.io`, com o Render e o Pages ainda ligados.
2. Apontar o DNS do `pjschool.net` e confirmar o HTTPS.
3. Avisar os utilizadores do novo endereço. As sessões abertas no Render têm de entrar de novo.
4. Depois de alguns dias sem problemas, suspender o serviço no Render e desligar a publicação no Pages: apagar o job `publicar` de `web.yml`, ou mudar o Pages para uma página que redireccione para o novo endereço.

## 5. Notas
- **Latência:** a VPS fica em Manchester e o Neon em Frankfurt. Cada consulta à base acrescenta cerca de 15 a 20 ms de ida e volta. Um pedido típico faz poucas consultas, por isso o efeito é pequeno. Se for preciso, a base pode passar mais tarde para uma região mais próxima.
- **Recursos:** o plano KVM 1 tem 1 vCPU e 4 GB. A API e o Caddy usam menos de 300 MB em repouso, e `BD_POOL_MAX` limita as ligações ao Neon.
- **Segurança:** a API corre como `node`, sem root, e não está exposta, porque só o Caddy publica portas. O Caddy envia HSTS, `X-Frame-Options: DENY`, `frame-ancestors 'none'` e `nosniff`, e esconde o cabeçalho `Server`. A API confia em um salto de proxy (`trust proxy 1`), que é o Caddy.
