# AGENTS.md: regras para quem programa no PJschool

Estas regras valem para qualquer agente de programação (e para pessoas) durante a refatoração do PJschool com POO, SOLID e padrões de projecto.

**Fontes oficiais, por esta ordem:**
1. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): arquitectura-alvo aprovada a 21 dez 2026. Em caso de conflito com este ficheiro, vale a arquitectura.
2. [docs/CURRENT_STATE.md](docs/CURRENT_STATE.md): diagnóstico do código antes da refatoração. Os problemas P1 a P10 estão na secção 14.
3. [docs/08-arquitectura-alvo.md](docs/08-arquitectura-alvo.md): MVC com classes, `ContextoEscola`, RLS e migração módulo a módulo.

O lançamento está previsto para **15 de Janeiro de 2027**. Antes dessa data entra só a lista da secção 12.1 de `ARCHITECTURE.md`.

---

## 1. Como trabalhar

- **Ler antes de alterar.** Abrir os ficheiros que a tarefa toca, os testes que os cobrem e o que `CURRENT_STATE.md` diz desse módulo.
- **Passos pequenos, sistema sempre a funcionar.** Cada passo termina com os testes a passar. Migra-se um módulo de cada vez (*Strangler Fig*), nunca a aplicação toda.
- **Não reescrever um módulo inteiro sem aprovação** do responsável do projecto. Propor primeiro, num PR de documentação ou numa mensagem.
- **Ficar dentro da tarefa.** Nada de mudanças "já agora" noutros ficheiros. Um problema encontrado fora da tarefa regista-se e fica para outra tarefa.
- **Sem dependências novas sem justificação** escrita no PR: que problema resolve, porque não chega o que já existe, e o tamanho. A verificação de tipos (`typescript` como dependência de desenvolvimento) só entra depois do lançamento (ARCHITECTURE §10).
- **Português de Portugal, como o código existente**, incluindo a grafia já usada (`actual`, `acção`, `director`, `lectivo`). Comentários e mensagens ao utilizador em português.
- **Nunca juntar um PR sem a aprovação do responsável do projecto.**

## 2. Comandos

| O quê | Comando |
|---|---|
| Testes da API (PGlite em memória, sem servidor PostgreSQL) | `cd api && npm test` |
| API em desenvolvimento com dados fictícios | `cd api && npm run dev:memoria` |
| Testes da web | `cd web && npm test` |
| Build da web | `cd web && npm run build` |
| Teste ponta a ponta (Playwright) | `cd web && npm run build && npm run preview`, depois `npm run e2e` |

Os workflows em `.github/workflows/` (`api-testes.yml`, `web.yml`, `seguranca.yml`) têm de ficar verdes.

---

## 3. Orientação a objectos

- **Uma classe por ficheiro**, com o nome do ficheiro igual ao da classe (`Matricula.js` → `Matricula`).
  - **Excepção:** os estados de uma máquina de estados e as estratégias de uma família pequena podem ficar no ficheiro da classe base, desde que só se obtenham pela *factory* da base (por exemplo `EstadoMatricula.de(valor)` em `dominio/matriculas/EstadoMatricula.js`, `regimeDaTurma(turma)` em `dominio/avaliacao/regimes.js`). Se uma delas crescer, passa para o seu ficheiro.
  - Os ficheiros antigos que não cumprem a regra corrigem-se quando forem alterados por outro motivo.
- **Atributos privados (`#`) por omissão.** Só fica público o que outra classe precisa de ler, de preferência através de um *getter*.
- **O estado só muda pelos métodos da própria classe**, que verificam as regras (como `Matricula.anular()` ou `Cobranca.pagar()`). Nenhum código de fora altera campos de uma entidade.
- **Value Objects imutáveis** (`Object.freeze`), como `Dinheiro`.
- **Herança só para relações "é um" estáveis** e no máximo dois níveis abaixo da base (`RepositorioBase`, `LigacaoBase`, `CasoDeUso…`, `RegimeAvaliacao`, `ErroDominio`).
- **Composição em todos os outros casos.** Em particular, **os perfis são por composição**: `Utilizador` tem um `Perfil`; não se criam subclasses de `Utilizador` (ARCHITECTURE §1.3).
- **Polimorfismo em vez de `if` sobre o tipo.** Um `if (perfil === …)` ou `if (classeDeExame)` novo é sinal de que falta um método no `Perfil` ou no `RegimeAvaliacao`.

