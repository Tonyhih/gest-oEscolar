import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { PessoasController } from '../controladores/PessoasController.js';

/**
 * Rotas das pessoas da escola (Fase 3): alunos, encarregados e professores. Os caminhos e as respostas são
 * os de antes; só mudaram de ficheiro. A área do professor (/professores/eu) é das turmas.
 * @param {import('express').Router} r
 * @param {{ auth: Function }} opcoes
 */
export function rotasPessoas(r, { auth }) {
  const P = new PessoasController();
  r.get('/alunos', auth, pode('alunos.ver'), v({ query: E.filtroAlunos }), P.listarAlunos);
  r.post('/alunos', auth, pode('alunos.gerir'), v({ body: E.aluno }), P.criarAluno);
  r.get('/alunos/:id', auth, pode('alunos.ver'), v({ params: paramsId }), P.obterAluno);
  r.patch('/alunos/:id', auth, pode('alunos.gerir'), v({ params: paramsId, body: E.actualizarAluno }), P.actualizarAluno);
  r.put('/alunos/:id/encarregados', auth, pode('alunos.gerir'), v({ params: paramsId, body: E.encarregadosAluno }), P.definirEncarregados);
  r.get('/encarregados', auth, pode('encarregados.gerir'), v({ query: E.filtroPesquisa }), P.listarEncarregados);
  r.post('/encarregados', auth, pode('encarregados.gerir'), v({ body: E.encarregado }), P.criarEncarregado);
  r.get('/professores', auth, pode('professores.ver'), P.listarProfessores);
  r.post('/professores', auth, pode('professores.gerir'), v({ body: E.professor }), P.criarProfessor);
  r.patch('/professores/:id', auth, pode('professores.gerir'), v({ params: paramsId, body: E.actualizarProfessor }), P.actualizarProfessor);
}
