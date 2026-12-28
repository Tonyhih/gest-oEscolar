# Fase 2: Arquitectura e contrato da API

**Projeto:** PJschool, sistema de gestão escolar (Angola, várias escolas)
**Estado:** aprovado (actualizado para PostgreSQL)
**Data:** 2026-11-08
**Base:** [00-enquadramento.md](00-enquadramento.md) · [01-requisitos.md](01-requisitos.md) · Contrato completo: [openapi.yaml](openapi.yaml)

---

## 1. Visão geral

```mermaid
flowchart LR
    U[Utilizador<br/>browser ou telemóvel] -->|HTTPS| FE[SPA Vue 3<br/>GitHub Pages]
    FE -->|HTTPS + JSON<br/>Authorization: Bearer JWT| API[API Express 5<br/>Render]
    API -->|SQL via pg<br/>TLS| DB[(PostgreSQL<br/>Neon)]
    GH[GitHub Actions] -->|build e testes| FE
    GH -->|testes| API
```

| Componente | Responsabilidade | Não faz |
|---|---|---|
| SPA (Vue 3) | Ecrãs, navegação por perfil, validação de conveniência nos formulários | Não decide permissões nem calcula notas oficiais |
| API (Express 5) | Autenticação, autorização, regras de negócio, cálculo de notas, auditoria | Não guarda ficheiros (o disco do Render é efémero) |
| PostgreSQL (Neon) | Persistência; integridade com chaves estrangeiras, `CHECK` e índices únicos; cálculo exacto das médias | — |

**Princípio:** o servidor é a única fonte da verdade. As médias que o front-end mostra vêm sempre da API.

---

## 2. Estrutura do back-end

```
api/
  src/
    app.js                 cria a aplicação Express (sem listen, para os testes)
    servidor.js            liga à BD e faz listen
    config/                ambiente.js (valida as variáveis com Zod), bd.js (pool pg, emTransaccao)
    bd/                    migracoes.js (aplica migrations/*.sql), seed.js
    util/sql.js            inserir, actualizar, paginar, camel (SQL sempre parametrizado)
    routes/index.js        todas as rotas, montadas em /api/v1 (autenticação → perfil → validação → controlador)
    infra/                 ContextoEscola e a ligação por pedido (RLS, fase 1)
    -- Módulos já em MVC com classes (notas e pautas, fase 2; doc 08, D2) --
    dominio/avaliacao/     regras sem SQL nem HTTP: regimes (Strategy), EstadoTrimestre, AcessoNotas,
                           LancamentoNotas, CorrecaoNota, RegraTransicao, Pauta, EscalaNotas
    repositorios/          RepositorioBase (exige ContextoEscola), RepositorioNotas e a unidade de trabalho
    aplicacao/notas/       casos de uso: ObterGrelhaNotas, LancarNotas, LancarExames, LancarDescritivas,
                           PublicarTrimestre, CorrigirNota, ObterPautaTrimestral/Final, ExportarPautaFinal
    vistas/notas/          apresentadores JSON e CSV (o PDF está em pdf/)
    controladores/         NotasController
    -- Restantes módulos (ainda no formato original) --
    controllers/index.js   lê o pedido validado (req.dados), chama o serviço, responde
    services/              regras de negócio e consultas SQL, um ficheiro por área
      avaliacao.js         decidirTransicao (atalho para dominio/avaliacao/RegraTransicao) e notaNecessaria
      matriculas.js        regras de matrícula e confirmação
      auditoria.js         registar(alteração)
    middleware/
      autenticacao.js      exigirAutenticacao (JWT → utilizador da BD)
      autorizacao.js       exigirPerfil(...perfis), exigirProfessorDaTurma
      validar.js           validar(esquemaZod, 'body' | 'query' | 'params')
      erros.js             tratarErros, ErroAplicacao
      limites.js           limitação de pedidos do login
    validacao/             esquemas Zod por recurso
  tests/
    unit/                  domínio, casos de uso com dependências falsas, vistas, services/*
    bd/                    restrições e vista de resultados, com PGlite (PostgreSQL em memória)
    integracao/            Supertest + PGlite
  migrations/              001_inicial.sql, 002_..., aplicadas por ordem
  scripts/                 migrar.js, seed.js
```

### Fluxo de um pedido

