# Fase 1: Requisitos

**Projeto:** PJschool, sistema de gestão escolar (Angola, várias escolas)
**Estado:** aprovado
**Data:** 2026-11-08
**Base:** [00-enquadramento.md](00-enquadramento.md)

Prioridades: **M** = obrigatório no MVP, **D** = desejável (entra se houver tempo).

---

## 1. Atores

| Ator | Âmbito |
|---|---|
| Administrador(a) da plataforma (AP) | Toda a plataforma, mas sem acesso a dados de alunos |
| Director(a) da escola (DE) | A sua escola |
| Subdirector(a) pedagógico(a) (SP) | A sua escola: a parte pedagógica |
| Subdirector(a) administrativo(a) (SA) | A sua escola: finanças, matrículas e secretaria |
| Secretaria (SE) | A sua escola |
| Coordenador(a) (CO) | Os cursos ou classes que coordena |
| Director(a) de turma (DT) | As turmas que dirige (é sempre também professor) |
| Professor(a) (PR) | As turmas e disciplinas que lhe foram atribuídas |
| Encarregado(a) de educação (EE) | Os seus educandos (fase seguinte) |
| Aluno(a) (AL) | Os seus próprios dados (fase seguinte) |

---

## 2. Requisitos funcionais

### M1. Plataforma e escolas
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF01 | Registar uma escola | AP | M | Código único na plataforma; província e município obrigatórios; níveis oferecidos escolhidos do catálogo; depois, em «Editar», o administrador muda o nome (o código não muda; fica na auditoria com o nome antigo), o local e o logótipo |
| RF02 | Criar a conta do director de uma escola | AP | M | O director fica ligado a uma só escola; recebe o utilizador (4 números) e uma palavra-passe, que pode mudar no Perfil; o telemóvel é opcional (entra também com ele) e o email serve para confirmar e recuperar a palavra-passe |
| RF03 | Activar ou desactivar uma escola | AP | M | Com a escola inactiva, nenhum utilizador dela consegue entrar; os dados não são apagados |
| RF04 | Listar escolas com totais (alunos, turmas) | AP | D | Só números agregados, sem dados pessoais |

### M2. Autenticação e utilizadores
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF05 | Iniciar sessão com o utilizador (4 números), o telemóvel ou o email, e a palavra-passe | Todos | M | A equipa da escola entra com o utilizador gerado (RF95), com o telemóvel (sem o +244) ou com o email da conta, se o tiver; o email serve também para o confirmar e recuperar a palavra-passe; a administração da plataforma, os encarregados e os alunos também podem entrar com o email; o mesmo telemóvel pode estar numa conta da equipa e numa de encarregado (a opção escolhida é tentada primeiro e a palavra-passe decide); mensagem genérica em caso de erro; 20 tentativas falhadas por 15 min por IP (login, activação e recuperação somadas) e bloqueio de 15 min ao fim de 10 falhas com o mesmo email, telemóvel ou n.º de processo |
| RF06 | Alterar a própria palavra-passe | Todos | M | Não se aplica às palavras-passe geridas pelo director (RF95), que são fixas; exige a palavra-passe actual; mínimo de 8 caracteres, sem sequências nem as palavras-passe mais usadas; as sessões abertas noutros aparelhos terminam |
| RF07 | Criar utilizadores da escola (SDP, SDA, SE, CO, PR) | DE | M | O perfil é escolhido pelo director; o utilizador fica na escola do director; o email e o telemóvel são opcionais (o telemóvel serve para entrar e só pode estar numa conta da equipa de toda a plataforma; o director põe-no, muda-o ou tira-o depois, também na sua própria conta); o sistema gera o utilizador e a palavra-passe (RF95) |
| RF08 | Gerar uma palavra-passe nova para um utilizador | DE | M | Gera uma palavra-passe fixa (passa a gerida, RF95) e mostra-a com o utilizador; termina as sessões abertas; regista na auditoria; o director não repõe a sua |
| RF09 | Desactivar um utilizador | DE | M | Deixa de conseguir entrar; o histórico (notas lançadas) mantém-se |

### M3. Estrutura de ensino e ano lectivo
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF10 | Criar um ano lectivo com as datas dos 3 trimestres | DE | M | Trimestres sem sobreposição; só um ano lectivo activo por escola |
| RF11 | Escolher as classes que a escola oferece | DE | M | A partir do catálogo nacional (Iniciação a 13.ª); a 13.ª só no ramo técnico-profissional |
| RF12 | Gerir cursos e áreas do II Ciclo | DE, CO | M | Cada curso pertence a um ramo (geral ou técnico-profissional) |
| RF13 | Gerir disciplinas e o plano curricular por classe e curso | DE, CO | M | Uma disciplina não se repete na mesma classe e curso; cada disciplina pode ser marcada como **disciplina-chave** (nuclear); na página, cada disciplina tem «Retirar» e «Juntar disciplina» junta uma retirada, outra da escola, uma do catálogo nacional ou uma nova (criada ali); antes de gravar, o sistema pede confirmação para as disciplinas que saem do plano gravado |
| RF14 | Configurar a avaliação de cada classe | DE | M | Escala (0–10 ou 0–20), nota mínima de aprovação, se é classe de exame, se a avaliação é qualitativa (Iniciação), se é só de estágio (13.ª), número máximo de negativas, nota mínima das negativas e pesos das 5 avaliações contínuas (somam 100%) |

### M4. Alunos, encarregados e professores
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF15 | Registar um aluno | SE | M | Número de processo único na escola; nome, data de nascimento e sexo obrigatórios; BI ou cédula opcionais |
| RF16 | Registar encarregados e ligá-los a alunos | SE | M | Um aluno pode ter vários encarregados; um encarregado pode ter vários educandos |
| RF17 | Pesquisar alunos por nome, número de processo ou turma | SE, DE | M | Resultados paginados (20 por página) |
| RF18 | Registar professores | SE, DE | M | Ligados à conta de utilizador; disciplinas que podem leccionar |

