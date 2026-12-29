import { camel } from '../../util/sql.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { conflito } from '../../dominio/partilhado/erros.js';
import { Estabelecimento } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/** Recusa um nome ou um código da AGT já usado noutro estabelecimento da mesma escola. */
export async function recusarRepetido(uow, escolaId, linha, excepto = null) {
  const outro = await uow.estabelecimentoRepetido(escolaId, linha, excepto);
  if (!outro) return;
  throw conflito(outro.nome.toLowerCase() === linha.nome.toLowerCase()
    ? `Já existe um estabelecimento com o nome «${outro.nome}».`
    : `O código ${linha.codigo_agt} já é do estabelecimento «${outro.nome}».`);
}

export class CriarEstabelecimento extends CasoDeUsoFacturacao {
  async executar(u, dados) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const linha = new Estabelecimento(dados).paraLinha();
      await recusarRepetido(uow, u.escolaId, linha);
      const { id } = await uow.criarEstabelecimento(u.escolaId, linha, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'criar_estabelecimento', depois: linha }));
      return camel({ id, ...linha });
    });
  }
}
