import { RegraViolada } from '../partilhado/erros.js';

/** Value Object da escala da classe (RN05): as notas vão de 0 ao máximo (10 ou 20). */
export class EscalaNotas {
  #maximo;

  constructor(maximo) {
    const m = Number(maximo);
    if (!Number.isFinite(m) || m <= 0) throw new TypeError(`Escala inválida: ${maximo}`);
    this.#maximo = m;
    Object.freeze(this);
  }

  get maximo() { return this.#maximo; }

  /**
   * Recusa as notas acima da escala. Os detalhes indicam o campo de cada nota, como na validação do pedido.
   * @param {object[]} itens  um objecto por linha da grelha
   * @param {string[]} campos os campos a verificar em cada linha
   */
  validar(itens, campos) {
    const detalhes = [];
    itens.forEach((it, i) => {
      for (const campo of campos) {
        if (it[campo] != null && it[campo] > this.#maximo) detalhes.push({ campo: `body.${i}.${campo}`, mensagem: `Máximo ${this.#maximo}.` });
      }
    });
    if (detalhes.length) {
      throw new RegraViolada(`Há notas acima da escala da classe (0–${this.#maximo}).`, { codigo: 'ESCALA', detalhes });
    }
  }
}
