# Fase 3: Dados (PostgreSQL)

**Projeto:** PJschool, sistema de gestão escolar (Angola, várias escolas)
**Estado:** proposta para aprovação
**Data:** 2026-11-08
**Código:** [api/migrations/001_inicial.sql](../api/migrations/001_inicial.sql) · [api/scripts/demonstracao/seed.js](../api/scripts/demonstracao/seed.js) · testes em [api/tests/](../api/tests/)

---

## 1. Porquê PostgreSQL (justificação para a defesa)

O professor pediu a base de dados mais adequada ao projecto. Os dados de uma escola são fortemente relacionais: escolas → turmas → matrículas → notas e faltas, sempre cruzadas com alunos, disciplinas e professores. Uma base de dados relacional garante as regras mais importantes **na própria base de dados**, e não apenas no código.

| Necessidade do projecto | Como o PostgreSQL a resolve | Alternativa considerada |
|---|---|---|
| Uma matrícula ou nota nunca aponta para um registo inexistente | Chaves estrangeiras | MongoDB: só no código da aplicação |
| Dados da Escola A nunca se misturam com os da Escola B (RNF01) | Chaves estrangeiras compostas `(escola_id, id)` | MongoDB: só no código |
| Uma só matrícula **activa** por aluno e ano lectivo (RN06) | Índice único parcial (`WHERE estado = 'activa'`) | MariaDB/MySQL: não tem índices parciais |
| Notas sempre entre 0 e 20 (RN05) | `CHECK` | — |
| Médias sem erros de arredondamento (9,5 → 10) | Tipo `numeric` exacto e coluna gerada para a MT | JavaScript: `(8.7 + 10.1 + 9.7) / 3` dá 9,4999… |
| Pautas: alunos × disciplinas × notas | `JOIN` e vistas | MongoDB: `$lookup`, mais verboso |
| Notas e auditoria nunca apagadas (RNF04) | Triggers que recusam `DELETE`/`UPDATE` | — |
| Operações com vários passos (matricular e registar histórico) | Transacções ACID | — |

**Porque não MariaDB:** também é relacional, mas não tem índices parciais nem `UNIQUE NULLS NOT DISTINCT`, que este esquema usa em três regras.

---

## 2. Modelo de dados

```mermaid
erDiagram
    ESCOLAS ||--o{ UTILIZADORES : tem
    ESCOLAS ||--o{ ANOS_LECTIVOS : tem
    ANOS_LECTIVOS ||--|{ TRIMESTRES : "tem 3"
    CLASSES_CATALOGO ||--o{ CLASSES : "oferecida como"
    ESCOLAS ||--o{ CLASSES : oferece
    ESCOLAS ||--o{ CURSOS : tem
    ESCOLAS ||--o{ DISCIPLINAS : tem
    CLASSES ||--o{ PLANOS_CURRICULARES : tem
    CURSOS |o--o{ PLANOS_CURRICULARES : tem
    PLANOS_CURRICULARES ||--|{ PLANO_DISCIPLINAS : inclui
    DISCIPLINAS ||--o{ PLANO_DISCIPLINAS : "faz parte"
    UTILIZADORES ||--o| PROFESSORES : "é"
    ALUNOS ||--o{ ALUNO_ENCARREGADOS : tem
    ENCARREGADOS ||--o{ ALUNO_ENCARREGADOS : tem
    TURMAS }o--|| ANOS_LECTIVOS : de
    TURMAS }o--|| CLASSES : de
    TURMAS }o--o| CURSOS : de
    TURMAS ||--o{ ATRIBUICOES : tem
    PROFESSORES ||--o{ ATRIBUICOES : lecciona
    ALUNOS ||--o{ MATRICULAS : tem
    TURMAS ||--o{ MATRICULAS : tem
    MATRICULAS ||--o{ NOTAS : tem
    MATRICULAS ||--o{ EXAMES : tem
    MATRICULAS ||--o{ FALTAS : tem
    MATRICULAS ||--o| ESTAGIOS : tem
    MATRICULAS ||--o{ AVALIACOES_DESCRITIVAS : tem
```