```mermaid
sequenceDiagram
    participant C as SPA
    participant M as Middleware
    participant Ct as Controlador
    participant S as Serviço
    participant D as PostgreSQL
    C->>M: PUT /api/v1/turmas/:id/disciplinas/:d/notas
    M->>M: helmet, cors, json, limites
    M->>D: exigirAutenticacao: lê utilizador e escola
    M->>D: exigirProfessorDaTurma: é o professor atribuído?
    M->>M: validar(esquemaNotas)
    M->>Ct: req.utilizador, req.body validado
    Ct->>S: lancarNotas(escolaId, turmaId, disciplinaId, notas)
    S->>D: lê configuração da classe, grava notas, grava auditoria
    S-->>Ct: notas com MT calculada
    Ct-->>C: 200 JSON
```

---

## 3. Várias escolas (isolamento)

1. `exigirAutenticacao` verifica o JWT e **lê o utilizador da base de dados**. Daí saem o `perfil`, a `escola` e o estado da conta e da escola. O token só traz o `id`.
2. As rotas da escola não têm `:escolaId` na URL. A escola é sempre `req.utilizador.escola`.
3. Todos os serviços recebem `escolaId` como primeiro argumento e usam-no em **todas** as consultas:
   ```javascript
   const { rows } = await bd.query(
     'SELECT * FROM alunos WHERE id = $1 AND escola_id = $2', // sempre parâmetros, nunca concatenar texto
     [alunoId, escolaId],
   );
   if (!rows[0]) throw new ErroAplicacao('Aluno não encontrado.', 404);
   ```
   Como segunda barreira, as chaves estrangeiras compostas `(escola_id, id)` impedem, na própria base de dados, que uma matrícula, nota ou falta ligue registos de escolas diferentes.
4. Um recurso de outra escola responde **404** e não 403, para não revelar que existe.
5. O administrador da plataforma usa só as rotas `/plataforma/*` e não tem acesso às rotas da escola.
6. Testes de integração com duas escolas fictícias verificam o isolamento em cada recurso.

---

## 4. Autenticação e autorização

| Aspeto | Decisão |
|---|---|
| Token | JWT `HS256`, `issuer` e `audience` fixos. A sessão dura no máximo **7 dias desde a última entrada com a palavra-passe** (ou um código de activação ou recuperação): `auth_time` no token, e `/auth/renovar` troca o token sem passar desse limite |
| Conteúdo do token | `sub` (id do utilizador) e `sv` (versão da sessão). O perfil e a escola são lidos da BD em cada pedido; se a versão não coincidir, a sessão termina |
| Bloqueio do aparelho | A sessão guardada não basta para usar a aplicação: na primeira entrada em cada aparelho define-se um **PIN de 6 algarismos**, um por conta (fica no aparelho depois de «Sair»: sem sessão não abre nada; só se apaga com o PIN esquecido ou 5 erros) (os PIN de 8, escolhidos enquanto o PIN teve 8, desbloqueiam uma última vez e a aplicação pede logo um de 6) (e, se o aparelho tiver, a impressão digital ou o rosto, por WebAuthn). O PIN é pedido ao abrir e depois de **5 minutos sem uso**; enquanto é pedido, a aplicação não está na página: ao abrir nem se monta, e a meio do uso sai do HTML e volta como estava (`web/src/components/AreaProtegida.vue`). As consultas à API e aos dados guardados esperam pelo PIN (`web/src/api/cliente.js`), menos `/auth/eu`, que confirma a sessão e dá o nome que esse ecrã mostra; os registos por enviar continuam a seguir. Ao fim de **5 PIN errados** a sessão termina (também no servidor) e é preciso a palavra-passe. O PIN não fica guardado: só um verificador PBKDF2-SHA256 com sal (`web/src/util/bloqueio.js`). É um bloqueio do ecrã: protege de quem pega no aparelho desbloqueado, não de quem já controla o aparelho. A API não conhece o PIN, e o token e os dados para usar sem internet ficam no browser sem cifra: quem abrir as ferramentas do browser neste aparelho chega a eles sem o PIN |
| Guardar no browser | `localStorage` (sessão até 7 dias desde a palavra-passe, para abrir sem internet; «Sair» apaga-a; o PIN fica), IndexedDB (dados consultados e registos por enviar, por utilizador) e store Pinia. Um service worker guarda os ficheiros da aplicação e, no Android, envia a fila com a aplicação fechada (Background Sync). O site publicado tem uma política de segurança de conteúdo (CSP): só corre os seus scripts e só fala com a API |
| Palavra-passe | bcrypt, custo 12, mínimo de 8 caracteres, sem sequências nem as mais usadas; a gerada pelo sistema não obriga a troca, muda-se no Perfil. Mudar a palavra-passe (troca, reposição, activação, recuperação) muda a versão da sessão: as sessões abertas noutros aparelhos terminam |
| Login | 20 tentativas falhadas por 15 min por IP, num só contador para login, activação e recuperação (escolas e redes móveis partilham IPs); 10 falhas com o mesmo email, telemóvel ou n.º de processo bloqueiam esse identificador 15 min, exista ou não a conta; mensagem genérica "Email ou palavra-passe incorrectos." |

