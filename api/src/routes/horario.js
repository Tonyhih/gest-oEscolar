import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { HorarioController } from '../controladores/HorarioController.js';

/**
 * Rotas do horário automático (RF119).
 * @param {import('express').Router} r
 * @param {{ auth: Function, caro: Function, controller?: HorarioController }} opcoes
 */
export function rotasHorario(r, { auth, caro, controller: H = new HorarioController() }) {
  r.get('/horario', auth, pode('horario.gerir'), v({ query: E.filtroHorario }), H.obter);
  r.get('/horario/pdf', auth, pode('horario.gerir'), v({ query: E.horarioPdf }), caro, H.pdf);
  r.put('/horario/horas', auth, pode('horario.gerir'), v({ body: E.horasTempos }), H.gravarHoras);
  r.put('/horario/regras-disciplinas', auth, pode('horario.gerir'), v({ body: E.regrasDisciplinas }), H.gravarRegrasDisciplinas);
  r.put('/horario/espacos', auth, pode('horario.gerir'), v({ body: E.espacosHorario }), H.gravarEspacos);
  r.post('/horario/publicacao', auth, pode('horario.gerir'), v({ body: E.anoDoHorario }), H.publicar);
  r.delete('/horario/publicacao', auth, pode('horario.gerir'), v({ query: E.anoDoHorario }), H.retirar);
  // O horário de cada um (RF120): o professor, o aluno e o encarregado
  r.get('/professores/eu/horario', auth, pode('areaProfessor.ver'), H.doProfessor);
  r.get('/portal/alunos/:id/horario', auth, pode('portal.ver'), v({ params: paramsId }), H.doAluno);
  r.put('/horario', auth, pode('horario.gerir'), v({ body: E.horario }), H.gravar);
}
