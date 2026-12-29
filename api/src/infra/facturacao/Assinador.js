import { isDeepStrictEqual } from 'node:util';
import { assinarJws, lerJws } from './jws.js';
import { camposDoDocumento, camposDoPrograma } from './camposAgt.js';

/** As assinaturas que a AGT pede. Não sabe onde se guardam as chaves nem os documentos. */
export class Assinador {
  #typ;

  /** @param {{ typ?: string }} [opcoes] typ: o do cabeçalho, se a AGT recusar o que está por omissão (jws.js) */
  constructor({ typ } = {}) { this.#typ = typ; }

  /** jwsDocumentSignature: a factura, com a chave da escola. */
  documento(documento, chave) { return assinarJws(camposDoDocumento(documento), chave, { typ: this.#typ }); }

  /** jwsSoftwareSignature: o programa, com a chave do produtor. */
  programa(programa, chave) { return assinarJws(camposDoPrograma(programa), chave, { typ: this.#typ }); }

  /** jwsSignature: um pedido à AGT (uma consulta, uma série), com a chave da escola. Os campos mudam de serviço para serviço. */
  pedido(campos, chave) { return assinarJws(campos, chave, { typ: this.#typ }); }

  /** Se a assinatura do documento é da chave que ele diz e do conteúdo que ele tem agora. */
  static confere(documento) {
    if (!documento.chave_publica) return false;
    return isDeepStrictEqual(lerJws(documento.assinatura, documento.chave_publica), camposDoDocumento(documento));
  }
}
