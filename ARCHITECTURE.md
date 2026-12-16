# ARCHITECTURE — Sistema de Gestão Escolar

> **Como o produto é construído.** Fonte oficial de referência técnica; baseia-se em [PRD.md](PRD.md) e [DESIGN.md](DESIGN.md).
> Descreve a arquitectura **em produção**. O histórico das decisões está em [docs/02-arquitetura.md](docs/02-arquitetura.md), [docs/04-backend.md](docs/04-backend.md), [docs/05-frontend.md](docs/05-frontend.md) e [docs/06-publicacao.md](docs/06-publicacao.md).
> Legenda: ⚠️ suposição · 🔶 decisão que precisa de aprovação do autor

---

## 1. Tecnologias e justificações

| Camada | Tecnologia | Porquê | Alternativa rejeitada |
|---|---|---|---|
| Front-end | **Vue 3** (Composition API, `<script setup>`), **Vite**, **Vue Router** (hash), **Pinia**, **Bootstrap 5.3** | SPA leve, carregamento a pedido, sem servidor próprio; Bootstrap dá acessibilidade e tema escuro sem CSS próprio extenso | React/Next (mais pesado, precisa de servidor) |
| API | **Node.js 24**, **Express 5**, **Zod 4**, **jsonwebtoken**, **bcrypt 6**, **helmet**, **cors**, **express-rate-limit**, **pdfkit** | Express 5 envia erros de funções `async` para o tratador central; Zod valida e descarta campos; pdfkit é JavaScript puro | NestJS (complexidade a mais para uma pessoa) |
| Base de dados | **PostgreSQL 16** com o driver **`pg`** e **SQL escrito à mão** | Domínio muito relacional; chaves compostas para isolar escolas; índices parciais; `numeric` exacto; triggers "só inserção" | MongoDB (regras só no código), MariaDB (sem índices parciais), ORM (esconde o desenho) |
| Testes | **Vitest**, **Supertest**, **PGlite** (PostgreSQL em memória), **Playwright** (e2e) | Testes de integração reais sem instalar um servidor; correm no GitHub Actions | Mocks da BD (não testam as restrições) |
| Alojamento | **GitHub Pages** (SPA), **Render** (API, Frankfurt), **Neon** (PostgreSQL, Frankfurt) | Planos gratuitos; região mais próxima de Angola; ambos na mesma região | Plano pago (projecto académico) |
| CI/CD | **GitHub Actions** (testes da API e do front-end; publicação do Pages), **Render autoDeploy** do `main`, **Dependabot** mensal | Publicação sem passos manuais | — |

---

## 2. Visão geral e fluxo de dados

```mermaid
flowchart LR
    U[Utilizador<br/>browser ou telemóvel] -->|HTTPS| FE[SPA Vue 3<br/>GitHub Pages]
    FE -->|HTTPS + JSON<br/>Authorization: Bearer JWT| API[API Express 5<br/>Render · Frankfurt]
    API -->|SQL parametrizado<br/>TLS| DB[(PostgreSQL 16<br/>Neon · Frankfurt)]
    GH[GitHub Actions] -->|testes + build| FE
    GH -->|testes| API
    API -. autoDeploy do main .- GH
```

| Componente | Responsável por | Não faz |
|---|---|---|
| SPA | Ecrãs, navegação por perfil, validação de conveniência, previsões visuais | Decidir permissões; calcular notas oficiais |
| API | Autenticação, autorização, regras de negócio, auditoria, avisos, PDF | Guardar ficheiros (disco do Render é efémero) |
| PostgreSQL | Persistência, integridade (FK, `CHECK`, índices únicos, triggers), cálculo exacto das médias | — |

**Princípio:** o servidor é a única fonte da verdade. As médias, situações e totais vêm sempre da API (e as médias da própria base de dados).

### Fluxo de um pedido

```mermaid
sequenceDiagram
    participant C as SPA (api/cliente.js)
    participant M as Middleware
    participant Ct as Controlador
    participant S as Serviço
    participant D as PostgreSQL
    C->>M: PUT /api/v1/turmas/:id/disciplinas/:d/notas
    M->>M: helmet → cors → json (100 kb)
    M->>D: exigirAutenticacao: lê utilizador, escola, turmas dirigidas
    M->>M: exigirPerfil('professor')
    M->>M: validar(Zod) → req.dados
    M->>Ct: chama o controlador
    Ct->>S: serviço(bd, utilizador, dados)
    S->>D: verifica acesso ao recurso, grava, regista auditoria (transacção)
    S-->>Ct: resultado
    Ct-->>C: 200 JSON
```

---

## 3. Arquitectura do front-end

