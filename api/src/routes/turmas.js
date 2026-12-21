import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { TurmasController } from '../controladores/TurmasController.js';

/**
 * Rotas das turmas, das atribuições de professores, do ranking e da distribuição (Fase 3). Os caminhos e
 * as respostas são os de antes; só mudaram de ficheiro. A área do professor (/professores/eu) fica onde
 * estava, antes de /professores/:id, e apagar a turma continua com o resto do «apagar».
 * @param {import('express').Router} r
 * @param {{ auth: Function, escola: Function[], controller: TurmasController }} opcoes
 */
export function rotasTurmas(r, { auth, escola, controller: T }) {
  r.get('/turmas', ...escola, v({ query: E.filtroTurmas }), T.listar);
  r.post('/turmas', auth, pode('turmas.gerir'), v({ body: E.turma }), T.criar);
  r.get('/turmas/:id', ...escola, v({ params: paramsId }), T.obter);
  r.patch('/turmas/:id', auth, pode('turmas.gerir'), v({ params: paramsId, body: E.actualizarTurma }), T.actualizar);
  r.get('/turmas/:id/atribuicoes', ...escola, v({ params: paramsId }), T.listarAtribuicoes);
  r.get('/turmas/:id/ranking', ...escola, v({ params: paramsId, query: E.queryTrimestreOpcional }), T.ranking);
  r.get('/distribuicao', auth, pode('distribuicao.gerir'), v({ query: E.filtroDistribuicao }), T.distribuicao);
  r.put('/turmas/:id/atribuicoes', auth, pode('distribuicao.gerir'), v({ params: paramsId, body: E.atribuicoes }), T.definirAtribuicoes);
}
