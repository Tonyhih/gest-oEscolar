import { describe, expect, it } from 'vitest';
import { criarRotas } from '../../src/routes/index.js';
import { Perfil, ACCOES } from '../../src/dominio/utilizadores/index.js';

// F2.2: antes = depois. Para cada rota protegida, a lista de perfis que a rota usava até à Fase 2 (fixada aqui)
// tem de ser exactamente o conjunto de perfis cujo Perfil tem a acção. O teste lê as rotas montadas de
// verdade: enquanto uma rota usa exigirPerfil, a lista dela tem de ser a antiga; quando passa a usar
// exigirPermissao, a acção tem de ser a da tabela. Uma rota nova sem linha na tabela faz o teste falhar.

// [método, caminho, acção, perfis que a rota aceitava antes da Fase 2]
const TABELA = [
  ['GET', '/plataforma/acesso-restrito', 'plataforma.gerir', ['admin_plataforma']],
  ['POST', '/plataforma/acesso-restrito/entrar', 'plataforma.gerir', ['admin_plataforma']],
  ['POST', '/plataforma/acesso-restrito/sair', 'plataforma.gerir', ['admin_plataforma']],
  ['PATCH', '/plataforma/acesso-restrito/pedido-obrigatorio', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/escolas', 'plataforma.gerir', ['admin_plataforma']],
  ['POST', '/plataforma/escolas', 'plataforma.gerir', ['admin_plataforma']],
  ['PATCH', '/plataforma/escolas/:id', 'plataforma.gerir', ['admin_plataforma']],
  ['PATCH', '/plataforma/escolas/:id/nome', 'plataforma.gerir', ['admin_plataforma']],
  ['PATCH', '/plataforma/escolas/:id/local', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/escolas/:id/logotipo', 'plataforma.gerir', ['admin_plataforma']],
  ['PUT', '/plataforma/escolas/:id/logotipo', 'plataforma.gerir', ['admin_plataforma']],
  ['DELETE', '/plataforma/escolas/:id/logotipo', 'plataforma.gerir', ['admin_plataforma']],
  ['POST', '/plataforma/escolas/:id/director', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/escolas/:id/equipa', 'plataforma.gerir', ['admin_plataforma']],
  ['POST', '/plataforma/escolas/:id/director/mudar', 'plataforma.gerir', ['admin_plataforma']],
  ['POST', '/plataforma/escolas/:id/director/palavra-passe', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/escolas/:id/director/palavra-passe/nota', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/escolas/:id/director/pedidos', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/escolas/:id/director/pedidos/:pedidoId', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/definicoes', 'plataforma.gerir', ['admin_plataforma']],
  ['PATCH', '/plataforma/definicoes', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/cobranca', 'plataforma.gerir', ['admin_plataforma']],
  ['PUT', '/plataforma/escolas/:id/preco-aluno', 'plataforma.gerir', ['admin_plataforma']],
  ['POST', '/plataforma/escolas/:id/notas-cobranca', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/notas-cobranca', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/notas-cobranca/:id/pdf', 'plataforma.gerir', ['admin_plataforma']],
  ['PATCH', '/plataforma/notas-cobranca/:id/pagamento', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/plataforma/auditoria', 'plataforma.gerir', ['admin_plataforma']],
  ['GET', '/utilizadores', 'utilizadores.gerir', ['director']],
  ['GET', '/utilizadores/credenciais/pdf', 'utilizadores.gerir', ['director']],
  ['POST', '/utilizadores', 'utilizadores.gerir', ['director']],
  ['POST', '/utilizadores/importar', 'utilizadores.gerir', ['director']],
  ['PATCH', '/utilizadores/:id', 'utilizadores.gerir', ['director']],
  ['DELETE', '/utilizadores/:id', 'utilizadores.gerir', ['director']],
  ['POST', '/utilizadores/:id/repor-palavra-passe', 'utilizadores.gerir', ['director']],
  ['GET', '/anos-lectivos', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/anos-lectivos', 'anosLectivos.gerir', ['director', 'subdirector_pedagogico']],
  ['PATCH', '/anos-lectivos/:id', 'anosLectivos.gerir', ['director', 'subdirector_pedagogico']],
  ['GET', '/anos-lectivos/:id/prolongamentos', 'anosLectivos.gerir', ['director', 'subdirector_pedagogico']],
  ['PUT', '/turmas/:id/trimestres/:n/prolongamento', 'anosLectivos.gerir', ['director', 'subdirector_pedagogico']],
  ['DELETE', '/anos-lectivos/:id', 'anosLectivos.gerir', ['director', 'subdirector_pedagogico']],
  ['POST', '/anos-lectivos/:id/activar', 'anosLectivos.activar', ['director']],
  ['GET', '/catalogo/classes', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/classes', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/classes', 'anosLectivos.gerir', ['director', 'subdirector_pedagogico']],
  ['PATCH', '/classes/:id', 'anosLectivos.gerir', ['director', 'subdirector_pedagogico']],
  ['DELETE', '/classes/:id', 'anosLectivos.gerir', ['director', 'subdirector_pedagogico']],
  ['GET', '/cursos', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/cursos', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['PATCH', '/cursos/:id', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['DELETE', '/cursos/:id', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['GET', '/disciplinas', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/disciplinas', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['PATCH', '/disciplinas/:id', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['DELETE', '/disciplinas/:id', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['GET', '/planos-curriculares', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/planos-curriculares', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['PUT', '/planos-curriculares/:id', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['DELETE', '/planos-curriculares/:id', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['GET', '/catalogo/cursos', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/catalogo/disciplinas', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/catalogo/cursos/:codigo/classes/:classe', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/planos-curriculares/do-catalogo', 'cursos.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['POST', '/catalogo/preparar-turma', 'turmas.gerir', ['director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/alunos', 'alunos.ver', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/alunos', 'alunos.gerir', ['secretaria', 'subdirector_administrativo']],
  ['GET', '/alunos/:id', 'alunos.ver', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PATCH', '/alunos/:id', 'alunos.gerir', ['secretaria', 'subdirector_administrativo']],
  ['PUT', '/alunos/:id/encarregados', 'alunos.gerir', ['secretaria', 'subdirector_administrativo']],
  ['GET', '/encarregados', 'encarregados.gerir', ['secretaria', 'subdirector_administrativo']],
  ['GET', '/encarregados/por-telefone', 'encarregados.gerir', ['secretaria', 'subdirector_administrativo']],
  ['POST', '/encarregados', 'encarregados.gerir', ['secretaria', 'subdirector_administrativo']],
  ['GET', '/professores/eu', 'areaProfessor.ver', ['professor']],
  ['GET', '/professores', 'professores.ver', ['coordenador', 'director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/professores', 'professores.gerir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['PATCH', '/professores/:id', 'professores.gerir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/turmas', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/turmas', 'turmas.gerir', ['director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PATCH', '/turmas/:id', 'turmas.gerir', ['director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['DELETE', '/turmas/:id', 'turmas.gerir', ['director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/atribuicoes', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/ranking', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/quadro-honra', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/quadro-honra/especial', 'quadroHonraEspecial.gerir', ['director', 'secretaria', 'subdirector_pedagogico']],
  ['PUT', '/quadro-honra/especial', 'quadroHonraEspecial.gerir', ['director', 'secretaria', 'subdirector_pedagogico']],
  ['POST', '/quadro-honra/especial/publicar', 'quadroHonraEspecial.gerir', ['director', 'secretaria', 'subdirector_pedagogico']],
  ['POST', '/quadro-honra/especial/retirar', 'quadroHonraEspecial.gerir', ['director', 'secretaria', 'subdirector_pedagogico']],
  ['GET', '/quadro-honra/especial/fotografias/:id', 'quadroHonraEspecial.gerir', ['director', 'secretaria', 'subdirector_pedagogico']],
  ['PUT', '/quadro-honra/especial/fotografias/:id', 'quadroHonraEspecial.gerir', ['director', 'secretaria', 'subdirector_pedagogico']],
  ['DELETE', '/quadro-honra/especial/fotografias/:id', 'quadroHonraEspecial.gerir', ['director', 'secretaria', 'subdirector_pedagogico']],
  ['GET', '/distribuicao', 'distribuicao.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['GET', '/horario', 'horario.gerir', ['director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/professores/eu/horario', 'areaProfessor.ver', ['professor']],
  ['GET', '/portal/alunos/:id/horario', 'portal.ver', ['aluno', 'encarregado']],
  ['PUT', '/horario/horas', 'horario.gerir', ['director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PUT', '/horario/regras-disciplinas', 'horario.gerir', ['director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PUT', '/horario/espacos', 'horario.gerir', ['director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/horario/publicacao', 'horario.gerir', ['director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['DELETE', '/horario/publicacao', 'horario.gerir', ['director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/horario/pdf', 'horario.gerir', ['director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PUT', '/horario', 'horario.gerir', ['director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PUT', '/turmas/:id/atribuicoes', 'distribuicao.gerir', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/direccao', 'direccaoTurma.ver', ['director', 'professor', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/encarregados', 'encarregadosTurma.ver', ['director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/encarregados/pdf', 'encarregadosTurma.ver', ['director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/matriculas/confirmacoes', 'matriculas.gerir', ['secretaria', 'subdirector_administrativo']],
  ['POST', '/matriculas/novas', 'matriculas.gerir', ['secretaria', 'subdirector_administrativo']],
  ['POST', '/matriculas/importacao', 'matriculas.gerir', ['secretaria', 'subdirector_administrativo']],
  ['GET', '/matriculas', 'matriculas.ver', ['director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/matriculas', 'matriculas.gerir', ['secretaria', 'subdirector_administrativo']],
  ['POST', '/matriculas/:id/mudar-turma', 'matriculas.gerir', ['secretaria', 'subdirector_administrativo']],
  ['POST', '/matriculas/:id/anular', 'matriculas.gerir', ['secretaria', 'subdirector_administrativo']],
  ['POST', '/matriculas/:id/desistencia', 'matriculas.gerir', ['secretaria', 'subdirector_administrativo']],
  ['GET', '/turmas/:id/disciplinas/:disciplinaId/notas', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/disciplinas/:disciplinaId/provas', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PUT', '/turmas/:id/disciplinas/:disciplinaId/provas', 'provas.marcar', ['professor']],
  ['PUT', '/turmas/:id/disciplinas/:disciplinaId/notas', 'notas.lancar', ['director', 'professor']],
  ['PUT', '/turmas/:id/disciplinas/:disciplinaId/exame', 'exames.lancar', ['director', 'professor', 'secretaria']],
  ['PUT', '/turmas/:id/avaliacoes-descritivas', 'notas.lancar', ['director', 'professor']],
  ['POST', '/turmas/:id/trimestres/:n/publicar', 'notas.publicarTrimestre', ['director', 'professor', 'subdirector_pedagogico']],
  ['POST', '/trimestres/:n/publicar', 'notas.publicarVarias', ['director', 'subdirector_pedagogico']],
  ['POST', '/notas/:id/correccoes', 'notas.corrigir', ['director', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/pautas/trimestres/:n', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/pautas/final', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/conselhos', 'conselho.gerir', ['director', 'professor', 'subdirector_pedagogico']],
  ['POST', '/turmas/:id/conselho/libertar', 'conselho.libertar', ['director', 'subdirector_pedagogico']],
  ['DELETE', '/turmas/:id/conselho/libertar', 'conselho.libertar', ['director', 'subdirector_pedagogico']],
  ['GET', '/professores/eu/auditoria', 'areaProfessor.ver', ['professor']],
  ['GET', '/turmas/:id/conselho', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/turmas/:id/conselho', 'conselho.gerir', ['director', 'professor', 'subdirector_pedagogico']],
  ['PATCH', '/turmas/:id/conselho', 'conselho.gerir', ['director', 'professor', 'subdirector_pedagogico']],
  ['PUT', '/turmas/:id/conselho/votos', 'conselho.gerir', ['director', 'professor', 'subdirector_pedagogico']],
  ['POST', '/turmas/:id/conselho/fechar', 'conselho.gerir', ['director', 'professor', 'subdirector_pedagogico']],
  ['POST', '/turmas/:id/conselho/reabrir', 'conselho.reabrir', ['director', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/conselho/relatorio', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/disciplinas/:disciplinaId/resultados', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/visao-unica', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/visao-unica/pdf', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PUT', '/turmas/:id/disciplinas/:disciplinaId/faltas', 'faltas.marcar', ['professor']],
  ['GET', '/turmas/:id/faltas/resumo', 'faltas.verTurma', ['director', 'professor', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/faltas', 'faltas.verTurma', ['director', 'professor', 'subdirector_pedagogico']],
  ['POST', '/faltas/:id/justificar', 'faltas.justificar', ['professor']],
  ['POST', '/turmas/:id/disciplinas/:disciplinaId/faltas-disciplinares', 'faltas.disciplinar', ['professor']],
  ['POST', '/faltas/:id/anular', 'faltas.anular', ['director', 'subdirector_pedagogico']],
  ['GET', '/estagios', 'estagios.gerir', ['coordenador', 'director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/estagios', 'estagios.gerir', ['coordenador', 'director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PATCH', '/estagios/:id', 'estagios.gerir', ['coordenador', 'director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PATCH', '/estagios/:id/tfc', 'estagios.tfc', ['coordenador', 'director', 'subdirector_pedagogico']],
  ['GET', '/painel', 'painel.ver', ['director', 'subdirector_pedagogico']],
  ['GET', '/acompanhamento', 'acompanhamento.ver', ['director', 'subdirector_pedagogico']],
  ['POST', '/acompanhamento/lembretes', 'acompanhamento.ver', ['director', 'subdirector_pedagogico']],
  ['GET', '/avisos-equipa', 'avisosEquipa.ver', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/avisos-equipa/lidos', 'avisosEquipa.ver', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/comunicados', 'comunicados.gerir', ['director', 'subdirector_pedagogico']],
  ['POST', '/comunicados', 'comunicados.gerir', ['director', 'subdirector_pedagogico']],
  ['GET', '/comunicados/:id', 'comunicados.gerir', ['director', 'subdirector_pedagogico']],
  ['PATCH', '/comunicados/:id', 'comunicados.gerir', ['director', 'subdirector_pedagogico']],
  ['POST', '/comunicados/:id/publicar', 'comunicados.gerir', ['director', 'subdirector_pedagogico']],
  ['POST', '/comunicados/:id/arquivar', 'comunicados.gerir', ['director', 'subdirector_pedagogico']],
  ['GET', '/comunicados/:id/leituras', 'comunicados.gerir', ['director', 'subdirector_pedagogico']],
  ['GET', '/acompanhamento/aproveitamento/pdf', 'acompanhamento.ver', ['director', 'subdirector_pedagogico']],
  ['GET', '/inicio/escola', 'inicioEscola.ver', ['coordenador', 'director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/escola', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PATCH', '/escola', 'escola.editar', ['director', 'subdirector_administrativo']],
  ['GET', '/escola/logotipo', 'escola.verLogotipo', ['aluno', 'coordenador', 'director', 'encarregado', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['PUT', '/escola/logotipo', 'escola.editar', ['director', 'subdirector_administrativo']],
  ['DELETE', '/escola/logotipo', 'escola.editar', ['director', 'subdirector_administrativo']],
  ['PUT', '/escola/autorizacao-turmas', 'escola.autorizarTurmas', ['director']],
  ['GET', '/turmas/:id/disciplinas/:disciplinaId/mini-pauta', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/turmas/:id/disciplinas/:disciplinaId/mini-pauta-final', 'escola.consultar', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/alunos/:id/termo', 'documentos.emitir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/alunos/:id/certificados/previa', 'documentos.emitir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/alunos/:id/certificados', 'documentos.emitir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/alunos/:id/declaracoes', 'documentos.emitir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/alunos/:id/documentos', 'documentos.emitir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/alunos/:id/historico', 'historico.gerir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['PUT', '/alunos/:id/historico/:classe', 'historico.gerir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/financas/rubricas', 'financas.ver', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/financas/rubricas', 'rubricas.gerir', ['director', 'subdirector_administrativo']],
  ['PATCH', '/financas/rubricas/:id', 'rubricas.gerir', ['director', 'subdirector_administrativo']],
  ['DELETE', '/financas/rubricas/:id', 'rubricas.gerir', ['director', 'subdirector_administrativo']],
  ['POST', '/financas/rubricas/:id/gerar', 'rubricas.gerir', ['director', 'subdirector_administrativo']],
  ['GET', '/financas/dividas', 'financas.ver', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/financas/dividas/pdf', 'financas.ver', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/financas/resumo', 'financas.ver', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/financas/relatorio', 'financas.ver', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/financas/relatorio/pdf', 'financas.ver', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/pedidos-documentos', 'pedidosDocumentos.gerir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/pedidos-documentos', 'pedidosDocumentos.gerir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['PATCH', '/pedidos-documentos/:id', 'pedidosDocumentos.gerir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/alunos/:id/financas', 'financas.registar', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/alunos/:id/cobrancas', 'financas.registar', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/alunos/:id/pagamentos', 'financas.registar', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/pagamentos/:id/recibo', 'financas.registar', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/pagamentos/:id/anular', 'financas.anular', ['director', 'subdirector_administrativo']],
  ['POST', '/cobrancas/:id/anular', 'financas.anular', ['director', 'subdirector_administrativo']],
  ['POST', '/alunos/:id/acesso-portal', 'portal.darAcesso', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/encarregados/:id/acesso-portal', 'portal.darAcesso', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/encarregados/:id/codigo-acesso', 'codigosAcesso.gerar', ['director', 'professor', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/encarregados/:id/utilizador-portal', 'codigosAcesso.gerar', ['director', 'professor', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/alunos/:id/codigo-acesso', 'codigosAcesso.gerar', ['director', 'professor', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/turmas/:id/acessos-alunos', 'codigosAcesso.gerar', ['director', 'professor', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/turmas/:id/acessos-encarregados', 'codigosAcesso.gerar', ['director', 'professor', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/turmas/:id/acessos-encarregados', 'codigosAcesso.gerar', ['director', 'professor', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/pedidos-acesso', 'pedidosAcesso.gerir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['POST', '/pedidos-acesso/:id', 'pedidosAcesso.gerir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/portal/educandos', 'portal.ver', ['aluno', 'encarregado']],
  ['GET', '/portal/alunos/:id', 'portal.ver', ['aluno', 'encarregado']],
  ['GET', '/portal/alunos/:id/quadro-honra', 'portal.ver', ['aluno', 'encarregado']],
  ['GET', '/portal/alunos/:id/quadro-honra-especial', 'portal.ver', ['aluno', 'encarregado']],
  ['GET', '/portal/alunos/:id/quadro-honra-especial/fotografias/:aluno', 'portal.ver', ['aluno', 'encarregado']],
  ['GET', '/portal/avisos', 'portal.ver', ['aluno', 'encarregado']],
  ['POST', '/portal/avisos/lidos', 'portal.ver', ['aluno', 'encarregado']],
  ['GET', '/portal/comunicados', 'comunicados.ver', ['aluno', 'coordenador', 'director', 'encarregado', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['POST', '/portal/comunicados/lidos', 'comunicados.ver', ['aluno', 'coordenador', 'director', 'encarregado', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['GET', '/portal/alunos/:id/boletim', 'portal.ver', ['aluno', 'encarregado']],
  ['GET', '/portal/pagamentos/:id/recibo', 'portal.ver', ['aluno', 'encarregado']],
  ['GET', '/documentos/:id/pdf', 'documentos.emitir', ['director', 'secretaria', 'subdirector_administrativo']],
  ['GET', '/auditoria', 'auditoria.ver', ['director']],
];

const config = {
  producao: false,
  jwt: { segredo: 'segredo-de-teste-com-mais-de-32-caracteres', expira: '1h' },
  corsOrigens: [],
  limiteLogin: 10,
};

/** As rotas montadas: chave "MÉTODO caminho" → { perfis } (exigirPerfil) ou { accao } (exigirPermissao). */
function rotasMontadas() {
  const mapa = new Map();
  for (const camada of criarRotas(config).stack) {
    const rota = camada.route;
    if (!rota) continue;
    const guardas = rota.stack.map((c) => c.handle).filter((h) => h.perfis || h.accao);
    for (const metodo of Object.keys(rota.methods).filter((m) => rota.methods[m])) {
      mapa.set(`${metodo.toUpperCase()} ${rota.path}`, guardas);
    }
  }
  return mapa;
}

const quemPode = (accao) => Perfil.codigos().filter((c) => Perfil.de(c).pode(accao)).sort();

describe('Permissões dos perfis = listas de perfis das rotas (F2.2)', () => {
  const montadas = rotasMontadas();
  const chaves = new Set(TABELA.map(([m, c]) => `${m} ${c}`));

  it('a tabela não tem rotas repetidas e usa só acções do catálogo', () => {
    expect(chaves.size).toBe(TABELA.length);
    for (const [, , accao] of TABELA) expect(Object.hasOwn(ACCOES, accao)).toBe(true);
  });

  it('todas as rotas com guarda de perfil ou de permissão estão na tabela, e só essas', () => {
    const protegidas = [...montadas].filter(([, guardas]) => guardas.length).map(([k]) => k).sort();
    expect(protegidas).toEqual([...chaves].sort());
  });

  it('cada rota tem uma só guarda', () => {
    for (const [chave, guardas] of montadas) if (guardas.length) expect(guardas.length, chave).toBe(1);
  });

  it.each(TABELA)('%s %s → %s: os mesmos perfis de antes', (metodo, caminho, accao, antes) => {
    expect(quemPode(accao)).toEqual([...antes].sort());
    const [guarda] = montadas.get(`${metodo} ${caminho}`);
    if (guarda.perfis) expect([...new Set(guarda.perfis)].sort()).toEqual([...antes].sort());
    else expect(guarda.accao).toBe(accao);
  });

  it('todas as acções do catálogo protegem pelo menos uma rota', () => {
    const usadas = new Set(TABELA.map(([, , a]) => a));
    expect(Object.keys(ACCOES).filter((a) => !usadas.has(a))).toEqual([]);
  });
});
