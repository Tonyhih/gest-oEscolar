import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { CobrancaController } from '../controladores/CobrancaController.js';

/**
 * Rotas da cobrança da plataforma (Fase 3): definições, preço por aluno, notas de cobrança, pago ou não
 * pago, e a auditoria do administrador. Os caminhos, a ordem e as respostas são os de antes.
 * @param {import('express').Router} r
 * @param {{ AP: Function[], caro: Function }} opcoes
 */
export function rotasCobranca(r, { AP, caro }) {
  const CB = new CobrancaController();
  r.get('/plataforma/definicoes', ...AP, CB.definicoes);
  r.patch('/plataforma/definicoes', ...AP, v({ body: E.definicoesPlataforma }), CB.actualizarDefinicoes);
  r.get('/plataforma/cobranca', ...AP, CB.resumo);
  r.put('/plataforma/escolas/:id/preco-aluno', ...AP, v({ params: paramsId, body: E.precoEscola }), CB.definirPreco);
  r.post('/plataforma/escolas/:id/notas-cobranca', ...AP, v({ params: paramsId, body: E.novaNotaCobranca }), CB.emitir);
  r.get('/plataforma/notas-cobranca', ...AP, v({ query: E.filtroNotasCobranca }), CB.listar);
  r.get('/plataforma/notas-cobranca/:id/pdf', ...AP, caro, v({ params: paramsId }), CB.pdf);
  r.patch('/plataforma/notas-cobranca/:id/pagamento', ...AP, v({ params: paramsId, body: E.pagamentoNotaCobranca }), CB.pagamento);
  r.get('/plataforma/auditoria', ...AP, v({ query: E.filtroAuditoriaPlataforma }), CB.auditoria);
}
