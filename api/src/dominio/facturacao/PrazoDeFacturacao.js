const DIAS_UTEIS = 5;
const DIA = 24 * 60 * 60 * 1000;

/**
 * Até quando se tem de emitir a factura de um pagamento: o 5.º dia útil depois dele (Decreto Presidencial 71/25, artigo 8.º,
 * n.º 1). Só salta sábados e domingos. Os feriados não se contam aqui: com um pelo meio, o prazo verdadeiro acaba um dia
 * depois do que se mostra, e nunca antes.
 */
export class PrazoDeFacturacao {
  #limite;

  /** @param {string} pagoEm aaaa-mm-dd */
  constructor(pagoEm) {
    let dia = Date.parse(`${pagoEm}T00:00:00Z`);
    if (Number.isNaN(dia)) throw new TypeError(`Data inválida: ${pagoEm}`);
    for (let faltam = DIAS_UTEIS; faltam > 0;) {
      dia += DIA;
      if (![0, 6].includes(new Date(dia).getUTCDay())) faltam -= 1;
    }
    this.#limite = new Date(dia).toISOString().slice(0, 10);
    Object.freeze(this);
  }

  /** O último dia, em aaaa-mm-dd. */
  get limite() { return this.#limite; }
  /** @param {string} hoje aaaa-mm-dd */
  passou(hoje) { return hoje > this.#limite; }
  /** É hoje ou já passou: não pode esperar mais. @param {string} hoje */
  chegou(hoje) { return hoje >= this.#limite; }
}
