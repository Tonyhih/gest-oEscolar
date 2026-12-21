# 9. Teste de carga: fase 0 da arquitectura-alvo

**Estado:** concluído (2026-12-18) · Fase 0 do [plano de trabalho](08-arquitectura-alvo.md#6-plano-de-trabalho-quando-for-aprovado)

**Objectivo:** medir o sistema actual com a carga pedida (3000 professores a lançar notas ao mesmo tempo, em 50 escolas de 2000 alunos) e encontrar os pontos fracos antes de mudar a arquitectura.

**Resultado em resumo:** o sistema como estava **não aguentava** a carga: uma gravação de notas demorava 37 s (p95). A causa era uma única vista da base de dados que somava as notas de todas as escolas a cada pedido. Com duas correcções pequenas (uma migração e uma instrução SQL), a mesma carga cumpre todos os objectivos: gravar notas passou a **49 ms** (p95), abrir a grelha a **33 ms** e a pauta em PDF a **57 ms**, sem erros.

---

## 1. Como foi feito

**Só num sistema local, nunca na produção.** Uma base PostgreSQL 16 local com dados fictícios, a API a correr nesta máquina com o utilizador `pjschool_app` (o mesmo da produção) e o [k6](https://k6.io) a fazer de professores.

| Dados gerados ([api/carga/gerar-dados.sql](../api/carga/gerar-dados.sql)) | Quantidade |
|---|---|
| Escolas | 50 |
| Alunos (40 por turma, 50 turmas por escola) | 100 000 |
| Professores (60 por escola, 5 turmas × 2 disciplinas cada) | 3 000 |
| Grelhas (turma × disciplina) | 30 000 |
| Notas já lançadas (1.º trimestre, 6 disciplinas) | 600 000 |

**Modelo de carga ([api/carga/notas.js](../api/carga/notas.js)):** 3000 professores, cada um a gravar uma grelha a cada ~30 s, dão **100 gravações por segundo** (`RITMO=100`). Cada gravação é um professor ao acaso que abre a grelha de uma das suas turmas (GET) e grava as 40 notas de uma vez (PUT), como o ecrã «Lançar notas». Em paralelo, os directores pedem 2 pautas em PDF por segundo. O ritmo é de chegada (*arrival rate*): se o servidor atrasar, os pedidos não abrandam, acumulam-se, como no fim do trimestre.

**Máquina:** 4 núcleos, partilhados pelo k6, pela API (Node) e pelo PostgreSQL. Não há rede nem TLS entre a API e a base de dados. Os números servem para comparar versões e encontrar gargalos, não para prometer a capacidade da produção (ver secção 5).

---

## 2. Resultados

Objectivos (SLO) do documento 08: gravar p95 < 300 ms, abrir p95 < 500 ms, PDF p95 < 5 s, erros < 0,1 %.

| Versão | Ritmo pedido | Ritmo servido | Gravar notas p95 | Abrir grelha p95 | Pauta PDF p95 | Erros | SLO |
|---|---|---|---|---|---|---|---|
| Antes (código actual) | 100/s | 36/s | 37,3 s | 27,2 s | 34,4 s | 0 % | ❌ |
| + vista corrigida (migração 024) | 100/s | 72/s | 8,2 s | 5,7 s | 7,4 s | 0 % | ❌ |
| + grelha gravada numa só instrução | 100/s | 95/s (todos) | **49 ms** | **33 ms** | **57 ms** | 0 % | ✅ |
| Igual, a subir até ao limite | 130/s | 120/s | 887 ms | 615 ms | 804 ms | 0 % | ❌ (gravar) |
| Igual | 160/s, 250/s, 500/s | 116–141/s | 6,5–7,6 s | 4,6–5,7 s | 5,9–6,9 s | 0 % | ❌ |

**Capacidade medida:** cerca de **120 gravações por segundo** nesta máquina (4 núcleos partilhados), ou seja, 1,2 vezes a carga pedida de 3000 professores. Acima disso a máquina fica sem CPU e os tempos sobem para segundos, mas não há erros: os pedidos esperam. Com 20 ligações à base de dados em vez de 10, a 130/s o p95 de gravar desce de 887 para 584 ms; o limite é a CPU, não o número de ligações.

Teste de fumo antes de tudo (20 professores, sem pressão): gravar p95 175 ms, abrir 118 ms, PDF 162 ms.

---

## 3. Pontos fracos encontrados e corrigidos

### 3.1 A vista de resultados somava as notas de todas as escolas (crítico)

A vista `v_resultados_disciplina` (MFD, CF, nota final) agrupava **toda** a tabela de notas e só depois filtrava pela turma ou pelo aluno. Com 600 000 notas, cada pedido que a usava lia a tabela de notas e as 100 000 matrículas inteiras. O `pg_stat_statements` mostrou que a grelha de notas sozinha era 94 % do tempo da base de dados.

**Correcção (migração [024](../api/migrations/024_resultados_por_matricula.sql)):** a vista passa a partir da matrícula e soma só as notas dessa matrícula (com o índice que já existia). Tem as mesmas colunas, as mesmas linhas e as mesmas contas: comparado linha a linha na base de carga, 695 240 linhas e 0 diferenças. Um índice novo, `matriculas (turma_id)`, cobre as matrículas que não estão activas (o índice anterior só tinha as activas). As consultas que usam a vista passaram a dizer a turma, para o PostgreSQL ler só essas linhas:

| Consulta (uma turma de 40 alunos, ou uma escola) | Antes | Depois |
|---|---|---|
| Grelha de notas (abrir e depois de gravar) | 60 ms | 1,7 ms |
| Pauta da turma (PDF e ecrã) | 1 286 ms | 1,0 ms |
| Conselho de notas, por disciplina | 39 ms | 1,3 ms |
| Conselho de notas, mapa da turma | 66 ms | 1,6 ms |
| Resultados de um aluno (portal, documentos) | 0,24 ms | 0,14 ms |
| Painel da direcção (transição, ano inteiro da escola) | 1 990 ms | 74 ms |

**Regra para o código novo:** consultar `v_resultados_disciplina` **sempre** com `turma_id` ou `matricula_id` fixos. Sem filtro, a vista calcula os resultados de todas as matrículas (de todas as escolas). Na fase 1, o `RepositorioBase` e a RLS tornam isto automático.

### 3.2 Gravar uma grelha eram 40 instruções seguidas

Depois da vista, o maior custo (64 % do tempo da base de dados) eram os 40 `INSERT … ON CONFLICT` de cada gravação, um por aluno, cada um com a sua ida e volta à base de dados.

**Correcção ([services/notas.js](../api/src/services/notas.js)):** uma só instrução `INSERT … SELECT FROM unnest(...)` para a grelha inteira, com as mesmas regras (MAC calculado, MAC antigo mantido sem AC, auditoria). Se a mesma matrícula vier repetida no pedido, fica a última linha, como antes. Há um teste novo para isso. Na produção, com a base de dados noutro centro de dados (Neon), cada ida e volta custa alguns milissegundos, por isso o ganho ali deve ser ainda maior.

---

## 4. Pontos fracos que ficam (por ordem de prioridade)

| # | Ponto fraco | Efeito | Proposta | Fase |
|---|---|---|---|---|
| 1 | Margem de só 1,2× sobre a carga pedida, numa máquina de 4 núcleos | O pico do fim do trimestre (estimado em 10×) não cabe numa só máquina | Os patamares do documento 08 (D3): mais CPU, 2 instâncias da API e base de dados maior, medidos com este teste antes de cada passo | 5+ |
| 2 | ~~Os PDF correm na mesma linha de execução do Node~~ | Muitos PDF ao mesmo tempo atrasam as gravações | Feito na fase 3: *worker threads*, fila limitada e ligação devolvida durante a espera (secção 9) | ✅ |
| 3 | ~~O tamanho do *pool* de ligações está fixo em 10~~ | Com mais CPU, 10 ligações podem passar a ser o limite | Feito na fase 1: `BD_POOL_MAX` | ✅ |
| 4 | Cada gravação guarda as 40 linhas completas na auditoria | 4 % do tempo hoje; cresce com a tabela | Manter (é a prova de quem lançou o quê); partir a auditoria por ano lectivo | 3 |
| 5 | A vista sem filtro ficou mais lenta (ver 3.1) | Uma consulta nova sem turma seria lenta | Regra acima; a fase 1 trouxe o `RepositorioBase` e as consultas à vista passaram a filtrar a turma dentro de uma CTE | ✅ |

**Ainda não medido** (fica para os próximos testes): a "volta da rede" (500 telemóveis a enviar a fila sem internet ao mesmo tempo), as métricas por escola (*noisy neighbour*) e os boletins em PDF.

---

## 5. O que estes números não dizem

- A produção actual (Render e Neon nos planos gratuitos) tem muito menos CPU do que esta máquina e uma base de dados noutra rede. A capacidade real da produção é **menor** do que 120 gravações por segundo e só se sabe medindo num ambiente igual ao da produção (uma cópia, nunca a produção com dados reais).
- O k6, a API e o PostgreSQL disputaram os mesmos 4 núcleos; separados, cada um teria mais CPU.
- A base de carga tem só o 1.º trimestre; com os três trimestres e vários anos lectivos as tabelas são maiores. As consultas corrigidas usam índices por matrícula e por turma, por isso não dependem do tamanho total.

---

## 6. Como repetir

Precisa de PostgreSQL 16 e do k6 (gratuito). **Nunca apontar estes scripts à produção:** os dois primeiros recusam uma base cujo nome não contenha «carga».

```bash
createdb carga
```

```bash
cd api && DATABASE_URL=postgres://…/carga npm run migrar:producao
```

```bash
psql postgres://…/carga -v escolas=50 -v hash="'$(node -e "console.log(require('bcrypt').hashSync('x', 4))")'" -f carga/gerar-dados.sql
```

```bash
DATABASE_URL=postgres://…/carga JWT_SECRET=… node carga/preparar-tokens.js /tmp/carga-dados.json
```

```bash
DATABASE_URL=postgres://…/carga JWT_SECRET=… npm start
```

```bash
K6_NO_USAGE_REPORT=true k6 run -e DADOS=/tmp/carga-dados.json -e RITMO=100 -e PDFS=120 -e DURACAO=3m carga/notas.js
```

O `JWT_SECRET` é um valor aleatório só desta máquina; a API e o `preparar-tokens.js` usam o mesmo.
```

`RITMO` é o número de gravações por segundo (100 = 3000 professores) e `PDFS` o número de pautas em PDF por minuto. O k6 termina com erro se algum SLO falhar.

---

## 7. Fase 1: o custo da RLS

**Pergunta:** a RLS (doc 08, D1) torna o lançamento de notas mais lento? Repetiu-se o teste da secção 2 com a migração 025 e a API a mudar de escola em cada pedido. Mesma máquina, mesmos dados, `RITMO=100`.

| Versão | Ritmo pedido | Ritmo servido | Gravar p95 | Abrir p95 | PDF p95 | SLO |
|---|---|---|---|---|---|---|
| Primeira versão com RLS | 100/s | ~10/s | ~49 s | — | — | ❌ |
| + CTE na grelha, política com `(SELECT …)`, painel em duas consultas | 70/s | 70/s | 32 ms | — | — | ✅ |
| Igual | 85/s | 85/s | 59 ms | — | — | ✅ |
| Igual | 100/s | ~90/s | 3,2 s | — | — | ❌ |
| **+ instruções preparadas (versão final)** | **100/s** | **95/s (todos)** | **27 ms** | **18 ms** | **41 ms** | ✅ |
| Versão final | 130/s | 120/s | 36 ms | 23 ms | 47 ms | ✅ |
| Versão final | 160/s | 147/s | 48 ms | 30 ms | 62 ms | ✅ |

**Resultado:** com RLS o sistema serve **pelo menos 147 gravações por segundo** dentro dos SLO, mais do que os ~120/s da fase 0 sem RLS, sem erros.

**O que foi encontrado e corrigido:**
1. **A grelha recalculava a vista por aluno.** Com a RLS o planeador deixou de levar o filtro da turma para dentro da vista e passou a executá-la 40 vezes por grelha (425 ms). A vista agora é filtrada numa CTE `MATERIALIZED` pela turma e disciplina e junta-se depois às matrículas (o mesmo no conselho de turma).
2. **A política era avaliada linha a linha.** `escola_id = escola_do_pedido()` chamava a função para cada linha; `escola_id = (SELECT escola_do_pedido())` calcula-a uma vez por consulta.
3. **O painel do director demorava minutos** porque o planeador errava as estimativas com a RLS. Passou a duas consultas simples (as linhas e os resultados finais da vista filtrados pelas turmas do ano), juntas em JavaScript.
4. **O planeamento custava mais do que a execução.** Com a RLS, planear a consulta da grelha passou de 1,6 ms para 1,75 ms e executá-la de 1,1 ms para 1,9 ms; a 100/s isso esgotava a CPU. As consultas mais frequentes passaram a instruções preparadas com nome (`consultaPreparada`): o PostgreSQL guarda o plano por ligação e o planeamento desce para 0,03 ms. O plano depende do papel, e o PostgreSQL volta a planear quando a ligação muda de papel.

Comparação feita para descartar outras causas: a mesma versão ligada como dono das tabelas (sem RLS) dava 68 ms a 100/s antes das instruções preparadas, e mudar de papel (`SET ROLE`) custa menos de 0,1 ms. Todas as rotas GET do director demoram o mesmo com e sem RLS (painel ~200 ms, acompanhamento ~280 ms, as restantes abaixo de 60 ms).

**Testes de isolamento:** [rls.test.js](../api/tests/integracao/rls.test.js) (PGlite) e [ligacao-postgres.test.js](../api/tests/bd/ligacao-postgres.test.js), que no CI correm num PostgreSQL 16 real com um dono sem super-utilizador, como o Neon.

---

## 8. Fase 2: notas e pautas em MVC

**Pergunta:** a passagem do módulo de notas para classes (doc 08, D2) custa desempenho? Mediu-se numa máquina diferente da das secções 2 e 7 (outra sessão, também com 4 núcleos, mas mais lenta), por isso compara-se a versão anterior (`main`, fase 1) com a nova **na mesma máquina e com os mesmos dados**.

| Medição | Fase 1 (`main`) | Fase 2 |
|---|---|---|
| Instruções SQL por pedido (`pg_stat_statements`, 30 s a 60/s) | as mesmas | as mesmas (mesmo número de chamadas de cada instrução) |
| CPU da API por iteração, 1 min a 80/s (3 corridas alternadas) | 5,27–5,61 ms | 5,40–6,10 ms |
| CPU do PostgreSQL por iteração (as mesmas corridas) | 10,5–11,5 ms | 10,6–12,5 ms |
| 100/s: gravar p95 / abrir p95 / PDF p95 | 32 / 22 / 49 ms | 42 / 29 / 51 ms |
| 130/s (perto do limite desta máquina, ~123/s servidos) | gravar p95 384 ms | gravar p95 1,48 s |

**Leitura:** as consultas são iguais. A CPU das duas versões sobrepõe-se de uma corrida para a outra (até ~5 % a mais na nova, dentro da variação entre corridas da mesma versão). Perto da saturação, pequenas diferenças de CPU dão grandes diferenças de latência, e a 130/s as duas versões ficam fora dos SLO nesta máquina. Abaixo do limite, os SLO cumprem-se com folga. A passagem para classes não mudou a capacidade de forma mensurável; a próxima subida de capacidade vem da fase 3 (PDF em *worker threads*) e dos patamares de infra-estrutura.

---

## 9. Fase 3: PDFs em *worker threads* e partição por ano lectivo

**Pergunta:** o SLO dos PDFs (doc 08, secção 4) cumpre-se? Isto é, um PDF nunca atrasa os outros pedidos, e 95 % dos PDFs ficam prontos em menos de 5 s.

**Como:** igual à secção 6, com uma diferença. A API correu presa a **um só núcleo** (`taskset -c 0`), como a VPS de produção (KVM 1, 1 vCPU), e o PostgreSQL correu nos outros núcleos, como o Neon. Os dados foram os mesmos: 50 escolas, 100 000 alunos e 600 000 notas, com as notas e as faltas já partidas por ano (migração 026). Cada corrida durou 1 a 2 minutos com 50 gravações por segundo (`RITMO=50`). `PDF_TRABALHADORES=0` gera os PDFs na thread principal, como antes da fase 3.

| Cenário (1 vCPU, 50 gravações/s) | Versão | Gravar p95 | Abrir p95 | PDF p95 | Erros |
|---|---|---|---|---|---|
| 10 pautas em PDF por segundo | antes (thread principal) | 32 ms | 20 ms | 35 ms | 0 |
| 10 pautas em PDF por segundo | **fase 3** | **19 ms** | **9 ms** | 39 ms | 0 |
| 10 visões únicas por segundo (PDF ~2× mais pesado) | antes | 69 ms | 47 ms | 87 ms | 0 |
| 10 visões únicas por segundo | **fase 3** | **27 ms** | **16 ms** | 120 ms | 0 |
| 30 visões únicas por segundo (mais do que 1 vCPU aguenta) | fase 3, primeira versão | 5,4 s | 5,4 s | 5,9 s | 0 |
| 30 visões únicas por segundo | **fase 3, versão final** | **20 ms** | **11 ms** | **3,4 s** (aceites) | 8 % de 503 (só PDFs) |

**Resultado:** o SLO dos PDFs cumpre-se. Com PDFs, as gravações ficam 2 a 3 vezes mais rápidas no p95 do que antes. Os PDFs ficam um pouco mais lentos (o trabalhador partilha o único núcleo), mas muito abaixo dos 5 s. Na sobrecarga, as notas não se atrasam. Os PDFs aceites ficam abaixo dos 5 s e os pedidos a mais recebem logo **503** com `Retry-After: 5`, em vez de esperar sem fim. O site mostra a mensagem «Estão a ser gerados muitos documentos. Tente de novo dentro de alguns segundos.».

**O que foi feito:**
1. **`PoolPdf`** ([api/src/pdf/PoolPdf.js](../api/src/pdf/PoolPdf.js)):
   - os PDFs são gerados em *worker threads* e os bytes voltam por transferência, sem segunda cópia;
   - por omissão há 1 trabalhador por núcleo livre, no máximo 2 (na VPS, 1);
   - a fila está limitada a 50 pedidos (`PDF_FILA_MAX`) e cada documento a 30 s (`PDF_TEMPO_MAX_MS`); um trabalhador preso ou que falhe é substituído;
   - os serviços importam de `pdf/gerador.js`, com as mesmas funções de antes, agora assíncronas.
2. **Prioridade baixa no trabalhador** (*nice* 10): com um só núcleo, o sistema operativo dá o processador primeiro à thread principal.
3. **A ligação à base de dados volta ao *pool* durante a espera** (`LigacaoBase.pausar`). Este foi o problema da linha «primeira versão» da tabela.
   - Cada pedido prende uma ligação do princípio ao fim (fase 1).
   - Com 30 PDFs por segundo, os pedidos à espera do trabalhador prendiam as 10 ligações, e as gravações esperavam por uma ligação livre. O processador estava a 52 % e não era o limite.
   - Agora o gerador devolve a ligação do pedido antes de entrar na fila. Na altura encontrava-a com `AsyncLocalStorage`; desde a Fase 3 (F3.2) quem pede o PDF passa-lhe a ligação (`geradorPdf(ligacao)`).
   - Dentro de uma transacção, `pausar` não faz nada.
4. **Partição por ano lectivo** (migração 026):
   - `notas` e `faltas` passaram a tabelas partidas por intervalo do campo `ano` (o primeiro ano da designação: 2026/2027 dá 2026);
   - há uma partição por ano (`notas_2026`, `faltas_2026`) e uma `*_outros` por omissão, para que nenhuma escrita falhe;
   - a matrícula guarda o ano, e a chave estrangeira `(escola_id, matricula_id, ano)` garante que cada nota e cada falta ficam no ano da sua matrícula;
   - a vista dos resultados liga `n.ano = m.ano`, por isso o PostgreSQL só lê a partição do ano da matrícula (poda em tempo de execução, verificada num teste com `EXPLAIN ANALYZE`);
   - a migração de 240 000 notas e 80 000 faltas demorou ~2,5 s num PostgreSQL 16 local; na produção as tabelas estão vazias;
   - cada publicação (`scripts/migrar.js`) cria as partições do ano anterior, do actual e dos dois seguintes que faltem.

**Testes:**
- [pool-pdf.test.js](../api/tests/unit/pool-pdf.test.js): fila, 503, tempo máximo, falhas, *event loop* livre e um documento real;
- [particao.test.js](../api/tests/integracao/particao.test.js): partições, anos certos, chave estrangeira, RLS de uma partição lida directamente, poda;
- [ligacao-postgres.test.js](../api/tests/bd/ligacao-postgres.test.js), num PostgreSQL 16 real: `pausar` liberta o cliente para outro pedido e mantém o contexto da escola.

**Como repetir a sobrecarga:** como na secção 6, com a API presa a um núcleo e `-e DOCUMENTO=visao -e PDFS=1800`. O limite de rotas caras (60 por utilizador em 10 minutos) chega para 1 minuto com os 50 directores da base de carga.

