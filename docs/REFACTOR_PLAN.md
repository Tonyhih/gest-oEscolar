# Plano de refatoração do PJschool

**Data:** 21 de Dezembro de 2026 · **Estado:** aprovado (21 dez 2026)
**Baseado em:** [docs/CURRENT_STATE.md](CURRENT_STATE.md) (problemas P1 a P10, secção 14), [docs/ARCHITECTURE.md](ARCHITECTURE.md) (aprovado a 21 dez) e [AGENTS.md](../AGENTS.md).
**Execução:** todas as fases são feitas já, uma depois da outra, pelo agente, uma tarefa por PR, cada uma aprovada pelo António antes de ser junta. **Lançamento:** 15 de Janeiro de 2027. **Dados:** ainda não há escolas reais, só dados de teste.

Este plano não tem código. Cada tarefa tem um identificador (`F0.3`), é pequena, cabe num PR e tem um critério verificável. As regras de trabalho estão no `AGENTS.md`: passos pequenos, sistema sempre a funcionar, um PR por tarefa, nada se junta sem aprovação do responsável.

---

## 0. Onde o pedido foi adaptado aos documentos aprovados

| Pedido | Como fica neste plano | Porquê |
|---|---|---|
| "TypeScript gradual se aprovado" na Fase 0 | **Sai da Fase 0.** A verificação de tipos com `checkJs` entra na Fase 3 (F3.4) | ARCHITECTURE §10 aprovou "sem TypeScript" e `checkJs` só depois do lançamento; como todas as fases passaram para antes do lançamento, §10 foi actualizado (secção 9) |
| Lint na Fase 0 | **Não entra.** No lugar dele, um teste que garante que o domínio não importa nada de fora (F0.2) | ESLint não está em ARCHITECTURE.md e o plano não pode trazer tecnologias novas. Fica como decisão para aprovar (secção 9) |
| Fase 2: hierarquia de perfis | **`Utilizador` tem um `Perfil`** (composição) e `Perfil.de(utilizador)` é a Factory | ARCHITECTURE §1.3 e AGENTS.md §3 |
| Fase 4: Strategy de cálculo de propinas | **Não entra** (22 dez 2026): a comparticipação segue a mesma regra da propina, por isso não há duas regras para escolher. Na Fase 4 entra a Strategy que já existe (`RegimeAvaliacao`) com a correcção de Liskov | ARCHITECTURE §5.2 |
| Fase 5: Adapter de pagamentos e SMS | **Não entra** enquanto não houver fornecedor. O Adapter que conta é o `LigacaoBase` (já existe) | ARCHITECTURE §5.2 |
| "Nenhuma fase começa sem a anterior concluída" e "o que tem de estar pronto antes de 15 jan" | **Os 7 trabalhos aprovados para antes do lançamento (ARCHITECTURE §12.1) entram todos na Fase 0**, junto com a rede de segurança. As Fases 1 a 5 seguem-se logo a seguir, também antes do lançamento, cada uma só depois da anterior concluída | Esses 7 trabalhos tocam em fases diferentes (erros, dinheiro, conflitos offline). Pô-los na Fase 0 cumpre as duas regras: a ordem das fases e a lista aprovada |

---

## 1. Visão geral

| Fase | Quando | Tema | Pilar / princípio |
|---|---|---|---|
| **0** | **Já, a seguir à aprovação deste plano** | Rede de segurança e os 7 trabalhos aprovados | Base para todos; I e D do SOLID (erros), encapsulamento (`Dinheiro`) |
| 1 | Já, depois da Fase 0 | Entidades do domínio que faltam | Abstracção, encapsulamento |
| 2 | Depois da Fase 1 | `Utilizador` + `Perfil` e Factory | Polimorfismo, composição; O e L |
| 3 | Depois da Fase 2 | Camadas, Repository e injecção nos módulos antigos | S, I, D |
| 4 | Depois da Fase 3 | Observer, Command, Strategy e State | O, S |
| 5 | Depois da Fase 4 | Façade, Chain of Responsibility, Adapter e front-end | S, D (front-end) |

**Módulos (servem para agrupar as tarefas e os PRs em todas as fases):**

