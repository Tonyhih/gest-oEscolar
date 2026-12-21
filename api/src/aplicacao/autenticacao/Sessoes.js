import { ErroAplicacao } from '../../middleware/erros.js';
import { Entrada } from '../../dominio/autenticacao/index.js';
import { sessao } from '../../vistas/utilizadores/sessao.js';
import { TokenInvalido } from '../../infra/seguranca/tokens.js';

const SESSAO_INVALIDA = () => new ErroAplicacao('Sessão inválida ou expirada.', 401);

/**
 * Emissão e leitura das sessões (Fase 3). Dependências pelo construtor:
 *   tokens   EmissorDeTokens (assinar, expiracao, verificar)
 *   relogio  { agoraEmSegundos() }
 *
 * Responsabilidade única: transformar um utilizador já verificado num token com o limite de 7 dias, e um token
 * de volta nos dados da sessão. Inversão de dependências: não conhece o JWT, só o emissor que recebe.
 */
export class Sessoes {
  #tokens;
  #relogio;

  constructor({ tokens, relogio }) {
    this.#tokens = tokens;
    this.#relogio = relogio;
  }

  /**
   * Token e dados da sessão de um utilizador já verificado.
   * @param {{ desde?: number }} [opcoes] desde: quando a pessoa entrou (segundos), para a renovação manter o limite
   */
  iniciar(utilizador, { desde } = {}) {
    const agora = this.#relogio.agoraEmSegundos();
    const inicio = desde ?? agora;
    const limite = Entrada.limiteDaSessao(inicio, agora);
    if (limite === null) throw new ErroAplicacao('A sessão expirou. Entre de novo com a palavra-passe.', 401);
    const dados = { id: utilizador.id, versao: utilizador.sessaoVersao ?? 0, desde: inicio };
    let token = this.#tokens.assinar(dados);
    if (this.#tokens.expiracao(token) > limite) token = this.#tokens.assinar({ ...dados, exp: limite });
    return { token, utilizador: sessao(utilizador) };
  }

  /** Verifica o token. Devolve o id do utilizador, a versão da sessão, o jti, a expiração e desde quando. */
  verificar(token) {
    try {
      return this.#tokens.verificar(token);
    } catch (erro) {
      if (erro instanceof TokenInvalido) throw SESSAO_INVALIDA();
      throw erro;
    }
  }
}
