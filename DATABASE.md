# DATABASE — Sistema de Gestão Escolar

> **Modelo completo de dados.** Fonte oficial de referência; baseia-se em [PRD.md](PRD.md) e [ARCHITECTURE.md](ARCHITECTURE.md).
> A verdade é o SQL em [api/migrations/](api/migrations/). O **Anexo A** (colunas e tipos) foi gerado a partir das migrações 001–009 aplicadas num PostgreSQL 16 (PGlite): se uma migração nova mudar o esquema, actualize este anexo.
> Justificação da escolha do PostgreSQL e casos do seed: [docs/03-dados.md](docs/03-dados.md).
> Legenda: ⚠️ suposição · 🔶 decisão que precisa de aprovação do autor

---

## 1. Tecnologia

| Item | Valor |
|---|---|
| Motor | PostgreSQL 16 (Neon, região Frankfurt) |
| Acesso | Driver `pg`, SQL parametrizado escrito à mão, pool de 10 ligações, TLS em produção |
| Testes | PGlite (PostgreSQL 16 em memória) com as mesmas migrações |
| Esquema | `public`, 36 tabelas + tabela de controlo `migracoes`, 1 vista |
| Chaves primárias | `uuid` (`gen_random_uuid()`); `bigint` identidade só na `auditoria` |
| Datas | `date` (texto `aaaa-mm-dd` na API) e `timestamptz` |
| Dinheiro | `numeric(12,2)` em Kwanzas |
| Notas | `numeric` (exacto) |

---

## 2. Visão por módulo

| Módulo | Tabelas |
|---|---|
| M1 Plataforma | `escolas` |
| M2 Utilizadores | `utilizadores` |
| M3 Estrutura | `anos_lectivos`, `trimestres`, `classes_catalogo` (Iniciação a 13.ª, global), `classes` (configuração de avaliação por escola), `cursos`, `disciplinas`, `planos_curriculares`, `plano_disciplinas` (com `chave`) |
| M4 Pessoas | `alunos`, `encarregados`, `aluno_encarregados`, `professores`, `professor_disciplinas` |
| M5 Turmas e matrículas | `turmas`, `atribuicoes`, `matriculas`, `matricula_historico`, `publicacoes` |
| M6 Avaliação | `notas`, `exames`, `avaliacoes_descritivas`, vista `v_resultados_disciplina` |
| M7 Assiduidade | `faltas` (presença e vermelhas) |
| M8 Auditoria | `auditoria` |
| M9 Estágio | `estagios` (inclui o TFC) |
| Documentos | `documentos` (numerados, dados congelados), `historico_escolar` |
| Horários | `tempos`, `aulas` |
| M10 Pagamentos | `rubricas`, `cobrancas`, `pagamentos`, `pagamento_itens` |
| M11 Portal | `avisos`, `avisos_lidos`; contas em `encarregados.utilizador_id` e `alunos.utilizador_id` |

---

## 3. Diagrama ER

Por legibilidade, omite `escola_id` (presente em quase todas as tabelas, ver §4) e as colunas.

