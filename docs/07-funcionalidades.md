# O que o MVP faz

**Projeto:** PJschool, sistema de gestão escolar (Angola, várias escolas)
**Data:** 2026-11-10
**Aplicação:** https://pjschool.tech · **API:** https://pjschool.tech/api/v1

É uma plataforma web para **várias escolas angolanas**, já publicada e a funcionar, no computador e no telemóvel.

---

## 1. Sistema de ensino angolano

| Nível | Classes |
|---|---|
| Ensino Primário | Iniciação e 1.ª a 6.ª |
| I Ciclo do Ensino Secundário | 7.ª a 9.ª |
| II Ciclo, Ensino Geral | 10.ª a 12.ª |
| II Ciclo, Técnico-Profissional | 10.ª a 13.ª (a 13.ª é de estágio e TFC) |

Cada classe tem as suas regras de avaliação:
- escala de 0 a 10 no Primário e de 0 a 20 nos restantes níveis;
- classes de exame na 6.ª, na 9.ª e na 12.ª;
- avaliação descritiva na Iniciação.

Estas regras vêm por omissão, e o director pode ajustá-las.

---

## 2. Perfis e o que cada um faz

| Perfil | O que pode fazer |
|---|---|
| **Administrador da plataforma** | Regista escolas, activa ou desactiva escolas e cria a conta do director. Não vê dados de alunos. |
| **Direcção, subdirecção, secretaria e coordenação: o Início** | Cada um abre num **início da escola**:<br>• o ano lectivo, o trimestre em curso e os totais de alunos, turmas e professores;<br>• **«Precisa de atenção»** com o que falta fazer: trimestre por publicar, disciplinas sem professor, turmas sem director de turma, turmas cheias e propinas em atraso, conforme o perfil;<br>• o resumo das propinas do mês (direcção, subdirecção administrativa e secretaria);<br>• o quadro de honra;<br>• na direcção, o painel do director: o acompanhamento pedagógico e a transição por classe (director e subdirector pedagógico) e as finanças e secretaria (director e subdirector administrativo). Os subdirectores têm o mesmo painel do director, só com as partes das suas páginas;<br>• na secretaria e na coordenação, atalhos do perfil e as turmas com a lotação, o director de turma e os trimestres já publicados. |
| **Director(a)** | Painel de indicadores e configuração da escola: ano lectivo, trimestres, classes, cursos, disciplinas, planos curriculares, dados da escola. Gere utilizadores (incluindo os subdirectores pedagógico e administrativo): o sistema gera o utilizador PJ e a palavra-passe, e o director tem a lista de acessos em PDF; importa a equipa de uma lista em Excel (nome, n.º de agente, email e perfil). Gere turmas (e autoriza ou não os subdirectores a criá-las) e a distribuição dos professores; com o **acesso mestre**, altera as notas de qualquer turma e disciplina. Só o director activa o ano lectivo e consulta a auditoria. Publica e corrige notas, gera pautas, emite documentos e consulta a auditoria. |
| **Subdirector(a) pedagógico(a)** | Criado pelo director. Início próprio com o lançamento das notas, as positivas por classe e os alunos em risco; **Acompanhamento** da escola (lançamento por turma e por professor com lembrete por WhatsApp, aproveitamento por classe e disciplina com relatório em PDF, alunos em risco); botão «Mapa geral» na página da turma. Painel, turmas, director de turma, atribuições (painel «Distribuição»), pautas, publicação e correcção de notas, conselho de notas, faltas (resumo e anulação), configuração académica (ano lectivo, trimestres, classes, disciplinas, planos, carga horária), estágios e TFC, consulta das fichas dos alunos. |
| **Subdirector(a) administrativo(a)** | Criado pelo director. Início próprio com a receita do mês, os maiores devedores (WhatsApp) e os pedidos de documentos; devedores com o encarregado e o telefone e lista em PDF; relatório financeiro do mês em PDF; **pedidos de documentos** (pendente → pronto → entregue). Início com as propinas, matrículas, fichas dos alunos e encarregados, documentos, pagamentos (preçário, cobranças, anulação) e dados da escola. Consulta as pautas, mas não lança, publica nem corrige notas. |
| **Secretaria** | Matrículas (ficha de aluno novo, importação de listas, confirmação no ano seguinte, mudança de turma, anulação), fichas dos alunos e encarregados, notas de exame, estágios, termos e certificados. |
| **Coordenação** | Cursos, disciplinas, planos curriculares, atribuição de professores, notas do estágio e do TFC. |
| **Professor(a)** | Vê no Início o que falta lançar, com o prazo do trimestre. Lança as notas numa página simples: escolhe a classe, a turma, a disciplina e o trimestre num filtro e preenche a grelha (Enter passa ao aluno seguinte; pode colar uma coluna de notas). Sem rede, as notas ficam guardadas no aparelho e são enviadas quando a rede voltar. Tem um início próprio (ficha com o n.º de agente, totais de turmas, disciplinas e alunos, acesso rápido e um cartão por disciplina leccionada), o seu perfil e o **mapa geral** (escolhe a turma e carrega num de três botões: «Visão única», todas as suas disciplinas numa só tabela com a MT dos três trimestres e a nota final de cada aluno; «Mapa geral», a mini-pauta final de cada disciplina, com o MAC, a CPP e a MT de cada trimestre e o estado de cada aluno, ou «Mapas trimestrais», as notas de um trimestre; o mapa abre num ecrã próprio, uma disciplina de cada vez, e imprime-se em PDF). Vê as suas turmas, lança as 5 avaliações contínuas, a prova do professor e a prova trimestral, exames e faltas, faz a avaliação descritiva na Iniciação e descarrega a mini-pauta. |
| **Encarregado(a) de educação** | Entra com o **número de telemóvel** (conta activada com o código da escola). No **portal**, vê os seus educandos: turma, director de turma, notas dos trimestres já publicados, notas finais e situação no fim do ano, e faltas. Não acede a mais nada. |
| **Aluno(a)** | No **portal**, vê as suas próprias notas publicadas, faltas e situação. |
| **Director(a) de turma** | O mesmo que o professor, e ainda o painel «Direcção de turma» (ver abaixo), pautas da turma, publicação do trimestre, conselho de notas (votos, acta e relatório), resumo e justificação de faltas, fichas dos alunos da turma. |

---

## 3. Funcionalidades

### Página inicial pública
Quem abre https://pjschool.tech/ sem sessão vê uma página pública, em HTML simples (sem Vue nem Bootstrap) para abrir depressa e o Google a ler: a história de um fim de trimestre, o antes e depois, as funcionalidades, os níveis de ensino, os três passos para começar, perguntas frequentes e os contactos do rodapé, com o título «PJschool | Gestão escolar para escolas em Angola», dados estruturados (schema.org) e a imagem de pré-visualização para o WhatsApp (`partilha.png`). O botão «Entrar» leva a `#/entrar` e só então a aplicação é descarregada. Quem tem uma sessão guardada no aparelho, abre um endereço com rota (`#/…`) ou usa a app instalada vai directo à aplicação (script em linha do `index.html` e `src/paginaInicial.js`).