| Módulo | Inclui (hoje) |
|---|---|
| Académico | notas e pautas (`aplicacao/notas/`), avaliação, conselho (`services/conselho.js`), faltas, provas, estágios, quadro de honra, documentos e PDFs |
| Financeiro | finanças dos alunos (`aplicacao/financas/`, `services/financas.js`), cobrança da plataforma (`services/cobranca.js`) |
| Utilizadores | autenticação, acessos e códigos (`services/acessos.js`), utilizadores, plataforma e acesso restrito, pessoas, estrutura |
| Sincronização | modo offline (`web/src/offline/`, `web/src/api/cliente.js`), idempotência, PWA/APK, portal |
| Transversal | testes, CI, front-end partilhado (`App.vue`, componentes) |

---

## 2. Fase 0: rede de segurança e os 7 trabalhos aprovados

**Objectivo:** chegar a 15 de Janeiro com os riscos maiores do diagnóstico cobertos por testes e corrigidos, sem mudar o que a app mostra (excepto o aviso de conflito em F0.10).
**Pilar / princípio:** inversão de dependências (o domínio deixa o HTTP), encapsulamento (`Dinheiro`), e a rede de testes que as fases seguintes exigem.

### 2.1 Tarefas

| ID | Tarefa | Ficheiros / módulos | Depende de | Módulo | Problema |
|---|---|---|---|---|---|
| F0.1 | Testes de caracterização das rotas que nenhum teste chama pelo caminho: `GET /catalogo/classes` e `POST /matriculas/confirmacoes`; confirmar que as do conselho estão cobertas | `api/tests/integracao/` | — | Transversal | CURRENT_STATE §11 |
| F0.2 | Teste da regra de dependências: nenhum ficheiro de `api/src/dominio/` importa de fora de `dominio/`. Começa com a lista dos 12 ficheiros que hoje importam `middleware/erros.js` como excepções conhecidas | `api/tests/unit/` | — | Transversal | P5 |
| F0.3 | Teste da auditoria: para cada rota de escrita, um pedido válido acrescenta pelo menos uma linha à `auditoria`. As rotas que hoje falham entram numa lista de lacunas, para decidir uma a uma | `api/tests/integracao/`, `services/auditoria.js` | F0.1 | Transversal | P6 |
| F0.4 | Teste das transições: compara as transições de `EstadoMatricula`, `EstadoCobranca` e `EstadoPagamento` com os gatilhos de `migrations/027_transicoes_estado.sql` | `api/tests/integracao/`, `dominio/matriculas/`, `dominio/financas/` | — | Financeiro | P9 |
| F0.5 | Teste de paridade das fórmulas: uma tabela de casos (geral, técnico, classe de exame, só MAC, pesos diferentes, metades) corre pela vista SQL e por `web/src/util/avaliacao.js`; os resultados têm de ser iguais | `api/tests/`, `web/src/util/avaliacao.js`, `migrations/010`, `015`, `024` | — | Académico | P1 |
| F0.6 | e2e no CI: o `web/e2e/fluxos.cjs` (Playwright, já usado) corre no `web.yml` contra a API com dados fictícios | `.github/workflows/web.yml`, `web/package.json` | — | Transversal | P3 |
| F0.7 | Classes de erro do domínio em `dominio/partilhado/erros.js`; `tratarErros` traduz-as; os 12 ficheiros do domínio passam a usá-las; a lista de excepções de F0.2 fica vazia. O JSON de erro não muda | `api/src/dominio/**`, `middleware/erros.js` | F0.2 | Transversal (com Académico e Financeiro) | P5 |
| F0.8 | `Dinheiro` passa para `dominio/partilhado/`; `services/financas.js` e `services/cobranca.js` deixam os conversores próprios e `Number` | `dominio/financas/Dinheiro.js`, `services/financas.js`, `services/cobranca.js` | F0.7 | Financeiro | P7 |
| F0.9 | A API acrescenta ao detalhe da turma as colunas de cada trimestre, vindas do `RegimeAvaliacao`; `LancarNotasView.vue` e `NotasView.vue` deixam de decidir as colunas; `services/documentos.js` deixa de fazer médias e lê-as da vista | `dominio/avaliacao/regimes.js`, `services/turmas.js`, `services/documentos.js`, `web/src/views/LancarNotasView.vue`, `NotasView.vue` | F0.5, F0.6 | Académico | P1 |
| F0.10 | Conflito de versão na grelha de notas: campo opcional com a última alteração conhecida; o servidor responde 409 (`ConflitoDeVersao`) se a grelha mudou; a fila mostra o registo como recusado, com a escolha de recarregar ou forçar | `aplicacao/notas/LancarNotas.js`, `repositorios/RepositorioNotas.js`, `web/src/offline/fila.js`, `web/src/views/LancarNotasView.vue` | F0.6, F0.7 | Sincronização (com Académico) | P4 |
| F0.11 | `exigirAcessoRestrito` sai de `services/acessoRestrito.js` para `middleware/`; parte-se a dependência circular `services/documentos.js` ↔ `services/conselho.js` | `services/acessoRestrito.js`, `routes/index.js`, `services/documentos.js`, `services/conselho.js` | F0.1 | Utilizadores (com Académico) | P10 |

