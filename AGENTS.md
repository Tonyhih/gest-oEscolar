# AGENTS — Regras de programação

> Regras que **qualquer pessoa ou agente de programação** segue ao alterar este repositório.
> Fontes oficiais, por esta ordem de prioridade: [PRD.md](PRD.md) (o quê) · [ARCHITECTURE.md](ARCHITECTURE.md) (como) · [DATABASE.md](DATABASE.md) · [API.md](API.md) · [DESIGN.md](DESIGN.md).
> `docs/00`–`07` e `docs/openapi.yaml` são o histórico das fases e o contrato detalhado; se divergirem destes documentos, **estes ganham** e a divergência deve ser assinalada.

---

## 0. Antes de mexer em qualquer coisa

1. **Ler o código existente** da área: rota em `api/src/routes/index.js`, serviço em `api/src/services/`, esquema em `api/src/validacao/`, ecrã em `web/src/views/`, e os testes correspondentes.
2. **Procurar um padrão igual** noutro sítio e segui-lo (ex.: o cartão "Professores por disciplina" em `TurmaView.vue` para edição em modo; `definirAtribuicoes` em `turmas.js` para uma gravação com auditoria).
3. **Fazer só a tarefa pedida.** Nada de reformatar, renomear ou "melhorar" código não relacionado.
4. Se a tarefa contradiz o PRD, as regras de avaliação ou o modelo de segurança, ou se há uma ambiguidade que impede a implementação: **parar e perguntar**. Nunca mudar requisitos em silêncio.

---

## 1. Qualidade do código e nomenclatura

- **Português (variante de Angola/Portugal, grafia do projecto)** em nomes de domínio, mensagens, comentários e commits: `director`, `lectivo`, `actualizar`, `accao`, `turmasDirigidas`. Inglês só em termos técnicos sem tradução útil (`token`, `hash`, `slot`).
- JavaScript moderno (ES modules, `async/await`), 2 espaços, `;`, aspas simples, linhas até ~120 caracteres — como o código actual.
- Funções pequenas e com nome de acção: `obterTurmaAcessivel`, `exigirProfessorDaDisciplina`, `definirAtribuicoes`.
- Comentários explicam **porquê** (regra, requisito RF/RN/RNF, armadilha), não o quê. Referenciar o requisito quando existir: `/** RF08 */`.
- Sem código morto, sem `console.log` de depuração, sem `TODO` sem dono.

---

## 2. Estrutura do projecto e das pastas