O botão principal é o da promoção para as primeiras 20 escolas e o segundo é «Pedir demonstração no WhatsApp» (os dois abrem o `wa.me` com a mensagem já escrita). A promoção sai de todas as páginas públicas quando as 20 vagas acabarem; quem já usa o PJschool tem o «Entrar» no topo e por baixo dos botões. A página `/quem-somos/` (`web/quem-somos/index.html`) apresenta a equipa, com ligação no rodapé de todas as páginas públicas.

### Páginas públicas das funcionalidades
Oito páginas em HTML simples, uma por funcionalidade, para o Google mostrar o PJschool em mais pesquisas: `/funcionalidades/matriculas/`, `notas-e-pautas/`, `portal-do-encarregado/`, `faltas/`, `propinas/`, `documentos-e-certificados/`, `acompanhamento-pedagogico/` e `sem-internet/`. Cada uma tem título, descrição e endereço canónico próprios, uma história curta, o pedido de demonstração por WhatsApp, migalhas e perguntas frequentes em dados estruturados (schema.org), ligações para as outras e os contactos do rodapé. Estão no `sitemap.xml` e a página inicial liga a cada uma («Saber mais»). Os ficheiros ficam em `web/funcionalidades/<nome>/index.html` e entram no build como páginas próprias (`vite.config.js`), com a mesma CSP; o estilo é partilhado com a página inicial (`src/publico/publico.css`). O Caddy serve o `index.html` de cada pasta e o service worker responde a cada página com a sua, e não com a página inicial.

### Matrículas e alunos
- **Ficha de matrícula num só passo,** com os dados do aluno, o encarregado e a turma. O n.º de processo é gerado automaticamente. Se a turma estiver cheia, nada fica gravado.
- **Importação de listas:** escolher um ficheiro Excel (.xlsx) ou CSV (as colunas são reconhecidas pelos títulos, em qualquer ordem; há um modelo para descarregar) ou colar a lista, e matricular até 100 alunos de uma vez. Mostra uma pré-visualização com os erros de cada linha e o controlo das vagas. É tudo ou nada.
- **Confirmação de matrícula** no ano seguinte, **mudança de turma** e **anulação** com motivo. O histórico fica guardado.
- **Ficha do aluno** em separadores (Dados · Matrículas · Documentos · Pagamentos), com filiação, B.I., naturalidade, encarregados e todas as matrículas; no cabeçalho, o processo, a turma actual, a idade e o telefone do encarregado principal; o separador «Pagamentos» avisa quando há dívida.
- **Pesquisa rápida:** em qualquer página, a caixa no topo do menu encontra o aluno pelo nome (sem acentos) ou pelo n.º de processo e abre a ficha (atalho «/»).
- **Acesso do encarregado ao portal, por telemóvel e código** (ver a secção «Contas dos encarregados»). O acesso do aluno continua a ser dado na ficha, com email e palavra-passe gerada.
- **Histórico escolar:** notas finais de classes feitas antes de a escola usar o sistema, ou noutra escola, para os certificados saírem completos.

### Notas e avaliação (os cálculos são feitos pelo sistema)
- **MAC** = média ponderada das até 5 avaliações contínuas (AV1–AV5) lançadas; os pesos são definidos pela direcção para cada classe (por omissão 20% cada) e reajustados se faltar alguma AC.
- **Média trimestral (MT)** = (MAC + NPP + NPT) / 3. No 3.º trimestre das classes de exame do ensino geral só há avaliação contínua: MT = MAC.
- **Ensino técnico (II Ciclo):** duas provas do professor, CP1 e CP2, em todos os trimestres: MT = (MAC + CP1 + CP2) / 3. Nas classes normais, MF = média das 3 MT.
- **Média final da disciplina (MFD)** = média das 3 MT, arredondada só no fim (9,5 passa a 10).
- **Classes de exame:** CAP = média das 3 MT; PF = prova final (exame); CF = CAP × 0,4 + PF × 0,6, **arredondada à unidade** (11,9 → 12). Na página «Lançar notas», o 3.º trimestre mostra a CAP, a PF (que se lança aí, mesmo com o trimestre fechado) e a CF. A CF já é a nota final da disciplina (com os votos do conselho, marcados com «v»): não há coluna «Final» à parte, nem no ecrã nem no PDF.
- **Transição nas classes normais:** até 2 negativas, cada uma superior a 7 (ou a 3,5 na escala 0–10), e nenhuma numa disciplina-chave.
- **Transição nas classes de exame:** todas as disciplinas com positiva.
- **13.ª classe:** o curso fica concluído com o estágio e o TFC aprovados (≥ 10).
- **Lançamento das notas:**
  - o lançamento só é possível com o trimestre aberto;
  - depois da publicação, só o director corrige, com justificação, e a correcção fica na auditoria;
  - aceita vírgula decimal e bloqueia notas fora da escala.

Os cálculos são feitos na base de dados com números exactos, o que evita o erro de arredondamento do JavaScript.

### Carga horária e distribuição
- **Turmas do director** (Configuração › Turmas): no menu do director, as turmas não aparecem à parte; criam-se e abrem-se neste separador. Os atalhos do Início e o «← Turmas» da página de uma turma levam para lá, com o filtro escolhido. Os outros perfis continuam com «Turmas» no menu.
- **Planos curriculares** (Configuração › Planos curriculares): o director ou a coordenação escolhe a classe (e o curso) e vê só as disciplinas do plano, com os tempos e as disciplinas-chave.
  - **Retirar** tira a disciplina do plano. **Juntar disciplina**, por baixo da lista, volta a pôr uma retirada ou junta outra da escola, uma do catálogo nacional ou uma **nova disciplina** (nome e sigla, criada logo na escola).
  - As mudanças só ficam com **Gravar plano**; até lá aparece «Há alterações por gravar».
  - Se sair do plano gravado alguma disciplina, o sistema pede confirmação: nas turmas da classe, ela deixa de aparecer nas pautas e no lançamento de notas, mas as notas já lançadas não se apagam.
- **Dados fiscais** (Configuração › Dados fiscais, em preparação): só para o director das escolas em que a administração da plataforma ligou a facturação electrónica. Guarda o NIF, o nome e a morada fiscais, o regime de IVA, o código de actividade, a adesão à AGT e os estabelecimentos, e mostra o que falta. Ainda não emite facturas.
  - **Rubricas e IVA**, na mesma página: o director escolhe o que é cada rubrica em uso (as activas do ano e as antigas com dívidas). As propinas e os emolumentos trazem a sugestão «ensino, isento»; nada conta até gravar. Ao lado vê o que a factura vai dizer no regime da escola.
  - **Chave da escola**, na mesma página: quando a escola deixar os ensaios, o director cola a chave privada que a AGT lhe deu. Fica cifrada e não volta a aparecer; a página mostra só quem a guardou, quando e a identificação. Se gerar chaves novas no portal da AGT, troca-a aqui.
