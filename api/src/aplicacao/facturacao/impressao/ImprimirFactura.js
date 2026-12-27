import { conflito, naoEncontrado } from '../../../dominio/partilhado/erros.js';
import { DadosAlterados } from '../../../dominio/partilhado/eventos.js';
import { CadeiaFiscal, ImpressaoFiscal } from '../../../dominio/facturacao/index.js';

/** Quantos pedidos da mesma factura podem chegar ao mesmo tempo sem nenhum desistir. */
const TENTATIVAS = 5;

/**
 * O PDF de uma factura ou de uma nota de crédito, em A4 ou em talão: o original da primeira vez, 2.ª via daí em diante.
 *
 * O PDF faz-se antes de se registar a impressão: se ele falhar, o original não se perde. Se dois pedidos chegarem ao mesmo
 * tempo, só um fica com o original e o outro faz de novo o seu, como 2.ª via.
 *
 * Funciona com o módulo desligado: uma factura já emitida continua a poder entregar-se. Uma que não corresponda ao que se
 * emitiu (alterada por fora) não se imprime.
 */
export class ImprimirFactura {
  /**
   * @param {{ repositorio: import('../../../repositorios/RepositorioImpressoesFiscais.js').RepositorioImpressoesFiscais,
   *   integridade: import('../../../repositorios/RepositorioIntegridadeFiscal.js').ConsultasIntegridadeFiscal, resumir: (texto: string) => string,
   *   assinaturaConfere: (documento: any) => boolean, enderecoDeConsulta: (d: { nif: string, numero: string }) => string,
   *   pdf: (dados: object) => Promise<Buffer>, programa?: { nome: string, validacao: string }|null,
   *   portal: { alunosPermitidos: (u: any) => Promise<{ id: string }[]>, exigirPropinasVisiveis: (u: any) => Promise<void> } }} dependencias
   */
  constructor({ repositorio, integridade, resumir, assinaturaConfere, enderecoDeConsulta, pdf, programa = null, portal }) {
    Object.assign(this, { repositorio, integridade, resumir, assinaturaConfere, enderecoDeConsulta, pdf, programa, portal });
  }

  /**
   * @param {{ id: string, escolaId: string }} u
   * @param {{ documentoId: string, formato: string }} pedido
   * @param {string[]|null} [permitidos] no portal, os alunos da conta
   * @returns {Promise<{ nome: string, pdf: Buffer }>}
   */
  async executar(u, { documentoId, formato }, permitidos = null) {
    const { consultas } = this.repositorio;
    const factura = await consultas.factura(documentoId, u.escolaId);
    if (!factura || (permitidos && !permitidos.includes(factura.aluno_id))) throw naoEncontrado('Factura');
    ImpressaoFiscal.exigirImprimivel(factura);
    const documento = await this.integridade.documento(documentoId, u.escolaId);
    if (CadeiaFiscal.resumoDe(documento, documento.resumo_anterior, this.resumir) !== documento.resumo || !this.assinaturaConfere(documento)) {
      throw conflito(`${factura.numero} não corresponde ao que foi emitido e não se pode imprimir. Avise a equipa do PJschool.`);
    }

    const enderecoConsulta = this.enderecoDeConsulta({ nif: documento.emissor_nif, numero: documento.numero });
    for (let i = 0; i < TENTATIVAS; i++) {
      const anteriores = await consultas.anteriores(documentoId, u.escolaId);
      const ordem = anteriores.impressas + 1;
      const complementos = anteriores.complementos ?? ImpressaoFiscal.complementos(factura, this.programa);
      const pdf = await this.pdf(new ImpressaoFiscal({ documento, estado: factura.estado, ordem, complementos }).paraPdf({ formato, enderecoConsulta }));
      const registada = await this.repositorio.emTransaccao(async (uow, eventos) => {
        if (!(await uow.registar(u.escolaId, { documentoId, ordem, formato, complementos }, u.id))) return false;
        eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: factura.aluno_id, accao: 'imprimir_factura',
          depois: { factura: factura.numero, impressao: ordem, formato } }));
        return true;
      });
      if (registada) return { nome: ImpressaoFiscal.nomeDoFicheiro(factura.numero, formato), pdf };
    }
    throw conflito(`${factura.numero} está a ser impressa noutro sítio. Tente de novo.`);
  }
}

/** A mesma, no portal: só com as propinas visíveis e só dos alunos da conta. */
export class ImprimirFacturaDoPortal extends ImprimirFactura {
  async executar(u, pedido) {
    await this.portal.exigirPropinasVisiveis(u);
    return super.executar(u, pedido, (await this.portal.alunosPermitidos(u)).map((a) => a.id));
  }
}