### M5. Turmas e matrículas
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF19 | Criar turmas | SE, DE | M | Classe, curso (II Ciclo), turno (manhã, tarde, noite), sala, capacidade, director de turma; nome único no ano lectivo |
| RF20 | Atribuir professores às disciplinas de cada turma | DE, CO | M | Um só professor por disciplina e turma |
| RF21 | Matricular um aluno numa turma | SE | M | Um aluno não pode ter duas matrículas activas no mesmo ano lectivo; a turma não pode exceder a capacidade |
| RF22 | Confirmar a matrícula no novo ano lectivo | SE | M | Sugere a classe seguinte se o aluno transitou, ou a mesma classe se reprovou |
| RF23 | Anular ou mudar de turma uma matrícula | SE | M | Exige motivo; o registo não é apagado |
| RF44 | Ficha de matrícula de um aluno novo (aluno, encarregado e turma) | SE | M | Uma só operação: se a turma estiver cheia, nada fica gravado |
| RF45 | Importar uma lista de alunos para uma turma | SE | D | Até 100 por vez; escolher um ficheiro Excel (.xlsx) ou CSV no telemóvel ou no computador, ou colar a lista; tudo ou nada; avisa as vagas e as linhas com erros |
| RF46 | Mini-pauta e pautas (trimestral e final) em PDF | PR, DT, DE, SE, CO | M | Pautas: cabeçalho oficial (República, Governo da Província, escola), assinaturas, negativas a negrito. Mini-pautas: modelo da escola com as designações de sempre (N.º, nome e sexo; em cada trimestre MAC, NPP, NPT e MT na do trimestre, MAC, CPP e MT na final, CP1 e CP2 no técnico; MFD, ou CAP, PF e CF; «Ass.» por trimestre; negativas a vermelho) e Perfil de Aproveitamento de cada trimestre (matriculados, sem avaliação, reprovados por faltas, anulações, transferidos, avaliados, positivas, negativas e percentagens, MF e F), com as assinaturas do professor e do DT; a do trimestre vem preenchida até esse trimestre |
| RF47 | Termo de frequência e aproveitamento em PDF | SE, DE | M | Modelo da escola: dois anos lado a lado, Ct/F por trimestre, CAP, CPE, CF, OBS |
| RF49 | Histórico escolar: notas finais de classes anteriores ao sistema ou feitas noutra escola | SE, DE | M | Por classe, com ano lectivo e escola de origem; escala da classe; não substitui classes que estão no sistema; usado nos certificados; fica na auditoria |
| RF50 | Dar acesso ao portal ao encarregado de educação e ao aluno | SE, DE | M | Email e palavra-passe gerada (pode mudá-la no perfil); uma conta por encarregado e por aluno; fica na auditoria |
| RF51 | Portal: o encarregado vê os seus educandos, e o aluno vê-se a si próprio | EE, AL | M | Turma e director de turma; só as notas dos trimestres publicados; notas finais e situação com o 3.º trimestre publicado; faltas; nenhum acesso ao resto do sistema |
| RF52 | Carga horária de cada disciplina | DE, SP, CO | D | Horas por semana de cada disciplina do plano curricular, por classe (e curso no II Ciclo), com o total semanal, em Configuração › Carga horária. Substitui os tempos lectivos (retirados) |
| RF53 | ~~Horário semanal da turma~~ | — | — | Retirado: a escola deixou de fazer o horário no sistema. As tabelas `tempos` e `aulas` ficam na base de dados, sem uso |
| RF54 | ~~Horário do professor e da turma no portal~~ | — | — | Retirado com o RF53 («O meu horário» e o separador Horário do portal) |
| RF55 | Declaração de frequência em PDF | SE, DE | M | Só com matrícula activa no ano activo; finalidade opcional; numeração seguida por tipo e ano; nunca se apaga; fica na auditoria |
| RF56 | Declaração com notas em PDF | SE, DE | D | Só com trimestres publicados; MT por trimestre e, com o 3.º publicado, notas finais por extenso e situação; não na Iniciação nem na 13.ª |
| RF48 | Certificados dos quatro ciclos em PDF: Ensino Primário, I Ciclo, II Ciclo geral e II Ciclo técnico-profissional | SE, DE | M | Modelos do MED; numeração seguida por ano (N.º x/aaaa); só com notas e dados completos (ou rascunho sem número); a média de cada disciplina conta só as classes em que a disciplina existe («—» nas outras); livro de registo (de termos, no técnico) e folha; reimpressão igual; nunca se apaga |