### Matriz de permissões (resumo)

| Recurso | AP | DE | SE | CO | DT | PR |
|---|---|---|---|---|---|---|
| Escolas | CRUD | — | — | — | — | — |
| Utilizadores da escola | — | CRUD | — | — | — | — |
| Ano lectivo, classes, avaliação | — | CRUD | L | L | L | L |
| Cursos, disciplinas, planos | — | CRUD | L | CRUD¹ | L | L |
| Alunos e encarregados | — | L | CRUD | L | L² | — |
| Turmas e atribuições | — | CRUD | CRU | CRU¹ | L² | L³ |
| Matrículas | — | L | CRUD | — | L² | — |
| Notas (lançar) | — | — | — | — | — | CU³ |
| Notas (publicar) | — | ✓ | — | — | ✓² | — |
| Notas (corrigir publicada) | — | ✓ | — | — | — | — |
| Pautas | — | L | L | L¹ | L² | L³ |
| Faltas | — | L | L | — | L + justificar² | CU³ |
| Faltas vermelhas | — | L + anular | — | — | L² | C³ |
| Carga horária e distribuição | — | CRU | — | CRU¹ | — | — |
| Histórico escolar, termos, declarações, certificados | — | CRU | CRU | — | — | — |
| Preçário e geração de propinas | — | CRUD | L | — | — | — |
| Pagamentos e recibos | — | CR + anular | CR | — | — | — |
| Contas do portal | — | C | C | — | — | — |
| Estágio e TFC | — | L | CRU | CRUD¹ | — | — |
| Auditoria | — | L | — | — | — | — |

L = ler · C = criar · R = ler · U = actualizar · D = desactivar
¹ só nos seus cursos ou classes · ² só nas turmas que dirige · ³ só nas turmas e disciplinas atribuídas

---

## 5. Convenções da API

- Base: `/api/v1`. JSON em UTF-8. Datas em ISO 8601 na API (`2026-11-08`), mostradas como dd/mm/aaaa no front-end.
- Nomes de recursos no plural e em português: `/alunos`, `/turmas`, `/anos-lectivos`.
- Acções que não são CRUD usam um sub-recurso com verbo: `POST /matriculas/:id/anular`, `POST /turmas/:id/trimestres/:n/publicar`.
- "Apagar" é desactivar (`estado: "inactivo"`). Não existe `DELETE` em notas, matrículas, faltas nem alunos.
- Paginação: `?pagina=1&limite=20` → `{ "dados": [...], "pagina": 1, "limite": 20, "total": 134 }`.
- Formato de erro igual em toda a API:
  ```json
  { "mensagem": "Dados inválidos.", "codigo": "VALIDACAO", "detalhes": [{ "campo": "npt", "mensagem": "Máximo 20." }] }
  ```

| Código | Quando |
|---|---|
| 200 / 201 / 204 | Leitura / criação / sem corpo |
| 400 | JSON mal formado ou campos com tipo errado (Zod) |
| 401 | Sem token, token inválido ou expirado |
| 403 | Autenticado, mas sem permissão (perfil ou turma errada) |
| 404 | Não existe **ou** pertence a outra escola |
| 409 | Conflito: matrícula duplicada, turma cheia, código repetido |
| 422 | Regra de negócio: nota fora da escala, trimestre fechado, exame numa classe que não é de exame |
| 429 | Demasiadas tentativas de login |

---

## 6. Contrato da API (resumo)

O detalhe dos corpos e das respostas está em [openapi.yaml](openapi.yaml). Todas as rotas, excepto `/saude`, `/auth/login`, `/auth/activar`, `/auth/recuperar`, `/auth/activar-aluno`, `/auth/recuperar-aluno` e `/auth/pedido-acesso`, exigem um token.

### Sistema e autenticação
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET | `/saude` | público | RNF11 | 200 |
| POST | `/auth/login` (email, ou telemóvel para o encarregado) | público | RF05 | 200, 400, 401, 429 |
| POST | `/auth/activar` (telemóvel, código de activação, palavra-passe) | público | RF50 | 200, 400, 409, 429 |
| POST | `/auth/recuperar` (telemóvel, código de recuperação, palavra-passe) | público | RF50 | 200, 400, 429 |
| POST | `/auth/pedido-acesso` (nome, n.º de processo, telemóvel) | público | RF50 | 202, 400, 429 |
| POST | `/auth/activar-aluno` (n.º de processo, código de activação, palavra-passe) | público | RF84 | 200, 400, 429 |
| POST | `/auth/recuperar-aluno` (n.º de processo, código de recuperação, palavra-passe) | público | RF84 | 200, 400, 429 |
| GET | `/auth/eu` | todos | RF05 | 200, 401 |
| POST | `/auth/palavra-passe` | todos | RF06 | 204, 400, 401, 422 |