## 4. SOLID

- **Responsabilidade única:** uma classe, uma razão para mudar. Um caso de uso faz uma operação do utilizador.
- **Dependências injectadas pelo construtor.** Os casos de uso recebem um objecto só com o que usam (`{ repositorio, auditoria, avisos }`); não importam repositórios nem serviços directamente. As dependências montam-se à mão em `aplicacao/<modulo>/index.js` (ARCHITECTURE §4). Sem contentores de injecção nem decoradores.
- **Interfaces pequenas:** repositórios por agregado; controladores e rotas por módulo.
- **Aberto/fechado:** acrescentar um regime, um perfil ou um documento PDF é acrescentar uma classe ou uma entrada num catálogo, não editar listas espalhadas.
- **Liskov:** uma subclasse responde a todos os métodos da base sem surpresas. Para recusar uma operação, a subclasse responde a uma pergunta (`permiteExame`) e é o caso de uso que lança o erro.
- **Inversão de dependências:** o domínio não conhece o Express, o HTTP nem o SQL.

## 5. Nomes

- Classes em `PascalCase`; métodos, variáveis e funções em `camelCase`; constantes de módulo em `MAIUSCULAS_COM_SUBLINHADO`.
- **Nomes do domínio em português, como no código existente:** `Aluno`, `Encarregado`, `Matricula`, `Turma`, `Cobranca` (uma propina é uma `Cobranca` de uma rubrica do tipo propina; não se cria uma classe `Propina` à parte), `Pagamento`, `Dinheiro`, `EstadoTrimestre`.
- Sem acentos nem cedilhas nos identificadores (`Matricula`, `Cobranca`); com acentos nos textos.
- **Pastas em português**, como aprovado: `dominio/`, `aplicacao/`, `repositorios/`, `controladores/`, `vistas/`.
- **O papel do padrão aparece no nome da classe** (secção 7).

## 6. Onde vive cada tipo de código

### API (`api/src/`)

| Pasta | O que pode ter | O que **não** pode ter |
|---|---|---|
| `dominio/` | Entidades, Value Objects, estados, regimes, perfis, erros do domínio (`dominio/partilhado/erros.js`), eventos | SQL, `req`/`res`, Express, `middleware/erros.js`, `process.env`, imports de fora de `dominio/` |
| `aplicacao/<modulo>/` | Casos de uso (uma classe com `executar(utilizador, dados)`), observadores, `index.js` com as dependências do módulo | SQL directo, `req`/`res` |
| `repositorios/` | Classes que estendem `RepositorioBase`, sempre com `ContextoEscola`; SQL parametrizado; unidade de trabalho (`emTransaccao`) | Regras de negócio, HTTP |
| `controladores/` | Uma classe por módulo: lê `req.dados`, chama o caso de uso, escolhe a vista | Regras de negócio, SQL |
| `vistas/`, `pdf/` | Apresentadores JSON e documentos PDF | Regras de negócio, SQL |
| `middleware/` | Autenticação, permissões, validação, limites, idempotência, tradução de erros | Regras de negócio de um módulo |
| `routes/`, `validacao/` | Rotas e esquemas Zod, um ficheiro por módulo | Lógica |
| `infra/`, `config/` | Ligação ao PostgreSQL, RLS, pool de PDFs, ambiente | Regras de negócio |
| `migrations/` | Ficheiros SQL novos, numerados a seguir ao último | Alterar uma migração já aplicada |

`services/` e `controllers/` são o estilo antigo: **não se acrescenta nada lá.** Um módulo que precise de mudar migra-se para `aplicacao/` + `repositorios/`, se a tarefa o permitir; senão, a mudança faz-se no sítio actual, a mais pequena possível.