### M6. Avaliação e pautas
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF24 | Lançar as 5 avaliações contínuas (AV1–AV5), a NPP e a NPT por trimestre | PR | M | Só nas suas turmas e disciplinas; notas dentro da escala da classe; só durante o trimestre aberto; o MAC é calculado (RN19) |
| RF25 | Calcular a MT automaticamente | Sistema | M | MT = (MAC + NPP + NPT) / 3, sem arredondar (mostrada com 1 casa decimal) |
| RF26 | Calcular a MFD no fim do ano | Sistema | M | MFD = média aritmética das 3 MT, arredondada à unidade |
| RF27 | Lançar a nota da prova de exame | PR, SE | M | Só nas classes de exame (6.ª, 9.ª, 12.ª, incluindo a 12.ª do técnico-profissional) |
| RF28 | Calcular a classificação final das classes de exame | Sistema | M | CF = MFD (sem arredondar) × 40% + exame × 60%, arredondada à unidade |
| RF29 | Determinar a situação do aluno | Sistema | M | Aprovado ou reprovado por disciplina; **transita** com no máximo 2 negativas, cada uma > 7 (0–20) ou > 3,5 (0–10), e nenhuma numa disciplina-chave. Nas **classes de exame**, só transita com **todas** as disciplinas com positiva |
| RF30 | Fechar e publicar as notas de um trimestre | DT, DE | M | Depois de publicadas, o professor já não as pode editar livremente |
| RF31 | Corrigir uma nota publicada | DE | M | Exige justificação; fica na auditoria (valor antigo, valor novo, autor, data) |
| RF32 | Ver a pauta trimestral e a pauta final da turma | DT, DE, SE | M | Todas as disciplinas e alunos numa tabela; versão para imprimir |
| RF33 | Avaliação descritiva na Iniciação | PR | M | Texto por aluno e trimestre, sem nota numérica; a pauta final (ecrã, impressão, PDF e CSV) mostra os textos dos três trimestres e a situação (RN21) |
| RF34 | Exportar a pauta em CSV | DT, DE | D | Fica registado quem exportou e quando |
| RF69 | Conselho de notas no fim do ano | DT, DE (PR vê) | M | Só depois de publicado o 3.º trimestre; o DT vê a pauta geral e as mini-pautas de todas as disciplinas; regista a data e os professores presentes; fecha a acta; só o director a reabre, com justificação |
| RF70 | Votar valores na nota final | DT, DE, SP | M | Só numa nota final negativa e só pelo que falta para a nota mínima; o voto entra nas avaliações contínuas, com as notas do professor guardadas; o DT só vota no dia que a direcção pedagógica libertou; a nota final, a transição, a pauta e os certificados usam a nota votada; com a acta fechada os votos não mudam (RN20) |
| RF71 | Relatório do conselho de notas | DT, DE (PR, SE vêem) | M | Matriculados, desistentes, transferidos, avaliados, aprovados, reprovados e sem nota final, por sexo; alunos votados, notas e valores votados, quem transita graças aos votos; resultados por disciplina; em PDF |
| RF72 | Registar a desistência de um aluno | SE | M | Matrícula activa → desistente, com motivo; as notas ficam; conta no relatório do conselho |
| RF73 | Painel do director de turma | DT, DE (DI vê) | M | Uma turma de cada vez; no trimestre em foco (o primeiro por publicar, ou o escolhido): cada disciplina com o professor e quantos alunos têm MT, publicar só com tudo lançado; faltas por justificar (justificar no próprio painel), justificadas e vermelhas; alunos em risco com o motivo (regras RN13–RN17 aplicadas às MT do trimestre, faltas injustificadas no limite, faltas vermelhas); média e % de positivas por disciplina nos 3 trimestres; resumo no Início do professor |
| RF74 | Contactos dos encarregados da turma e lista da reunião de pais | DT, SE, DE | M | Cada aluno com os encarregados, o telefone (ligar e WhatsApp) e o estado do acesso ao portal; o DT envia o código de acesso só aos encarregados da sua turma; lista de presenças em PDF (aluno, encarregado, telefone, assinatura) |
| RF75 | Mapa geral em visão única | PR, DT, DE, DI, SP | M | Uma só tabela com todas as disciplinas do professor na turma (a direcção e o DT vêem todas): para cada disciplina, a MT de cada trimestre (T1, T2, T3) e a nota final (MFD, MF ou CF, arredondada, com os votos do conselho); média da turma por coluna; PDF em A4 deitado; no telemóvel, uma disciplina de cada vez; botão «Mapa geral» na página da turma para a direcção |
| RF76 | Acompanhar o lançamento das notas em toda a escola | DE, SP | M | No trimestre escolhido (por omissão, o corrente): % de notas lançadas, disciplinas em atraso, turmas que publicaram e o prazo; cada turma e disciplina com o professor e n/m alunos com MT; filtro por classe e «só o que está em atraso»; vista por professor com lembrete por WhatsApp (mensagem já escrita) quando há telefone |
| RF77 | Aproveitamento da escola por classe e disciplina | DE, SP | M | No trimestre escolhido: % de positivas e média por classe e por disciplina (MT dos alunos com matrícula activa), as 5 disciplinas com menos positivas; relatório em PDF para a reunião pedagógica, registado na auditoria |
| RF78 | Alunos em risco em toda a escola | DE, SP | M | As mesmas regras do RF73 aplicadas a todas as turmas; agrupados por turma, com o motivo; filtro por classe |
| RF79 | Devedores com o contacto do encarregado | DE, SA, SE | M | Na lista de dívidas: o que está em atraso resumido («Propina 7.ª classe: Set, Out 2026»), o encarregado com o telefone (ligar e WhatsApp com a mensagem já escrita) e a lista em PDF (A4 deitado), toda a escola ou por turma |
| RF80 | Relatório financeiro do mês | DE, SA, SE | M | Recebido no mês e comparação com o mês anterior; por forma de pagamento, por classe e por rubrica; multas, recibos anulados, em atraso e por cobrar; em PDF com as assinaturas |
| RF81 | Pedidos de documentos | DE, SA, SE | M | Registar o pedido (aluno da escola, tipo, finalidade, quem pediu, telefone, prazo; «outro» exige a descrição); fila pendente → pronto → entregue (ou cancelado; pronto pode voltar a pendente), com as datas; aviso por WhatsApp quando está pronto; contagem no «Precisa de atenção»; tudo na auditoria; nunca se apaga |
| RF82 | Início próprio dos subdirectores | SP, SA | M | SP: cartões com o lançamento das notas, as positivas por classe e os alunos em risco do trimestre corrente. SA: receita do mês face ao anterior, maiores devedores com WhatsApp e os pedidos de documentos por tratar |

### M7. Assiduidade
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF35 | Registar faltas por disciplina e data | PR | M | Só nas suas turmas; não se regista a mesma falta duas vezes |
| RF36 | Justificar faltas | DT | M | Motivo obrigatório; a falta passa a "justificada" |
| RF37 | Ver o resumo de faltas por aluno e disciplina | DT, DE | M | Totais justificadas, injustificadas e vermelhas por trimestre |
| RF64 | Marcar falta vermelha (disciplinar) | PR | M | Só o professor da disciplina; com a descrição da ocorrência; substitui a falta de presença da aula; uma por aula (409); não se justifica; o registo das faltas da aula não a anula |
| RF65 | Anular falta vermelha | DE | M | Com motivo; fica na auditoria; nunca se apaga |

