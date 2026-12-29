import { constants, createCipheriv, createHash, createPublicKey, publicEncrypt, randomBytes } from 'node:crypto';

const BITS_MINIMO = 3072;

/**
 * @typedef {{ escolaId: string, nif: string, ambiente: string, impressaoDigital: string }} DonoDaChave
 * @typedef {{ cofre: string, chave_envolvida: Buffer, vetor: Buffer, marca: Buffer, cifrado: Buffer }} Envelope
 */

/** De quem é a chave, preso à cifra: um envelope copiado para outra escola, outro NIF ou outro ambiente não abre. */
export const ligacaoAoDono = (/** @type {DonoDaChave} */ d) =>
  Buffer.from(JSON.stringify(['pjschool:chave-fiscal', 1, d.escolaId, d.nif, d.ambiente, d.impressaoDigital]), 'utf8');

/**
 * O cofre das chaves das escolas, visto por quem só lá pode pôr coisas: tem a chave pública do cofre e mais nada. É o que a
 * API usa. Guardar não dá para abrir: nem com a base inteira, nem com tudo o que o processo da API sabe.
 *
 * Cada chave cifra-se com AES-256-GCM e uma chave própria, ao acaso; essa é que se cifra para o cofre, com RSA-OAEP.
 */
export class CofreFechado {
  #publica;
  #id;

  /** @param {import('node:crypto').KeyObject} publica */
  constructor(publica) {
    if (publica.type !== 'public' || publica.asymmetricKeyType !== 'rsa' || (publica.asymmetricKeyDetails?.modulusLength ?? 0) < BITS_MINIMO) {
      throw new TypeError(`O cofre das chaves precisa de uma chave pública RSA de pelo menos ${BITS_MINIMO} bits.`);
    }
    this.#publica = publica;
    this.#id = createHash('sha256').update(publica.export({ type: 'spki', format: 'der' })).digest('hex');
  }

  /**
   * Da configuração: a chave pública do cofre, em PEM ou só o miolo (uma linha de base64, que é o que cabe numa variável).
   * Uma chave privada é recusada: o Node tirava-lhe a pública sem avisar, e ela ficava onde não pode estar.
   * @param {string} texto
   */
  static daConfiguracao(texto) {
    if (/PRIVATE/.test(texto)) throw new TypeError('É a chave privada do cofre, e aqui só pode estar a pública.');
    const der = Buffer.from(texto.replace(/-----[A-Z ]+-----/g, '').replace(/\\n|\s/g, ''), 'base64');
    let publica;
    try { publica = createPublicKey({ key: der, format: 'der', type: 'spki' }); } catch { throw new TypeError('Não é uma chave pública.'); }
    return new CofreFechado(publica);
  }

  /** Identifica o cofre, para se saber qual abre cada chave quando ele for trocado. */
  get id() { return this.#id; }

  /**
   * @param {import('./ChavePrivada.js').ChavePrivada} chave
   * @param {{ escolaId: string, nif: string, ambiente: string }} dono
   * @returns {Envelope}
   */
  fechar(chave, dono) {
    const chaveDaCifra = randomBytes(32);
    const vetor = randomBytes(12);
    const cifra = createCipheriv('aes-256-gcm', chaveDaCifra, vetor);
    cifra.setAAD(ligacaoAoDono({ ...dono, impressaoDigital: chave.impressaoDigital }));
    const claro = chave.paraGuardar();
    const cifrado = Buffer.concat([cifra.update(claro), cifra.final()]);
    const envolvida = publicEncrypt({ key: this.#publica, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, chaveDaCifra);
    claro.fill(0);
    chaveDaCifra.fill(0);
    return { cofre: this.#id, chave_envolvida: envolvida, vetor, marca: cifra.getAuthTag(), cifrado };
  }
}
