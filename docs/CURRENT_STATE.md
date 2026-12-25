# Estado actual do PJschool (diagnóstico antes da refatoração)

**Data:** 21 de Dezembro de 2026 · **Commit analisado:** `d26d697` (branch `main`, PR #135)
**Âmbito:** só leitura. Este documento não altera código. Cada afirmação indica o ficheiro em que se baseia; o que não ficou claro está marcado como **Dúvida**.

> **Nota importante:** a refatoração para POO já começou. O documento [docs/08-arquitectura-alvo.md](08-arquitectura-alvo.md) (aprovado a 18 dez 2026) descreve uma migração gradual (*Strangler Fig*) para MVC com classes. Os módulos de **notas**, **matrículas** e **finanças dos alunos** já estão em domínio, casos de uso, repositórios, vistas e controladores de classes. Os outros **31 serviços** continuam no estilo antigo (funções com SQL directo). Este diagnóstico separa as duas zonas.

---

## 1. Tecnologias, versões e dependências

### 1.1 Base de dados (confirmação pedida)

- O código usa **PostgreSQL** através do controlador `pg` (`api/package.json`, `api/src/config/bd.js`). Não há ORM: o SQL está escrito à mão nos serviços e repositórios.
- A versão indicada é o **PostgreSQL 16** (`README.md`, secção Stack; serviço `postgres:16` em `.github/workflows/api-testes.yml`).
- O alojamento no **Neon** aparece na documentação e nos exemplos, não no código: `README.md`, `api/.env.example` (cadeia `ep-xxxx…neon.tech`), `render.yaml` e o comentário em `api/src/bd/permissoes.js`.
- **Dúvida:** a cadeia de ligação real de produção (`DATABASE_URL`) não está no repositório (vem dos *Secrets* do GitHub, `deploy/docker-compose.yml`). Pelo código não é possível confirmar que a produção está hoje no Neon; só que é um PostgreSQL.

### 1.2 API (`api/package.json`)

| Peça | Versão | Uso |
|---|---|---|
| Node.js | ≥ 24 (`engines`; imagem `node:24-bookworm-slim` em `api/Dockerfile`) | Execução, módulos ES (`"type": "module"`) |
| Express | ^5.3.0 | HTTP |
| pg | ^8.23.1 | PostgreSQL |
| zod | ^4.6.7 | Validação de pedidos e do ambiente |
| jsonwebtoken | ^9.0.3 | Sessões (JWT HS256) |
| bcrypt | ^6.0.0 | Hash das palavras-passe (custo 12, `api/src/services/autenticacao.js`) |
| helmet, cors, express-rate-limit | ^8.3.0, ^2.8.6, ^8.7.6 | Cabeçalhos, CORS, limites de pedidos |
| pdfkit | ^0.21.0 | PDFs (em *worker threads*, `api/src/pdf/PoolPdf.js`) |
| vitest, supertest, @electric-sql/pglite | ^5.1.2, ^7.3.2, ^0.6.3 | Testes (PostgreSQL em memória com PGlite) |

### 1.3 Front-end (`web/package.json`)

| Peça | Versão | Uso |
|---|---|---|
| Vue | ^3.5.45 | SPA com `<script setup>` |
| Vue Router | ^5.7.5 | Rotas com *hash history* (`web/src/router/index.js`) |
| Pinia | ^4.1.1 | Só 2 *stores*: `autenticacao.js` e `portal.js` |
| Bootstrap | ^5.3.8 | Estilos |
| Vite | ^7.3.8 | Build; gera o *service worker* a partir de `web/sw-modelo.js` (`web/sw-plugin.js`) |
| fflate, qrcode | ^0.8.4, ^1.5.4 | Ficheiros Excel (mini-pautas) e códigos QR |
| vitest, @vue/test-utils, jsdom, fake-indexeddb | — | Testes |

### 1.4 Infra-estrutura e CI

- Produção em `pjschool.tech`: dois contentores Docker (`api` e `web` com Caddy) na VPS da Hostinger, atrás da Cloudflare (`deploy/docker-compose.yml`, `docs/10-vps-hostinger.md`).
- A API corre as migrações e cria o primeiro administrador **em cada arranque** do contentor (`api/docker-arranque.sh`, linhas 16–18). Se não houver `JWT_SECRET`, gera um e guarda-o no volume `/dados`.
- `render.yaml` e `docs/06-publicacao.md` descrevem a publicação anterior (Render e GitHub Pages). **Dúvida:** não é claro se `render.yaml` ainda é usado ou se pode ser removido.
- Workflows: `api-testes.yml` (testes da API, com PostgreSQL 16 real para `tests/bd/ligacao-postgres.test.js`), `web.yml` (testes e build da web), `seguranca.yml` (gitleaks e `npm audit`), `vps.yml` (imagens no GHCR e publicação).
- Não há ESLint nem Prettier configurados (nenhuma dependência ou ficheiro de configuração em `api/` ou `web/`).

---

## 2. Estrutura de pastas

### 2.1 Back-end (`api/`, ~13 100 linhas em `src/`)

```
api/
  migrations/        36 ficheiros SQL (001 a 036), aplicados por ordem
  scripts/           migrar.js, seed.js, criar-admin.js, primeiro-admin.js, dev-memoria.js
  src/
    app.js           criarApp({ bd, config }): Express, helmet, CORS, ligação por pedido
    servidor.js      arranque e encerramento
    config/          ambiente.js (Zod sobre process.env), bd.js (pool pg + LigacaoPostgres)
    infra/           LigacaoBase, ContextoEscola, PGlite para testes, AsyncLocalStorage do pedido
    routes/index.js  TODAS as rotas (203) num só ficheiro
    middleware/      autenticacao, autorizacao, validar, limites, idempotencia, erros
    controllers/     index.js: ~30 objectos-controlador para os serviços antigos (estilo antigo)
    controladores/   NotasController, MatriculasController, FinancasController (classes, estilo novo)
    services/        31 módulos de funções com SQL directo (estilo antigo)
    dominio/         avaliacao/, matriculas/, financas/, angola.js (estilo novo)
    aplicacao/       casos de uso de notas/, matriculas/, financas/ (estilo novo)
    repositorios/    RepositorioBase + Notas, Matriculas, Financas (estilo novo)
    vistas/          apresentadores JSON de notas, matrículas e finanças (estilo novo)
    pdf/             documentos.js (16 documentos), PoolPdf.js, trabalhador-pdf.js, gerador.js
    validacao/       esquemas.js (todos os esquemas Zod), comum.js, palavraPasse.js
    bd/              migracoes.js, particoes.js, permissoes.js, admin.js, seed.js e dados de demonstração
    util/            sql.js, regimes.js (atalhos para o domínio), extenso.js, telefone.js, etc.
  tests/             unit/ (13), integracao/ (52), bd/ (5)
```

Há duas convenções de nomes lado a lado: `controllers/` e `routes/` (inglês, estilo antigo) e `controladores/`, `repositorios/`, `vistas/` (português, estilo novo).

### 2.2 Front-end (`web/`, ~18 400 linhas em `src/`)

```
web/
  src/
    main.js, App.vue          App.vue (326 linhas): menu, topo, bloqueio, pesquisa, fila offline, logotipo
    router/index.js           rotas com meta.perfis (guarda no browser)
    api/cliente.js            cliente HTTP + cache offline + fila de envio + renovação do token
    stores/                   autenticacao.js (282 linhas), portal.js
    offline/                  armazem.js (IndexedDB), fila.js, estado.js, alternativas.js, preparar.js, porEnviar.js, persistente.js, segundoPlano.js, envioFila.js
    views/                    36 vistas + configuracao/ + portal/ (53 ficheiros .vue)
    components/               54 componentes (.vue), incluindo entrada/ e portal/
    composables/              usePedido, useEcra, useInstalar, useLogotipo, useDadosPortal
    util/                     33 módulos (regras de avaliação para pré-visualização, Excel, PIN, menus…)
    estilos/, estilos.css, publico/, directivas/, assets/
  funcionalidades/            8 páginas públicas estáticas (SEO)
  sw-modelo.js, sw-plugin.js  service worker
  e2e/fluxos.cjs              teste ponta a ponta com Playwright (1251 linhas)
  tests/                      33 ficheiros
```

Não existe uma camada de serviços ou repositórios no front-end: as vistas chamam a API directamente com URLs em texto (243 chamadas `api.get/post/…` em ficheiros `.vue`).

---

## 3. Tabelas, migrações e entidades do domínio

### 3.1 Migrações

- 36 ficheiros em `api/migrations/`, aplicados por `api/src/bd/migracoes.js`: cada ficheiro corre numa transacção e fica registado na tabela `migracoes`. **Não há migrações de reversão** (só "para a frente").
- As maiores: `001_inicial.sql` (549 linhas), `026_particao_ano_lectivo.sql` (221), `011_conselho_notas.sql` (127), `015_regimes_avaliacao.sql` (111), `008_pagamentos.sql` (91).
- Marcos: `019_seguranca.sql`, `023_sem_senhas_legiveis.sql`, `025_rls_escolas.sql` (Row-Level Security), `026_particao_ano_lectivo.sql` (notas e faltas particionadas por ano; apaga `notas_antiga` e `faltas_antiga`), `027_transicoes_estado.sql` (gatilhos com as máquinas de estados), `034_cobranca_plataforma.sql`, `035_acesso_restrito.sql`.

### 3.2 Tabelas (59 `CREATE TABLE`)

| Área | Tabelas |
|---|---|
| Plataforma e escolas | `escolas`, `escola_logotipos`, `plataforma_definicoes`, `cobranca_escolas`, `notas_cobranca`, `pedidos_palavra_passe_director`, `acessos_restritos` |
| Contas e segurança | `utilizadores`, `codigos_acesso`, `pedidos_acesso`, `sessoes_terminadas`, `tentativas_entrada`, `pedidos_idempotentes` |
| Estrutura de ensino | `anos_lectivos`, `trimestres`, `prolongamentos_trimestre`, `classes_catalogo`, `classes`, `cursos`, `planos_curriculares`, `plano_disciplinas`, `disciplinas`, `turmas`, `tempos`, `aulas` |
| Pessoas | `alunos`, `encarregados`, `aluno_encarregados`, `professores`, `professor_disciplinas`, `atribuicoes` |
| Matrículas | `matriculas`, `matricula_historico` |
| Avaliação | `notas` (+ `notas_outros`), `exames`, `avaliacoes_descritivas`, `datas_provas`, `publicacoes`, `conselhos_notas`, `votos_conselho`, `historico_escolar`, `estagios`, `quadros_honra`, `quadro_honra_fotografias` |
| Faltas | `faltas` (+ `faltas_outros`) |
| Finanças dos alunos | `rubricas`, `cobrancas`, `pagamentos`, `pagamento_itens` |
| Documentos e comunicação | `documentos`, `pedidos_documentos`, `avisos`, `avisos_lidos`, `avisos_equipa` |
| Auditoria | `auditoria` |
| Controlo | `migracoes` |

Vista única: `v_resultados_disciplina` (MFD, CF e nota final por disciplina), redefinida em `011`, `015` e `024`.

Características do esquema (`001_inicial.sql`, `025_rls_escolas.sql`, `docs/08-arquitectura-alvo.md`):
- `escola_id` em todas as tabelas de escola, com chaves estrangeiras compostas `(escola_id, id)`.
- RLS em todas as tabelas com `escola_id`; o papel `pjschool_app` não contorna a RLS.
- Tabelas que não se apagam (gatilho `impedir_alteracao`): `auditoria` (nem se altera), `notas`, `exames`, `matriculas`, `faltas`, `cobrancas`, `pagamentos`, `pagamento_itens`.
- Regras de cálculo **dentro da base de dados**: função `mac_ponderada` (`010`), coluna gerada `notas.mt` e gatilho `so_mac` (`015`), vista `v_resultados_disciplina`.

### 3.3 Entidades do domínio que já existem como classes

| Módulo | Classes (`api/src/dominio/…`) |
|---|---|
| Avaliação | `RegimeAvaliacao` e `RegimeEnsinoGeral`, `RegimeTecnicoProfissional`, `RegimeDescritivo`, `RegimeEstagio` (Strategy, `avaliacao/regimes.js`); `EstadoTrimestre`, `AcessoNotas`, `LancamentoNotas`, `CorrecaoNota`, `RegraTransicao`, `Pauta`, `EscalaNotas` |
| Matrículas | `EstadoMatricula` (State), `Matricula`, `LugaresTurma`, `AcessoMatriculas` |
| Finanças | `EstadoCobranca`, `EstadoPagamento` (State), `Cobranca`, `Pagamento`, `Dinheiro` (Value Object em cêntimos), `CalendarioPropinas` |

As restantes entidades (aluno, encarregado, turma, professor, falta, documento, aviso, conselho de notas, estágio, quadro de honra, utilizador, escola) **não têm classe**: são linhas da base de dados tratadas em funções dos serviços.

---

## 4. Onde está a lógica de negócio

| Zona | Ficheiros | Onde estão as regras |
|---|---|---|
| **Estilo novo** (notas, matrículas, finanças dos alunos) | `controladores/*` → `aplicacao/*` → `dominio/*` + `repositorios/*` → `vistas/*` | No domínio (classes) e em SQL nos repositórios |
| **Estilo antigo** (todo o resto) | `routes/index.js` → `controllers/index.js` → `services/*.js` | Nas funções dos serviços, misturadas com SQL, autorização e auditoria |
| **Base de dados** | `migrations/010`, `015`, `024`, `027` | MAC ponderada, MT, MFD, CF, transições de estado (gatilhos) |
| **PDFs** | `pdf/documentos.js` (1181 linhas) | Formatação e algumas regras de apresentação (cores de negativas, métodos de pagamento) |
| **Front-end** | `web/src/util/avaliacao.js`, `views/LancarNotasView.vue`, `views/NotasView.vue` | Pré-visualização de MAC, MT e CF enquanto o professor escreve; regras de colunas por regime |

O comentário no topo de `api/src/controllers/index.js` diz que os controladores "não têm regras de negócio". Isso confirma-se: as regras estão nos serviços. Os serviços maiores são `acessos.js` (715 linhas), `conselho.js` (545), `documentos.js` (422), `turmas.js` (365), `quadroHonra.js` (342) e `estrutura.js` (305). Em conjunto, os serviços têm 523 instruções `SELECT/INSERT/UPDATE/DELETE` escritas no código e 69 transacções explícitas.

`api/src/util/regimes.js` e as reexportações em `services/turmas.js` (linha 56) servem de ponte para os serviços antigos usarem o domínio novo.

---

## 5. Autenticação, perfis e permissões

**Autenticação** (`api/src/services/autenticacao.js`, `api/src/middleware/autenticacao.js`):
- Entrada com email, telemóvel ou n.º de processo e palavra-passe; bcrypt custo 12; *hash* fictício quando a conta não existe (tempo constante).
- JWT HS256 com emissor, audiência, `jti` e `sv` (versão da sessão). Validade `JWT_EXPIRA` (7 dias por omissão, `api/src/config/ambiente.js`) e renovação limitada a 7 dias desde a entrada (`tests/integracao/offline.test.js`).
- Em cada pedido: verifica o token, carrega o utilizador **em contexto de sistema** (vê todas as escolas), confirma que a conta e a escola estão activas e que a versão da sessão coincide, consulta `sessoes_terminadas` (o "Sair") e só depois põe o pedido no `ContextoEscola` do utilizador.
- A administração da plataforma tem uma entrada só sua (`#/plataforma/entrar`, opção `plataforma` da API): não aparece nas opções do ecrã de entrada, não tem ligações nem é indexada (`noindex`), e a conta não entra por nenhuma outra opção (`Entrada.contaDaOpcao`, em `api/src/dominio/autenticacao/Entrada.js`). Fica fora da procura antes de se comparar a palavra-passe, por isso a resposta é a de uma conta que não existe.
- Bloqueio por conta ao fim de 10 falhas (`services/tentativas.js`) e limite por IP (`middleware/limites.js`).
- Encarregados e alunos activam a conta com códigos de uso único guardados em HMAC (`services/acessos.js`, chave derivada em `app.js`).
- No browser, o token fica em `localStorage` (`web/src/stores/autenticacao.js`, linhas 20–33). O aparelho bloqueia ao fim de 5 minutos sem uso e desbloqueia com PIN de 6 algarismos ou biometria (`web/src/util/bloqueio.js`, verificador PBKDF2 guardado no aparelho).

**Perfis** (`api/src/middleware/autorizacao.js`): `admin_plataforma`, `director`, `subdirector_pedagogico`, `subdirector_administrativo`, `secretaria`, `coordenador`, `professor`, `encarregado`, `aluno`. O "director de turma" é um professor com turmas em `turmasDirigidas`.

**Permissões em três níveis:**
1. **Por rota**: `exigirPerfil(...)` em `api/src/routes/index.js`, com listas como `PEDAGOGICA`, `ADMINISTRATIVA`, `PERFIS_ESCOLA`.
2. **Por recurso**: dentro dos serviços (`obterTurmaAcessivel` em `services/turmas.js`, `exigirEncarregadoDaTurmaDirigida` em `services/direccaoTurma.js`, `exigirPropinasVisiveis` em `services/portal.js`) e, no estilo novo, em classes de domínio (`AcessoNotas`, `AcessoMatriculas`).
3. **Por escola**: `ContextoEscola` + RLS na base de dados (`api/src/infra/contexto-escola.js`, `025_rls_escolas.sql`).

Casos especiais: "acesso mestre" do director para lançar fora de prazo (`dominio/avaliacao/EstadoTrimestre.js`, `views/MestreView.vue`) e "acesso restrito" do administrador para mexer na palavra-passe dos directores (`services/acessoRestrito.js`, migração `035`).

No front-end, as mesmas listas de perfis estão repetidas em `meta.perfis` de `web/src/router/index.js` (só para a interface; o servidor volta a verificar).

---

## 6. Modo offline e sincronização

- **Ficheiros da aplicação:** o *service worker* (`web/sw-modelo.js`) guarda todos os ficheiros da versão em cache; a versão nova entra ao reabrir ou ao tocar em "Actualizar". A API nunca passa pelo *service worker*.
- **Dados lidos:** `web/src/api/cliente.js` guarda a última resposta de cada `GET` no IndexedDB, por utilizador (`web/src/offline/armazem.js`, loja `respostas`). Sem rede, devolve a resposta guardada.
- **Rede lenta (`ESPERA` em `cliente.js`):**
  - Se uma consulta com resposta guardada demora mais de 5 s, devolve a guardada (`ligacao.lenta`, aviso «Rede lenta») e guarda a da rede quando chegar (`ligacao.novosDados`). Com `ligacao.lenta` já marcada na página, as consultas seguintes com resposta guardada devolvem-na logo.
  - «Actualizar» (`refazerPagina` em `offline/estado.js`) sobe `ligacao.refazer`, que entra na `key` do ecrã em `App.vue`: a página monta-se de novo sem recarregar a aplicação, e durante 10 s as respostas guardadas desde que a rede ficou lenta servem sem esperar. As páginas com alterações por gravar registam-se com `vigiarPorGravar` e «Actualizar» pergunta antes.
  - `SEMPRE_ACTUAIS` (`/financas/*`, `/alunos/:id/financas`) não usa os dados guardados com a rede lenta, só sem rede.
  - Sem nada guardado, espera até 30 s.
  - Um registo espera 60 s e depois vai para a fila com a mesma `Idempotency-Key` do primeiro envio. Um corpo acima de `LIMITE_FILA` (200 KB) não vai para a fila e espera até 180 s.
  - A fila automática espaça as tentativas depois de cada falha (`esperaDepoisDe`: 30 s a 15 min); `online` e o regresso da ligação recomeçam do início.
  - A preparação do aparelho (`ligacao.aPreparar`) espera sempre pela rede e faz 3 pedidos ao mesmo tempo.
  - As respostas com mais de 30 dias são apagadas ao abrir e quando há rede, de todas as contas (`apagarRespostasAntigasDeTodos`). `limpar()` da sessão (expirada, inválida, PIN esquecido) apaga as respostas do utilizador (`apagarRespostasDe`) e mantém a fila.
- **Faltas com versão:** cada falta da lista traz `versaoAula` (a última alteração das faltas de presença da aula, anuladas incluídas). O `PUT` das faltas aceita `?versao=`; se as faltas da aula mudaram depois (por qualquer pessoa, a própria incluída: só o professor da disciplina as marca), responde 409 `CONFLITO_VERSAO`. A aula sem faltas à vista envia `1970-01-01T00:00:00.000Z`, que dá conflito se entretanto alguém marcou faltas. Na fila, `ComandoMarcarFaltas.substitui` tira a lista anterior da mesma aula, e um conflito deixa «Gravar por cima».
- **Browsers antigos:**
  - `vite.config.js` converte o código para Chrome 64, Safari/iOS 12, Firefox 67 e Edge 79.
  - `src/util/funcoesEmFalta.js` lista as funções recentes (uma por polyfill de `src/polyfills.js`; um teste confirma que coincidem) e `src/util/compatibilidade.js` só carrega os polyfills quando falta alguma.
  - O `sw.js` é convertido no build para os mesmos alvos (`sw-plugin.js`, esbuild): antes, o `??` impedia-o de se instalar no iOS 12 e 13. O service worker corre a mesma detecção e guarda os polyfills (`FICHEIROS_ANTIGOS`) só nos browsers que precisam deles.
  - `tests/swAparelhosAntigos.test.js` falha se o código usar funções recentes sem polyfill (por exemplo `structuredClone` ou `crypto.randomUUID` sem `?.`).
  - Os scripts em linha do `index.html` são ES5 (testado com acorn).
  - Se o arranque falhar por sintaxe ou por uma função em falta, ou se o browser não tiver módulos (`<script nomodule>`), aparece o aviso `#browser-antigo`.
  - **Gap em flex** (falta no Chrome 64–83 e no Safari até 14.0): `src/util/gapFlex.js` testa-o ao arrancar e põe a classe `sem-gap-flex` no `<html>`. As margens equivalentes vêm de `src/gapFlex.css` (classes `gap-N` do Bootstrap) e de `gap-flex.js`, um plugin PostCSS que gera as regras para o CSS próprio no build. Numa linha, os filhos a seguir ao primeiro levam a margem; com `flex-wrap`, todos levam margem à esquerda e por cima e o grupo compensa-a com margem negativa (as variáveis `--gap-pai` e `--gap-pai-topo` somam a compensação de um grupo dentro de outro). Elementos com caixa visível (fundo, borda, sombra, `card-header`, `btn`…) não são compensados, para não se deslocarem. As margens próprias dos filhos (`margin-top: auto`) ganham. O texto solto ao lado de um ícone é tratado por `ligarTextoSemGap` (`MutationObserver`).
  - `e2e/aparelhos.cjs` simula um browser sem gap (gap 0 em linha em cada elemento, depois a classe) e compara as posições de mais de 1200 grupos com as de antes, nas páginas públicas e de três contas, a 360 e 1280 px, com o menu aberto no telemóvel.
- **CSS do Bootstrap só com o que se usa:** `css-usado.js` passa o `bootstrap.min.css` pelo PurgeCSS no build (`src/**/*.vue`, `*.js`, `*.css` e `index.html`), com uma lista segura das classes montadas em código (`text-bg-`, `btn-`, `alert-`…). `tests/cssUsado.test.js` falha se uma classe do Bootstrap for montada a partir de partes que a lista não cobre. O JavaScript do Bootstrap (`collapse`) saiu: não era usado.
- **Estatística anónima dos aparelhos:** `contarAparelhoHoje` (`src/util/aparelho.js`), chamado 5 s depois de a aplicação abrir, envia uma vez por dia (`localStorage`, `pjschool:estatistica-dia`) `POST /estatistica/aparelho` com o browser, o sistema (versão principal), móvel, `semGapFlex` e `comPolyfills`, sem fila. A API (`routes/estatistica.js`, entrada pública com `contextoSistema` e limite de 300 por hora por IP; esquema Zod `.strict()` com valores fechados) soma um contador por dia na tabela `estatistica_aparelhos` (migração 059, RLS só para `pjschool_plataforma`). Não guarda utilizador, escola, IP nem user agent. O administrador vê `GET /plataforma/estatistica/aparelhos?dias=` na página **Aparelhos** (`AparelhosView.vue`). **Decisão:** o contador não vai para a auditoria (está em `tests/auditoria-lacunas.json`): não tem utilizador nem escola, e um registo por envio guardaria a hora de cada aparelho. A política de privacidade diz que se recolhe.
- **«Este aparelho»:** `src/util/aparelho.js` lê o browser e o sistema do user agent (só a versão principal; no Safari também a secundária) e testa o service worker, o IndexedDB, o gap em flex e os polyfills carregados (`polyfillsCarregados` em `compatibilidade.js`). Mostrado em `SemInternetView.vue`, com «Copiar para o suporte».
- **Escritas sem rede:** `POST/PUT/PATCH` vão para a loja `fila` com uma assinatura para não repetir o mesmo registo; `DELETE`, `/auth/*` e PDFs nunca ficam na fila (`cliente.js`, linhas 207 e 257).
- **Envio:** `web/src/offline/fila.js` envia por ordem de criação, com o cabeçalho `Idempotency-Key`. Pára sem rede, com 401, 429 ou 5xx; um registo recusado fica marcado com o motivo e os seguintes continuam.
- **Preparar sem rede:** `web/src/offline/preparar.js` guarda, ao entrar com rede, as páginas de trabalho de cada perfil, com as mesmas chaves que as páginas usam (professor: área, turmas, atribuições, faltas e até 60 grelhas do trimestre aberto). «Actualizar tudo agora» em `SemInternetView.vue` volta a correr isto.
- **O que está por enviar nas páginas:** `web/src/offline/porEnviar.js` junta a fila às respostas guardadas (faltas da aula, notas da grelha) e `RegistosPorEnviar.vue` lista os registos da página. Pagamentos por enviar têm recibo provisório (`util/reciboProvisorio.js`, `ReciboProvisorio.vue`).
- **Armazenamento persistente:** `web/src/offline/persistente.js` pede `navigator.storage.persist()` ao entrar e quando um registo fica na fila.
- **Envio com a aplicação fechada (Background Sync, Android):** com registos na fila, `web/src/offline/segundoPlano.js` guarda o token e o endereço da API na loja `respostas` (registo `__envio__` do utilizador, apagado por «Sair» como o resto) e regista a etiqueta `pjschool-fila`. Com a fila vazia, a página e o service worker apagam esse registo. O service worker corre `web/src/offline/envioFila.js` (juntado ao `sw.js` no build por `sw-plugin.js`) com as mesmas regras e a mesma `Idempotency-Key`, por isso a página e o service worker podem enviar ao mesmo tempo sem duplicar. Sem Background Sync (iPhone, Firefox), não faz nada. **Decisão:** o token fica no IndexedDB, como os dados que protege; é o mesmo token que já está no `localStorage`.
- **No servidor:** `api/src/middleware/idempotencia.js` guarda as respostas 2xx em `pedidos_idempotentes` durante 30 dias; um reenvio recebe a mesma resposta.
- **"Sair"** apaga do aparelho as respostas e a fila do utilizador, depois de avisar se houver registos por enviar (`web/src/App.vue`, linhas 70–77).
- **Conflitos:** não há detecção de conflitos. As notas gravam com `INSERT … ON CONFLICT DO UPDATE` (`repositorios/RepositorioNotas.js`, `gravarNotas`), sem versão nem data de modificação. **Dúvida:** uma grelha guardada sem rede e enviada mais tarde pode substituir uma correcção feita entretanto por outra pessoa (o trimestre publicado impede-o, `EstadoTrimestre.exigirLancavel`, mas antes da publicação nada o impede). Não encontrei um teste para este caso.

---

## 7. Auditoria

- Tabela `auditoria` (`001_inicial.sql`, linhas 466–489): escola, utilizador, entidade, id, acção, `antes` e `depois` em JSON, justificação e data. Só aceita inserções (gatilho `auditoria_so_insercao`).
- Uma só função escreve: `registar()` em `api/src/services/auditoria.js`, chamada **cerca de 110 vezes** em mais de 40 ficheiros (serviços e casos de uso), sempre à mão e dentro da transacção da alteração.
- Consulta: `listar()` no mesmo ficheiro (filtros por utilizador, turma, entidade e datas), usada pelo painel do Director (`web/src/views/AuditoriaView.vue`); o administrador tem a sua em `/plataforma/auditoria` (`services/cobranca.js`).
- Eventos de segurança (entradas falhadas, bloqueios, acessos recusados) **não** vão para a tabela: são linhas JSON na consola (`api/src/util/eventosSeguranca.js`).
- No lançamento de notas guarda-se só o `depois` (`aplicacao/notas/LancarNotas.js`); o valor anterior só se reconstrói pelos registos anteriores.
- **Dúvida:** como o registo é manual, não há garantia de que todas as alterações sejam auditadas. Não existe um teste que percorra as rotas de escrita e confirme que cada uma deixa registo.

---

## 8. Propinas, comparticipações e pagamentos

**Finanças dos alunos (estilo novo):**
- **Preçário:** `rubricas` de tipo `propina`, `emolumento` ou `outro`, por ano lectivo e opcionalmente por classe, com meses, dia de vencimento e percentagem de multa (`008_pagamentos.sql`). O CRUD está em `services/financas.js`.
- **Gerar propinas:** `aplicacao/financas/GerarPropinas.js` cria uma cobrança por mês para cada matrícula activa; os meses e o ano civil vêm de `dominio/financas/CalendarioPropinas.js`. O índice `cobrancas_propina_unica` evita duplicados.
- **Multa:** `Cobranca.multaEm(data)` aplica a percentagem da rubrica se o pagamento for depois do vencimento (`dominio/financas/Cobranca.js`).
- **Pagamento:** `Pagamento.registar()` paga **por inteiro** uma ou mais cobranças pendentes, com a multa calculada antes de as marcar pagas; o número do recibo é uma sequência por escola e ano (`dominio/financas/Pagamento.js`, `repositorios/RepositorioFinancas.js`). Valores em cêntimos com `Dinheiro`.
- **Estados:** cobrança pendente → paga ou anulada; paga → pendente se o pagamento for anulado; pagamento válido → anulado (`EstadoCobranca.js`, `EstadoPagamento.js`), repetidos em gatilhos (`027_transicoes_estado.sql`).
- **Relatórios, dívidas e recibos em PDF** continuam em `services/financas.js`, com os seus próprios conversores `centimos`/`kz` (linhas 15–16) em vez de `Dinheiro`.

**Cobrança da plataforma às escolas** (`services/cobranca.js`, estilo antigo): preço por aluno (da plataforma ou da escola) × alunos matriculados, notas de cobrança "NC n/ano" e registo de pago/não pago. Os valores são calculados com `Number` e `Math.round(… * 100) / 100` (linhas 14, 98, 103), sem `Dinheiro`.

**Comparticipações:** **Resolvido (22 dez 2026).** Decisão do António (22 dez 2026): a comparticipação é o que os alunos pagam nas escolas públicas e comparticipadas, como a propina nas privadas; o nome no ecrã fica «Propina» em todas; cada escola define o seu valor e a sua multa por atraso. O código já faz isto: não há regra própria para a natureza `'comparticipada'` nem para `'publica'`, e uma isenção continua a fazer-se anulando a cobrança com motivo (`aplicacao/financas/Anulacoes.js`).

---

## 9. Código duplicado, ficheiros grandes e responsabilidades misturadas

### 9.1 Duplicação

| O quê | Onde se repete |
|---|---|
| **Regras de avaliação** (MAC, MT, CF, "só MAC", nomes das provas) | SQL (`010`, `015`, `024`), domínio (`dominio/avaliacao/regimes.js`), atalhos (`util/regimes.js`), pré-visualização (`web/src/util/avaliacao.js`), regras de colunas em `web/src/views/LancarNotasView.vue` (`colunasDe`) e `NotasView.vue`, médias em `services/documentos.js` (linha 150) |
| **Conversão de dinheiro** | `dominio/financas/Dinheiro.js`, `services/financas.js` (linhas 15–16), `services/cobranca.js` (linha 14) |
| **Métodos de pagamento** | `CHECK` em `008_pagamentos.sql`, `dominio/financas/Pagamento.js`, duas tabelas de nomes em `pdf/documentos.js` (linhas 695 e 1010), `web/src/util/formatar.js` |
| **Listas de perfis** | `api/src/routes/index.js`, `api/src/middleware/autorizacao.js`, `web/src/router/index.js` |
| **Províncias e municípios** | `api/src/dominio/angola.js` e `web/src/util/angola.js` (cópias iguais, conferidas por um teste) |
| **Duas camadas de controladores** | `controllers/index.js` (objectos) e `controladores/*.js` (classes) |

### 9.2 Ficheiros demasiado grandes

| Ficheiro | Linhas | Problema |
|---|---|---|
| `api/src/pdf/documentos.js` | 1181 | 16 documentos diferentes num só módulo |
| `api/src/services/acessos.js` | 715 | Códigos de encarregados e alunos, activação, recuperação, pedidos de acesso, entrada antiga |
| `web/src/views/EntrarView.vue` | 589 | Entrada, escolha de perfil, carrossel, recuperação |
| `api/src/services/conselho.js` | 545 | Conselho de notas, votos, relatório e mini-pauta final |
| `web/src/views/DireccaoTurmaView.vue` | 513 | |
| `web/src/views/LancarNotasView.vue` | 511 | Filtro, grelha, regras de avaliação, rascunhos, colagem, Excel, telemóvel |
| `api/src/bd/seed.js` | 456 | Dados de demonstração dentro de `src/` |
| `api/src/services/documentos.js` | 422 | |
| `web/src/util/miniPautaExcel.js` | 423 | |
| `api/src/controllers/index.js` | 387 | ~30 controladores num ficheiro |
| `api/src/validacao/esquemas.js` | 379 | Todos os esquemas Zod |
| `api/src/routes/index.js` | 329 | As 203 rotas |

### 9.3 Responsabilidades misturadas

- **Serviços antigos** fazem tudo na mesma função: autorização por recurso, regra de negócio, SQL, transacção e auditoria (por exemplo `services/cobranca.js`, `actualizarDefinicoes`, linhas 35–60).
- **Um serviço que é middleware:** `services/acessoRestrito.js` exporta `exigirAcessoRestrito(req, res, next)` (linha 58), usado em `routes/index.js`.
- **Cliente HTTP do front-end** (`web/src/api/cliente.js`, 259 linhas) trata do HTTP, do token, da cache offline, da fila e das mensagens de erro.
- **`App.vue`** junta menu, bloqueio, pesquisa, avisos, fila offline e logotipo.
- **Dependências entre serviços:** por exemplo `portal.js` importa 8 serviços e `documentos.js` importa 6, incluindo `conselho.js`, que por sua vez importa `documentos.js` (dependência circular).
- **Estado global implícito:** `pdf/gerador.js` obtém a ligação do pedido por `AsyncLocalStorage` (`infra/pedido-actual.js`) em vez de a receber.

---

## 10. Violações dos pilares da POO e dos princípios SOLID

O estilo novo segue bem a POO (campos privados `#`, State, Strategy, Value Objects, repositórios com `ContextoEscola`). Os problemas concentram-se no estilo antigo e nalgumas fronteiras.

### 10.1 Pilares da POO

| Pilar | Situação | Exemplo |
|---|---|---|
| **Encapsulamento** | Fraco no estilo antigo: os dados circulam como linhas soltas e objectos simples, qualquer função os altera | `services/turmas.js` devolve linhas da base de dados com `camel()`; o utilizador `u` é um objecto simples passado a todas as funções |
| **Abstracção** | Não há abstracção para aluno, turma, professor, falta, documento, conselho | `services/conselho.js`, `services/faltas.js` |
| **Herança** | Usada com moderação e bem (`RepositorioBase`, `LigacaoBase`, `CasoDeUsoNotas`) | `repositorios/RepositorioBase.js` |
| **Polimorfismo** | Bem aplicado nos regimes; noutros sítios continuam `if` sobre o tipo | `dominio/avaliacao/regimes.js` (bom); `pdf/documentos.js` e vistas Vue com `if` sobre `classeDeExame`/`tecnico` |

### 10.2 SOLID

| Princípio | Violação | Ficheiros |
|---|---|---|
| **S** (responsabilidade única) | Serviços e componentes com várias razões para mudar | `services/acessos.js`, `pdf/documentos.js`, `controllers/index.js`, `web/src/api/cliente.js`, `views/LancarNotasView.vue`, `App.vue` |
| **O** (aberto/fechado) | Acrescentar um documento PDF obriga a mexer em `pdf/documentos.js`, `pdf/gerador.js` e no trabalhador; acrescentar um perfil obriga a mexer em listas espalhadas | `pdf/gerador.js`, `middleware/autorizacao.js`, `web/src/router/index.js` |
| **L** (substituição de Liskov) | **Dúvida (menor):** subclasses de `RegimeAvaliacao` lançam erros em métodos herdados (`RegimeDescritivo.exigirNotasNumericas`). Parece intencional (é a forma de recusar a operação), mas quem usa o tipo base tem de saber que pode falhar | `dominio/avaliacao/regimes.js` |
| **I** (segregação de interfaces) | Módulos com muitas funções exportadas que cada cliente usa em parte; o controlador antigo importa os 30 serviços | `services/acessos.js` (19 exportações), `controllers/index.js` |
| **D** (inversão de dependências) | O domínio depende da camada HTTP: 12 ficheiros de `dominio/` importam `middleware/erros.js`, cujos erros levam códigos HTTP (404, 403, 422, 409). Os serviços antigos dependem do `bd` concreto e de outros serviços, sem interfaces | `dominio/financas/Pagamento.js`, `dominio/avaliacao/regimes.js`, `middleware/erros.js` |

---

## 11. Testes existentes e cobertura aproximada

| Conjunto | Ficheiros | Casos (`it`/`test`) | Corre no CI |
|---|---|---|---|
| `api/tests/unit` | 13 | 121 | Sim |
| `api/tests/integracao` | 52 | 503 | Sim (PGlite em memória) |
| `api/tests/bd` | 5 | 42 | Sim (um deles com PostgreSQL 16 real) |
| `web/tests` | 33 | 233 | Sim |
| `web/e2e/fluxos.cjs` | 1 | fluxos com Playwright | **Não** (não está em `web.yml`) |

O `README.md` fala em "443 testes" da API; a contagem actual é maior (666 casos).

**Cobertura:** não há ferramenta de cobertura configurada (nenhum `@vitest/coverage-*`), por isso a cobertura é aproximada:
- **API, ao nível das rotas:** 197 das 203 rotas aparecem nos testes. As 6 que não encontrei pelo caminho: `GET /catalogo/classes`, `POST /matriculas/confirmacoes`, `PUT /turmas/:id/conselho/votos`, `POST /turmas/:id/conselho/fechar`, `POST /turmas/:id/conselho/reabrir`, `GET /turmas/:id/conselho/relatorio`. As do conselho estão testadas através de um caminho montado (`${base()}/votos` em `tests/integracao/conselho-notas.test.js`), por isso a falha real é menor.
- **API, domínio:** só os módulos migrados têm testes unitários (`dominio-avaliacao.test.js`, `dominio-matriculas-financas.test.js`, `notas-mvc.test.js`, `matriculas-financas-mvc.test.js`).
- **Front-end:** os testes cobrem sobretudo `util/`, `offline/` e a *store*. Só 4 ficheiros montam componentes, e só 3 componentes são importados (`BotaoApagar`, `CartaoAcesso`, `EscolherLocal`). Nenhuma das 53 vistas tem teste unitário.

---

## 12. Riscos de uma refatoração

1. **Regras de avaliação repartidas entre SQL, domínio e Vue.** Uma mudança de fórmula num sítio e não nos outros faz o ecrã mostrar uma nota e a pauta outra.
2. **Front-end sem testes de vistas e e2e fora do CI.** Mexer em `LancarNotasView.vue`, `NotasView.vue` ou `PortalNotasView.vue` não tem rede de segurança automática.
3. **Modo offline e idempotência.** Mudar URLs, métodos ou a forma das respostas parte os registos que já estão na fila dos telemóveis (`pedidos_idempotentes` compara método e caminho). Não há detecção de conflitos.
4. **RLS e `ContextoEscola`.** Um repositório novo ou uma consulta mal colocada no contexto de sistema ou plataforma pode mostrar dados de outra escola. Há testes (`tests/integracao/rls.test.js`, `isolamento-permissoes.test.js`), mas o contexto de sistema vê tudo.
5. **Migrações aplicadas sozinhas em cada arranque, sem reversão** (`api/docker-arranque.sh`). Um erro numa migração nova chega à produção na publicação seguinte.
6. **Partições por ano lectivo** (`026`, `bd/particoes.js`): as chaves únicas incluem `ano`; consultas e `ON CONFLICT` novos têm de o incluir.
7. **Gatilhos de estado na base de dados** (`027`): duplicam o State do domínio; mudar um sem o outro faz o `UPDATE` falhar na base de dados.
8. **Auditoria manual (cerca de 110 chamadas).** Ao mover código para casos de uso é fácil perder um `registar()`.
9. **Dinheiro em vírgula flutuante** na cobrança da plataforma (`services/cobranca.js`) e conversões próprias em `services/financas.js`.
10. **Testes com PGlite e não com o PostgreSQL de produção.** A maior parte dos testes não cobre o *pool*, as instruções preparadas nem o comportamento real do Neon.
11. **Dependências circulares entre serviços** (`documentos.js` ↔ `conselho.js`) dificultam mover um módulo sem o outro.
12. **Prazo:** o lançamento está previsto para 15 de Janeiro de 2027. Refatorar módulos sem testes perto dessa data aumenta o risco.

---

## 13. Dúvidas registadas

1. A produção está mesmo no Neon? O código só confirma PostgreSQL (secção 1.1).
2. ~~O que significa "comparticipação" no sistema?~~ Respondido a 22 dez 2026: a mesma regra da propina (secção 8).
3. Uma grelha de notas enviada mais tarde pelo modo offline pode substituir uma correcção feita entretanto? (secção 6).
4. Todas as alterações ficam na auditoria? Não há teste que o garanta (secção 7).
5. `render.yaml` e a publicação no Render ainda são usados?
6. As subclasses de `RegimeAvaliacao` que recusam operações são uma escolha consciente (LSP)?

---

## 14. Os 10 problemas mais graves, por impacto

1. **Regras de avaliação em quatro sítios** (SQL em `migrations/010`, `015`, `024`; `dominio/avaliacao/`; `web/src/util/avaliacao.js` e `views/LancarNotasView.vue`/`NotasView.vue`; `services/documentos.js`). Risco directo de notas diferentes entre ecrã, pauta e PDF.
2. **Cerca de 70% do código de negócio da API ainda no estilo antigo** (6200 linhas em `services/` contra ~2450 no estilo novo): 31 serviços com SQL, autorização, regras e auditoria na mesma função (`services/acessos.js`, `conselho.js`, `documentos.js`, `turmas.js`…). É aqui que está quase todo o trabalho da refatoração.
3. **Front-end sem testes de vistas e e2e fora do CI** (`web/tests`, `web/e2e/fluxos.cjs`, `.github/workflows/web.yml`). As partes mais usadas (lançar notas, portal) não têm protecção automática.
4. **Sincronização offline sem detecção de conflitos** (`RepositorioNotas.gravarNotas` com `ON CONFLICT DO UPDATE`, `web/src/offline/fila.js`). Possível perda silenciosa de correcções.
5. **O domínio depende da camada HTTP** (12 ficheiros de `dominio/` importam `middleware/erros.js` com códigos HTTP). Viola a inversão de dependências e prende o domínio ao Express.
6. **Auditoria manual e dispersa** (cerca de 110 chamadas a `registar()` em mais de 40 ficheiros, sem teste de cobertura das escritas). Fácil esquecer um registo ao refatorar.
7. **Dinheiro tratado de três formas** (`Dinheiro`, `centimos/kz` em `services/financas.js`, `Number` em `services/cobranca.js`). Erros de arredondamento na cobrança às escolas.
8. **Ficheiros e módulos demasiado grandes** (`pdf/documentos.js` 1181 linhas, `services/acessos.js` 715, `controllers/index.js` 387, `routes/index.js` 329, `EntrarView.vue` 589, `LancarNotasView.vue` 511).
9. **Migrações sem reversão aplicadas em cada arranque** (`api/docker-arranque.sh`, `bd/migracoes.js`), com partições e gatilhos de estado que duplicam o domínio (`026`, `027`).
10. **Acoplamento entre serviços e estado implícito**: dependência circular `documentos.js` ↔ `conselho.js`, `portal.js` com 8 serviços, ligação do pedido obtida por `AsyncLocalStorage` em `pdf/gerador.js`; e "comparticipações" sem modelo no código, a esclarecer antes de desenhar as finanças.
