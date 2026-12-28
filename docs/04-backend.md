# Fase 4: Back-end (API)

**Projeto:** PJschool, sistema de gestão escolar (Angola, várias escolas)
**Estado:** proposta para aprovação
**Data:** 2026-11-08
**Código:** [api/src](../api/src) · Contrato: [openapi.yaml](openapi.yaml)

---

## 1. O que está feito

- **107 rotas em `/api/v1`**, que cobrem todos os requisitos (RF01–RF68), obrigatórios e desejáveis.
- **172 testes automáticos:**
  - 11 unitários;
  - 24 da base de dados;
  - 137 de integração com Supertest, que fazem pedidos HTTP reais à API sobre um PostgreSQL em memória.
- **Node.js 24 e Express 5:** as excepções em funções `async` vão directamente para o tratamento central de erros, sem `try/catch` em cada rota.

| Módulo | Rotas | Requisitos |
|---|---|---|
| Sistema e autenticação | `/saude`, `/auth/login`, `/auth/eu`, `/auth/renovar`, `/auth/palavra-passe`, `/auth/activar`, `/auth/recuperar`, `/auth/pedido-acesso` | RF05, RF06, RF50 |
| Plataforma | `/plataforma/escolas`, `…/:id`, `…/:id/director` | RF01–RF04 |
| Utilizadores | `/utilizadores`, `…/:id`, `…/:id/repor-palavra-passe` | RF07–RF09 |
| Estrutura | `/anos-lectivos`, `/catalogo/classes`, `/classes`, `/cursos`, `/disciplinas`, `/planos-curriculares`, `/catalogo/cursos`, `/catalogo/disciplinas`, `/escola` | RF10–RF14, RF68 |
| Pessoas | `/alunos`, `/alunos/:id/encarregados`, `/encarregados`, `/encarregados/por-telefone`, `/professores`, `…/acesso-portal`, `…/codigo-acesso`, `/turmas/:id/acessos-encarregados`, `/turmas/:id/encarregados` (e `/pdf`), `/pedidos-acesso` | RF15–RF18, RF50, RF74 |
| Turmas e matrículas | `/turmas`, `/turmas/:id/atribuicoes`, `/matriculas`, `/matriculas/novas`, `/matriculas/importacao`, `/matriculas/confirmacoes`, `…/mudar-turma`, `…/anular` | RF19–RF23, RF44, RF45 |
| Avaliação | notas, exame, avaliações descritivas, publicar, correcções, pautas (JSON, CSV e PDF) | RF24–RF34 |
| Assiduidade | faltas em lote, listagem, justificação, resumo, faltas vermelhas | RF35–RF37, RF64, RF65 |
| Distribuição e autorizações | `/distribuicao`, `/escola/autorizacao-turmas`, `/utilizadores/importar` | RF101–RF103 |
| Documentos | mini-pauta, termo, certificados (prévia e rascunho), declarações, histórico escolar, reimpressão | RF46–RF48, RF55, RF56 |
| Pagamentos | `/financas/rubricas` (+ `/gerar`), `/alunos/:id/financas`, `…/cobrancas`, `…/pagamentos`, `/pagamentos/:id/recibo`, anulações, `/financas/dividas`, `/financas/resumo` | RF57–RF62 |
| Facturação electrónica (em preparação) | `/facturacao/dados-fiscais`, `/facturacao/estabelecimentos`, `/facturacao/rubricas`, `/facturacao/chave`, `/facturacao/facturas/:id`, `/facturacao/facturas/:id/impressoes`, `/facturacao/facturas/:id/notas-credito`, `/facturacao/facturas/:id/substituir`, `/facturacao/acompanhamento`, `/facturacao/series`, `/facturacao/contingencias/:id/avisada`, `/facturacao/diferencas/:id/vista`, `/facturacao/diferencas/:id/recusa`, `/facturacao/pagamentos/:id/facturar`, `/facturacao/adiantamentos/:id/facturar`, `/portal/facturas/:id/impressoes`, `/plataforma/escolas/:id/facturacao` | RF106, RF107, RF110, RF112 a RF119 |
| Portal | `/portal/educandos`, `/portal/alunos/:id`, `/portal/pagamentos/:id/recibo`, `/portal/avisos` | RF51, RF54, RF63, RF66, RF67 |
| Auditoria | `/auditoria` | RF39 |
| Estágio e TFC (13.ª) | `/estagios`, `/estagios/:id`, `/estagios/:id/tfc` | RF40–RF43 |
| Painel do director | `/painel` | RF38 |

**Avisos:** criam-se na mesma transacção da acção que os origina (publicar, registar faltas, pagar, anular). A chave de cada aviso (por exemplo `recibo:<id>`) impede repetições. Os avisos de propina em atraso criam-se quando o portal é aberto, porque não há uma acção que os origine.

**Pagamentos:** os valores são `numeric(12,2)` na base de dados e as contas fazem-se em cêntimos inteiros no JavaScript. O número do recibo é atribuído com a linha da escola bloqueada (`FOR UPDATE`), para dois pagamentos ao mesmo tempo não terem o mesmo número.

**Factura-recibo (em preparação):** `RegistarPagamento` confirma a factura antes de gravar o pagamento e emite-a no fim, na mesma transacção (`aplicacao/facturacao/FacturacaoDosPagamentos.js`). Os bloqueios seguem sempre esta ordem: cobranças, rubricas, dados fiscais, estabelecimento, escola, séries (a de facturas-recibo antes da de adiantamento, e as duas antes da de notas de crédito). Os ecrãs do director bloqueiam o que mudam e só depois a escola; ao contrário, os dois podiam travar-se.

**Regras das escolas (em preparação):**

- **Dividir um pagamento** (`FacturaDoPagamento.dividir`): o que já se prestou e as multas vão na factura-recibo; os meses por começar, na de adiantamento (FA). Um papel é um só, e regista-se numa factura-recibo com tudo.
- **Regularizar** (`RegularizacaoDeAdiantamentos`): segura o pagamento e depois bloqueia a FA, pela ordem de quem o anula. Emite a factura-recibo de cada mês que começou e a nota de crédito que o abate (Decreto Presidencial 71/25, artigo 8.º, n.º 10). Só com a FA já válida na AGT. Corre no enviador, de hora a hora, e no pedido do director. Uma factura de um mês que a AGT rejeite substitui-se à mão, como as outras. A família vê-a no portal, mas não recebe um aviso por cada mês.
- **Por facturar:** só com a emissão parada. `PrazoDeFacturacao` conta 5 dias úteis sem os feriados, por isso pode avisar cedo, nunca tarde. A factura leva a data do dia e a linha a do pagamento.
- **O que não está confirmado** está em `RegrasFiscais` (domínio) e em `fiscal_escolas`. A primeira opção de cada regra é a que vale por omissão. Uma FR com vários meses (`adiantados = factura_recibo`) é uma pergunta por responder à AGT.
- **Cabinda:** a região que vai para a AGT sai da taxa da linha (1% ou 2%: `AO-CAB`). Não se distinguem os bens do Anexo III do Código do IVA, que não têm a taxa reduzida.
- **Data do papel** (`papel_data = papel`): só no ano em curso, porque as séries do ano anterior já fecharam, e nunca antes da adesão. A série do papel é a única em que as datas podem andar para trás.
- **Relatórios** (`RepositorioTesouraria`): somam-se movimentos. Um pagamento conta no dia em que se recebeu e uma nota de crédito no dia dela, a abater. A factura e a nota que regularizam um adiantamento não contam: o dinheiro já tinha entrado.

