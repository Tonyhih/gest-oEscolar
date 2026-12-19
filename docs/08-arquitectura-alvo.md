# 8. Arquitectura-alvo: MVC com orientação a objectos, isolamento entre escolas e escala

**Estado:** aprovado (2026-12-18) · Este documento regista as decisões antes de programar; cada fase entra num PR próprio.

---

## 1. Objectivos e restrições

| | Valor | Origem |
|---|---|---|
| Escolas | **1000** | Objectivo |
| Alunos por escola | **2000** (2 milhões no total) | Objectivo |
| Professores a lançar notas ao mesmo tempo | **3000 no total do sistema** | Confirmado |
| Isolamento entre escolas | Por **precaução e profissionalismo** (segurança dos dados); não há contratos que exijam dados à parte | Confirmado |
| Relatórios que cruzam escolas (provinciais, nacionais) | **Sim** | Confirmado |
| Orçamento de infra-estrutura | **400 USD por ano** (~33 USD por mês) | Confirmado |
| Prazo para chegar às 1000 escolas | **Anos** | Confirmado |

### Estimativa de carga

| Grandeza | Estimativa |
|---|---|
| Professores no total (≈ 1 por 25 alunos) | ~80 000 |
| Notas por ano (2 M alunos × 12 disciplinas × 3 trimestres) | ~72 milhões de linhas |
| Faltas por ano | centenas de milhões de linhas |
| Base de dados ao fim de alguns anos | ~15 a 30 GB, a crescer todos os anos |
| 3000 professores, cada um a gravar uma grelha de 40 alunos a cada ~30 s | ~100 pedidos/s · ~4000 notas/s |
| Pico no último dia do trimestre (10×) | ~1000 pedidos/s |

**Conclusões:**

1. **Gravar notas não é o problema difícil.** Um PostgreSQL bem dimensionado aguenta este volume de escritas.
2. **Os pontos fracos reais são três:**
   - a **geração de PDFs**, que usa muito processador e bloqueia a thread do Node;
   - o **pico do fim de trimestre**, quando os telemóveis enviam ao mesmo tempo as notas guardadas sem internet;
   - o **volume histórico**, que torna as consultas mais lentas com os anos.

---

## 2. Ponto de partida (o que existe hoje)

- **Back-end:** monólito modular em camadas: `routes → middleware → controllers → services → bd`.
  - Os 29 serviços escrevem SQL directamente, sem ORM.
  - `criarApp({ bd, config })` injecta as dependências, o que permite testar com PGlite.
- **Base de dados:**
  - partilhada entre escolas, com `escola_id` em todas as tabelas;
  - **76 chaves estrangeiras compostas `(escola_id, id)`**;
  - tabelas que só aceitam inserções (auditoria, notas, matrículas, faltas, pagamentos);
  - papel `pjschool_app` com privilégio mínimo.
- **Front-end:**
  - SPA Vue 3 (MVVM), Vue Router com guardas, Pinia só para a sessão, cliente HTTP centralizado;
  - funciona sem internet: Service Worker, IndexedDB e uma fila de envio com `Idempotency-Key`.
- **Qualidade:** 443 testes da API, 118 da web, e2e com 90 passos, e o CI no GitHub Actions.

---

## 3. Decisões

### D1. Isolamento: base partilhada com três barreiras

**Decisão:** manter **uma base de dados partilhada** com `escola_id` e acrescentar **Row-Level Security (RLS)**. Não usar um *schema* nem uma base de dados por escola.

**Porquê:**
- O isolamento é uma precaução e não uma exigência contratual.
- Os relatórios cruzam escolas.
- O orçamento não paga 1000 bases de dados nem a operação de 1000 migrações.

| Barreira | Onde | O que impede | Estado |
|---|---|---|---|
| `ContextoEscola` obrigatório em todos os repositórios | Código (orientação a objectos) | Escrever uma consulta sem dizer de que escola é | ✅ Fase 1 |
| Chaves estrangeiras compostas `(escola_id, id)` | Base de dados | Misturar dados de duas escolas na mesma relação | Já existe |
| **RLS** em todas as tabelas com `escola_id` | Base de dados | Que um erro numa consulta devolva linhas de outra escola | ✅ Fase 1 |

