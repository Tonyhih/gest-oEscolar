import { EsperaDoPedido, PedidoDeFactura } from '../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../util/relogio.js';

/** Estados em que a escola factura. Cortada: desligaram-na do lado de lá; guarda-se tudo até o director a voltar a ligar. */
const COM_LIGACAO = ['ligada', 'cortada'];

/**
 * O que um pagamento deixa por fazer na PJ Facturação. Corre dentro da transacção do pagamento: ou ficam os dois, ou
 * nenhum. Não fala com ninguém: quem envia é o TrabalhadorDaFacturacao, depois. Por isso um pagamento nunca espera
 * nem falha por causa da PJ Facturação.
 */
export class PedidosDoPagamento {
  #consultas;
  #agora;

  /** @param {{ consultas: import('../../repositorios/RepositorioFacturacao.js').ConsultasFacturacao, agora?: () => Date }} dependencias as consultas sobre o cliente da transacção */
  constructor({ consultas, agora = () => new Date() }) {
    this.#consultas = consultas;
    this.#agora = agora;
  }

  /** Com o interruptor desligado ou a escola por ligar, não faz nada. */
  async registado(escolaId, pagamentoId) {
    const escola = await this.#consultas.escola(escolaId);
    if (!escola?.activa || !COM_LIGACAO.includes(escola.estado)) return;
    const p = await this.#consultas.pagamento(pagamentoId, escolaId);
    const agora = this.#agora();
    await this.#consultas.pedirFactura(escolaId, pagamentoId, PedidoDeFactura.conteudo({
      metodo: p.metodo, data: p.data, registadoPor: p.registado_por, cliente: { nome: p.cliente, morada: p.morada }, agora, hoje: hojeEmAngola(agora.getTime()),
      itens: p.itens.map((i) => ({ rubricaId: i.rubrica_id, mes: i.mes, valor: i.valor, multa: i.multa })),
    }));
  }

  /**
   * Um pagamento sem pedido de factura não deixa nada. Com um que nunca saiu, basta retirá-lo. Com um que saiu e ficou sem
   * resposta, só se sabe se há factura depois de ele deixar de poder chegar lá.
   */
  async anulado(escolaId, pagamentoId, motivo) {
    const pedido = await this.#consultas.pedidoDeFactura(pagamentoId, escolaId);
    if (!pedido) return;
    if (pedido.estado === 'por_enviar') await this.#consultas.retirar(pedido.id);
    if (pedido.tentativas === 0) return;
    const { anulado_por: quem } = await this.#consultas.pagamento(pagamentoId, escolaId);
    const depoisDe = pedido.estado === 'por_enviar' ? new Date(new Date(pedido.ultima_tentativa).getTime() + EsperaDoPedido.ATE_CADUCAR_MS) : null;
    await this.#consultas.pedirAnulacao(escolaId, pagamentoId, { motivo: PedidoDeFactura.motivo(motivo), registadoPor: quem?.slice(0, 80) ?? null }, depoisDe);
  }
}
