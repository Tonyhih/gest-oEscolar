import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/facturacao.js';
import { CofreFechado } from '../infra/facturacao/CofreFechado.js';
import { FacturacaoController } from '../controladores/FacturacaoController.js';

/**
 * Rotas da facturação electrónica: os dados fiscais da escola, os estabelecimentos, o IVA das rubricas e a chave da AGT. Só o director, e só na escola
 * que tem o módulo ligado (PUT /plataforma/escolas/:id/facturacao, em routes/plataforma.js).
 * @param {import('express').Router} r
 * @param {{ auth: Function, cofrePublico?: string|null }} opcoes cofrePublico: a chave pública do cofre das chaves (FACTURACAO_COFRE_PUBLICA)
 */
export function rotasFacturacao(r, { auth, cofrePublico = null }) {
  const FE = new FacturacaoController({ cofre: cofrePublico ? CofreFechado.daConfiguracao(cofrePublico) : null });
  const director = [auth, pode('facturacao.configurar')];
  r.get('/facturacao/dados-fiscais', ...director, FE.dadosFiscais);
  r.put('/facturacao/dados-fiscais', ...director, v({ body: E.dadosFiscais }), FE.gravarDadosFiscais);
  r.post('/facturacao/estabelecimentos', ...director, v({ body: E.estabelecimento }), FE.criarEstabelecimento);
  r.patch('/facturacao/estabelecimentos/:id', ...director, v({ params: paramsId, body: E.actualizarEstabelecimento }), FE.actualizarEstabelecimento);
  r.get('/facturacao/rubricas', ...director, FE.rubricas);
  r.put('/facturacao/rubricas', ...director, v({ body: E.rubricas }), FE.gravarRubricas);
  r.put('/facturacao/chave', ...director, v({ body: E.chave }), FE.guardarChave);
}