**Facturas que ninguém pode alterar (em preparação):** a factura grava-se com as linhas e fecha-se logo, ainda com a série bloqueada: `FechoDoDocumento` lê o que ficou na base, tira-lhe o SHA-256 junto com o resumo da factura anterior da série e guarda os dois. Daí em diante os gatilhos da migração 065 só deixam avançar o estado. Como quem é dono das tabelas pode desligar um gatilho, `VerificarFacturas` refaz as contas todas:

- **Comando:** `npm run verificar-facturas` (ou `node scripts/verificar-facturas.js` no contentor da API), com o `DATABASE_URL` da API. Passa por todas as escolas com séries, mesmo com o módulo desligado. Sai com 0 se estiver tudo certo, 1 se não conseguiu verificar alguma e 2 se alguma tiver alterações. O enviador corre-a todos os dias, na primeira volta depois das 2 da manhã de Angola, só para as escolas ainda por verificar nesse dia (decisão de 27 dez 2026). Enquanto ele não estiver ligado no servidor, corre à mão.
- **O que encontra:** um documento alterado, uma assinatura que não é da chave da escola ou não corresponde ao documento, uma cadeia refeita (compara com o último resumo que a verificação anterior viu), um número em falta, um número a mais.
- **O que acontece:** o resultado fica em `fiscal_verificacoes`. Com um problema, a emissão da escola pára e os pagamentos ficam em `fiscal_por_facturar` com o motivo `emissao_parada`. Volta quando outra verificação passar, o que obriga a repor o que foi mudado (a partir de uma cópia de segurança); não há botão para ignorar.
- **O que não cobre:** quem tiver acesso total à base pode alterar a última factura e refazer-lhe o resumo antes da verificação seguinte. Numa já assinada, a assinatura denuncia-o, porque a base não chega para assinar outra vez, a menos que troquem também a chave pública guardada; só a cópia na AGT fecha isso, quando o enviador falar com ela. A assinatura cobre os oito campos da AGT (número, NIF, tipo, data, cliente e totais), não as linhas. O estado do documento não entra no resumo, porque muda.
- **Uma coluna nova** em `fiscal_documentos` ou `fiscal_linhas` fica protegida pelo gatilho sem mais nada; um teste obriga a decidir se entra no resumo (`dominio/facturacao/ConteudoFiscal.js`).

**Chaves e assinatura (em preparação):** cada escola assina com a chave privada que a AGT lhe deu. Quem a tiver pode facturar em nome da escola, por isso há dois lados que nunca se juntam:

- **A API só sabe guardar.** `GuardarChave` lê a chave colada (`infra/facturacao/ChavePrivada.js`), cifra-a com `CofreFechado` e grava-a em `fiscal_chaves`. O cofre fechado só tem a chave pública do cofre: nem com a base inteira se volta a obter a chave. O envelope está preso à escola, ao NIF e ao ambiente, e copiado para outra escola não abre. A chave passa uma vez pela memória do processo, no pedido em que é guardada; não vai para a auditoria (só a impressão digital), para os registos nem para as mensagens de erro.
- **O enviador assina** (`aplicacao/facturacao/envio/AssinarDocumentos.js`), com um `CofreAberto`. Reserva os documentos por assinar (`FOR UPDATE SKIP LOCKED`), refaz o resumo de cada um, assina e passa-o a `por_enviar`. Um documento alterado não se assina. Nada do que a API carrega chega a este código, e há um teste que segue os `import` e o confirma. Enquanto o enviador não estiver ligado, as facturas ficam `por_assinar`.
- **Formato** (`infra/facturacao/jws.js`, `camposAgt.js`): JWS compacto com RS256, como manda a documentação da AGT, versão 2 (Portal do Parceiro, «Estrutura das Assinaturas Digitais», lida a 27 dez 2026). O cabeçalho leva `typ: JWT`; os exemplos da AGT trazem `JOSE`, e muda-se em `Assinador`. O limite de 256 caracteres que uma tabela da AGT indica contradiz o texto e o exemplo dela, e não se aplica.
- **Trocar a chave:** gerar chaves novas no portal da AGT inutiliza as antigas. Guardar a nova termina a anterior e pára o que estava assinado e fora de um envio; o enviador assina-o outra vez. O que já foi enviado, ou pode ter sido, fica como está.
- **Em ensaio** (`simulado`), a chave não vem da AGT: o enviador cria uma por NIF. Uma chave verdadeira é recusada, para nenhum ensaio sair assinado com ela.

| Variável | Onde | Para quê |
|---|---|---|
| `FACTURACAO_COFRE_PUBLICA` | API | A chave pública do cofre (RSA de 3072 bits ou mais), numa linha de base64. Sem ela, a API não aceita chaves de escolas |
| `FACTURACAO_COFRE_PRIVADA` | **Só no enviador**, com cópia fora do servidor | Abre as chaves das escolas. Perdê-la obriga todas as escolas a guardar a chave outra vez |
| `FACTURACAO_PROGRAMA_PRIVADA` | **Só no enviador** | A chave do produtor, com que se assina a identificação do programa |

| `FACTURACAO_PROGRAMA_NOME`, `FACTURACAO_PROGRAMA_VALIDACAO` | Enviador e API | O nome e o número de validação com que o programa está registado na AGT. Na API vão no rodapé das facturas: as duas ou nenhuma, e só fazem falta em produção |
| `ENVIADOR_PAUSA_MS` | Enviador, opcional | Quanto descansa quando não há nada para fazer. Por omissão, 500 |

A API recusa arrancar se encontrar uma das duas privadas no seu ambiente. Nenhuma destas variáveis está hoje no servidor.

**Enviador (em preparação, desligado):** `src/enviador.js` é um processo à parte, com a imagem da API e outro comando (`npm run enviador`). Não atende pedidos. Tem sete trabalhos, cada um ao seu ritmo (`aplicacao/facturacao/envio/Enviador.js`): assinar, enviar, tratar das séries, facturar os meses adiantados que começaram, conferir com a AGT, verificar as facturas uma vez por dia e avisar das atrasadas. A AGT em baixo não atrasa as assinaturas, de que depende o PDF.

