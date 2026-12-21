import { conflito, naoEncontrado, regra } from '../partilhado/erros.js';
import { Dinheiro } from '../partilhado/Dinheiro.js';
import { EstadoPagamento } from './EstadoPagamento.js';

export const METODOS = ['numerario', 'transferencia', 'multicaixa', 'deposito', 'outro'];

/**
 * Um pagamento: paga por inteiro uma ou mais cobranças pendentes do aluno, com a multa de cada uma
 * na data do pagamento. O número do recibo atribui-o o repositório (sequência da escola no ano).
 */
export class Pagamento {
  #estado;

  constructor({ id = null, estado = 'valido', numero = null, ano, data, metodo, itens }) {
    this.id = id;
    this.numero = numero;
    this.ano = ano;
    this.data = data;
    this.metodo = metodo;
    this.itens = itens;
    this.#estado = EstadoPagamento.de(estado);
  }

  get estado() { return this.#estado; }
  get total() { return Dinheiro.somar(this.itens.flatMap((i) => [i.valor, i.multa])); }
  get numeroTexto() { return `${this.numero}/${this.ano}`; }

  /**
   * @param {import('./Cobranca.js').Cobranca[]} cobrancas as cobranças encontradas (do aluno)
   * @param {number} pedidas quantas cobranças diferentes foram pedidas
   * @param {{ data: string, hoje: string, metodo: string }} opcoes
   */
  static registar(cobrancas, pedidas, { data, hoje, metodo }) {
    if (data > hoje) throw regra('A data do pagamento não pode ser futura.');
    if (cobrancas.length !== pedidas) throw naoEncontrado('Cobrança');
    const naoPendentes = cobrancas.filter((c) => !c.pendente);
    if (naoPendentes.length) throw conflito(`Já não está pendente: ${naoPendentes.map((c) => c.descricao).join(', ')}.`);
    // A multa calcula-se antes de a cobrança passar a paga
    const itens = cobrancas.map((c) => ({ cobranca: c, valor: c.valor, multa: c.multaEm(data) }));
    for (const c of cobrancas) c.pagar();
    return new Pagamento({ ano: Number(data.slice(0, 4)), data, metodo, itens });
  }

  anular() { this.#estado = this.#estado.anular(); return this.#estado; }
}
