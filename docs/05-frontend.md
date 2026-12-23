# Fase 5: Front-end (Vue 3)

**Projeto:** PJschool, sistema de gestão escolar (Angola, várias escolas)
**Estado:** proposta para aprovação
**Data:** 2026-11-08
**Código:** [web/src](../web/src)

---

## 1. O que está feito

- **SPA em Vue 3, Vite, Vue Router, Pinia e Bootstrap 5.3**, com 22 ecrãs (mais 6 separadores na configuração) cobrindo todos os requisitos.
- **30 testes unitários** (Vitest): cliente HTTP, guardas de rota, formatação, rascunho das notas, importação e realce da pesquisa.
- **Teste no browser** (`web/e2e/fluxos.cjs`, Playwright) com **63 passos** reais: secretaria (incluindo os separadores da ficha do aluno, a pesquisa rápida, o código de acesso na matrícula e na ficha, os pedidos de acesso e as folhas da turma), professores, director de turma, director, os dois subdirectores, o lançamento de notas numa turma de 40 alunos, coordenação, administrador da plataforma, encarregada de educação (activa a conta com o telemóvel e o código, recupera a palavra-passe sozinha e entra pelo telemóvel), pedido de acesso na página pública, uma professora num telemóvel de 360 px (incluindo o menu em ecrã inteiro) e a página de entrada no telemóvel. Todos passam, sem erros na consola (além dos 401, 403 e 409 provocados de propósito).
- **Aparelhos** (`web/e2e/aparelhos.cjs`, Playwright, na CI antes dos fluxos): nenhuma página com scroll horizontal de 320 a 1440 px (páginas públicas, director, professor e secretaria); um browser antigo simulado abre as páginas com os polyfills; com a rede lenta aparecem os dados guardados e «Actualizar» refaz a página sem a recarregar; dois aparelhos a gravar as faltas da mesma aula recebem o aviso de conflito; e, num browser sem gap em flex (simulado), nenhum botão ou etiqueta fica colado ou fora do sítio.
- **Primeira página leve:** cada ecrã é carregado só quando é aberto.
- **Pesquisa rápida de alunos** no topo do menu, em todas as páginas, para a direcção, os subdirectores, a secretaria e a coordenação: escreve-se o nome ou o n.º de processo (sem ligar a acentos nem maiúsculas: «conceicao» encontra «Conceição»), as setas escolhem e Enter abre a ficha. Atalho «/» ou Ctrl+K; no telemóvel, a lupa na barra de cima. Mostra até 6 alunos com a turma; «Ver os N resultados» abre a lista completa.
- **Ficha do aluno em separadores:** cabeçalho com o processo, a turma actual, a idade e o encarregado principal (com o telefone); separadores **Dados** (dados pessoais e encarregados), **Matrículas** (matrículas, confirmação noutro ano e histórico escolar), **Documentos** (termo, declarações e certificados) e **Pagamentos** (propinas e recibos, com o aviso «em dívida» no separador). O separador escolhido fica no endereço (`?separador=`); as setas do teclado mudam de separador. O professor (director de turma) vê só Dados e Matrículas. Capturas em [docs/capturas/ficha-aluno](capturas/ficha-aluno).
- **Contas dos encarregados:** a conta fica activa quando a escola gera as credenciais (telemóvel e um código como palavra-passe); o QR e o WhatsApp abrem o ecrã de entrada em `#/entrar?perfil=encarregado&u=…` e a pessoa entra directamente; quando muda a palavra-passe no perfil, `TrocarPalavraPasseView` mostra o código de recuperação. Páginas públicas `#/recuperar`, `#/pedir-acesso` e `#/activar` (só para os QR das folhas antigas), na moldura `PaginaPublica`; no ecrã de entrada, o perfil Encarregado pede «Telemóvel ou email» e mostra as três ligações. O `CartaoAcesso` (código, WhatsApp, folha com QR e cópia da mensagem) aparece na matrícula, na ficha do aluno e nos pedidos de acesso; o `FolhasAcesso` imprime as folhas (duas por A4) só com `@media print`; o `AcessosTurma` mostra o estado na turma. O QR é gerado no browser (`qrcode`, carregado só quando é preciso). O convite para instalar a aplicação usa o `beforeinstallprompt` (com passos para Android e iPhone quando o navegador não o oferece). Capturas em [docs/capturas/acesso-encarregados](capturas/acesso-encarregados).
- **Portal do encarregado e do aluno com páginas no menu** (`#/portal` é o Início, um dashboard com gráficos e o ranking; `#/portal/notas`, `/faltas`, `/propinas`, `/provas`, `/quadro-honra`, `/avisos` e `/escola`). `PortalView` é a moldura (escolha do educando e cabeçalho do aluno) e as páginas estão em `views/portal/`; os dados ficam em `stores/portal.js` (o educando escolhido vale para todas as páginas e o menu esconde as Propinas e conta os avisos por ler). Os gráficos (SVG, com dica ao passar o rato ou com o teclado) estão em `components/portal/`. As ligações antigas `?separador=` abrem a página nova. As contas (médias, propinas, faltas por mês, notas do último trimestre, avisos agrupados) estão em `util/portal.js`, com testes. Capturas em [docs/capturas/portal-encarregado](capturas/portal-encarregado).
- **Email:** páginas públicas `#/esqueci-palavra-passe` (pede a ligação), `#/repor-palavra-passe?codigo=` (escolhe a palavra-passe nova) e `#/confirmar-email?codigo=` (confirma ao abrir; `meta.sempre`, abre com ou sem sessão), na moldura `PaginaPublica`. No ecrã de entrada, a equipa vê «Esqueci a palavra-passe» e o encarregado «Perdi também o código»; o Perfil mostra o estado do email e o botão «Enviar ligação de confirmação». Testes em `tests/email.test.js`.
- **Portal do aluno:** no ecrã de entrada, a opção «Aluno» pede o «N.º de processo ou email» e mostra «Primeiro acesso», «Ainda não tenho a folha» e «Esqueci a palavra-passe»; o QR da folha abre `#/entrar?perfil=aluno&u=<n.º de processo>` e `#/recuperar?quem=aluno` usa o n.º de processo. O portal trata o aluno por «tu» («As minhas notas», «Fala com o teu director de turma»). Resumo com o aviso de faltas perto do limite, **«Quanto preciso?»** (as disciplinas em perigo primeiro) e **«Próximas provas»**; Notas com a coluna «Preciso», o **boletim em PDF** do trimestre escolhido e **«A minha evolução»** (gráfico SVG da média geral por trimestre e ▲▼ por disciplina). As contas estão em `util/portal.js`, com testes. Na ficha do aluno, «Código de acesso do aluno» (`CartaoAcessoAluno`); na turma, «Folhas de acesso dos alunos»; em «Lançar notas», as **datas das provas** (`DatasProvas`); nos dados da escola, «Mostrar as propinas ao aluno». Capturas em [docs/capturas/portal-aluno](capturas/portal-aluno).

