/**
 * Catálogo das acções que um perfil pode ter (Fase 2 do plano de refatoração, F2.2).
 *
 * Cada rota protegida da API pede uma destas acções com `exigirPermissao(accao)`; cada perfil diz quais tem
 * (`perfil.permissoes()`). Uma acção que não está aqui é um erro de escrita e falha logo (`Perfil.pode`).
 * As verificações por recurso (é professor desta turma? é encarregado deste aluno?) não são acções:
 * dependem dos dados e ficam nos objectos do domínio (AcessoNotas, AcessoMatriculas, Aluno…).
 */
export const ACCOES = Object.freeze({
  // Plataforma
  'plataforma.gerir': 'Escolas, directores, cobrança e auditoria da plataforma',
  // Escola e contas
  'escola.consultar': 'Ver os dados da escola, anos lectivos, classes, cursos, turmas, notas e pautas',
  'escola.verLogotipo': 'Ver o logótipo da escola',
  'escola.editar': 'Alterar os dados e o logótipo da escola',
  'escola.autorizarTurmas': 'Autorizar turmas acima da capacidade',
  'utilizadores.gerir': 'Criar, alterar e apagar contas da equipa',
  'auditoria.ver': 'Ver a auditoria da escola',
  'inicioEscola.ver': 'Ver o início da escola (números, turmas e pendências)',
  // Estrutura de ensino
  'anosLectivos.gerir': 'Criar e alterar anos lectivos, trimestres, prolongamentos e classes',
  'anosLectivos.activar': 'Activar o ano lectivo',
  'cursos.gerir': 'Criar e alterar cursos, disciplinas e planos curriculares',
  'distribuicao.gerir': 'Distribuir os professores pelas disciplinas e turmas',
  'horario.gerir': 'Gerar e gravar o horário das turmas',
  'turmas.gerir': 'Criar, alterar e apagar turmas',
  // Pessoas
  'alunos.ver': 'Ver a lista e a ficha dos alunos',
  'alunos.gerir': 'Registar e alterar alunos e os seus encarregados',
  'encarregados.gerir': 'Procurar e registar encarregados',
  'professores.ver': 'Ver a lista dos professores',
  'professores.gerir': 'Registar e alterar professores',
  'areaProfessor.ver': 'Ver a área do próprio professor',
  'avisosEquipa.ver': 'Ver e marcar como lidos os avisos da direcção',
  'comunicados.gerir': 'Escrever, publicar e arquivar comunicados e ver os recibos de leitura',
  'comunicados.ver': 'Ver os comunicados dirigidos à conta e marcá-los como lidos',
  // Turmas e matrículas
  'direccaoTurma.ver': 'Ver o painel do director de turma',
  'encarregadosTurma.ver': 'Ver os contactos dos encarregados de uma turma',
  'quadroHonraEspecial.gerir': 'Preparar e publicar o quadro de honra especial',
  'matriculas.ver': 'Ver as matrículas',
  'matriculas.gerir': 'Matricular, confirmar, mudar de turma, anular e registar desistências',
  // Avaliação
  'provas.marcar': 'Marcar as datas das provas',
  'notas.lancar': 'Lançar notas e avaliações descritivas',
  'exames.lancar': 'Lançar notas de exame',
  'notas.publicarTrimestre': 'Publicar o trimestre de uma turma',
  'notas.publicarVarias': 'Publicar o trimestre de várias turmas de uma vez',
  'notas.corrigir': 'Corrigir notas já publicadas',
  'conselho.gerir': 'Abrir, votar e fechar o conselho de notas',
  'conselho.reabrir': 'Reabrir o conselho de notas',
  'conselho.libertar': 'Libertar o acesso mestre do director de turma no dia do conselho',
  // Assiduidade
  'faltas.marcar': 'Marcar faltas',
  'faltas.verTurma': 'Ver as faltas e o resumo de faltas de uma turma',
  'faltas.justificar': 'Justificar faltas',
  'faltas.disciplinar': 'Marcar faltas vermelhas (disciplinares)',
  'faltas.anular': 'Anular faltas vermelhas',
  // Estágio, painel e acompanhamento
  'estagios.gerir': 'Registar e alterar estágios',
  'estagios.tfc': 'Lançar o trabalho de fim de curso',
  'painel.ver': 'Ver o painel pedagógico',
  'acompanhamento.ver': 'Acompanhar o lançamento de notas e lembrar os professores',
  // Documentos e secretaria
  'documentos.emitir': 'Emitir certificados, declarações e termos e ver os documentos do aluno',
  'historico.gerir': 'Ver e alterar o histórico escolar',
  'pedidosDocumentos.gerir': 'Tratar os pedidos de documentos',
  // Finanças
  'financas.ver': 'Ver rubricas, dívidas, resumos e relatórios',
  'financas.registar': 'Ver a ficha financeira do aluno, cobrar, receber e emitir recibos',
  'financas.anular': 'Anular pagamentos e cobranças',
  'rubricas.gerir': 'Criar, alterar, apagar e gerar rubricas',
  // Portal
  'portal.darAcesso': 'Dar acesso ao portal a alunos e encarregados',
  'pedidosAcesso.gerir': 'Tratar os pedidos de acesso ao portal',
  'codigosAcesso.gerar': 'Gerar códigos de acesso e contas do portal',
  'portal.ver': 'Ver o portal do aluno ou do educando',
});

/** Diz se o texto é uma acção do catálogo. */
export const ehAccao = (accao) => Object.hasOwn(ACCOES, accao);