```mermaid
erDiagram
    ESCOLAS ||--o{ UTILIZADORES : tem
    ESCOLAS ||--o{ ANOS_LECTIVOS : tem
    ANOS_LECTIVOS ||--|{ TRIMESTRES : "tem 3"
    CLASSES_CATALOGO ||--o{ CLASSES : "oferecida como"
    ESCOLAS ||--o{ CLASSES : oferece
    ESCOLAS ||--o{ CURSOS : tem
    UTILIZADORES |o--o{ CURSOS : coordena
    ESCOLAS ||--o{ DISCIPLINAS : tem
    CLASSES ||--o{ PLANOS_CURRICULARES : tem
    CURSOS |o--o{ PLANOS_CURRICULARES : tem
    PLANOS_CURRICULARES ||--|{ PLANO_DISCIPLINAS : inclui
    DISCIPLINAS ||--o{ PLANO_DISCIPLINAS : "faz parte"
    UTILIZADORES ||--o| PROFESSORES : "é"
    PROFESSORES ||--o{ PROFESSOR_DISCIPLINAS : "pode leccionar"
    UTILIZADORES |o--o| ENCARREGADOS : "conta do portal"
    UTILIZADORES |o--o| ALUNOS : "conta do portal"
    ALUNOS ||--o{ ALUNO_ENCARREGADOS : tem
    ENCARREGADOS ||--o{ ALUNO_ENCARREGADOS : tem
    TURMAS }o--|| ANOS_LECTIVOS : de
    TURMAS }o--|| CLASSES : de
    TURMAS }o--o| CURSOS : de
    PROFESSORES |o--o{ TURMAS : "dirige (director de turma)"
    TURMAS ||--o{ ATRIBUICOES : tem
    PROFESSORES ||--o{ ATRIBUICOES : lecciona
    TURMAS ||--o{ PUBLICACOES : "trimestres publicados"
    TURMAS ||--o{ AULAS : horario
    TEMPOS ||--o{ AULAS : "no tempo"
    ALUNOS ||--o{ MATRICULAS : tem
    TURMAS ||--o{ MATRICULAS : tem
    MATRICULAS ||--o{ MATRICULA_HISTORICO : regista
    MATRICULAS ||--o{ NOTAS : tem
    MATRICULAS ||--o{ EXAMES : tem
    MATRICULAS ||--o{ AVALIACOES_DESCRITIVAS : tem
    MATRICULAS ||--o{ FALTAS : tem
    MATRICULAS ||--o| ESTAGIOS : tem
    ALUNOS ||--o{ HISTORICO_ESCOLAR : "notas anteriores"
    ALUNOS ||--o{ DOCUMENTOS : emitidos
    ESCOLAS ||--o{ RUBRICAS : "preçário"
    RUBRICAS ||--o{ COBRANCAS : gera
    MATRICULAS ||--o{ COBRANCAS : deve
    PAGAMENTOS ||--|{ PAGAMENTO_ITENS : inclui
    COBRANCAS ||--o{ PAGAMENTO_ITENS : "paga em"
    ALUNOS ||--o{ AVISOS : recebe
    AVISOS ||--o{ AVISOS_LIDOS : "lido por"
    UTILIZADORES ||--o{ AUDITORIA : "fez"
```

---

## 4. Chaves, relacionamentos e restrições

### Chaves
- **PK:** `id uuid` em quase todas as tabelas. Tabelas de ligação com PK composta: `aluno_encarregados (aluno_id, encarregado_id)`, `atribuicoes (turma_id, disciplina_id)`, `plano_disciplinas`, `professor_disciplinas`, `avisos_lidos`, etc. (ver Anexo A).
- **Chave de escola:** quase todas as tabelas têm `UNIQUE (escola_id, id)`; as FK apontam para `(escola_id, id)`, não só para `id`.

### Regras garantidas pela base de dados

| Regra | Mecanismo | Nome |
|---|---|---|
| RNF01 Isolamento entre escolas | FK compostas `(escola_id, …)` | — |
| Matrícula no mesmo ano lectivo da turma | FK `(escola_id, turma_id, ano_lectivo_id)` | — |
| RN05 Notas na escala | `CHECK` 0–20 (a escala da classe, 0–10, é verificada no serviço) | `notas_*_check` |
| RN06 Uma matrícula activa por aluno e ano | Índice único parcial | `matriculas_uma_activa` |
| RN11/RN16 13.ª só no técnico e só de estágio | `CHECK` | `classe_13_tecnica` |
| RF10 Um ano lectivo activo por escola | Índice único parcial | `anos_lectivos_um_activo` |
| RF13 Plano único por classe e curso (curso pode ser nulo) | `UNIQUE NULLS NOT DISTINCT` | `planos_curriculares_escola_id_classe_id_curso_id_key` |
| RF19 Nome de turma único no ano | `UNIQUE NULLS NOT DISTINCT` | `turmas_ano_lectivo_id_classe_id_curso_id_nome_turno_key` |
| RF20 Um professor por disciplina e turma | PK `(turma_id, disciplina_id)` | — |
| RF35 Sem faltas repetidas | `UNIQUE (matricula_id, disciplina_id, data)` | — |
| RF36 / RF64 Faltas coerentes (motivo, ocorrência, vermelha não justificada) | `CHECK` | `faltas_check`, `faltas_disciplinar_*` |
| RF23 Mudar de turma e anular exigem motivo | `CHECK coalesce(length(motivo),0) >= 3` | `matricula_historico_check` |
| RF53 Sem conflitos de professor e de sala | Índices únicos | `aulas_professor_sem_conflito`, `aulas_sala_sem_conflito` |
| RF58 Propina não gerada duas vezes | Índice único parcial | `cobrancas_propina_unica` |
| RF60 Recibo único por escola e ano | `UNIQUE (escola_id, ano, numero)` | `pagamentos_escola_id_ano_numero_key` |
| RF48/RF55 Documento numerado único | Índice único parcial | `documentos_numero_unico` |
| RF66 Aviso não repetido | `UNIQUE (aluno_id, chave)` | `avisos_aluno_id_chave_key` |
| Um encarregado principal por aluno | Índice único parcial | `aluno_um_encarregado_principal` |
| Email único sem maiúsculas | Índice único em `lower(email)` | `utilizadores_email_unico` |
| Só o administrador não tem escola | `CHECK ((perfil='admin_plataforma') = (escola_id IS NULL))` | `utilizador_escola_conforme_perfil` |
| RF25 MT calculada | Coluna gerada `notas.mt` | — |
| RF43 Curso concluído | Coluna gerada `estagios.curso_concluido` | — |
| RNF04 Nunca apagar | Triggers `BEFORE DELETE` | `notas_sem_delete`, `exames_sem_delete`, `matriculas_sem_delete`, `faltas_sem_delete`, `cobrancas_sem_delete`, `pagamentos_sem_delete`, `pagamento_itens_sem_delete` |
| RNF04 Só inserção | Triggers `BEFORE UPDATE OR DELETE` | `auditoria_so_insercao`, `documentos_so_insercao` |
| `actualizado_em` automático | Trigger `definir_actualizado_em()` | `*_actualizado_em` |

