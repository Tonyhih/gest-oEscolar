import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/facturacao.js';
import { CofreFechado } from '../infra/facturacao/CofreFechado.js';
import { FacturacaoController } from '../controladores/FacturacaoController.js';

/**
 * Rotas da facturação electrónica: os dados fiscais da escola, os estabelecimentos, o IVA das rubricas, a chave da AGT, o que ela
 * recusou ou ainda não recebeu, o que ficou por facturar, as notas de crédito, as substituições, as recusas, as séries e os avisos das falhas. Só o director, e só na escola que tem o módulo ligado (PUT /plataforma/escolas/:id/facturacao, em routes/plataforma.js).
 * @param {import('express').Router} r
 *
 * E as facturas em PDF, para a secretaria e para o portal. Imprimir é um POST: gasta o original, e a vez seguinte é 2.ª via.
 * @param {{ auth: Function, caro: Function, cofrePublico?: string|null, programa?: { nome: string, validacao: string }|null }} opcoes
 *   cofrePublico: a chave pública do cofre das chaves (FACTURACAO_COFRE_PUBLICA); programa: como está registado na AGT
 */
export function rotasFacturacao(r, { auth, caro, cofrePublico = null, programa = null }) {
  const FE = new FacturacaoController({ cofre: cofrePublico ? CofreFechado.daConfiguracao(cofrePublico) : null, programa });
  const director = [auth, pode('facturacao.configurar')];
  r.get('/facturacao/dados-fiscais', ...director, FE.dadosFiscais);
  r.put('/facturacao/dados-fiscais', ...director, v({ body: E.dadosFiscais }), FE.gravarDadosFiscais);
  r.post('/facturacao/estabelecimentos', ...director, v({ body: E.estabelecimento }), FE.criarEstabelecimento);
  r.patch('/facturacao/estabelecimentos/:id', ...director, v({ params: paramsId, body: E.actualizarEstabelecimento }), FE.actualizarEstabelecimento);
  r.get('/facturacao/rubricas', ...director, FE.rubricas);
  r.put('/facturacao/rubricas', ...director, v({ body: E.rubricas }), FE.gravarRubricas);
  r.put('/facturacao/chave', ...director, v({ body: E.chave }), FE.guardarChave);
  r.get('/facturacao/acompanhamento', ...director, FE.acompanhar);
  r.post('/facturacao/series', ...director, FE.pedirSeries);
  r.post('/facturacao/contingencias/:id/avisada', ...director, v({ params: paramsId }), FE.marcarContingenciaAvisada);
  r.post('/facturacao/diferencas/:id/vista', ...director, v({ params: paramsId }), FE.marcarDiferencaVista);
  r.post('/facturacao/diferencas/:id/recusa', ...director, v({ params: paramsId, body: E.recusa }), FE.tratarRecusa);
  r.post('/facturacao/pagamentos/:id/facturar', ...director, v({ params: paramsId, body: E.facturarPagamento }), FE.facturarPagamento);
  r.post('/facturacao/adiantamentos/:id/facturar', ...director, v({ params: paramsId }), FE.facturarMeses);
  r.get('/facturacao/facturas/:id', ...director, v({ params: paramsId }), FE.factura);
  r.post('/facturacao/facturas/:id/notas-credito', ...director, v({ params: paramsId, body: E.notaDeCredito }), FE.passarNota);
  r.post('/facturacao/facturas/:id/substituir', ...director, v({ params: paramsId, body: E.substituicao }), FE.substituir);
  r.post('/facturacao/facturas/:id/impressoes', auth, pode('financas.registar'), v({ params: paramsId, body: E.impressao }), caro, FE.imprimir);
  r.post('/portal/facturas/:id/impressoes', auth, pode('portal.ver'), v({ params: paramsId, body: E.impressao }), caro, FE.imprimirDoPortal);
}
