import { CadeiaFiscal } from '../../dominio/facturacao/index.js';

const POR_VEZ = 500;
const PROBLEMAS_GUARDADOS = 100;

/**
 * Confere todas as facturas de uma escola: refaz o resumo de cada documento, confirma que cada um continua o anterior e que
 * não falta nem sobra nenhum número, e confere as assinaturas das que já a têm. Grava sempre o resultado. Com algum problema, a emissão da escola pára (Numeracao e
 * FacturacaoDosPagamentos lêem a última verificação) e só volta quando outra verificação passar.
 *
 * Não tem utilizador: corre todos os dias no enviador (envio/Enviador.js), ou à mão pelo comando (scripts/verificar-facturas.js). Corre também com o módulo desligado, porque as facturas continuam lá.
 */
export class VerificarFacturas {
  #consultas;
  #resumir;
  #assinaturaConfere;

  /** @param {{ consultas: import('../../repositorios/RepositorioIntegridadeFiscal.js').ConsultasIntegridadeFiscal, resumir: (texto: string) => string, assinaturaConfere: (documento: any) => boolean }} dependencias */
  constructor({ consultas, resumir, assinaturaConfere }) {
    this.#consultas = consultas;
    this.#resumir = resumir;
    this.#assinaturaConfere = assinaturaConfere;
  }

  /** @returns {Promise<{ integra: boolean, documentos: number, problemas: import('../../dominio/facturacao/CadeiaFiscal.js').ProblemaFiscal[] }>} */
  async executar(escolaId) {
    const vistas = new Map((await this.#consultas.ultimasPontas(escolaId)).map((p) => [p.serie, p]));
    const problemas = [];
    const pontas = [];
    let documentos = 0;
    for (const serie of await this.#consultas.series(escolaId)) {
      const r = await this.#conferir(escolaId, serie, vistas.get(serie.id));
      vistas.delete(serie.id);
      documentos += r.documentos;
      problemas.push(...r.problemas);
      if (r.ultimo) pontas.push({ serie: serie.id, codigo: serie.codigo, ...r.ultimo });
    }
    // Uma série que a última verificação viu e que já não existe
    for (const p of vistas.values()) problemas.push({ tipo: 'em_falta', serie: p.codigo, de: 1, ate: p.sequencia });

    await this.#consultas.gravarVerificacao(escolaId, { documentos, pontas, totalProblemas: problemas.length, problemas: problemas.slice(0, PROBLEMAS_GUARDADOS) });
    return { integra: problemas.length === 0, documentos, problemas };
  }

  async #conferir(escolaId, serie, ponta = null) {
    const cadeia = new CadeiaFiscal(serie, { resumir: this.#resumir, assinaturaConfere: this.#assinaturaConfere, ponta });
    // Só até ao maior número visto com a série: o que se emitir entretanto fica para a verificação seguinte
    for (let depoisDe = 0; depoisDe < (serie.maior ?? 0);) {
      const parte = await this.#consultas.documentosDaSerie(escolaId, serie.id, { depoisDe, ate: serie.maior, limite: POR_VEZ });
      if (!parte.length) break;
      for (const d of parte) cadeia.conferir(d);
      depoisDe = Number(parte.at(-1).sequencia);
    }
    return cadeia.terminar();
  }
}
