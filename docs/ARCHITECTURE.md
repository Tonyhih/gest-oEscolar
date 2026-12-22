# Arquitectura-alvo do PJschool (depois da refatoração)

**Data:** 21 de Dezembro de 2026 · **Estado:** aprovado (21 dez 2026); secções 10 e 12 actualizadas a 21 dez, quando o responsável pediu todas as fases antes do lançamento ([docs/REFACTOR_PLAN.md](REFACTOR_PLAN.md))
**Fonte:** [docs/CURRENT_STATE.md](CURRENT_STATE.md) (o diagnóstico oficial). Os números entre parênteses, como (P4), remetem para a lista dos 10 problemas mais graves na secção 14 desse documento.
**Continua:** [docs/08-arquitectura-alvo.md](08-arquitectura-alvo.md), que já aprovou o MVC com classes, o `ContextoEscola`, a RLS e a migração módulo a módulo. Este documento não substitui essas decisões: completa-as com os pilares da POO, o SOLID, os padrões e o front-end.

## 0. Contexto e regras deste documento

- **Ainda não há escolas reais**: a base de dados só tem dados de teste. Uma migração que corra mal não põe em risco dados de ninguém. O risco está no **prazo**: o lançamento está previsto para **15 de Janeiro de 2027**.
- **Solução mais simples que cumpra os objectivos.** Cada padrão só entra se resolver um problema descrito em `CURRENT_STATE.md`. Os que não passam este teste estão na secção 6.2.
- **Sem infra-estrutura nova**: nem microsserviços, nem outra base de dados, nem filas externas. Fica o PostgreSQL 16, o Node.js 24 com Express 5 e o Vue 3.
- **Compatibilidade**: as rotas `/api/v1`, a forma do JSON (incluindo os erros `{ mensagem, codigo }`), o cabeçalho `Idempotency-Key` e o formato da fila offline no IndexedDB não mudam. Só se acrescentam campos opcionais.
- **Sem código da aplicação** neste documento. Os nomes de classes são propostas.
- As decisões que precisam da aprovação do António estão marcadas com **[Aprovação]** e reunidas na secção 13.

---

## 1. Os quatro pilares da POO no PJschool

### 1.1 Abstracção: as entidades do domínio e o que expõem

Cada entidade mostra **o que se pode fazer com ela**, não as colunas da tabela. As que já existem estão em `api/src/dominio/`; as novas entram quando o seu módulo for migrado.

| Entidade | Expõe (exemplos) | Estado |
|---|---|---|
| `Matricula` | `mudarTurma(turma)`, `anular()`, `desistir()`, `estado` | Existe (`dominio/matriculas/Matricula.js`) |
| `LugaresTurma` | `vagas`, `reservar(lugares)` | Existe |
| `RegimeAvaliacao` | `soMac(trimestre)`, `nomesProvas`, `nomeMedia`, colunas a lançar | Existe (`dominio/avaliacao/regimes.js`) |
| `EstadoTrimestre` | `exigirLancavel(u, justificacao)`, `exigirPublicavel()` | Existe |
| `Cobranca` | `emAtraso(data)`, `multaEm(data)`, `pagar()`, `anular()` | Existe (`dominio/financas/Cobranca.js`) |
| `Pagamento` | `registar(cobrancas, …)`, `total`, `anular()` | Existe |
| `Dinheiro` | `mais()`, `percentagem()`, `kwanzas` | Existe (Value Object) |
| `Utilizador` + `Perfil` | `perfil.permissoes()`, `perfil.painel()`, `pode(accao)` | **Nova** (substitui as listas de perfis espalhadas) |
| `Aluno`, `Encarregado` | dados pessoais validados, `contactoPrincipal()` | Nova (módulo pessoas) |
| `ConselhoNotas` | `votar()`, `fechar()`, `reabrir()` | Nova (módulo conselho, hoje `services/conselho.js`) |
| `CodigoAcesso` | `emitir()`, `validar(codigo)`, `expirou()` | Nova (módulo acessos, hoje `services/acessos.js`) |
| `NotaCobrancaEscola` | `total` (com `Dinheiro`), `marcarPaga()` | Nova (hoje `services/cobranca.js`, P7) |

### 1.2 Encapsulamento: estado privado e métodos com regras

Regra única: **o estado de uma entidade só muda através dos seus métodos**, que verificam as regras. Os campos que mudam são privados (`#estado`), como já acontece em `Matricula`, `Cobranca`, `Pagamento` e `EstadoTrimestre`.