**Ficam no serviço** (dependem do pedido ou de várias linhas): capacidade da turma (`FOR UPDATE`), escala da classe, trimestre aberto e publicação, professor atribuído (RN08), trimestres sem sobreposição, coordenação do curso.

> **Consequência importante:** como a auditoria só aceita inserções e regista o `utilizador_id`, **uma conta que já fez alguma acção nunca pode ser apagada** — desactiva-se (`estado = 'inactivo'`).

---

## 5. Índices baseados em consultas reais

Além dos índices das restrições acima:

| Índice | Consulta que serve |
|---|---|
| `matriculas_turma (turma_id) WHERE estado='activa'` | Alunos de uma turma, pautas, capacidade |
| `notas (matricula_id, disciplina_id, trimestre)` único | Grelha de notas e vista de resultados |
| `auditoria_escola_data (escola_id, criado_em DESC)` | Ecrã de auditoria filtrado por data |
| `auditoria_entidade (entidade, entidade_id)` | Histórico de um registo |
| `turmas_id_turno_ano` | Ligação aulas ↔ turma no mesmo turno e ano |
| `alunos (escola_id, numero_processo)` único | Pesquisa por número de processo |

🔶 Não criar índices novos sem uma consulta lenta medida (`EXPLAIN ANALYZE`).

---

## 6. Propriedade dos dados e autorização de acesso

| Dados | Dono | Quem lê | Quem escreve |
|---|---|---|---|
| Escolas | Plataforma | AP (totais), pessoal da própria escola | AP; DE edita os dados da sua escola |
| Estrutura (anos, classes, cursos, disciplinas, planos, tempos) | Escola | Pessoal da escola | DE (CO nos seus cursos) |
| Pessoas (alunos, encarregados) | Escola | DE, SE, CO; DT só os da turma, sem dados sensíveis; EE/AL só os seus | SE |
| Avaliação (notas, exames, descritivas) | Escola | Conforme turma/disciplina; portal só publicados | PR atribuído; SE exames; DE correcções |
| Faltas | Escola | DE, DT, PR; portal | PR; DT justifica; DE anula vermelhas |
| Finanças | Escola | DE, SE; portal só os seus | DE (preçário, anulações), SE (pagamentos) |
| Auditoria | Escola (ou plataforma, com `escola_id` nulo) | DE | Só o sistema |