- **A fila são os próprios documentos.** `PrepararEnvio` junta até 30 documentos `por_enviar` de um NIF, confere outra vez o resumo e a assinatura de cada um, e grava o pedido inteiro em `fiscal_envios` antes de alguém o entregar. O id do envio é o identificador único que a AGT recebe, e o corpo nunca muda.
- **Entregar e perguntar** (`TratarEnvio`): reserva o envio por 2 minutos, larga a base de dados, fala com a AGT (30 s no máximo) e regista a resposta numa transacção (`RegistarResposta`). Quem perdeu a reserva não regista nada. Se cair a meio, a reserva passa e outro repete o mesmo pedido, que a AGT reconhece pelo identificador. Podem correr vários ao mesmo tempo.
- **Esperas:** 5 s depois de falhar uma entrega e 10 s antes da primeira pergunta, a dobrar até 30 minutos. Só há um envio por entregar por NIF: com a AGT em baixo, as facturas novas juntam-se para o seguinte.
- **Chave por provar:** enquanto a AGT não aceitar uma factura assinada com a chave, vai uma de cada vez. Uma chave errada gasta um número e não trinta.
- **Recusas que não são culpa da factura:** abrem uma linha em `fiscal_paragens` e os documentos ficam `parado`, com o mesmo número. As da chave terminam sozinhas quando o director guarda outra. As outras (`adesao`, `programa`, `serie`, `tecnico`) resolvem-se fora do programa e depois corre-se `npm run retomar-envios -- <código da escola>`. A do programa pára todas as escolas; a da série, só essa série.
- **Na dúvida não adivinha.** Uma resposta que não se percebe conta como não ter havido resposta. Um documento de que a AGT não falou continua `enviado` e volta-se a perguntar. Num «já registado» (E09) vale o que a AGT decidiu no pedido em que ele entrou.
- **`LigacaoAgt`** (Adapter, `infra/facturacao/agt/`) é a única que conhece os campos e os códigos da AGT (versão 2 da documentação, «Solicitar Registo de Documento» e «Obter Estado», lida a 27 dez 2026). Só existe `LigacaoAgtSimulada`, dentro do processo, para as escolas em `simulado`: nada sai para a internet, e um teste confirma que o código não conhece nenhum endereço da AGT. Nos ambientes `testes` e `producao` as facturas assinam-se e esperam. A ligação verdadeira precisa de ordem do responsável e da conta de parceiro.
- **O simulador** (`LigacaoAgtSimulada` e `infra/facturacao/agt/simulador/`) responde como a documentação diz que a AGT responde. `ConferenciaAgt` confere a forma do pedido, as três assinaturas (programa, factura e pergunta), as linhas, os impostos, as somas e o NIF do cliente, com contas próprias (`contasAgt.js`): se usasse as do domínio, um erro nelas passava. As chaves públicas das escolas vêm da base de dados, porque não há portal onde as ir buscar. O que só a AGT sabe (se o NIF existe, a certificação, a série, a data de adesão) pede-se com uma ordem.
  - **Ordens de ensaio**, só nos testes: `agt.ordens.rejeitar('E11').demorar(3).cairDepois('registarFactura')`. Há também `penalizar`, `recusar`, `cancelar`, `cairAntes`, `calar`, `repetir`, `esperar` e `seguinte`, e `cairTudo` (até a mandar voltar) e `negar` para as séries e as listas. Cada ordem gasta-se quando se cumpre. No enviador a correr ninguém as dá.
  - **O que a AGT não esclarece** está em `regrasDaAgt.js`, cada ponto com o valor que nos parece mais provável. Quando ela responder, muda-se ali, e os testes que falharem dizem o que tem de mudar no resto.
  - Não dá valor fiscal a nada: uma factura «válida» para ele continua `simulado` e a sair como «sem valor fiscal». Esquece tudo quando o processo reinicia.
- **Diferença para o projecto:** o E06 é «data do pedido fora do período permitido» na documentação da AGT, e não «a escola não aderiu» (esse é o E28). Um pedido antigo faz-se de novo com a hora certa; se era recente, o relógio está errado e os envios param.
- **Módulo desligado:** não há facturas novas, mas as já emitidas seguem até ao fim, porque a lei as obriga a chegar à AGT.
- **Registos:** só o código da escola, os números das facturas e os códigos de erro. Um aviso às 2 horas sem resposta e outro, «URGENTE», às 12. Ficam nos registos do contentor, para a equipa. O director vê o mesmo no ecrã dele, que não depende do enviador.
- **Custo:** pergunta à base de dados de meio em meio segundo, por isso o Neon deixa de adormecer enquanto o enviador estiver ligado.

**Factura em papel (em preparação):** `ImprimirFactura` (`aplicacao/facturacao/impressao/`) dá o PDF em A4 ou em talão de 80 mm. `ImpressaoFiscal` (domínio) decide o que o papel diz e `pdf/documentos/factura.js` só desenha.

- **Original e 2.ª via:** imprimir é um `POST`, porque gasta o original. O PDF faz-se primeiro e só depois se regista em `fiscal_impressoes`: se ele falhar, o original não se perde. Dois pedidos ao mesmo tempo dão um original e uma 2.ª via. O registo quer dizer que o PDF saiu do servidor, não que alguém o imprimiu.
- **Quando sai:** depois de assinada. Enquanto o enviador não estiver ligado no servidor, as facturas ficam `por_assinar` e não há PDF.
- **Antes de imprimir** refaz o resumo e confere a assinatura. Funciona com o módulo desligado, para as facturas já emitidas.
- **Código QR** (`pdf/qr.js`, `infra/facturacao/consultaAgt.js`): o endereço da consulta no Quiosque da AGT, com o NIF e o número, na menor versão em que cabe, correcção M, desenhado em vectores. O decreto manda a versão 4, onde só cabem 62 caracteres, e o endereço tem mais de 100. Falta o logótipo da AGT ao centro, que ela tem de fornecer.
- **Rodapé:** os caracteres 1, 11, 21 e 31 da assinatura e o programa. É a regra do regime antigo, por confirmar. «Processado por programa validado» só em produção.

**Anular e corrigir (em preparação):** `CorreccaoDeDocumentos` (`aplicacao/facturacao/`) emite as notas de crédito e os documentos que ficam no lugar de um rejeitado, com a mesma `EmissaoFiscal` das facturas: número, resumo, assinatura e envio são os de qualquer documento.

- **Anular um pagamento** (`financas/Anulacoes.js`): sem factura, ou com uma que a AGT recusou, é como antes. Com facturas válidas, sai na mesma transacção uma nota de crédito por cada uma, pelo que ainda vale. Se alguma, ou uma nota dela, ainda espera resposta, recusa, porque não se sabe o que há para desfazer. Uma factura de ensaio, de quando a escola experimentava, não prende o pagamento.
- **A factura só passa a `anulado` quando a AGT aceita a nota.** Se a recusar, a factura continua válida e a nota aparece ao director, que emite outra.
- **Devolver parte** é por linha da factura, com o IVA dentro. O que falta devolver de cada linha conta-se das notas que não foram recusadas. Não muda o pagamento nem as cobranças: espera pelo contabilista. Devolver tudo de uma vez recusa-se, porque isso é anular.
- **Substituir** refaz as linhas com as rubricas de hoje, porque o erro podia ser delas, e confere que o total é o do pagamento.
- **Pedidos ao mesmo tempo:** cada caso de uso bloqueia primeiro a factura e só depois pergunta o que já existe. A base de dados confere tudo outra vez (migração 069).
- **Ecrã do director** (`AcompanharFacturas`): lê o estado na altura, sem guardar avisos. `infra/facturacao/explicacaoAgt.js` traduz os códigos da AGT e diz de quem é o passo seguinte.
- **Por confirmar na AGT:** se `debitAmount` se arredonda para cima ou se corta (a documentação diz as duas coisas; cortamos), e com que código recusa um `rejectedDocumentNo` errado. Estão em `regrasDaAgt.js`.

**Falhas, passagem de ano e cópias repostas (em preparação):** a base de tudo é `SituacaoDaEmissao` (domínio), que diz se a escola pode emitir e se é em contingência. A emissão pergunta-lhe antes de cada documento, por isso não depende de o enviador estar a trabalhar.