- **Factura-recibo em cada pagamento** (em preparação): nas escolas com a facturação electrónica ligada e com séries da AGT, registar um pagamento cria logo a factura-recibo, que aparece por baixo do recibo na ficha do aluno. A secretaria pode escrever o NIF do encarregado e, se a escola facturar em mais de um estabelecimento, escolhe onde foi. Se faltar alguma coisa, o pagamento é recusado e diz o quê. A multa por atraso é uma linha à parte. Os meses pagos antes de começarem saem numa factura de adiantamento; quando cada mês começa, sai a factura dele e uma nota de crédito que o abate, e a ficha mostra tudo por baixo do recibo. São ensaios, sem valor fiscal. Nas outras escolas nada muda.
- **Facturas que ninguém pode alterar** (em preparação): uma factura emitida não se muda nem se apaga. Uma verificação confere-as todas, e as assinaturas das que já a têm; se encontrar uma alterada, a emissão da escola pára, os pagamentos registam-se sem factura e o director vê em Configuração › Dados fiscais o que foi encontrado. A secretaria é avisada antes de registar o pagamento.
- **Envio das facturas à AGT** (em preparação): um programa à parte assina cada factura logo a seguir ao pagamento, envia-a e guarda a resposta. Se a internet ou a AGT falharem, continua a tentar sozinho e nenhuma factura se perde nem segue duas vezes. Por agora só envia a um simulador, que confere as assinaturas e as contas e rejeita as facturas erradas como a AGT faria, mas não lhes dá valor fiscal. Está desligado no servidor e ainda não aparece em nenhum ecrã.
- **Anular e corrigir facturas** (em preparação): anular um pagamento com factura faz sair uma nota de crédito, e o recibo fica com o número dela ao lado. O director pode também devolver só uma parte («Devolver parte», na ficha do aluno) e emitir outra factura no lugar de uma que a AGT recusou, com o NIF certo. A família é avisada no portal e tira de lá os novos PDF.
- **Pagamentos › Facturas** (em preparação, só o director): o que a AGT recusou e o que fazer, o que está atrasado, os envios parados, as notas de crédito, os pagamentos por facturar com o prazo de cada um (o director factura-os ali) e os meses adiantados que já começaram. O início do director avisa em «Precisa de atenção» quando alguma coisa espera por ele.
  - **Séries de facturação**, na mesma página: o director pede-as à AGT com um botão, e a partir daí os pagamentos passam a ter factura. As seguintes, e as de cada ano novo, pedem-se sozinhas.
  - **Quando a AGT não responde:** as facturas continuam a sair, com a indicação «emitido em contingência», e seguem quando ela voltar. O ecrã diz desde quando e lembra o director de que a escola tem de informar a AGT. Depois de 60 dias sem resposta, a emissão pára.
  - **Facturas em papel:** quem recebe um pagamento que já teve factura em papel, durante uma avaria, escolhe-o e escreve a série, o número, a data e o número da autorização da AGT que vem no bloco. O mesmo papel não entra duas vezes.
  - **Comparação com a AGT:** todos os dias o PJschool confere as facturas com a lista da AGT e mostra as diferenças.
  - **Factura recusada pelo encarregado na AGT:** aparece com três passos. Primeiro escreve-se o motivo. Se está errada, sai a nota de crédito e a factura nova, na ficha do aluno. Se está certa, mantém-se e escreve-se que prova há do serviço.
- **Regras que o contabilista deve confirmar** (em preparação; Configuração › Dados fiscais): o IVA da multa, os meses adiantados, a data de uma factura em papel, o que se faz a uma recusada, as quatro condições das refeições a 7% e, só nas escolas de Cabinda, as taxas de lá. O director muda-as quando tiver a resposta; as facturas que já saíram ficam como estavam.
- **Carga horária** (Configuração › Carga horária): as horas por semana de cada disciplina do plano curricular, por classe (e curso no II Ciclo), com o total semanal. Substitui os tempos lectivos: o sistema já não faz horários.
- **Distribuição** (menu, para o director, o subdirector pedagógico e o coordenador): todas as turmas do ano com as disciplinas, a carga horária e o professor de cada uma; os professores que leccionam a disciplina aparecem primeiro. Grava-se turma a turma. Ao lado, a carga de cada professor (horas por semana, turmas e disciplinas) e quem ainda não tem disciplinas. Filtros: uma turma, ou só as disciplinas sem professor.
- **Quem cria turmas:** o director autoriza (ou não) cada subdirector a criar turmas, em Turmas. Ligado por omissão.

### Pagamentos e propinas
- **Preçário** do ano lectivo, feito pelo director: propinas mensais por classe (meses cobrados, dia de vencimento e multa por atraso) e emolumentos (declarações, certificados…).
- **Gerar propinas**: uma mensalidade para cada aluno matriculado; pode repetir-se depois de novas matrículas sem duplicar.
- **Receber pagamento**: a secretaria procura o aluno, escolhe as mensalidades e emolumentos, a forma de pagamento (numerário, transferência, Multicaixa, depósito) e o sistema emite o **recibo numerado em PDF**, com o valor por extenso e a multa se estiver em atraso.
- **Anular** um recibo ou uma cobrança (isenção) só o director, com motivo. Nada se apaga.
- **Dívidas** por turma e **resumo do mês** por forma de pagamento.
- No **portal**, o encarregado vê o que está por pagar e descarrega os recibos.

### Assiduidade
- Faltas por aula, numa lista de caixas. Uma falta desmarcada é **anulada**, nunca apagada.
- Justificação pelo director de turma, com motivo obrigatório, e resumo por trimestre.
- **Falta vermelha (disciplinar):** o professor marca-a por indisciplina, com a ocorrência. Não se justifica; só o director a anula, com motivo.

### Avisos no portal
O encarregado e o aluno recebem avisos no portal, com o número de avisos por ler:
- notas do trimestre publicadas;
- faltas injustificadas a chegar ao limite numa disciplina (por omissão 3; o director muda-o nos dados da escola);
- falta vermelha, com a descrição da ocorrência;
- propina em atraso;
- recibo emitido ou anulado.

As propinas em atraso de cada aluno aparecem juntas num só aviso («3 propinas em atraso»). Cada aviso tem «Ver», que abre a página certa do portal.