- `Matricula.#estado` só muda com `anular()`, `desistir()` ou `mudarTurma()`; o `EstadoMatricula` recusa transições inválidas.
- `Cobranca.#estado` só muda com `pagar()`, `anular()` ou `reabrir()`.
- `Dinheiro` é imutável (`Object.freeze`) e guarda cêntimos inteiros.
- Nos módulos ainda não migrados, o utilizador circula como objecto simples (`u`) e as linhas da base de dados são alteradas livremente (CURRENT_STATE §10.1). Ao migrar cada módulo, essas linhas passam a entidades.

Os gatilhos de estado na base de dados (`migrations/027_transicoes_estado.sql`) **ficam**: são a segunda barreira contra um `UPDATE` feito fora da aplicação. A regra é que o domínio e o gatilho mudam no mesmo PR, com um teste que compara as duas tabelas de transições (P9).

### 1.3 Herança: onde se usa e onde se prefere composição

**[Aprovação] Os perfis fazem-se por composição, não por herança de `Utilizador`.**

O pedido sugeria `Utilizador → Director, Professor, Aluno, Encarregado`. Proponho outra forma porque:
- um utilizador é **uma linha** da tabela `utilizadores` com uma coluna `perfil`. O perfil pode mudar (por exemplo, quando o administrador muda o director, `services/plataforma.js`) e um objecto não pode mudar de classe;
- o "director de turma" é um professor com `turmasDirigidas` (`middleware/autorizacao.js`): seria uma subclasse de uma subclasse;
- o aluno e o encarregado têm dados próprios (`alunos`, `encarregados`) que não são do utilizador.

Fica assim: `Utilizador` (uma só classe) **tem um** `Perfil`. `Perfil` é uma classe abstracta com uma subclasse por perfil: `PerfilDirector`, `PerfilSubdirectorPedagogico`, `PerfilSubdirectorAdministrativo`, `PerfilSecretaria`, `PerfilCoordenador`, `PerfilProfessor`, `PerfilEncarregado`, `PerfilAluno`, `PerfilAdminPlataforma`. Uma *factory* (`Perfil.de(utilizador)`) escolhe a subclasse.

A herança fica onde já funciona e há uma relação "é um" estável:
- `RepositorioBase` → `RepositorioNotas`, `RepositorioMatriculas`, `RepositorioFinancas`, …
- `LigacaoBase` → `LigacaoPostgres`, `LigacaoPglite`
- `CasoDeUsoNotas` → `LancarNotas`, `PublicarTrimestre`, …
- `RegimeAvaliacao` → os quatro regimes
- `ErroDominio` → as classes de erro (secção 9)

Nunca mais de dois níveis abaixo da classe base.

### 1.4 Polimorfismo: `painel()` e `permissoes()` por perfil

Hoje, o que cada perfil vê decide-se com `if` e listas repetidas: `services/inicio.js` (linhas 16, 73, 75), `web/src/views/InicioView.vue` (linhas 9–14), `web/src/util/menu.js` (linhas 17–27), `web/src/router/index.js` (`meta.perfis`) e `api/src/routes/index.js` (CURRENT_STATE §9.1).

Com o `Perfil`:
- **`perfil.permissoes()`** devolve o conjunto de acções (por exemplo `notas.lancar`, `financas.registarPagamento`, `utilizadores.gerir`). O middleware `exigirPermissao('notas.lancar')` substitui aos poucos o `exigirPerfil(...listas)`. Acrescentar um perfil passa a ser acrescentar uma classe.
- **`perfil.painel()`** diz que blocos tem a página inicial (por exemplo `['resumoFinancas', 'pedidosAcesso']`). `services/inicio.js` pede ao perfil em vez de testar listas.
- O `GET /auth/eu` acrescenta o campo opcional `permissoes`. O front-end usa-o no menu e nas guardas das rotas, em vez de repetir as listas. O servidor continua a verificar tudo.
- As verificações **por recurso** (é professor desta turma? é encarregado deste aluno?) continuam em objectos do domínio, como `AcessoNotas` e `AcessoMatriculas`: dependem dos dados, não só do perfil.

---

## 2. Arquitectura em camadas

Os nomes das pastas continuam em português, como já foi aprovado no doc 08 **[Aprovação]**. A correspondência com os nomes do pedido:

| Camada (pedido) | Pasta | Responsabilidade | Pode depender de |
|---|---|---|---|
| domain | `dominio/` | Entidades, Value Objects, estados, regimes, erros do domínio. Sem SQL, sem HTTP, sem Express | Nada fora do `dominio/` |
| services | `aplicacao/` | Casos de uso: uma operação do utilizador, numa transacção. Orquestram domínio e repositórios e publicam eventos | `dominio/`, interfaces dos repositórios |
| repositories | `repositorios/` | Ler e gravar entidades em SQL, sempre com `ContextoEscola` | `dominio/`, `infra/` |
| controllers | `controladores/` | Ler o pedido validado, chamar o caso de uso, escolher a vista | `aplicacao/`, `vistas/` |
| (views) | `vistas/`, `pdf/` | Transformar resultados em JSON ou PDF | `dominio/` |
| middlewares | `middleware/` | Autenticação, permissões, validação, limites, idempotência, tradução de erros | `infra/`, `dominio/` (só erros e `Perfil`) |
| infra | `infra/`, `config/` | Ligação ao PostgreSQL, RLS, pool de PDFs, ambiente | Bibliotecas externas |

O que muda em relação a hoje:
- A pasta `services/` (estilo antigo) desaparece aos poucos: cada módulo migrado passa para `aplicacao/` + `repositorios/` (P2). `controllers/index.js` desaparece com ela.
- `services/acessoRestrito.js` deixa de exportar middleware: `exigirAcessoRestrito` passa para `middleware/` (CURRENT_STATE §9.3).
- O domínio deixa de importar `middleware/erros.js` (P5, secção 9).

```mermaid
flowchart TB
  subgraph Browser["PWA (Vue 3)"]
    V[Vistas e componentes] --> C[Composables]
    C --> S[Stores Pinia]
    C --> R[Módulos da API por recurso]
    R --> CL[api/cliente.js<br/>HTTP, cache offline, fila]
    CL --> IDB[(IndexedDB)]
  end

  CL -->|HTTPS /api/v1<br/>Idempotency-Key| MW

  subgraph API["API (Node.js + Express 5)"]
    MW[middleware/<br/>autenticação → permissão → validação → idempotência] --> CT[controladores/]
    CT --> AP[aplicacao/<br/>casos de uso]
    AP --> DO[dominio/<br/>entidades, estados, regimes]
    AP --> RE[repositorios/]
    AP --> EV[eventos do domínio<br/>auditoria, avisos]
    CT --> VI[vistas/ e pdf/]
    RE --> IN[infra/<br/>LigacaoBase, ContextoEscola]
    EV --> RE
  end

  IN --> PG[(PostgreSQL 16<br/>RLS, vista de resultados)]
```

---

## 3. SOLID com exemplos do PJschool

| Princípio | Problema hoje (CURRENT_STATE) | Como fica |
|---|---|---|
| **S** Responsabilidade única | `services/acessos.js` (715 linhas) trata de códigos, activação, recuperação e pedidos de acesso; `pdf/documentos.js` tem 16 documentos (P8) | `acessos` divide-se em casos de uso `EmitirCodigoAcesso`, `ActivarConta`, `RecuperarConta`, `PedirAcesso`, com a entidade `CodigoAcesso`. Cada PDF fica no seu ficheiro em `pdf/documentos/` |
| **O** Aberto/fechado | Um PDF novo obriga a mexer em `pdf/documentos.js`, `pdf/gerador.js` e no trabalhador; um perfil novo obriga a mexer em listas espalhadas | Os PDFs registam-se num catálogo (nome → gerador) lido pelo trabalhador; um perfil novo é uma subclasse de `Perfil`; um regime novo é uma subclasse de `RegimeAvaliacao` (já é assim) |
| **L** Substituição de Liskov | `RegimeDescritivo.exigirNotasNumericas()` lança um erro num método herdado (dúvida menor em CURRENT_STATE §10.2) | Os regimes passam a responder a perguntas (`permiteNotasNumericas`, `permiteExame`) e é o caso de uso que recusa. Qualquer regime substitui qualquer outro sem surpresas. O mesmo para os `Perfil`: todos respondem a `permissoes()` e `painel()` |
| **I** Segregação de interfaces | `controllers/index.js` importa 30 serviços; `services/portal.js` depende de 8 (P10) | Cada caso de uso recebe só o que usa (como `LancarNotas` já recebe `{ repositorio, turmas, auditoria, avisos }`). Os repositórios são por agregado. As rotas dividem-se por módulo |
| **D** Inversão de dependências | 12 ficheiros do domínio importam erros com códigos HTTP (P5); os serviços antigos usam o `bd` concreto e chamam outros serviços | O domínio lança `ErroDominio` e o middleware traduz em HTTP. Os casos de uso dependem de "um repositório com estes métodos", que a raiz de composição injecta; nos testes unitários entram objectos falsos |

---

## 4. Injecção de dependências