- **Séries** (`PedirPrimeirasSeries`, `envio/PedirSeries.js`): `SeriesNecessarias` diz quais fazem falta, e cada uma que falta é uma linha em `fiscal_pedidos_series`. Um pedido sem resposta repete-se igual; um recusado espera um dia ou pelo director. Se a escola trocou de chave com o pedido a caminho, a recusa não conta e repete-se logo. Quando faltam 500 números, ou um quinto se a série for pequena, pede-se a seguinte, que entra ao serviço depois do último número. Não se estende uma série, porque a AGT fala nisso mas não diz como.
- **Contingência:** começa quando a AGT não recebe facturas há uma hora, com um envio a falhar, e acaba na primeira entrega a que ela responde. Uma recusa é uma resposta, não uma falha. Sem série de contingência, continua-se na normal.
- **60 dias:** contam-se só enquanto há facturas à espera e a AGT não responde a nada. Uma escola parada nas férias não está sem comunicar.
- **Papel e duplicados** (`facturaAnterior` ao registar um pagamento): o documento leva a data do servidor, ou a do papel se a escola o escolher (`RegrasFiscais`), e a nota «Regista a factura em papel, série A n.º 17, de 04/02/2027», com o número da autorização da AGT. Só há esta escolha no ecrã quando a escola tem a série.
- **Cópia reposta** (`RegistarReposicao`, `envio/ConfirmarReposicao.js`): o procedimento está em docs/10-vps-hostinger.md, secção 3-B. `ConfirmarReposicao` percorre as listas da AGT, guarda em `fiscal_recuperados` o que ela tem e nós não, e só então fecha as séries. A emissão abre quando chegarem as novas.
- **Conferência** (`envio/ConferirDia.js`): depois das 4 da manhã, porque as facturas da véspera já tiveram tempo de chegar. Se a AGT tiver números à frente dos nossos, foi porque se repôs uma cópia sem o dizer: fecha a emissão e confirma como se fosse registada. Nas escolas com o mesmo NIF, as séries das outras ficam de fora.
- **Ordem dos bloqueios:** a chave antes dos documentos, também ao assinar; os dados fiscais antes dos pedidos de séries, e estes antes das séries. `tests/bd/` corre-o em PostgreSQL com três enviadores e oito caixas.
- **Por confirmar na AGT:** quanto tempo de falha basta para a contingência, como se informa a AGT dela, se dá duas séries de contingência do mesmo tipo e ano (usamos uma para o papel) e que data leva a factura que regista um papel.

**Estágio e TFC:** só na 13.ª classe e um por matrícula. A nota do estágio e o TFC são da coordenação (a secretaria regista o estágio). A nota da defesa exige a data da defesa.

**Painel:** só números agregados, sem nomes de alunos. Usa as mesmas regras de transição da pauta final.

---

## 2. Como cada pedido é tratado

```
helmet → cors → express.json (100 kb) → req.bd
  → rota: exigirAutenticacao → exigirPerfil(...) → validar(Zod) → controlador → serviço → PostgreSQL
  → tratarErros (formato único { mensagem, codigo, detalhes? })
```

- **`exigirAutenticacao`:** verifica o JWT e lê o utilizador **da base de dados** em cada pedido. Daí vêm o perfil, a escola, o estado da conta e da escola, a ficha de professor e as turmas que dirige. Ninguém é obrigado a trocar a palavra-passe: na primeira entrada com a gerada, `trocar_palavra_passe` (ainda não entrou) passa a `senha_gerida` (usa a gerada) e fica na auditoria (`primeira_entrada`).
- **Envios repetidos (`Idempotency-Key`):** nos pedidos que gravam (POST, PUT, PATCH), o cliente manda uma chave única. A primeira vez o pedido é tratado e a resposta 2xx fica guardada em `pedidos_idempotentes`; um reenvio com a mesma chave recebe a mesma resposta (cabeçalho `Idempotent-Replayed: true`) sem gravar outra vez. Um erro liberta a chave. A chave é de cada utilizador e só vale para o mesmo método e caminho (`422` noutro pedido, `409 EM_CURSO` se o primeiro ainda estiver a correr). É o que garante que um pagamento feito sem internet não fica em duplicado quando a rede volta.
- **`POST /auth/renovar`:** troca um token ainda válido por um novo (7 dias, `JWT_EXPIRA`). A aplicação chama-o de hora a hora enquanto há rede, para a sessão guardada no telemóvel não expirar a meio do uso.
- **`exigirPerfil`:** primeira barreira, por perfil.
- **Serviços:** segunda barreira, por recurso. Por exemplo: é o professor desta disciplina nesta turma? É o director desta turma? O recurso pertence à escola do utilizador? Se não pertencer, a resposta é **404**.
- **Base de dados:** terceira barreira. As chaves estrangeiras compostas `(escola_id, …)` impedem misturar escolas.

---

## 3. Segurança (OWASP Top 10 2021)

| Risco | Medida no código | Teste |
|---|---|---|
| A01 Controlo de acessos | Perfil + verificação por recurso + isolamento por escola; 404 para outra escola | `isolamento-permissoes.test.js` (14) |
| A02 Falhas criptográficas | bcrypt custo 12; JWT HS256 com segredo ≥ 32 caracteres; TLS no Neon e no Render | `autenticacao.test.js` |
| A03 Injecção | SQL sempre parametrizado (`$1, $2…`); nomes de colunas só a partir de esquemas Zod e de uma expressão regular | "injecção SQL na pesquisa é tratada como texto" |
| A04 Desenho inseguro | Atribuição em massa impossível (Zod descarta campos); o director não cria outro director; `escolaId` do cliente é ignorado | "Atribuição em massa" (2) |
| A05 Configuração | helmet, `X-Powered-By` desligado, CORS com lista branca, limite de 100 kb, variáveis validadas no arranque | `seguranca.test.js` (5) |
| A07 Autenticação | Mensagem genérica; hash fictício quando o email não existe; 20 falhas por IP e 10 por identificador em 15 min; palavras-passe fracas recusadas; versão da sessão no token (mudar a palavra-passe termina as outras sessões); algoritmo fixo, `issuer` e `audience`; `alg: none` recusado | `autenticacao.test.js` (13), `seguranca-contas.test.js` |
| A03 Injecção (CSV) | Na pauta em CSV, um texto que comece por `=`, `+`, `-` ou `@` leva um apóstrofo: o Excel não o executa como fórmula | "um nome que começa por = não vira fórmula" |
| A09 Registo | Auditoria só de inserção, com antes, depois e justificação; exportações de pautas registadas | "correcção fica na auditoria", "regista a exportação" |

### Teste de segurança (Dezembro de 2026)

Teste de intrusão à API local, com os dados de teste (sem tocar na produção):
- **Isolamento:** todos os pedidos dos testes repetidos como um utilizador de outra escola e como outro professor da mesma escola (547 tentativas), e mais 1 092 pedidos a todas as rotas com identificadores de outra escola. Nenhum dado saiu da escola a que pertence.
- **Também resistiram:** injecção SQL, atribuição em massa, poluição de protótipo, tokens forjados (`none`, segredo errado, caducados), pedidos grandes, enumeração de contas.
- **Corrigido (migração 019):**

| Gravidade | Falha | Correcção |
|---|---|---|
| Alta | O director de turma gerava um código para um encarregado (ou aluno) com conta já activa e, com ele, mudava a palavra-passe e entrava na conta | O director de turma só dá códigos para a primeira activação; um código criado por um professor nunca repõe a palavra-passe de uma conta que já existe (verificado também na activação) |
| Média | Mudar a palavra-passe não terminava as sessões abertas (até 8 h) | `sessao_versao` no utilizador e `sv` no token; um gatilho muda a versão sempre que a palavra-passe muda |
| Média | Só havia limite por IP, com um contador por rota (5 rotas × 5 tentativas) e sem bloqueio por conta | Um contador por IP para as 5 entradas públicas e bloqueio por identificador (`tentativas_entrada`) |
| Baixa | Palavras-passe como «12345678» aceites | `validacao/palavraPasse.js` (a mesma regra no front-end) |
| Baixa | CSV sem protecção contra fórmulas | Apóstrofo antes de `=`, `+`, `-`, `@` |
| Baixa | Site sem CSP; três botões «Imprimir» com `onclick` em linha | CSP na `<meta>` (`web/csp.js`) e os botões passam a `@click` |

