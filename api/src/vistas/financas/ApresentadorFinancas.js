import { camel } from '../../util/sql.js';

/** Vistas JSON das cobranças e dos pagamentos: o JSON da API não mudou com a fase 4 (valores em Kz). */
export const ApresentadorFinancas = {
  pagamento(p) {
    return {
      ...camel(p), valorTotal: Number(p.valor_total), numeroTexto: `${p.numero}/${p.ano}`,
      itens: p.itens.map((i) => ({ ...i, valor: Number(i.valor), multa: Number(i.multa) })),
    };
  },

  ficha({ aluno, cobrancas, pagamentos, totais }) {
    return {
      aluno: camel(aluno),
      cobrancas: cobrancas.map(({ linha: c, emAtraso, multaPrevista }) => ({
        id: c.id, descricao: c.descricao, tipo: c.tipo, valor: Number(c.valor), vencimento: c.vencimento, estado: c.estado,
        anuladaMotivo: c.anulada_motivo, emAtraso, multaPrevista: multaPrevista.kwanzas,
      })),
      pagamentos: pagamentos.map(ApresentadorFinancas.pagamento),
      totais: { pendente: totais.pendente.kwanzas, emAtraso: totais.emAtraso.kwanzas, pago: totais.pago.kwanzas },
    };
  },
};