### Portal do encarregado e do aluno
O portal tem um menu com uma página para cada parte da informação do aluno, e o **Início** é só um dashboard com gráficos e o ranking. Com vários educandos, escolhe-se o educando no topo, e a escolha vale para todas as páginas.
- **Início (dashboard):** quatro números que abrem a página certa (média do último trimestre publicado e negativas, faltas injustificadas e vermelhas, propinas em atraso com a próxima data, a próxima prova); os gráficos da **média por trimestre**, das **notas por disciplina** no último trimestre (as negativas a vermelho, com a linha da positiva), das **faltas por mês** (justificadas, injustificadas e vermelhas) e das **propinas do ano** (pago, em atraso e por vencer); e o **ranking da turma**: a posição do próprio aluno («4.º de 28», com a sua média e a média da turma) e o quadro de honra publicado (médias de 15 ou mais). O ranking só mostra o lugar do próprio aluno: os colegas só aparecem pelo nome se estiverem no quadro de honra, como antes, e a média da turma só aparece com 5 alunos ou mais. Só contam as notas publicadas.
- **Situação no fim do ano:** depois de a escola publicar o 3.º trimestre, o Início abre com a situação em destaque, antes de tudo o resto. Quem transitou vê «Parabéns, você transitou!», com balões e fitas brilhantes a rebentar por cima da página durante uns segundos; quem não transitou vê um emoji triste, «Oops, você não transitou.» e o motivo; se ainda faltar a nota final de alguma disciplina (por exemplo, o exame), diz só que a situação não está decidida. O encarregado vê o mesmo com o nome do educando («Parabéns, Graça transitou!»). Quem tem «reduzir movimento» ligado no aparelho vê o cartão parado. **O «Oops» espera pelo conselho de notas:** enquanto a acta da turma não estiver fechada, quem não transitaria vê só que a situação ainda não está decidida e que o resultado sai depois do conselho; o mesmo na página Notas e no boletim. Os votos só somam, por isso os parabéns não esperam. Se a acta for reaberta, volta a esperar. Numa turma que não faça o conselho, o resultado aparece quando a escola activar outro ano lectivo; para o mostrar antes, basta abrir e fechar o conselho, mesmo sem votos. Não aparece nas turmas de avaliação descritiva nem nas de estágio.
- **Notas:** no topo, a mini pauta, que é a mesma grelha do professor em «Lançar notas» (mesmas colunas, cores e cartões no telemóvel), só de leitura e com uma linha por disciplina. Abre no último trimestre publicado, com **AV1–AV5**, o **MAC**, a **prova do professor (NPP)**, a **prova trimestral (NPT)** e a **MT** (no técnico, CP1 e CP2; nas classes de exame, no 3.º trimestre, só o MAC), sem fórmulas; em «Ano», a MT dos três trimestres, o exame, a nota final e «Preciso». O boletim em PDF é o do trimestre escolhido. Por baixo, a situação no fim do ano, «Quanto preciso?» e a evolução.
- **Faltas:** o aviso de faltas perto do limite, cada falta com a data, agrupada por mês, a disciplina e o estado (justificada com o motivo, injustificada, falta vermelha com a ocorrência), e os totais por disciplina. Diz a quem se pede a justificação (o director de turma, pelo nome).
- **Propinas:** primeiro as em atraso («Venceu a …», com a multa), depois só a próxima («Vence a …»); as seguintes ficam escondidas em «Ver as seguintes». Ao lado, **«Como pagar»**, com as instruções da escola e o horário de atendimento, e os recibos em PDF. Sai do menu do aluno quando a escola não lhe mostra as propinas.
- **Provas:** as próximas provas marcadas pelos professores («amanhã», «daqui a 5 dias»).
- **Quadro de honra:** o da turma, com a posição do aluno, e o quadro especial da escola, com fotografias, quando a escola o publicar.
- **Avisos:** os avisos do portal; o número dos por ler aparece no menu.
- **Contactos:** telefone (toque para ligar), email, morada, horário de atendimento e o director de turma.

A direcção escreve os contactos e as instruções de pagamento em **Configuração → Dados da escola**, onde também escolhe se o aluno vê as propinas (**«Mostrar as propinas ao aluno»**; o encarregado vê sempre).

### Portal do aluno

O aluno tem o seu próprio portal, escrito para ele, na primeira pessoa: «O meu portal», «A minha média», «Fala com o teu director de turma». A mini pauta da página Notas é igual à do encarregado.

- **Entra com o n.º de processo** (o do cartão de estudante, por exemplo `LDA-101-0008`) e a palavra-passe que escolheu. Não precisa de email.
- **Código de acesso:** a secretaria (na ficha do aluno, «Código de acesso do aluno») ou o director de turma (na turma, «Folhas de acesso dos alunos») dá-lhe uma folha com o QR. O aluno abre `#/activar?quem=aluno`, confirma o n.º de processo, escreve o código e escolhe a palavra-passe. Recebe um código de recuperação para recuperar a palavra-passe sozinho, como o encarregado.
- **«Quanto preciso?»** na página Notas: para cada disciplina, a média mínima nos trimestres que faltam para a nota final ser positiva (nas classes de exame, a nota mínima na prova final). Por exemplo: «Precisas de pelo menos 10,5 no 3.º trimestre». As disciplinas *em perigo* aparecem primeiro, a amarelo; as outras dizem *com folga* ou *garantida*. Na tabela das notas, a coluna «Preciso» tem o mesmo número.
- **A minha evolução:** um gráfico com a média geral de cada trimestre publicado e, para cada disciplina, ▲ subiu, ▼ desceu ou = igual, do penúltimo para o último trimestre publicado.
- **Aviso de faltas:** «Estás a 1 falta do limite em Matemática (2 de 3 injustificadas neste trimestre)», com o limite da escola.
- **Mini-pauta em Excel:** em «Lançar notas», o professor descarrega o modelo da mini-pauta (.xlsx, já com as notas lançadas e as fórmulas de MAC e MT), preenche-o no Excel e carrega-o: as notas entram na grelha para rever e gravar. O ficheiro tem de ser da mesma disciplina, turma e trimestre; cada aluno é encontrado pelo n.º de processo.
- **Próximas provas:** o professor marca, em «Lançar notas», a data da prova do professor e da prova trimestral (CP1 e CP2 no técnico). O aluno e o encarregado vêem a próxima prova no Início e todas na página Provas («amanhã», «daqui a 5 dias»).
- **Boletim em PDF:** na página Notas, o boletim do trimestre escolhido (só dos trimestres publicados), com as MT, as faltas, a média, as negativas a negrito e as assinaturas do director de turma e do encarregado.

O encarregado vê as mesmas novidades no portal dele, sobre o educando («Hélder precisa de pelo menos 10,5 no 3.º trimestre»).

### Quadro de honra

Os alunos com média de 15 valores ou mais (7,5 nas classes de escala 0 a 10) aparecem no quadro de honra, por trimestre ou no ano lectivo. A média é a das MT de todas as disciplinas; a do ano junta as MT de todos os trimestres com notas. Só entra quem tem todas as MT que a turma já tem nesse período. O quadro está no início da direcção, dos subdirectores, da secretaria e da coordenação (todas as turmas, com filtro por turma), no início do professor (as turmas onde lecciona ou que dirige) e no portal do encarregado e do aluno (a turma do aluno, só com os trimestres publicados e sem o número de processo dos colegas). Ficam de fora as turmas de avaliação descritiva e as de estágio.

