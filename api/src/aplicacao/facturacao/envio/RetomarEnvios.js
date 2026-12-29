import { EstadoDocumentoFiscal } from '../../../dominio/facturacao/index.js';

/**
 * A equipa resolveu o que tinha parado os envios de uma escola: terminam as paragens e os documentos parados voltam à fila,
 * com o mesmo número. Se o problema continuar, a AGT recusa outra vez e volta tudo a parar.
 *
 * Uma paragem por causa da chave termina sozinha quando o director guarda outra (GuardarChave).
 */
export class RetomarEnvios {
  #repositorio;

  /** @param {{ repositorio: import('../../../repositorios/RepositorioEnviosFiscais.js').RepositorioEnviosFiscais }} dependencias */
  constructor({ repositorio }) { this.#repositorio = repositorio; }

  /** @returns {Promise<{ paragens: { motivo: string, codigo: string }[], documentos: number }>} */
  executar(escolaId) {
    return this.#repositorio.emTransaccao(async ({ envios, chaves }) => {
      await chaves.fixarTodas(escolaId);
      const paragens = await envios.terminarParagens(escolaId);
      const parados = await envios.parados(escolaId);
      for (const d of parados) await envios.estadoDoDocumento(d.id, escolaId, EstadoDocumentoFiscal.de(d.estado).retomar().valor);
      return { paragens, documentos: parados.length };
    });
  }
}