### M8. Painel e auditoria
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF38 | Painel do director | DE | D | Alunos por classe e turno; percentagem de aprovação por classe |
| RF39 | Consultar o registo de auditoria | DE | M | Filtrar por utilizador, entidade e data |

### M9. Estágio (13.ª classe, técnico-profissional)
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF40 | Registar o estágio de um aluno da 13.ª classe | SE, CO | D | Entidade de acolhimento, orientador, datas de início e fim, estado (a decorrer, concluído) |
| RF41 | Lançar o resultado do estágio | CO | D | Nota 0–20, aprovação com ≥ 10 |
| RF42 | Registar o Trabalho de Fim de Curso (TFC) | CO | D | Tema, orientador, data da defesa e júri |
| RF43 | Lançar a nota da defesa do TFC | CO | D | Nota 0–20, aprovação com ≥ 10; o curso fica concluído com o estágio e o TFC aprovados ⚠️ |

### M10. Pagamentos e propinas
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF57 | Preçário do ano lectivo | DE | M | Propinas mensais (por classe ou todas), com os meses cobrados, o dia de vencimento (1–28) e a multa por atraso em %; emolumentos e outras rubricas; valores em Kwanzas com 2 casas; mudar o valor não altera o que já foi cobrado; rubricas desactivam-se, não se apagam |
| RF58 | Gerar as propinas | DE | M | Uma mensalidade por aluno com matrícula activa e mês; repetir não duplica (também na base de dados); Setembro–Dezembro no 1.º ano civil, Janeiro–Agosto no 2.º |
| RF59 | Cobrar um emolumento a um aluno | SE, DE | M | Declarações, certificados, cartão…; as propinas não se cobram à mão |
| RF60 | Registar um pagamento e emitir o recibo | SE, DE | M | Uma ou mais cobranças pendentes do aluno, pagas por inteiro; numerário, transferência, Multicaixa, depósito; data não futura; multa se pago depois do vencimento; recibo n.º x/ano seguido por escola, em PDF, com o valor por extenso; pagar duas vezes → 409 |
| RF61 | Anular um pagamento ou uma cobrança | DE | M | Com motivo; o recibo fica marcado ANULADO e as cobranças voltam a pendentes; nada se apaga; fica na auditoria |
| RF62 | Dívidas e resumo do mês | SE, DE | M | Alunos com mensalidades vencidas, por turma e valor; recebido no mês por forma de pagamento; total em atraso e por pagar |
| RF63 | Propinas no portal | EE, AL | D | O que está por pagar e em atraso, com a multa prevista, e os recibos em PDF; só dos seus educandos |

### M11. Avisos no portal
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF66 | Avisos automáticos ao encarregado e ao aluno | EE, AL | M | Notas do trimestre publicadas; faltas injustificadas a chegar ao limite numa disciplina e trimestre; falta vermelha com a ocorrência; propina em atraso; recibo emitido ou anulado; nunca o mesmo aviso duas vezes; só dos seus educandos |
| RF67 | Marcar avisos como lidos | EE, AL | M | Um a um ou todos; cada conta tem o seu estado de leitura; contador de avisos por ler |
| RF68 | Limite de faltas para o aviso | DE | D | Número de faltas injustificadas (1–30, por omissão 3) nos dados da escola |