**Manual, sem framework**, como já está decidido no doc 08 e como já funciona nas notas (`api/src/aplicacao/notas/index.js`).

1. **Raiz de composição global:** `criarApp({ bd, config })` em `api/src/app.js` recebe a base de dados e a configuração (já existe). Os testes passam o PGlite.
2. **Raiz de composição por pedido e por módulo:** cada módulo tem em `aplicacao/<modulo>/index.js` uma função `dependencias<Modulo>(ligacao)` que cria os repositórios sobre a ligação do pedido (`req.bd`, já no `ContextoEscola` do utilizador) e uma função `casosDeUso<Modulo>(ligacao)` que entrega os casos de uso, criados só quando são pedidos.
3. **Casos de uso:** recebem no construtor um objecto só com o que usam (`{ repositorio, auditoria, avisos }`). Não importam repositórios nem serviços directamente.
4. **Controladores:** recebem a função `casosDeUso<Modulo>` e chamam `casosDeUso(req.bd).lancarNotas.executar(req.utilizador, req.dados)`.
5. **Sem estado global escondido:** `pdf/gerador.js` deixa de ir buscar a ligação ao `AsyncLocalStorage` (`infra/pedido-actual.js`); quem pede o PDF passa a ligação (CURRENT_STATE §9.3).

O mesmo modelo serve para todos os módulos migrados; não há contentor de injecção nem decoradores.

---

## 5. Padrões e onde se aplicam

Cada linha diz o problema do `CURRENT_STATE.md` que o padrão resolve.

### 5.1 Padrões que entram

| Padrão | Onde | Problema que resolve | Estado |
|---|---|---|---|
| **Repository** (+ Unit of Work) | `repositorios/`, um por agregado, sempre com `ContextoEscola`; `emTransaccao(uow => …)` | P2: SQL espalhado por 31 serviços; isolamento entre escolas | Existe em 3 módulos; estende-se aos outros |
| **Factory** | `regimeDaTurma(turma)` (existe); `Perfil.de(utilizador)` (novo); `casosDeUso<Modulo>(ligacao)` (raízes de composição) | Decidir a subclasse num só sítio em vez de `if` sobre o perfil ou o regime (CURRENT_STATE §10.1) | Parcial |
| **State** | `EstadoMatricula`, `EstadoCobranca` (a "propina"), `EstadoPagamento`, `EstadoTrimestre` | Transições inválidas; já resolvido. Falta o teste que compara com os gatilhos da `027` (P9) | Existe |
| **Strategy** | `RegimeAvaliacao` (existe); `Perfil` (novo, secção 1.4) | `if` sobre `classeDeExame`/`tecnico` e sobre listas de perfis (P1, §9.1) | Parcial |
| **Observer** (eventos do domínio, síncronos) | Os casos de uso publicam eventos (`NotasLancadas`, `TrimestrePublicado`, `PagamentoRegistado`, …) na unidade de trabalho; dois observadores reagem **na mesma transacção**: `ObservadorAuditoria` grava em `auditoria` e `ObservadorAvisos` cria os avisos às famílias (hoje `services/avisos.js`, chamado à mão em `PublicarTrimestre`) | P6: cerca de 110 chamadas manuais a `registar()`; acoplamento dos casos de uso aos avisos | Novo (Fase 4 do plano) |
| **Command** (fila offline) | Cada registo da fila em `web/src/offline/` passa a ser um `Comando` com `executar()`, `descricao` e a sua chave de envio. **O formato guardado no IndexedDB não muda** (método, caminho, corpo, chave) | P4: hoje os registos são objectos soltos e não sabem dizer o que são nem reagir a um conflito; o `Comando` de notas leva a versão em que se baseou (secção 5.3) | Novo |
| **Façade** | `MatricularNovo` (`aplicacao/matriculas/MatricularNovo.js`) já é a fachada da matrícula: aluno, encarregado, matrícula e código de acesso numa transacção. Fica como está e passa a ser a única entrada para matricular um aluno novo | Evitar que outros módulos (importações, portal) repitam a sequência | Existe; não precisa de código novo |
| **Chain of Responsibility** | A cadeia de middlewares do Express: limite geral → entrada pública ou autenticação (a idempotência corre no fim da autenticação) → limite por utilizador e permissão → validação → controlador → `tratarErros` (`api/src/middleware/cadeia.js`) | Já resolve; a ordem está documentada e testada (F5.2, `tests/unit/cadeia-middlewares.test.js`) e `exigirAcessoRestrito` está em `middleware/` | Existe |
| **Adapter** | `LigacaoBase` com `LigacaoPostgres` e `LigacaoPglite` (existe): a mesma interface para o PostgreSQL de produção e o dos testes | P10 (testes com PGlite): a interface única é o que permite testar | Existe |

