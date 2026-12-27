import { regra } from '../../dominio/partilhado/erros.js';
import { ProgramaFiscal } from '../../dominio/facturacao/index.js';
import { Numeracao } from './Numeracao.js';

/**
 * O que é comum a emitir qualquer documento fiscal, seja a factura-recibo de um pagamento, uma nota de crédito ou o que
 * substitui um rejeitado: confirmar que a escola pode emitir, dar o número, gravar e fechar. Trabalha dentro da transacção de
 * quem emite.
 */
export class EmissaoFiscal {
  #facturacao;
  #documentos;
  #fecho;

  /**
   * @param {{ facturacao: import('../../repositorios/RepositorioFacturacao.js').ConsultasFacturacao,
   *   documentos: import('../../repositorios/RepositorioDocumentosFiscais.js').ConsultasDocumentosFiscais, fecho: import('./FechoDoDocumento.js').FechoDoDocumento }} dependencias
   *   todas sobre o cliente da transacção
   */
  constructor({ facturacao, documentos, fecho }) {
    this.#facturacao = facturacao;
    this.#documentos = documentos;
    this.#fecho = fecho;
  }

  /** Os dados fiscais da escola, fixos até ao fim da transacção. */
  async dados(escolaId) {
    const dados = await this.#facturacao.dadosFiscais(escolaId, { fixar: true });
    if (!dados) throw regra('Faltam os dados fiscais da escola.');
    return dados;
  }

  /** Em ensaio a chave cria-a o programa. A sério, sem a da AGT o documento ficava por assinar e não se podia entregar. */
  async exigirChave(escolaId, dados) {
    if (dados.ambiente !== 'simulado' && !(await this.#facturacao.chaveEmVigor(escolaId, dados))) {
      throw regra('A escola ainda não pode facturar: falta a chave da AGT. O director guarda-a em Configuração › Dados fiscais.');
    }
  }

  /**
   * @param {{ id: string, escolaId: string }} u
   * @param {{ tipo: string, estabelecimentoId: string, ambiente: string, pagamentoId?: string|null, corrigeId?: string|null, referenciaId?: string|null }} dados
   *   corrigeId: o rejeitado que este substitui; referenciaId: numa nota de crédito, a factura
   * @param {(emissao: { serie: any, data: string, escola: any }) => import('../../dominio/facturacao/index.js').DocumentoFiscal} criar
   * @returns {Promise<{ id: string, documento: import('../../dominio/facturacao/index.js').DocumentoFiscal, momento: Date }>}
   */
  emitir(u, { tipo, estabelecimentoId, ambiente, pagamentoId = null, corrigeId = null, referenciaId = null }, criar) {
    return new Numeracao(this.#facturacao).comNumero(u.escolaId, { tipo, estabelecimentoId }, async ({ serie, serieId, momento, data, escola }) => {
      const sequencia = serie.proximo;
      const documento = criar({ serie, data, escola });
      const id = await this.#documentos.gravar(u.escolaId, documento, { serieId, sequencia, ambiente, momento, pagamentoId, corrigeId, referenciaId,
        utilizadorId: u.id, versaoPrograma: ProgramaFiscal.VERSAO });
      await this.#fecho.executar(u.escolaId, id);
      return { id, documento, momento };
    });
  }
}
