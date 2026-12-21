import { contextoSistema } from '../middleware/autenticacao.js';
import { limitarPedidos } from '../middleware/limites.js';
import { validar as v } from '../middleware/validar.js';
import * as E from '../validacao/esquemas.js';
import { AutenticacaoController } from '../controladores/AutenticacaoController.js';

/**
 * Rotas da autenticação (Fase 3, RF05–RF06). Os caminhos, a ordem e as respostas são os de antes.
 * @param {import('express').Router} r
 * @param {{ config: object, auth: Function, auth2: Function, limiteEntrada: Function }} opcoes
 *   auth2: sessão aceite mesmo com a troca da palavra-passe pendente
 */
export function rotasAutenticacao(r, { config, auth, auth2, limiteEntrada }) {
  const A = new AutenticacaoController(config);
  r.post('/auth/login', contextoSistema, limiteEntrada, v({ body: E.login }), A.entrar);
  r.get('/auth/eu', auth2, A.eu);
  r.post('/auth/renovar', auth, A.renovar);
  r.post('/auth/sair', auth2, A.sair); // termina esta sessão no servidor
  // «Sair» feito sem rede: o telemóvel envia só o identificador da sessão quando a ligação volta
  r.post('/auth/sair-pendente', contextoSistema, limitarPedidos(config.limitePedidos ?? 10), v({ body: E.sairPendente }), A.sairPendente);
  r.post('/auth/palavra-passe', auth2, v({ body: E.alterarPalavraPasse }), A.alterarPalavraPasse);
}