**Fórmulas de avaliação:** a fonte oficial é a base de dados (`mac_ponderada`, `notas.mt`, `v_resultados_disciplina`). Não se escrevem fórmulas novas de médias no domínio nem nos serviços (ARCHITECTURE §5.3 a).

### Front-end (`web/src/`)

| Pasta | O que pode ter |
|---|---|
| `views/` | Uma vista por página: junta composables e componentes. Sem `api.get('/…')` directos no código novo, sem regras de negócio |
| `components/` | Componentes de apresentação: dados por *props*, avisos por eventos |
| `composables/` | Estado e comportamento de um ecrã (por exemplo `useGrelhaNotas`) |
| `stores/` | Só estado partilhado por vários ecrãs (sessão e permissões, portal, ano lectivo) |
| `api/recursos/` | Um módulo por recurso, com funções com nome que escondem os URLs |
| `api/cliente.js` | Único ponto de saída para a API: token, cache offline, fila, `Idempotency-Key` |
| `offline/` | IndexedDB, fila e comandos (padrão Command) |
| `dominio/` | Pré-visualização de cálculos (um só módulo de avaliação), listas partilhadas com a API |

## 7. Padrões de projecto

Só se usam os padrões aprovados em `ARCHITECTURE.md` §5.1, onde está o problema que cada um resolve. Um padrão novo precisa de um problema real descrito em `CURRENT_STATE.md` e de aprovação.

| Padrão | Nome da classe mostra o papel | Exemplos |
|---|---|---|
| Repository + Unit of Work | `Repositorio…` | `RepositorioNotas`, `emTransaccao(uow => …)` |
| Factory | método estático `de(…)` ou função `…De…` / `casosDeUso…` | `Perfil.de(utilizador)`, `regimeDaTurma(turma)`, `casosDeUsoNotas(ligacao)` |
| State | `Estado…` | `EstadoMatricula`, `EstadoCobranca`, `EstadoPagamento`, `EstadoTrimestre` |
| Strategy | nome da família | `RegimeAvaliacao` → `RegimeEnsinoGeral`…; `Perfil` → `PerfilDirector`… |
| Observer (eventos síncronos, na mesma transacção) | `Observador…` e eventos no passado | `ObservadorAuditoria`, `ObservadorAvisos`, `TrimestrePublicado` |
| Command (fila offline) | `Comando…` | `ComandoGravarGrelha` |
| Façade | caso de uso que junta vários passos | `MatricularNovo` |
| Chain of Responsibility | middlewares do Express | ordem: limites → autenticação → permissão → validação → idempotência → controlador → `tratarErros` |
| Adapter | `Ligacao…` | `LigacaoPostgres`, `LigacaoPglite` |

As classes já existentes mantêm o nome. Ficam **fora** até serem aprovados: Adapter de pagamentos, Adapter de SMS e Strategy de propinas (ARCHITECTURE §5.2).

## 8. Erros

- O domínio lança só erros de `dominio/partilhado/erros.js`: `ErroDominio` e as subclasses `RegraViolada`, `NaoEncontrado`, `SemPermissao`, `Conflito`, `ConflitoDeVersao`, `ValidacaoFalhou`.
- A tradução para HTTP faz-se num só sítio: `tratarErros` em `middleware/erros.js`.
- `ErroAplicacao` fica só para erros que já são de HTTP (limites, JSON mal formado, autenticação).
- **O JSON de erro não muda:** `{ mensagem, codigo, detalhes? }`, com os mesmos códigos estáveis (`REGRA`, `NAO_ENCONTRADO`, `PROIBIDO`, `CONFLITO`…) e os mesmos estados HTTP.
- Mensagens claras para o utilizador, em português; nunca o *stack trace* nem detalhes do PostgreSQL.
- Até o PR das classes de erro estar junto, o código novo segue o que existe e o PR seguinte converte-o.

## 9. Segurança e segredos