### M12. Portal do aluno
| ID | Requisito | Ator | Prior. | Critérios de aceitação |
|---|---|---|---|---|
| RF83 | Entrar com o n.º de processo | AL | M | O campo de entrada aceita o email, o telemóvel ou o n.º de processo (sem diferença entre maiúsculas, hífens ou espaços); a mensagem de erro depende só do que se escreveu, nunca de a conta existir |
| RF84 | Acesso do aluno ao portal | SE, DE, SA, DT | M | Na ficha do aluno ou para a turma inteira (folhas com QR só para quem ainda não entrou): ao gerar as credenciais, a conta fica logo activa, com o n.º de processo e um código (XXXX-XXXX) como palavra-passe; o aluno entra no ecrã de entrada sem ser obrigado a trocá-la; se a mudar no perfil, recebe então um código de recuperação para a recuperar sozinho; credenciais novas substituem as anteriores (e terminam as sessões abertas); o DT só gera as da turma que dirige e só até o aluno entrar; os códigos de activação antigos por usar servem no ecrã de entrada até caducarem |
| RF85 | «Quanto preciso?» | AL, EE | M | Para cada disciplina, com as notas já publicadas: a média mínima nos trimestres que faltam (ou a nota mínima no exame, nas classes de exame) para a nota final ser positiva; estados garantida, com folga, em perigo e já não chega; as disciplinas em perigo primeiro |
| RF86 | Evolução das notas | AL, EE | D | Gráfico da média geral de cada trimestre publicado e cada disciplina com ▲▼ entre os dois últimos trimestres publicados |
| RF87 | Aviso de faltas perto do limite | AL, EE | M | No resumo do portal: «Estás a N faltas do limite em …», com o limite da escola (RF68), por disciplina, no trimestre em curso |
| RF88 | Datas das provas | PR, AL, EE | M | O professor da disciplina marca a data da prova do professor e da prova trimestral (CP1 e CP2 no técnico) em «Lançar notas»; a data tem de estar dentro do trimestre; o portal mostra as próximas provas da turma |
| RF89 | Propinas visíveis ao aluno | DE | D | Opção nos dados da escola (por omissão, sim); desligada, o aluno não vê as propinas nem os recibos (404); o encarregado vê sempre |
| RF90 | Boletim do trimestre em PDF | AL, EE | M | Só com trimestres publicados (422 antes); MT de cada disciplina até ao trimestre escolhido, faltas justificadas e injustificadas, média, negativas a negrito; com a nota final e a situação no 3.º trimestre; assinaturas do DT e do encarregado |
| RF91 | Certificado do II Ciclo geral | SE, DE | M | 10.ª, 11.ª e 12.ª; «na área de» = nome do curso; alínea e) do artigo 109.º; disciplinas agrupadas por Formação Geral, Específica e Opção; a opção que o aluno não escolheu mostra «—» e não conta para a média; só para cursos do ramo geral |
| RF92 | Certificado do II Ciclo técnico-profissional | SE, DE | M | «na especialidade de» = nome do curso; alínea f); disciplinas agrupadas por componente Sociocultural, Científica e Técnica, Tecnológica e Prática, só com a média final; Média Anual (MA) = média das disciplinas; PAP = nota do TFC; NEC = nota do estágio; Classificação Final do Curso = (4×MA + PAP + NEC) / 6, arredondada |
| RF93 | Componente de formação no plano curricular | DE, CO | M | No II Ciclo, cada disciplina do plano pode ter um componente (geral: Formação Geral, Específica, Opção; técnico: Sociocultural, Científica, Técnica); agrupa as disciplinas no certificado |
| RF94 | Nacionalidade do aluno | SE, DE | M | Na ficha do aluno (por omissão, Angolana); impressa no certificado do I Ciclo |
| RF95 | Utilizador e palavra-passe gerados | DE | M | Cada conta da equipa da escola (direcção, secretaria, coordenação, professores) tem um utilizador de 4 números (aleatório, sem começar por 0, único em toda a plataforma; 5 e depois 6 quando os de 4 se esgotarem; desde a migração 038, antes «PJ» + 6 letras e números), gerado pela base de dados, também nas contas que já existiam; as contas novas recebem uma palavra-passe aleatória de 8 maiúsculas e algarismos em 2 grupos, `K7PQ-4XZM` (aceita minúsculas, espaços e sem hífen), fixa (o utilizador não a troca), guardada só em hash (bcrypt): é mostrada uma única vez, ao criar a conta ou ao gerar uma nova, com a folha de acesso para imprimir; ninguém, nem o director, a pode ler depois (revisão de segurança, etapa 05) |
| RF96 | Lista de acessos em PDF | DE | M | Só o director: nome, função, utilizador (4 números) e email da equipa, e se a palavra-passe é «Gerada» ou «Própria» (sem as palavras-passe, que o sistema não guarda de forma legível); sem cache; cada exportação fica na auditoria |
| RF97 | Acesso mestre às notas | DE | M | Interruptor no painel do director (só nessa sessão do browser): abre e altera as notas, exames e avaliações descritivas de qualquer turma e disciplina, mesmo sem ser o professor; nos trimestres fechados ou publicados exige justificação (10–500 caracteres); fica na auditoria como «lançar_director» com a justificação; mini-pautas, pautas e mapa geral actualizam-se a partir das notas |
| RF98 | Usar o sistema sem internet | Todos | M | A aplicação abre sem rede (ficheiros guardados no telemóvel por um service worker) e mostra os últimos dados consultados, com o aviso «Sem internet» e a data dos dados; a pesquisa de alunos funciona na lista guardada; os registos (pagamentos, faltas, matrículas, notas…) ficam numa fila no telemóvel e são enviados sozinhos, pela ordem, quando a ligação volta, uma só vez (chave de envio); os recusados ficam marcados com o motivo para corrigir ou apagar; os documentos em PDF e a entrada pela primeira vez precisam de rede |
| RF99 | Sessão guardada no telemóvel 7 dias | Todos | M | A sessão fica no aparelho até 7 dias (também sem rede) e renova-se enquanto há ligação; «Sair» termina a sessão também no servidor (o token deixa de valer, mesmo que tenha sido copiado; sem rede, o aviso segue quando a ligação voltar) e apaga tudo o que a conta guardou no aparelho (avisa se houver registos por enviar); quando entra outra conta, os dados consultados pelas anteriores são apagados |
| RF100 | Apagar o que se criou por engano | DE, SP, SA, SE, CO | M | Botão «Apagar», com confirmação, em turmas, contas da equipa, anos lectivos, classes, cursos, disciplinas, planos curriculares e rubricas do preçário, para quem os pode criar; só se apaga o que ainda não tem dados da escola (alunos, notas, faltas, pagamentos, registos no sistema); se tiver, a resposta (409) diz o que o usa e o que fazer (por ex. desactivar a conta ou a rubrica); a configuração que só existe por causa do registo vai com ele (atribuições e datas de provas de uma turma; trimestres de um ano; planos de uma classe ou curso); não se apaga o ano activo, a própria conta nem a do director; sem rede não se apaga (não fica na fila); cada eliminação fica na auditoria («apagar», com os dados antes) |
| RF101 | Importar a equipa de uma lista em Excel | DE | M | Em Utilizadores, «Descarregar modelo» (.xlsx com Nome, N.º de agente, Telemóvel, Email e Perfil, os três últimos opcionais, com a lista de perfis) e «Carregar lista do Excel» (.xlsx ou CSV, colunas pelo título); sem perfil, a pessoa é professor e o n.º de agente (obrigatório) fica na sua ficha; antes de enviar, mostra as pessoas prontas e as linhas com problemas; a API gera o utilizador numérico e a palavra-passe de cada um e recusa, com o motivo, n.º de agente, email ou telemóvel repetidos ou já registados; as palavras-passe aparecem só uma vez, com uma folha de acesso por pessoa para imprimir; fica na auditoria («importar») |
| RF102 | Autorizar os subdirectores a criar turmas | DE | M | Em Turmas, o director liga ou desliga, para cada subdirector (pedagógico e administrativo), a criação de turmas; ligado por omissão (as escolas continuam como estavam); sem autorização, o subdirector não vê «Nova turma» e a API responde 403 com a explicação; fica na auditoria («autorizar_turmas») |
| RF103 | Painel «Distribuição» | DE, SP, CO | M | No menu: as turmas do ano (o coordenador, só as dos seus cursos), as disciplinas do plano de cada uma com a carga horária e o professor (primeiro os que leccionam a disciplina); grava-se turma a turma; mostra as disciplinas sem professor e a carga de cada professor (horas por semana, turmas e disciplinas) e quem ainda não tem disciplinas. A página da turma mostra as atribuições e leva ao painel |
| RF104 | Libertar o acesso mestre do director de turma no conselho | DE, SP | M | Para um dia (hoje, por omissão), depois de publicado o 3.º trimestre; vale nesse dia, nessa turma e com a acta aberta; o DT vota e altera as notas de todas as disciplinas da turma, com justificação; antes disso, só consulta |
| RF105 | Auditoria das mini-pautas do professor | PR | M | Todas as alterações nas suas mini-pautas (quem, quando, porquê, antes e depois), por turma e disciplina; nunca as de outra disciplina ou turma |
| RF106 | Dados fiscais da escola (facturação electrónica, em preparação) | DE, AP | D | O administrador da plataforma liga o módulo escola a escola (Escolas › Editar; desligado por omissão); ligado, o director tem Configuração › Dados fiscais: NIF, nome e morada fiscais, regime de IVA, código de actividade, data de adesão à AGT, modo de facturar e os estabelecimentos com o código da AGT; mostra o que falta; só o director vê e muda, e só os da sua escola; tudo fica na auditoria. Ainda não emite facturas nem comunica com a AGT |
| RF107 | Tipo de operação e IVA de cada rubrica (facturação electrónica, em preparação) | DE | D | Em Configuração › Dados fiscais, o director diz o que é cada rubrica em uso (ensino, livros, outros bens, transporte, refeições, outro serviço) e se é isenta ou leva 14% (as refeições podem levar 7%, RF119); as propinas e os emolumentos trazem a sugestão «ensino, isento», e o transporte e as refeições, pelo nome, a de 14%, que só conta depois de gravada; mostra o que a linha da factura vai levar no regime de IVA da escola; uma rubrica sem estes dados não pode ser facturada; depois de facturada, a rubrica mantém o nome; só o director vê e muda, e só as da sua escola; fica na auditoria |
| RF108 | Factura-recibo em cada pagamento (facturação electrónica, em preparação) | SE, DE | D | Numa escola com o módulo ligado e com séries da AGT, registar um pagamento cria a factura-recibo na mesma transacção: ficam os dois ou nenhum. Uma linha por cobrança, com o IVA que o preço já inclui; o cliente é o encarregado principal (ou o aluno), como consumidor final ou com o NIF, que depois da primeira factura não muda. A multa por atraso é uma linha à parte. Os meses pagos antes de começarem saem noutra factura, a de adiantamento (RF119). Se faltar alguma coisa, o pagamento é recusado e diz o quê. Só com a emissão parada (RF109, RF116, RF117) é que se regista por facturar, com o motivo à vista na ficha. Anular um pagamento com factura faz sair uma nota de crédito (RF113). Com o módulo desligado, ou sem nenhuma série, tudo fica como antes. Os documentos ainda não têm valor fiscal |
| RF109 | Facturas que ninguém pode alterar (facturação electrónica, em preparação) | DE | D | Uma factura emitida e as suas linhas não se mudam nem se apagam: a base de dados recusa-o, e só o estado avança. Cada factura guarda um resumo do seu conteúdo e do da anterior da mesma série. Uma verificação confere todas as facturas de cada escola e grava o resultado; se encontrar uma alterada, trocada, em falta ou a mais, a emissão dessa escola pára e os pagamentos registam-se sem factura, com o motivo, até uma verificação voltar a passar. O director vê a última verificação em Configuração › Dados fiscais. Corre todos os dias, depois das 2 da manhã, no enviador (decisão de 27 dez 2026); enquanto ele não estiver ligado no servidor, corre à mão |
| RF110 | Chave da escola e assinatura das facturas (facturação electrónica, em preparação) | DE | D | Em Configuração › Dados fiscais, o director cola a chave privada que a AGT deu à escola, ou troca-a. O PJschool cifra-a logo e nunca mais a mostra: nem o servidor que atende a internet a consegue abrir. Fica visível só quem a guardou, quando e a identificação. Em ensaio não é precisa: o programa cria uma chave só para isso. Fora do ensaio, sem chave não sai nenhuma factura. Cada factura assina-se uma vez, no formato da AGT; se a chave for trocada, as que ainda não seguiram assinam-se de novo com a nova. A verificação das facturas confere também as assinaturas. Quem assina é o enviador (RF111) |
| RF111 | Envio das facturas à AGT (facturação electrónica, em preparação) | — | D | Um programa à parte, o enviador, assina cada factura em menos de um segundo e envia-a à AGT, até 30 de uma escola de cada vez. Se a rede ou a AGT falharem, repete o mesmo pedido, cada vez com mais tempo de espera, sem duplicar nem perder nenhuma; se o próprio programa cair, outro arranque retoma. Depois pergunta o resultado e guarda-o: válida, válida com penalização ou rejeitada, com os erros que a AGT deu. Se o problema não for da factura (a chave, a adesão, a série, o programa), ela fica parada com o mesmo número e volta à fila quando se resolver. Uma factura com mais de 2 horas sem resposta aparece nos registos como aviso, e com mais de 12 como urgente. Por agora só fala com um simulador, para as escolas em ensaio, que confere cada factura pela documentação da AGT, e não está ligado no servidor: as duas coisas precisam de ordem do responsável. O director vê o que está atrasado ou recusado em Pagamentos › Facturas (RF114) |
| RF112 | Factura em PDF, com código QR (facturação electrónica, em preparação) | SE, DE, EE, AL | D | Na ficha do aluno, cada pagamento com factura dá-a em A4 ou em talão de 80 mm; no portal, o encarregado tira-a em A4. Sai logo que está assinada, sem esperar pela AGT. Leva o que a lei pede (quem emite e quem compra, linhas, IVA ou o motivo de não haver, total por extenso, programa e quatro caracteres da assinatura) e um código QR que abre a consulta da AGT. A primeira impressão diz «Original» e as seguintes «2.ª via, em conformidade com a original», venham da secretaria ou do portal; cada uma fica registada e na auditoria. Enquanto não houver certificado, todas dizem «SEM VALOR FISCAL». Uma factura alterada por fora ou rejeitada pela AGT não se imprime. Nessas escolas o recibo passa a comprovativo interno e diz que não serve de factura, tal como o recibo provisório |
| RF113 | Notas de crédito e documentos corrigidos (facturação electrónica, em preparação) | DE, SA | D | Uma factura nunca se apaga: anula-se ou corrige-se com outro documento, que diz qual é e porquê. Anular um pagamento com factura válida faz sair, na mesma transacção, a nota de crédito do valor todo; as cobranças voltam logo a ficar por pagar. Enquanto a AGT não responder à factura ou a uma nota dela, o pagamento não se anula. O director pode devolver só uma parte, linha a linha, com o motivo, as vezes que for preciso; as notas de uma factura nunca passam o valor dela, nem o de cada linha, e não se passa nenhuma sobre uma já anulada. Anular o pagamento depois disso devolve o que ainda falta. No resumo e no relatório do mês, cada nota conta no mês dela, a abater; o mês em que se recebeu fica como estava. A devolução em parte não muda o recibo nem as cobranças. No lugar de um documento que a AGT recusou, o director emite outro com número novo, que indica o antigo; numa factura pode corrigir o NIF, se nenhuma outra com esse NIF contar ou estiver à espera. A família recebe um aviso no portal, vê a nova e a antiga aparece como substituída. A nota de crédito sai em A4 ou talão, com lugar para a assinatura de quem a recebe. Tudo na auditoria |
| RF114 | Facturas por resolver, para o director (facturação electrónica, em preparação) | DE | D | Pagamentos › Facturas, só com o módulo ligado: as que a AGT recusou, com a razão em português e o que fazer; as que esperam há mais de 2 horas; os envios parados e a quem cabe resolver; as aceites com penalização nos últimos 30 dias; as notas de crédito; os pagamentos por facturar, com o 5.º dia útil de cada um, que o director factura ali com a data do dia; os meses adiantados que já começaram; e as que o encarregado recusou na AGT (RF119). No início dele, «Precisa de atenção» avisa quando há uma recusada, uma há mais de 12 horas sem resposta, uma paragem que a escola pode resolver, um pagamento por facturar com o prazo a acabar ou um mês adiantado por facturar. O aviso calcula-se na altura, e por isso aparece mesmo com o enviador parado. Os recibos separados da factura (RG) ficam para quando a escola puder facturar todos os meses |
| RF115 | Séries da AGT e passagem de ano (facturação electrónica, em preparação) | DE | D | O director pede as primeiras séries com um botão, em Pagamentos › Facturas, e é isso que põe a escola a facturar. Daí em diante pedem-se sozinhas: por estabelecimento e por ano, a normal e a de contingência, de facturas-recibo, de notas de crédito e de facturas de adiantamento, e uma para facturas em papel. Pede-se outra antes de uma acabar, e a troca faz-se sem saltar nem repetir números. A partir de 16 de Dezembro pedem-se as do ano seguinte; a 1 de Janeiro fecham-se as do ano que acabou. Se a AGT recusar um pedido, o director vê a razão e pode pedir outra vez. Sem série do ano novo, o pagamento é recusado e diz porquê |
| RF116 | Facturar durante uma falha (facturação electrónica, em preparação) | SE, DE | D | Uma hora depois de a AGT deixar de receber facturas, as seguintes saem numa série de contingência, com a menção que a lei manda, e seguem sozinhas quando ela voltar. O ecrã do director diz desde quando e lembra que a escola tem de informar a AGT; ele marca que já o fez. Com facturas à espera e sem resposta nenhuma, avisa aos 30 e aos 50 dias, e depois dos 60 a emissão pára, como manda a lei: os pagamentos registam-se por facturar. Uma factura passada em papel durante uma avaria junta-se ao pagamento com a série, o número, a data e o número da autorização da AGT, que vem impresso no bloco; sai numa série só para isso e cada papel só entra uma vez |
| RF117 | Repor uma cópia da base sem repetir facturas (facturação electrónica, em preparação) | DE | D | Depois de repor uma cópia, a emissão fica fechada até a AGT confirmar o último número de cada série. Então fecham-se as séries em uso, pedem-se outras e a emissão abre sozinha. Conta-se cada reposição. As facturas que a AGT tem e a cópia não trouxe ficam numa lista: ao registar outra vez o pagamento com o número do duplicado, liga-se à que existe e não sai outra. Se ninguém disser que houve reposição, a conferência diária descobre-o |
| RF118 | Conferência diária com a AGT (facturação electrónica, em preparação) | DE | D | Todos os dias, depois das 4 da manhã, compara-se a lista das facturas da AGT com as do dia anterior, e volta-se a esse dia ao fim de 7, 30 e 61 dias, porque o comprador pode recusar uma factura mais tarde. O director vê o que não bate certo (recusada pelo comprador, só na AGT, só no PJschool, valor diferente), com o que fazer, e marca que já viu. O que se resolver sai sozinho. Uma recusada pelo comprador não basta ver: trata-se (RF119) |
| RF119 | Regras de IVA e facturação das escolas (facturação electrónica, em preparação) | SE, DE | D | **Meses adiantados:** saem numa factura de adiantamento; quando cada mês começa, sai a factura-recibo dele e uma nota de crédito que o abate, as duas ou nenhuma. Fá-lo o enviador, ou o director sem esperar. O que se tiver devolvido já não se factura. **IVA:** só o regime geral o separa; nos outros dois sai sem IVA e com a menção da lei. As refeições levam 14%, ou 7% se a escola confirmar as quatro condições (Código do IVA, artigo 19.º, n.º 2). Em Cabinda os bens levam 1% e os serviços a taxa do resto do país. **Recusadas pelo encarregado:** o director é avisado e segue três passos: guardar o motivo; se está errada, nota de crédito e factura nova; se está certa, mantê-la com a prova do serviço. **Por confirmar com o contabilista ou a AGT**, e por isso cada escola muda em Configuração › Dados fiscais, sem versão nova: o IVA da multa, os meses adiantados, a taxa dos bens e dos serviços em Cabinda, a data de uma factura em papel e se uma recusada se pode manter. O que já saiu não muda |

