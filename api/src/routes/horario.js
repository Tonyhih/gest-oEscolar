import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import * as E from '../validacao/esquemas.js';
import { HorarioController } from '../controladores/HorarioController.js';

/**
 * Rotas do horário automático (RF119).
 * @param {import('express').Router} r
 * @param {{ auth: Function, controller?: HorarioController }} opcoes
 */
export function rotasHorario(r, { auth, controller: H = new HorarioController() }) {
  r.get('/horario', auth, pode('horario.gerir'), v({ query: E.filtroHorario }), H.obter);
  r.put('/horario', auth, pode('horario.gerir'), v({ body: E.horario }), H.gravar);
}