### 5.2 Padrões pedidos que **não** entram agora

| Padrão | Pedido para | Porque não **[Aprovação]** |
|---|---|---|
| **Adapter** de pagamentos | Pagamentos | O PJschool não liga a nenhum serviço de pagamento: a secretaria regista pagamentos feitos fora (numerário, transferência, Multicaixa), `dominio/financas/Pagamento.js`. Não há nada para adaptar. Entra no dia em que se escolher um fornecedor (por exemplo um gateway de referências Multicaixa) |
| **Adapter** de SMS | SMS | Não há envio de SMS no código; as mensagens vão por ligação de WhatsApp aberta no telemóvel (`web/src/util/acessoPortal.js`, `util/direccao.js`). Entra quando houver um fornecedor de SMS |
| **Strategy** de cálculo de propinas | Propinas e comparticipações | **Decidido: não entra.** Decisão do António (22 dez 2026): a comparticipação é o que os alunos pagam nas escolas públicas e comparticipadas, como a propina nas privadas; o nome no ecrã fica «Propina» em todas; cada escola define o seu valor e a sua multa por atraso. É a regra que o código já tem (rubricas da escola com valor, meses e multa percentual, `dominio/financas/Cobranca.js`), igual para as três naturezas. Sem duas regras diferentes, uma Strategy seria complexidade sem uso; entra se um dia uma natureza tiver regra própria |

### 5.3 Três decisões que resolvem os problemas mais graves

**a) Fórmulas de avaliação com uma só fonte oficial (P1) [Aprovação]**
- A fonte oficial **continua a ser a base de dados**: `mac_ponderada` (`migrations/010`), a coluna gerada `notas.mt` (`015`) e a vista `v_resultados_disciplina` (`024`). Ficam em `numeric`, sem erros de vírgula flutuante, e servem as pautas, os PDFs e o portal.
- O **domínio** não volta a calcular médias; decide o que se lança (regime, colunas, estado do trimestre).
- O **front-end** só pré-visualiza, num único módulo (`web/src/util/avaliacao.js`). `LancarNotasView.vue` e `NotasView.vue` deixam de decidir as colunas: a API acrescenta ao detalhe da turma as colunas de cada trimestre, calculadas pelo `RegimeAvaliacao`.
- `services/documentos.js` (linha 150) deixa de fazer médias e lê-as da vista.
- Um **teste de paridade** na API corre uma tabela de casos pela vista SQL e pelo módulo de pré-visualização da web (como `api/tests/unit/angola.test.js` já lê `web/src/util/angola.js`). Se as fórmulas divergirem, o CI falha.

**b) Conflitos no modo offline (P4) [Aprovação]**
- A grelha de notas passa a enviar, num campo opcional, a data da última alteração que o professor tinha quando editou. Se a grelha no servidor tiver mudado depois disso, a API responde **409 CONFLITO** e não grava.
- Na fila, o registo fica "recusado" com o motivo (o comportamento que `web/src/offline/fila.js` já tem para erros), e o professor escolhe recarregar ou forçar.
- Compatível: um envio sem o campo (versões antigas da app) grava como hoje.
- Muda o que o professor vê, por isso precisa de aprovação.

**c) Dinheiro sempre com `Dinheiro` (P7)**
- `services/financas.js` e `services/cobranca.js` deixam os conversores próprios e `Number`; tudo passa por `Dinheiro` (que vai para `dominio/partilhado/`). As notas de cobrança já se arredondam no SQL (`round($6::int * $7::numeric, 2)`); o resumo no ecrã passa a fazer o mesmo cálculo em cêntimos.

---

## 6. Diagrama de classes das entidades principais