### Tabelas por módulo

| Módulo | Tabelas |
|---|---|
| M1 Plataforma | `escolas` |
| M2 Utilizadores | `utilizadores` |
| M3 Estrutura | `anos_lectivos`, `trimestres`, `classes_catalogo` (Iniciação a 13.ª), `classes`, `cursos`, `disciplinas`, `planos_curriculares`, `plano_disciplinas` |
| M4 Pessoas | `alunos`, `encarregados`, `aluno_encarregados`, `professores`, `professor_disciplinas` |
| M5 Turmas | `turmas`, `atribuicoes`, `publicacoes`, `matriculas`, `matricula_historico` |
| M6 Avaliação | `notas` (uma linha por aluno, disciplina e trimestre), `exames`, `avaliacoes_descritivas`, vista `v_resultados_disciplina` |
| M7 Assiduidade | `faltas` (de presença e vermelhas, com a ocorrência) |
| M8 Auditoria | `auditoria` |
| M9 Estágio | `estagios` (inclui o TFC) |
| Documentos | `documentos` (certificados e declarações numerados, com os dados congelados), `historico_escolar` |
| Horários (retirados) | `tempos` e `aulas` ficam na base de dados, sem uso; a carga horária está em `plano_disciplinas.carga_horaria_semanal` |
| M10 Pagamentos | `rubricas` (preçário), `cobrancas`, `pagamentos` (recibos numerados por escola e ano), `pagamento_itens` |
| Facturação electrónica (em preparação) | `escolas.facturacao_electronica` (interruptor), `fiscal_escolas` (dados fiscais, uma linha por escola), `fiscal_estabelecimentos`; em `rubricas`, `tipo_operacao`, `tratamento_iva` e `facturada_em`; `fiscal_series` (as séries da AGT e o próximo número de cada uma); `fiscal_documentos`, `fiscal_linhas`, `fiscal_clientes` e `fiscal_por_facturar` (as facturas dos pagamentos e os pagamentos que ficaram por facturar); `fiscal_verificacoes` (o resultado de cada verificação das facturas); `fiscal_chaves` (as chaves com que as escolas assinam, cifradas); `fiscal_envios`, `fiscal_envio_documentos` e `fiscal_paragens` (os pedidos à AGT, as respostas e o que os pára); `fiscal_impressoes` (cada PDF entregue: o original e as 2.ªs vias); `fiscal_pedidos_series` (as séries pedidas à AGT); `fiscal_comunicacao` e `fiscal_contingencias` (quando ela respondeu e as falhas); `fiscal_reposicoes` e `fiscal_recuperados` (cópias da base repostas e o que elas não trouxeram); `fiscal_conferencias` e `fiscal_diferencas` (a comparação diária) |
| M11 Portal | `avisos`, `avisos_lidos`; contas ligadas por `encarregados.utilizador_id` e `alunos.utilizador_id` |
| Secretaria | `pedidos_documentos` (fila pendente → pronto → entregue, com as datas; nunca se apaga) |

### Migrações