### Plataforma
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET | `/plataforma/escolas` | AP | RF01, RF04 | 200 |
| POST | `/plataforma/escolas` | AP | RF01 | 201, 400, 409 |
| PATCH | `/plataforma/escolas/:id` | AP | RF03 | 200, 404 |
| POST | `/plataforma/escolas/:id/director` | AP | RF02 | 201, 404, 409 |

### Utilizadores da escola
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET | `/utilizadores` | DE | RF07 | 200 |
| POST | `/utilizadores` | DE | RF07 | 201, 400, 409 |
| PATCH | `/utilizadores/:id` | DE | RF09 | 200, 404 |
| POST | `/utilizadores/:id/repor-palavra-passe` | DE | RF08 | 200, 404 |

### Estrutura de ensino
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET | `/anos-lectivos` | todos | RF10 | 200 |
| POST | `/anos-lectivos` | DE | RF10 | 201, 400, 422 |
| PATCH | `/anos-lectivos/:id` | DE | RF10 | 200, 404, 422 |
| POST | `/anos-lectivos/:id/activar` | DE | RF10 | 200, 404, 409 |
| GET | `/catalogo/classes` | todos | RF11 | 200 |
| GET | `/classes` | todos | RF11 | 200 |
| POST | `/classes` | DE | RF11, RF14 | 201, 409, 422 |
| PATCH | `/classes/:id` | DE | RF14 | 200, 404, 422 |
| GET, POST | `/cursos` | todos / DE, CO | RF12 | 200 / 201, 409 |
| PATCH | `/cursos/:id` | DE, CO | RF12 | 200, 404 |
| GET, POST | `/disciplinas` | todos / DE, CO | RF13 | 200 / 201, 409 |
| PATCH | `/disciplinas/:id` | DE, CO | RF13 | 200, 404 |
| GET | `/planos-curriculares?classe=&curso=` | todos | RF13 | 200 |
| PUT | `/planos-curriculares/:id` | DE, CO | RF13 | 200, 404, 422 |
| POST | `/planos-curriculares` | DE, CO | RF13 | 201, 409 |
| GET | `/catalogo/cursos` | todos | RF13 | 200 |
| GET | `/catalogo/disciplinas` | todos | RF13 | 200 |
| GET | `/catalogo/cursos/:codigo/classes/:classe` | todos | RF13 | 200, 404 |
| POST | `/planos-curriculares/do-catalogo` | DE, CO | RF13 | 200, 404, 422 |
| POST | `/catalogo/preparar-turma` | DE, SP, SA, SE | RF13 | 200, 403, 404, 422 |

### Pessoas
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET | `/alunos?pesquisa=&turma=&pagina=` | DE, SE, CO, DT | RF17 | 200 |
| POST | `/alunos` | SE | RF15 | 201, 400, 409 |
| GET | `/alunos/:id` | DE, SE, CO, DT | RF15 | 200, 404 |
| PATCH | `/alunos/:id` | SE | RF15 | 200, 404, 409 |
| GET, POST | `/encarregados` | SE | RF16 | 200 / 201 |
| PUT | `/alunos/:id/encarregados` | SE | RF16 | 200, 404 |
| GET, POST | `/professores` | DE, SE | RF18 | 200 / 201, 409 |
| PATCH | `/professores/:id` | DE, SE | RF18 | 200, 404 |

### Turmas e matrículas
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET | `/turmas?anoLectivo=&classe=&turno=` | todos⁴ | RF19 | 200 |
| POST | `/turmas` | DE, SE | RF19 | 201, 409, 422 |
| GET | `/turmas/:id` | todos⁴ | RF19 | 200, 404 |
| PATCH | `/turmas/:id` | DE, SE | RF19 | 200, 404, 409 |
| GET | `/turmas/:id/atribuicoes` | todos⁴ | RF20 | 200 |
| PUT | `/turmas/:id/atribuicoes` | DE, CO | RF20 | 200, 404, 422 |
| GET | `/turmas/:id/direccao?trimestre=` (painel do director de turma) | DT, DI, SP | RF73 | 200, 403, 404 |
| GET | `/turmas/:id/encarregados` (contactos e estado no portal) | DT, SE, DI, SA, SP | RF74 | 200, 403, 404 |
| GET | `/turmas/:id/encarregados/pdf` (lista da reunião de pais) | DT, SE, DI, SA, SP | RF74 | 200 (PDF), 403, 404 |
| GET | `/turmas/:id/visao-unica` (mapa geral: T1, T2, T3 e nota final de todas as disciplinas) | todos⁴ | RF75 | 200, 404, 422 |
| GET | `/turmas/:id/visao-unica/pdf` | todos⁴ | RF75 | 200 (PDF), 404, 422 |
| GET | `/matriculas?anoLectivo=&turma=` | DE, SE, DT | RF21 | 200 |
| POST | `/matriculas` | SE | RF21 | 201, 409, 422 |
| POST | `/matriculas/confirmacoes` | SE | RF22 | 201, 409, 422 |
| POST | `/matriculas/:id/mudar-turma` | SE | RF23 | 200, 404, 409 |
| POST | `/matriculas/:id/anular` | SE | RF23 | 200, 404, 422 |