```mermaid
classDiagram
  direction LR

  class Utilizador {
    +id
    +nome
    +escolaId
    -perfil: Perfil
    +pode(accao) bool
  }
  class Perfil {
    <<abstract>>
    +permissoes() Set
    +painel() List
    +de(utilizador)$ Perfil
  }
  class PerfilDirector
  class PerfilProfessor {
    +turmasDirigidas
  }
  class PerfilSecretaria
  class PerfilEncarregado
  class PerfilAluno
  class PerfilAdminPlataforma
  Utilizador *-- Perfil
  Perfil <|-- PerfilDirector
  Perfil <|-- PerfilProfessor
  Perfil <|-- PerfilSecretaria
  Perfil <|-- PerfilEncarregado
  Perfil <|-- PerfilAluno
  Perfil <|-- PerfilAdminPlataforma

  class Turma {
    +id
    +anoLectivoId
    +regime: RegimeAvaliacao
  }
  class LugaresTurma {
    +vagas
    +reservar(lugares)
  }
  class RegimeAvaliacao {
    <<abstract>>
    +soMac(trimestre)
    +nomesProvas
    +colunas(trimestre)
  }
  class RegimeEnsinoGeral
  class RegimeTecnicoProfissional
  class RegimeDescritivo
  class RegimeEstagio
  RegimeAvaliacao <|-- RegimeEnsinoGeral
  RegimeAvaliacao <|-- RegimeTecnicoProfissional
  RegimeAvaliacao <|-- RegimeDescritivo
  RegimeAvaliacao <|-- RegimeEstagio
  Turma --> RegimeAvaliacao
  Turma ..> LugaresTurma

  class EstadoTrimestre {
    -aberto
    -publicado
    +exigirLancavel(u, justificacao)
    +exigirPublicavel()
  }
  class LancamentoNotas {
    +colunas()
    +validarEscala(escala)
  }
  Turma --> EstadoTrimestre
  LancamentoNotas --> RegimeAvaliacao

  class Aluno
  class Encarregado
  Aluno "*" -- "*" Encarregado

  class Matricula {
    -estado: EstadoMatricula
    +mudarTurma(turma)
    +anular()
    +desistir()
  }
  class EstadoMatricula {
    <<State>>
  }
  Matricula --> Aluno
  Matricula --> Turma
  Matricula *-- EstadoMatricula

  class Cobranca {
    -estado: EstadoCobranca
    +valor: Dinheiro
    +multaEm(data) Dinheiro
    +pagar()
    +anular()
  }
  class EstadoCobranca {
    <<State>>
  }
  class Pagamento {
    -estado: EstadoPagamento
    +total: Dinheiro
    +registar(cobrancas)$
    +anular()
  }
  class Dinheiro {
    <<ValueObject>>
    -centimos
    +mais(outro)
    +percentagem(p)
  }
  Cobranca --> Matricula
  Cobranca *-- EstadoCobranca
  Pagamento "1" --> "1..*" Cobranca
  Cobranca --> Dinheiro
  Pagamento --> Dinheiro
```

---

## 7. Estrutura de pastas final

### 7.1 Back-end (`api/src/`)

```
api/src/
  app.js, servidor.js          raiz de composição global (já existe)
  config/                      ambiente.js, bd.js
  infra/                       LigacaoBase, LigacaoPostgres/Pglite, ContextoEscola, PoolPdf
  middleware/                  autenticacao, permissoes (exigirPermissao), acessoRestrito, validar,
                               limites, idempotencia, erros (traduz ErroDominio em HTTP)
  routes/                      index.js monta um ficheiro por módulo: notas.js, matriculas.js, financas.js, …
  validacao/                   um ficheiro de esquemas por módulo (hoje tudo em esquemas.js)
  dominio/
    partilhado/                erros.js (ErroDominio…), Dinheiro, eventos.js
    utilizadores/              Utilizador, Perfil e subclasses
    avaliacao/                 (existe) regimes, EstadoTrimestre, LancamentoNotas, Pauta…
    matriculas/                (existe)
    financas/                  (existe) + NotaCobrancaEscola
    pessoas/, estrutura/, faltas/, conselho/, acessos/, documentos/, plataforma/
    angola.js
  aplicacao/<modulo>/          casos de uso + index.js (dependências e casos de uso do módulo)
    observadores/              ObservadorAuditoria, ObservadorAvisos
  repositorios/                RepositorioBase + um por agregado
  controladores/               um por módulo (classes)
  vistas/<modulo>/             apresentadores JSON
  pdf/
    documentos/                um ficheiro por documento (pauta.js, recibo.js, …)
    catalogo.js                nome → gerador (o trabalhador lê daqui)
  bd/                          migracoes.js, particoes.js, permissoes.js, admin.js
scripts/                       seed.js e dados de demonstração saem de src/
```

Desaparecem no fim: `services/`, `controllers/`, `util/regimes.js` (atalho para os módulos antigos) e `infra/pedido-actual.js`.

### 7.2 Front-end (`web/src/`)

