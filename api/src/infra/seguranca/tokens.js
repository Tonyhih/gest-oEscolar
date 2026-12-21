import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

/**
 * Tokens de sessão (Fase 3, infra): o JWT fica aqui, atrás de uma classe pequena (responsabilidade única).
 * Algoritmo fixo, emissor e audiência (RFC 8725).
 */
const EMISSOR = 'gestao-escolar-api';
const AUDIENCIA = 'gestao-escolar-web';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class TokenInvalido extends Error {}

export class EmissorDeTokens {
  #segredo;
  #expira;

  /** @param {{ jwt: { segredo: string, expira: string|number } }} config */
  constructor(config) {
    this.#segredo = config.jwt.segredo;
    this.#expira = config.jwt.expira;
  }

  /**
   * Assina um token. sv: versão da sessão (muda com a palavra-passe e invalida os tokens emitidos antes);
   * jti: identifica este token, para o «Sair» o poder terminar no servidor; auth_time: quando a pessoa entrou.
   * Sem `exp`, expira ao fim do tempo configurado.
   */
  assinar({ id, versao, desde, exp }) {
    return jwt.sign({ sv: versao ?? 0, auth_time: desde, ...(exp ? { exp } : {}) }, this.#segredo, {
      algorithm: 'HS256', subject: id, issuer: EMISSOR, audience: AUDIENCIA, jwtid: randomUUID(),
      ...(exp ? {} : { expiresIn: this.#expira }),
    });
  }

  /** Quando expira o token (segundos), sem o verificar. */
  expiracao(token) { return jwt.decode(token).exp; }

  /** Verifica o token. Devolve o id do utilizador, a versão da sessão, o jti, a expiração e desde quando. */
  verificar(token) {
    let dados;
    try {
      dados = jwt.verify(token, this.#segredo, { algorithms: ['HS256'], issuer: EMISSOR, audience: AUDIENCIA });
    } catch {
      throw new TokenInvalido();
    }
    const jti = typeof dados.jti === 'string' && UUID.test(dados.jti) ? dados.jti : null;
    // Tokens anteriores ao auth_time: conta-se desde que foram emitidos
    const desde = Number.isInteger(dados.auth_time) ? dados.auth_time : dados.iat;
    return { id: dados.sub, versao: Number.isInteger(dados.sv) ? dados.sv : 0, jti, expira: dados.exp, desde };
  }
}