O **quadro de honra especial** é o que a escola decide publicar no portal, com fotografias. O director, o subdirector pedagógico ou a secretaria abrem-no pela ligação no cartão do quadro de honra do início: escolhem o período (um trimestre ou o ano) e o título, juntam as fotografias dos alunos do quadro (só desses; a fotografia é reduzida no navegador e guardada pequena) e publicam. Ao publicar, a lista fica guardada tal como estava; o portal mostra-a com as fotografias até a escola a retirar ou publicar de novo. Nos painéis da app o quadro de honra continua sem fotografias.

### Ranking da turma

Na página da turma aparecem os 2 alunos com a melhor média do trimestre (média das MT de todas as disciplinas). O ranking completo fica numa página própria. O professor vê o ranking em vez da lista de alunos.

### Acompanhamento da escola (direcção e subdirecção pedagógica)
- **Lançamento:** em cada trimestre, a % de notas lançadas, as disciplinas em atraso, as turmas que publicaram e o prazo; cada turma com as disciplinas, o professor e quantos alunos já têm MT; filtro por classe e «só o que está em atraso»; a vista «Por professor» junta o que falta a cada um e abre o WhatsApp com o lembrete já escrito.
- **Aproveitamento:** % de positivas e média por classe e por disciplina, as disciplinas mais fracas em destaque e o relatório em PDF para a reunião pedagógica.
- **Em risco:** os alunos em risco de toda a escola, por turma e com o motivo.

### Finanças e secretaria (direcção, subdirecção administrativa e secretaria)
- **Dívidas:** o que está em atraso de cada aluno, o encarregado com o telefone, WhatsApp com a mensagem já escrita e a lista em PDF.
- **Relatório do mês:** recebido, comparação com o mês anterior, por forma de pagamento, por classe e por rubrica, em atraso e por cobrar, em PDF.
- **Pedidos de documentos:** declarações, certificados e outros documentos pedidos à secretaria, numa fila pendente → pronto → entregue, com o aviso por WhatsApp quando estão prontos.

### Contas da equipa e acesso mestre (director)
- **Utilizador gerado:** cada conta da direcção, secretaria, coordenação e professores tem um utilizador de 4 números (ex.: 4827; 5 quando os de 4 se esgotarem), único em toda a plataforma e aleatório. Entra-se com ele, com o **telemóvel** ou com o **email** da conta, se o tiver (o email serve também para o confirmar e recuperar a palavra-passe). O telemóvel escreve-se sem o +244 (com ou sem espaços); o director põe-no ao criar a conta, na lista do Excel ou depois em Utilizadores › «Pôr»/«Mudar» (também na sua própria conta), e o do director novo indica-se ao criá-lo, em Escolas (administração da plataforma). O ecrã de entrada pede «Utilizador, telemóvel ou email»; a folha de acesso e o aviso com os dados da conta mostram as três formas, e os emails de confirmação e de recuperação lembram o número. Um telemóvel só pode estar numa conta da equipa (de toda a plataforma), mas pode ser também o de uma conta de encarregado: a opção escolhida no ecrã de entrada e a palavra-passe decidem qual abre.
- **Palavra-passe gerada e fixa:** ao criar uma conta (ou em «Nova palavra-passe»), o sistema gera uma palavra-passe de 8 maiúsculas e algarismos em 2 grupos (`K7PQ-4XZM`, sem I, O, 0 e 1, para copiar do papel sem enganos). À entrada aceita minúsculas, espaços e a falta do hífen; as geradas antes (3 grupos, ou 10 letras com maiúsculas e minúsculas) continuam a entrar e aceitam os espaços copiados do WhatsApp ou do PDF. O utilizador não a troca; só o director gera uma nova, ou o próprio escolhe outra pela recuperação por email (com o email confirmado).
- **Sair:** termina a sessão também no servidor. Mesmo que alguém tenha copiado a sessão do telemóvel, deixa de funcionar.
- **Lista de acessos (PDF):** em Utilizadores, o director descarrega a lista com o nome, a função, o utilizador (4 números), o telemóvel e o email de cada conta, e se a palavra-passe é «Gerada» ou «Própria». **As palavras-passe não estão na lista:** o sistema guarda-as só em hash. Cada uma aparece uma única vez, ao criar a conta ou em «Nova palavra-passe», com o botão **Imprimir folha de acesso** para a entregar à pessoa; se se perder, o director gera uma nova.
- **Lista da equipa em Excel:** em Utilizadores, «Descarregar modelo» dá um .xlsx com as colunas Nome, N.º de agente, Telemóvel, Email e Perfil (os três últimos opcionais; o perfil com a lista de perfis; os ficheiros antigos, sem a coluna Telemóvel, continuam a ler-se); «Carregar lista do Excel» lê o ficheiro preenchido (ou um CSV; as colunas reconhecem-se pelo título). Sem perfil, a pessoa é professor e o n.º de agente fica na sua ficha. Antes de enviar, vê-se quem está pronto e as linhas com problemas (sem nome, sem n.º de agente, perfil desconhecido, email ou telemóvel inválido). O sistema gera o utilizador numérico e a palavra-passe de cada pessoa e deixa de fora, com o motivo, os n.º de agente, emails ou telemóveis repetidos ou já registados. As palavras-passe aparecem só uma vez, com **Imprimir folhas de acesso** (uma folha por pessoa).
- **Email confirmado e «Esqueci a palavra-passe»:** quem é registado com email (ao criar a conta, ao importar a lista do Excel ou o director da escola nova) recebe uma mensagem «Confirme o seu email no PJschool» com uma ligação válida 7 dias. No Perfil aparece «Confirmado» ou «Por confirmar», com o botão **Enviar ligação de confirmação** (no máximo 3 por hora). Mudar o email volta a pô-lo «por confirmar». Com o email confirmado, «Esqueci a palavra-passe» no ecrã de entrada envia uma ligação válida 1 hora e de uso único para escolher uma palavra-passe nova; a palavra-passe passa a «Própria» na lista do director e as sessões noutros aparelhos terminam. A resposta é sempre a mesma, exista ou não a conta. Um email por confirmar não impede a entrada; só não serve para recuperar a palavra-passe (aí, o director gera uma nova).
- **Acesso mestre:** no menu do director, um interruptor liga o acesso mestre. Abre as notas de todas as turmas e disciplinas (mesmo as que ainda não têm professor) e permite alterá-las, incluindo exames e avaliações descritivas; as mini-pautas, as pautas e o mapa geral acompanham. Nos trimestres fechados ou já publicados, cada gravação pede uma justificação (mínimo de 10 caracteres). Tudo fica na auditoria. A barra **Mini-pauta em Excel** (como em «Lançar notas» do professor) também aparece aqui: descarregar o modelo da disciplina e carregar as notas preenchidas, que ficam na grelha por gravar.
- Capturas: `docs/capturas/director-acessos/`.

