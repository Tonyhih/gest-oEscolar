import { estado } from '../aplicacao/acessoRestrito/index.js';
import { ErroAplicacao } from './erros.js';
import { ETAPAS, naEtapa } from './cadeia.js';

/**
 * As rotas da palavra-passe dos directores (admin da plataforma) só passam com o acesso restrito aberto nesta
 * sessão. Saiu de services/acessoRestrito.js (F0.11); o estado vem de aplicacao/acessoRestrito (Fase 3): um middleware é da camada HTTP, não dos serviços.
 */
export const exigirAcessoRestrito = naEtapa(ETAPAS.PERMISSAO, async (req, res, next) => {
  const e = await estado(req.bd, req.utilizador, req.sessao);
  if (!e.aberto) throw new ErroAplicacao('O acesso restrito está fechado: confirme a sua palavra-passe para entrar.', 403, 'ACESSO_RESTRITO');
  next();
});