```mermaid
flowchart LR
  F01[F0.1 caracterização] --> F03[F0.3 auditoria]
  F01 --> F011[F0.11 circular e middleware]
  F02[F0.2 regra de dependências] --> F07[F0.7 erros do domínio]
  F07 --> F08[F0.8 Dinheiro]
  F07 --> F010[F0.10 conflito 409]
  F05[F0.5 paridade das fórmulas] --> F09[F0.9 colunas do regime]
  F06[F0.6 e2e no CI] --> F09
  F06 --> F010
  F04[F0.4 transições]
```

### 2.2 Ordem de execução **[Aprovação]**

A Fase 0 faz-se **já**, de seguida, sem calendário por semanas: uma tarefa de cada vez, cada uma num PR que o António aprova antes de ser junto. A ordem segue as dependências do diagrama:

| Ordem | Tarefas | Notas |
|---|---|---|
| 1 | F0.2, F0.1, F0.4, F0.5, F0.6 | Redes de segurança: só testes e CI, nada muda para o utilizador |
| 2 | F0.3, F0.7, F0.11 | |
| 3 | F0.8, F0.9, F0.10 | As que mudam código de produção; cada uma publica o site ao ser junta (`vps.yml`) |
| 4 | Ensaio completo com dados de teste: e2e, PWA e APK num Android, modo offline | Depois da última tarefa; fecha a Fase 0 |

### 2.3 Testes necessários
São as próprias tarefas F0.1 a F0.6. Além disso: cada tarefa de F0.7 a F0.11 passa nos testes de integração existentes **sem os alterar**, e F0.10 tem testes novos (API: 409 com versão antiga, gravação normal sem o campo; web: registo recusado na fila).

### 2.4 Critérios de conclusão
- Os 6 testes de rede (F0.1 a F0.6) estão no CI e verdes.
- A lista de excepções de F0.2 está vazia.
- A lista de lacunas de F0.3 tem uma decisão para cada rota (corrigida ou aceite com motivo).
- Os workflows `api-testes.yml`, `web.yml` e `seguranca.yml` estão verdes em `main`.
- O ensaio final (§2.2, ordem 4) correu sem erros bloqueantes.

### 2.5 Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Mudanças de produção feitas depressa, umas atrás das outras | Redes de segurança primeiro (não mexem em produção); um PR por tarefa, com os testes a passar antes de seguir para a próxima |
| F0.3 encontra muitas rotas sem auditoria | Regista-se a lista; na Fase 0 corrigem-se só as de notas, pagamentos e contas; as outras resolvem-se na Fase 4 (Observer) |
| F0.10 muda o que o professor vê | Campo opcional: versões antigas da app gravam como hoje; mensagem clara; testado no e2e |
| e2e lento ou instável no CI | Corre num job à parte; uma falha investiga-se, nunca se desliga (AGENTS.md §10) |
| Publicação automática em `main` (`vps.yml`) | Cada PR que mexa em `api/` ou `web/` só se junta com aprovação |

---

## 3. Fase 1: entidades do domínio que faltam

**Objectivo:** dar classe às entidades que hoje são linhas soltas nos serviços antigos, sem mudar a base de dados nem as rotas.
**Pilar:** abstracção e encapsulamento (ARCHITECTURE §1.1 e §1.2).