| Ficheiro | Conteúdo |
|---|---|
| `001_inicial.sql` | Esquema base (M1–M9), vista `v_resultados_disciplina`, triggers |
| `002_faltas_anuladas.sql` | Faltas desmarcadas passam a "anulada" |
| `003_documentos.sql` | Documentos emitidos, dados do aluno para os certificados, decreto da escola |
| `004_historico_escolar.sql` | Notas de anos anteriores |
| `005_portal.sql` | Perfis encarregado e aluno |
| `006_horarios.sql` | Tempos lectivos e aulas (sem uso desde a carga horária) |
| `007_declaracoes.sql` | Declarações de frequência e com notas |
| `008_pagamentos.sql` | Preçário, cobranças, pagamentos e recibos |
| `009_avisos.sql` | Faltas vermelhas, avisos do portal, limite de faltas da escola |
| `010_avaliacao_continua.sql` | AV1–AV5, pesos por classe e MAC ponderado |
| `011_conselho_notas.sql` | Conselho de notas e votos; matrícula «desistente»; a nota final da vista inclui os votos |
| `012_subdirectores.sql` | Perfis de subdirector pedagógico e administrativo |
| `013_acesso_encarregados.sql` | Contas dos encarregados por telemóvel e código de activação; pedidos de acesso |
| `014_contactos_escola.sql` | Contactos da escola para o portal |
| `015_regimes_avaliacao.sql` | Regras de avaliação por classe (exame, técnico) |
| `016_pedidos_documentos.sql` | Pedidos de documentos à secretaria |
| `017_portal_aluno.sql` | Códigos de acesso também para alunos (`codigos_acesso.aluno_id`; um código é de um encarregado ou de um aluno); contas de aluno sem email; `escolas.propinas_no_portal_aluno`; tabela `datas_provas` (uma data por turma, disciplina, trimestre e prova) |
| `018_certificados.sql` | Certificados do II Ciclo: `plano_disciplinas.componente` (geral, especifica, opcao, sociocultural, cientifica, tecnica), `alunos.nacionalidade` (por omissão «Angolana») e `documentos.ciclo` alargado a `ii_ciclo_geral` e `ii_ciclo_tecnico` |
| `019_seguranca.sql` | `utilizadores.sessao_versao` (muda por gatilho sempre que a palavra-passe muda; os tokens com outra versão deixam de valer) e tabela `tentativas_entrada` (falhas por identificador, guardado como hash, e bloqueio de 15 min) |
| `020_utilizadores_pj.sql` | `utilizadores.nome_utilizador` (PJ + 6 letras e números, único, gerado por gatilho para a equipa da escola e preenchido nas contas existentes), `senha_gerida` e `senha_cifrada` (palavra-passe gerada, cifrada com AES-256-GCM e chave derivada do segredo da API); uma conta da escola pode não ter email |
| `021_pedidos_idempotentes.sql` | Tabela `pedidos_idempotentes` (utilizador, chave de envio, método, caminho, estado e resposta): um registo feito sem internet que chegue duas vezes ao servidor é gravado uma só vez; guardada 30 dias |
| `028_autorizacao_turmas.sql` | `escolas.subpedagogico_cria_turmas` e `subadministrativo_cria_turmas` (por omissão `true`): o director autoriza ou não cada subdirector a criar turmas (RF102) |
| `037_email_confirmado.sql` | `utilizadores.email_confirmado_em` (volta a `NULL` por gatilho quando o email muda) e tabela `ligacoes_email` (ligações de confirmação do email e de recuperação da palavra-passe: tipo, email para onde foi enviada, `resumo` SHA-256 do código, validade e uso; o código em si nunca é guardado), com RLS pela escola do utilizador |
| `038_utilizador_numerico.sql` | `utilizadores.nome_utilizador` da equipa passa a 4 algarismos aleatórios (`gerar_nome_utilizador()`: 1000–9999, 5 e depois 6 algarismos quando os de 4 se esgotarem), únicos em toda a plataforma; as contas com «PJ…» recebem o número novo (o «PJ…» deixa de entrar; o email continua). O utilizador gerado do encarregado sem telemóvel não muda. |
| `039_telefone_equipa.sql` | O telemóvel passa a entrar também na equipa da escola: `utilizadores_telefone_unico` deixa de ser só por `telefone` e passa a `(telefone, perfil = 'encarregado')`, para o mesmo número poder estar numa conta da equipa e numa de encarregado (um só de cada); `telefones_da_equipa_ocupados(text[], uuid)` (SECURITY DEFINER) diz que números já estão numa conta da equipa de qualquer escola, para a API recusar com uma mensagem clara (sob RLS, a escola só vê os seus). |
| `060_conselho_acesso_mestre.sql` | `conselhos_notas.mestre_dia/mestre_por/mestre_em` (dia em que o director de turma pode votar e alterar notas, e quem o libertou); `votos_conselho.acrescimo/ajuste_ac/ajuste_mac` (as AV e o MAC com o voto); vista `v_notas_votadas`; `v_resultados_disciplina` calcula a nota final com essas AV e ganha `mfd_votada` e `cf_votada`. As notas em `notas` não mudam (RF70, RF104) |
| `061_facturacao_dados_fiscais.sql` | Facturação electrónica, entrega 1: `escolas.facturacao_electronica` (interruptor do módulo, desligado por omissão); `fiscal_escolas` (NIF, nome e morada fiscais, regime de IVA, código de actividade, adesão à AGT, modo e ambiente; uma por escola) e `fiscal_estabelecimentos` (nome, morada, código da AGT; não se apagam, deixam de estar activos), com chave `(escola_id, id)` e RLS (RF106) |
| `062_rubricas_operacao_iva.sql` | Facturação electrónica, entrega 2: `rubricas.tipo_operacao` (código da AGT: SE, TB, STP, SHS, SG) e `rubricas.tratamento_iva` (`isento_ensino`, `isento_livros`, `isento_transporte`, `taxa_normal`), os dois ou nenhum e cada isenção só na sua operação; `rubricas.facturada_em`, que a emissão vai escrever e que a base recusa sem os outros dois; a partir daí um gatilho impede mudar o nome. As rubricas que já existem ficam por confirmar (RF107) |
| `063_facturacao_series.sql` | Facturação electrónica, entrega 4: `fiscal_series` (tipo, ano, estabelecimento, contingência ou formação, código, primeiro, último e próximo número, estado A/U/F, momento do último número, NIF e ambiente com que foi pedida, resposta da AGT). O número dá-se com a linha bloqueada, na transacção que grava o documento. Uma só série por fechar para cada uso; o mesmo código não entra duas vezes com o mesmo NIF, nem em escolas diferentes. Um gatilho só deixa avançar um número de cada vez e recusa mudar o que foi autorizado, reabrir ou apagar. Chave `(escola_id, id)` e RLS |
| `064_facturacao_documentos.sql` | Facturação electrónica, entrega 5: `fiscal_documentos` (o documento tal como saiu, com o emissor e o cliente copiados, os totais, o estado e o pagamento que o criou), `fiscal_linhas` (uma por cobrança, preços com seis e dez casas) e `fiscal_clientes` (o NIF com que um encarregado foi facturado; só aceita inserções até à 069); `fiscal_por_facturar` (os pagamentos que ficaram sem factura e porquê: multa ou mês adiantado; só aceita inserções). Únicos: a sequência em cada série, uma factura que conte por pagamento, um só substituto para cada rejeitado. Não se apagam. Chave `(escola_id, id)` e RLS (RF108) |
| `065_facturacao_integridade.sql` | Facturação electrónica, entrega 6: em `fiscal_documentos`, `resumo` (SHA-256 do documento e das linhas) e `resumo_anterior` (o do documento anterior da série). Gatilhos: um documento emitido e as suas linhas não mudam, não se apagam e não ganham linhas; só o estado avança, pelas transições do domínio; no fim da transacção, um documento sem resumo, sem linhas ou que não continue o anterior é recusado. `fiscal_verificacoes` guarda o resultado de cada verificação (só aceita inserções; chave `(escola_id, id)` e RLS). `fiscal_por_facturar` aceita o motivo `emissao_parada` (RF109) |
| `066_facturacao_assinatura.sql` | Facturação electrónica, entrega 7: `fiscal_chaves` (a chave privada da escola cifrada com AES-256-GCM e a chave dessa cifra cifrada para o cofre; a pública, a impressão digital, o NIF, o ambiente, o início e o fim; uma em vigor por escola, NIF e ambiente; não muda nem se apaga, só termina; chave `(escola_id, id)` e RLS). Em `fiscal_documentos`, `versao_programa` (entra no resumo) e `chave_id`, `assinatura` e `assinado_em` (fora do resumo): escrevem-se uma vez, ao passar a `por_enviar`, e só outra vez se o documento estiver parado e a chave tiver sido trocada (RF110) |
| `067_facturacao_envios.sql` | Facturação electrónica, entrega 8: `fiscal_envios` (cada pedido à AGT, de um só NIF, com o corpo tal como seguiu, a referência que ela deu, as tentativas, a hora da próxima e a reserva de quem o está a tratar), `fiscal_envio_documentos` (os documentos de cada envio e o que a AGT respondeu a cada um) e `fiscal_paragens` (porque é que os envios de uma escola pararam, e até quando). Gatilhos: o corpo e a referência não mudam, um envio terminado e uma resposta dada não se alteram, nada se apaga. Únicos: um envio por entregar por NIF, um documento num só envio por acabar e decidido uma só vez. Um documento `enviado` pode passar a `parado`, se a AGT recusar ou cancelar o pedido inteiro. RLS como nas outras |
| `068_facturacao_impressoes.sql` | Facturação electrónica, entrega 10: `fiscal_impressoes` (cada PDF de uma factura que se entregou: a ordem, o formato, quem e quando). A ordem 1 é o original e guarda também o que o papel mostra e a factura não tem (aluno, recibo, forma de pagamento, estabelecimento, programa), para a 2.ª via dizer o mesmo. Único `(documento_id, ordem)`: nunca há dois originais. Só aceita inserções; chave `(escola_id, id)` e RLS (RF112) |
| `069_facturacao_correccoes.sql` | Facturação electrónica, entrega 11, sem tabelas novas. Gatilhos: uma nota de crédito só entra sobre uma factura válida da mesma escola, NIF, ambiente e cliente, nunca soma mais do que ela, e a de anulação é do valor todo e única; um documento corrigido só entra no lugar de um rejeitado do mesmo tipo, pagamento e factura; uma factura só passa a `anulado` com a nota de crédito válida que a anula; o NIF de um cliente só se troca ou se tira enquanto a AGT tiver rejeitado tudo o que o levou. Índice dos rejeitados (RF113, RF114) |
| `070_facturacao_contingencia.sql` | Facturação electrónica, entrega 12. Em `fiscal_series`, `recuperacao` (série para o papel e os duplicados); passa a poder haver, para cada uso, uma série em utilização e outra por estrear. `fiscal_pedidos_series` (um por acabar de cada uso, com a recusa da AGT). `fiscal_comunicacao` (a última resposta e a última entrega) e `fiscal_contingencias` (início, fim e quem informou a AGT; uma aberta por escola, NIF e ambiente). Em `fiscal_documentos` e `fiscal_por_facturar`, `origem` (`M` papel, `D` duplicado), `origem_serie`, `origem_numero` e `origem_data`, com índice único: cada papel só entra uma vez. `fiscal_reposicoes` (numeradas), `fiscal_recuperados`, `fiscal_conferencias` e `fiscal_diferencas`. Motivos novos `sem_comunicacao` e `reposicao` em `fiscal_por_facturar`. RLS e chaves `(escola_id, id)` (RF115 a RF118) |

