import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { PortalController } from '../controladores/PortalController.js';

/**
 * Rotas do portal (Fase 3): dar acesso ao portal (secretaria ou direcção), educandos, resumo do aluno e
 * boletim. O quadro de honra e os avisos do portal ficam com os seus módulos (ainda não migrados). Os
 * caminhos e as respostas são os de antes.
 * @param {import('express').Router} r
 * @param {{ auth: Function, caro: Function }} opcoes
 */
export function rotasPortal(r, { auth, caro }) {
  const PT = new PortalController();
  r.post('/alunos/:id/acesso-portal', auth, pode('portal.darAcesso'), v({ params: paramsId, body: E.acessoPortal }), PT.acessoAluno);
  r.post('/encarregados/:id/acesso-portal', auth, pode('portal.darAcesso'), v({ params: paramsId, body: E.acessoPortal }), PT.acessoEncarregado);
  r.get('/portal/educandos', auth, pode('portal.ver'), PT.educandos);
  r.get('/portal/alunos/:id', auth, pode('portal.ver'), v({ params: paramsId }), PT.resumo);
  r.get('/portal/alunos/:id/boletim', auth, pode('portal.ver'), v({ params: paramsId, query: E.queryBoletim }), caro, PT.boletim);
}
