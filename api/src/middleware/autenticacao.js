import { ErroAplicacao } from './erros.js';
import { verificarToken, carregarUtilizador } from '../services/autenticacao.js';
import { idempotencia } from './idempotencia.js';

/**
 * Exige um token válido e carrega req.utilizador da base de dados.
 * Com trocarPalavraPasse pendente, só as rotas marcadas com permitirTrocaPendente funcionam.
 */
export const exigirAutenticacao = (config, { permitirTrocaPendente = false } = {}) => async (req, res, next) => {
  const [tipo, token] = (req.get('authorization') ?? '').split(' ');
  if (tipo !== 'Bearer' || !token) throw new ErroAplicacao('Sessão inválida ou expirada.', 401);

  const { id, versao } = verificarToken(config, token);
  const u = await carregarUtilizador(req.bd, id);
  // A versão da sessão muda com a palavra-passe: os tokens emitidos antes deixam de valer
  if (!u || u.estado !== 'activo' || (u.escola && u.escola.estado !== 'activo') || versao !== u.sessaoVersao) {
    throw new ErroAplicacao('Sessão inválida ou expirada.', 401);
  }
  if (u.trocarPalavraPasse && !permitirTrocaPendente) {
    throw new ErroAplicacao('Tem de alterar a palavra-passe antes de continuar.', 403, 'TROCAR_PALAVRA_PASSE');
  }
  req.utilizador = u;
  // Registo repetido vindo do modo sem internet: responde com a resposta já guardada
  if (await idempotencia(req, res)) return;
  next();
};