### Apagar o que se criou por engano
- Nas páginas onde se cria (Configuração, Turmas, Utilizadores e o Preçário das Finanças) há um botão **Apagar** (ícone do caixote), que pede confirmação.
- Só se apaga o que **ainda não tem dados da escola**: uma turma sem alunos, uma conta que ainda não deu aulas nem fez registos, um ano lectivo sem turmas, uma disciplina fora dos planos, uma rubrica sem propinas geradas…
- Se já tiver dados, o sistema não apaga e diz porquê e o que fazer, por exemplo: «Não é possível apagar a disciplina Língua Portuguesa: faz parte de 3 planos curriculares. Retire-a dos planos curriculares primeiro.» As contas e as rubricas com histórico desactivam-se em vez de se apagarem.
- O que só existe por causa do registo vai com ele: os professores e as datas de provas de uma turma; os trimestres de um ano; os planos de uma classe ou de um curso.
- Cada eliminação fica na auditoria, com os dados que o registo tinha.

### Aparelhos
- Abre em telemóveis, tablets e computadores, de 320 px de largura (telemóveis pequenos) a ecrãs grandes, sem deslizar para o lado.
- **Browsers:** Android 5 ou mais recente com o Chrome 64 ou mais recente (também o Samsung Internet), iPhone e iPad com iOS 12 ou mais recente, e o Chrome, o Edge, o Firefox ou o Safari dos últimos anos no computador.
- Nos browsers mais antigos desta lista, o PJschool descarrega sozinho as funções que lhes faltam. Os browsers actuais não descarregam nada a mais.
- Um browser ainda mais antigo mostra um aviso a pedir para actualizar o browser, em vez de uma página em branco.
- Num browser antigo, a aplicação também abre sem internet depois de uma actualização: o telemóvel guarda as funções que lhe faltam com o resto da aplicação.
- Nos browsers que não sabem pôr espaço entre botões e etiquetas (Chrome 64 a 83 e iPhone com iOS 12 a 14.0), o PJschool põe esse espaço de outra maneira: nada fica colado.
- **Mais leve:** a aplicação só leva o CSS do Bootstrap que usa. O primeiro carregamento ficou com cerca de 20 KB de CSS em vez de 36 KB (comprimido).
- **«Este aparelho»** (na página «Disponível sem internet»): o browser e o sistema, o ecrã, se abre sem internet, se guarda dados e se a aplicação teve de acrescentar o que falta ao browser. «Copiar para o suporte» copia estes dados para enviar numa mensagem, sem nada da pessoa.

### Sem internet

- A aplicação abre sem rede (depois de ter sido usada uma vez com internet) e mostra os últimos dados vistos, com o aviso «Sem internet» e a data desses dados.
- Tudo o que se regista sem rede (pagamentos, faltas, matrículas, notas, fichas…) fica guardado no telemóvel e é enviado sozinho quando a ligação volta. Cada registo chega ao servidor uma só vez, mesmo que a rede caia a meio do envio.
- O aviso do topo mostra quantos registos estão por enviar, com «Enviar agora» e a lista. Se o servidor recusar um (por exemplo, a turma ficou cheia), aparece o motivo para corrigir e «Tentar de novo», ou «Apagar».
- **O professor fica pronto para a sala:** ao entrar com internet, o telemóvel guarda sozinho as turmas do professor, os alunos, as faltas e as grelhas de notas do trimestre aberto. A secretaria e a direcção ficam com a lista de turmas e a pesquisa de alunos.
- **Cada página mostra o que tem por enviar:** as faltas marcadas sem rede continuam marcadas ao reabrir a aula («Faltas desta aula por enviar»), as notas por enviar aparecem na grelha, e a turma, a ficha do aluno e as matrículas têm a caixa «Guardado neste telemóvel, por enviar».
- **Os dados ficam protegidos:** o PJschool pede ao telemóvel para não apagar o que guardou quando precisar de espaço (sobretudo com a aplicação instalada no ecrã inicial).
- **Recibo provisório:** um pagamento feito sem rede tem logo um recibo provisório para imprimir ou mostrar, com um código «P-…», as cobranças e o total. O recibo oficial sai quando o pagamento chegar ao servidor. Uma propina por enviar não se pode pagar outra vez.
- **Aviso antes de a sessão acabar:** nos últimos 2 dias, um aviso diz quando acaba («amanhã às 14:30»); com registos por enviar, pede para se ligar à internet antes disso.
- **«Disponível sem internet»** (no aviso «Sem internet» e no Perfil): o estado do telemóvel (ligação, dados protegidos e espaço usado, fim da sessão, registos por enviar), o que está guardado por turma e por tipo, com a data, e **«Actualizar tudo agora»**.
- **Rede lenta:** se a resposta demora mais de 5 segundos e a página já foi aberta neste telemóvel, aparecem logo os dados guardados, com o aviso «Rede lenta». Os outros dados da mesma página aparecem logo, sem esperar outros 5 segundos cada. Quando a resposta chegar, o aviso diz «Já chegaram os dados novos» e «Actualizar» refaz a página com eles, sem recarregar a aplicação; se houver alterações por gravar (notas, faltas, plano curricular), pergunta antes. Sem nada guardado, espera-se até 30 segundos.
- **Pagamentos e dívidas** não mostram dados guardados com a rede apenas lenta: esperam pela resposta, para uma propina já paga não aparecer em dívida. Sem rede nenhuma, mostram o que está guardado, com o aviso «Sem internet» e a data.
- **Faltas de uma aula noutro aparelho:** se as faltas da aula mudaram depois de a lista ser aberta (no computador, por exemplo, ou porque se via a lista guardada), gravar pergunta: gravar por cima ou ver as faltas actuais. Sem rede, a última lista gravada da aula substitui a anterior na fila; se chegar depois de outra mudança, fica recusada com «Gravar por cima».
- **Um registo que fica sem resposta** (60 segundos) passa para a fila e é enviado depois. Leva a mesma chave do primeiro envio, por isso nunca fica gravado duas vezes, mesmo que o servidor o tenha recebido.
- **Com rede fraca, poupa-se o saldo:** as tentativas automáticas de envio espaçam-se (30 segundos, 1, 2, 4 minutos… até 15 minutos); quando a rede volta, envia-se logo. Envios grandes (a lista de utilizadores em Excel, o logótipo) não ficam na fila: sem rede, o aviso é imediato, e com rede têm 3 minutos para chegar.
- **Segurança:** o que fica guardado só serve a quem entrou neste aparelho, e «Sair» apaga tudo. Quando a sessão acaba sozinha (ou o PIN é esquecido), os dados consultados também saem do aparelho; só os registos por enviar ficam, para seguirem quando a pessoa voltar a entrar. Os dados guardados há mais de 30 dias saem do aparelho, mesmo sem sessão e sem rede. A cópia do token para o envio com a aplicação fechada só existe enquanto há registos por enviar, e sai quando a sessão acaba.
- **Envio com a aplicação fechada (Android):** os registos por enviar seguem quando a rede volta, mesmo sem abrir a aplicação. No iPhone seguem quando a aplicação for aberta.
- A sessão fica guardada 7 dias. «Sair» apaga a sessão e os dados da conta guardados no telemóvel; o PIN fica, e por isso só se cria uma vez em cada aparelho.
- Precisam de internet: entrar pela primeira vez e os documentos em PDF (recibos oficiais, pautas, certificados).