### Ecrãs por perfil

| Perfil | Ecrãs |
|---|---|
| Administração da plataforma | Escolas (registar, activar/desactivar, criar a conta do director) |
| Director(a) | Painel, acompanhamento da escola (como o subdirector pedagógico), pedidos de documentos, relatório do mês e lista de devedores em PDF, configuração (ano lectivo e trimestres, classes e regras de avaliação, cursos, disciplinas, planos curriculares, carga horária (`CargaHoraria.vue`: horas por semana de cada disciplina do plano, com o total), dados da escola e limite de faltas para o aviso), utilizadores (utilizador PJ e palavra-passe gerados, lista de acessos em PDF, **lista da equipa em Excel** — `util/listaUtilizadores.js`: modelo .xlsx, leitura de .xlsx/CSV com as colunas pelo título, pré-visualização, `POST /utilizadores/importar` e uma folha de acesso por pessoa), acesso mestre às notas (`MestreView`, interruptor guardado em `sessionStorage`; a grelha `NotasView` tem a barra «Mini-pauta em Excel» — componente `MiniPautaExcel.vue`, partilhado com «Lançar notas»), turmas (com os interruptores «Quem pode criar turmas» para os subdirectores) e **Distribuição** (`DistribuicaoView`, `#/distribuicao?turma=`: turmas × disciplinas com a carga horária e o professor, gravação por turma, carga por professor), pautas, publicação, correcção de notas, faltas e anulação de faltas vermelhas, pagamentos (preçário, gerar propinas, anular recibos e cobranças), auditoria |
| Secretaria | Matrículas (ficha de aluno novo, importação de listas, lista do ano), alunos (ficha, encarregados, contas do portal, histórico escolar, termo, declarações, certificados), pagamentos (receber e emitir recibo, dívidas com o encarregado e o telefone, lista de devedores e relatório do mês em PDF), pedidos de documentos, estágios, exames |
| Subdirector(a) pedagógico(a) | Início próprio (lançamento, aproveitamento e risco do trimestre), **Acompanhamento** (`#/acompanhamento?separador=lancamento\|aproveitamento\|risco&trimestre=&classe=&vista=turma\|professor`), «Mapa geral» na página da turma (`#/turmas/:id/mapa-geral`), painel, início da escola (sem propinas), turmas (criar só com a autorização do director), director de turma, Distribuição, pautas, publicação e correcção de notas, conselho de notas (reabrir), resumo e anulação de faltas, configuração académica (ano lectivo e trimestres, classes, cursos, disciplinas, planos, carga horária), estágios e TFC, consulta das fichas dos alunos. Não cria contas, não activa o ano lectivo nem vê a auditoria |
| Subdirector(a) administrativo(a) | Início próprio (receita do mês, maiores devedores, pedidos de documentos), **Documentos** (`#/pedidos-documentos?estado=`; `?novo=1` abre o formulário), dívidas com o encarregado, WhatsApp e PDF, relatório do mês em PDF (`#/pagamentos?separador=relatorio`), início da escola com as propinas, matrículas, fichas dos alunos e encarregados, documentos, pagamentos completos (preçário, gerar cobranças, anular), dados da escola, turmas (criar e editar), estágios. Consulta as pautas como a secretaria, mas não lança, publica nem corrige notas. Não cria contas, não activa o ano lectivo nem vê a auditoria |
| Coordenação | Cursos, disciplinas, planos curriculares, carga horária, Distribuição (só as turmas dos cursos que coordena), pautas, estágios e TFC (notas) |
| Professor(a) | **O que falta lançar** no Início (por disciplina e turma: alunos sem MT, barra de progresso e o prazo — «Fecha daqui a N dias», amarelo a 7 dias, vermelho no último; as notas guardadas só no aparelho aparecem primeiro como «Por enviar»), **Lançar notas** (página própria no menu e no acesso rápido: filtro com classe, turma, disciplina e trimestre; uma grelha simples com AV1–AV5, MAC, NPP, NPT e MT, com só o primeiro e o último nome de cada aluno (o nome completo aparece ao passar o rato e no mapa geral); Enter ou ↓ passa ao aluno seguinte na mesma coluna e, no fim da coluna, à coluna seguinte; Ctrl+S grava; só as linhas alteradas são enviadas; barra de progresso com os alunos que já têm MT; sem PDF. **Colar:** uma coluna copiada (uma nota por linha) preenche os alunos seguintes; várias colunas de uma folha de cálculo (separadas por tabulações) preenchem as colunas seguintes. **Mini-pauta em Excel** (`util/miniPautaExcel.js`, tudo no browser): «Descarregar modelo» gera um .xlsx com o cabeçalho da mini-pauta (escola, disciplina, turma, trimestre, ano lectivo, professor), um aluno por linha (n.º e nome; sem o n.º de processo), as colunas do trimestre (AV1–AV5, NPP e NPT ou CP1 e CP2, PF nas classes de exame), as notas que estão na grelha, as fórmulas de MAC (média ou média ponderada pelos pesos da classe) e MT, a validação de 0 à escala e as negativas a vermelho; «Carregar do Excel» lê o .xlsx (ou CSV) preenchido, recusa um ficheiro de outra disciplina, turma ou trimestre, encontra cada aluno pelo nome (com dois alunos com o mesmo nome, desempata o n.º da linha; um ficheiro antigo com o n.º de processo também serve) e põe as notas na grelha por gravar (as células vazias não apagam notas; as colunas fechadas ficam de fora; os alunos que não são da turma são indicados); o professor revê e grava. **Sem rede:** o que ainda não foi gravado fica guardado neste aparelho (`localStorage`, só ids de matrícula e valores, por utilizador, apagado ao gravar ou ao fim de 30 dias); se a gravação falhar por falta de rede, volta a tentar quando a rede voltar e a cada 20 segundos; ao reabrir a grelha, as notas guardadas são repostas, excepto as que entretanto mudaram noutro aparelho), início próprio (cartão com nome, n.º de agente e totais; acesso rápido a Lançar notas, Presenças, Mapa geral, Conselho de notas e Perfil; um cartão por disciplina e turma com «Lançar notas» e «Faltas»; turmas que dirige), perfil (dados da conta, ficha de professor, alterar palavra-passe), mapa geral por passos guardados no endereço (`?turma=&vista=final|trimestral|unica&trimestre=&disciplina=`): primeiro a turma em cartões (escolhida logo se for só uma), depois três botões — **Visão única** (todas as disciplinas do professor numa só tabela: T1, T2, T3 — a MT de cada trimestre — e a nota final MFD/MF/CF arredondada, negativas a vermelho, média da turma e PDF em A4 deitado; no telemóvel, uma disciplina de cada vez), **Mapa geral** (mini-pauta final de cada disciplina: MAC, CPP — a prova do professor, NPP — e MT de cada trimestre, CF (MF no técnico, arredondada à unidade), ou CAP, PF e CF arredondada nas classes de exame, e a situação de cada aluno — **Apto** ou **N/Apto** (contagem de aptos, não aptos e incompletas); não há coluna «Final» à parte, com o nome completo) e **Mapas trimestrais** (escolhe o 1.º, 2.º ou 3.º trimestre, cada um marcado aberto, fechado ou publicado; MAC, NPP, NPT e MT) —; o mapa abre num ecrã próprio com «← Voltar» e o título «7.ª A – Tarde · 3.º trimestre», uma disciplina de cada vez (separadores com as setas do teclado), contagem de positivas, negativas e incompletas, média da turma e **Imprimir PDF** (mini-pauta final ou trimestral); no telemóvel a tabela cabe no ecrã: na mini-pauta final vê-se um grupo de colunas de cada vez (1.º T, 2.º T, 3.º T ou Final) e a situação fica só com o ponto de cor, as minhas turmas, lançamento de notas numa só grelha por trimestre, aberta pelo botão «Lançar notas» da turma (avaliação contínua AV1–AV5 com o MAC calculado, prova do professor NPP, prova trimestral NPT e a MT) e exames, faltas por aula e faltas vermelhas, avaliação descritiva na Iniciação, mini-pauta em PDF |
| Director(a) de turma | Além do professor: no Início, um cartão por turma que dirige com o estado do trimestre, as faltas por justificar e os alunos em risco; menu **«Direcção de turma»** com uma turma de cada vez (escolhida logo se for só uma) e separadores guardados no endereço (`?turma=&separador=&trimestre=`): **Resumo** (notas por lançar, faltas por justificar e alunos em risco; o lançamento do trimestre por disciplina, com o professor e uma barra de progresso, e «Publicar» só com tudo lançado; alunos em risco com o motivo), **Notas** (média e % de positivas por disciplina nos 3 trimestres, com ▲▼ face ao anterior), **Faltas** (justificar no próprio painel, com o motivo; vermelhas e justificadas), **Alunos** (encarregados com o telefone, WhatsApp, estado no portal e «Enviar código do portal»; folhas de acesso; lista da reunião de pais em PDF) e **Conselho**; pautas, publicação do trimestre, conselho de notas (pauta geral com votos, mini-pautas, acta e relatório), resumo de faltas, justificação de faltas, fichas dos alunos da turma |
| Encarregado(a) e aluno(a) | Portal com menu: Início (dashboard com a média por trimestre, as notas por disciplina, as faltas por mês, as propinas do ano e o ranking da turma com a posição do próprio aluno), Notas, Faltas, Propinas, Provas, Quadro de honra, Avisos e Contactos: notas publicadas com médias e negativas, situação no fim do ano, propinas (em atraso, a próxima, como pagar) e recibos, faltas dia a dia (incluindo as vermelhas), contactos da escola |

