import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { soDaPJFacturacao } from '../middleware/avisoPJFacturacao.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { FacturacaoController } from '../controladores/FacturacaoController.js';

/**
 * Rotas da ligação à PJ Facturação (RF122). Só respondem nas escolas a que a administração da plataforma ligou o
 * interruptor; o PDF, também depois de o desligar.
 * @param {import('express').Router} r
 * @param {{ AP: Function[], auth: Function, caro: Function, controller?: FacturacaoController }} opcoes
 */
export function rotasFacturacao(r, { AP, auth, caro, controller: F = new FacturacaoController() }) {
  r.patch('/plataforma/escolas/:id/facturacao', ...AP, v({ params: paramsId, body: E.interruptorFacturacao }), F.interruptor);
  r.get('/facturacao', auth, pode('facturacao.gerir'), F.ver);
  r.post('/facturacao/ligacao', auth, pode('facturacao.gerir'), v({ body: E.codigoFacturacao }), F.ligar);
  r.delete('/facturacao/ligacao', auth, pode('facturacao.gerir'), F.desligar);
  r.patch('/facturacao/ligacao', auth, pode('facturacao.gerir'), v({ body: E.estabelecimentoFacturacao }), F.estabelecimento);
  r.post('/facturacao/tentar', auth, pode('facturacao.gerir'), F.tentar);
  r.get('/facturacao/aviso', auth, pode('financas.ver'), F.aviso);
  r.get('/facturacao/documentos/:id/pdf', auth, pode('financas.registar'), v({ params: paramsId }), caro, F.papel);
  r.get('/portal/facturas/:id/pdf', auth, pode('portal.ver'), v({ params: paramsId }), caro, F.papelNoPortal);
  // A PJ Facturação chama aqui, sem conta: quem é vê-se pela assinatura
  r.post('/facturacao/avisos', soDaPJFacturacao, F.avisada);
}