| ID | Tarefa | Ficheiros | Depende de | Módulo |
|---|---|---|---|---|
| F1.1 | `CodigoAcesso` (emitir, validar, expirou) | `dominio/acessos/`, a partir de `services/acessos.js` | Fase 0 | Utilizadores |
| F1.2 | `Aluno` e `Encarregado` (dados validados, contacto principal) | `dominio/pessoas/`, a partir de `services/pessoas.js` | Fase 0 | Utilizadores |
| F1.3 | `ConselhoNotas` (votar, fechar, reabrir) | `dominio/conselho/`, a partir de `services/conselho.js` | Fase 0 | Académico |
| F1.4 | `Falta` (justificar, anular) | `dominio/faltas/`, a partir de `services/faltas.js` | Fase 0 | Académico |
| F1.5 | `NotaCobrancaEscola` com `Dinheiro` | `dominio/financas/`, a partir de `services/cobranca.js` | F0.8 | Financeiro |
| F1.6 | Comando de fila no front-end como objecto (`ComandoOffline` com `descricao` e chave), lendo os registos antigos do IndexedDB sem mudar o formato | `web/src/offline/` | F0.10 | Sincronização |

Nesta fase as entidades são **usadas pelos serviços antigos** (o serviço cria a entidade e chama o método); a passagem para casos de uso é a Fase 3.

- **Testes:** unitários por entidade (sem base de dados); os de integração passam sem alterações.
- **Conclusão:** cada entidade tem os campos privados, só muda por métodos, e o serviço antigo correspondente já não altera esses dados directamente.
- **Riscos:** duplicar regras entre a entidade e o serviço → cada PR apaga do serviço a regra que passou para a entidade; nenhum PR com as duas.

---

## 4. Fase 2: `Utilizador`, `Perfil` e Factory

**Objectivo:** acabar com as listas de perfis repetidas na API e no front-end.
**Pilar / princípio:** polimorfismo e composição; aberto/fechado (um perfil novo é uma classe nova); Liskov (todos os perfis respondem a tudo).

| ID | Tarefa | Ficheiros | Depende de | Módulo |
|---|---|---|---|---|
| F2.1 | `Utilizador` e `Perfil` com as 9 subclasses; `Perfil.de(utilizador)` | `dominio/utilizadores/` | Fase 1 | Utilizadores |
| F2.2 | `perfil.permissoes()` com as mesmas regras das listas actuais (`middleware/autorizacao.js`, `routes/index.js`); teste que compara rota a rota a lista antiga com a permissão nova | `dominio/utilizadores/`, `api/tests/` | F2.1 | Utilizadores |
| F2.3 | Middleware `exigirPermissao(accao)`; as rotas passam de `exigirPerfil` para ele, um módulo por PR | `middleware/`, `routes/index.js` | F2.2 | Utilizadores, com cada módulo |
| F2.4 | `perfil.painel()`; `services/inicio.js` deixa de testar listas | `services/inicio.js` | F2.1 | Utilizadores |
| F2.5 | `GET /auth/eu` acrescenta `permissoes` (campo opcional); `web/src/util/menu.js`, `router/index.js` e `InicioView.vue` usam-no | `services/autenticacao.js`, `web/src/` | F2.3 | Sincronização (front-end) |

- **Testes:** unitários de cada `Perfil`; o teste de F2.2 (antes = depois); `isolamento-permissoes.test.js` e `subdirectores*.test.js` passam sem alterações.
- **Conclusão:** não há listas de perfis em `routes/index.js`, `menu.js`, `router/index.js` nem `InicioView.vue`; o "director de turma" continua a funcionar.
- **Riscos:** abrir uma permissão por engano → o teste de F2.2 compara todas as rotas antes de qualquer mudança; uma app antiga sem `permissoes` no `/auth/eu` → o front-end mantém a lista antiga como recurso enquanto houver versões antigas instaladas.

---

## 5. Fase 3: camadas, Repository e injecção de dependências

**Objectivo:** migrar os serviços antigos para `aplicacao/` + `repositorios/` + `controladores/`, um módulo por vez, até `services/` e `controllers/` desaparecerem.
**Princípios:** responsabilidade única, segregação de interfaces, inversão de dependências (ARCHITECTURE §2 a §4).

Ordem por risco (ARCHITECTURE §12.2): acessos → conselho → documentos e PDFs → turmas e estrutura → faltas → pessoas → portal → plataforma e cobrança.

Cada módulo segue os mesmos passos (um PR cada):

| Passo | O quê |
|---|---|
| a | `Repositorio<Modulo>` a estender `RepositorioBase`, com o SQL que hoje está no serviço |
| b | Casos de uso em `aplicacao/<modulo>/`, com `dependencias<Modulo>(ligacao)` e `casosDeUso<Modulo>(ligacao)` |
| c | `<Modulo>Controller` e vistas JSON; as rotas do módulo passam para `routes/<modulo>.js` e os esquemas para `validacao/<modulo>.js` |
| d | Apaga-se o serviço antigo e a parte de `controllers/index.js` |