- **Nenhum segredo no código, nos testes, nos logs nem nas mensagens de commit.** Os segredos (`DATABASE_URL`, `DATABASE_URL_MIGRACOES`, `JWT_SECRET`…) vêm de variáveis de ambiente, validadas em `api/src/config/ambiente.js`. Uma variável nova entra também em `api/.env.example`, sem valor real.
- O `seguranca.yml` corre o gitleaks: um achado não se ignora sem análise.
- SQL sempre parametrizado (`$1, $2…`); nunca concatenar valores.
- **Isolamento entre escolas:** todo o acesso a dados passa por um `ContextoEscola`. Uma tabela nova com `escola_id` tem chave composta `(escola_id, id)` e a política RLS `escola_do_pedido` (o teste `api/tests/integracao/rls.test.js` falha sem ela). O contexto de sistema ou de plataforma só se usa onde já é usado (entrar, activar, recuperar, administrador).
- O servidor verifica sempre perfil, permissão e recurso; esconder um botão no front-end não conta.
- Toda a alteração de dados fica na `auditoria`, na mesma transacção.
- Palavras-passe só com `bcrypt` (custo 12); nunca guardar nem registar palavras-passe, códigos ou tokens.
- Não usar `v-html` com dados do utilizador.

## 10. Testes

- **Cada classe nova ou alterada tem testes unitários** (`api/tests/unit/` ou `web/tests/`), rápidos e sem base de dados para o domínio.
- Os testes de integração existentes (`api/tests/integracao/`) não se alteram para acomodar uma refatoração: se falham, o comportamento mudou. Só se mudam quando a tarefa muda o comportamento de propósito, e o PR diz porquê.
- Um bug corrigido leva um teste que falhava antes.
- Nunca desligar, saltar ou marcar como instável um teste para pôr o CI verde.
- Uma migração nova é testada com o PGlite (`npm test`) e, se mexer em gatilhos de estado, com o teste que compara as transições do domínio com os gatilhos (ARCHITECTURE §12.1).

## 11. Git

- **Um commit por tarefa**, pequeno e com o sistema a funcionar.
- **Mensagens claras, em português:** a primeira linha diz o que muda (até ~72 caracteres); o corpo diz porquê.
- **Nunca misturar refatoração com funcionalidades novas** no mesmo commit nem no mesmo PR. Uma refatoração não muda comportamento visível.
- Um PR por tarefa, com a descrição "Antes / Depois" usada no projecto.
- Nunca reescrever o histórico de um ramo partilhado (sem `rebase`, `amend` ou `push --force` em ramos de outros).
- Cada PR para `main` que mexa em `api/`, `web/` ou `deploy/` é publicado automaticamente (`vps.yml`): só se junta com a aprovação do responsável.

## 12. Compatibilidade com a PWA, a APK e o modo offline

A app instalada (PWA e APK) pode estar dias sem actualizar e ter registos por enviar na fila. Por isso:

- **As rotas `/api/v1` não mudam**: nem caminho, nem método, nem forma do JSON de pedidos e respostas. Só se acrescentam campos opcionais.
- **Não se remove nem renomeia um campo** que a app use. Um campo a abandonar mantém-se até nenhuma versão da app em uso precisar dele.
- **`Idempotency-Key` mantém o comportamento:** o mesmo método e o mesmo caminho dão a mesma resposta guardada (`api/src/middleware/idempotencia.js`).
- **O formato da fila no IndexedDB não muda** (`web/src/offline/armazem.js`: método, caminho, corpo, chave). Os comandos novos lêem os registos antigos.
- Os códigos de erro e os estados HTTP mantêm-se, porque a fila decide por eles o que reenviar (`web/src/offline/fila.js`: sem rede, 401, 429 e 5xx esperam; os outros ficam recusados).
- O *service worker* (`web/sw-modelo.js`) continua a não interceptar a API.
- As páginas públicas (`web/funcionalidades/`) e o `web/public/.well-known/assetlinks.json` da APK não se mexem numa refatoração.
