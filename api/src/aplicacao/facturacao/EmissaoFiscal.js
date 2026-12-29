import { regra } from '../../dominio/partilhado/erros.js';
import { ProgramaFiscal } from '../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../util/relogio.js';
import { Numeracao } from './Numeracao.js';

/**
 * O que é comum a emitir qualquer documento fiscal, seja a factura-recibo de um pagamento, uma nota de crédito ou o que
 * substitui um rejeitado: confirmar que a escola pode emitir, dar o número, gravar e fechar. Trabalha dentro da transacção de
 * quem emite.
 *
 * Se a AGT não estiver a receber facturas, saem na série de contingência; sem ela, continuam a sair na normal, e seguem na
 * mesma quando a AGT voltar.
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

  /**
   * A emissão, pronta para corrigir ou continuar um documento que já existe: a escola tem de ter o módulo ligado e estar no mesmo
   * ambiente em que o emitiu.
   * @param {{ facturacao: any, documentos: any, fecho: any }} consultas @param {{ escolaId: string }} u
   * @param {{ ambiente: string, numero: string }} documento
   * @returns {Promise<{ emissao: EmissaoFiscal, dados: any }>}
   */
  static async sobre({ facturacao, documentos, fecho }, u, { ambiente, numero }) {
    if (!(await facturacao.ligada(u.escolaId))) throw regra(`A facturação electrónica desta escola está desligada. Para corrigir ou anular ${numero}, é preciso ligá-la.`);
    const emissao = new EmissaoFiscal({ facturacao, documentos, fecho });
    const dados = await emissao.dados(u.escolaId);
    if (dados.ambiente !== ambiente) throw regra(`${numero} foi emitido noutro ambiente da AGT e já não se corrige neste.`);
    await emissao.exigirChave(u.escolaId, dados);
    return { emissao, dados };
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

  /** Se este documento sai em contingência. Da primeira vez, regista que ela começou. */
  async #emContingencia(escolaId, { tipo, estabelecimentoId, dados }) {
    const { comunicacao } = this.#facturacao;
    const situacao = await comunicacao.situacao(escolaId, dados);
    if (!situacao.contingencia) return false;
    if (situacao.contingenciaPorRegistar) await comunicacao.comecar(escolaId, dados, situacao.ultimaEntrega);
    const ano = Number(hojeEmAngola((await this.#facturacao.agora()).getTime()).slice(0, 4));
    return Boolean(await this.#facturacao.serieAberta(escolaId, { ...dados, estabelecimentoId, tipo, ano, contingencia: true, formacao: false }));
  }

  /**
   * @param {{ id: string|null, escolaId: string }} u sem id: o enviador
   * @param {{ tipo: string, estabelecimentoId: string, dados: any, pagamentoId?: string|null, corrigeId?: string|null, referenciaId?: string|null,
   *   adiantamentoId?: string|null, recuperacao?: boolean, dataDoPapel?: string|null }} pedido
   *   dados: os fiscais da escola; corrigeId: o rejeitado que este substitui; referenciaId: numa nota de crédito, a factura;
   *   adiantamentoId: na factura de um mês pago adiantado, a factura de adiantamento; recuperacao: regista uma factura que já existia
   *   em papel, com a data de hoje ou com dataDoPapel
   * @param {(emissao: { serie: any, data: string, escola: any }) => import('../../dominio/facturacao/index.js').DocumentoFiscal} criar
   * @returns {Promise<{ id: string, documento: import('../../dominio/facturacao/index.js').DocumentoFiscal, momento: Date }>}
   */
  async emitir(u, { tipo, estabelecimentoId, dados, pagamentoId = null, corrigeId = null, referenciaId = null, adiantamentoId = null, recuperacao = false, dataDoPapel = null }, criar) {
    const { ambiente } = dados;
    const contingencia = !recuperacao && await this.#emContingencia(u.escolaId, { tipo, estabelecimentoId, dados });
    return new Numeracao(this.#facturacao).comNumero(u.escolaId, { tipo, estabelecimentoId, contingencia, recuperacao, dataDoPapel }, async ({ serie, serieId, momento, data, escola }) => {
      const sequencia = serie.proximo;
      const documento = criar({ serie, data, escola });
      const id = await this.#documentos.gravar(u.escolaId, documento, { serieId, sequencia, ambiente, momento, pagamentoId, corrigeId, referenciaId, adiantamentoId,
        utilizadorId: u.id, versaoPrograma: ProgramaFiscal.VERSAO });
      await this.#fecho.executar(u.escolaId, id);
      return { id, documento, momento };
    });
  }
}
