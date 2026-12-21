import { CasoDeUsoFinancas } from './CasoDeUsoFinancas.js';
import { Pagamento } from '../../dominio/financas/index.js';
import { regra } from '../../middleware/erros.js';
import { PagamentoRegistado } from '../../dominio/partilhado/eventos.js';

/**
 * Regista o pagamento de uma ou mais cobranças pendentes do aluno (pagas por inteiro), com a multa de
 * atraso se houver, e o número de recibo seguinte da escola no ano. O encarregado recebe o aviso do recibo.
 */
export class RegistarPagamento extends CasoDeUsoFinancas {
  async executar(u, { alunoId, cobrancas, metodo, referencia, dataPagamento }) {
    await this.repositorio.aluno(alunoId);
    const hoje = this.relogio.hoje();
    const data = dataPagamento ?? hoje;
    if (data > hoje) throw regra('A data do pagamento não pode ser futura.'); // antes de abrir a transacção
    const ids = [...new Set(cobrancas)];
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const encontradas = await uow.cobrancasDoAluno(ids, alunoId);
      const p = await uow.gravarPagamento(Pagamento.registar(encontradas, ids.length, { data, hoje, metodo }),
        { alunoId, referencia, utilizadorId: u.id });
      eventos.registar(new PagamentoRegistado(u, { alunoId, pagamentoId: p.id, numeroTexto: p.numeroTexto, total: p.total.kwanzas, metodo }));
      await this.avisos.recibo(uow.cliente, u.escolaId,
        { alunoId, pagamentoId: p.id, numeroTexto: p.numeroTexto, total: p.total.kwanzas });
      return p.id;
    });
    return (await this.repositorio.pagamentosDoAluno(alunoId)).find((p) => p.id === id);
  }
}
