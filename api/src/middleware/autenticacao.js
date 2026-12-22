import { ErroAplicacao } from './erros.js';
import { verificarToken, carregarUtilizador, sessaoTerminada } from '../aplicacao/autenticacao/index.js';
import { idempotencia } from './idempotencia.js';
import { ContextoEscola } from '../infra/contexto-escola.js';
import { ETAPAS, naEtapa } from './cadeia.js';

/**
 * Exige um token válido e carrega req.utilizador da base de dados.
 * Com trocarPalavraPasse pendente, só as rotas marcadas com permitirTrocaPendente funcionam.
 */
export const exigirAutenticacao = (config, { permitirTrocaPendente = false } = {}) => naEtapa(ETAPAS.AUTENTICACAO, async (req, res, next) => {
  const [tipo, token] = (req.get('authorization') ?? '').split(' ');
  if (tipo !== 'Bearer' || !token) throw new ErroAplicacao('Sessão inválida ou expirada.', 401);

  const sessao = verificarToken(config, token);
  const { id, versao } = sessao;
  // A conta procura-se antes de se saber a escola (contexto de sistema); depois o pedido fica na escola dela
  req.bd.usar(ContextoEscola.sistema());
  const u = await carregarUtilizador(req.bd, id);
  // A versão da sessão muda com a palavra-passe: os tokens emitidos antes deixam de valer
  if (!u || u.estado !== 'activo' || (u.escola && u.escola.estado !== 'activo') || versao !== u.sessaoVersao) {
    throw new ErroAplicacao('Sessão inválida ou expirada.', 401);
  }
  // Sessão terminada com «Sair» (o token pode ter sido copiado antes)
  if (await sessaoTerminada(req.bd, sessao.jti)) throw new ErroAplicacao('Sessão inválida ou expirada.', 401);
  if (u.trocarPalavraPasse && !permitirTrocaPendente) {
    throw new ErroAplicacao('Tem de alterar a palavra-passe antes de continuar.', 403, 'TROCAR_PALAVRA_PASSE');
  }
  req.utilizador = u;
  req.sessao = sessao;
  req.contexto = ContextoEscola.doUtilizador(u);
  req.bd.usar(req.contexto);
  // Registo repetido vindo do modo sem internet: responde com a resposta já guardada (a idempotência é o fim
  // deste elo da cadeia, middleware/cadeia.js)
  if (await idempotencia(req, res)) return;
  next();
});

/** Entradas públicas (login, activar, recuperar): procuram a conta em todas as escolas. */
export const contextoSistema = naEtapa(ETAPAS.ENTRADA_PUBLICA, (req, res, next) => {
  req.bd.usar(ContextoEscola.sistema());
  next();
});