A autorização é aplicada na API (ver [ARCHITECTURE.md §6](ARCHITECTURE.md#6-autenticação-e-autorização)); a BD garante que nada liga escolas diferentes.

---

## 7. Segurança ao nível das linhas (RLS)

**Não activada.** O isolamento usa três barreiras (perfil, recurso, FK compostas) e é testado em `api/tests/integracao/isolamento-permissoes.test.js`.

🔶 Opcional (PRD D4): activar RLS com `escola_id = current_setting('app.escola_id')::uuid` definido por transacção, e um utilizador de BD para a aplicação sem `DELETE`/DDL. Custo: todas as consultas passam a precisar de `SET LOCAL` dentro de uma transacção.

---

## 8. Tratamento de dados sensíveis

| Dado | Tabela | Tratamento |
|---|---|---|
| Palavras-passe | `utilizadores.palavra_passe_hash` | bcrypt custo 12; nunca devolvido pela API |
| Morada, telefone, documento, naturalidade, filiação | `alunos`, `encarregados` | Não enviados ao professor/DT; opcionais na recolha |
| Dados de menores | `alunos` | Lei n.º 22/11: minimização, acesso por perfil, auditoria |
| Documentos emitidos | `documentos` | Dados congelados no momento da emissão; nunca se apagam |
| Cópias de segurança | fora da BD | Disco cifrado; **nunca no GitHub** |

"Eliminar" dados pessoais = desactivar o aluno e limpar campos não essenciais; o arquivo académico mantém-se ⚠️ (prazo a validar com um jurista).

---

## 9. Migrações e dados iniciais

| Migração | Conteúdo |
|---|---|
| `001_inicial.sql` | Esquema base (M1–M9), vista `v_resultados_disciplina`, triggers |
| `002_faltas_anuladas.sql` | Estado "anulada" nas faltas |
| `003_documentos.sql` | Documentos emitidos, dados extra do aluno, decreto da escola |
| `004_historico_escolar.sql` | Notas de anos anteriores |
| `005_portal.sql` | Perfis `encarregado` e `aluno`; contas ligadas |
| `006_horarios.sql` | Tempos lectivos e aulas |
| `007_declaracoes.sql` | Declarações |
| `008_pagamentos.sql` | Rubricas, cobranças, pagamentos, itens |
| `009_avisos.sql` | Faltas vermelhas, avisos, limite de faltas |

Regras:
- Aplicadas por ordem por `api/src/bd/migracoes.js`; a tabela `migracoes` regista as aplicadas. Em produção correm no arranque do Render (idempotente).
- **Uma migração aplicada nunca se edita.** Qualquer mudança é `010_….sql`, `011_….sql`, …
- Uma migração nova deve passar nos testes de `api/tests/bd/` e não pode remover os triggers de integridade.
- **Seed** (`npm run seed`, `api/src/bd/seed.js`): 2 escolas fictícias e um caso de teste por aluno; recusa correr em produção ou numa BD que já tenha escolas.
- **Produção:** sem seed; o primeiro administrador é criado por `scripts/primeiro-admin.js` (se `ADMIN_EMAIL` estiver definido e ainda não existir nenhum).

---

## 10. Cópias de segurança e recuperação

- **Semanal:** `DATABASE_URL='…' ./api/scripts/copia-seguranca.sh` (pg_dump comprimido, verificado, retenção de 90 dias, permissões só do utilizador).
- **Mensal:** teste de reposição num *branch* do Neon; comparar a pauta de uma turma com produção.
- **Neon:** histórico curto de recuperação a um momento anterior ⚠️ (confirmar o período no plano gratuito).
- **Incidentes** (segredo exposto, conta usada indevidamente): ver [docs/06-publicacao.md §4](docs/06-publicacao.md).

---

## Anexo A — Tabelas e colunas

Gerado a partir das migrações. "obrigatória" = `NOT NULL`; "gerada" = coluna calculada pela BD.

#### `aluno_encarregados`

| Coluna | Tipo | Notas |
|---|---|---|
| `escola_id` | uuid | obrigatória |
| `aluno_id` | uuid | PK · obrigatória |
| `encarregado_id` | uuid | PK · obrigatória |
| `parentesco` | text | obrigatória |
| `principal` | boolean | obrigatória · omissão: `false` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, aluno_id) REFERENCES alunos(escola_id, id)` · `FOREIGN KEY (escola_id, encarregado_id) REFERENCES encarregados(escola_id, id)`

#### `alunos`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `numero_processo` | text | obrigatória |
| `nome` | text | obrigatória |
| `data_nascimento` | date | obrigatória |
| `sexo` | character | obrigatória |
| `documento_tipo` | text |  |
| `documento_numero` | text |  |
| `naturalidade` | text |  |
| `morada` | text |  |
| `telefone` | text |  |
| `estado` | text | obrigatória · omissão: `'activo'` |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |
| `nome_pai` | text |  |
| `nome_mae` | text |  |
| `municipio_naturalidade` | text |  |
| `provincia_naturalidade` | text |  |
| `documento_emissao_local` | text |  |
| `documento_emissao_data` | date |  |
| `utilizador_id` | uuid |  |

Chaves estrangeiras: `FOREIGN KEY (escola_id) REFERENCES escolas(id)` · `FOREIGN KEY (escola_id, utilizador_id) REFERENCES utilizadores(escola_id, id)`

#### `anos_lectivos`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `designacao` | text | obrigatória |
| `activo` | boolean | obrigatória · omissão: `false` |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

#### `atribuicoes`

| Coluna | Tipo | Notas |
|---|---|---|
| `escola_id` | uuid | obrigatória |
| `turma_id` | uuid | PK · obrigatória |
| `disciplina_id` | uuid | PK · obrigatória |
| `professor_id` | uuid | obrigatória |

Chaves estrangeiras: `FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas(escola_id, id)` · `FOREIGN KEY (escola_id, professor_id) REFERENCES professores(escola_id, id)` · `FOREIGN KEY (escola_id, turma_id) REFERENCES turmas(escola_id, id)`

#### `auditoria`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | bigint | PK · obrigatória |
| `escola_id` | uuid |  |
| `utilizador_id` | uuid | obrigatória |
| `entidade` | text | obrigatória |
| `entidade_id` | uuid |  |
| `accao` | text | obrigatória |
| `antes` | jsonb |  |
| `depois` | jsonb |  |
| `justificacao` | text |  |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id) REFERENCES escolas(id)` · `FOREIGN KEY (utilizador_id) REFERENCES utilizadores(id)`

#### `aulas`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `turma_id` | uuid | obrigatória |
| `ano_lectivo_id` | uuid | obrigatória |
| `turno` | text | obrigatória |
| `dia` | smallint | obrigatória |
| `tempo` | smallint | obrigatória |
| `disciplina_id` | uuid | obrigatória |
| `professor_id` | uuid | obrigatória |
| `sala` | text |  |

Chaves estrangeiras: `FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas(escola_id, id)` · `FOREIGN KEY (escola_id, professor_id) REFERENCES professores(escola_id, id)` · `FOREIGN KEY (escola_id, turma_id) REFERENCES turmas(escola_id, id)` · `FOREIGN KEY (escola_id, turno, tempo) REFERENCES tempos(escola_id, turno, numero)` · `FOREIGN KEY (turma_id, turno, ano_lectivo_id) REFERENCES turmas(id, turno, ano_lectivo_id) ON UPDATE CASCADE`

#### `avaliacoes_descritivas`

| Coluna | Tipo | Notas |
|---|---|---|
| `escola_id` | uuid | obrigatória |
| `matricula_id` | uuid | PK · obrigatória |
| `trimestre` | smallint | PK · obrigatória |
| `texto` | text | obrigatória |
| `autor_id` | uuid | obrigatória |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, autor_id) REFERENCES utilizadores(escola_id, id)` · `FOREIGN KEY (escola_id, matricula_id) REFERENCES matriculas(escola_id, id)`

#### `avisos`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `aluno_id` | uuid | obrigatória |
| `tipo` | text | obrigatória |
| `titulo` | text | obrigatória |
| `mensagem` | text | obrigatória |
| `chave` | text | obrigatória |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, aluno_id) REFERENCES alunos(escola_id, id)`