**Como funciona a RLS (implementada na fase 1, migração 025):**
- Cada pedido HTTP recebe uma **ligação própria** (`req.bd`, classe `LigacaoBase`). A autenticação diz-lhe de que escola é o pedido com um `ContextoEscola`; a ligação aplica-o na sessão do PostgreSQL com `set_config('app.escola_id', …, false)` e repõe tudo (`RESET ROLE` e escola vazia) antes de devolver o cliente ao *pool*. Assim mantém-se o comportamento de sempre (cada instrução confirma sozinha, ou `bd.transaccao` para várias). Nos testes com PGlite cada operação é uma transacção com `SET LOCAL`.
- Há quatro contextos: **escola** (os utilizadores de uma escola), **plataforma** (o administrador da plataforma), **sistema** (rotas públicas: entrar, activar conta, recuperar palavra-passe, e a leitura do utilizador durante a autenticação) e **nenhum**, o valor por omissão, que **não vê nenhuma linha**. Uma consulta esquecida sem contexto devolve vazio, nunca dados de outra escola.
- Cada tabela com `escola_id` tem a política `escola_do_pedido`: `USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (…)`. O `(SELECT …)` faz o PostgreSQL calcular a escola uma vez por consulta e não uma vez por linha. `escolas` usa o `id`; `avisos_lidos` e `pedidos_idempotentes` herdam a escola do aviso e do utilizador.
- O papel `pjschool_app` fica sujeito à RLS, nunca tem `BYPASSRLS` e é `NOINHERIT`. É membro do papel `pjschool_plataforma` (sem login), cuja política vê todas as escolas, mas só o usa quando a ligação faz `SET ROLE pjschool_plataforma` nos contextos plataforma e sistema.
- A vista `v_resultados_disciplina` tem `security_invoker = true`, para obedecer à RLS de quem a consulta.
- Ficam sem RLS só as tabelas sem dados de escola: `classes_catalogo`, `migracoes`, `sessoes_terminadas` e `tentativas_entrada`. O teste [rls.test.js](../api/tests/integracao/rls.test.js) falha se aparecer outra.
- `RepositorioBase` (em `api/src/repositorios/`) é a base dos repositórios das próximas fases: não se cria sem um `ContextoEscola` de escola, plataforma ou sistema, e recusa consultas se a ligação estiver noutra escola.
- As consultas mais frequentes (grelha de notas, turma acessível, utilizador autenticado) usam instruções preparadas com nome, para não planear a consulta a cada pedido (ver [doc 09, secção 7](09-teste-de-carga.md#7-fase-1-o-custo-da-rls)). O tamanho do *pool* passou a ser configurável com `BD_POOL_MAX` (por omissão 10).

**Alternativas rejeitadas:**

| Alternativa | Porque não |
|---|---|
| Um *schema* por escola | Cada migração corre 1000 vezes; relatórios entre escolas difíceis |
| Uma base de dados por escola | Custo e operação incomportáveis; relatórios nacionais muito difíceis |
| Células (grupos de escolas com a sua base) já agora | Desnecessário para esta carga e fora do orçamento. Fica **preparado** (ver D3) |

### D2. MVC com orientação a objectos, introduzido aos poucos (Strangler Fig)

**Decisão:** evoluir a API para **MVC com classes**, **um módulo de cada vez**, sem reescrever tudo de uma vez. O comportamento visto de fora (rotas e JSON) não muda, e os testes existentes servem de rede de segurança.

**Como fica o MVC numa API que devolve JSON:**

| Camada | Responsabilidade | Exemplos |
|---|---|---|
| **Model: domínio** | Regras de negócio em objectos, sem SQL nem HTTP | `Pauta`, `NotaTrimestral`, `RegraTransicao`, `Matricula` |
| **Model: repositórios** | Ler e gravar objectos; recebem sempre um `ContextoEscola` | `RepositorioNotas`, `RepositorioTurmas` |
| **Model: casos de uso** | Orquestram domínio e repositórios numa transacção | `LancarNotas`, `PublicarTrimestre` |
| **View** | Transformar objectos em JSON (apresentadores) ou em PDF | `ApresentadorPauta`, `PdfPauta` |
| **Controller** | Classe por recurso: lê o pedido validado, chama o caso de uso, escolhe a view | `NotasController` |

No front-end, o Vue já segue **MVVM** (a variante do MVC para o browser). Não há mudança de arquitectura aí.

**Onde a orientação a objectos traz valor:**

| Padrão | Aplicação |
|---|---|
| **Polimorfismo (Strategy)** | Regimes de avaliação: `RegimeAvaliacaoContinua`, `RegimeSoMac`, `RegimeComExame` e `RegimeDescritivo` implementam `calcularResultado()`. Substitui os `if` espalhados |
| **State** | Estados da matrícula (activa, concluída, anulada, desistente, transferida), da cobrança (pendente, paga, anulada) e do pagamento (válido, anulado): impossível chegar a um estado inválido |
| **Value Objects** | `Nota` (escala 0–10 ou 0–20, arredondamento), `AnoLectivo`, `Dinheiro` (cêntimos, sem erros de vírgula flutuante) |
| **Repository** e **Unit of Work** | Acesso aos dados sempre com `ContextoEscola`; uma transacção por caso de uso, que é também onde se define `app.escola_id` para a RLS |
| **Injecção de dependências** | Continua manual (*factory* `criarApp`), sem framework |

**Proposta de pastas da API:**

```
api/src/
  dominio/          Pauta, NotaTrimestral, regimes/, Matricula, valores/ (Nota, Dinheiro…)
  aplicacao/        casos de uso: LancarNotas, PublicarTrimestre, …
  repositorios/     RepositorioBase (exige ContextoEscola), RepositorioNotas, …
  controladores/    NotasController, TurmasController, …
  vistas/           apresentadores JSON e pdf/
  infra/            bd (pool, transacção, RLS), config, segurança
  routes/ middleware/ validacao/   (mantêm-se)
```

**Como ficou o módulo de notas e pautas (fase 2):**

| Camada | Ficheiros | O que faz |
|---|---|---|
| Domínio | `src/dominio/avaliacao/` | `RegimeEnsinoGeral`, `RegimeTecnicoProfissional`, `RegimeDescritivo` e `RegimeEstagio` (Strategy) dizem o que se lança em cada classe; `EstadoTrimestre` (aberto, publicado, acesso mestre do director); `AcessoNotas` (quem vê, lança e publica); `LancamentoNotas` (normaliza a grelha); `CorrecaoNota`; `RegraTransicao`; `Pauta`; `EscalaNotas` (Value Object) |
| Repositório | `src/repositorios/RepositorioNotas.js` | Estende `RepositorioBase`. As escritas fazem-se numa unidade de trabalho (`emTransaccao`), que é uma transacção da ligação do pedido |
| Casos de uso | `src/aplicacao/notas/` | Um por operação, com `executar(utilizador, dados)` e as dependências injectadas à mão (`casosDeUsoNotas(req.bd)`) |
| Vistas | `src/vistas/notas/` | `ApresentadorNotas` e `ApresentadorPauta` (JSON e CSV); o PDF continua em `src/pdf` |
| Controller | `src/controladores/NotasController.js` | Lê `req.dados`, chama o caso de uso e escolhe a vista |

As rotas e o JSON não mudaram: os 463 testes que já existiam passam sem alterações. As médias continuam na vista `v_resultados_disciplina` (em `numeric`), para não haver duas fórmulas; o domínio decide com as notas finais. `src/util/regimes.js`, `decidirTransicao` e `exigirProfessorDaDisciplina` ficaram como atalhos para o domínio, para os módulos ainda não migrados (conselho, documentos, faltas).

**Como ficaram as matrículas e os pagamentos (fase 4):**

| Camada | Ficheiros | O que faz |
|---|---|---|
| Domínio | `src/dominio/matriculas/` | `EstadoMatricula` (State: só a activa muda de turma, é anulada, desiste ou fica concluída; as outras são finais); `Matricula` (mudar de turma no mesmo ano, confirmar no ano seguinte sem descer de classe); `LugaresTurma` (RN07, vagas); `AcessoMatriculas` |
| | `src/dominio/financas/` | `EstadoCobranca` (pendente → paga ou anulada; paga → pendente quando o pagamento é anulado) e `EstadoPagamento` (válido → anulado), ambos State; `Cobranca` (atraso e multa numa data); `Pagamento` (paga por inteiro as cobranças pendentes, com a multa calculada antes de as marcar pagas); `Dinheiro` (Value Object em cêntimos); `CalendarioPropinas` (o mês e o ano civil de cada propina) |
| Repositórios | `src/repositorios/RepositorioMatriculas.js`, `RepositorioFinancas.js` | Estendem `RepositorioBase`. As escritas fazem-se numa unidade de trabalho que bloqueia a turma, a matrícula, as cobranças ou o pagamento (`FOR UPDATE`) enquanto o domínio decide; o número do recibo continua a ser a sequência da escola no ano |
| Casos de uso | `src/aplicacao/matriculas/`, `src/aplicacao/financas/` | Matricular, MatricularNovo, Importar, Confirmar, MudarTurma, Anular, Desistir; ObterFicha, GerarPropinas, CriarCobranca, RegistarPagamento, AnularPagamento, AnularCobranca |
| Vistas | `src/vistas/matriculas/`, `src/vistas/financas/` | JSON igual ao de antes (valores em Kz) |
| Controllers | `MatriculasController`, `FinancasController` | Lêem `req.dados`, chamam o caso de uso e devolvem a vista |
| Base de dados | `migrations/027_transicoes_estado.sql` | Gatilhos com as mesmas transições: um `UPDATE` fora dos casos de uso (um script, uma correcção à mão) não grava um estado que o domínio recusaria |

As rotas, as mensagens e os códigos HTTP não mudaram: os testes de integração que já existiam passam sem alterações. O preçário (rubricas), os relatórios, as dívidas e os recibos em PDF ficaram em `services/financas.js`, porque são leitura ou CRUD simples sem estados; a ficha financeira continua aí exportada para o portal, que a monta através do caso de uso.

**Ordem de migração:**

1. **Notas e pautas.** ✅ É onde há mais regras (MT, MFD, CF, transição, exames, conselho de notas) e onde a orientação a objectos rende mais.
2. **Matrículas e pagamentos** (padrão State). ✅
3. **Restantes módulos**, quando forem alterados por outro motivo.

Cada módulo migrado mantém os testes de integração actuais. Ganha testes unitários do domínio, que são rápidos e não precisam de base de dados.

### D3. Escala por patamares, medidos antes de cada passo

**Decisão:** crescer a infra-estrutura **por patamares ligados ao número de escolas**. Só se sobe de patamar quando as métricas o pedem.

| Patamar | Escolas | O que muda | Custo/mês aprox.* |
|---|---|---|---|
| **1 (agora)** | até ~50 | VPS Hostinger KVM 1 com Docker, atrás da Cloudflare ([doc 10](10-vps-hostinger.md)); Neon pequeno; RLS e `ContextoEscola`; PDFs em *worker threads* e partição por ano (fase 3) | dentro dos ~33 USD |
| **2** | ~50 a 200 | Importações em ***worker threads***; métricas por escola; VPS com mais vCPU se as métricas o pedirem (os PDFs e a partição já vieram na fase 3) | ~30 a 50 USD |
| **3** | ~200 a 500 | **2 ou mais instâncias da API** (sem estado); limites de pedidos e fila de PDFs num armazenamento partilhado (PostgreSQL ou Redis gratuito) | ~60 a 100 USD |
| **4** | ~500 a 1000 | Base de dados maior; **réplica de leitura** para relatórios e pautas | ~100 a 250 USD |
| **5 (se for preciso)** | escolas muito grandes ou com contrato especial | **Células**: grupos de escolas com a sua base e as suas instâncias, mais um encaminhador escola → célula | a orçamentar |

\* Indicativo. Os preços confirmam-se ao chegar a cada patamar.

**O patamar 5 já está preparado.** Todas as chaves incluem `escola_id`, por isso mover uma escola para outra base de dados é uma operação mecânica. É o mesmo requisito do PostgreSQL distribuído (Citus).

**Alternativa a avaliar a partir do patamar 3:** um VPS próprio (~10 a 20 USD por mês, 4 a 8 vCPU) com PostgreSQL e a API em Docker. Dá mais capacidade por dólar, mas as cópias de segurança, as actualizações e a monitorização passam a ser responsabilidade da equipa.

### D4. Orçamento ligado ao crescimento

400 USD por ano chegam para os patamares 1 e 2, mas **não para 1000 escolas**. Recomendação: ligar o custo da infra-estrutura à receita, com um valor por escola ou por aluno.

Referência: 1000 escolas a ~250 USD por mês são **~3 USD por escola por ano**.

---

## 4. Como medir (antes de cada patamar)

**Objectivos de serviço (SLO) propostos:**

| Operação | Objectivo |
|---|---|
| Gravar uma grelha de notas | 95 % dos pedidos em menos de **300 ms**, no pico |
| Abrir a pauta de uma turma | 95 % em menos de **500 ms** |
| Gerar um PDF | Nunca atrasa os outros pedidos; 95 % em menos de **5 s** |
| Erros do servidor (5xx) | Menos de **0,1 %** |

**Teste de carga (k6, gratuito, corre num computador local):**
- 3000 professores virtuais, cada um a abrir uma turma e a gravar uma grelha de 40 notas a cada 30 s;
- 200 directores a pedir pautas e boletins em PDF;
- uma "volta da rede": 500 telemóveis a enviar a fila sem internet ao mesmo tempo, para testar o *backoff* com *jitter* na fila do cliente.

**Métricas por escola:** tempo de resposta, erros e pedidos por minuto, para detectar uma escola que afecta as outras (*noisy neighbour*).

---

## 5. Riscos

| Risco | Mitigação |
|---|---|
| Reescrever demasiado de uma vez e partir o que funciona | Strangler Fig, um módulo de cada vez, com os testes actuais como rede de segurança |
| Esquecer a RLS numa tabela nova | Um teste automático lista as tabelas com `escola_id` e falha se alguma não tiver política |
| A RLS mal aplicada com *connection pooling* | Um cliente do *pool* por pedido, reposto ao devolver; testes num PostgreSQL real que alternam escolas na mesma ligação e correm 12 pedidos em paralelo com 2 ligações |
| O pico do fim de trimestre (fila sem internet) | *Backoff* com *jitter* no cliente; a `Idempotency-Key` já evita duplicados |
| O orçamento não acompanhar o crescimento | D4: custo ligado ao número de escolas; patamares medidos |
| Relatórios nacionais lentos na base principal | Réplica de leitura (patamar 4) e vistas materializadas actualizadas fora das horas de ponta |

---

## 6. Plano de trabalho (quando for aprovado)

| Fase | Entrega | Critério de conclusão |
|---|---|---|
| **0** ✅ | Teste de carga k6 sobre o sistema actual e relatório de pontos fracos ([doc 09](09-teste-de-carga.md)) | Números reais para os SLO |
| **1** ✅ | `ContextoEscola`, `RepositorioBase` e RLS em todas as tabelas com `escola_id`, com testes de isolamento | Nenhuma consulta sem escola; teste de RLS no CI |
| **2** ✅ | Módulo de notas e pautas em MVC com orientação a objectos (domínio, casos de uso, controller, apresentador) | Os mesmos testes de integração verdes, mais os testes unitários do domínio |
| **3** ✅ | PDFs em *worker threads*; partição por ano lectivo ([doc 09, secção 9](09-teste-de-carga.md#9-fase-3-pdfs-em-worker-threads-e-partição-por-ano-lectivo)) | SLO dos PDFs cumprido no teste de carga, com 1 vCPU |
| **4** ✅ | Matrículas e pagamentos em MVC (padrão State), com as transições também guardadas na base de dados (migração 027) | Os mesmos testes de integração verdes, mais os testes unitários do domínio e dos casos de uso |
| **5+** | Patamares 3 e 4 de infra-estrutura, quando as métricas o pedirem | SLO cumpridos com o número de escolas desse patamar |

---

## 7. Perguntas em aberto

1. Que **relatórios entre escolas** são precisos primeiro: por província, por município, nacionais? Isto define o papel `pjschool_plataforma` e as vistas materializadas.
2. Quem pode ver esses relatórios: só o administrador da plataforma, ou também uma direcção provincial (um novo perfil)?
3. Há um **modelo de receita** previsto (por escola ou por aluno) para acompanhar os custos dos patamares 3 e 4?
