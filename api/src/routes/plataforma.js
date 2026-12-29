import { validar as v } from '../middleware/validar.js';
import { paramsId, paginacao } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { interruptor } from '../validacao/facturacao.js';
import { PlataformaController } from '../controladores/PlataformaController.js';

/**
 * Rotas do administrador da plataforma para as escolas (Fase 3): escolas, logótipo (do módulo da escola),
 * director e equipa, palavra-passe do director (só com o «Acesso restrito» aberto nesta sessão). Os
 * caminhos, a ordem e as respostas são os de antes.
 * @param {import('express').Router} r
 * @param {{ AP: Function[], acessoRestrito: Function, caro: Function, logotipo: import('../controladores/EscolaController.js').EscolaController }} opcoes
 */
export function rotasPlataforma(r, { AP, acessoRestrito, caro, logotipo: EC }) {
  const PC = new PlataformaController();
  const AR = [...AP, acessoRestrito];
  r.get('/plataforma/escolas', ...AP, v({ query: paginacao }), PC.listar);
  r.post('/plataforma/escolas', ...AP, v({ body: E.escola }), PC.criar);
  r.patch('/plataforma/escolas/:id', ...AP, v({ params: paramsId, body: E.estadoEscola }), PC.actualizar);
  r.patch('/plataforma/escolas/:id/nome', ...AP, v({ params: paramsId, body: E.nomeEscola }), PC.actualizarNome);
  r.patch('/plataforma/escolas/:id/local', ...AP, v({ params: paramsId, body: E.localEscola }), PC.actualizarLocal);
  r.put('/plataforma/escolas/:id/facturacao', ...AP, v({ params: paramsId, body: interruptor }), PC.ligarFacturacao);
  r.get('/plataforma/escolas/:id/logotipo', ...AP, v({ params: paramsId }), EC.logotipoDaEscola);
  r.put('/plataforma/escolas/:id/logotipo', ...AP, v({ params: paramsId, body: E.logotipo }), EC.guardarLogotipoDaEscola);
  r.delete('/plataforma/escolas/:id/logotipo', ...AP, v({ params: paramsId }), EC.apagarLogotipoDaEscola);
  r.post('/plataforma/escolas/:id/director', ...AP, v({ params: paramsId, body: E.pessoaConta }), PC.criarDirector);
  r.get('/plataforma/escolas/:id/equipa', ...AP, v({ params: paramsId }), PC.equipa);
  r.post('/plataforma/escolas/:id/director/mudar', ...AP, v({ params: paramsId, body: E.mudarDirector }), PC.mudarDirector);
  r.post('/plataforma/escolas/:id/director/palavra-passe', ...AR, v({ params: paramsId, body: E.redefinirPalavraPasseDirector }), PC.redefinirPalavraPasseDirector);
  r.get('/plataforma/escolas/:id/director/palavra-passe/nota', ...AR, caro, v({ params: paramsId, query: E.notaPedidoPalavraPasse }), PC.notaPedidoPalavraPasse);
  r.get('/plataforma/escolas/:id/director/pedidos', ...AR, v({ params: paramsId }), PC.pedidosPalavraPasse);
  r.get('/plataforma/escolas/:id/director/pedidos/:pedidoId', ...AR, v({ params: E.paramsPedidoPalavraPasse }), PC.pedidoPalavraPasse);
}