### Utilizadores gerados e acesso mestre (migração 020)

A pedido da direcção, as palavras-passe das contas da equipa passaram a ser **geradas e fixas**. Até à revisão de
segurança (migração 023), havia também uma cópia cifrada para a lista em PDF do director; foi retirada (ver abaixo).
- A palavra-passe é guardada só em **hash bcrypt** (custo 12). É devolvida uma única vez, na resposta que a cria.
- A lista de acessos em PDF é só do director (403 para todos os outros, incluindo os subdirectores), não tem
  palavras-passe, não inclui a conta do próprio director, vai com `Cache-Control: no-store` e cada exportação fica na
  auditoria (`exportar_credenciais`).
- O nome de utilizador (4 números) não é segredo; o bloqueio por identificador (10 falhas) e o limite por IP aplicam-se a ele
  como ao email, com a mesma mensagem genérica («Utilizador ou palavra-passe incorrectos»).
- **Acesso mestre:** só o perfil director (os subdirectores não). Com o trimestre aberto, lança como o professor; fechado ou
  publicado, exige justificação; tudo fica na auditoria (`lancar_director`, `lancar_exame_director`,
  `lancar_descritivas_director`), com o autor, as notas e a justificação.
- **Acesso mestre do director de turma:** só na sua turma, no dia do conselho que a direcção pedagógica libertou (hora de
  Angola) e com a acta aberta; a API confirma-o em cada gravação. Fica na auditoria como `lancar_conselho` e
  `lancar_exame_conselho`, com cada nota antes e depois. Mudar uma nota já votada volta a calcular o voto; com a acta
  fechada, é preciso reabri-la.

### Apagar registos (RF100)

`DELETE` em `/turmas/:id`, `/utilizadores/:id`, `/anos-lectivos/:id`, `/classes/:id`, `/cursos/:id`, `/disciplinas/:id`,
`/planos-curriculares/:id` e `/financas/rubricas/:id` (`services/apagar.js`), com os mesmos perfis que criam cada registo
(as contas só o director). As chaves estrangeiras continuam `RESTRICT`: o serviço verifica primeiro os casos comuns
(alunos na turma, turmas da classe, disciplina nos planos, cobranças da rubrica…) e responde 409 com uma frase para a
pessoa; o que escapar a essas verificações é apanhado na transacção (erro 23503) e traduzido pelo nome da tabela que
ainda usa o registo. A configuração dependente (atribuições, aulas e datas de provas da turma; trimestres; planos;
disciplinas do professor) apaga-se na mesma transacção, e a auditoria guarda o registo antes de ser apagado. Uma conta
que já tenha entradas na auditoria nunca se apaga (a auditoria é só de inserção): desactiva-se. A web não põe estes
pedidos na fila sem rede.

### Revisão de segurança, fase 1 (etapas 01–05)

Checklist no [README](../README.md#revisão-de-segurança-appsec-27-etapas).

| Etapa | Gravidade | Achado | Correcção | Ficheiros |
|---|---|---|---|---|
| 05 | Alta | As palavras-passe geradas tinham uma cópia cifrada (AES) para a lista do director: quem tivesse a base de dados e o segredo da API lia todas, e o director podia entrar como qualquer pessoa da equipa | Só o hash bcrypt; a palavra-passe aparece uma vez, com a folha de acesso para imprimir; a lista em PDF fica sem palavras-passe; a coluna `senha_cifrada` é apagada | `migrations/023_sem_senhas_legiveis.sql`, `services/utilizadores.js`, `pdf/documentos.js`, `UtilizadoresView.vue`, `FolhaAcessoEquipa.vue` |
| 01 | Alta | «Sair» só apagava o token no telemóvel; no servidor valia até 7 dias | Cada token tem um `jti`; `POST /auth/sair` guarda-o em `sessoes_terminadas` até expirar; sem rede, o telemóvel guarda só o `jti` e envia-o a `POST /auth/sair-pendente` | `migrations/022_sessoes_terminadas.sql`, `services/autenticacao.js`, `middleware/autenticacao.js`, `web/src/api/cliente.js` |
| 03 | Média | A API ligava-se à base de dados com o dono das tabelas | Papel `pjschool_app` só com permissões sobre os dados (sem alterar a auditoria nem as tabelas); as migrações usam `DATABASE_URL_MIGRACOES`; os testes de integração correm com o papel | `bd/permissoes.js`, `scripts/migrar.js`, `servidor.js`, `render.yaml`, `docs/06-publicacao.md` |
| 05 | Baixa | Aceitavam-se palavras-passe até 200 caracteres, mas o bcrypt só compara 72 bytes | Máximo de 72 bytes, na API e no front-end | `validacao/palavraPasse.js`, `web/src/util/palavraPasse.js` |
| 01 | Média (aceite) | Sessão de 7 dias | Mantida para o modo sem internet (RF99); compensada pelo «Sair» no servidor | — |
| 01 | Média (aceite) | Token no `localStorage` | Um cookie HttpOnly não funciona entre github.io e onrender.com; a protecção contra XSS e a CSP são revistas nas etapas 07 e 14 | — |
| 03 | Baixa (aceite) | Sem restrição de IP no Neon | O Render gratuito não tem IP fixo; a restrição de IP do Neon é paga | — |

Sem achados: 02 (nenhuma chave no front-end nem no bundle, sem source maps) e 04 (HTTPS obrigatório no Render e no
github.io, HSTS na API).

### Revisão de segurança, fase 2 (etapas 06–10)

| Etapa | Gravidade | Achado | Correcção | Ficheiros |
|---|---|---|---|---|
| 08 | Média | Os bloqueios por tentativas falhadas funcionavam, mas nada ficava registado: um ataque às contas passava despercebido | Cada evento de segurança é uma linha JSON no registo do servidor (no Render: Logs, procurar `seguranca`): `entrada_falhada`, `identificador_bloqueado`, `entrada_recusada_bloqueado`, `sessao_invalida`, `acesso_recusado`, `limite_ip_entrada`, `limite_ip_pedidos`. Leva o tipo, a rota (com os ids trocados por `:id`), o método, o IP, o id do utilizador quando se sabe e, nas entradas, os 12 primeiros caracteres do resumo SHA-256 do identificador. Nunca leva palavras-passe, tokens, códigos, emails, telemóveis nem nomes | `util/eventosSeguranca.js`, `middleware/erros.js`, `middleware/limites.js`, `services/tentativas.js` |
| 06 | Baixa | Uma data impossível (2026-02-31) passava a validação; a base de dados recusava-a e a API respondia 500 | O esquema `data` exige uma data que exista: 400 com «Esta data não existe.» | `validacao/comum.js` |
| 07 | Baixa | Os códigos QR dos cartões e folhas de acesso entravam na página com `v-html` | O QR é uma imagem (`<img src="data:image/svg+xml…">`), que nunca executa scripts; o projecto deixa de ter `v-html`, e um teste impede que volte | `web/src/util/qr.js`, `CartaoAcesso.vue`, `CartaoAcessoAluno.vue`, `FolhasAcesso.vue`, `web/tests/xss.test.js` |
| 10 | Baixa | Na pesquisa de encarregados, `%` devolvia todos os encarregados da escola (não era injecção: o valor já ia como parâmetro) | `%`, `_` e `\` são escapados, como na pesquisa de alunos | `services/pessoas.js` |
| 06 | Baixa (aceite) | Os campos desconhecidos são descartados em vez de recusados | Mantido: só passam os campos de cada esquema (não há atribuição em massa), e recusar faria falhar pedidos guardados na fila do modo sem internet | — |

Sem achados: 06 (todas as rotas validam com Zod; o valor dos pagamentos vem da base de dados; pagamentos com data
futura já eram recusados; corpo até 100 kB), 07 (o Vue escapa o texto; sem `innerHTML` nem `eval`; CSP activa; os
links `tel:`, `mailto:` e WhatsApp têm o esquema fixo; os PDFs não usam HTML), 09 (todas as rotas verificam o perfil
no servidor; as da plataforma exigem `admin_plataforma`) e 10 (todos os valores vão como parâmetros; os nomes de
colunas variáveis vêm de listas fixas ou de esquemas Zod e passam pela verificação `ident()`).

### Revisão de segurança, fase 3 (etapas 11–15)

| Etapa | Gravidade | Achado | Correcção | Ficheiros |
|---|---|---|---|---|
| 12 | Média | Só havia limites na entrada, na activação, na recuperação e nos pedidos de acesso: um token roubado ou um script em ciclo podia gerar PDFs sem parar e deixar a API lenta para todas as escolas | **Geral:** 600 pedidos em 5 minutos, por sessão (o token, resumido) ou por IP sem login; o `/saude` do Render não conta. **Rotas caras** (19 rotas de PDF, CSV, certificados, declarações e importação): 60 em 10 minutos por utilizador, com todas as sessões somadas; as pautas em JSON não contam. Passado o limite: 429 com mensagem clara e os eventos `limite_geral` ou `limite_documentos` | `middleware/limites.js`, `routes/index.js`, `config/ambiente.js` |
| 14 | Baixa | O GitHub Pages não envia cabeçalhos e a CSP numa `<meta>` ignora `frame-ancestors`: outro site podia mostrar o PJschool numa moldura (clickjacking). A API tinha `X-Frame-Options: SAMEORIGIN` | No `index.html`, a página fica escondida até um script confirmar que não está dentro de outro site; `<meta name="referrer" content="no-referrer">`. Na API, `X-Frame-Options: DENY` e `frame-ancestors 'none'` | `web/index.html`, `app.js` |
| 11 | Baixa | Em produção, a API arrancaria com o segredo de exemplo do repositório ou com `CORS_ORIGENS=*`/`localhost` | Recusa arrancar e diz nos Logs qual a variável e porquê, sem escrever o segredo | `config/ambiente.js` |

Sem achados: 11 (`.env` no `.gitignore`, nenhum segredo no repositório, `.env.example` sem valores reais, variáveis
validadas no arranque), 13 (só `https://tonyhih.github.io`, sem `*` e sem credenciais), 14 na API (CSP, HSTS de 1 ano,
`nosniff`, `no-referrer`, sem `X-Powered-By`) e 15 (não se aplica: não há cookies; o token no `localStorage` foi
aceite na fase 1).