| `071_facturacao_regras_escolas.sql` | Facturação electrónica, regras das escolas, sem tabelas novas. Tipo `FA` (factura de adiantamento) nas séries, nos pedidos e nos documentos. Em `fiscal_escolas`, as respostas que ainda não estão confirmadas: `multa_iva`, `adiantados`, `cabinda_taxa_bens`, `cabinda_servicos`, `papel_data`, `recusa_comprador` e `restauracao_condicoes`. Em `rubricas`, o tratamento `taxa_restauracao`. Em `fiscal_documentos`, `adiantamento_documento_id` e `mes` (a factura de um mês adiantado e a nota que o abate) e `origem_autorizacao` (a da AGT, no papel); `emitido_por` fica vazio no que o enviador emite. Únicos: uma factura que conte por pagamento e tipo, uma por mês de cada adiantamento, um abate por mês. O gatilho das correcções aceita várias notas por factura e a de anulação pelo que falta. Em `fiscal_diferencas`, o motivo, a decisão e a prova de uma recusada (RF119) |

São aplicadas por ordem por `npm run migrar` (no Render, a cada publicação). Uma migração aplicada não se altera: as mudanças vão numa migração nova.

### Decisões de desenho
- **UUID** como chave primária: não revela quantos alunos há nem permite adivinhar ids.
- **`CHECK` em vez de `ENUM`:** acrescentar um valor (por exemplo, um novo turno) é só alterar uma restrição.
- **Configuração de avaliação na tabela `classes`:** escala, nota mínima, classe de exame, Iniciação qualitativa, 13.ª só de estágio, máximo de negativas e mínimo da negativa. Nada disto fica escrito no código.
- **Disciplinas-chave em `plano_disciplinas.chave`:** dependem da classe e do curso.
- **Uma linha por trimestre em `notas`:** permite publicar e corrigir cada trimestre em separado e registar quem lançou cada nota.
- **Publicação por turma e trimestre em `publicacoes`:** é a turma inteira que fica publicada, não cada nota.

