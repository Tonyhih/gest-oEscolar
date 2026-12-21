import { Dinheiro } from '../partilhado/Dinheiro.js';
import { regra } from '../partilhado/erros.js';

/**
 * Nota de cobrança da plataforma a uma escola (F1.5): os alunos matriculados no dia da emissão vezes o preço
 * por aluno desse dia. A nota guarda esses números; mudar depois o preço ou as matrículas não a altera.
 * Fica por pagar até o administrador registar o pagamento (ou volta a por pagar, se foi marcada por engano).
 */
export class NotaCobrancaEscola {
  static ESTADOS = Object.freeze(['por_pagar', 'paga']);

  /** «NC 7/2026». */
  static numeroTexto({ numero, ano }) { return `NC ${numero}/${ano}`; }

  /**
   * Os valores de uma nota nova. Recusa sem preço por aluno ou sem alunos matriculados.
   * @param {{ alunos: number, precoAluno: number|string|null }} dados preço em Kz
   * @returns {{ alunos: number, precoAluno: number, total: number }} valores em Kz
   */
  static emitir({ alunos, precoAluno }) {
    const preco = Dinheiro.opcional(precoAluno);
    if (!preco || !preco.positivo) throw regra('Defina o preço por aluno (da plataforma ou desta escola) antes de gerar a nota de cobrança.');
    if (!alunos) throw regra('Esta escola não tem alunos matriculados no ano lectivo activo: não há nada a cobrar.');
    return { alunos: Number(alunos), precoAluno: preco.kwanzas, total: preco.vezes(alunos).kwanzas };
  }

  #id;
  #estado;
  #pagoEm;

  /** @param {{ id: string, estado: string, pagoEm?: string|Date|null }} dados pagoEm como vem da base de dados */
  constructor({ id, estado, pagoEm = null }) {
    if (!NotaCobrancaEscola.ESTADOS.includes(estado)) throw new TypeError(`Estado da nota de cobrança desconhecido: ${estado}`);
    this.#id = id;
    this.#estado = estado;
    this.#pagoEm = pagoEm ?? null;
  }

  static daLinha(linha) { return new NotaCobrancaEscola({ id: linha.id, estado: linha.estado, pagoEm: linha.pago_em }); }

  get id() { return this.#id; }
  get estado() { return this.#estado; }
  get pagoEm() { return this.#pagoEm; }

  /**
   * Regista a nota como paga, no dia indicado (hoje por omissão), ou volta a pô-la por pagar. A data não pode
   * passar o limite dado pelo serviço (amanhã no servidor: em Angola o navegador já pode estar no dia seguinte).
   * @returns {{ estado: string, pagoEm: string|Date|null }} o que se grava
   */
  registarPagamento({ paga, data, hoje, limite }) {
    const dia = data ?? hoje;
    if (paga && dia > limite) throw regra('A data do pagamento não pode ser depois de hoje.');
    this.#estado = paga ? 'paga' : 'por_pagar';
    this.#pagoEm = paga ? dia : null;
    return { estado: this.#estado, pagoEm: this.#pagoEm };
  }

  paraLinha() { return { id: this.#id, estado: this.#estado, pago_em: this.#pagoEm }; }
}