### Revisão de segurança, fase 4 (etapas 16–20)

| Etapa | Gravidade | Achado | Correcção | Ficheiros |
|---|---|---|---|---|
| 17 | Média | O código de activação também repõe a palavra-passe de quem já tem conta, valia 30 dias e os anteriores continuavam válidos: um papel perdido abria a conta durante um mês | Para quem já tem conta (encarregado ou aluno), o código novo vale 72 horas e anula os anteriores por usar (de todas as fichas ligadas à mesma conta). Na primeira activação fica igual: 30 dias, e o papel e o WhatsApp podem ter códigos diferentes | `services/acessos.js` |
| 18 | Baixa | Um .xlsx de 5 MB podia descomprimir-se em gigabytes e bloquear o separador de quem o escolhia | Recusa quando o conteúdo descomprimido passa de 50 MB, com uma mensagem clara | `web/src/util/ficheiroLista.js` |
| 20 | Baixa | A palavra-passe provisória do administrador foi escrita nos Logs no primeiro arranque; se nunca for trocada, quem vir os Logs entra como administrador | Em cada arranque, enquanto não for trocada, a API escreve um aviso nos Logs (sem a palavra-passe) | `bd/admin.js`, `servidor.js` |
| 17 | Baixa (aceite) | O código de recuperação pessoal não caduca | Como os códigos de reserva da autenticação em dois passos: só a pessoa o tem, serve uma vez e muda a cada uso | — |

Sem achados: 16 (não se aplica: a sessão vai no cabeçalho `Authorization`, não em cookies; a API só aceita JSON,
por isso um formulário de outro site recebe 400; o CORS recusa a pré-verificação de outras origens), 17 (códigos
aleatórios sem enviesamento, guardados como HMAC, de uso único, com comparação em tempo constante e bloqueio por
identificador e por IP), 18 (não há envio de ficheiros para o servidor: a lista é lida no browser, que verifica o tipo
real e os 5 MB; o servidor valida cada aluno, no máximo 100 de cada vez), 19 (o valor vem sempre da base de dados; a
multa é calculada no servidor; as cobranças ficam bloqueadas durante o pagamento; não há fornecedor externo nem
webhooks) e 20 (`NODE_ENV=production`, erros internos genéricos, sem source maps, o seed recusa correr em produção).

### Revisão de segurança, fase 5 (etapas 21–27)

| Etapa | Gravidade | Achado | Correcção | Ficheiros |
|---|---|---|---|---|
| 21 | Média | Produção sem vulnerabilidades, mas as ferramentas de desenvolvimento e testes tinham 6 avisos (API) e 12 (web), 3 críticos: `vitest` 2 (execução de código pelo `tinypool`, leitura de ficheiros pela interface) e `vite` 6.4.5 (leitura de ficheiros pelo servidor de desenvolvimento). Afectavam o computador de quem programa e o CI, não o site | `vitest` 5.1.2 (API e web), `vite` 6.4.6, `@vue/test-utils` 2.6.0, `ws` corrigido; `glob` e `minimatch` forçados para versões corrigidas (`overrides`). `npm audit`: 0 na API e 0 na web, incluindo desenvolvimento | `api/package.json`, `web/package.json`, `web/tests/sair.test.js` |
| 27 | Baixa | Não havia teste automático de XSS guardado | No e2e, um aluno e um encarregado com nomes `<img onerror>` e `<svg onload>`: aparecem como texto na matrícula, na lista e na ficha, e o código nunca corre | `web/e2e/fluxos.cjs` |
| 24 | Baixa | O repositório é público e nada impedia enviar um segredo por engano | CI «Segurança»: gitleaks em todo o histórico em cada envio (versão fixa, soma verificada, valores ocultos) e `npm audit --omit=dev --audit-level=high` | `.github/workflows/seguranca.yml`, `.gitleaksignore` |

Sem achados: 22 (todos os pacotes são usados), 23 (o GitHub Pages publica só `web/dist`, sem `.env`, `.git`, `.map`
nem cópias; a API não serve ficheiros; o único ficheiro de dados no repositório é a lista de teste com nomes «(teste)»),
24 (gitleaks em 127 commits e procuras próprias por `npg_`, ligações à base de dados com palavra-passe, chaves do Render
e do GitHub e chaves privadas: só o exemplo do `.env.example` e valores inventados nos testes; os 3 BI no histórico são
fictícios; os PDFs-modelo com dados reais nunca foram enviados), 25 (nenhuma chave real apareceu, nada a revogar) e 26
(ver o relatório final).