---

## 3. Regras garantidas pela base de dados

| Regra | Mecanismo | Nome no esquema |
|---|---|---|
| RNF01 Isolamento entre escolas | Chaves estrangeiras compostas `(escola_id, …)` em todas as ligações | — |
| Matrícula no mesmo ano lectivo da turma | Chave estrangeira `(escola_id, turma_id, ano_lectivo_id)` | — |
| RN05 Notas entre 0 e 20 | `CHECK` | `notas_mac_check`, `notas_ac1_check` … `notas_ac5_check`, `notas_npp_check`, `notas_npt_check` |
| Pesos das AC: 5 inteiros ≥ 0 que somam 100 | `CHECK` | `classes_pesos_ac_check` |
| Votos do conselho só com a acta aberta | Trigger | `votos_conselho_aberto` |
| Um voto por aluno e disciplina; 1 a 20 valores | `UNIQUE`, `CHECK` | `votos_conselho_matricula_id_disciplina_id_key`, `votos_conselho_valores_check` |
| RN06 Uma matrícula activa por ano | Índice único parcial | `matriculas_uma_activa` |
| RN11 13.ª só no técnico-profissional e só de estágio | `CHECK` | `classe_13_tecnica` |
| RF10 Um ano lectivo activo por escola | Índice único parcial | `anos_lectivos_um_activo` |
| RF20 Um professor por disciplina e turma | Chave primária `(turma_id, disciplina_id)` | — |
| RF35 Sem faltas repetidas | `UNIQUE (matricula_id, disciplina_id, data)` | — |
| RF36 Falta justificada tem motivo e autor | `CHECK` | `faltas_check` |
| RF23 Mudar de turma e anular exigem motivo | `CHECK` | `matricula_historico_check` |
| RF53 Professor ou sala ocupados duas vezes no mesmo tempo | Índices únicos | `aulas_professor_sem_conflito`, `aulas_sala_sem_conflito` |
| RF58 A mesma propina não se gera duas vezes | Índice único parcial | `cobrancas_propina_unica` |
| RF60 Número do recibo único por escola e ano | `UNIQUE` | `pagamentos_escola_id_ano_numero_key` |
| RF61 Cobranças e pagamentos não se apagam; anulação com motivo | Triggers e `CHECK` | `cobrancas_sem_delete`, `pagamentos_sem_delete` |
| RF64 Falta vermelha com ocorrência e nunca justificada | `CHECK` | `faltas_disciplinar_com_ocorrencia`, `faltas_disciplinar_nao_justificada` |
| RF25 MT calculada | Coluna gerada `mt` | — |
| RF43 Curso concluído com estágio e TFC ≥ 10 | Coluna gerada `curso_concluido` | — |
| RNF04 Notas, exames, matrículas e faltas não se apagam | Trigger `BEFORE DELETE` | `*_sem_delete` |
| RNF04 Auditoria só aceita inserções | Trigger `BEFORE UPDATE OR DELETE` | `auditoria_so_insercao` |
| Email único sem distinguir maiúsculas | Índice único em `lower(email)` | `utilizadores_email_unico` |

