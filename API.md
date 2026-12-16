# API — Sistema de Gestão Escolar

> **Como a aplicação comunica.** Fonte oficial de referência; baseia-se em [PRD.md](PRD.md), [ARCHITECTURE.md](ARCHITECTURE.md) e [DATABASE.md](DATABASE.md).
> O **contrato detalhado** (corpos e respostas) está em [docs/openapi.yaml](docs/openapi.yaml). O **catálogo de rotas** (§12) foi gerado a partir de [api/src/routes/index.js](api/src/routes/index.js) — se acrescentar uma rota, actualize-o.
> Legenda: ⚠️ suposição · 🔶 decisão que precisa de aprovação do autor

---

## 1. Princípios

- **Base:** `https://<servico>.onrender.com/api/v1` (produção) · `http://localhost:3000/api/v1` (local).
- **JSON em UTF-8** em pedidos e respostas; PDF (`application/pdf`) e CSV (`text/csv`, `;`, BOM UTF-8) nas exportações.
- **Recursos no plural e em português:** `/alunos`, `/turmas`, `/anos-lectivos`, `/planos-curriculares`.
- **Acções que não são CRUD** como sub-recurso com verbo: `POST /matriculas/:id/anular`, `POST /turmas/:id/trimestres/:n/publicar`, `POST /financas/rubricas/:id/gerar`.
- **Sem `DELETE`:** "apagar" é `PATCH … { "estado": "inactivo" }` ou anular com motivo. O CORS só permite `GET`, `POST`, `PUT`, `PATCH`.
- **`PUT` = substituir a lista inteira** (notas de uma disciplina, faltas de uma aula, atribuições, horário, plano curricular): menos pedidos com ligações fracas.
- **A escola nunca vai na URL nem no corpo**; vem sempre da conta autenticada.
- **Datas** `aaaa-mm-dd` na API (dd/mm/aaaa só no ecrã); **notas** em número decimal; **dinheiro** em número com 2 casas (Kz).

---

## 2. Autenticação e autorização

| Passo | Detalhe |
|---|---|
| Login | `POST /auth/login { email, palavraPasse }` → `200 { token, utilizador }` |
| Pedidos | Cabeçalho `Authorization: Bearer <token>` |
| Token | JWT HS256, `sub` = id do utilizador, `iss` `gestao-escolar-api`, `aud` `gestao-escolar-web`, validade `JWT_EXPIRA` (8 h) |
| Sessão | `GET /auth/eu` → utilizador (id, nome, email, perfil, escola, `professorId`, `turmasDirigidas`, `trocarPalavraPasse`) |
| Troca obrigatória | Com palavra-passe provisória, só `/auth/eu` e `/auth/palavra-passe` funcionam; o resto → `403 TROCAR_PALAVRA_PASSE` |