### Relatório final da revisão de segurança (etapa 27)

Revisão em 5 fases (Dezembro de 2026), com plano aprovado antes de cada alteração. Publicada nos PRs #65 a #69.

| Gravidade | Achados | Corrigidos | Aceites (com justificação) | Em aberto |
|---|---|---|---|---|
| Crítica | 0 | 0 | 0 | 0 |
| Alta | 2 | 2 | 0 | 0 |
| Média | 7 | 5 | 2 | 0 |
| Baixa | 14 | 10 | 4 | 0 |
| **Total** | **23** | **17** | **6** | **0** |

**Corrigidos** (detalhes nas tabelas de cada fase):

| Fase | Etapa | Gravidade | Achado | Ficheiros alterados |
|---|---|---|---|---|
| 1 | 05 | Alta | Cópia cifrada das palavras-passe geradas | `migrations/023_sem_senhas_legiveis.sql`, `services/utilizadores.js`, `pdf/documentos.js`, `UtilizadoresView.vue`, `FolhaAcessoEquipa.vue` |
| 1 | 01 | Alta | «Sair» não terminava a sessão no servidor | `migrations/022_sessoes_terminadas.sql`, `services/autenticacao.js`, `middleware/autenticacao.js`, `web/src/api/cliente.js` |
| 1 | 03 | Média | API ligada à base de dados como dono das tabelas | `bd/permissoes.js`, `scripts/migrar.js`, `servidor.js`, `render.yaml` (e o papel `pjschool_app` criado no Neon) |
| 1 | 05 | Baixa | Palavras-passe acima dos 72 bytes do bcrypt | `validacao/palavraPasse.js`, `web/src/util/palavraPasse.js` |
| 2 | 08 | Média | Tentativas falhadas e bloqueios sem registo | `util/eventosSeguranca.js`, `middleware/erros.js`, `middleware/limites.js`, `services/tentativas.js` |
| 2 | 06 | Baixa | Datas impossíveis davam erro 500 | `validacao/comum.js` |
| 2 | 07 | Baixa | QR com `v-html` | `web/src/util/qr.js` e 3 componentes |
| 2 | 10 | Baixa | `%` na pesquisa de encarregados | `services/pessoas.js` |
| 3 | 12 | Média | Sem limite geral nem limite para PDFs e importações | `middleware/limites.js`, `routes/index.js`, `config/ambiente.js` |
| 3 | 14 | Baixa | Página podia ser mostrada dentro de outro site | `web/index.html`, `app.js` |
| 3 | 11 | Baixa | Produção aceitaria o segredo de exemplo ou CORS inseguro | `config/ambiente.js` |
| 4 | 17 | Média | Código de reposição válido 30 dias, vários em simultâneo | `services/acessos.js` |
| 4 | 18 | Baixa | Bomba zip na importação | `web/src/util/ficheiroLista.js` |
| 4 | 20 | Baixa | Palavra-passe provisória do administrador nos Logs sem aviso | `bd/admin.js`, `servidor.js` |
| 5 | 21 | Média | Ferramentas de desenvolvimento vulneráveis | `api/package.json`, `web/package.json` |
| 5 | 27 | Baixa | Sem teste de XSS guardado | `web/e2e/fluxos.cjs` |
| 5 | 24 | Baixa | Nada impedia enviar segredos para o repositório público | `.github/workflows/seguranca.yml` |

**Aceites** (riscos conhecidos, mantidos por uma razão):

| Etapa | Gravidade | Risco | Justificação |
|---|---|---|---|
| 01 | Média | Sessão de 7 dias | Necessária para o modo sem internet (RF99); compensada pelo «Sair» no servidor, pela versão da sessão (mudar a palavra-passe termina as outras) e pelos limites |
| 01 | Média | Token no `localStorage` | Um cookie HttpOnly não funciona entre github.io e onrender.com; compensado pela CSP, pela ausência de `v-html`/`innerHTML` (com teste) e pelo teste de XSS guardado |
| 03 | Baixa | Sem restrição de IP no Neon | O Render gratuito não tem IP fixo e a restrição de IP do Neon é paga; compensado pelo papel com permissões mínimas e pela ligação com certificado verificado |
| 06 | Baixa | Campos desconhecidos descartados em vez de recusados | Só passam os campos de cada esquema (sem atribuição em massa); recusar faria falhar pedidos da fila sem internet |
| 14 | Baixa | `'unsafe-inline'` nos estilos da CSP | O Bootstrap e o Vue usam estilos em linha; os scripts continuam restritos (só os da aplicação e um hash) |
| 17 | Baixa | Código de recuperação pessoal sem prazo | Como os códigos de reserva da autenticação em dois passos: só a pessoa o tem, serve uma vez e muda a cada uso |

**Testes automáticos dos pontos críticos:**

| Ponto | Onde |
|---|---|
| Permissões (por perfil, por escola, por turma) | `api/tests/integracao/*.test.js` (todas as suites correm com o papel `pjschool_app`), `seguranca.test.js` |
| Sessões e contas | `seguranca-contas.test.js`, `codigos-reposicao.test.js` |
| Limite de pedidos e bloqueios | `limites.test.js`, `seguranca-contas.test.js`, `eventos-seguranca.test.js` |
| Ficheiros (tipo, tamanho, bomba zip) | `web/tests/ficheiroLista.test.js` |
| Injecção SQL | `seguranca.test.js` (pesquisa), `eventos-seguranca.test.js` (`%` e `_`) |
| XSS | `web/tests/xss.test.js` (sem HTML injectado no código), e2e «XSS guardado» |
| Clickjacking e cabeçalhos | `seguranca.test.js`, e2e «moldura de outro site» |
| Configuração de produção | `api/tests/unit/ambiente.test.js` |
| Segredos e dependências | CI «Segurança» (gitleaks e `npm audit`) |

**Para manter:** o CI «Segurança» corre em cada envio; os eventos de segurança estão nos Logs do Render (procurar
`seguranca`, guia em `docs/06-publicacao.md`); repetir esta revisão quando houver um fornecedor de pagamentos, envio de
ficheiros para o servidor ou cookies.

**Lei n.º 22/11 (protecção de dados):** um professor (director de turma) só vê os alunos das turmas que dirige, e não recebe a morada, o documento, o telefone nem a naturalidade do aluno. O administrador da plataforma só vê totais agregados.

---

## 4. Decisões tomadas nesta fase

| Decisão | Motivo |
|---|---|
| Os controladores estão num só ficheiro (`controllers/index.js`), com um adaptador `acao()` | São adaptadores de uma linha (pedido → serviço → resposta); as regras estão nos serviços. **Revisto na fase 2 da arquitectura-alvo:** as notas e pautas passaram a MVC com classes (`controladores/NotasController.js`), ver doc 08, D2 |
| O SQL está nos serviços, sem uma camada de repositórios | As consultas são específicas de cada caso; mais uma camada só duplicava código. **Revisto nas fases 1 e 2:** os módulos migrados usam repositórios que exigem um `ContextoEscola` (`RepositorioNotas`) |
| Migração **002**: falta "anulada" | Ao desmarcar uma falta lançada por engano, ela não se apaga (RNF04): passa a "anulada" e deixa de contar |
| Um utilizador criado com o perfil professor recebe logo a ficha em `professores` | Evita um segundo passo à direcção |
| A pauta final devolve também `motivos` | O director de turma vê porque é que um aluno não transita |
| CSV com `;` e BOM UTF-8 | Abre directamente no Excel em português, com acentos |