---

## 3. Requisitos não funcionais

| ID | Categoria | Requisito |
|---|---|---|
| RNF01 | Isolamento | Um utilizador nunca vê nem altera dados de outra escola; a escola vem sempre da conta autenticada |
| RNF02 | Segurança | JWT com algoritmo fixo e validade curta; bcrypt (custo 12); validação Zod em todas as entradas; CORS restrito; limitação de pedidos no login (OWASP Top 10) |
| RNF03 | Privacidade | Cumprir a Lei n.º 22/11: recolher só os dados necessários, acesso restrito aos dados de menores, auditoria de acessos sensíveis |
| RNF04 | Integridade | Notas, matrículas e faltas nunca são apagadas fisicamente; todas as alterações ficam na auditoria |
| RNF05 | Desempenho | A pauta de uma turma de 50 alunos carrega em menos de 2 s (sem contar o arranque do Render) |
| RNF06 | Ligação fraca | Página inicial com menos de 500 KB comprimidos; listas paginadas |
| RNF07 | Responsivo | Utilizável num telemóvel de 360 px de largura, sobretudo o lançamento de notas e faltas |
| RNF08 | Acessibilidade | WCAG 2.2 nível AA nos pontos principais: contraste, teclado, rótulos nos formulários |
| RNF09 | Testes | Cobertura de pelo menos 80% em `services/` (cálculo de notas e regras de matrícula) |
| RNF10 | Língua | Interface em português de Angola; datas no formato dd/mm/aaaa |
| RNF11 | Disponibilidade | Plano gratuito do Render e do Neon, com as limitações documentadas; cópias de segurança manuais semanais |

