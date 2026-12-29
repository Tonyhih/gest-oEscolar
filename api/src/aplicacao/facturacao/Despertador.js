const MINUTO_MS = 60 * 1000;
const HORA_MS = 60 * MINUTO_MS;

/**
 * Diz ao TrabalhadorDaFacturacao quando trabalhar: ao arrancar, quando um pagamento deixa um pedido, quando a PJ
 * Facturação avisa e à hora do pedido seguinte. Entre essas alturas não toca na base, para ela poder adormecer; sem
 * nenhuma escola ligada, não volta a tocar-lhe.
 */
export class Despertador {
  #trabalhador;
  #registo;
  #ligado = false;
  #relogio = null;
  #emCurso = null;
  #outraVez = false;
  #avisadas = new Set();

  /** @param {{ trabalhador: import('./TrabalhadorDaFacturacao.js').TrabalhadorDaFacturacao, registo?: { error: Function } }} dependencias */
  constructor({ trabalhador, registo = console }) {
    this.#trabalhador = trabalhador;
    this.#registo = registo;
  }

  get trabalhador() { return this.#trabalhador; }

  iniciar() {
    this.#ligado = true;
    this.acordar();
  }

  /** Acaba o que está a fazer e não faz mais nada. */
  async parar() {
    this.#ligado = false;
    clearTimeout(this.#relogio);
    await this.#emCurso;
  }

  /** @param {{ ligacao?: string }} [motivo] a ligação que a PJ Facturação avisou que tem novidades */
  acordar({ ligacao } = {}) {
    if (ligacao) this.#avisadas.add(ligacao);
    if (this.#emCurso) this.#outraVez = true;
    else this.#marcar(0);
  }

  #marcar(ms) {
    clearTimeout(this.#relogio);
    if (!this.#ligado) return;
    this.#relogio = setTimeout(() => { this.#emCurso = this.#trabalhar().finally(() => { this.#emCurso = null; }); }, Math.min(Math.max(ms, 0), HORA_MS));
    this.#relogio.unref();
  }

  async #trabalhar() {
    const avisadas = this.#avisadas;
    this.#avisadas = new Set();
    this.#outraVez = false;
    let espera = null;
    try {
      const quando = await this.#trabalhador.correr({ avisadas });
      if (quando) espera = quando.getTime() - Date.now();
    } catch (erro) {
      this.#registo.error('Facturação:', erro);
      for (const l of avisadas) this.#avisadas.add(l);
      espera = MINUTO_MS;
    }
    if (this.#outraVez) this.#marcar(0);
    else if (espera !== null) this.#marcar(espera);
  }
}
