import { camel } from '../../util/sql.js';

/**
 * Vistas JSON das cobranças e dos pagamentos: o JSON da API não mudou com a fase 4 (valores em Kz). Os campos da facturação
 * (factura, outrasFacturas, semFactura, facturacao) só aparecem quando existem: numa escola que não factura pelo PJschool, o JSON é o de sempre.
 */
export const ApresentadorFinancas = {
  pagamento({ facturas, sem_factura: semFactura, factura_recuperada: facturaRecuperada = null, ...p }) {
    // A factura-recibo primeiro; as outras são a de adiantamento e as dos meses dela, que só existem com meses adiantados
    const [factura, ...outrasFacturas] = facturas ?? [];
    return {
      ...camel(p), ...(factura ? { factura } : {}), ...(outrasFacturas.length ? { outrasFacturas } : {}), ...(semFactura ? { semFactura } : {}), ...(facturaRecuperada ? { facturaRecuperada } : {}), valorTotal: Number(p.valor_total), numeroTexto: `${p.numero}/${p.ano}`,
      itens: p.itens.map((i) => ({ ...i, valor: Number(i.valor), multa: Number(i.multa) })),
    };
  },

  ficha({ aluno, cobrancas, pagamentos, totais, facturacao }) {
    return {
      aluno: camel(aluno),
      cobrancas: cobrancas.map(({ linha: c, emAtraso, multaPrevista }) => ({
        id: c.id, descricao: c.descricao, tipo: c.tipo, valor: Number(c.valor), vencimento: c.vencimento, estado: c.estado,
        anuladaMotivo: c.anulada_motivo, emAtraso, multaPrevista: multaPrevista.kwanzas,
      })),
      pagamentos: pagamentos.map(ApresentadorFinancas.pagamento),
      totais: { pendente: totais.pendente.kwanzas, emAtraso: totais.emAtraso.kwanzas, pago: totais.pago.kwanzas },
      ...(facturacao ? { facturacao } : {}),
    };
  },
};
