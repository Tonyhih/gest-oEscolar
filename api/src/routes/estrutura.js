import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';

/**
 * Rotas da estrutura de ensino (Fase 3): anos lectivos e trimestres, prolongamentos por turma, classes,
 * cursos, disciplinas e planos curriculares. Os caminhos, a ordem e as respostas são os de antes; apagar
 * continua com o resto do «apagar» (ainda não migrado), por isso chega em `apagar`.
 * @param {import('express').Router} r
 * @param {{ auth: Function, escola: Function[], controller: import('../controladores/EstruturaController.js').EstruturaController, apagar: Record<string, Function> }} opcoes
 */
export function rotasEstrutura(r, { auth, escola, controller: S, apagar: A }) {
  const ANOS = [auth, pode('anosLectivos.gerir')];
  const CURSOS = [auth, pode('cursos.gerir')];
  r.get('/anos-lectivos', ...escola, S.listarAnos);
  r.post('/anos-lectivos', ...ANOS, v({ body: E.anoLectivo }), S.criarAno);
  r.patch('/anos-lectivos/:id', ...ANOS, v({ params: paramsId, body: E.actualizarAno }), S.actualizarAno);
  // Prazo de lançamento prolongado só para uma turma (direcção pedagógica)
  r.get('/anos-lectivos/:id/prolongamentos', ...ANOS, v({ params: paramsId }), S.listarProlongamentos);
  r.put('/turmas/:id/trimestres/:n/prolongamento', ...ANOS, v({ params: E.paramsTurmaTrimestre, body: E.prolongamentoTurma }), S.prolongarTrimestreTurma);
  r.delete('/anos-lectivos/:id', ...ANOS, v({ params: paramsId }), A.ano);
  r.post('/anos-lectivos/:id/activar', auth, pode('anosLectivos.activar'), v({ params: paramsId }), S.activarAno);
  r.get('/catalogo/classes', ...escola, S.catalogo);
  r.get('/classes', ...escola, S.listarClasses);
  r.post('/classes', ...ANOS, v({ body: E.classe }), S.criarClasse);
  r.patch('/classes/:id', ...ANOS, v({ params: paramsId, body: E.configClasse }), S.actualizarClasse);
  r.delete('/classes/:id', ...ANOS, v({ params: paramsId }), A.classe);
  r.get('/cursos', ...escola, S.listarCursos);
  r.post('/cursos', ...CURSOS, v({ body: E.curso }), S.criarCurso);
  r.patch('/cursos/:id', ...CURSOS, v({ params: paramsId, body: E.actualizarCurso }), S.actualizarCurso);
  r.delete('/cursos/:id', ...CURSOS, v({ params: paramsId }), A.curso);
  r.get('/disciplinas', ...escola, S.listarDisciplinas);
  r.post('/disciplinas', ...CURSOS, v({ body: E.disciplina }), S.criarDisciplina);
  r.patch('/disciplinas/:id', ...CURSOS, v({ params: paramsId, body: E.actualizarDisciplina }), S.actualizarDisciplina);
  r.delete('/disciplinas/:id', ...CURSOS, v({ params: paramsId }), A.disciplina);
  r.get('/planos-curriculares', ...escola, v({ query: E.filtroPlanos }), S.listarPlanos);
  r.post('/planos-curriculares', ...CURSOS, v({ body: E.plano }), S.criarPlano);
  r.put('/planos-curriculares/:id', ...CURSOS, v({ params: paramsId, body: E.substituirPlano }), S.substituirPlano);
  r.delete('/planos-curriculares/:id', ...CURSOS, v({ params: paramsId }), A.plano);
  // Catálogo nacional dos planos curriculares: cursos, disciplinas e grelhas; gravar o plano a partir dele
  r.get('/catalogo/cursos', ...escola, S.cursosDoCatalogo);
  r.get('/catalogo/disciplinas', ...escola, S.disciplinasDoCatalogo);
  r.get('/catalogo/cursos/:codigo/classes/:classe', ...escola, v({ params: E.paramsGrelhaCatalogo }), S.grelhaDoCatalogo);
  r.post('/planos-curriculares/do-catalogo', ...CURSOS, v({ body: E.planoDoCatalogo }), S.gravarPlanoDoCatalogo);
  // Antes de criar a turma só com o curso e a classe do catálogo: cria a classe, o curso e o plano que faltarem
  r.post('/catalogo/preparar-turma', auth, pode('turmas.gerir'), v({ body: E.prepararTurmaDoCatalogo }), S.prepararTurmaDoCatalogo);
}