### Pautas e painel
- Pautas trimestrais e final, com a situação de cada aluno e o motivo quando não transita, e exportação CSV que abre no Excel.
- **Painel do director** com alunos, turmas, professores, taxa de transição por classe e alunos por turno.

### Painel do director de turma
Uma turma de cada vez (se dirige só uma, abre logo), com separadores. O trimestre em foco é o primeiro por publicar; pode escolher-se outro.
- **Resumo:** quantas notas faltam lançar, faltas por justificar e alunos em risco. O lançamento do trimestre por disciplina, com o professor e quantos alunos já têm MT («MAT · Adão · 4/5»). **Publicar** só fica activo com tudo lançado; senão diz o que falta e a quem.
- **Alunos em risco**, com o motivo: as regras da transição aplicadas às MT do trimestre (negativas a mais, nota igual ou abaixo do mínimo, negativa numa disciplina-chave; na classe de exame, qualquer negativa), faltas injustificadas no limite da escola numa disciplina, e faltas vermelhas. É um alerta, não uma decisão.
- **Notas:** média e percentagem de positivas de cada disciplina nos 3 trimestres, com ▲▼ face ao trimestre anterior.
- **Faltas:** as que estão por justificar, justificadas ali mesmo com o motivo; as vermelhas e as já justificadas.
- **Alunos:** cada aluno com o encarregado, o telefone (tocar para ligar ou abrir o WhatsApp) e o estado no portal; **«Enviar código do portal»** cria o código e prepara a mensagem de WhatsApp; folhas de acesso da turma; **lista para a reunião de pais em PDF** (aluno, encarregado, telefone e assinatura).
- **Conselho:** o estado do conselho de notas e o acesso a ele.
- No **Início** do professor, um cartão por turma que dirige: «1.º trimestre: tudo lançado, pronto a publicar · 2 faltas por justificar · 1 aluno em risco».

### Conselho de notas (fim do ano)
- **No menu:** o director de turma tem «Conselho de notas», que abre a sua turma (ou a lista, se dirigir mais do que uma). O director e o subdirector pedagógico têm-no com todas as turmas.
- **Antes do conselho,** o director de turma vê a **pauta geral** e as **mini-pautas** de todas as disciplinas da turma, só para consulta: AV, MAC, provas e MT de cada trimestre, média final, voto e nota final; e as mini-pautas trimestrais em PDF.
- **Libertar o acesso:** depois de publicado o 3.º trimestre, o director ou o subdirector pedagógico liberta o **acesso mestre** do director de turma para o dia do conselho (hoje, por omissão). Vale só nesse dia, só nessa turma e enquanto a acta estiver aberta; pode retirá-lo a qualquer momento. Libertar abre o conselho, se ainda não estiver aberto.
- **Nesse dia,** o director de turma vota e altera as notas de todas as disciplinas da turma («Editar notas»), com justificação. A API confirma a turma, o dia e a acta em cada pedido.
- **Votos:** na coluna «Voto», cada média final negativa mostra o que falta para a nota mínima (média 8, voto 2). O valor não se escolhe e uma nota positiva não se vota. O sistema soma o mesmo valor a cada avaliação contínua (AV) dos três trimestres, o menor que leva a média à nota mínima, sem passar a escala. Com tudo a 8, as AV passam a 12,5, a MT a 9,5 e a média final a 10. **As provas não mudam e as notas do professor ficam guardadas,** à vista ao lado das ajustadas. Se nem com as AV no máximo a média chegar, o voto é recusado. Retirar o voto repõe tudo. A nota votada conta na pauta final, na transição e nos certificados; a pauta marca quem transita «por voto».
- **O aluno e o encarregado** só vêem os votos depois de a acta fechar.
- **Acta:** observações e fecho; com a acta fechada, os votos não mudam. Só o director a reabre, com justificação.
- **Relatório (ecrã e PDF):** matriculados, desistentes, transferidos, avaliados, aprovados, reprovados e sem nota final, por sexo; alunos votados, notas e valores votados, quem transita graças aos votos; resultados por disciplina; presenças e observações. Diz quem autorizou o conselho e quando, quem fechou a acta, a nota do professor e a nota final de cada voto, e as notas alteradas no conselho. Com a acta fechada, o director de turma baixa-o em «Baixar relatório (PDF)».
- **Auditoria do professor:** no menu do professor, «Auditoria» mostra todas as alterações nas suas mini-pautas (feitas por ele, pela direcção ou no conselho): quem, quando, porquê, a nota antes e depois. Cada professor só vê as disciplinas e turmas que lhe estão atribuídas.
- **Desistências:** a secretaria regista-as na turma («Desistência»), com o motivo, separadas das matrículas anuladas por erro.

---


### Contas dos encarregados

O encarregado entra com o **número de telemóvel** e a palavra-passe que a escola lhe dá, que pode mudar no perfil quando quiser. Não precisa de email.

- **A conta nasce com a matrícula.** Na «Nova matrícula», a opção «Criar o acesso do encarregado ao portal» vem ligada. Ao matricular, aparece logo o **código de activação** (por exemplo `K7QM-4XPA`), com três saídas:
  - **Enviar por WhatsApp**: abre o WhatsApp com a mensagem pronta para o número do encarregado (ligação, código e validade);
  - **Imprimir folha com QR**: uma folha com o nome do encarregado, os educandos, os passos e o QR, que abre a página «Activar a conta» com o código já escrito;
  - **Copiar mensagem**, para outro meio.
