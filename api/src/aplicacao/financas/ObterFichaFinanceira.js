import { CasoDeUsoFinancas } from './CasoDeUsoFinancas.js';
import { Dinheiro } from '../../dominio/financas/index.js';
import { SituacaoDaFactura } from '../../dominio/facturacao/index.js';

/**
 * A ficha financeira do aluno: as cobranças (com o atraso e a multa se pagar hoje), os pagamentos e os
 * totais. Serve a secretaria e o portal (que só a pede para os alunos do encarregado).
 */
export class ObterFichaFinanceira extends CasoDeUsoFinancas {
  async executar(u, { alunoId }) {
    const aluno = await this.repositorio.aluno(alunoId);
    const dia = this.relogio.hoje();
    const cobrancas = (await this.repositorio.cobrancasDoAluno(alunoId)).map(({ linha, cobranca }) => ({
      linha, cobranca,
      emAtraso: cobranca.emAtraso(dia),
      multaPrevista: cobranca.pendente ? cobranca.multaEm(dia) : Dinheiro.ZERO,
    }));
    const pagamentos = await this.repositorio.pagamentosDoAluno(alunoId);
    const facturas = pagamentos.length ? await this.facturas?.dosPagamentos(pagamentos.map((p) => p.id)) : null;
    for (const p of pagamentos) {
      const f = facturas?.get(p.id);
      if (f) p.facturacao = SituacaoDaFactura.de({ anulado: p.estado === 'anulado', ...f });
    }
    const devido = (lista) => Dinheiro.somar(lista.flatMap((c) => [c.cobranca.valor, c.multaPrevista]));
    const pendentes = cobrancas.filter((c) => c.cobranca.pendente);
    return {
      aluno, cobrancas, pagamentos,
      totais: {
        pendente: devido(pendentes),
        emAtraso: devido(pendentes.filter((c) => c.emAtraso)),
        pago: Dinheiro.somar(pagamentos.filter((p) => p.estado === 'valido').map((p) => Dinheiro.kwanzas(p.valor_total))),
      },
    };
  }
}