---

## 2. Organização

```
web/src/
  api/cliente.js            único ponto de acesso à API (token, erros, sem rede → estado 0, CSV)
  stores/autenticacao.js    sessão em Pinia; token em sessionStorage; iniciar() antes de montar
  router/index.js           rotas com meta.perfis; hash history; vistas com import() dinâmico
  composables/usePedido.js  estados de carregamento, erro e dados; useAccao para gravar
  components/               EstadoPedido (carregamento/vazio/erro), MensagemAccao (erros de validação)
  util/formatar.js          vírgula decimal, dd/mm/aaaa, turnos e situações
  views/                    um ficheiro por ecrã; configuracao/ com os separadores
```

**Regras seguidas:**
- **Nenhum ecrã usa `fetch` directamente.** Tudo passa por `api/cliente.js`. Um 401 termina a sessão e volta ao login.
- **A guarda de rotas não é segurança.** Só evita mostrar ecrãs inúteis para o perfil. A API verifica sempre as permissões.
- **Todos os ecrãs com dados** mostram os quatro estados: a carregar, erro (com "Tentar de novo"), vazio e conteúdo.
- **As médias oficiais vêm sempre da API.** No lançamento de notas, a MT que aparece enquanto o professor escreve é só uma previsão. A MT oficial é calculada pela base de dados ao gravar (12,5 → 12,5 no teste).

