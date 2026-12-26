import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/facturacao.js';
import { FacturacaoController } from '../controladores/FacturacaoController.js';

/**
 * Rotas da facturação electrónica: os dados fiscais da escola, os estabelecimentos e o IVA das rubricas. Só o director, e só na escola
 * que tem o módulo ligado (PUT /plataforma/escolas/:id/facturacao, em routes/plataforma.js).
 * @param {import('express').Router} r
 * @param {{ auth: Function }} opcoes
 */
export function rotasFacturacao(r, { auth }) {
  const FE = new FacturacaoController();
  const director = [auth, pode('facturacao.configurar')];
  r.get('/facturacao/dados-fiscais', ...director, FE.dadosFiscais);
  r.put('/facturacao/dados-fiscais', ...director, v({ body: E.dadosFiscais }), FE.gravarDadosFiscais);
  r.post('/facturacao/estabelecimentos', ...director, v({ body: E.estabelecimento }), FE.criarEstabelecimento);
  r.patch('/facturacao/estabelecimentos/:id', ...director, v({ params: paramsId, body: E.actualizarEstabelecimento }), FE.actualizarEstabelecimento);
  r.get('/facturacao/rubricas', ...director, FE.rubricas);
  r.put('/facturacao/rubricas', ...director, v({ body: E.rubricas }), FE.gravarRubricas);
}