#### `avisos_lidos`

| Coluna | Tipo | Notas |
|---|---|---|
| `aviso_id` | uuid | PK · obrigatória |
| `utilizador_id` | uuid | PK · obrigatória |
| `lido_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (aviso_id) REFERENCES avisos(id)` · `FOREIGN KEY (utilizador_id) REFERENCES utilizadores(id)`

#### `classes`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `codigo` | text | obrigatória |
| `ramo` | text | obrigatória · omissão: `'geral'` |
| `escala_maxima` | smallint | obrigatória |
| `nota_minima_aprovacao` | numeric(4,2) | obrigatória |
| `classe_de_exame` | boolean | obrigatória · omissão: `false` |
| `avaliacao_qualitativa` | boolean | obrigatória · omissão: `false` |
| `apenas_estagio` | boolean | obrigatória · omissão: `false` |
| `max_negativas` | smallint | obrigatória · omissão: `2` |
| `minimo_negativa` | numeric(4,2) | obrigatória |
| `estado` | text | obrigatória · omissão: `'activo'` |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (codigo) REFERENCES classes_catalogo(codigo)` · `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

#### `classes_catalogo`

| Coluna | Tipo | Notas |
|---|---|---|
| `codigo` | text | PK · obrigatória |
| `designacao` | text | obrigatória |
| `ciclo` | text | obrigatória |
| `ordem` | smallint | obrigatória |