```
web/src/
  main.js, App.vue             App.vue fica só com o esqueleto: menu, topo, <RouterView>
  router/                      rotas; as guardas usam as permissões vindas de /auth/eu
  api/
    cliente.js                 transporte: HTTP, token, cache offline e fila (contrato igual)
    recursos/                  um módulo por recurso: notas.js, turmas.js, matriculas.js, financas.js…
  offline/                     armazem.js, fila.js, comandos.js (Command), estado.js
  stores/                      autenticacao.js, portal.js, anoLectivo.js (só estado partilhado)
  composables/                 useGrelhaNotas, useFila, usePedido…
  dominio/                     avaliacao.js (pré-visualização, única), angola.js, formatar dinheiro
  components/                  componentes de apresentação (props in, eventos out)
  views/                       uma por página: juntam composables e componentes
  util/                        só utilitários sem regra de negócio
```

---

## 8. Front-end Vue 3

Quatro camadas, de cima para baixo:

1. **Vistas** (`views/`): uma por página. Juntam composables e componentes; não chamam `api.get('/…')` nem decidem regras. Hoje há 243 chamadas directas à API em ficheiros `.vue` (CURRENT_STATE §2.2); passam para os módulos de recursos.
2. **Composables** (`composables/`): estado e comportamento de um ecrã, reutilizáveis e testáveis sem montar o componente. Exemplo: `useGrelhaNotas(turma, disciplina, trimestre)` junta carregar, rascunho no aparelho, colar do Excel, pré-visualização de MAC e MT e gravar. Isto tira de `LancarNotasView.vue` (511 linhas) e `NotasView.vue` a lógica que hoje repetem.
3. **Stores Pinia** (`stores/`): só o estado partilhado por vários ecrãs (sessão e permissões, portal, ano lectivo activo). O que é de um ecrã fica no composable.
4. **Módulos de recursos** (`api/recursos/`): funções com nome (`notas.gravarGrelha(…)`, `turmas.obter(id)`) que escondem os URLs. Por baixo, **`api/cliente.js` continua a ser o único ponto de saída**: token, cache offline, fila e `Idempotency-Key` ficam iguais, por isso o modo offline não muda.

Separação apresentação/dados: os componentes recebem dados por *props* e avisam por eventos; não sabem de onde vêm os dados. Isto permite testar componentes sem a API (P3).

---

## 9. Erros com classes do domínio

Problema: 12 ficheiros do domínio importavam `middleware/erros.js`, cujos erros levam códigos HTTP (P5). **Feito na tarefa F0.7**: `RegraViolada`, `NaoEncontrado`, `SemPermissao` e `Conflito` existem; `ConflitoDeVersao` entra com a F0.10 e `ValidacaoFalhou` quando o domínio precisar dele (hoje a validação dos pedidos é do Zod, fora do domínio). Os perfis da direcção (`ehPedagogica`…) passaram para `dominio/partilhado/perfis.js`.

Proposta:
- Em `dominio/partilhado/erros.js`, uma hierarquia sem HTTP: `ErroDominio` (base) → `RegraViolada`, `NaoEncontrado`, `SemPermissao`, `Conflito`, `ConflitoDeVersao` (o 409 do modo offline), `ValidacaoFalhou`.
- Cada erro tem a mensagem para o utilizador e o mesmo `codigo` estável de hoje (`REGRA`, `NAO_ENCONTRADO`, `PROIBIDO`, `CONFLITO`…).
- `middleware/erros.js` (`tratarErros`) passa a ter uma tabela classe → estado HTTP (`RegraViolada` → 422, `NaoEncontrado` → 404, `SemPermissao` → 403, `Conflito` → 409). Os erros do PostgreSQL continuam a ser traduzidos como hoje.
- `ErroAplicacao` fica para os erros que já são de HTTP (limites, JSON mal formado, autenticação).
- **O JSON das respostas de erro não muda**: `{ mensagem, codigo, detalhes? }`, com os mesmos estados HTTP. Os testes de integração existentes servem de prova.

---

## 10. TypeScript

**Decisão (aprovada): não migrar para TypeScript; acrescentar verificação de tipos gradual com `checkJs`, na Fase 3 do plano de refatoração (antes do lançamento).**

Porquê:
- O lançamento é daqui a 25 dias; mudar o build da API e da web para TypeScript nesta altura cria risco sem ganho para o utilizador. O `checkJs` não muda o build.
- O código já tem anotações JSDoc em muitas classes (`dominio/`, `repositorios/RepositorioBase.js`).
- O ganho maior do TypeScript está nas fronteiras (domínio, repositórios, módulos de recursos do front-end), não nas vistas.

Como, na Fase 3 (tarefa F3.4 de `REFACTOR_PLAN.md`), depois de os módulos estarem em `dominio/` e `aplicacao/`: activar `checkJs` com `// @ts-check` em `dominio/` e `aplicacao/` e correr `tsc --noEmit` no CI, sem passo de compilação. Isso exige acrescentar `typescript` às dependências de desenvolvimento. Se correr bem, decide-se então se vale a pena ir mais longe.

