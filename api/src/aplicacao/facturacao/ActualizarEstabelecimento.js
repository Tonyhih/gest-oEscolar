import { camel } from '../../util/sql.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { naoEncontrado } from '../../dominio/partilhado/erros.js';
import { Estabelecimento } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';
import { recusarRepetido } from './CriarEstabelecimento.js';

/** Muda um estabelecimento da escola do utilizador, ou deixa de o usar (activo: false). O de outra escola não existe: 404. */
export class ActualizarEstabelecimento extends CasoDeUsoFacturacao {
  async executar(u, id, dados) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const actual = await uow.estabelecimento(id, u.escolaId);
      if (!actual) throw naoEncontrado('Estabelecimento');
      const estabelecimento = Estabelecimento.daLinha(actual);
      const antes = estabelecimento.paraLinha();
      estabelecimento.alterar(dados);
      const depois = estabelecimento.paraLinha();
      await recusarRepetido(uow, u.escolaId, depois, id);
      await uow.actualizarEstabelecimento(id, u.escolaId, depois, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'actualizar_estabelecimento', antes, depois }));
      return camel({ id, ...depois });
    });
  }
}