**Ficam no serviço**, porque dependem do contexto do pedido ou de várias linhas:
- A capacidade da turma (RN07): `SELECT … FOR UPDATE` na turma, dentro da transacção da matrícula.
- A escala de cada classe (0–10 ou 0–20) no lançamento de notas.
- O trimestre aberto e a publicação.
- O professor atribuído (RN08).
- Os trimestres sem sobreposição.

> **Armadilha encontrada pelos testes:** num `CHECK`, um resultado `NULL` conta como verdadeiro. A primeira versão de `CHECK (length(motivo) >= 3)` aceitava um motivo vazio (`NULL`). A versão final usa `coalesce(length(motivo), 0) >= 3`.

---

## 4. Cálculo das notas (vista `v_resultados_disciplina`)

| Valor | Fórmula em SQL | Arredonda? |
|---|---|---|
| MAC | `mac_ponderada(ARRAY[ac1..ac5], classes.pesos_ac)` ao gravar; `numeric` sem escala fixa (migração 010) | Não |
| MT | coluna gerada `CASE WHEN so_mac THEN mac ELSE (mac + npp + npt) / 3 END` (migração 015; `so_mac` = 3.º trimestre de classe de exame do ensino geral, preenchida por um *trigger*; no técnico, CP1 e CP2 vão em `npp` e `npt`) | Não |
| MFD / MF / CAP | `soma / 9`, com soma = Σ (`3 × mac` se `so_mac`, senão `mac + npp + npt`), só com os 3 trimestres completos | Não |
| CF (classes de exame) | `(0,4 × soma + 5,4 × exame) / 9` | Não |
| Nota calculada | `round(MFD)` nas classes normais; `round(CF)` nas classes de exame | Sim, à unidade (9,5 → 10) |
| Nota final | nota calculada; com voto do conselho, a mesma fórmula com as AV ajustadas pelo voto (`v_notas_votadas`; as de `notas` não mudam). Votos anteriores à migração 060, sem ajuste: nota calculada + valores (NULL se não houver nota calculada) | Não (já é inteira) |