⁴ O professor só vê as suas turmas e o director de turma as que dirige.

⁵ O director de turma só para os encarregados de alunos com matrícula activa numa turma que dirige (os outros respondem 404).

### Avaliação
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET | `/turmas/:id/disciplinas/:disciplinaId/notas?trimestre=` | PR³, DT², DE | RF24, RF25 | 200, 403, 404 |
| PUT | `/turmas/:id/disciplinas/:disciplinaId/notas?trimestre=` | PR³ | RF24, RF25 | 200, 403, 422 |
| PUT | `/turmas/:id/disciplinas/:disciplinaId/exame` | PR³, SE | RF27, RF28 | 200, 403, 422 |
| GET | `/turmas/:id/disciplinas/:disciplinaId/provas?trimestre=` (datas da NPP e da NPT) | PR³, DT², DE | RF88 | 200, 403, 404 |
| PUT | `/turmas/:id/disciplinas/:disciplinaId/provas?trimestre=` (`{ npp, npt }`; `null` apaga) | PR³ | RF88 | 200, 400, 403, 422 |
| PUT | `/turmas/:id/avaliacoes-descritivas?trimestre=` | PR³ | RF33 | 200, 403, 422 |
| POST | `/turmas/:id/trimestres/:n/publicar` | DT², DE | RF30 | 200, 403, 422 |
| POST | `/notas/:id/correccoes` | DE | RF31 | 200, 404, 422 |
| GET | `/turmas/:id/pautas/trimestres/:n` | DE, SE, DT², CO¹ | RF32 | 200, 404 |
| GET | `/turmas/:id/pautas/final` | DE, SE, DT², CO¹ | RF26, RF28, RF29, RF32 | 200, 404 |
| GET | `/turmas/:id/pautas/final?formato=csv` | DE, DT² | RF34 | 200 (text/csv) |

### Assiduidade
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| PUT | `/turmas/:id/disciplinas/:disciplinaId/faltas?data=&versao=` | PR³ | RF35 | 200, 403, 409, 422 |
| GET | `/turmas/:id/faltas?aluno=&trimestre=` | DT², DE, PR³ | RF37 | 200 |
| POST | `/faltas/:id/justificar` | DT² | RF36 | 200, 404, 422 |
| GET | `/turmas/:id/faltas/resumo?trimestre=` | DT², DE | RF37 | 200 |
| POST | `/turmas/:id/disciplinas/:disciplinaId/faltas-disciplinares` | PR³ | RF64 | 201, 403, 409, 422 |
| POST | `/faltas/:id/anular` | DE | RF65 | 200, 422 |

### Distribuição, autorizações e lista da equipa
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET | `/distribuicao?anoLectivo=` | DE, SP, CO¹ | RF103 | 200 |
| PUT | `/escola/autorizacao-turmas` | DE | RF102 | 200, 400 |
| POST | `/utilizadores/importar` | DE | RF101 | 201 (criados e recusadas), 400 |

