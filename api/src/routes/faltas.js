import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { FaltasController } from '../controladores/FaltasController.js';

/**
 * Rotas da assiduidade (Fase 3): marcar as faltas de uma aula, listar, resumir, justificar e as faltas
 * vermelhas. Os caminhos e as respostas são os de antes; só mudaram de ficheiro.
 * @param {import('express').Router} r
 * @param {{ auth: Function }} opcoes
 */
export function rotasFaltas(r, { auth }) {
  const F = new FaltasController();
  const td = E.paramsTurmaDisciplina;
  r.put('/turmas/:id/disciplinas/:disciplinaId/faltas', auth, pode('faltas.marcar'),
    v({ params: td, query: E.queryData, body: E.faltasLote }), F.marcar);
  r.get('/turmas/:id/faltas/resumo', auth, pode('faltas.verTurma'), v({ params: paramsId, query: E.queryTrimestre }), F.resumo);
  r.get('/turmas/:id/faltas', auth, pode('faltas.verTurma'), v({ params: paramsId, query: E.filtroFaltas }), F.listar);
  r.post('/faltas/:id/justificar', auth, pode('faltas.justificar'), v({ params: paramsId, body: E.motivo }), F.justificar);
  r.post('/turmas/:id/disciplinas/:disciplinaId/faltas-disciplinares', auth, pode('faltas.disciplinar'),
    v({ params: td, body: E.faltaDisciplinar }), F.disciplinar);
  r.post('/faltas/:id/anular', auth, pode('faltas.anular'), v({ params: paramsId, body: E.motivo }), F.anularDisciplinar);
}