---

## 4. Regras de negócio com exemplos de teste

| ID | Regra | Exemplo de teste |
|---|---|---|
| RN01 | MT = (MAC + NPP + NPT) / 3 | MAC 12, NPP 14, NPT 10 → MT 12 |
| RN02 | MFD = média das 3 MT | MT 12, 13, 11 → MFD 12 |
| RN03 | CF (classe de exame) = CAP × 0,4 + PF × 0,6 (CAP = média das 3 MT) | CAP 12, PF 9 → 10,2 → CF 10 (aprovado) |
| RN03a | Classe de exame do ensino geral, 3.º trimestre: MT = MAC (as provas não contam) | AC 18 e 14 → MAC 16 → MT 16 |
| RN03b | Ensino técnico: MT = (MAC + CP1 + CP2) / 3 em todos os trimestres | MAC 12, CP1 15, CP2 9 → MT 12 |
| RN04 | Arredondamento à unidade só na nota final da disciplina | MT 9,4 fica 9,4; MFD 9,5 → 10 (aprovado) |
| RN05 | As notas respeitam a escala da classe | NPT 21 numa classe 0–20 → 422 |
| RN06 | Uma matrícula activa por aluno e ano lectivo | Segunda matrícula no mesmo ano → 409 |
| RN07 | A turma não excede a capacidade | Turma de 45 lugares com 45 alunos → 409 |
| RN08 | O professor só lança notas nas suas turmas | Professor de Matemática da 7.ª A lança nota na 7.ª B → 403 |
| RN09 | Isolamento entre escolas | Utilizador da Escola A pede um aluno da Escola B → 404 |
| RN10 | Notas publicadas só mudam com justificação | Correcção sem justificação → 422 |
| RN11 | A 13.ª classe só existe no técnico-profissional | Criar 13.ª no ramo geral → 422 |
| RN12 | Na Iniciação não há notas numéricas | Lançar notas numa turma da Iniciação → 422 |
| RN13 | Transição com até 2 negativas, acima do mínimo e fora das disciplinas-chave | 0–20: negativas 9 e 8 → transita; uma negativa de 7 → não transita; três negativas → não transita |
| RN14 | Mínimo das negativas na escala 0–10 | Negativas 4 e 4 (não nucleares) → transita; negativa 3 → não transita |
| RN15 | Disciplina-chave com negativa impede a transição | Única negativa: 9 numa disciplina nuclear → não transita |
| RN16 | A 13.ª classe é só de estágio | Lançar notas numa turma da 13.ª → 422 |
| RN17 | Nas classes de exame, todas as disciplinas têm de ter positiva | 9.ª classe com uma única CF de 9, numa disciplina não nuclear → não transita |
| RN18 | A 12.ª do técnico-profissional é classe de exame | Turma da 12.ª de Informática aceita nota de exame; turma da 11.ª → 422 |
| RN19 | MAC = média ponderada das AC lançadas, com os pesos da classe; com AC em falta, os pesos das lançadas são reajustados | Pesos 20% cada, AC 10, 12 e 14 → MAC 12 |
| RN20 | Voto do conselho = nota mínima − nota final calculada; o sistema soma o mesmo valor a todas as AV lançadas dos três trimestres (o menor, de 0,1 em 0,1, sem passar a escala) até a nota final chegar à mínima; as provas não mudam | Tudo a 8 → voto 2: AV 12,5, MT 9,5, nota final 10 |
| RN21 | Na Iniciação não há retenção: transita quem tem a avaliação descritiva dos três trimestres | Três avaliações lançadas → transita; falta a do 3.º trimestre → pendente |

---

## 5. Exclusões (fora do âmbito)
- Pagamentos online (Multicaixa Express, referências bancárias) e pagamentos parciais.
- Gestão detalhada do estágio (relatórios, avaliação pela entidade de acolhimento).
- Transferência de alunos entre escolas.
- Certificado da Educação de Adultos (falta o modelo oficial).
- Integração com o SIGE ou outros sistemas do MED.
- Envio de avisos por email ou SMS (os avisos ficam no portal).

---

## 6. Ainda por confirmar
- [ ] A conclusão da 13.ª exige o estágio e o TFC aprovados em separado, ou uma nota final que combine os dois?