### Facturação electrónica (em preparação)
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| PUT | `/plataforma/escolas/:id/facturacao` | AP | RF106 | 200, 400, 404 |
| GET · PUT | `/facturacao/dados-fiscais` | DE | RF106, RF109 | 200, 400, 403 (módulo desligado), 422 |
| POST | `/facturacao/estabelecimentos` | DE | RF106 | 201, 400, 403, 409 |
| PATCH | `/facturacao/estabelecimentos/:id` | DE | RF106 | 200, 400, 403, 404, 409 |
| GET · PUT | `/facturacao/rubricas` | DE | RF107 | 200, 400, 403, 404 (rubrica de outra escola: não grava nenhuma), 422 |
| PUT | `/facturacao/chave` | DE | RF110 | 200, 400, 403, 409 (a mesma chave), 422 (não é uma chave que sirva, em ensaio ou sem o cofre preparado) |
| POST | `/facturacao/facturas/:id/impressoes` | SE, DE | RF112 | 200 (PDF), 400, 404, 409 (por assinar, rejeitada ou alterada) |
| GET | `/facturacao/acompanhamento` | DE | RF114 a RF119 | 200, 403 |
| GET | `/facturacao/facturas/:id` | DE | RF113 | 200, 403, 404 |
| POST | `/facturacao/facturas/:id/notas-credito` | DE | RF113 | 201, 400, 403, 404, 409 (sem resposta da AGT ou já anulada), 422 (mais do que falta devolver, ou tudo) |
| POST | `/facturacao/facturas/:id/substituir` | DE | RF113 | 201, 400, 403, 404, 409 (não foi recusada ou já tem outra no lugar), 422 |
| POST | `/facturacao/series` | DE | RF115 | 202, 403, 422 (falta a chave, a adesão, uma rubrica ou o código do estabelecimento; ou há uma cópia da base por confirmar) |
| POST | `/facturacao/contingencias/:id/avisada` | DE | RF116 | 200, 403, 404 |
| POST | `/facturacao/diferencas/:id/vista` | DE | RF118 | 200, 403, 404, 422 (uma factura recusada pelo comprador) |
| POST | `/facturacao/diferencas/:id/recusa` | DE | RF119 | 200, 400, 403, 404, 409 (falta a nota de crédito), 422 (falta a prova, ou a escola anula-as sempre) |
| POST | `/facturacao/pagamentos/:id/facturar` | DE | RF114 | 201, 400, 403, 404, 409 (recibo anulado ou emissão parada), 422 |
| POST | `/facturacao/adiantamentos/:id/facturar` | DE | RF119 | 201, 403, 404, 409 (nenhum mês por facturar) |
| POST | `/portal/facturas/:id/impressoes` | EE, AL | RF112 | 200 (PDF), 400, 404, 409 |

### Documentos e histórico escolar
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET · PUT | `/alunos/:id/historico` · `/alunos/:id/historico/:classe` | SE, DE | — | 200, 409, 422 |
| GET | `/alunos/:id/termo`, `…/mini-pauta`, `…/mini-pauta-final`, `…/pautas/…?formato=pdf` | SE, DE, PR³, DT² | RF46–RF47 | 200 (PDF) |
| GET, POST | `/alunos/:id/certificados/previa`, `/alunos/:id/certificados` (`ciclo`: `primario`, `i_ciclo`, `ii_ciclo_geral`, `ii_ciclo_tecnico`) | SE, DE | RF48, RF91, RF92 | 200 / 201, 422 |
| POST | `/alunos/:id/declaracoes` | SE, DE | RF55, RF56 | 201, 422 |
| GET | `/alunos/:id/documentos`, `/documentos/:id/pdf` | SE, DE | RF48 | 200 |

### Pagamentos
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET, POST | `/financas/rubricas` | SE / DE | RF57 | 200 / 201, 422 |
| PATCH | `/financas/rubricas/:id` | DE | RF57 | 200, 404, 422 (mudar o nome de uma rubrica já facturada) |
| POST | `/financas/rubricas/:id/gerar` | DE | RF58 | 200, 422 |
| GET | `/alunos/:id/financas` | SE, DE | RF60 | 200, 404 |
| POST | `/alunos/:id/cobrancas` | SE, DE | RF59 | 201, 422 |
| POST | `/alunos/:id/pagamentos` | SE, DE | RF60, RF108, RF109 | 201, 404, 409, 422 |
| GET | `/pagamentos/:id/recibo` | SE, DE | RF60 | 200 (PDF) |
| POST | `/pagamentos/:id/anular`, `/cobrancas/:id/anular` | DE | RF61 | 200 (com `notaCredito` se tinha factura), 409 (também um pagamento cuja factura espera pela AGT) |
| GET | `/financas/dividas?turma=`, `/financas/resumo?mes=` | SE, DE | RF62 | 200 |
| GET | `/financas/dividas/pdf?turma=` (lista de devedores com o encarregado e o telefone) | SE, DI, SA | RF79 | 200 (PDF), 404 |
| GET | `/financas/relatorio?mes=`, `/financas/relatorio/pdf?mes=` (relatório do mês) | SE, DI, SA | RF80 | 200 / 200 (PDF) |
| GET, POST | `/pedidos-documentos?estado=abertos\|todos\|pendente\|pronto\|entregue\|cancelado&aluno=` | SE, DI, SA | RF81 | 200 / 201, 404, 422 |
| PATCH | `/pedidos-documentos/:id` (`{ estado }`) | SE, DI, SA | RF81 | 200, 404, 422 |

