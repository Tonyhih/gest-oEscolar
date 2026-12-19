import { CasoDeUsoFinancas } from './CasoDeUsoFinancas.js';

/**
 * Anula um pagamento (só o director, com motivo): as cobranças que pagou voltam a pendentes e o recibo fica
 * marcado como anulado (o encarregado é avisado). Nada se apaga.
 */
export class AnularPagamento extends CasoDeUsoFinancas {
  async executar(u, { id, motivo }) {
    return this.repositorio.emTransaccao(async (uow) => {
      const { pagamento, linha } = await uow.pagamento(id);
      pagamento.anular();
      await uow.gravarAnulacaoPagamento(pagamento, { motivo, utilizadorId: u.id });
      for (const c of await uow.cobrancasDoPagamento(id)) {
        c.reabrir();
        await uow.gravarEstadoCobranca(c);
      }
      await this.auditoria.registar(uow.cliente, u, { entidade: 'aluno', entidadeId: linha.aluno_id, accao: 'anular_pagamento',
        antes: { recibo: pagamento.numeroTexto, total: Number(linha.valor_total) }, justificacao: motivo });
      await this.avisos.recibo(uow.cliente, u.escolaId,
        { alunoId: linha.aluno_id, pagamentoId: id, numeroTexto: pagamento.numeroTexto, anulado: true, motivo });
      return { id, estado: String(pagamento.estado) };
    });
  }
}

/** Anula uma cobrança pendente (isenção, erro…), só o director. */
export class AnularCobranca extends CasoDeUsoFinancas {
  async executar(u, { id, motivo }) {
    return this.repositorio.emTransaccao(async (uow) => {
      const { cobranca, linha } = await uow.cobranca(id);
      cobranca.anular();
      await uow.gravarEstadoCobranca(cobranca, { motivo });
      await this.auditoria.registar(uow.cliente, u, { entidade: 'aluno', entidadeId: linha.aluno_id, accao: 'anular_cobranca',
        antes: { descricao: linha.descricao, valor: Number(linha.valor) }, justificacao: motivo });
      return { id, estado: String(cobranca.estado) };
    });
  }
}
