import { contextoSistema } from '../middleware/autenticacao.js';
import { limitarPedidos } from '../middleware/limites.js';
import { validar as v } from '../middleware/validar.js';
import * as E from '../validacao/esquemas.js';
import { AutenticacaoController } from '../controladores/AutenticacaoController.js';
import { EmailController } from '../controladores/EmailController.js';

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

  // Email: confirmar o endereço e recuperar a palavra-passe pela ligação enviada (páginas públicas, com limites)
  const M = new EmailController();
  r.get('/auth/email/estado', M.estado);
  r.post('/auth/email/confirmar', contextoSistema, limiteEntrada, v({ body: E.codigoEmail }), M.confirmar);
  r.post('/auth/email/esqueci', contextoSistema, limitarPedidos(config.limitePedidos ?? 10), v({ body: E.esqueciPalavraPasse }), M.esqueci);
  r.post('/auth/email/repor', contextoSistema, limiteEntrada, v({ body: E.reporPorEmail }), M.repor);
  r.post('/auth/email/enviar-confirmacao', auth2, M.pedirConfirmacao);
}
