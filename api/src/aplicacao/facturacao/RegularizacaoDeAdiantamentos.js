import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { Adiantamento, DadosFiscais, DocumentoFiscal } from '../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../util/relogio.js';
import { EmissaoFiscal } from './EmissaoFiscal.js';

/**
 * Os meses pagos adiantados, quando começam: sai a factura-recibo de cada um e, na mesma transacção, a nota de crédito que o
 * abate na factura de adiantamento (Decreto Presidencial 71/25, artigo 8.º, n.º 10). Ficam as duas ou nenhuma.
 *
 * Fá-lo o enviador, sozinho, ou o director, no ecrã das facturas. Podem fazê-lo ao mesmo tempo: a factura de adiantamento fica
 * bloqueada, e quem chega depois já vê o mês facturado. Só se facturam os meses de um pagamento que vale e de uma factura que a
 * AGT já aceitou, porque só essa leva nota de crédito.
 */
export class RegularizacaoDeAdiantamentos {
  #naTransaccao;

  /** @param {{ naTransaccao: (cliente: any) => any }} dependencias as consultas da emissão sobre a transacção */
  constructor({ naTransaccao }) { this.#naTransaccao = naTransaccao; }

  /**
   * Factura os meses de um adiantamento que já começaram.
   * @param {any} cliente o da transacção @param {any} eventos @param {{ id: string|null, escolaId: string }} u sem id: o enviador
   * @param {string} facturaId a factura de adiantamento
   * @returns {Promise<{ mes: string, factura: string, notaCredito: string }[]>} vazio se não houver nenhum
   */
  async executar(cliente, eventos, u, facturaId) {
    const consultas = this.#naTransaccao(cliente);
    const { facturacao, documentos, integridade } = consultas;
    await documentos.segurarPagamentoDaFactura(facturaId, u.escolaId);
    const linha = await documentos.paraCorrigir(facturaId, u.escolaId); // bloqueia-a
    if (linha?.tipo !== 'FA' || linha.estado !== 'valido' || linha.pagamento_estado !== 'valido') return [];
    const ler = async (id) => DocumentoFiscal.daLinha(await integridade.documento(id, u.escolaId));
    const factura = await ler(facturaId);
    const meses = new Map((await documentos.mesesDasCobrancas(factura.linhas.map((l) => l.cobrancaId), u.escolaId)).map((c) => [c.id, c.mes]));
    const hoje = hojeEmAngola((await facturacao.agora()).getTime());
    const facturados = await documentos.mesesFacturados(facturaId, u.escolaId);
    const adiantamento = async () => {
      const notas = [];
      for (const { id } of await documentos.notasDaFactura(facturaId, u.escolaId)) notas.push(await ler(id));
      return { notas, por: new Adiantamento({ factura, notas, meses, facturados }) };
    };
    const porFacturar = (await adiantamento()).por.porFacturar(hoje);
    if (!porFacturar.length) return [];

    const { emissao, dados } = await EmissaoFiscal.sobre(consultas, u, linha);
    DadosFiscais.daLinha(dados).exigirProntos();
    const feitos = [];
    for (const mes of porFacturar) {
      const { notas, por } = await adiantamento();
      const { linhas, partes, motivo } = por.doMes(mes);
      const comum = { estabelecimentoId: factura.estabelecimentoId, dados };
      const { documento: doMes } = await emissao.emitir(u, { ...comum, tipo: 'FR', pagamentoId: linha.pagamento_id, adiantamentoId: facturaId },
        ({ serie, data, escola }) => DocumentoFiscal.emitirFactura({ tipo: 'FR', serie, data, escola, cliente: factura.cliente, linhas, adiantamento: factura, mes }));
      const { documento: nota } = await emissao.emitir(u, { ...comum, tipo: 'NC', referenciaId: facturaId },
        ({ serie, data, escola }) => DocumentoFiscal.emitirNotaCredito({ serie, data, escola, original: factura, motivo, partes, anteriores: notas, mes }));
      if (!nota.totais.total.igual(doMes.totais.total)) throw new Error(`A ${doMes.numero} dá ${doMes.totais.total} e a ${nota.numero} abate ${nota.totais.total}.`);
      feitos.push({ mes, factura: doMes.numero, notaCredito: nota.numero });
      // O enviador não é um utilizador: do que ele emite, o registo é o próprio documento
      if (u.id) {
        eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: linha.aluno_id, accao: 'facturar_mes_adiantado',
          depois: { mes: mes.slice(0, 7), factura: doMes.numero, notaCredito: nota.numero, adiantamento: factura.numero, total: doMes.totais.total.kwanzas, ambiente: dados.ambiente } }));
      }
    }
    return feitos;
  }
}