**Autorização** (detalhe em [ARCHITECTURE.md §6](ARCHITECTURE.md#6-autenticação-e-autorização)):
1. Perfil na rota (coluna "Perfis" do catálogo).
2. Recurso no serviço: escola do utilizador; professor atribuído; director de turma; coordenador do curso.
3. Recurso de outra escola → **404** (não revela que existe).

Perfis: AP administrador da plataforma · DE director · SE secretaria · CO coordenador · PR professor (DT = professor que dirige a turma) · EE encarregado · AL aluno.

---

## 3. Formato dos pedidos e das respostas

```http
PUT /api/v1/turmas/{id}/disciplinas/{disciplinaId}/notas?trimestre=1
Authorization: Bearer eyJ…
Content-Type: application/json

[{ "matricula": "6f0c…", "mac": 12, "npp": 14.5, "npt": 10 }]
```

Resposta `200`: a grelha de notas da turma nessa disciplina e trimestre, já com a **MT calculada pela base de dados** (o esquema exacto está em `docs/openapi.yaml`). Cada linha enviada **substitui as três notas** desse aluno no trimestre: um campo `null` **ou omitido** fica vazio. Envie sempre `mac`, `npp` e `npt` juntos.

- Chaves em **camelCase** (a BD usa snake_case; `camel()` converte).
- Referências a outros recursos pelo **id** com o nome do recurso: `{ "turma": "<uuid>", "disciplina": "<uuid>" }`.
- Campos desconhecidos são **descartados** pelo Zod (sem atribuição em massa).
- Criação → `201` com o recurso; acções sem corpo → `204`.

---

## 4. Validação e tratamento de erros

Todas as entradas (`body`, `query`, `params`) passam por esquemas Zod (`api/src/validacao/`). O resultado validado fica em `req.dados`.

**Formato único de erro:**
```json
{ "mensagem": "Dados inválidos.", "codigo": "VALIDACAO", "detalhes": [{ "campo": "body.0.npt", "mensagem": "Máximo 20." }] }
```

| HTTP | `codigo` | Quando |
|---|---|---|
| 400 | `VALIDACAO` | Zod, JSON mal formado, UUID inválido |
| 401 | `NAO_AUTENTICADO` | Sem token, token inválido ou expirado |
| 403 | `PROIBIDO` · `TROCAR_PALAVRA_PASSE` | Sem permissão · troca de palavra-passe pendente |
| 404 | `NAO_ENCONTRADO` · `REFERENCIA` | Não existe ou é de outra escola · FK para registo inexistente |
| 409 | `CONFLITO` · `DUPLICADO` | Matrícula duplicada, turma cheia, conflito de horário, pagar duas vezes |
| 413 | `DEMASIADO_GRANDE` | Corpo > 100 kb |
| 422 | `REGRA` · `RESTRICAO` | Regra de negócio (nota fora da escala, trimestre fechado, exame numa classe sem exame) · `CHECK` da BD |
| 429 | `LIMITE` | Demasiadas tentativas de login |
| 500 | `ERRO` | "Erro interno." — o detalhe só aparece nos logs do Render |

Convenções para código novo: usar `naoEncontrado()`, `proibido()`, `regra()` e `conflito()` de `middleware/erros.js`, com mensagens **em português, dirigidas ao utilizador**.

---

## 5. Paginação e filtragem

- Listas que podem crescer: `?pagina=1&limite=20` (limite 1–100, por omissão 20).
- Resposta paginada: `{ "dados": [...], "pagina": 1, "limite": 20, "total": 134 }`.
- Rotas paginadas: `/plataforma/escolas`, `/utilizadores`, `/alunos`, `/auditoria`.
- Filtros por query string, validados por Zod: `/alunos?pesquisa=&turma=`, `/turmas?anoLectivo=&classe=&turno=`, `/auditoria?utilizador=&entidade=&de=&ate=`, `/financas/dividas?turma=`, `/financas/resumo?mes=`.
- Sem filtro de ano lectivo → ano lectivo **activo** da escola.

---

## 6. APIs externas e integrações

**Nenhuma em tempo de execução.** A API só fala com o PostgreSQL (Neon). Email, SMS, pagamentos online e sistemas do MED estão fora do âmbito (ver [PRD.md §10](PRD.md#10-âmbito-do-mvp-fora-do-âmbito-e-critérios-de-sucesso)).

🔶 Se um dia entrar uma integração (ex.: SMS): chamada só no servidor, com tempo limite, repetição com espera, registo da falha, e **nunca** dentro da transacção que grava os dados académicos.

---

## 7. Webhooks

**Nenhum.** A API não recebe nem envia webhooks. Se um dia receber (ex.: confirmação de pagamento), terá de verificar a assinatura HMAC, recusar pedidos antigos (carimbo temporal) e ser idempotente.

---

## 8. Limitação de pedidos

| Alvo | Limite | Resposta |
|---|---|---|
| `POST /auth/login` | 5 falhas por IP em 15 min (os logins bem-sucedidos não contam) | `429 LIMITE` "Demasiadas tentativas. Tente novamente dentro de 15 minutos." |
| Corpo dos pedidos | 100 kb | `413` |
| Importação de alunos | 100 linhas por pedido | `400`/`422` |

Em produção a API confia em 1 proxy (`trust proxy`) para obter o IP real atrás do Render. 🔶 Não há limite global por utilizador; acrescentar só se houver abuso.

---

## 9. Variáveis de ambiente

| Variável | Obrigatória | Para quê |
|---|---|---|
| `DATABASE_URL` | sim (segredo) | Ligação ao PostgreSQL |
| `JWT_SECRET` | sim (segredo, ≥ 32) | Assinar os tokens |
| `JWT_EXPIRA` | não (`8h`) | Validade do token |
| `CORS_ORIGENS` | não (`http://localhost:5173`) | Origens autorizadas, separadas por vírgula, sem caminho |
| `NODE_ENV` | não (`development`) | `production` activa TLS e `trust proxy` |
| `PORT` | não (3000) | Porta |
| `ADMIN_EMAIL`, `ADMIN_NOME` | só no 1.º arranque | Primeiro administrador |
| `VITE_API_URL` (front-end) | sim no build | URL base da API |

São validadas no arranque (`config/ambiente.js`); se faltar alguma, a API não arranca. **Nunca** expor segredos ao front-end (o Vite só embute variáveis `VITE_*`, que são públicas).

---

## 10. Privacidade dos dados e tratamento de falhas

- **Minimização:** o professor/DT não recebe morada, documento, telefone nem naturalidade; o AP só recebe totais; o portal só devolve os educandos do próprio encarregado e só notas **publicadas**.
- **Nunca devolvidos:** `palavra_passe_hash`, tokens, cadeias de ligação, stack traces.
- **Palavras-passe provisórias** aparecem uma única vez na resposta de criação/reposição.
- **Auditoria:** correcções, anulações, atribuições, reposições de palavra-passe e exportações ficam registadas com antes/depois.
- **Falhas:** operações com várias escritas correm numa transacção (tudo ou nada). Avisos do portal são criados **na mesma transacção** da acção que os origina; a chave única impede duplicados.
- **Arranque a frio** do Render: o primeiro pedido pode demorar até ~1 min ⚠️; o front-end mantém o estado "a carregar".
- **Saúde:** `GET /saude` faz `SELECT 1` → `{ "estado": "ok" }` (usado pelo Render).

---

## 11. Convenções para rotas novas

1. Declarar em `routes/index.js`, na secção certa, pela ordem **autenticação → perfil → validação → controlador**. Rotas fixas antes das que têm parâmetros.
2. Esquema Zod em `validacao/esquemas.js` (reutilizar `uuid`, `data`, `texto`, `nota`, `paginacao`, `paramsId`).
3. Controlador de uma linha em `controllers/index.js`; regra e SQL no serviço da área.
4. Verificação por recurso no serviço (escola, professor, DT, coordenador). Outra escola → 404.
5. Auditoria com `registar()` em alterações de dados académicos, financeiros ou de contas.
6. Testes de integração: caso feliz, perfil sem permissão (403), outra escola (404), validação (400) e regra (422/409).
7. Actualizar `docs/openapi.yaml` e o catálogo abaixo.

---

## 12. Catálogo de rotas

"DE, SE, CO, PR" = qualquer perfil da escola (`PERFIS_ESCOLA`); o serviço restringe depois por recurso (ex.: o professor só vê as suas turmas, o DT só as que dirige, o coordenador só os seus cursos). Descrições, corpos e códigos de resposta de cada rota: [docs/openapi.yaml](docs/openapi.yaml) e [docs/02-arquitetura.md §6](docs/02-arquitetura.md).

### Sistema e autenticação

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/saude` | público |
| POST | `/auth/login` | público (limite de tentativas) |
| GET | `/auth/eu` | todos (autenticados) |
| POST | `/auth/palavra-passe` | todos (autenticados) |

### Plataforma (só o administrador)

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/plataforma/escolas` | AP |
| POST | `/plataforma/escolas` | AP |
| PATCH | `/plataforma/escolas/:id` | AP |
| POST | `/plataforma/escolas/:id/director` | AP |

### Utilizadores da escola

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/utilizadores` | DE |
| POST | `/utilizadores` | DE |
| PATCH | `/utilizadores/:id` | DE |
| POST | `/utilizadores/:id/repor-palavra-passe` | DE |

### Estrutura de ensino

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/anos-lectivos` | DE, SE, CO, PR |
| POST | `/anos-lectivos` | DE |
| PATCH | `/anos-lectivos/:id` | DE |
| POST | `/anos-lectivos/:id/activar` | DE |
| GET | `/catalogo/classes` | DE, SE, CO, PR |
| GET | `/classes` | DE, SE, CO, PR |
| POST | `/classes` | DE |
| PATCH | `/classes/:id` | DE |
| GET | `/cursos` | DE, SE, CO, PR |
| POST | `/cursos` | DE, CO |
| PATCH | `/cursos/:id` | DE, CO |
| GET | `/disciplinas` | DE, SE, CO, PR |
| POST | `/disciplinas` | DE, CO |
| PATCH | `/disciplinas/:id` | DE, CO |
| GET | `/planos-curriculares` | DE, SE, CO, PR |
| POST | `/planos-curriculares` | DE, CO |
| PUT | `/planos-curriculares/:id` | DE, CO |

### Pessoas

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/alunos` | DE, SE, CO, PR |
| POST | `/alunos` | SE |
| GET | `/alunos/:id` | DE, SE, CO, PR |
| PATCH | `/alunos/:id` | SE |
| PUT | `/alunos/:id/encarregados` | SE |
| GET | `/encarregados` | SE |
| POST | `/encarregados` | SE |
| GET | `/professores` | DE, SE, CO |
| POST | `/professores` | DE, SE |
| PATCH | `/professores/:id` | DE, SE |

### Turmas e matrículas

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/turmas` | DE, SE, CO, PR |
| POST | `/turmas` | DE, SE |
| GET | `/turmas/:id` | DE, SE, CO, PR |
| PATCH | `/turmas/:id` | DE, SE |
| GET | `/turmas/:id/atribuicoes` | DE, SE, CO, PR |
| PUT | `/turmas/:id/atribuicoes` | DE, CO |
| POST | `/matriculas/confirmacoes` | SE |
| POST | `/matriculas/novas` | SE |
| POST | `/matriculas/importacao` | SE |
| GET | `/matriculas` | DE, SE, PR |
| POST | `/matriculas` | SE |
| POST | `/matriculas/:id/mudar-turma` | SE |
| POST | `/matriculas/:id/anular` | SE |

### Avaliação

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/turmas/:id/disciplinas/:disciplinaId/notas` | DE, SE, CO, PR |
| PUT | `/turmas/:id/disciplinas/:disciplinaId/notas` | PR |
| PUT | `/turmas/:id/disciplinas/:disciplinaId/exame` | PR, SE |
| PUT | `/turmas/:id/avaliacoes-descritivas` | PR |
| POST | `/turmas/:id/trimestres/:n/publicar` | DE, PR |
| POST | `/notas/:id/correccoes` | DE |
| GET | `/turmas/:id/pautas/trimestres/:n` | DE, SE, CO, PR |
| GET | `/turmas/:id/pautas/final` | DE, SE, CO, PR |

### Assiduidade

| Método | Caminho | Perfis |
|---|---|---|
| PUT | `/turmas/:id/disciplinas/:disciplinaId/faltas` | PR |
| GET | `/turmas/:id/faltas/resumo` | DE, PR |
| GET | `/turmas/:id/faltas` | DE, PR |
| POST | `/faltas/:id/justificar` | PR |
| POST | `/turmas/:id/disciplinas/:disciplinaId/faltas-disciplinares` | PR |
| POST | `/faltas/:id/anular` | DE |

### Estágio e TFC (13.ª classe) e painel

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/estagios` | DE, SE, CO |
| POST | `/estagios` | DE, SE, CO |
| PATCH | `/estagios/:id` | DE, SE, CO |
| PATCH | `/estagios/:id/tfc` | DE, CO |
| GET | `/painel` | DE |

### Documentos em PDF e dados da escola

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/escola` | DE, SE, CO, PR |
| PATCH | `/escola` | DE |
| GET | `/turmas/:id/disciplinas/:disciplinaId/mini-pauta` | DE, SE, CO, PR |
| GET | `/alunos/:id/termo` | DE, SE |
| GET | `/alunos/:id/certificados/previa` | DE, SE |
| POST | `/alunos/:id/certificados` | DE, SE |
| POST | `/alunos/:id/declaracoes` | DE, SE |
| GET | `/alunos/:id/documentos` | DE, SE |
| GET | `/alunos/:id/historico` | DE, SE |
| PUT | `/alunos/:id/historico/:classe` | DE, SE |

### Horários

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/tempos` | DE, SE, CO, PR |
| PUT | `/tempos/:turno` | DE |
| GET | `/turmas/:id/horario` | DE, SE, CO, PR |
| PUT | `/turmas/:id/horario` | DE, CO |
| GET | `/horario/professor` | PR |

### Pagamentos e propinas

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/financas/rubricas` | DE, SE |
| POST | `/financas/rubricas` | DE |
| PATCH | `/financas/rubricas/:id` | DE |
| POST | `/financas/rubricas/:id/gerar` | DE |
| GET | `/financas/dividas` | DE, SE |
| GET | `/financas/resumo` | DE, SE |
| GET | `/alunos/:id/financas` | DE, SE |
| POST | `/alunos/:id/cobrancas` | DE, SE |
| POST | `/alunos/:id/pagamentos` | DE, SE |
| GET | `/pagamentos/:id/recibo` | DE, SE |
| POST | `/pagamentos/:id/anular` | DE |
| POST | `/cobrancas/:id/anular` | DE |

### Portal do encarregado e do aluno

| Método | Caminho | Perfis |
|---|---|---|
| POST | `/alunos/:id/acesso-portal` | DE, SE |
| POST | `/encarregados/:id/acesso-portal` | DE, SE |
| GET | `/portal/educandos` | EE, AL |
| GET | `/portal/alunos/:id` | EE, AL |
| GET | `/portal/avisos` | EE, AL |
| POST | `/portal/avisos/lidos` | EE, AL |
| GET | `/portal/pagamentos/:id/recibo` | EE, AL |
| GET | `/documentos/:id/pdf` | DE, SE |

### Auditoria

| Método | Caminho | Perfis |
|---|---|---|
| GET | `/auditoria` | DE |
