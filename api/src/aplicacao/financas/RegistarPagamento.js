import { CasoDeUsoFinancas } from './CasoDeUsoFinancas.js';
import { Pagamento } from '../../dominio/financas/index.js';
import { regra } from '../../middleware/erros.js';
import { PagamentoRegistado } from '../../dominio/partilhado/eventos.js';

/**
 * Regista o pagamento de uma ou mais cobranças pendentes do aluno (pagas por inteiro), com a multa de
 * atraso se houver, e o número de recibo seguinte da escola no ano. O encarregado recebe o aviso do recibo pelo
 * observador dos avisos (F4.3), que reage ao PagamentoRegistado na mesma transacção.
 *
 * Numa escola que factura pelo PJschool, a factura-recibo cria-se na mesma transacção: ou ficam os dois ou nenhum.
 * Com multa ou com um mês adiantado, fica guardado que está por facturar e porquê.
 */
export class RegistarPagamento extends CasoDeUsoFinancas {
  async executar(u, { alunoId, cobrancas, metodo, referencia, dataPagamento, estabelecimento, nifCliente, facturaAnterior }) {
    await this.repositorio.aluno(alunoId);
    const hoje = this.relogio.hoje();
    const data = dataPagamento ?? hoje;
    if (data > hoje) throw regra('A data do pagamento não pode ser futura.'); // antes de abrir a transacção
    const ids = [...new Set(cobrancas)];
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const encontradas = await uow.cobrancasDoAluno(ids, alunoId);
      const pagamento = Pagamento.registar(encontradas, ids.length, { data, hoje, metodo });
      const facturar = await this.facturacao.preparar(uow.cliente, u, { pagamento, alunoId, estabelecimentoId: estabelecimento, nifCliente, facturaAnterior });
      const p = await uow.gravarPagamento(pagamento, { alunoId, referencia, utilizadorId: u.id });
      eventos.registar(new PagamentoRegistado(u, { alunoId, pagamentoId: p.id, numeroTexto: p.numeroTexto, total: p.total.kwanzas, metodo }));
      await facturar?.(eventos);
      return p.id;
    });
    return (await this.repositorio.pagamentosDoAluno(alunoId)).find((p) => p.id === id);
  }
}
