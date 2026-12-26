import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { conflito, naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { Estabelecimento, Serie } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/**
 * Guarda uma série que a AGT deu à escola, com a resposta dela tal como veio. O PJschool não inventa séries: só a de
 * formação, que não vai à AGT. Ainda sem rota: quem o chama é o pedido de séries, numa entrega seguinte.
 */
export class RegistarSerie extends CasoDeUsoFacturacao {
  /**
   * @param {any} u
   * @param {{ estabelecimentoId: string, tipo: string, ano: number, contingencia?: boolean, formacao?: boolean, codigo: string,
   *   primeiro?: number, ultimo: number, resposta?: object|null }} dados
   */
  async executar(u, { estabelecimentoId, tipo, ano, contingencia, formacao, codigo, primeiro, ultimo, resposta = null }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const dados = await uow.dadosFiscais(u.escolaId, { fixar: true });
      if (!dados) throw regra('Faltam os dados fiscais da escola.');
      const estabelecimento = await uow.estabelecimento(estabelecimentoId, u.escolaId);
      if (!estabelecimento) throw naoEncontrado('Estabelecimento');
      if (!Estabelecimento.daLinha(estabelecimento).prontoParaFacturar) {
        throw regra(`O estabelecimento «${estabelecimento.nome}» não está activo ou não tem o código da AGT.`);
      }
      const serie = new Serie({ estabelecimentoId, tipo, ano, contingencia, formacao, codigo, primeiro, ultimo });
      const { nif, ambiente } = dados;
      const criada = await uow.registarSerie(u.escolaId, { ...serie.paraLinha(), nif, ambiente, resposta_agt: resposta }, u.id);
      if (!criada) await this.#explicarRecusa(uow, u.escolaId, serie, { nif, ambiente });
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'registar_serie_fiscal',
        depois: { estabelecimento: estabelecimento.nome, tipo, ano, codigo, contingencia: serie.contingencia, formacao: serie.formacao,
          primeiro: serie.primeiro, ultimo: serie.ultimo, ambiente } }));
      return { id: criada.id, codigo: serie.codigo, proximoNumero: serie.proximoNumero };
    });
  }

  /** @returns {Promise<never>} */
  async #explicarRecusa(uow, escolaId, serie, { nif, ambiente }) {
    const outra = await uow.serieAberta(escolaId, { nif, ambiente, estabelecimentoId: serie.estabelecimentoId, tipo: serie.tipo.codigo, ano: serie.ano,
      contingencia: serie.contingencia, formacao: serie.formacao });
    throw conflito(outra
      ? `Já há uma série de ${serie.tipo} de ${serie.ano} por fechar neste estabelecimento: ${outra.codigo}.`
      : `A série ${serie.codigo} já está registada com este NIF. Se a empresa tem mais de uma escola, cada uma precisa das suas séries.`);
  }
}