**Erros encontrados pelos testes e corrigidos:**
1. A restrição original das faltas não aceitava o novo estado "anulada". Foi corrigida na migração 002.
2. Num `CHECK`, `NULL` conta como verdadeiro (o erro já descrito em 03-dados.md).

---

## 5. Testes

```
✓ tests/unit/avaliacao.test.js                  8   regras de transição
✓ tests/unit/kwanzas.test.js                    3   valores por extenso nos recibos
✓ tests/bd/restricoes.test.js                  18   restrições do esquema
✓ tests/bd/resultados.test.js                   5   vista de resultados
✓ tests/bd/admin.test.js                        1   primeiro administrador
✓ tests/integracao/autenticacao.test.js        13   login, JWT, limite, primeiro acesso, atribuição em massa
✓ tests/integracao/isolamento-permissoes.test.js 14 escolas, perfis, director de turma, coordenador
✓ tests/integracao/avaliacao.test.js           14   notas, escala, trimestre, publicação, correcção, exame, pautas, CSV
✓ tests/integracao/matriculas-faltas.test.js    9   duplicadas, capacidade, anular, mudar de turma, faltas
✓ tests/integracao/matriculas-novas.test.js     7   ficha de matrícula e importação de listas
✓ tests/integracao/documentos.test.js          13   mini-pauta, pautas, termo, certificados
✓ tests/integracao/historico-escolar.test.js    6   notas de anos anteriores
✓ tests/integracao/declaracoes.test.js          7   declarações de frequência e com notas
✓ tests/integracao/estagio-painel.test.js       9   estágio, TFC, painel
✓ tests/integracao/portal.test.js               8   contas e o que o encarregado e o aluno vêem
✓ tests/integracao/financas.test.js            12   preçário, propinas, pagamentos, recibos, anulações, dívidas
✓ tests/integracao/director-mestre.test.js     16   utilizador PJ, palavra-passe gerada e cifrada, lista em PDF, acesso mestre
✓ tests/integracao/avisos.test.js              11   avisos do portal e faltas vermelhas
✓ tests/integracao/seguranca.test.js            5   helmet, CORS, erros, UUID, injecção
Tests  172 passed (172)
```

Cada ficheiro de integração cria a sua própria base de dados com o seed. Os testes não dependem uns dos outros e correm no GitHub Actions sem um servidor PostgreSQL.

---

## 6. Correr localmente

```bash
cd api
cp .env.example .env    # DATABASE_URL e JWT_SECRET (≥ 32 caracteres)
npm install
npm run migrar          # aplica 001 e 002
npm run seed            # 2 escolas fictícias; palavra-passe Teste#2026
npm run dev             # http://localhost:3000/api/v1
```

Exemplo com `curl`:

```bash
TOKEN=$(curl -s localhost:3000/api/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"1011","palavraPasse":"Teste#2026"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
curl -s localhost:3000/api/v1/turmas -H "Authorization: Bearer $TOKEN"
```

---

## 7. Por verificar
- [ ] Correr `npm run migrar`, `npm run seed` e `npm run dev` contra um PostgreSQL real (local ou Neon). Os testes usam o PGlite, que é PostgreSQL 16, mas ainda não houve uma execução contra um servidor real.
- [x] Rotas desejáveis: estágio e TFC (RF40–RF43) e painel (RF38), com 9 testes de integração.

---

## 8. Documentos em PDF (RF46–RF48, RF91, RF92)

Gerados na API com o **pdfkit** (JavaScript puro, sem dependências nativas, A4, fontes Times). A insígnia da República foi extraída do modelo oficial enviado pelo autor (`api/assets/insignia.png`).

| Documento | Modelo | Regras |
|---|---|---|
| Mini-pauta (do trimestre e final) | Modelo da escola, em A4 paisagem (`pdf.miniPautaModelo`, dados de `conselho.miniPautaModeloPdf`): folha dos alunos com as designações de sempre — N.º, nome, sexo e, em cada trimestre, MAC, NPP, NPT e MT na do trimestre (como em «Lançar notas») ou MAC, CPP e MT na final (como no mapa geral); CP1 e CP2 no técnico; só MAC e MT no 3.º trimestre das classes de exame do geral —, CF (MF no técnico; CAP, PF e CF nas classes de exame), «Ass.» por trimestre, fórmulas, negativas a vermelho — e folha do **Perfil de Aproveitamento** de cada trimestre (`util/perfilAproveitamento.js`: MF = todos, F = feminino; «Reprovados por faltas» fica para preencher à mão). A do trimestre vem preenchida até esse trimestre; a final traz a classificação, arredondada e com os votos do conselho | Mesmas permissões que a grelha de notas |
| Pauta trimestral e final | A4 paisagem, disciplinas-chave com `*`, situação de cada aluno | Mesmas permissões que a pauta no ecrã |
| Termo de frequência e aproveitamento | Modelo da escola: dados do aluno, fotografia, dois anos lado a lado (Ct 1–3, F, CAP, CPE, CF, OBS) | Secretaria e direcção; fica na auditoria |
| Certificados (Ensino Primário, I Ciclo, II Ciclo geral e técnico-profissional) | Os quatro modelos do MED: texto com o artigo 109.º da LBSEE 17/16 (alíneas b, c, e, f), notas da 2.ª/4.ª/6.ª, 7.ª/8.ª/9.ª ou 10.ª/11.ª/12.ª, médias por extenso; no II Ciclo, disciplinas agrupadas por componente de formação; no técnico, MA, PAP, NEC e Classificação Final do Curso | Ver abaixo |

**Certificado:**
- `GET /alunos/:id/certificados/previa?ciclo=` mostra as notas, as médias e o que falta: matrículas, notas finais e dados pessoais (filiação, B.I., naturalidade).
- `POST /alunos/:id/certificados` só emite com tudo completo. Atribui o número seguinte por escola e por ano (`N.º 1/2026`) e guarda todos os dados impressos. A reimpressão sai sempre igual, mesmo que os dados do aluno mudem depois.
- Com `rascunho: true`, gera o documento sem número e com a marca de água "RASCUNHO", para conferir.
- Os documentos emitidos **nunca se apagam** (trigger) e a emissão fica na auditoria.
- A média de cada disciplina é a média das notas finais das classes **em que a disciplina existe** (no plano curricular dessa classe ou no histórico), arredondada à unidade; nas outras classes o certificado mostra «—» (ex.: Estudo do Meio só na 2.ª e na 4.ª). A média geral é a média das médias, também arredondada.
- **II Ciclo:** a área (geral) ou especialidade (técnico) é o nome do curso da matrícula mais recente da 10.ª à 13.ª; o certificado recusa um curso do outro ramo. As disciplinas agrupam-se pelo componente de formação do plano curricular (`plano_disciplinas.componente`); as que não têm componente vão para «Outras disciplinas». Uma disciplina de **opção** sem nenhuma nota é a opção que o aluno não escolheu: mostra «—» e não conta.
- **Técnico-profissional:** Média Anual (MA) = média das médias das disciplinas; PAP = nota do TFC e NEC = nota do estágio (tabela `estagios`); Classificação Final do Curso = (4×MA + PAP + NEC) / 6, arredondada, calculada sobre a MA arredondada (a conta impressa confere). O ano de conclusão é o do estágio.

**Migração 003:** campos novos no aluno (pai, mãe, município e província de naturalidade, local e data de emissão do B.I.), decreto de criação da escola e tabela `documentos`.