### Portal do encarregado e do aluno
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| POST | `/encarregados/:id/acesso-portal`, `/alunos/:id/acesso-portal` (email e palavra-passe gerada) | SE, DE | RF50 | 201, 409 |
| POST | `/encarregados/:id/codigo-acesso` (código de activação) | SE, DI, SA, DT⁵ | RF50, RF74 | 201, 404 |
| GET | `/encarregados/por-telefone?telefone=` | SE | RF16 | 200 |
| GET, POST | `/turmas/:id/acessos-encarregados` (estado; folhas com códigos novos) | SE, DI, SA, DT | RF50 | 200/201, 403, 404 |
| POST | `/alunos/:id/codigo-acesso` (código de activação do aluno) | SE, DI, SA, DT⁵ | RF84 | 201, 404 |
| POST | `/turmas/:id/acessos-alunos` (folhas com códigos para os alunos sem conta) | SE, DI, SA, DT | RF84 | 201, 403, 404 |
| GET | `/pedidos-acesso` | SE, DI, SA | RF50 | 200 |
| POST | `/pedidos-acesso/:id` (`{ aprovar }`) | SE, DI, SA | RF50 | 200, 404, 422 |
| GET | `/portal/educandos`, `/portal/alunos/:id` (com `alvo` por disciplina, `alertasFaltas`, `proximasProvas`; `financas: null` para o aluno se a escola as esconder) | EE, AL | RF51, RF54, RF63, RF85–RF89 | 200, 404 |
| GET | `/portal/alunos/:id/boletim?trimestre=` | EE, AL | RF90 | 200 (PDF), 404, 422 |
| GET | `/portal/pagamentos/:id/recibo` | EE, AL | RF63, RF89 | 200 (PDF), 404 |
| GET | `/portal/avisos` · POST `/portal/avisos/lidos` | EE, AL | RF66, RF67 | 200 |

### Estágio e TFC (13.ª classe, desejável)
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET, POST | `/estagios` | SE, CO¹ | RF40 | 200 / 201, 422 |
| PATCH | `/estagios/:id` | SE, CO¹ | RF40, RF41 | 200, 404, 422 |
| PATCH | `/estagios/:id/tfc` | CO¹ | RF42, RF43 | 200, 404, 422 |

### Painel e auditoria
| Método | Caminho | Perfis | RF | Respostas |
|---|---|---|---|---|
| GET | `/painel?anoLectivo=` | DE | RF38 | 200 |
| GET | `/acompanhamento?trimestre=` (lançamento, aproveitamento e alunos em risco da escola) | DI, SP | RF76–RF78, RF82 | 200, 422 |
| GET | `/acompanhamento/aproveitamento/pdf?trimestre=` | DI, SP | RF77 | 200 (PDF) |
| GET | `/auditoria?utilizador=&entidade=&de=&ate=&pagina=` | DE | RF39 | 200 |

---

## 7. Cálculo das notas (núcleo do sistema)

O cálculo divide-se em duas partes:

1. **Na base de dados, em `numeric` (exacto):**
   - `notas.mt` é uma coluna gerada: `(mac + npp + npt) / 3`.
   - O MAC é a média ponderada das 5 avaliações contínuas (`ac1`…`ac5`), calculada ao gravar pela função `mac_ponderada()` com os pesos `classes.pesos_ac`. Fica em `numeric` sem escala fixa, para a MT e a MFD não terem arredondamentos intermédios.
   - A vista `v_resultados_disciplina` calcula a MFD (ou CAP) como `soma / 9`, com a soma de cada trimestre igual a `MAC + NPP + NPT` (ou `3 × MAC` no 3.º trimestre das classes de exame do ensino geral), a CF como `(0,4 × soma + 5,4 × exame) / 9`, e a nota final com `round()`, que arredonda 9,5 para 10.
2. **No domínio, `RegraTransicao` (JavaScript puro, `src/dominio/avaliacao/RegraTransicao.js`):** com as notas finais, que já são inteiros, decide se o aluno transita (RN13–RN17).

> Porquê na base de dados: em JavaScript, `(8.7 + 10.1 + 9.7) / 3` dá 9,4999… e `Math.round` devolve 9 em vez de 10. O tipo `numeric` do PostgreSQL não tem este erro. Há um teste automático que confirma os dois comportamentos.