- **Activar a conta** (`#/activar`): telemóvel, código e a palavra-passe escolhida (pelo menos 8 caracteres). No fim aparece o **código de recuperação** (mostrado uma só vez) e o convite para **instalar o PJschool no ecrã inicial** do telemóvel (botão «Instalar» no Chrome/Edge; passos para Android e iPhone).
- **Recuperar a palavra-passe sozinho** (`#/recuperar`): telemóvel, código de recuperação e a nova palavra-passe. Sai um código de recuperação novo e o antigo deixa de valer. Se também perdeu o código de recuperação, a secretaria dá-lhe um código de activação novo, que repõe a palavra-passe.
- **O mesmo telemóvel na mesma escola é a mesma pessoa.** Ao escrever o número na matrícula ou em «Acrescentar encarregado», aparece «Este número já é de …» e o aluno fica ligado ao encarregado que já existe. Uma conta mostra todos os educandos; os registos repetidos de antes também ficam ligados à conta quando o encarregado a activa.
- **Na ficha do aluno**, cada encarregado mostra o estado: *sem acesso*, *código entregue* ou *acesso activo*, com «Dar acesso ao portal», «Enviar outro código» ou «Novo código».
- **Na turma**, o cartão «Encarregados no portal» mostra quantos já têm acesso activo, quantos têm código e quantos faltam, a lista por aluno e o botão **«Folhas de acesso dos encarregados»**: uma folha com QR para cada encarregado ainda sem conta, duas por página A4, para entregar na reunião de pais. Vêem-no a secretaria, a direcção e o director dessa turma (que o tem também no separador «Alunos» do seu painel, onde pode enviar o código a um encarregado da turma).
- **Pedir acesso** (`#/pedir-acesso`): o encarregado escreve o nome, o n.º de processo do aluno e o telemóvel. A resposta é sempre a mesma (não revela se o aluno existe). A secretaria vê «Pedidos de acesso ao portal» no Início e na página «Alunos → Pedidos de acesso»; só pode aprovar quando o número do pedido está na ficha do aluno. Ao aprovar, sai o código, com o WhatsApp e a folha.
- **Segurança:** na base de dados ficam só os HMAC dos códigos. O código de activação serve uma vez e vale 30 dias na primeira activação; para quem já tem conta (repor a palavra-passe), vale 72 horas e anula os códigos anteriores por usar; o de recuperação serve uma vez. Os erros são genéricos («Telemóvel ou código incorrectos…») e as páginas públicas têm limite de tentativas. Cada código criado fica na auditoria. O email continua a servir para entrar, se a escola o tiver registado.

## 4. Documentos em PDF

| Documento | Modelo |
|---|---|
| **Mini-pauta** (do trimestre e final) | Modelo da escola: N.º, nome e sexo; MAC, provas e MT dos três trimestres; MFD (ou CAP, PF e CF); e o Perfil de Aproveitamento de cada trimestre, com as assinaturas do professor e do director de turma. Capturas: `docs/capturas/mini-pauta/` |
| **Pautas** trimestral e final | A4 paisagem, com assinaturas do director de turma e do director |
| **Lista da reunião de pais** | Turma, director de turma e data; cada aluno com o encarregado, o telefone e o espaço para a assinatura |
| **Termo de frequência e aproveitamento** | Modelo da escola: dois anos lado a lado, Ct/F por trimestre, CAP, CPE, CF, OBS |
| **Declaração de frequência** | Matrícula, classe, turma e turno no ano activo, com finalidade opcional |
| **Declaração com notas** | Médias dos trimestres publicados e, no fim do ano, notas finais por extenso e situação |
| **Boletim do trimestre** | Portal do aluno e do encarregado: MT de cada trimestre publicado, faltas, média, situação no 3.º trimestre e assinaturas |
| **Recibo de pagamento** | Numerado por escola e ano, com o valor por extenso; marca ANULADO se for anulado |
| **Certificados dos quatro ciclos** | Os modelos do MED do Ensino Primário, do I Ciclo, do II Ciclo geral e do II Ciclo técnico-profissional, com o artigo 109.º da LBSEE 17/16 e as médias por extenso |

**Certificados:**
- são numerados (N.º 1/2026);
- "Verificar dados" mostra o que falta antes de emitir;
- há um **rascunho** sem número para conferir;
- a média de cada disciplina conta só as classes em que a disciplina existe («—» nas outras);
- no **II Ciclo**, as disciplinas aparecem agrupadas por componente de formação (escolhido no plano curricular) e a área ou especialidade é o curso;
- no **técnico-profissional**: Média Anual, PAP (nota do TFC), estágio (NEC) e Classificação Final do Curso = (4×MA + PAP + NEC) / 6;
- o ciclo vem sugerido pela classe do aluno;
- a reimpressão é igual ao original, e os certificados **nunca se apagam**.

Capturas: `docs/capturas/certificados/`.

---

## 5. Segurança e privacidade

- **Separação entre escolas:** cada escola só vê os seus dados. Esta separação é garantida três vezes: pelo perfil, por cada recurso pedido e pela própria base de dados.
- **Contas e sessões:**
  - palavras-passe guardadas de forma irreversível (bcrypt);
  - palavra-passe gerada pelo sistema, mostrada uma só vez; a pessoa pode mudá-la no Perfil (não é obrigada);
  - bloqueio ao fim de 10 tentativas falhadas com o mesmo email, telemóvel ou n.º de processo (15 minutos), além de um limite por rede;
  - palavras-passe óbvias recusadas (sequências como 12345678 e as mais usadas);
  - mudar a palavra-passe termina as sessões abertas noutros aparelhos;
  - recuperação por email só para emails confirmados, com ligações de uso único que caducam (1 hora; a de confirmação, 7 dias); a base de dados guarda só o resumo SHA-256 do código, e a resposta não revela se o email tem conta;
  - o director de turma só envia o código do portal a quem ainda não activou a conta; repor o acesso de uma conta activa é com a secretaria;
  - entrada pelo perfil certo: uma conta só entra pela opção do seu perfil (a da administração não entra como professor); a mensagem de email ou palavra-passe errados é a mesma nos dois casos, para não revelar que emails estão registados;
  - sessões que expiram.
- **Dados que nunca se apagam:** notas, matrículas, faltas e documentos. A **auditoria** regista quem alterou o quê e quando.
- **Lei n.º 22/11:**
  - o professor não vê a morada nem o documento dos alunos;
  - o administrador da plataforma só vê totais;
  - há uma política de privacidade e uma cópia de segurança semanal.

---

## 6. Em números

| | |
|---|---|
| Rotas na API | 149 |
| Ecrãs | 35 |
| Requisitos funcionais documentados | 94 |
| Migrações da base de dados | 18 |
| Testes automáticos da API | 336 |
| Testes automáticos do front-end | 68 |
| Fluxos testados num browser real | 78 |

Os testes correm sozinhos no GitHub Actions a cada alteração.

**Tecnologia:**
- **Front-end:** Vue 3 e Bootstrap, servido pelo Caddy na VPS da Hostinger.
- **API:** Node.js 24 e Express 5, no Render.
- **Base de dados:** PostgreSQL, no Neon.

---

## 7. O que ainda não faz

- **Pagamentos online** (Multicaixa Express, referências) e pagamentos parciais: os pagamentos registam-se na secretaria.
- **Envio de avisos por email ou SMS:** por agora, os avisos ficam no portal.
