import { CadeiaFiscal, EstadoDocumentoFiscal } from '../../../dominio/facturacao/index.js';
import { abrirChave } from './abrirChave.js';

const POR_VEZ = 50;

/**
 * Assina os documentos de uma escola que estão por assinar, os mais antigos primeiro. É trabalho do enviador, o único que tem
 * o cofre aberto (index.js): a API não o consegue fazer, e nada aqui a põe a tentar.
 *
 * Antes de assinar refaz o resumo do documento. Um que tenha sido alterado depois de emitido não se assina, porque a
 * assinatura dava-lhe ar de verdadeiro; fica por assinar e vem na resposta.
 *
 * Em ensaio (simulado), a chave não vem da AGT: se faltar, cria-se uma só para isso.
 */
export class AssinarDocumentos {
  #repositorio;
  #cofre;
  #assinador;
  #resumir;
  #gerarChave;

  /**
   * @param {{ repositorio: import('../../../repositorios/RepositorioChavesFiscais.js').RepositorioChavesFiscais, cofre: any, assinador: any,
   *   resumir: (texto: string) => string, gerarChave: () => Promise<any> }} dependencias cofre: um CofreAberto
   */
  constructor({ repositorio, cofre, assinador, resumir, gerarChave }) {
    this.#repositorio = repositorio;
    this.#cofre = cofre;
    this.#assinador = assinador;
    this.#resumir = resumir;
    this.#gerarChave = gerarChave;
  }

  /**
   * @param {string} escolaId
   * @param {{ limite?: number, excepto?: string[] }} [opcoes] limite: quantos de cada vez; quem chama repete até assinados ser 0;
   *   excepto: os que já se sabe que foram alterados (marcaDoDocumento)
   * @returns {Promise<{ assinados: number, alterados: string[], semChave: number }>}
   *   alterados: os números dos que já não são o que se emitiu; semChave: os que esperam que a escola guarde a chave
   */
  async executar(escolaId, { limite = POR_VEZ, excepto = [] } = {}) {
    for (const nif of await this.#repositorio.consultas.nifsSemChaveDeEnsaio(escolaId)) await this.#criarChaveDeEnsaio(escolaId, nif);
    const resultado = await this.#repositorio.emTransaccao((uow) => this.#assinar(uow, escolaId, limite, excepto));
    return { ...resultado, semChave: await this.#repositorio.consultas.semChave(escolaId) };
  }

  async #assinar({ chaves, documentos }, escolaId, limite, excepto) {
    const abertas = new Map();
    const alterados = [];
    let assinados = 0;
    for (const { id, estado, chave_id: chaveId } of await chaves.porAssinar(escolaId, limite, excepto)) {
      const documento = await documentos.documento(id, escolaId);
      if (CadeiaFiscal.resumoDe(documento, documento.resumo_anterior, this.#resumir) !== documento.resumo) {
        alterados.push(documento.numero);
        continue;
      }
      if (!abertas.has(chaveId)) abertas.set(chaveId, this.#abrir(await chaves.chave(chaveId, escolaId), escolaId));
      const antes = EstadoDocumentoFiscal.de(estado);
      await chaves.gravarAssinatura(id, escolaId, { chaveId, assinatura: this.#assinador.documento(documento, abertas.get(chaveId)),
        estado: (antes.valor === 'parado' ? antes.retomar() : antes.assinar()).valor });
      assinados += 1;
    }
    return { assinados, alterados };
  }

  #abrir(guardada, escolaId) {
    return abrirChave(this.#cofre, guardada, escolaId);
  }

  async #criarChaveDeEnsaio(escolaId, nif) {
    const chave = await this.#gerarChave();
    await this.#repositorio.consultas.guardarDeEnsaio(escolaId, { nif, publica: chave.publica, impressao_digital: chave.impressaoDigital,
      ...this.#cofre.fechar(chave, { escolaId, nif, ambiente: 'simulado' }) });
  }
}