---

## 11. Diagrama de camadas e dependências (regra)

```mermaid
flowchart LR
  routes --> middleware --> controladores --> aplicacao
  aplicacao --> dominio
  aplicacao --> repositorios
  controladores --> vistas
  repositorios --> dominio
  repositorios --> infra
  middleware --> dominio
  vistas --> dominio
  infra --> PostgreSQL[(PostgreSQL)]
```

As setas só apontam para dentro. `dominio/` não importa nada de fora dele. Um teste simples (ler os `import` de `dominio/`) garante a regra no CI.

---

## 12. Antes do lançamento (15 jan 2027)

Princípio (actualizado a 21 dez a pedido do responsável): **toda a refatoração se faz antes do lançamento**, em fases sequenciais, cada uma só depois da anterior concluída e cada tarefa num PR aprovado. A ordem, as tarefas e os testes estão em [docs/REFACTOR_PLAN.md](REFACTOR_PLAN.md).

### 12.1 Fase 0: rede de segurança e trabalhos pequenos

| # | Trabalho | Problema | Tamanho |
|---|---|---|---|
| 1 | Classes de erro do domínio e tradução no middleware (secção 9) | P5 | Pequeno, mecânico |
| 2 | `Dinheiro` em `services/financas.js` e `services/cobranca.js` | P7 | Pequeno |
| 3 | Teste de paridade das fórmulas; a API envia as colunas do regime; as vistas de notas deixam de decidir colunas | P1 | Médio |
| 4 | Conflito de versão na grelha de notas (409) e registo recusado na fila | P4 | Médio |
| 5 | Teste que percorre as rotas de escrita e confirma um registo de auditoria em cada uma | P6 | Pequeno |
| 6 | Teste e2e (Playwright) no CI da web; teste que compara as transições do domínio com os gatilhos da `027`; teste da regra de dependências do domínio | P3, P9 | Pequeno a médio |
| 7 | `exigirAcessoRestrito` para `middleware/`; partir a dependência circular `documentos.js` ↔ `conselho.js` | P10 | Pequeno |

### 12.2 Fases 1 a 5, a seguir

1. Entidades do domínio que faltam (Fase 1).
2. `Utilizador` + `Perfil` com `permissoes()` e `painel()`; `exigirPermissao`; o front-end usa as permissões de `/auth/eu` (secção 1.4, Fase 2).
3. Migrar os módulos antigos para `aplicacao/` + `repositorios/`, pela ordem do risco: acessos, conselho, documentos e PDFs, turmas e estrutura, faltas, pessoas, portal, plataforma (P2, P8); dividir `pdf/documentos.js`, `routes/index.js` e `validacao/esquemas.js` por módulo; verificação de tipos com `checkJs` (secção 10) (Fase 3).
4. Eventos do domínio com `ObservadorAuditoria` e `ObservadorAvisos` (P6); comandos da fila offline (Fase 4).
5. Front-end: módulos de recursos, composables (`useGrelhaNotas` primeiro), componentes de apresentação com testes; `App.vue` e `EntrarView.vue` divididos (Fase 5).

Nos dois dias antes do lançamento só entram correcções e o ensaio final; o que não estiver migrado continua a funcionar no estilo antigo.

### 12.3 Fica à espera de decisões

- Strategy de propinas: decidido que não é precisa (uma só regra para todas as escolas, 22 dez 2026).
- Adapters de pagamentos e SMS, quando houver fornecedor.

---

## 13. Decisões que precisam da aprovação do António

1. **Perfis por composição** (`Utilizador` tem um `Perfil`) em vez de subclasses de `Utilizador` (secção 1.3).
2. **Fórmulas oficiais na base de dados**; o front-end só pré-visualiza, protegido por um teste de paridade (secção 5.3 a).
3. **Conflitos offline nas notas**: uma grelha baseada numa versão antiga é recusada (409) e o professor escolhe (secção 5.3 b).
4. **Ficam de fora por agora:** Adapter de pagamentos e Adapter de SMS. A Strategy de propinas não é precisa: a comparticipação segue a mesma regra da propina (secção 5.2).
5. **Sem TypeScript agora**; `checkJs` na Fase 3, antes do lançamento, com `typescript` como dependência de desenvolvimento (secção 10).
6. **Nomes das pastas em português** (`dominio/`, `aplicacao/`, `repositorios/`, `controladores/`), como no doc 08 (secção 2).
7. **Todas as fases antes de 15 de Janeiro**, a começar pela lista da Fase 0 (secção 12).