---

## 3. Pormenores pensados para as escolas

- **Ranking da turma:** na página da turma, o professor não vê a lista de alunos. Vê o cartão «Ranking · melhores médias» com os 2 alunos de melhor média (média das MT de todas as disciplinas no trimestre), com medalhas e a escolha do trimestre. «Ver ranking completo» abre a página com todos, por ordem; os empates ficam na mesma posição. A direcção e a secretaria vêem o ranking e também a lista, que usam para mudar de turma, registar desistências e anular matrículas.
- **Página de entrada (landing):** a página inicial apresenta o PJschool com um carrossel que roda sozinho pelos 5 perfis (Director, Professor, Secretária, Aluno, Encarregado), cada um com «Entrar como …» e «Como aceder». Por baixo: duas faixas com as funcionalidades a deslizar em sentidos opostos, os cartões dos 5 perfis, as funcionalidades, os números, «Como funciona» em 3 passos e uma chamada final. «Iniciar sessão» (no topo e no fim) abre a janela «Aceder à sua conta como:» com 8 opções: o Director, cada conta que o director cria (Subdirector pedagógico, Subdirector administrativo, Coordenador, Professor, Secretária), o Aluno e o Encarregado (`ORDEM_ENTRADA` em `util/perfisEntrada.js`; o menu do telemóvel mostra as mesmas); a escolha leva directamente ao formulário e fica guardada no aparelho («Mudar» troca-a). «Como aceder» explica quem cria a conta, a palavra-passe provisória e a quem pedir a reposição. O formulário (email e palavra-passe) é o mesmo para todos, mas **a conta tem de ser do perfil escolhido**. A API verifica-o depois de confirmar a palavra-passe. Se a conta for de outro perfil, não entra e a mensagem indica a opção certa, com o botão «Escolher outro perfil». Por exemplo, a conta da administração não entra pela opção «Professor». A opção «Director» serve ao director e à administração da plataforma; os subdirectores e a coordenação entram cada um pela sua opção. Com o email ou a palavra-passe errados, a mensagem continua a mesma para os dois casos («Email ou palavra-passe incorrectos.»), para não revelar que emails estão registados. Por baixo aparece «Ainda não tem conta?» com quem cria a conta desse perfil. O formulário abre sempre com um perfil: o último usado neste aparelho ou, sem nenhum, a janela de escolha. O carrossel pára quando o rato ou o foco estão nele e com «reduzir movimento»; as faixas ficam paradas. Abre-se directamente o formulário depois de «Sair», quando a sessão termina e nas ligações directas (`#/entrar?passo=formulario` ou `?perfil=professor`).
- **Menu à esquerda e em ecrã inteiro:** em toda a aplicação (e na página de entrada) o botão do menu fica à esquerda, antes do nome. No telemóvel, o menu abre em ecrã inteiro: o conteúdo por baixo deixa de se ver, não faz scroll e fica inactivo (`inert`). Fecha com «✕», com Esc ou ao escolher uma opção.
- **Vírgula decimal:** o professor pode escrever "12,5". As células fora da escala da classe (0–10 ou 0–20) ficam a vermelho e o botão de gravar fica desactivado.
- **Telemóvel (RNF07):** a grelha de notas cabe em 360 px sem deslizar a página (verificado no teste do browser).
- **iPhone:** abaixo de 768 px, as listas (`.tabela-cartoes` com `v-rotulos`) passam a cartões, um por linha, com os botões à vista; as pautas e as grelhas de notas continuam em tabela. Os campos têm 16 px nos ecrãs de toque (abaixo disso, o Safari aproxima a página) e a barra de cima vai de ponta a ponta. Verificado em `web/e2e/iphone.cjs` (WebKit, 390 e 414 px).
- **Faltas:** o professor marca quem faltou numa lista de caixas. Desmarcar anula a falta, sem a apagar.
- **Pautas:** disciplinas-chave assinaladas com `*`, negativas a vermelho, contagem de quem transita, motivo de não transitar ao passar o rato, impressão em A4 horizontal e exportação CSV que abre no Excel com acentos.
- **Palavras-passe geradas pelo sistema:** são mostradas uma única vez, com aviso para as anotar.
- **Acessibilidade (WCAG 2.2):**
  - ligação "Saltar para o conteúdo";
  - foco visível a amarelo;
  - rótulos em todos os campos, incluindo cada célula da grelha ("AV1 de Graça Lukeny", "NPP de Graça Lukeny");
  - azul académico #1C3D6E com contraste superior a 4,5:1 sobre branco;
  - alvos de toque com pelo menos 44 px no menu;
  - tema escuro automático.