A MFD e a CF são calculadas a partir da **soma** das notas, com uma só divisão no fim, para não acumular arredondamentos intermédios. A decisão de transição (RN13–RN17) é feita no domínio (`src/dominio/avaliacao/RegraTransicao.js`) com as notas finais da vista.

---

## 5. Dados de teste (seed)

São dados **fictícios**, com a mesma palavra-passe para todos os utilizadores (`Teste#2026` por omissão). O seed recusa correr em produção e numa base de dados que já tenha escolas.

| Escola | Classes e turmas | Utilizadores |
|---|---|---|
| Complexo Escolar Fictício n.º 101 (Luanda, Viana) | Iniciação A, 6.ª A (exame, 0–10), 7.ª A (0–20), 9.ª A (exame) | director@lda101.test (entra com 1011), secretaria@lda101.test (1014), lurdes@… (1015), adao@… (1016 ou 923 100 102); aluno **Hélder Cassoma** (7.ª A), que entra com o n.º de processo `LDA-101-0008` |
| Instituto Médio Técnico Fictício do Huambo | 10.ª A, 12.ª A (exame) e 13.ª A (estágio), curso Técnico de Informática | director@hbo201.test, secretaria@…, coordenador@…, rui@…, marta@… |
| — | — | admin@plataforma.test (administrador da plataforma) |

Cada aluno representa um caso de teste:

| Turma | Caso | Resultado esperado |
|---|---|---|
| 7.ª e 10.ª | Todas positivas | Transita |
| 7.ª e 10.ª | Duas negativas (9 e 8) fora das disciplinas-chave | Transita |
| 7.ª e 10.ª | Uma negativa de 7 | Não transita |
| 7.ª e 10.ª | Negativa de 9 numa disciplina-chave (MAT ou PROG) | Não transita |
| 7.ª e 10.ª | MFD 9,5 | Nota final 10, transita |
| 6.ª, 9.ª e 12.ª | MFD 12, exame 9 → CF 10,2 | 10, transita |
| 6.ª, 9.ª e 12.ª | Uma só CF negativa (9) | Não transita (classe de exame) |
| 6.ª, 9.ª e 12.ª | MFD 8, exame 12 → CF 10,4 | 10, transita |
| 6.ª, 9.ª e 12.ª | Sem nota de exame | Pendente |
| Iniciação | Avaliação descritiva | Sem notas numéricas |
| 13.ª | Estágio 15 e TFC 14 | Curso concluído |
| 13.ª | Estágio a decorrer | Curso por concluir |

Na escala 0–10 (6.ª classe), os valores são metade dos da tabela.

**Datas relativas a hoje.** O ano lectivo do seed não tem datas fixas: calcula-se a partir do dia em que o seed corre ([api/scripts/demonstracao/calendario-demo.js](../api/scripts/demonstracao/calendario-demo.js)). Assim os dados não envelhecem: o 1.º trimestre é o único aberto e contém sempre o dia de hoje.

| | Datas |
|---|---|
| 1.º trimestre (aberto) | Do dia 1 do mês de há dois meses até daqui a 30 dias |
| 2.º trimestre | Começa 15 dias depois do fim do 1.º e dura 90 dias |
| 3.º trimestre | Começa 10 dias depois do fim do 2.º e dura 90 dias |
| Ano lectivo | `AAAA/AAAA+1`, com o ano em que começa o 1.º trimestre (por exemplo, 2026/2027 em Dezembro de 2026) |
| Histórico da demonstração | Os dois anos lectivos anteriores |

As faltas, os estágios e o TFC do seed também usam datas deste calendário. Os testes usam o mesmo calendário (`CAL` e `mesLectivo` em `api/tests/integracao/contexto.js`), por isso passam em qualquer dia do ano.

---

## 6. Testes

Os testes usam o **PGlite**, um PostgreSQL 16 completo que corre dentro do Node. Não é preciso instalar nada, e os testes também correm no GitHub Actions.

```
✓ tests/unit/avaliacao.test.js    (8 testes)   regras de transição
✓ tests/bd/restricoes.test.js     (18 testes)  isolamento, matrículas, notas, estrutura, utilizadores, faltas, estágio, auditoria
✓ tests/bd/resultados.test.js     (5 testes)   vista de resultados e situação de cada aluno do seed
Tests  31 passed (31)
```

---

## 7. Como usar

```bash
cd api
npm install
cp .env.example .env          # preencher DATABASE_URL

# PostgreSQL local com Docker (opcional)
docker run -d --name pg-escola -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=gestao_escolar -p 5432:5432 postgres:16

npm run migrar                # cria as tabelas
npm run seed                  # dados fictícios (só em desenvolvimento)
npm test                      # 31 testes, sem precisar de servidor
```

**Em produção (Neon):**
1. Criar o projecto e a base de dados `gestao_escolar`.
2. Copiar a cadeia de ligação, que inclui `sslmode=require`, para `DATABASE_URL` no Render.
3. Correr `npm run migrar` uma vez.
4. Fazer cópias de segurança com `pg_dump` (semanalmente, RNF11) e testar a reposição.

---

## 8. Pendentes e melhorias opcionais
- [ ] Confirmar as condições actuais do plano gratuito do Neon (ou usar Supabase).
- [ ] Opcional: *Row-Level Security* do PostgreSQL como terceira barreira de isolamento entre escolas.
- [ ] Opcional: um utilizador da base de dados para a aplicação sem permissão de `DELETE`, e outro para as migrações.