```javascript
// src/dominio/avaliacao/RegraTransicao.js (resumo; services/avaliacao.js mantém decidirTransicao como atalho)
decidir(resultados) {
  // resultados: [{ notaFinal, chave }]
  const negativas = resultados.filter((r) => r.notaFinal < classe.notaMinimaAprovacao);
  if (classe.classeDeExame) return negativas.length === 0 ? 'transita' : 'nao_transita';  // RN17
  return negativas.length <= classe.maxNegativas &&                // 2
         negativas.every((r) => r.notaFinal > classe.minimoNegativa) && // 7 ou 3,5
         negativas.every((r) => !r.chave)
    ? 'transita' : 'nao_transita';
}
```

---

## 8. Front-end (mapa de navegação)

| Rota | Ecrã | Perfis |
|---|---|---|
| `/entrar`, `/trocar-palavra-passe`, `/privacidade` | Login, troca de palavra-passe, política de privacidade | todos |
| `/` | Início (atalhos conforme o perfil) | pessoal da escola |
| `/plataforma/escolas` | Escolas | AP |
| `/painel` | Painel do director | DE |
| `/configuracao` | Ano lectivo, classes, cursos, disciplinas, planos, tempos lectivos, dados da escola | DE, CO |
| `/utilizadores`, `/auditoria` | Utilizadores e registo de auditoria | DE |
| `/alunos`, `/alunos/:id` | Alunos; ficha com encarregados, histórico, documentos e pagamentos | SE, DE, CO (ficha também DT) |
| `/matriculas` | Ficha de matrícula, importação de listas, matrículas do ano | SE, DE |
| `/pagamentos` | Receber pagamento, dívidas, resumo do mês, preçário | SE, DE |
| `/turmas`, `/turmas/:id` | Turmas, alunos, atribuições | todos (o professor só as suas) |
| `/turmas/:id/notas/:disciplina`, `/turmas/:id/descritiva` | Lançamento de notas e avaliação descritiva | PR |
| `/turmas/:id/faltas` | Faltas da aula, faltas vermelhas, resumo e justificação | PR, DT, DE |
| `/turmas/:id/horario`, `/horario` | Horário da turma e do professor | todos / PR |
| `/turmas/:id/pautas` | Pautas trimestrais e final, PDF e CSV | DT, DE, SE, CO, PR |
| `/estagios` | Estágios e TFC | SE, CO, DE |
| `/portal` | Notas, faltas, provas, propinas e avisos dos educandos | EE, AL |

Cada rota tem `meta: { perfis: [...] }`, e a guarda `beforeEach` redirecciona para `/` quem não tiver o perfil. A API volta a verificar sempre.

---

## 9. Publicação e configuração

| Variável | Onde | Exemplo |
|---|---|---|
| `NODE_ENV` | Render | `production` |
| `DATABASE_URL` | Render | (segredo, cadeia de ligação do Neon, com `sslmode=require`) |
| `JWT_SECRET` | Render | (segredo, ≥ 32 caracteres) |
| `JWT_EXPIRA` | Render | `7d` (validade de cada token; a sessão nunca passa de 7 dias desde a palavra-passe, mesmo renovada) |
| `CORS_ORIGENS` | Render | `https://<utilizador>.github.io` (só a origem) |
| `VITE_API_URL` | GitHub Actions (vars) | `https://<servico>.onrender.com/api/v1` |

---

## 10. Decisões de compromisso

| Decisão | Alternativa rejeitada | Motivo |
|---|---|---|
| PostgreSQL | MongoDB | Domínio muito relacional: chaves estrangeiras, restrições, `JOIN` nas pautas e cálculo exacto em `numeric` (ver 03-dados.md) |
| Uma base de dados com `escola_id` em cada tabela | Uma base de dados por escola | Mais simples no plano gratuito; o isolamento é garantido pelas chaves compostas e testado |
| SQL escrito à mão com `pg` | ORM (Prisma, Drizzle) | O esquema usa índices parciais, `CHECK`, colunas geradas e uma vista, que se escrevem melhor em SQL; mostra o desenho da BD na defesa |
| JWT em `localStorage` (até 7 dias desde a palavra-passe, com bloqueio por PIN) | Cookie `httpOnly` | A SPA e a API estão em domínios diferentes (GitHub Pages e Render); os cookies entre domínios complicam o CORS. O risco de XSS mitiga-se com o Vue, que escapa o HTML, e com uma CSP |
| Notas calculadas e guardadas na API | Cálculo no front-end | Uma só fonte da verdade, e as pautas carregam mais depressa |
| Lançamento de notas em lote (`PUT` da turma inteira) | Um pedido por aluno | Menos pedidos com ligações fracas (RNF06) |
| Render gratuito | Plano pago | Projecto académico; o atraso no primeiro pedido fica documentado |
| Sem `DELETE` em dados académicos | Eliminação física | Integridade e auditoria (RNF04) |
