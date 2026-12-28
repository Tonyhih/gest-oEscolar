import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { naoEncontrado } from '../../dominio/partilhado/erros.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/** O director diz que já informou a AGT de que a escola emitiu em contingência (Decreto Presidencial 71/25, artigo 18.º, n.º 4). */
export class MarcarContingenciaAvisada extends CasoDeUsoFacturacao {
  async executar(u, id) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const c = await uow.comunicacao.marcarAvisada(id, u.escolaId, u.id);
      if (!c) throw naoEncontrado('Contingência por avisar');
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'avisar_agt_contingencia', depois: { inicio: c.inicio } }));
      return { id };
    });
  }
}

/** O director já viu uma diferença entre o que a AGT tem e o que o PJschool tem. */
export class MarcarDiferencaVista extends CasoDeUsoFacturacao {
  async executar(u, id) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const d = await uow.marcarDiferencaVista(id, u.escolaId, u.id);
      if (!d) throw naoEncontrado('Diferença por ver');
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'ver_diferenca_agt', depois: { tipo: d.tipo, numero: d.numero } }));
      return { id };
    });
  }
}