#### `cobrancas`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `aluno_id` | uuid | obrigatória |
| `matricula_id` | uuid |  |
| `rubrica_id` | uuid | obrigatória |
| `descricao` | text | obrigatória |
| `mes_referencia` | date |  |
| `valor` | numeric(12,2) | obrigatória |
| `vencimento` | date | obrigatória |
| `estado` | text | obrigatória · omissão: `'pendente'` |
| `anulada_motivo` | text |  |
| `criado_por` | uuid | obrigatória |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, aluno_id) REFERENCES alunos(escola_id, id)` · `FOREIGN KEY (escola_id, criado_por) REFERENCES utilizadores(escola_id, id)` · `FOREIGN KEY (escola_id, matricula_id) REFERENCES matriculas(escola_id, id)` · `FOREIGN KEY (escola_id, rubrica_id) REFERENCES rubricas(escola_id, id)`

#### `cursos`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `nome` | text | obrigatória |
| `sigla` | text | obrigatória |
| `ramo` | text | obrigatória |
| `coordenador_id` | uuid |  |
| `estado` | text | obrigatória · omissão: `'activo'` |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, coordenador_id) REFERENCES utilizadores(escola_id, id)` · `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

#### `disciplinas`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `nome` | text | obrigatória |
| `sigla` | text | obrigatória |
| `estado` | text | obrigatória · omissão: `'activo'` |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

#### `documentos`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `tipo` | text | obrigatória |
| `ciclo` | text |  |
| `numero` | integer |  |
| `ano` | smallint | obrigatória |
| `aluno_id` | uuid | obrigatória |
| `rascunho` | boolean | obrigatória · omissão: `false` |
| `dados` | jsonb | obrigatória |
| `emitido_por` | uuid | obrigatória |
| `emitido_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, aluno_id) REFERENCES alunos(escola_id, id)` · `FOREIGN KEY (escola_id, emitido_por) REFERENCES utilizadores(escola_id, id)` · `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

#### `encarregados`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `nome` | text | obrigatória |
| `telefone` | text | obrigatória |
| `email` | text |  |
| `documento` | text |  |
| `profissao` | text |  |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |
| `utilizador_id` | uuid |  |

Chaves estrangeiras: `FOREIGN KEY (escola_id) REFERENCES escolas(id)` · `FOREIGN KEY (escola_id, utilizador_id) REFERENCES utilizadores(escola_id, id)`

#### `escolas`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `codigo` | text | obrigatória |
| `nome` | text | obrigatória |
| `provincia` | text | obrigatória |
| `municipio` | text | obrigatória |
| `natureza` | text | obrigatória |
| `ciclos` | _text | obrigatória · omissão: `'{}'[]` |
| `estado` | text | obrigatória · omissão: `'activo'` |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |
| `decreto_criacao` | text |  |
| `limite_aviso_faltas` | smallint | obrigatória · omissão: `3` |

#### `estagios`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `matricula_id` | uuid | obrigatória |
| `entidade` | text | obrigatória |
| `orientador_entidade` | text |  |
| `orientador_escola_id` | uuid |  |
| `inicio` | date | obrigatória |
| `fim` | date |  |
| `estado` | text | obrigatória · omissão: `'a_decorrer'` |
| `nota` | numeric(4,2) |  |
| `tfc_tema` | text |  |
| `tfc_orientador_id` | uuid |  |
| `tfc_data_defesa` | date |  |
| `tfc_juri` | _text |  |
| `tfc_nota` | numeric(4,2) |  |
| `curso_concluido` | boolean | gerada |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, matricula_id) REFERENCES matriculas(escola_id, id)` · `FOREIGN KEY (escola_id, orientador_escola_id) REFERENCES professores(escola_id, id)` · `FOREIGN KEY (escola_id, tfc_orientador_id) REFERENCES professores(escola_id, id)`

#### `exames`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `matricula_id` | uuid | obrigatória |
| `disciplina_id` | uuid | obrigatória |
| `nota` | numeric(4,2) | obrigatória |
| `lancada_por` | uuid | obrigatória |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas(escola_id, id)` · `FOREIGN KEY (escola_id, lancada_por) REFERENCES utilizadores(escola_id, id)` · `FOREIGN KEY (escola_id, matricula_id) REFERENCES matriculas(escola_id, id)`

#### `faltas`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `matricula_id` | uuid | obrigatória |
| `disciplina_id` | uuid | obrigatória |
| `data` | date | obrigatória |
| `trimestre` | smallint | obrigatória |
| `estado` | text | obrigatória · omissão: `'injustificada'` |
| `motivo` | text |  |
| `registada_por` | uuid | obrigatória |
| `justificada_por` | uuid |  |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |
| `tipo` | text | obrigatória · omissão: `'presenca'` |
| `ocorrencia` | text |  |

Chaves estrangeiras: `FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas(escola_id, id)` · `FOREIGN KEY (escola_id, justificada_por) REFERENCES utilizadores(escola_id, id)` · `FOREIGN KEY (escola_id, matricula_id) REFERENCES matriculas(escola_id, id)` · `FOREIGN KEY (escola_id, registada_por) REFERENCES utilizadores(escola_id, id)`

