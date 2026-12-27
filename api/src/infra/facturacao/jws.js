import { constants, createPublicKey, verify } from 'node:crypto';

/**
 * As assinaturas da AGT: JWS compacto (RFC 7515) com RS256, em base64url sem enchimento, sobre o objecto JSON inteiro, sem
 * espaços e com os campos pela ordem dada. O tamanho depende da chave e do conteúdo: não se corta aos 256 caracteres que a
 * tabela da AGT indica, porque a própria documentação diz que varia e o exemplo dela é maior.
 */

const base64url = (texto) => Buffer.from(texto, 'utf8').toString('base64url');

/** A documentação da AGT manda «JWT» no cabeçalho, e os exemplos dela trazem «JOSE». Se um for recusado, muda-se aqui. */
export const TIPO_DO_CABECALHO = 'JWT';

/**
 * @param {Record<string, any>} campos
 * @param {import('./ChavePrivada.js').ChavePrivada} chave
 * @param {{ typ?: string }} [opcoes]
 */
export function assinarJws(campos, chave, { typ = TIPO_DO_CABECALHO } = {}) {
  const aAssinar = `${base64url(JSON.stringify({ alg: 'RS256', typ }))}.${base64url(JSON.stringify(campos))}`;
  return `${aAssinar}.${chave.assinar(aAssinar).toString('base64url')}`;
}

/**
 * O que foi assinado, se a assinatura for mesmo dessa chave; null se não for.
 * @param {string} jws
 * @param {string} publica SPKI em base64 (ChavePrivada.publica)
 * @returns {Record<string, any>|null}
 */
export function lerJws(jws, publica) {
  try {
    const [cabecalho, corpo, assinatura, ...resto] = jws.split('.');
    if (resto.length || !assinatura) return null;
    // O algoritmo é sempre o nosso: nunca se aceita o que vier no cabeçalho
    if (JSON.parse(Buffer.from(cabecalho, 'base64url').toString('utf8')).alg !== 'RS256') return null;
    const key = createPublicKey({ key: Buffer.from(publica, 'base64'), format: 'der', type: 'spki' });
    const certa = verify('sha256', Buffer.from(`${cabecalho}.${corpo}`), { key, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(assinatura, 'base64url'));
    return certa ? JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8')) : null;
  } catch {
    return null;
  }
}
