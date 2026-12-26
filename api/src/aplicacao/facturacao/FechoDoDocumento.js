import { CadeiaFiscal } from '../../dominio/facturacao/index.js';

/**
 * Fecha um documento fiscal acabado de gravar: calcula o resumo dele e das linhas, junto com o do anterior da série, e
 * guarda-o. Daí em diante a base de dados recusa qualquer alteração. Chama-se dentro de Numeracao.comNumero, com a série
 * bloqueada: duas emissões ao mesmo tempo nunca continuam o mesmo documento.
 *
 * O resumo tira-se do que ficou na base, lido outra vez, e não do que se mandou gravar: é o que a verificação vai ler.
 */
export class FechoDoDocumento {
  #consultas;
  #resumir;

  /** @param {{ consultas: import('../../repositorios/RepositorioIntegridadeFiscal.js').ConsultasIntegridadeFiscal, resumir: (texto: string) => string }} dependencias */
  constructor({ consultas, resumir }) {
    this.#consultas = consultas;
    this.#resumir = resumir;
  }

  async executar(escolaId, documentoId) {
    const documento = await this.#consultas.documento(documentoId, escolaId);
    const anterior = await this.#consultas.resumoAnterior(documentoId, escolaId);
    await this.#consultas.fechar(documentoId, escolaId, { anterior, resumo: CadeiaFiscal.resumoDe(documento, anterior, this.#resumir) });
  }
}
