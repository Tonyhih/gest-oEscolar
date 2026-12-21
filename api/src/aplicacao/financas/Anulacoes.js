import { CasoDeUsoFinancas } from './CasoDeUsoFinancas.js';
import { DadosAlterados, PagamentoAnulado } from '../../dominio/partilhado/eventos.js';

/**
 * Anula um pagamento (só o director, com motivo): as cobranças que pagou voltam a pendentes e o recibo fica
 * marcado como anulado (o encarregado é avisado). Nada se apaga.
 */
export class AnularPagamento extends CasoDeUsoFinancas {
  async executar(u, { id, motivo }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const { pagamento, linha } = await uow.pagamento(id);
      pagamento.anular();
      await uow.gravarAnulacaoPagamento(pagamento, { motivo, utilizadorId: u.id });
      for (const c of await uow.cobrancasDoPagamento(id)) {
        c.reabrir();
        await uow.gravarEstadoCobranca(c);
      }
      eventos.registar(new PagamentoAnulado(u, {
        alunoId: linha.aluno_id, pagamentoId: id, numeroTexto: pagamento.numeroTexto, total: Number(linha.valor_total), motivo,
      }));
      await this.avisos.recibo(uow.cliente, u.escolaId,
        { alunoId: linha.aluno_id, pagamentoId: id, numeroTexto: pagamento.numeroTexto, anulado: true, motivo });
      return { id, estado: String(pagamento.estado) };
    });
  }
}

/** Anula uma cobrança pendente (isenção, erro…), só o director. */
export class AnularCobranca extends CasoDeUsoFinancas {
  async executar(u, { id, motivo }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const { cobranca, linha } = await uow.cobranca(id);
      cobranca.anular();
      await uow.gravarEstadoCobranca(cobranca, { motivo });
      eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: linha.aluno_id, accao: 'anular_cobranca',
        antes: { descricao: linha.descricao, valor: Number(linha.valor) }, justificacao: motivo }));
      return { id, estado: String(cobranca.estado) };
    });
  }
}
