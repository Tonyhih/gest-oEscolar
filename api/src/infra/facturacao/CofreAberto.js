import { constants, createDecipheriv, createPublicKey, privateDecrypt } from 'node:crypto';
import { CofreFechado, ligacaoAoDono } from './CofreFechado.js';
import { ChavePrivada } from './ChavePrivada.js';

/**
 * O cofre com a chave privada: o único que devolve a chave de uma escola. Só o enviador o pode ter (entrega 8). A API recusa
 * arrancar com a chave privada do cofre no ambiente (config/ambiente.js).
 */
export class CofreAberto extends CofreFechado {
  #privada;

  /** @param {import('node:crypto').KeyObject} privada */
  constructor(privada) {
    super(createPublicKey(privada));
    this.#privada = privada;
  }

  /**
   * @param {import('./CofreFechado.js').Envelope} envelope
   * @param {import('./CofreFechado.js').DonoDaChave} dono
   * @returns {ChavePrivada}
   */
  abrir(envelope, dono) {
    if (envelope.cofre !== this.id) throw new Error('A chave desta escola foi guardada noutro cofre.');
    try {
      const chaveDaCifra = privateDecrypt({ key: this.#privada, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(envelope.chave_envolvida));
      const cifra = createDecipheriv('aes-256-gcm', chaveDaCifra, Buffer.from(envelope.vetor), { authTagLength: 16 });
      cifra.setAAD(ligacaoAoDono(dono));
      cifra.setAuthTag(Buffer.from(envelope.marca));
      const claro = Buffer.concat([cifra.update(Buffer.from(envelope.cifrado)), cifra.final()]);
      const chave = ChavePrivada.deGuardada(claro);
      claro.fill(0);
      chaveDaCifra.fill(0);
      if (chave.impressaoDigital !== dono.impressaoDigital) throw new Error('impressão digital');
      return chave;
    } catch {
      throw new Error('A chave guardada desta escola não abre: foi alterada ou não é dela.');
    }
  }
}