Tarefas transversais da fase:

| ID | Tarefa | Depende de | Módulo |
|---|---|---|---|
| F3.1 | `pdf/documentos.js` dividido num ficheiro por documento, com `pdf/catalogo.js`; o trabalhador lê o catálogo | — | Académico |
| F3.2 | `pdf/gerador.js` recebe a ligação em vez de a ir buscar ao `AsyncLocalStorage`; sai `infra/pedido-actual.js` | F3.1 | Académico |
| F3.3 | `seed.js` e dados de demonstração saem de `src/` para `scripts/` | — | Transversal |
| F3.4 | Verificação de tipos com `checkJs` em `dominio/` e `aplicacao/`, `tsc --noEmit` no CI (aprovado em ARCHITECTURE §10) | módulos migrados | Transversal |

- **Testes:** os de integração do módulo passam **sem alterações** (prova de que nada mudou por fora); unitários de cada caso de uso com repositórios falsos.
- **Conclusão:** `api/src/services/` e `api/src/controllers/` não existem; `routes/index.js` só monta os ficheiros por módulo; `checkJs` verde.
- **Riscos:** um repositório novo esquecer o contexto da escola → `RepositorioBase` já recusa sem `ContextoEscola` e `rls.test.js` cobre as tabelas; perder um registo de auditoria → o teste de F0.3.

---

## 6. Fase 4: Observer, Command, Strategy e State

**Objectivo:** tirar dos casos de uso o que hoje se repete à mão e completar os padrões aprovados.
**Princípios:** aberto/fechado e responsabilidade única.

| ID | Tarefa | Ficheiros | Depende de | Módulo |
|---|---|---|---|---|
| F4.1 | Eventos do domínio publicados na unidade de trabalho (`TrimestrePublicado`, `NotasLancadas`, `PagamentoRegistado`…) | `dominio/partilhado/eventos.js`, `repositorios/RepositorioBase.js` | Fase 3 | Transversal |
| F4.2 | `ObservadorAuditoria` na mesma transacção; os casos de uso deixam de chamar `registar()`, um módulo por PR | `aplicacao/observadores/` | F4.1 | Cada módulo |
| F4.3 | `ObservadorAvisos`: os avisos às famílias saem de `PublicarTrimestre` e dos outros casos de uso | `aplicacao/observadores/`, `services/avisos.js` | F4.1 | Académico |
| F4.4 | Comandos da fila completos (`ComandoGravarGrelha`, `ComandoRegistarPagamento`…), cada um sabe descrever-se e reagir a um 409 | `web/src/offline/comandos.js` | F1.6 | Sincronização |
| F4.5 | Liskov nos regimes: `permiteNotasNumericas`, `permiteExame`… e o caso de uso recusa | `dominio/avaliacao/regimes.js`, `aplicacao/notas/` | Fase 3 | Académico |
| F4.6 | State nos módulos migrados que tenham estados (conselho aberto/fechado, pedidos de documentos), com o mesmo teste de F0.4 se houver gatilho | `dominio/conselho/`, `dominio/documentos/` | Fase 3 | Académico |
| F4.7 | Strategy de propinas e comparticipações. **Fechada sem Strategy (22 dez 2026):** a regra é a mesma para todas as naturezas (cada escola define valor e multa; o nome fica «Propina»); teste `propinas-regra-unica.test.js` | `dominio/financas/` | Definição | Financeiro |

- **Testes:** F0.3 continua verde depois de cada módulo passar para o observador; unitários dos observadores e dos comandos; e2e do modo offline.
- **Conclusão:** nenhum caso de uso chama `registar()` nem os avisos directamente; a fila só tem comandos.
- **Riscos:** um observador fora da transacção gravar auditoria de uma operação que falhou → os observadores correm dentro da unidade de trabalho, e há um teste com falha a meio.

---

## 7. Fase 5: Façade, Chain of Responsibility, Adapter e front-end

**Objectivo:** fechar os padrões da camada de entrada e refazer o front-end por camadas.
**Princípios:** responsabilidade única e inversão de dependências no front-end.