- **Identidade visual:**
  - azul académico (#1C3D6E, barra lateral #16305A) como cor principal e amarelo lápis (#F2B33D) só para destaques (menu activo, foco);
  - logótipo «Órbita contínua» (`web/src/components/MarcaPJ.vue`): o P amarelo (o mesmo amarelo de destaque, #FBBC05) à frente e o J azul-noite (#101729), cuja curva continua num arco amarelo à volta do P; aparece num quadrado azul-noite (#101729, com o J claro, como o ícone da aplicação) no canto superior das páginas — cabeçalho, menu lateral e páginas públicas — e no rodapé, também nas escolas com logótipo próprio (esse aparece no cartão azul do Início da escola e dos professores, no lugar das iniciais, e no cabeçalho dos documentos impressos); o favicon usa o mesmo quadrado, e ao lado do símbolo escreve-se só «school», no mesmo amarelo, para o símbolo PJ e a palavra se lerem juntos como «PJschool» (o «PJ» fica para os leitores de ecrã); a prancha, as versões horizontais e a filosofia de design estão em `docs/marca/`;
  - letras Inter (texto) e Plus Jakarta Sans (títulos), servidas pela própria aplicação, sem pedidos a terceiros;
  - menu lateral com ícones no computador, que passa a barra de topo com botão de menu no telemóvel;
  - moldura num tom claro do azul (#DDE6F2) à volta de toda a página, com o conteúdo num painel de cantos arredondados;
  - cartões com borda fina, cabeçalhos de tabela discretos e números alinhados em coluna;
  - os tokens estão em `web/src/estilos.css` (variáveis `--ge-*` e as do Bootstrap).
- **Aplicação instalável:** no telemóvel, «Adicionar ao ecrã principal» (Safari) ou «Instalar aplicação» (Chrome) põe o ícone do PJschool no ecrã e abre o sistema sem a barra do browser (`web/public/manifest.webmanifest`, ícones em `web/public/icones/`).
- **Sem internet (RF98, RF99):**
  - `web/sw-modelo.js` → `dist/sw.js` (gerado no build por `web/sw-plugin.js`): guarda todos os ficheiros da versão publicada e serve a aplicação sem rede; uma versão nova instala-se em segundo plano e o aviso do topo oferece «Actualizar»;
  - `src/api/cliente.js`: cada consulta (GET) fica guardada no IndexedDB por utilizador (`src/offline/armazem.js`); sem rede, responde com a última resposta guardada e mostra o aviso «Sem internet» com a data dos dados; a pesquisa de alunos procura nas listas guardadas (`src/offline/alternativas.js`), que a aplicação descarrega com rede (`src/offline/preparar.js`);
  - registos sem rede (POST/PUT/PATCH) vão para a fila (`ErroPendente`, mostrado a verde: «ficou guardado neste telemóvel…») e `src/offline/fila.js` envia-os pela ordem quando a rede volta, ao abrir e de 30 em 30 segundos, com a mesma `Idempotency-Key`; um recusado fica com o motivo, para «Tentar de novo» ou «Apagar» (`EstadoLigacao.vue`); depois do envio, os dados das páginas actualizam-se sozinhos (`usePedido`);
  - não vão para a fila: a entrada e a palavra-passe (`/auth/…`) e o «Lançar notas», que tem o seu próprio rascunho no aparelho; os PDF precisam de rede;
  - a sessão fica no `localStorage` até 7 dias e renova-se com rede (`POST /auth/renovar`); «Sair» apaga a sessão e os dados da conta no aparelho (avisa se houver registos por enviar); entrar com outra conta apaga os dados consultados pelas anteriores.
- **Avisos flutuantes:** as confirmações («Notas gravadas.», «Trimestre publicado.») aparecem no canto inferior direito e desaparecem sozinhas (6 s, param com o rato por cima). Os erros ficam junto ao formulário.
- **Estados de ecrã:** esqueleto animado enquanto carrega, estado vazio com ícone e erro com o botão «Tentar de novo» (`EstadoPedido.vue`).

---

## 4. Alterações à API nesta fase

| Alteração | Motivo |
|---|---|
| `GET /alunos/:id` devolve as matrículas do aluno | A confirmação de matrícula precisa da matrícula anterior |
| A sessão (`/auth/eu`, login) inclui `professorId` | O ecrã da turma identifica as disciplinas do professor |
| A grelha de notas inclui a nota de exame já lançada | O ecrã de exames mostra os valores actuais |
| `GET /professores/eu` (perfil professor) | Início, perfil, mapa geral e lançamento de notas do professor: ficha, turmas do ano activo com a classe, as disciplinas que lecciona e o tipo de avaliação, o estado de cada trimestre em cada turma (`trimestres`: `aberto`, `fechado` ou `publicado`), totais e `pendentes` (o que falta lançar: em cada disciplina, nos trimestres abertos e por publicar, quantos alunos ainda não têm MT e a data de fecho do trimestre) |
| `POST /auth/login` aceita `perfil` (director, professor, secretaria, aluno, encarregado) | Com a palavra-passe certa e uma conta de outro perfil, responde 403 `PERFIL_DIFERENTE` sem token, com a opção certa na mensagem. Com a palavra-passe errada, a resposta é o 401 de sempre. |
| Perfis `subdirector_pedagogico` e `subdirector_administrativo` (migração `012_subdirectores.sql`) | Criados pelo director em Utilizadores. Cada um entra pela sua opção do ecrã de entrada («Subdirector pedagógico» ou «Subdirector administrativo»). As permissões estão nas rotas (`PEDAGOGICA` e `ADMINISTRATIVA` em `middleware/autorizacao.js`): o pedagógico tem as permissões académicas do director, o administrativo as da secretaria mais pagamentos e dados da escola. Só o director gere utilizadores, activa o ano lectivo e vê a auditoria. |
| `GET /inicio/escola` (director, subdirectores, secretaria, coordenação) | Início da escola com as seguintes partes:<br>• ano lectivo e trimestre em curso;<br>• totais;<br>• turmas, cada uma com lotação, director de turma, disciplinas sem professor e trimestres publicados;<br>• pendências;<br>• propinas do mês (só director, subdirector administrativo e secretaria).<br>Não inclui nomes de alunos. |
| `GET /turmas/:id/ranking?trimestre=n` | Ranking da turma (média das MT de todas as disciplinas, empates na mesma posição) |
| `GET /quadro-honra?periodo=1\|2\|3\|ano&turma=` | Quadro de honra (médias de 15 ou mais) nos inícios da escola e do professor |
| `GET /portal/alunos/:id/quadro-honra?periodo=` | Quadro de honra da turma do aluno, só com os trimestres publicados; `proprio` traz a posição do aluno na turma (`posicao`, `total`, `media` e `mediaTurma`, esta só com 5 alunos ou mais), sem os outros alunos |
| Contas dos encarregados por telemóvel e código (migração `013_acesso_encarregados.sql`) | `POST /auth/activar`, `/auth/recuperar` e `/auth/pedido-acesso` (públicas, com limite de tentativas); `POST /encarregados/:id/codigo-acesso`; `GET /encarregados/por-telefone`; `GET/POST /turmas/:id/acessos-encarregados`; `GET /pedidos-acesso` e `POST /pedidos-acesso/:id`. `POST /auth/login` aceita o telemóvel no campo `email`. `POST /matriculas/novas` aceita `acessoPortal` e devolve `acesso` (o código). A ficha do aluno devolve `estadoAcesso` de cada encarregado; o Início da secretaria, `pendencias.pedidosAcesso`. |
| Contactos da escola (migração `014_contactos_escola.sql`) | `PATCH /escola` aceita `telefone`, `emailContacto`, `morada`, `horarioAtendimento` e `instrucoesPagamento` (`''` apaga). `GET /portal/alunos/:id` devolve `escola` (os contactos) e `faltasLista` (cada falta, as mais recentes primeiro). Cada disciplina traz também `avaliacoes` (por trimestre publicado: `ac` com AV1–AV5, `mac`, `npp`, `npt`, `mt` e `soMac`; a página Notas mostra-as com `MiniPautaAluno`, que usa o CSS da grelha do professor em `estilos/mini-pauta.css`) e o resumo traz `nomesProvas` (`NPP`/`NPT` ou `CP1`/`CP2`). |
| Email confirmado e recuperação por email (migração `037_email_confirmado.sql`) | Públicas: `GET /auth/email/estado` (`disponivel`), `POST /auth/email/confirmar` (`codigo`), `POST /auth/email/esqueci` (`email`; responde sempre `{ enviado: true }`, 10 por hora por rede) e `POST /auth/email/repor` (`codigo`, `palavraPasse`). Com sessão: `POST /auth/email/enviar-confirmacao` (`estado`: `enviado` ou `confirmado`; 422 sem email, 429 depois de 3 por hora, 503 sem envio). A sessão (`/auth/login`, `/auth/eu`) traz `emailConfirmado`. Criar contas com email envia a confirmação. Envio pelo Resend (`RESEND_API_KEY`); em desenvolvimento, sem chave, os emails aparecem na consola da API. |
| Certificados dos quatro ciclos (migração `018_certificados.sql`) | `ciclo` aceita `ii_ciclo_geral` e `ii_ciclo_tecnico`; a prévia devolve `existe` por classe, `componente`, `naoFrequentada`, `curso`, `componentes` e `tecnico` (MA, PAP, NEC, CFC); `POST /alunos/:id/certificados` aceita `folhaRegisto`. Os planos curriculares aceitam e devolvem `componente`; o aluno, `nacionalidade`; as matrículas da ficha trazem `classe` e `ramo` (para sugerir o ciclo). Ecrãs: «Documentos» da ficha (`util/certificados.js`), «Planos curriculares» (coluna do componente no II Ciclo) e a edição dos dados do aluno |
| `npm run dev:memoria` na API | API com PostgreSQL em memória e o seed, sem instalar nada (demonstrações e desenvolvimento) |

Os testes da API continuam a passar (218 com os da área do professor).

---

## 5. Correr localmente

```bash
# Terminal 1: API com dados de teste em memória
cd api && npm install && npm run dev:memoria

# Terminal 2: front-end
cd web && npm install && npm run dev        # http://localhost:5173
```

Utilizadores de teste (palavra-passe `Teste#2026`):

| Entrar com | Email da conta | Perfil |
|---|---|---|
| admin@plataforma.test | admin@plataforma.test | Administração da plataforma |
| 1011 | director@lda101.test | Director (escola de Luanda) |
| 1012 | subpedagogico@lda101.test | Subdirectora pedagógica |
| 1013 | subadministrativo@lda101.test | Subdirector administrativo |
| 1014 | secretaria@lda101.test | Secretaria |
| 1015 | lurdes@lda101.test | Professora (LP, HIS, GEO, EMC); directora da Iniciação A e da 6.ª A |
| 1016 ou 923 100 102 | adao@lda101.test | Professor (MAT, CN, FIS); director da 7.ª A e da 9.ª A |
| 2015 | marta@hbo201.test | Professora do técnico-profissional (MAT, TIC, PROG) |
| utilizador aleatório | director@dem301.test, secretaria@dem301.test | Escola de demonstração (só na API em memória e no seed de desenvolvimento) |

A equipa da escola entra com o utilizador (4 algarismos), o telemóvel ou o email. Nas contas de teste acima o número é fixo (`NUMEROS_DEMO` em `api/scripts/demonstracao/seed.js`); nas outras é aleatório, gerado pela base de dados, e o director vê-o em Utilizadores e na lista de acessos em PDF. A API em memória escreve-os ao arrancar.
| prof.lp@dem301.test, prof.mat@dem301.test, … (`prof.<sigla>@dem301.test`) | Os 12 professores da 7.ª A de demonstração (40 alunos, sem notas): LP, MAT, ING, BIO, FIS, QUI, GEO, HIS, EF, EMC, EVP e EL. O de LP é o director de turma. |

## 6. Publicação (GitHub Pages)

O workflow `.github/workflows/web.yml` testa e compila em cada push. A partir do `main`, também publica no GitHub Pages. Antes, é preciso:
1. Em **Settings → Pages**, escolher **GitHub Actions** como origem.
2. Só se o serviço no Render tiver outro nome: em **Settings → Secrets and variables → Actions → Variables**, criar `VITE_API_URL`. Por omissão, usa-se `https://gestao-escolar-api.onrender.com/api/v1` (Fase 6).

---

## 7. Por verificar
- [ ] Testar com utilizadores reais (um professor e a secretaria) e recolher sugestões.
- [x] Ecrãs desejáveis: estágio e TFC, painel do director.
