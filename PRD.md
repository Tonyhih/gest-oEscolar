# PRD — Sistema de Gestão Escolar (Angola)

> **Documento de Requisitos do Produto.** Fonte oficial de referência do produto para quem desenvolve e para o agente de programação.
> Resume e substitui, como referência de trabalho, [docs/00-enquadramento.md](docs/00-enquadramento.md) e [docs/01-requisitos.md](docs/01-requisitos.md), que ficam como histórico das fases.
> **Documentos relacionados:** [DESIGN.md](DESIGN.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [DATABASE.md](DATABASE.md) · [API.md](API.md) · [AGENTS.md](AGENTS.md)
>
> Legenda: ⚠️ suposição por confirmar · 🔶 decisão que precisa de aprovação do autor

---

## 1. Problema, proposta de valor e utilizadores-alvo

### Problema
Muitas escolas angolanas gerem notas, faltas, matrículas e propinas em papel ou em folhas de Excel soltas. Isto provoca:
- erros nas médias e nas decisões de transição (sobretudo nos arredondamentos e nas classes de exame);
- pautas e certificados demorados, feitos à mão;
- pouca transparência para os encarregados de educação;
- nenhum registo de quem alterou uma nota e porquê.

### Proposta de valor
Uma plataforma web, leve e utilizável no telemóvel, que serve **várias escolas** com os dados de cada uma isolados, e que:
- aplica **automaticamente** as regras de avaliação do sistema de ensino angolano (Iniciação à 13.ª classe);
- gera pautas, termos, declarações, certificados e recibos em PDF;
- dá ao encarregado e ao aluno um portal com notas publicadas, faltas, horário, propinas e avisos;
- guarda tudo de forma auditável: notas, matrículas, faltas e pagamentos **nunca se apagam**.

### Utilizadores-alvo
Escolas públicas, privadas e comparticipadas do Ensino Primário e Secundário (I e II Ciclos, geral e técnico-profissional), com ligações à internet fracas e uso frequente do telemóvel.

---

## 2. Perfis de utilizadores e permissões

| Perfil | Código | Âmbito | Pode |
|---|---|---|---|
| Administrador(a) da plataforma | `admin_plataforma` | Toda a plataforma | Registar escolas, activar/desactivar escolas, criar a conta do director. **Não vê dados de alunos** (só totais). |
| Director(a) da escola | `director` | A sua escola | Configurar ano lectivo, classes, cursos, disciplinas, planos, tempos lectivos e dados da escola; gerir utilizadores, turmas, atribuições e horários; publicar e corrigir notas; anular faltas vermelhas, pagamentos e cobranças; preçário; painel; auditoria. |
| Secretaria | `secretaria` | A sua escola | Alunos, encarregados, matrículas (novas, importação, confirmação, mudança de turma, anulação), turmas, exames, documentos, histórico escolar, contas do portal, pagamentos, estágios. |
| Coordenador(a) | `coordenador` | Cursos que coordena | Cursos, disciplinas, planos curriculares, atribuição de professores e horários **nos seus cursos**, estágios e TFC. |
| Professor(a) | `professor` | Turmas e disciplinas atribuídas | Lançar notas (MAC, NPP, NPT), exames, avaliação descritiva e faltas; mini-pauta; "O meu horário". |
| Director(a) de turma | (é um `professor`) | Turmas que dirige | Além do professor: pautas da turma, publicar o trimestre, resumo e justificação de faltas, fichas dos alunos da turma (sem morada, documento, telefone nem naturalidade). |
| Encarregado(a) de educação | `encarregado` | Os seus educandos | Portal: notas publicadas, situação final, faltas, horário, propinas, recibos, avisos. |
| Aluno(a) | `aluno` | Os seus dados | Portal, com o mesmo conteúdo do encarregado. |

A matriz completa de permissões por recurso está em [ARCHITECTURE.md §6](ARCHITECTURE.md#6-autenticação-e-autorização) e, por rota, em [API.md](API.md).

---

## 3. Principais jornadas e histórias de utilizador

### J1. Pôr uma escola a funcionar (administrador → director)
1. O administrador regista a escola e cria a conta do director (palavra-passe provisória).
2. O director entra, troca a palavra-passe e configura, por esta ordem: ano lectivo e trimestres → classes → cursos e disciplinas → planos curriculares → tempos lectivos → utilizadores → turmas, atribuições e horários.

> Como director, quero configurar a estrutura da minha escola sem mexer no código, para que as regras de avaliação correspondam ao que a escola aplica.

### J2. Matricular alunos (secretaria)
- Ficha de matrícula de um aluno novo (aluno + encarregado + turma) numa só operação.
- Importação de uma lista (até 100 alunos, colada do Excel), tudo ou nada.
- Confirmação de matrícula no ano seguinte, mudança de turma e anulação com motivo.

> Como secretaria, quero matricular uma turma inteira colando a lista do Excel, para não escrever 40 fichas à mão.

### J3. Lançar notas e faltas (professor)
- Grelha de notas por turma, disciplina e trimestre, com vírgula decimal e bloqueio de notas fora da escala; funciona num telemóvel de 360 px.
- Faltas por aula numa lista de caixas; falta vermelha com a ocorrência.

> Como professor, quero lançar as notas no telemóvel durante o intervalo, e ver a MT calculada logo a seguir.

### J4. Fechar o trimestre (director de turma → director)
- O director de turma (ou o director) publica o trimestre: as notas deixam de ser editáveis livremente e os encarregados recebem um aviso.
- O director corrige uma nota publicada, sempre com justificação (fica na auditoria).
- Pautas trimestral e final em ecrã, PDF e CSV, com a situação de cada aluno e o motivo quando não transita.

### J5. Acompanhar o educando (encarregado)
- Vê as notas dos trimestres publicados, a situação no fim do ano, as faltas, o horário, as propinas em dívida e os recibos; recebe avisos.

### J6. Receber propinas (secretaria → director)
- O director define o preçário e gera as propinas do ano.
- A secretaria regista o pagamento e emite o recibo numerado em PDF; só o director anula, com motivo.

### J7. Emitir documentos (secretaria)
- Termo de frequência, declarações (frequência e com notas) e certificados do Primário e do I Ciclo, com verificação prévia do que falta, rascunho e numeração seguida.

---

## 4. Funcionalidades e requisitos funcionais

Os 68 requisitos (RF01–RF68), com critérios de aceitação, estão em [docs/01-requisitos.md](docs/01-requisitos.md). Resumo por módulo:

| Módulo | Requisitos | Estado |
|---|---|---|
| M1 Plataforma e escolas | RF01–RF04 | ✅ Implementado |
| M2 Autenticação e utilizadores | RF05–RF09 | ✅ |
| M3 Estrutura de ensino e ano lectivo | RF10–RF14, RF68 | ✅ |
| M4 Alunos, encarregados e professores | RF15–RF18 | ✅ |
| M5 Turmas e matrículas | RF19–RF23, RF44, RF45 | ✅ (ver 🔶 D1) |
| M6 Avaliação e pautas | RF24–RF34, RF46 | ✅ |
| M7 Assiduidade | RF35–RF37, RF64, RF65 | ✅ |
| M8 Painel e auditoria | RF38, RF39 | ✅ |
| M9 Estágio e TFC (13.ª) | RF40–RF43 | ✅ (ver ⚠️ S1) |
| Documentos e histórico | RF46–RF49, RF55, RF56 | ✅ |
| Portal | RF50, RF51, RF54 | ✅ |
| Horários | RF52–RF54 | ✅ |
| M10 Pagamentos | RF57–RF63 | ✅ |
| M11 Avisos no portal | RF66–RF68 | ✅ |

### Regras de avaliação (núcleo do produto)

| Regra | Definição | Exemplo |
|---|---|---|
| RN01 MT | (MAC + NPP + NPT) / 3, sem arredondar | 12, 14, 10 → 12 |
| RN02 MFD | Média das 3 MT | 12, 13, 11 → 12 |
| RN03 CF (classes de exame: 6.ª, 9.ª, 12.ª) | MFD × 0,4 + exame × 0,6 | MFD 12, exame 9 → 10,2 → 10 |
| RN04 Arredondamento | Só na nota final de cada disciplina (9,5 → 10); a CF usa a MFD sem arredondar | MT 9,4 fica 9,4 |
| RN05 Escala | 0–10 (Primário, aprovação ≥ 5) ou 0–20 (I e II Ciclos, ≥ 10) | NPT 21 em 0–20 → 422 |
| RN13–RN15 Transição (classes normais) | Até 2 negativas, cada uma > 7 (0–20) ou > 3,5 (0–10), nenhuma numa disciplina-chave | 9 e 8 → transita; 7 → não |
| RN17 Transição (classes de exame) | Todas as disciplinas com positiva | Uma CF de 9 → não transita |
| RN12 Iniciação | Avaliação descritiva, sem notas numéricas | MAC na Iniciação → 422 |
| RN16 13.ª classe | Só estágio e TFC (0–20, ≥ 10) | MAC na 13.ª → 422 |

Todas as regras são **configuração por classe** (tabela `classes`), não código fixo. Lista completa e testes: [docs/01-requisitos.md §4](docs/01-requisitos.md).

---

## 5. Requisitos não funcionais

| ID | Categoria | Requisito |
|---|---|---|
| RNF01 | Isolamento | Um utilizador nunca vê nem altera dados de outra escola; a escola vem sempre da conta autenticada (recurso de outra escola → 404). |
| RNF02 | Segurança | JWT HS256 com validade curta; bcrypt custo 12; validação Zod em todas as entradas; CORS restrito; 5 tentativas de login por 15 min (OWASP Top 10). |
| RNF03 | Privacidade | Lei n.º 22/11: minimização, acesso restrito a dados de menores, auditoria. |
| RNF04 | Integridade | Notas, exames, matrículas, faltas, pagamentos, documentos e auditoria nunca se apagam fisicamente. |
| RNF05 | Desempenho | Pauta de uma turma de 50 alunos em < 2 s (sem contar o arranque a frio do Render). |
| RNF06 | Ligação fraca | Primeira página < 500 KB comprimidos; listas paginadas; ecrãs carregados a pedido. |
| RNF07 | Responsivo | Utilizável a 360 px, sobretudo o lançamento de notas e faltas. |
| RNF08 | Acessibilidade | WCAG 2.2 AA nos pontos principais. |
| RNF09 | Testes | ≥ 80% de cobertura em `services/`; testes de isolamento e permissões obrigatórios. |
| RNF10 | Língua | Português de Angola; datas dd/mm/aaaa; vírgula decimal; Kwanzas (AOA). |
| RNF11 | Disponibilidade | Planos gratuitos do Render e do Neon, com limitações documentadas; cópia de segurança semanal. |

---

## 6. Páginas e ecrãs

| Ecrã | Rota (SPA) | Perfis |
|---|---|---|
| Entrar · Trocar palavra-passe · Privacidade | `/entrar`, `/trocar-palavra-passe`, `/privacidade` | Todos |
| Início (atalhos por perfil) | `/` | Pessoal da escola |
| Escolas | `/plataforma/escolas` | AP |
| Painel | `/painel` | DE |
| Configuração (6 separadores) | `/configuracao` | DE, CO |
| Utilizadores · Auditoria | `/utilizadores`, `/auditoria` | DE |
| Alunos · Ficha do aluno | `/alunos`, `/alunos/:id` | DE, SE, CO (ficha também DT) |
| Matrículas | `/matriculas` | DE, SE |
| Pagamentos | `/pagamentos` | DE, SE |
| Turmas · Turma | `/turmas`, `/turmas/:id` | Todos (o professor só as suas) |
| Notas · Avaliação descritiva | `/turmas/:id/notas/:disciplina`, `/turmas/:id/descritiva` | PR (DE, SE, DT leitura) |
| Faltas | `/turmas/:id/faltas` | PR, DT, DE |
| Horário da turma · O meu horário | `/turmas/:id/horario`, `/horario` | Todos · PR |
| Pautas | `/turmas/:id/pautas` | DE, SE, CO, DT, PR |
| Estágios e TFC | `/estagios` | DE, SE, CO |
| Portal | `/portal` | EE, AL |

Orientações de layout por ecrã: [DESIGN.md §9](DESIGN.md#9-orientações-de-layout-por-ecrã).

---

## 7. Requisitos relativos aos dados

- **Multi-escola:** todas as tabelas de uma escola têm `escola_id`; as chaves estrangeiras compostas `(escola_id, id)` impedem misturar escolas na própria base de dados.
- **Identificadores:** UUID (não revelam quantidades). Número de processo único **por escola**; email único **na plataforma** (o login é por email).
- **Dados pessoais de menores:** recolher só o necessário; morada, documento, telefone e naturalidade não são mostrados ao professor.
- **Dados congelados:** certificados e declarações guardam os dados impressos; a reimpressão é sempre igual.
- **Valores monetários:** `numeric(12,2)` em Kwanzas; contas em cêntimos inteiros no JavaScript.
- **Retenção:** "apagar" é desactivar. O prazo de conservação do arquivo escolar ⚠️ tem de ser validado por um jurista.

Modelo completo: [DATABASE.md](DATABASE.md).

---

## 8. Integrações

| Integração | Estado |
|---|---|
| GitHub Pages (front-end) | Em produção |
| Render (API) | Em produção |
| Neon (PostgreSQL) | Em produção |
| GitHub Actions (testes e publicação) | Em produção |
| Email/SMS, pagamentos online, SIGE/MED | **Fora do âmbito** do MVP |

---

## 9. Estados de carregamento, ausência de dados e erro

Todos os ecrãs com dados mostram **quatro estados**: a carregar, erro (com "Tentar de novo"), vazio (com texto explicativo) e conteúdo. As acções (gravar, publicar, anular) mostram ocupado, sucesso e erro com os detalhes de validação por campo. Casos especiais:

| Situação | Comportamento |
|---|---|
| Sem ligação à API | Mensagem clara; o pedido pode repetir-se |
| API em arranque a frio (Render) | O primeiro pedido pode demorar até ~1 min ⚠️ |
| Sessão expirada (401) | Termina a sessão e volta a `/entrar` |
| Troca de palavra-passe pendente (403 `TROCAR_PALAVRA_PASSE`) | Leva ao ecrã de troca obrigatória |
| Recurso de outra escola | 404 "não encontrado", sem revelar que existe |

---

## 10. Âmbito do MVP, fora do âmbito e critérios de sucesso

### Dentro do âmbito (entregue)
Tudo o que está na tabela da §4: várias escolas, estrutura configurável, matrículas, notas e pautas, faltas, horários, documentos em PDF, histórico escolar, portal com avisos, pagamentos, estágio e TFC, painel e auditoria.

### Fora do âmbito
- Pagamentos online e pagamentos parciais.
- Envio de avisos por email ou SMS.
- Certificado do II Ciclo (falta o modelo oficial do MED).
- Gestão detalhada do estágio (relatórios, avaliação pela entidade de acolhimento).
- Transferência de alunos entre escolas.
- Integração com o SIGE ou outros sistemas do MED.
- Aplicação móvel nativa.

### Critérios de sucesso
1. As decisões de transição de todos os casos do seed coincidem com as regras (testes automáticos verdes).
2. Nenhum teste de isolamento ou de permissões falha (RN08, RN09).
3. Uma pauta de 50 alunos carrega em < 2 s (RNF05).
4. Um professor consegue lançar as notas de uma turma num telemóvel de 360 px.
5. O sistema está publicado e acessível em https://tonyhih.github.io/gest-oEscolar/.

---

## 11. Suposições e decisões que precisam de aprovação

| ID | Tipo | Assunto | Proposta |
|---|---|---|---|
| S1 | ⚠️ Suposição | Conclusão da 13.ª classe: estágio e TFC aprovados **em separado** (cada ≥ 10) ou uma nota combinada? | O código implementa "em separado". Confirmar com a escola. |
| S2 | ⚠️ Suposição | Média dos certificados: média das três classes arredondada; média geral = média das médias, arredondada. | Confirmar com a escola. |
| S3 | ⚠️ Suposição | Prazo de conservação do arquivo escolar e procedimento junto da APD. | Validar com um jurista. |
| S4 | ⚠️ Suposição | Condições actuais dos planos gratuitos do Render e do Neon. | Confirmar antes da defesa. |
| D1 | 🔶 Decisão | O director de turma só se escolhe ao **criar** a turma; o ecrã da turma não permite alterá-lo, e a API não permite retirá-lo (`null`) nem verifica se o professor está activo. | Acrescentar "Alterar director de turma" no ecrã da turma (DE, SE), aceitar `null` e recusar professores inactivos. |
| D2 | 🔶 Decisão | A matriz de permissões em `docs/02-arquitetura.md` diz que a coordenação cria e edita turmas ("CRU¹"), mas a API só o permite à direcção e à secretaria. | Manter o código (CO só atribuições e horários) e corrigir a matriz. |
| D3 | 🔶 Decisão | Os documentos de fase (`docs/03`–`06`) têm números desactualizados (ex.: "68 rotas, 96 testes") e estados "proposta para aprovação". | Tratar estes seis documentos como referência viva e marcar `docs/` como histórico. |
| D4 | 🔶 Decisão | *Row-Level Security* como terceira barreira de isolamento e um utilizador de BD sem permissão de `DELETE`. | Opcional; não é necessário para o MVP. |