| ID | Tarefa | Ficheiros | Depende de | Módulo |
|---|---|---|---|---|
| F5.1 | `MatricularNovo` como única entrada para matricular um aluno novo (importações e portal passam a usá-la) | `aplicacao/matriculas/` | Fase 4 | Financeiro (matrículas) |
| F5.2 | Ordem da cadeia de middlewares documentada e testada (limites → autenticação → permissão → validação → idempotência) | `routes/`, `middleware/`, `api/tests/` | Fase 4 | Transversal |
| F5.3 | `LigacaoBase` como Adapter: teste de contrato que corre os mesmos casos no PGlite e no PostgreSQL 16 do CI | `infra/`, `api/tests/bd/` | — | Transversal |
| F5.4 | Módulos de recursos em `web/src/api/recursos/`; as vistas deixam de chamar `api.get('/…')`, um módulo por PR | `web/src/api/`, `web/src/views/` | Fase 4 | Sincronização |
| F5.5 | `useGrelhaNotas` e outros composables; `LancarNotasView.vue`, `NotasView.vue` e `PortalNotasView.vue` usam-nos | `web/src/composables/`, `web/src/views/` | F5.4 | Académico |
| F5.6 | Componentes de apresentação com testes; `App.vue` e `EntrarView.vue` divididos | `web/src/components/`, `web/tests/` | F5.4 | Transversal |
| F5.7 | Adapters de pagamentos ou SMS **só quando houver fornecedor escolhido** | `infra/` | Decisão | Financeiro |

- **Testes:** cada vista refeita tem testes de componente; e2e verde; o teste de F5.3 verde.
- **Conclusão:** nenhuma vista chama a API directamente; `api/cliente.js` continua a ser o único ponto de saída; formato da fila e contratos da API iguais (AGENTS.md §12).
- **Riscos:** partir o modo offline → a fila e o cliente HTTP não mudam de formato; e2e e testes de `web/tests/offline.test.js` em cada PR.

---

## 8. O que se faz antes de 15 de Janeiro de 2027

**Todas as fases, de 0 a 5**, feitas já e em sequência: cada fase só começa quando a anterior cumpre os seus critérios de conclusão. Cada tarefa é um PR aprovado pelo António. Fica fora só a tarefa que depende de uma decisão ainda por tomar: F5.7 (Adapters de pagamentos ou SMS, à espera de fornecedor). A F4.7 fechou a 22 dez 2026 sem Strategy, porque a regra é a mesma para todas as escolas.

No fim da Fase 5 repete-se o ensaio completo da Fase 0 (e2e, PWA e APK num Android, modo offline).

**Risco maior:** a Fase 3 migra cerca de 6200 linhas de `services/` (CURRENT_STATE §4) e muda quase todos os módulos da API em pouco tempo antes de 15 de Janeiro. Mitigação: cada fase termina com o sistema a funcionar e todos os testes verdes, por isso o que estiver concluído à data do lançamento é estável; **[Aprovação]** proponho que, nos dois dias antes do lançamento, só se juntem correcções e o ensaio final, mesmo que uma fase fique a meio (os módulos ainda não migrados continuam a funcionar no estilo antigo).

## 9. Decisões que precisam da aprovação do António

1. **Os 7 trabalhos aprovados para antes do lançamento entram na Fase 0**, para respeitar ao mesmo tempo a ordem das fases e a lista de ARCHITECTURE §12.1.
2. **Todas as fases antes do lançamento**, como pedido. O `ARCHITECTURE.md` foi actualizado no mesmo PR: §12 (deixa de haver "depois do lançamento", excepto F4.7 e F5.7) e §10 (`checkJs` passa para a Fase 3, antes do lançamento).
3. **Só correcções nos dois dias antes do lançamento**, mesmo que uma fase fique a meio (secção 8).
4. **Sem lint (ESLint) por agora**, porque não está em ARCHITECTURE.md. Se o quiser, entra numa tarefa própria da Fase 0, com a dependência justificada.
5. **A Fase 0 faz-se já**, pela ordem de §2.2, um PR por tarefa, com um ensaio completo no fim (incluindo a APK num Android).

## 10. Primeira tarefa recomendada

**F0.2: teste da regra de dependências do domínio.** É pequena (um teste, sem mexer em código de produção), não depende de nada, protege já todo o código novo e é a base de F0.7 (classes de erro). A seguir vêm F0.1, F0.4, F0.5 e F0.6, também só testes.
