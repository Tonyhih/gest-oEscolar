import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import * as E from '../validacao/esquemas.js';
import { EscolaController } from '../controladores/EscolaController.js';

/**
 * Rotas dos dados da escola e do logótipo (Fase 3). Os caminhos e as respostas são os de antes; só mudaram
 * de ficheiro. O logótipo vêem-no a equipa e o portal (encarregados e alunos); muda-o a direcção administrativa.
 * @param {import('express').Router} r
 * @param {{ auth: Function, escola: Function[], controller: EscolaController }} opcoes
 */
export function rotasEscola(r, { auth, escola, controller: EC }) {
  r.get('/escola', ...escola, EC.escola);
  r.patch('/escola', auth, pode('escola.editar'), v({ body: E.dadosEscola }), EC.actualizarEscola);
  r.get('/escola/logotipo', auth, pode('escola.verLogotipo'), EC.logotipo);
  r.put('/escola/logotipo', auth, pode('escola.editar'), v({ body: E.logotipo }), EC.guardarLogotipo);
  r.delete('/escola/logotipo', auth, pode('escola.editar'), EC.apagarLogotipo);
  r.put('/escola/autorizacao-turmas', auth, pode('escola.autorizarTurmas'), v({ body: E.autorizarTurmas }), EC.autorizarTurmas);
}