```
web/
  index.html                 lang="pt-AO"; aplica o tema claro/escuro antes de montar
  src/
    main.js                  Pinia → router → ligarSessao → mount (depois de router.isReady)
    App.vue                  barra de navegação por perfil, <RouterView>, rodapé
    estilos.css              ajustes ao Bootstrap (verde, foco, grelha de notas, impressão)
    api/cliente.js           ÚNICO ponto de acesso à API (token, ErroApi, 401/403 de sessão, CSV/PDF)
    stores/autenticacao.js   sessão em Pinia; token em sessionStorage; NOMES_PERFIL
    router/index.js          rotas com meta.perfis e meta.titulo; hash history; import() dinâmico
    composables/usePedido.js usePedido (leituras) e useAccao (gravações)
    components/              EstadoPedido, MensagemAccao, GrelhaHorario, AvisosPortal, secções da ficha do aluno
    util/                    formatar.js (pt-AO, dd/mm/aaaa, Kz), importacao.js (colar do Excel)
    views/                   um ficheiro por ecrã; configuracao/ com os separadores
  tests/                     Vitest (cliente, guardas, formatação, importação)
  e2e/fluxos.cjs             Playwright: fluxos reais por perfil, incluindo 360 px
```

Regras: nenhum ecrã usa `fetch` directamente; todos os ecrãs com dados usam `EstadoPedido`; todas as gravações usam `useAccao` + `MensagemAccao`.

---

## 4. Arquitectura do back-end

Arquitectura em camadas, **sem camada de repositórios** (o SQL vive nos serviços porque as consultas são específicas de cada caso).

```
api/
  src/
    servidor.js            lê o ambiente, cria o pool pg, criarApp, listen
    app.js                 criarApp({ bd, config }) — sem listen (testável); helmet, cors, json, rotas, 404, erros
    config/ambiente.js     valida as variáveis com Zod; termina se faltar alguma
    config/bd.js           Pool pg (TLS em produção), bd.query, bd.transaccao
    routes/index.js        TODAS as rotas (/api/v1): autenticação → perfil → validação → controlador
    controllers/index.js   adaptadores de uma linha: req.dados → serviço → resposta
    services/              regras de negócio + SQL, um ficheiro por área (turmas, notas, faltas, financas, ...)
    middleware/            autenticacao, autorizacao (exigirPerfil, PERFIS_ESCOLA, GESTAO), validar, erros, limites
    validacao/             esquemas Zod (comum.js, esquemas.js)
    util/sql.js            inserir, actualizar, paginar, colunas, camel (identificadores verificados)
    pdf/                   base.js (cabeçalho oficial, tabelas) e documentos.js
    bd/                    migracoes.js, seed.js, admin.js, historico-demo.js
  migrations/              001…009 *.sql, aplicadas por ordem; nunca se editam depois de aplicadas
  scripts/                 migrar, seed, dev-memoria (PGlite), primeiro-admin, criar-admin, copia-seguranca.sh
  tests/                   unit/, bd/, integracao/ (Supertest + PGlite com o seed)
```

Assinatura dos serviços: `funcao(bd, utilizador, ...argumentos)`. O `utilizador` (de `req.utilizador`) traz `escolaId`, `perfil`, `professorId` e `turmasDirigidas`.

---

## 5. Interacção com a base de dados

- **SQL parametrizado sempre** (`$1, $2…`). Nomes de colunas só a partir de chaves conhecidas, convertidos por `colunas()` e verificados por expressão regular em `util/sql.js`.
- **Transacções** com `bd.transaccao(async (c) => …)` sempre que uma operação grava mais de uma linha (ex.: matrícula + histórico + auditoria; pagamento + itens + aviso).
- **Concorrência:** `SELECT … FOR UPDATE` na turma (capacidade) e na escola (número do recibo).
- **Tipos:** `numeric` chega como número (`types.setTypeParser(1700)`); `date` fica como texto `aaaa-mm-dd` (sem fusos).
- **Cálculo das notas na BD:** coluna gerada `notas.mt` e vista `v_resultados_disciplina` (MFD/CF exactas, `round` só no fim). A decisão de transição está em `services/avaliacao.js`.
- **Migrações** aplicadas no arranque do Render (`npm run migrar:producao`, idempotente). Alterações ao esquema = **nova migração numerada**.

Modelo completo em [DATABASE.md](DATABASE.md).

---

## 6. Autenticação e autorização

| Aspecto | Decisão |
|---|---|
| Token | JWT HS256, validade `JWT_EXPIRA` (8 h), `issuer` `gestao-escolar-api`, `audience` `gestao-escolar-web`, algoritmo fixo |
| Conteúdo | Só `sub` (id). Perfil, escola, estado e turmas dirigidas lidos **da BD em cada pedido** |
| Browser | `sessionStorage` + Pinia (fecha com o separador) |
| Palavra-passe | bcrypt custo 12; mínimo 8; provisória com troca obrigatória (403 `TROCAR_PALAVRA_PASSE` até trocar) |
| Login | 5 falhas por IP em 15 min (429); mensagem genérica; hash fictício quando o email não existe |
| Escola inactiva / conta inactiva | Não entra |

