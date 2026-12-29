import { constants, createHash, createPrivateKey, createPublicKey, generateKeyPair, sign, verify } from 'node:crypto';
import { promisify } from 'node:util';
import { regra } from '../../dominio/partilhado/erros.js';

const gerarPar = promisify(generateKeyPair);
const BITS_MINIMO = 2048; // o que a AGT aceita
const BITS_MAXIMO = 8192; // acima disto, uma chave colada de propósito só servia para ocupar o servidor
const PRIVADA = /-----BEGIN (RSA )?PRIVATE KEY-----([\s\S]+?)-----END \1?PRIVATE KEY-----/;

/**
 * Uma chave privada RSA, em memória. Nunca se mostra nem se regista: escrita num texto, em JSON ou na consola não diz nada,
 * e os erros de leitura não repetem o que foi colado. Só sai daqui para o cofre (paraGuardar).
 */
export class ChavePrivada {
  #chave;
  #publica;

  /** @param {import('node:crypto').KeyObject} chave */
  constructor(chave) {
    if (chave.type !== 'private' || chave.asymmetricKeyType !== 'rsa') throw regra('A chave tem de ser RSA. Copie a chave privada que está no portal da AGT.');
    const bits = chave.asymmetricKeyDetails?.modulusLength ?? 0;
    if (bits < BITS_MINIMO || bits > BITS_MAXIMO) throw regra(`A chave tem ${bits} bits, e a AGT pede pelo menos ${BITS_MINIMO}.`);
    this.#chave = chave;
    this.#publica = createPublicKey(chave).export({ type: 'spki', format: 'der' });
  }

  /**
   * A chave que alguém colou: em PEM, com ou sem as linhas BEGIN e END e mesmo com as quebras de linha perdidas pelo caminho.
   * @param {string} texto
   */
  static ler(texto) {
    if (/ENCRYPTED/.test(texto)) throw regra('Esta chave está protegida por palavra-passe. Copie a chave privada tal como o portal da AGT a mostra.');
    const pem = PRIVADA.exec(texto);
    if (!pem && /PUBLIC KEY|CERTIFICATE/.test(texto)) throw regra('Colou a chave pública. É precisa a chave privada, que está ao lado no portal da AGT.');
    const der = Buffer.from((pem ? pem[2] : texto).replace(/\\[nr]/g, '').replace(/[^A-Za-z0-9+/=]/g, ''), 'base64');
    for (const type of /** @type {const} */ (['pkcs8', 'pkcs1'])) {
      let chave;
      try { chave = createPrivateKey({ key: der, format: 'der', type }); } catch { continue; }
      const lida = new ChavePrivada(chave);
      // Um carácter trocado a meio pode dar uma chave que se lê e assina mal
      if (lida.#coerente()) return lida;
    }
    throw regra('Isto não é uma chave privada completa. Copie-a outra vez do portal da AGT, desde a linha BEGIN até à linha END.');
  }

  /** Uma chave nova: só para os ensaios, porque as verdadeiras dá-as a AGT. */
  static async gerar(bits = BITS_MINIMO) { return new ChavePrivada((await gerarPar('rsa', { modulusLength: bits })).privateKey); }

  /** A pública, em SPKI e base64. */
  get publica() { return this.#publica.toString('base64'); }
  /** O SHA-256 da pública: identifica a chave sem a mostrar. */
  get impressaoDigital() { return createHash('sha256').update(this.#publica).digest('hex'); }

  /** @param {string} texto @returns {Buffer} RSA (PKCS#1 v1.5) com SHA-256 */
  assinar(texto) { return sign('sha256', Buffer.from(texto, 'utf8'), { key: this.#chave, padding: constants.RSA_PKCS1_PADDING }); }

  /** Os bytes da chave, só para o cofre os cifrar. */
  paraGuardar() { return this.#chave.export({ type: 'pkcs8', format: 'der' }); }
  /** @param {Buffer} bytes o que paraGuardar deu */
  static deGuardada(bytes) { return new ChavePrivada(createPrivateKey({ key: bytes, format: 'der', type: 'pkcs8' })); }

  #coerente() {
    try { return verify('sha256', Buffer.from('ensaio'), createPublicKey(this.#chave), this.assinar('ensaio')); } catch { return false; }
  }

  toJSON() { return '[chave privada]'; }
  toString() { return '[chave privada]'; }
}
