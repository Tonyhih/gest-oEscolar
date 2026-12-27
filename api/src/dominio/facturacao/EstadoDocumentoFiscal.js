import { conflito } from '../partilhado/erros.js';

/**
 * Estados de um documento fiscal (padrão State), da assinatura à resposta da AGT:
 *
 *   por assinar → por enviar → enviado → válido → anulado
 *                 por enviar ⇄ parado    enviado → rejeitado
 *                                        enviado → parado
 *
 * Parado não é culpa do documento: falta resolver a chave ou a série, e depois volta à fila. Um enviado só pára se a AGT
 * recusar ou cancelar o pedido inteiro sem decidir os documentos: assim não se perde o número dele. Rejeitado é final: não
 * volta atrás, nasce outro documento com outro número. Válido «com penalização» é um válido com um aviso, e a
 * contingência é uma marca do documento e da série: nenhum dos dois é um estado.
 */
export class EstadoDocumentoFiscal {
  /** @type {Map<string, EstadoDocumentoFiscal>} */
  static #estados = new Map();
  static de(valor) {
    const e = EstadoDocumentoFiscal.#estados.get(valor);
    if (!e) throw new TypeError(`Estado de documento fiscal desconhecido: ${valor}`);
    return e;
  }
  static registar(e) { EstadoDocumentoFiscal.#estados.set(e.valor, e); }
  static get valores() { return [...EstadoDocumentoFiscal.#estados.keys()]; }

  /** @returns {string} */
  get valor() { throw new TypeError('Subclasse de EstadoDocumentoFiscal sem valor.'); }
  /** @returns {string} como se diz numa mensagem */
  get nome() { return this.valor; }
  get valido() { return false; }
  get rejeitado() { return false; }
  /** Conta para efeitos fiscais: não foi rejeitado nem anulado. */
  get activo() { return true; }

  /** @returns {never} */
  #recusar(accao) { throw conflito(`Um documento ${this.nome} não pode ser ${accao}.`); }
  /** @returns {EstadoDocumentoFiscal} */
  assinar() { return this.#recusar('assinado'); }
  /** @returns {EstadoDocumentoFiscal} */
  enviar() { return this.#recusar('enviado à AGT'); }
  /** @returns {EstadoDocumentoFiscal} */
  parar() { return this.#recusar('parado'); }
  /** @returns {EstadoDocumentoFiscal} */
  retomar() { return this.#recusar('posto de novo na fila'); }
  /** @returns {EstadoDocumentoFiscal} */
  validar() { return this.#recusar('dado como válido'); }
  /** @returns {EstadoDocumentoFiscal} */
  rejeitar() { return this.#recusar('dado como rejeitado'); }
  /** @returns {EstadoDocumentoFiscal} */
  anular() { return this.#recusar('anulado'); }
  toString() { return this.valor; }
}

class PorAssinar extends EstadoDocumentoFiscal {
  get valor() { return 'por_assinar'; }
  get nome() { return 'por assinar'; }
  assinar() { return EstadoDocumentoFiscal.de('por_enviar'); }
}
class PorEnviar extends EstadoDocumentoFiscal {
  get valor() { return 'por_enviar'; }
  get nome() { return 'por enviar'; }
  enviar() { return EstadoDocumentoFiscal.de('enviado'); }
  parar() { return EstadoDocumentoFiscal.de('parado'); }
}
class Parado extends EstadoDocumentoFiscal {
  get valor() { return 'parado'; }
  retomar() { return EstadoDocumentoFiscal.de('por_enviar'); }
}
class Enviado extends EstadoDocumentoFiscal {
  get valor() { return 'enviado'; }
  parar() { return EstadoDocumentoFiscal.de('parado'); }
  validar() { return EstadoDocumentoFiscal.de('valido'); }
  rejeitar() { return EstadoDocumentoFiscal.de('rejeitado'); }
}
class Valido extends EstadoDocumentoFiscal {
  get valor() { return 'valido'; }
  get nome() { return 'válido'; }
  get valido() { return true; }
  anular() { return EstadoDocumentoFiscal.de('anulado'); }
}
class Rejeitado extends EstadoDocumentoFiscal {
  get valor() { return 'rejeitado'; }
  get rejeitado() { return true; }
  get activo() { return false; }
}
class Anulado extends EstadoDocumentoFiscal {
  get valor() { return 'anulado'; }
  get activo() { return false; }
}

for (const E of [PorAssinar, PorEnviar, Parado, Enviado, Valido, Rejeitado, Anulado]) EstadoDocumentoFiscal.registar(Object.freeze(new E()));