### Três barreiras de autorização
1. **Perfil** — `exigirPerfil(...)` na rota.
2. **Recurso** — nos serviços: pertence à escola do utilizador? é o professor desta disciplina? é o director desta turma? é coordenador deste curso? Outra escola → **404**.
3. **Base de dados** — chaves estrangeiras compostas `(escola_id, …)`.

### Matriz de permissões (conforme o código)

| Recurso | AP | DE | SE | CO | DT | PR | EE/AL |
|---|---|---|---|---|---|---|---|
| Escolas | CRU | — | — | — | — | — | — |
| Utilizadores da escola | — | CRU | — | — | — | — | — |
| Ano lectivo, classes, tempos, dados da escola | — | CRU | L | L | L | L | — |
| Cursos, disciplinas, planos | — | CRU | L | CRU¹ | L | L | — |
| Alunos e encarregados | — | L | CRU | L | L² (sem dados sensíveis) | — | — |
| Professores | — | CRU | CRU | L | — | — | — |
| Turmas | — | CRU | CRU | L | L² | L³ | — |
| Atribuições e horários | — | CRU | L | CRU¹ | L² | L³ | — |
| Matrículas | — | L | CRU | — | L² | — | — |
| Notas (lançar) / exames | — | — | exame | — | — | CU³ | — |
| Publicar trimestre | — | ✓ | — | — | ✓² | — | — |
| Corrigir nota publicada | — | ✓ | — | — | — | — | — |
| Pautas | — | L | L | L¹ | L² | L³ | — |
| Faltas | — | L + anular vermelha | — | — | L + justificar² | CU³ | — |
| Documentos, histórico, termos, certificados | — | CRU | CRU | — | — | mini-pauta³ | — |
| Preçário, gerar propinas, anular | — | ✓ | L | — | — | — | — |
| Pagamentos e recibos | — | CR | CR | — | — | — | — |
| Contas do portal | — | C | C | — | — | — | — |
| Estágio e TFC | — | CRU | CRU (sem TFC) | CRU¹ | — | — | — |
| Painel, auditoria | — | L | — | — | — | — | — |
| Portal | — | — | — | — | — | — | L (só os seus) |

L = ler · C = criar · R = consultar · U = actualizar ("apagar" = desactivar) · ¹ só nos seus cursos · ² só nas turmas que dirige · ³ só nas turmas e disciplinas atribuídas

> 🔶 Esta matriz corrige `docs/02-arquitetura.md`, que atribuía à coordenação "CRU" em turmas (ver PRD D2).

---

## 7. Arquitectura da API

- Base `/api/v1`, JSON UTF-8, nomes de recursos no plural e em português.
- Acções que não são CRUD: sub-recurso com verbo (`POST /matriculas/:id/anular`).
- **Sem `DELETE`** (o CORS nem o permite). "Apagar" é `estado: "inactivo"` ou anular com motivo.
- Paginação `?pagina=&limite=` → `{ dados, pagina, limite, total }`.
- Erro único `{ mensagem, codigo, detalhes? }`.
- Contrato completo: [docs/openapi.yaml](docs/openapi.yaml); convenções e catálogo: [API.md](API.md).

---

## 8. Serviços externos

| Serviço | Uso | Falha e efeito |
|---|---|---|
| Neon | PostgreSQL gerido | API responde 500 "Erro interno."; sem dados em cache |
| Render | Corre a API; aplica migrações e cria o 1.º administrador no arranque | Plano gratuito adormece após ~15 min ⚠️ — primeiro pedido lento |
| GitHub Pages | Serve a SPA estática | — |
| GitHub Actions | Testes e publicação | Um teste vermelho bloqueia a publicação do front-end |

Não há email, SMS, pagamentos online nem integrações com o MED (fora do âmbito).

---

## 9. Arquitectura de IA

**Não aplicável no produto.** O sistema não usa modelos de IA em tempo de execução.
O desenvolvimento é assistido por um agente de programação, que segue [AGENTS.md](AGENTS.md).

---

## 10. Configuração do ambiente

