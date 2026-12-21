import { Dinheiro } from '../partilhado/Dinheiro.js';
import { EstadoCobranca } from './EstadoCobranca.js';

const dia = (d) => String(d).slice(0, 10);

/** Uma cobrança a um aluno (propina de um mês, emolumento…), com a multa de atraso da rubrica. */
export class Cobranca {
  #estado;

  /** @param {{ id, descricao, valor, vencimento, estado, multa_percentagem?: number|string }} linha */
  constructor(linha) {
    this.id = linha.id;
    this.descricao = linha.descricao;
    this.valor = Dinheiro.kwanzas(linha.valor);
    this.vencimento = dia(linha.vencimento);
    this.multaPercentagem = Number(linha.multa_percentagem ?? 0);
    this.#estado = EstadoCobranca.de(linha.estado);
  }

  get estado() { return this.#estado; }
  get pendente() { return this.#estado.pendente; }

  /** Em atraso num dia: pendente e com o vencimento já passado. */
  emAtraso(data) { return this.pendente && this.vencimento < dia(data); }

  /** Multa se for paga nesse dia: a percentagem da rubrica, só depois do vencimento. */
  multaEm(data) { return dia(data) > this.vencimento ? this.valor.percentagem(this.multaPercentagem) : Dinheiro.ZERO; }

  pagar() { this.#estado = this.#estado.pagar(this.descricao); return this.#estado; }
  anular() { this.#estado = this.#estado.anular(); return this.#estado; }
  /** O pagamento que a pagou foi anulado: volta a pendente. */
  reabrir() { this.#estado = this.#estado.reabrir(); return this.#estado; }
}