#### `historico_escolar`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `aluno_id` | uuid | obrigatória |
| `classe_codigo` | text | obrigatória |
| `ano_lectivo` | text | obrigatória |
| `escola_origem` | text |  |
| `disciplina_id` | uuid | obrigatória |
| `nota_final` | smallint | obrigatória |
| `lancado_por` | uuid | obrigatória |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (classe_codigo) REFERENCES classes_catalogo(codigo)` · `FOREIGN KEY (escola_id, aluno_id) REFERENCES alunos(escola_id, id)` · `FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas(escola_id, id)` · `FOREIGN KEY (escola_id, lancado_por) REFERENCES utilizadores(escola_id, id)`

#### `matricula_historico`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `matricula_id` | uuid | obrigatória |
| `accao` | text | obrigatória |
| `turma_anterior` | uuid |  |
| `motivo` | text |  |
| `utilizador_id` | uuid | obrigatória |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, matricula_id) REFERENCES matriculas(escola_id, id)` · `FOREIGN KEY (escola_id, utilizador_id) REFERENCES utilizadores(escola_id, id)`

#### `matriculas`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `aluno_id` | uuid | obrigatória |
| `turma_id` | uuid | obrigatória |
| `ano_lectivo_id` | uuid | obrigatória |
| `tipo` | text | obrigatória |
| `estado` | text | obrigatória · omissão: `'activa'` |
| `matricula_anterior_id` | uuid |  |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, aluno_id) REFERENCES alunos(escola_id, id)` · `FOREIGN KEY (escola_id) REFERENCES escolas(id)` · `FOREIGN KEY (escola_id, turma_id, ano_lectivo_id) REFERENCES turmas(escola_id, id, ano_lectivo_id)` · `FOREIGN KEY (matricula_anterior_id) REFERENCES matriculas(id)`

#### `notas`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `matricula_id` | uuid | obrigatória |
| `disciplina_id` | uuid | obrigatória |
| `trimestre` | smallint | obrigatória |
| `mac` | numeric(4,2) |  |
| `npp` | numeric(4,2) |  |
| `npt` | numeric(4,2) |  |
| `mt` | numeric | gerada |
| `lancada_por` | uuid | obrigatória |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas(escola_id, id)` · `FOREIGN KEY (escola_id, lancada_por) REFERENCES utilizadores(escola_id, id)` · `FOREIGN KEY (escola_id, matricula_id) REFERENCES matriculas(escola_id, id)`

#### `pagamento_itens`

| Coluna | Tipo | Notas |
|---|---|---|
| `escola_id` | uuid | obrigatória |
| `pagamento_id` | uuid | PK · obrigatória |
| `cobranca_id` | uuid | PK · obrigatória |
| `valor` | numeric(12,2) | obrigatória |
| `multa` | numeric(12,2) | obrigatória · omissão: `0` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, cobranca_id) REFERENCES cobrancas(escola_id, id)` · `FOREIGN KEY (escola_id, pagamento_id) REFERENCES pagamentos(escola_id, id)`

#### `pagamentos`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `aluno_id` | uuid | obrigatória |
| `numero` | integer | obrigatória |
| `ano` | smallint | obrigatória |
| `valor_total` | numeric(12,2) | obrigatória |
| `metodo` | text | obrigatória |
| `referencia` | text |  |
| `data_pagamento` | date | obrigatória |
| `estado` | text | obrigatória · omissão: `'valido'` |
| `anulado_motivo` | text |  |
| `anulado_por` | uuid |  |
| `registado_por` | uuid | obrigatória |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, aluno_id) REFERENCES alunos(escola_id, id)` · `FOREIGN KEY (escola_id, anulado_por) REFERENCES utilizadores(escola_id, id)` · `FOREIGN KEY (escola_id, registado_por) REFERENCES utilizadores(escola_id, id)`

#### `plano_disciplinas`