| Variável | Onde | Obrigatória | Descrição |
|---|---|---|---|
| `NODE_ENV` | Render | sim | `production` (activa TLS na BD e `trust proxy`) |
| `PORT` | Render | não | Por omissão 3000 |
| `DATABASE_URL` | Render | **segredo** | Cadeia de ligação do Neon com `sslmode=require` |
| `JWT_SECRET` | Render | **segredo** | ≥ 32 caracteres; gerado pelo Render |
| `JWT_EXPIRA` | Render | não | `8h` |
| `CORS_ORIGENS` | Render | sim | `https://tonyhih.github.io` (só a origem, sem caminho; várias separadas por vírgula) |
| `ADMIN_EMAIL`, `ADMIN_NOME` | Render | só no 1.º arranque | Criam o primeiro administrador se não existir |
| `VITE_API_URL` | GitHub Actions (variável) / `web/.env` | sim no build | URL da API (`…/api/v1`) |

Desenvolvimento local sem PostgreSQL: `cd api && npm run dev:memoria` (PGlite + seed) e `cd web && npm run dev`.

---

## 11. Tratamento de erros

| Origem | Tradução |
|---|---|
| Zod | 400 `VALIDACAO` com `detalhes[{ campo, mensagem }]` |
| JSON mal formado / corpo > 100 kb | 400 / 413 |
| JWT ausente, inválido ou expirado | 401 `NAO_AUTENTICADO` |
| Perfil ou recurso não permitido | 403 `PROIBIDO` (ou 404 se for de outra escola) |
| `ErroAplicacao` dos serviços | `naoEncontrado` 404 · `conflito` 409 · `regra` 422 |
| PostgreSQL `23505` / `23503` / `23514` / `22P02` / `P0001` | 409 `DUPLICADO` / 404 `REFERENCIA` / 422 `RESTRICAO` / 400 / 422 `REGRA` |
| Qualquer outro | 500 "Erro interno." (detalhe só nos logs do Render) |

No front-end, `ErroApi` normaliza tudo (estado 0 = sem ligação); 401 termina a sessão; `TROCAR_PALAVRA_PASSE` leva ao ecrã de troca.

---

## 12. Limites de segurança

- **Confiança:** nada do cliente é confiável. A escola vem sempre da conta; `escolaId` enviado pelo cliente é ignorado; o Zod descarta campos não previstos (sem atribuição em massa).
- **Cabeçalhos:** helmet; `X-Powered-By` desligado; CORS com lista branca; corpo ≤ 100 kb.
- **Dados de menores:** o professor/DT não recebe morada, documento, telefone nem naturalidade; o administrador só vê totais.
- **Integridade:** triggers impedem `DELETE` em notas, exames, matrículas, faltas, cobranças, pagamentos e itens; auditoria e documentos só aceitam inserções.
- **Segredos:** só nas variáveis do Render; nunca no repositório nem nos logs.
- **Limitação conhecida:** o GitHub Pages não permite cabeçalhos HTTP (sem CSP no front-end); mitigado pelo escape do Vue e pelo `sessionStorage`.

---

## 13. Estratégia de testes e de publicação

### Testes
| Nível | Ferramenta | O que cobre |
|---|---|---|
| Unitários (API) | Vitest | Transição (`avaliacao.js`), valores por extenso |
| Base de dados | Vitest + PGlite | Restrições, vista de resultados, primeiro administrador |
| Integração (API) | Supertest + PGlite + seed | Cada rota: permissões, isolamento entre escolas, regras de negócio, PDF, CSV |
| Unitários (web) | Vitest | Cliente HTTP, guardas, formatação, importação |
| E2E | Playwright (`web/e2e/fluxos.cjs`) | Fluxos por perfil, incluindo telemóvel 360 px |

Obrigatório em cada alteração: os testes da área tocada + um teste de permissões/isolamento se houver rota nova.

### Publicação
1. Pull request → GitHub Actions corre `npm test` na API e `npm test && npm run build` no front-end.
2. Merge no `main` → Render faz deploy (migrações + primeiro admin + `npm start`) e o workflow publica o GitHub Pages.
3. Verificar `/api/v1/saude` e a checklist de [docs/06-publicacao.md §3](docs/06-publicacao.md).

---

## 14. MVP e escalabilidade futura

| Agora (MVP) | Quando for preciso |
|---|---|
| Uma base de dados partilhada com `escola_id` | Row-Level Security como 3.ª barreira (🔶 PRD D4) |
| Render gratuito (adormece) | Plano pago, ou mover a API para perto da BD |
| Um utilizador de BD com todas as permissões | Utilizador da aplicação sem `DELETE`/DDL e outro para migrações |
| PDF gerados no pedido | Fila de geração se as pautas ficarem lentas |
| Avisos de propina gerados ao abrir o portal | Tarefa agendada diária |
| Sem cache | Cache HTTP nas listas de configuração |
| Sem email/SMS | Fornecedor de envio, com fila e repetição |

Nenhuma destas mudanças é necessária para o MVP. Não introduzir microsserviços, filas ou caches sem uma medição que o justifique.
