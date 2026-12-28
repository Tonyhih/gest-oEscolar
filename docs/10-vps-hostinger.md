# 10. Hospedagem na VPS da Hostinger

Este documento descreve como o PJschool passa do Render + GitHub Pages para a VPS da Hostinger, com o domínio `pjschool.tech`. A base de dados continua no Neon.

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
- **www passa para `pjschool.tech`.** O Caddy responde com 308 às páginas pedidas em `www.pjschool.tech`, com o mesmo caminho, para o Google não indexar o site em duplicado. A API e os ficheiros (`/api/*`, `/sw.js`, `/assets/*`…) continuam a responder em `www`, para a aplicação já guardada num aparelho a partir desse endereço não parar. Por isso `www` fica em `DOMINIOS` e em `CORS_ORIGENS`.
- **HTTPS automático.** O Caddy pede e renova os certificados Let's Encrypt de cada nome em `DOMINIOS`. Os certificados ficam no volume `caddy-dados`.
- **Imagens prontas.** O Docker Manager da Hostinger não constrói imagens. O GitHub Actions constrói-as e envia-as para o GitHub Container Registry:
  - `ghcr.io/tonyhih/pjschool-api`
  - `ghcr.io/tonyhih/pjschool-web`
- **JWT_SECRET gerado na própria VPS.** No primeiro arranque, `api/docker-arranque.sh` gera um segredo aleatório em `/dados/jwt_secret`, no volume `api-dados`. O segredo nunca passa pelo GitHub nem por esta conversa. Quem tinha sessão aberta no Render tem de entrar de novo.
- **Migrações no arranque.** O contentor da API aplica as migrações e cria o primeiro administrador se ainda não existir, tal como no Render. Também cria as partições de `notas` e `faltas` que faltem, para o ano anterior, o actual e os dois seguintes (migração 026, [doc 09, secção 9](09-teste-de-carga.md#9-fase-3-pdfs-em-worker-threads-e-partição-por-ano-lectivo)): basta publicar pelo menos uma vez por ano.

| Ficheiro | Para que serve |
|---|---|
| `api/Dockerfile`, `api/docker-arranque.sh` | Imagem da API: dependências de produção, utilizador `node` sem privilégios, migrações e arranque |
| `web/Dockerfile`, `web/Caddyfile` | Compila o site com `VITE_API_URL=/api/v1` e serve-o com o Caddy. Também define os cabeçalhos de segurança e a cache |
| `deploy/docker-compose.yml` | Projecto `pjschool` com os serviços `api` e `web`, os volumes e os registos limitados a 3 × 10 MB |
| `deploy/publicar.mjs` | Envia o compose e o `.env` para a API da Hostinger e espera que os contentores fiquem a correr |
| `.github/workflows/vps.yml` | Constrói as imagens em cada PR. No `main`, envia-as para o ghcr.io e publica na VPS |

## 2. Configuração única

### 2.1 Domínio `pjschool.tech`
O domínio gratuito da VPS foi registado no hPanel (**Domínios**) em 18/12/2026. A Hostinger criou a zona DNS já a apontar para a VPS:

| Tipo | Nome | Valor |
|---|---|---|
| A | `@` | `69.62.123.181` |
| AAAA | `@` | `2a02:4780:f:2207::1` |
| CNAME | `www` | `pjschool.tech.` |

Durante a passagem, o site funcionou também em `https://69-62-123-181.sslip.io`, um nome que resolve directamente para o IP da VPS. Esse endereço foi retirado quando a VPS passou a aceitar só a Cloudflare (secção 4-A).

### 2.2 Firewall da VPS
O grupo `pjschool-web` está activo na VPS (hPanel → **VPS → Firewall**). Tudo o que não está nesta lista fica bloqueado.

| Protocolo | Porta | Origem | Para quê |
|---|---|---|---|
| TCP | 22 | qualquer | SSH |
| TCP | 80 | só os 15 blocos IPv4 da Cloudflare | Renovação do Let's Encrypt (HTTP-01) e redirecção para HTTPS |
| TCP | 443 | só os 15 blocos IPv4 da Cloudflare | HTTPS |

A lista de blocos é a mesma de `trusted_proxies` no `web/Caddyfile`, ou seja, a parte IPv4 de https://www.cloudflare.com/ips/. Se o job `cloudflare-ips` avisar que a lista mudou, é preciso actualizar o Caddyfile e as regras da firewall.

### 2.3 Token da API da Hostinger
1. No hPanel, abra a página **API** e o separador dos tokens. Carregue em **Novo token**, dê-lhe um nome e uma validade e copie-o logo, porque só é mostrado uma vez.
2. No GitHub, abra **Settings → Secrets and variables → Actions → Repository secrets** e crie `HOSTINGER_API_TOKEN`. O campo *Secret* leva só o token, numa linha, sem o nome antes.

Não cole o token em conversas, ficheiros ou commits. Enquanto o segredo não existir, o workflow constrói as imagens e salta a publicação.

### 2.4 Segredos e variáveis no GitHub

| Tipo | Nome | Valor |
|---|---|---|
| Secret | `DATABASE_URL` | Ligação do papel `pjschool_app`, a mesma que o Render usa |
| Secret | `DATABASE_URL_MIGRACOES` | Ligação do dono da base, a mesma que o Render usa |
| Variable (opcional) | `VPS_ID` | `2289872` |
| Variable (opcional) | `DOMINIOS` | `pjschool.tech, www.pjschool.tech` |
| Variable (opcional) | `CORS_ORIGENS` | `https://pjschool.tech,https://www.pjschool.tech` |
| Variable | `JWT_EXPIRA` | `7d` (opcional) |
| Variable | `BD_POOL_MAX` | `10` (opcional) |
| Variable | `PDF_TRABALHADORES` | `1` (opcional; por omissão 1 por núcleo livre, no máximo 2; `0` gera na thread principal) |
| Variable | `PDF_FILA_MAX` | `50` (opcional; PDFs à espera antes de responder 503) |
| Variable | `PDF_TEMPO_MAX_MS` | `30000` (opcional; tempo máximo de um PDF) |
| Secret (opcional) | `RESEND_API_KEY` | Chave da API do [Resend](https://resend.com) para enviar os emails de confirmação e de recuperação da palavra-passe. Sem ela, a API arranca com o envio desligado e as páginas dizem-no |
| Variable (opcional) | `APP_URL` | `https://pjschool.tech` (endereço usado nas ligações dos emails) |
| Variable (opcional) | `EMAIL_REMETENTE` | `PJschool <nao-responder@mail.pjschool.tech>` (o domínio `mail.pjschool.tech` tem de estar verificado no Resend) |

**Emails (Resend):** criar a conta no Resend, juntar o domínio de envio `mail.pjschool.tech` (**Domains → Add domain**; um subdomínio protege a reputação do domínio principal) e criar na Cloudflare os registos DNS que o Resend indica (SPF e DKIM; os registos de email ficam «DNS only», sem proxy). Depois de o domínio aparecer como verificado, criar uma chave com permissão só de envio (**API Keys → Create → Sending access**) e guardá-la no GitHub como o segredo `RESEND_API_KEY`. A chave nunca vai para o código nem para os registos.

As variáveis são opcionais: o workflow já traz estes valores por omissão, e uma variável do repositório com o mesmo nome sobrepõe-se. Os dois segredos copiam-se do Render (**gestao-escolar-api → Environment**, botão de mostrar o valor) para o GitHub (**Settings → Secrets and variables → Actions → New repository secret**).

### 2.5 Pacotes públicos no ghcr.io
Na primeira execução, o workflow cria os pacotes `pjschool-api` e `pjschool-web`, que nascem **privados**. Em cada pacote, abra **Package settings → Change visibility → Public**. Sem isto, a VPS não consegue descarregar as imagens.

As imagens não contêm segredos: as ligações e o JWT entram só pelo `.env` do projecto na VPS. O código já é público no repositório.

## 3. Publicar

- **Automático:** cada envio para o `main` que mexa em `api/`, `web/` ou `deploy/` constrói as imagens com a etiqueta `sha-<commit>` e publica essa versão na VPS. Uma publicação nova substitui o projecto `pjschool` sem apagar os volumes.
- **Manual:** abra **Actions → VPS → Run workflow**.
- **Voltar a uma versão anterior:** no hPanel, abra **VPS → Docker Manager → pjschool**, edite o `.env` para `VERSAO='sha-<commit anterior>'` e reinicie o projecto.

### Verificação
```bash
curl -sI https://pjschool.tech | head -5
```

```bash
curl -s https://pjschool.tech/api/v1/saude
```

No hPanel, **Docker Manager → pjschool → Registos** mostra o arranque da API:
- «Base de dados actualizada»
- «Permissões do papel pjschool_app actualizadas»
- «API à escuta»

## 3-A. Ligar o enviador das facturas (por fazer; só com ordem expressa do responsável)

O enviador (docs/04-backend.md) usa a imagem da API com outro comando. Juntar o código ao `main` **não o liga**: a publicação só envia o `docker-compose.yml`, que não o conhece. Está descrito em `deploy/docker-compose.enviador.yml`, que ninguém lê. Um teste confirma as duas coisas.

No dia em que houver ordem para o ligar:

1. **Gerar as duas chaves num computador seguro**, fora do servidor e do GitHub: a do cofre (RSA de 3072 bits) e a do programa (RSA de 2048 bits, cuja pública se regista na AGT).
   ```bash
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out cofre.pem
   ```
   ```bash
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out programa.pem
   ```
2. **Guardar uma cópia das duas fora do servidor** (por exemplo, numa pen num cofre). Se a do cofre se perder, todas as escolas têm de guardar a chave da AGT outra vez.
3. **Pô-las nos Secrets do GitHub**, numa linha de base64 sem BEGIN nem END: `FACTURACAO_COFRE_PRIVADA`, `FACTURACAO_PROGRAMA_PRIVADA` e `FACTURACAO_COFRE_PUBLICA`. Nas Variables, `FACTURACAO_PROGRAMA_NOME` e `FACTURACAO_PROGRAMA_VALIDACAO`. Nunca por mensagem ou email.
   ```bash
   openssl pkey -in cofre.pem -outform DER | base64 -w0
   ```
   ```bash
   openssl pkey -in cofre.pem -pubout -outform DER | base64 -w0
   ```
4. **Num PR próprio**, passar o serviço `enviador` para o `docker-compose.yml`, juntar as cinco variáveis ao `publicar.mjs` e ao `vps.yml` (o nome e a validação do programa também vão para a API, para o rodapé das facturas), e exigir três contentores a correr em vez de dois. As duas chaves privadas ocupam cerca de 4 KB dos 8192 caracteres do `.env` que a API da Hostinger aceita: confirmar que cabe.
5. **Publicar e ver os registos** do contentor `enviador`: «Enviador a trabalhar. Envia facturas nos ambientes: simulado». Se faltar uma variável, o contentor sai com a lista do que falta, e a publicação falha.
6. **Ver o consumo do Neon**, que deixa de adormecer porque o enviador pergunta de meio em meio segundo. `ENVIADOR_PAUSA_MS` aumenta o intervalo.

Para o parar: `docker stop` do contentor `enviador`, ou tirar o serviço do compose e publicar. Nada se perde: as facturas esperam e seguem quando voltar.

## 3-B. Repor uma cópia da base de dados numa escola que factura

Uma cópia reposta volta atrás no tempo: as facturas que saíram depois dela já estão na AGT e nas mãos das famílias, e o PJschool já não as conhece. Se emitisse logo, repetia os números. Por isso:

1. **Parar a API e o enviador** antes de repor.
2. **Repor a cópia** (`api/scripts/copia-seguranca.sh` tem o comando no fim).
3. **Dizer que se repôs, antes de voltar a ligar a API**, com o momento da cópia, com fuso horário, e um ficheiro fora da base que conta as reposições:
   ```bash
   npm run registar-reposicao -- 2026-12-28T02:15:00+01:00 /caminho/reposicoes.log
   ```
   Se disser «NÃO FICOU REGISTADO», não ligar a API.
4. **Ligar a API e o enviador.** Os pagamentos registam-se por facturar até a AGT confirmar os últimos números. Depois fecham-se as séries, chegam outras e a emissão abre sozinha.
5. **Recuperar o que falta:** o director vê em Pagamentos › Facturas as facturas que a cópia não trouxe. A escola procura os duplicados e regista outra vez os pagamentos, com o número de cada um.

Se alguém se esquecer do passo 3, a conferência do dia seguinte descobre-o e fecha a emissão, mas até lá podem ter saído números repetidos, que a AGT recusa.

O mesmo vale para voltar atrás no tempo no Neon (*point-in-time restore* ou um ramo antigo).

## 4. Passagem do Render para a VPS (feita a 19/12/2026)
1. Primeira publicação na VPS: os certificados HTTPS foram emitidos para `pjschool.tech`, `www.pjschool.tech` e `69-62-123-181.sslip.io`, e a API ligou-se ao Neon como `pjschool_app`.
2. O serviço `gestao-escolar-api` foi **suspenso** no Render. Não foi apagado: para o reactivar, abra **Render → gestao-escolar-api → Resume Service**.
3. O GitHub Pages deixou de publicar o site. Durante a passagem publicou uma página que reencaminhava `tonyhih.github.io/gest-oEscolar/#/…` para `pjschool.tech/#/…` e um `sw.js` que apagava a versão antiga guardada nos aparelhos.
   A 19/12/2026 o GitHub Pages foi desligado (o repositório passa a privado): o job saiu de `web.yml`, que agora só testa e constrói o site, e o endereço antigo deixa de responder.
4. As sessões abertas no endereço antigo têm de entrar de novo em `pjschool.tech`.

## 4-A. Cloudflare à frente da VPS
A Cloudflare fica entre os utilizadores e a VPS, com o DNS em modo *proxied* (nuvem laranja). O site e a API continuam na VPS, no mesmo endereço.

- **Ganhos:**
  - os ficheiros do site (`/assets/*`, com cache imutável) passam a vir do centro de dados da Cloudflare mais próximo, que em Angola é Luanda;
  - protecção contra ataques de tráfego;
  - o IP da VPS deixa de aparecer no DNS.
- **O que não muda:** as chamadas à API continuam a ir à VPS e ao Neon. O Caddy envia `Cache-Control: no-store` em todas as respostas da API, por isso nada da API fica em cache.
- **IP real do utilizador:**
  - o Caddy só aceita o cabeçalho `CF-Connecting-IP` quando o pedido vem de um endereço da Cloudflare (`trusted_proxies` no `web/Caddyfile`);
  - envia à API só esse IP em `X-Forwarded-For`, por isso o limite de tentativas de login continua a ser por utilizador;
  - um pedido directo à VPS não consegue fingir outro IP;
  - o job `cloudflare-ips` do workflow `vps.yml` avisa quando a lista oficial da Cloudflare muda.
- **Certificados:** o Caddy continua a renovar os certificados Let's Encrypt pela porta 80 (desafio HTTP-01, que passa pela Cloudflare). Na Cloudflare, o modo SSL/TLS deve ser **Full (strict)**.
- **IPv6:** o registo AAAA da VPS sai do DNS. A Cloudflare atende os utilizadores em IPv6 e liga-se à VPS por IPv4. Assim o Docker não esconde o IP real dos pedidos IPv6.

### Passos (feitos a 19/12/2026; a zona ficou activa às 01:09 UTC)
1. Criar uma conta gratuita em https://dash.cloudflare.com, adicionar `pjschool.tech` e escolher o plano **Free**.
2. Confirmar que a Cloudflare importou os registos `A @` e `CNAME www`, ambos com a nuvem laranja.
3. Mudar os nameservers do domínio no hPanel para `amy.ns.cloudflare.com` e `cory.ns.cloudflare.com`.
4. Na Cloudflare, abrir **SSL/TLS → Overview** e escolher **Full (strict)**.
5. Limitar as portas 80 e 443 da firewall da VPS aos endereços da Cloudflare (secção 2.2) e tirar `69-62-123-181.sslip.io` de `DOMINIOS`.
6. Impedir que a Cloudflare injecte o script do Web Analytics, que a CSP do site bloquearia: o Caddy envia `Cache-Control: no-cache, no-transform` na página inicial, e a Cloudflare não altera respostas com `no-transform`.

**Voltar atrás:** repor os nameservers da Hostinger (`aurora.dns-parking.com` e `nebula.dns-parking.com`) e, na firewall, voltar a abrir 80 e 443 a qualquer origem.

## 5. Notas
- **Latência:** a VPS fica em Manchester e o Neon em Frankfurt. Cada consulta à base acrescenta cerca de 15 a 20 ms de ida e volta. Um pedido típico faz poucas consultas, por isso o efeito é pequeno. Se for preciso, a base pode passar mais tarde para uma região mais próxima.
- **Recursos:** o plano KVM 1 tem 1 vCPU e 4 GB. A API e o Caddy usam menos de 300 MB em repouso, e `BD_POOL_MAX` limita as ligações ao Neon.
- **Segurança:** a API corre como `node`, sem root, e não está exposta, porque só o Caddy publica portas. O Caddy envia HSTS, `X-Frame-Options: DENY`, `frame-ancestors 'none'` e `nosniff`, e esconde o cabeçalho `Server`. A API confia em um salto de proxy (`trust proxy 1`), que é o Caddy.

## 6. Vigilância e avisos

- **Aviso quando o site cai.** O workflow `vigilancia.yml` corre de 10 em 10 minutos e confirma que `https://pjschool.tech/` e `/api/v1/saude` respondem. Faz três tentativas, com 30 s entre elas, antes de dar falha.
  - Quando falha, o GitHub envia um email a quem mudou o horário do workflow pela última vez. O email vai para o endereço de notificações dessa conta: em *Settings › Notifications › Actions*, deixar ligado «Only notify for failed workflows».
  - O GitHub pode atrasar as execuções agendadas alguns minutos nas horas de mais uso.
  - Para testar à mão: separador *Actions › Vigilância do pjschool.tech › Run workflow*.
- **Estado da API no Docker.** O `docker-compose` tem um `healthcheck` que chama `/api/v1/saude` dentro do contentor de 30 em 30 s. O Docker Manager da Hostinger mostra a API como *healthy* ou *unhealthy*.
  - O `restart: unless-stopped` reinicia a API quando o processo termina. Uma API que fica *unhealthy* sem terminar não é reiniciada sozinha: o aviso por email é que chama alguém.

