import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paginacao, paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { UtilizadoresController } from '../controladores/UtilizadoresController.js';

/**
 * Rotas da equipa da escola (Fase 3, RF07–RF09). Os caminhos, a ordem e as respostas são os de antes;
 * apagar continua com o resto do «apagar» (ainda não migrado), por isso chega em `apagar`.
 * @param {import('express').Router} r
 * @param {{ auth: Function, caro: Function, apagar: Function }} opcoes
 */
export function rotasUtilizadores(r, { auth, caro, apagar }) {
  const U = new UtilizadoresController();
  const GERE = [auth, pode('utilizadores.gerir')];
  r.get('/utilizadores', ...GERE, v({ query: E.filtroUtilizadores.merge(paginacao) }), U.listar);
  r.get('/utilizadores/credenciais/pdf', ...GERE, caro, U.credenciaisPdf);
  r.post('/utilizadores', ...GERE, v({ body: E.novoUtilizador }), U.criar);
  r.post('/utilizadores/importar', ...GERE, caro, v({ body: E.importarUtilizadores }), U.importar);
  r.patch('/utilizadores/:id', ...GERE, v({ params: paramsId, body: E.actualizarUtilizador }), U.actualizar);
  r.delete('/utilizadores/:id', ...GERE, v({ params: paramsId }), apagar);
  r.post('/utilizadores/:id/repor-palavra-passe', ...GERE, v({ params: paramsId }), U.reporPalavraPasse);
}