| Onde | O quê |
|---|---|
| `api/src/routes/index.js` | Todas as rotas; ordem fixa autenticação → perfil → validação → controlador |
| `api/src/controllers/index.js` | Adaptadores de uma linha; **sem regras** |
| `api/src/services/<area>.js` | Regras de negócio e SQL da área; assinatura `(bd, utilizador, ...)` |
| `api/src/validacao/` | Esquemas Zod |
| `api/migrations/NNN_nome.sql` | Alterações ao esquema (só ficheiros novos) |
| `api/tests/{unit,bd,integracao}/` | Testes |
| `web/src/views/` | Um ficheiro por ecrã |
| `web/src/components/` | Componentes usados em 2+ ecrãs |
| `web/src/api/cliente.js` | Único acesso HTTP |
| Raiz | `PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `AGENTS.md`, `README.md` |

Não criar pastas ou camadas novas (repositórios, DTOs, "helpers" genéricos) sem aprovação.

---

## 3. Reutilização de componentes

- **API:** reutilizar `util/sql.js` (`inserir`, `actualizar`, `colunas`, `camel`, `paginar`), `obterTurmaAcessivel`, `exigir*`, `registar()` da auditoria, os erros `naoEncontrado/proibido/regra/conflito`, e os esquemas base de `validacao/comum.js`.
- **Web:** `usePedido` para leituras, `useAccao` para gravações, `EstadoPedido` e `MensagemAccao` em todos os ecrãs, `util/formatar.js` para números, datas e Kz. Classes Bootstrap conforme [DESIGN.md](DESIGN.md).
- Duplicar uma vez é aceitável; à terceira, extrair.

---

## 4. Gestão de dependências

- **Não acrescentar dependências** sem necessidade clara e aprovação. Preferir a biblioteca padrão do Node, o que já existe, ou 20 linhas de código.
- Usar `npm ci` (há `package-lock.json`); nunca apagar ou regenerar o lock sem motivo.
- Node **24** (`engines`). Actualizações de dependências vêm do Dependabot e só se juntam com os testes verdes.
- Uma dependência nova tem de: ser mantida, não ter vulnerabilidades conhecidas (`npm audit`), funcionar sem binários nativos (Render/GitHub Actions).

---

## 5. Segurança dos tipos

O projecto é **JavaScript, não TypeScript**. A segurança de tipos vem de:
- **Zod em todas as entradas** da API (body, query, params). Nada chega a um serviço sem passar por um esquema.
- **Restrições na base de dados** (`CHECK`, FK, `NOT NULL`, tipos `uuid`/`numeric`/`date`).
- **JSDoc** nas funções exportadas com parâmetros não óbvios (como já existe em `erros.js`, `sql.js`, `usePedido.js`).
- Números de notas e dinheiro: nunca somar dinheiro em vírgula flutuante (usar cêntimos inteiros); nunca calcular médias oficiais em JavaScript (estão na vista `v_resultados_disciplina`).

Não migrar para TypeScript sem aprovação.

---

## 6. Tratamento de erros

- **API:** lançar `ErroAplicacao` (via `naoEncontrado`, `proibido`, `regra`, `conflito`) com mensagem em português para o utilizador. Não usar `try/catch` só para reenviar — o Express 5 encaminha erros `async` para `tratarErros`.
- Recurso de outra escola → **404**, nunca 403.
- Nunca devolver stack traces, SQL ou mensagens do PostgreSQL ao cliente.
- **Web:** os erros chegam como `ErroApi`; mostrar com `EstadoPedido`/`MensagemAccao`. Não engolir erros em silêncio.

---

## 7. Segurança e gestão de segredos

- **Nunca** escrever segredos no código, nos testes, nos commits, nos logs ou nas mensagens: `DATABASE_URL`, `JWT_SECRET`, palavras-passe reais, tokens. Usar `.env` (não versionado) e as variáveis do Render.
- A escola vem **sempre** de `req.utilizador` — ignorar qualquer `escolaId` vindo do cliente.
- Todas as consultas de dados de escola filtram por `escola_id`.
- Não enviar dados sensíveis de alunos (morada, documento, telefone, naturalidade) a professores; não enviar dados de alunos ao administrador da plataforma.
- Não remover nem enfraquecer: helmet, CORS em lista branca, limite de login, bcrypt custo 12, algoritmo fixo do JWT, triggers "sem delete"/"só inserção".
- Não aceder à base de dados de **produção** a partir de tarefas de desenvolvimento, salvo pedido explícito do autor.

---

## 8. Acesso à base de dados e às APIs

- **SQL sempre parametrizado** (`$1, $2…`). Proibido concatenar valores em SQL. Nomes de colunas só via `colunas()`.
- Várias escritas = **uma transacção** (`bd.transaccao`). Concorrência: `FOR UPDATE` quando há contadores ou capacidades.
- **Esquema:** só por migração nova `api/migrations/0NN_descricao.sql`; nunca editar uma migração já aplicada; actualizar o Anexo A de [DATABASE.md](DATABASE.md).
- **Nunca `DELETE`** em dados académicos, financeiros ou de auditoria; desactivar ou anular com motivo.
- Alterações a dados académicos, financeiros ou de contas → `registar()` na auditoria, na mesma transacção.
- **Front-end:** só através de `web/src/api/cliente.js`; nunca `fetch` directo.
- Rotas novas seguem [API.md §11](API.md#11-convenções-para-rotas-novas).

---

## 9. Testes

Correr antes de dar uma tarefa por concluída:

```bash
cd api && npm test     # Vitest + Supertest + PGlite (não precisa de PostgreSQL)
```

```bash
cd web && npm test && npm run build
```

- Cada alteração de comportamento traz testes: **unitários** para regras puras, **integração** para rotas (caso feliz, 403 de perfil, 404 de outra escola, 400 de validação, 422/409 de regra), **bd** para restrições novas.
- Usar o contexto de `api/tests/integracao/contexto.js` (`criarContexto`, `ctx.como(email)`, utilizadores do seed `A`, `B`, `ADMIN`).
- Não apagar nem enfraquecer testes existentes para os pôr a passar; se um teste estiver errado, explicar porquê.
- O e2e (`cd web && npm run e2e`) precisa da API em memória (`cd api && npm run dev:memoria`), do front-end servido (`npm run build && npm run preview`) e do Playwright; ver o cabeçalho de `web/e2e/fluxos.cjs`. Usar em alterações de ecrã relevantes.
- No relatório final: ficheiros alterados, testes corridos e resultado (passaram/falharam), problemas em aberto.

---

## 10. Documentação

- Uma alteração que muda comportamento visível actualiza **no mesmo pull request**: o documento de referência correspondente (PRD/DESIGN/ARCHITECTURE/DATABASE/API), `docs/openapi.yaml` (se mexer na API) e o catálogo de rotas em [API.md §12](API.md#12-catálogo-de-rotas).
- Decisões novas: acrescentar à tabela de decisões do PRD (§11) ou ao registo em `docs/00-enquadramento.md §7`.
- Suposições marcadas com ⚠️; decisões por aprovar com 🔶.
- Não criar documentos novos se um destes servir.

---

## 11. Disciplina de Git e gestão de alterações

- **Nunca** trabalhar directamente no `main`. Um ramo por tarefa: `funcionalidade/<tema>`, `correccao/<tema>`, `docs/<tema>` (ou `claude/<tema>` quando é um agente).
- Commits pequenos e coerentes, mensagem em português, no imperativo ou descritiva, como no histórico: "Avisos no portal e faltas vermelhas (disciplinares)".
- Um pull request por tarefa, com: o quê e porquê, requisitos (RF/RN) afectados, testes corridos, decisões pendentes. Os testes do GitHub Actions têm de estar verdes antes do merge.
- O merge no `main` **publica em produção** (Render e GitHub Pages): tratar o merge como uma publicação.
- Não reescrever o histórico partilhado (`push --force` no `main` é proibido).
- Não juntar alterações não relacionadas no mesmo commit ou pull request.
