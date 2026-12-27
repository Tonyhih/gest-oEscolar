import { randomUUID } from 'node:crypto';
import { CadeiaFiscal } from '../../../dominio/facturacao/index.js';

const BYTES_MAXIMO = 750_000; // folga: a AGT recusa pedidos acima de 1 MB

/**
 * Junta num envio os documentos assinados de um NIF, os mais antigos primeiro, e guarda-o tal como vai seguir. Só depois de
 * gravado é que alguém o entrega (TratarEnvio).
 *
 * Com uma chave que a AGT ainda não aceitou nenhuma vez, vai um documento sozinho: se a chave estiver errada, perde-se o
 * número de uma factura e não de trinta.
 *
 * Um documento que já não seja o que se emitiu e assinou não segue, e vem na resposta.
 */
export class PrepararEnvio {
  #repositorio;
  #resumir;
  #assinaturaConfere;
  #escrever;
  #maximo;

  /**
   * @param {{ repositorio: import('../../../repositorios/RepositorioEnviosFiscais.js').RepositorioEnviosFiscais, resumir: (texto: string) => string,
   *   assinaturaConfere: (documento: any) => boolean, escrever: (ambiente: string, envio: any) => string, maximo: number }} dependencias
   *   escrever: o texto do pedido, na ligação do ambiente; maximo: documentos por envio
   */
  constructor({ repositorio, resumir, assinaturaConfere, escrever, maximo }) {
    this.#repositorio = repositorio;
    this.#resumir = resumir;
    this.#assinaturaConfere = assinaturaConfere;
    this.#escrever = escrever;
    this.#maximo = maximo;
  }

  /**
   * @param {string} escolaId
   * @param {{ nif: string, ambiente: string, excepto?: string[] }} dados
   * @returns {Promise<{ envioId: string|null, documentos: number, alterados: string[] }>} envioId: null se não havia nada para enviar já
   */
  executar(escolaId, { nif, ambiente, excepto = [] }) {
    return this.#repositorio.emTransaccao(async ({ envios, chaves, documentos }) => {
      const nada = { envioId: null, documentos: 0, alterados: [] };
      const chave = await chaves.fixarEmVigor(escolaId, { nif, ambiente });
      if (!chave) return nada;
      const provada = await envios.chaveProvada(chave.id);
      if (!provada && await envios.haAceite(escolaId, { nif, ambiente })) return nada;

      const alterados = [];
      const levar = [];
      for (const { id, assinado_em: assinadoEm } of await envios.porEnviar(escolaId, { nif, ambiente, chaveId: chave.id, limite: this.#maximo, excepto })) {
        const documento = await documentos.documento(id, escolaId);
        if (!this.#intacto(documento)) alterados.push(documento.numero);
        else levar.push({ ...documento, assinado_em: assinadoEm });
        if (!provada && levar.length) break;
      }
      if (!levar.length) return { ...nada, alterados };

      const envioId = randomUUID();
      const corpo = this.#caber(levar, (docs) => this.#escrever(ambiente, { submissao: envioId, nif, documentos: docs }));
      const criado = await envios.criar(escolaId, { id: envioId, nif, ambiente, chaveId: chave.id, corpo, documentos: levar.map((d) => d.id) });
      return criado ? { envioId, documentos: levar.length, alterados } : { ...nada, alterados };
    });
  }

  #intacto(documento) {
    return CadeiaFiscal.resumoDe(documento, documento.resumo_anterior, this.#resumir) === documento.resumo && this.#assinaturaConfere(documento);
  }

  /** Tira documentos do fim até o pedido caber; ficam para o seguinte. */
  #caber(levar, escrever) {
    let corpo = escrever(levar);
    while (Buffer.byteLength(corpo) > BYTES_MAXIMO && levar.length > 1) {
      levar.length = Math.ceil(levar.length / 2);
      corpo = escrever(levar);
    }
    return corpo;
  }
}