| Coluna | Tipo | Notas |
|---|---|---|
| `escola_id` | uuid | obrigatória |
| `plano_id` | uuid | PK · obrigatória |
| `disciplina_id` | uuid | PK · obrigatória |
| `carga_horaria_semanal` | smallint |  |
| `chave` | boolean | obrigatória · omissão: `false` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas(escola_id, id)` · `FOREIGN KEY (escola_id, plano_id) REFERENCES planos_curriculares(escola_id, id) ON DELETE CASCADE`

#### `planos_curriculares`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `classe_id` | uuid | obrigatória |
| `curso_id` | uuid |  |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, classe_id) REFERENCES classes(escola_id, id)` · `FOREIGN KEY (escola_id, curso_id) REFERENCES cursos(escola_id, id)` · `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

#### `professor_disciplinas`

| Coluna | Tipo | Notas |
|---|---|---|
| `escola_id` | uuid | obrigatória |
| `professor_id` | uuid | PK · obrigatória |
| `disciplina_id` | uuid | PK · obrigatória |

Chaves estrangeiras: `FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas(escola_id, id)` · `FOREIGN KEY (escola_id, professor_id) REFERENCES professores(escola_id, id)`

#### `professores`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `utilizador_id` | uuid | obrigatória |
| `numero_agente` | text |  |
| `habilitacoes` | text |  |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id) REFERENCES escolas(id)` · `FOREIGN KEY (escola_id, utilizador_id) REFERENCES utilizadores(escola_id, id)`

#### `publicacoes`

| Coluna | Tipo | Notas |
|---|---|---|
| `escola_id` | uuid | obrigatória |
| `turma_id` | uuid | PK · obrigatória |
| `trimestre` | smallint | PK · obrigatória |
| `publicado_por` | uuid | obrigatória |
| `publicado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, publicado_por) REFERENCES utilizadores(escola_id, id)` · `FOREIGN KEY (escola_id, turma_id) REFERENCES turmas(escola_id, id)`

#### `rubricas`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `ano_lectivo_id` | uuid | obrigatória |
| `nome` | text | obrigatória |
| `tipo` | text | obrigatória |
| `valor` | numeric(12,2) | obrigatória |
| `classe_id` | uuid |  |
| `meses` | _int2 |  |
| `dia_vencimento` | smallint | obrigatória · omissão: `10` |
| `multa_percentagem` | numeric(5,2) | obrigatória · omissão: `0` |
| `activa` | boolean | obrigatória · omissão: `true` |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, ano_lectivo_id) REFERENCES anos_lectivos(escola_id, id)` · `FOREIGN KEY (escola_id, classe_id) REFERENCES classes(escola_id, id)` · `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

#### `tempos`

| Coluna | Tipo | Notas |
|---|---|---|
| `escola_id` | uuid | PK · obrigatória |
| `turno` | text | PK · obrigatória |
| `numero` | smallint | PK · obrigatória |
| `inicio` | time without time zone | obrigatória |
| `fim` | time without time zone | obrigatória |

Chaves estrangeiras: `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

#### `trimestres`

| Coluna | Tipo | Notas |
|---|---|---|
| `escola_id` | uuid | obrigatória |
| `ano_lectivo_id` | uuid | PK · obrigatória |
| `numero` | smallint | PK · obrigatória |
| `inicio` | date | obrigatória |
| `fim` | date | obrigatória |
| `aberto` | boolean | obrigatória · omissão: `false` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, ano_lectivo_id) REFERENCES anos_lectivos(escola_id, id)`

#### `turmas`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid | obrigatória |
| `ano_lectivo_id` | uuid | obrigatória |
| `classe_id` | uuid | obrigatória |
| `curso_id` | uuid |  |
| `nome` | text | obrigatória |
| `turno` | text | obrigatória |
| `sala` | text |  |
| `capacidade` | smallint | obrigatória |
| `director_turma_id` | uuid |  |
| `estado` | text | obrigatória · omissão: `'activo'` |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id, ano_lectivo_id) REFERENCES anos_lectivos(escola_id, id)` · `FOREIGN KEY (escola_id, classe_id) REFERENCES classes(escola_id, id)` · `FOREIGN KEY (escola_id, curso_id) REFERENCES cursos(escola_id, id)` · `FOREIGN KEY (escola_id, director_turma_id) REFERENCES professores(escola_id, id)` · `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

#### `utilizadores`

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK · obrigatória · omissão: `gen_random_uuid()` |
| `escola_id` | uuid |  |
| `nome` | text | obrigatória |
| `email` | text | obrigatória |
| `palavra_passe_hash` | text | obrigatória |
| `perfil` | text | obrigatória |
| `trocar_palavra_passe` | boolean | obrigatória · omissão: `true` |
| `estado` | text | obrigatória · omissão: `'activo'` |
| `criado_em` | timestamptz | obrigatória · omissão: `now()` |
| `actualizado_em` | timestamptz | obrigatória · omissão: `now()` |

Chaves estrangeiras: `FOREIGN KEY (escola_id) REFERENCES escolas(id)`

